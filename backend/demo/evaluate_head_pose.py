"""Évaluation sur de vraies images annotées : la base Pointing'04 (angles de tête connus).

Usage (depuis ``backend/``) :
``python -m demo.evaluate_head_pose --json ../docs/evaluation_pointing04.json``

Base : 15 personnes, 2 790 images 384x288, 13 angles horizontaux et 9 verticaux,
fond neutre. Usage libre à condition de citer : N. Gourier, D. Hall, J. L. Crowley,
« Estimating Face Orientation from Robust Detection of Salient Facial Features »,
Pointing 2004, ICPR, Cambridge, UK. Les images sont lues dans l'archive et ne sont
ni extraites ni redistribuées ; le rapport ne contient que des chiffres agrégés.

Protocole, fixé avant le calcul :

- tête « tournée » : angle horizontal d'au moins 45 degrés ; « non tournée » : 30 au plus ;
- images retenues pour la règle : angle vertical de 30 degrés au plus ;
- calibration sur les personnes impaires, mesure sur les personnes paires ;
- seuil retenu : celui qui maximise l'exactitude équilibrée (moyenne du rappel et de
  la spécificité) sur la calibration, le milieu de la plage en cas d'égalité ;
- un visage non détecté ne lève pas le signal : il compte comme manqué s'il est tourné.

La taille minimale de visage est mesurée à part : les images de face sont réduites ou
agrandies, puis collées dans une image 1280x720.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import tarfile
import tempfile
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

from services.face_detector import DEFAULT_MODEL_PATH, YuNetFaceDetector

ARCHIVE_URL = "http://crowley-coutaz.fr/HeadPoseDataSet/HeadPoseImageDatabase.tar.gz"
# Le site n'est servi qu'en HTTP : l'empreinte garantit le contenu de l'archive.
ARCHIVE_SHA256 = "5629cb428f38c65ba0220f480ea53ba859f56fbfc5a34e7396a981f0485ed209"
DEFAULT_ARCHIVE = DEFAULT_MODEL_PATH.parent / "HeadPoseImageDatabase.tar.gz"
CITATION = (
    "N. Gourier, D. Hall, J. L. Crowley, Estimating Face Orientation from Robust Detection "
    "of Salient Facial Features, Proceedings of Pointing 2004, ICPR, International Workshop "
    "on Visual Observation of Deictic Gestures, Cambridge, UK"
)
NAME = re.compile(r"person(\d\d)([12])(\d\d)([+-]\d+)([+-]\d+)\.jpg$")

TURNED_MIN_PAN = 45
MAX_TILT = 30
THRESHOLDS = [round(0.05 + 0.01 * i, 2) for i in range(96)]  # 0,05 à 1,00
# (taille d'analyse, taille de la seconde passe si aucun visage n'est trouvé)
CONFIGS: dict[str, tuple[int, int | None]] = {
    "320": (320, None),
    "640": (640, None),
    "640+320": (640, 320),  # réglage par défaut du projet
}
FRAME_SIZE = (1280, 720)
FACE_WIDTHS = (16, 20, 24, 28, 32, 36, 40, 48, 56, 64, 80, 120, 320, 480, 640, 800, 960)
WORKERS = 4


@dataclass(frozen=True)
class Sample:
    """Une image de la base et le résultat du détecteur."""

    person: int
    tilt: int
    pan: int
    faces: int
    yaw: float | None  # |yaw_ratio| du visage principal, ``None`` si aucun visage


def ensure_archive(path: Path) -> Path:
    """Télécharge l'archive (28,5 Mo) si elle est absente et vérifie son empreinte."""
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
            with urllib.request.urlopen(ARCHIVE_URL, timeout=60) as response:
                while chunk := response.read(1024 * 1024):
                    tmp.write(chunk)
        Path(tmp.name).replace(path)
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != ARCHIVE_SHA256:
        raise RuntimeError(f"Empreinte inattendue pour {path} ({digest})")
    return path


def read_images(archive: Path) -> list[tuple[int, int, int, np.ndarray]]:
    """(personne, angle vertical, angle horizontal, image), sans rien écrire sur le disque."""
    images = []
    with tarfile.open(archive) as tar:
        for member in tar:
            match = NAME.search(member.name)
            if match:
                data = np.frombuffer(tar.extractfile(member).read(), np.uint8)
                image = cv2.imdecode(data, cv2.IMREAD_COLOR)
                images.append((int(match[1]), int(match[4]), int(match[5]), image))
    return images


def parallel(items: list, config: tuple[int, int | None], function) -> list:
    """Applique ``function(détecteur, élément)`` avec un détecteur par fil d'exécution."""

    def run(chunk: list) -> list:
        detector = YuNetFaceDetector(max_side=config[0], fallback_side=config[1])
        return [function(detector, item) for item in chunk]

    with ThreadPoolExecutor(WORKERS) as pool:
        chunks = list(pool.map(run, [items[i::WORKERS] for i in range(WORKERS)]))
    return [result for chunk in chunks for result in chunk]


def detect_sample(detector: YuNetFaceDetector, item: tuple) -> Sample:
    person, tilt, pan, image = item
    faces = detector.detect(image)
    main_face = max(faces, key=lambda face: face.area, default=None)
    yaw = None if main_face is None else abs(main_face.yaw_ratio)
    return Sample(person, tilt, pan, len(faces), yaw)


def rate(part: int, total: int) -> float | None:
    return round(part / total, 4) if total else None


def confusion(samples: list[Sample], threshold: float, turned_min_pan: int) -> dict:
    """Compte les signaux « tête tournée » pour un seuil et une définition donnés."""
    counts = {"tp": 0, "fp": 0, "fn": 0, "tn": 0}
    for sample in samples:
        raised = sample.yaw is not None and sample.yaw > threshold
        turned = abs(sample.pan) >= turned_min_pan
        counts[("tp" if turned else "fp") if raised else ("fn" if turned else "tn")] += 1
    recall = rate(counts["tp"], counts["tp"] + counts["fn"])
    specificity = rate(counts["tn"], counts["tn"] + counts["fp"])
    balanced = None if recall is None or specificity is None else (recall + specificity) / 2
    return {
        **counts,
        "precision": rate(counts["tp"], counts["tp"] + counts["fp"]),
        "recall": recall,
        "specificity": specificity,
        "balanced_accuracy": None if balanced is None else round(balanced, 4),
    }


def calibrate(samples: list[Sample]) -> float:
    """Seuil qui maximise l'exactitude équilibrée ; milieu de la plage en cas d'égalité."""
    scores = [confusion(samples, t, TURNED_MIN_PAN)["balanced_accuracy"] for t in THRESHOLDS]
    best = [t for t, score in zip(THRESHOLDS, scores, strict=True) if score == max(scores)]
    return best[len(best) // 2]


def by_angle(samples: list[Sample], angle: str, threshold: float) -> dict:
    """Taux de détection et de signaux levés par valeur absolue (pan) ou signée (tilt)."""
    groups: dict[int, list[Sample]] = {}
    for sample in samples:
        key = abs(sample.pan) if angle == "pan" else sample.tilt
        groups.setdefault(key, []).append(sample)
    return {
        str(key): {
            "images": len(group),
            "detected": rate(sum(s.yaw is not None for s in group), len(group)),
            "several_faces": rate(sum(s.faces > 1 for s in group), len(group)),
            "signal": rate(sum(s.yaw is not None and s.yaw > threshold for s in group), len(group)),
        }
        for key, group in sorted(groups.items())
    }


def paste_face(image: np.ndarray, scale: float) -> np.ndarray:
    """Colle l'image mise à l'échelle au centre d'une image 1280x720 unie."""
    width, height = FRAME_SIZE
    interpolation = cv2.INTER_AREA if scale < 1 else cv2.INTER_LINEAR
    scaled = cv2.resize(image, None, fx=scale, fy=scale, interpolation=interpolation)
    h, w = scaled.shape[:2]
    top, left = max(0, (h - height) // 2), max(0, (w - width) // 2)
    scaled = scaled[top : top + height, left : left + width]
    h, w = scaled.shape[:2]
    canvas = np.empty((height, width, 3), np.uint8)
    canvas[:] = np.median(image.reshape(-1, 3), axis=0).astype(np.uint8)
    y, x = (height - h) // 2, (width - w) // 2
    canvas[y : y + h, x : x + w] = scaled
    return canvas


def measure_face_size(images: list, config: tuple[int, int | None]) -> dict:
    """Part des visages de face retrouvés selon leur largeur dans une image 1280x720."""
    reference = YuNetFaceDetector(max_side=384, fallback_side=None)  # taille native des images
    frontal = []
    for _person, tilt, pan, image in images:
        if tilt == 0 and pan == 0:
            faces = reference.detect(image)
            if len(faces) == 1:
                x, y, w, h = faces[0].box
                # Recentre l'image sur le visage pour qu'il reste entier une fois agrandi.
                shift = np.float32(
                    [
                        [1, 0, image.shape[1] / 2 - x - w / 2],
                        [0, 1, image.shape[0] / 2 - y - h / 2],
                    ]
                )
                size = (image.shape[1], image.shape[0])
                centered = cv2.warpAffine(image, shift, size, borderMode=cv2.BORDER_REPLICATE)
                frontal.append((centered, w))

    def found(detector: YuNetFaceDetector, item: tuple) -> tuple[int, bool, float]:
        target, image, width = item
        frame = paste_face(image, target / width)
        start = time.perf_counter()
        faces = detector.detect(frame)
        elapsed = time.perf_counter() - start
        cx, cy = FRAME_SIZE[0] / 2, FRAME_SIZE[1] / 2
        ok = any(
            f.box[0] < cx < f.box[0] + f.box[2]
            and f.box[1] < cy < f.box[1] + f.box[3]
            and 0.5 < f.width / target < 2
            for f in faces
        )
        return target, ok, elapsed

    items = [(target, image, width) for target in FACE_WIDTHS for image, width in frontal]
    results = parallel(items, config, found)
    detected = {
        str(target): rate(sum(ok for t, ok, _ in results if t == target), len(frontal))
        for target in FACE_WIDTHS
    }
    # Plus petite largeur à partir de laquelle chaque taille testée jusqu'à 120 px est fiable.
    small = [target for target in FACE_WIDTHS if target <= 120]
    reliable = None
    for target in reversed(small):
        if detected[str(target)] < 0.95:
            break
        reliable = target
    print(f"  {config} : {1000 * np.median([r[2] for r in results]):.1f} ms par image (médiane)")
    return {
        "frontal_images": len(frontal),
        "detected_by_face_width_px": detected,
        "min_reliable_width_px": reliable,
    }


def evaluate(archive: Path) -> dict:
    images = read_images(archive)
    report: dict = {
        "generated_by": "python -m demo.evaluate_head_pose",
        "database": {
            "name": "Pointing'04 Head Pose Image Database",
            "citation": CITATION,
            "archive_sha256": ARCHIVE_SHA256,
            "images": len(images),
            "persons": len({person for person, *_ in images}),
        },
        "protocol": {
            "turned_min_abs_pan_deg": TURNED_MIN_PAN,
            "not_turned_max_abs_pan_deg": 30,
            "max_abs_tilt_deg": MAX_TILT,
            "calibration_persons": "impaires",
            "test_persons": "paires",
            "criterion": "balanced_accuracy",
        },
        "configs": {},
    }
    for name, config in CONFIGS.items():
        samples = parallel(images, config, detect_sample)
        scope = [s for s in samples if abs(s.tilt) <= MAX_TILT]
        calibration = [s for s in scope if s.person % 2 == 1]
        test = [s for s in scope if s.person % 2 == 0]
        chosen = calibrate(calibration)
        report["configs"][name] = {
            "calibrated_threshold": chosen,
            "calibration": confusion(calibration, chosen, TURNED_MIN_PAN),
            "test": confusion(test, chosen, TURNED_MIN_PAN),
            "test_at_0.30": confusion(test, 0.30, TURNED_MIN_PAN),
            "test_if_turned_from_30_deg": confusion(test, chosen, 30),
            "test_by_person": {
                str(person): confusion(
                    [s for s in test if s.person == person], chosen, TURNED_MIN_PAN
                )
                for person in sorted({s.person for s in test})
            },
            "test_by_abs_pan": by_angle(test, "pan", chosen),
            "all_persons_by_abs_pan_at_0.30": by_angle(scope, "pan", 0.30),
            "all_persons_by_tilt": by_angle(samples, "tilt", chosen),
            "face_size_1280x720": measure_face_size(images, config),
        }
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--archive", type=Path, default=DEFAULT_ARCHIVE)
    parser.add_argument("--json", type=Path, help="écrire le rapport complet dans ce fichier")
    args = parser.parse_args()
    cv2.setNumThreads(1)  # le parallélisme vient des fils d'exécution
    report = evaluate(ensure_archive(args.archive))
    for name, result in report["configs"].items():
        test = result["test"]
        print(
            f"{name} px : seuil calibré {result['calibrated_threshold']}, test "
            f"précision {test['precision']}, rappel {test['recall']}, "
            f"spécificité {test['specificity']} ; visage fiable dès "
            f"{result['face_size_1280x720']['min_reliable_width_px']} px"
        )
    if args.json:
        args.json.write_text(
            json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )


if __name__ == "__main__":
    main()
