"""Détection de visages avec YuNet (OpenCV ``FaceDetectorYN``).

Le modèle ONNX (≈ 230 Ko, licence MIT, dépôt ``opencv/opencv_zoo``) n'est pas
versionné : il est téléchargé au premier usage puis vérifié par SHA-256.
Le chemin peut être imposé avec la variable d'environnement ``FACE_MODEL_PATH``.
"""

from __future__ import annotations

import hashlib
import os
import tempfile
import urllib.request
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

MODEL_URL = (
    "https://github.com/opencv/opencv_zoo/raw/main/models/"
    "face_detection_yunet/face_detection_yunet_2023mar.onnx"
)
MODEL_SHA256 = "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4"
DEFAULT_MODEL_PATH = (
    Path.home() / ".cache" / "detection_triche" / "face_detection_yunet_2023mar.onnx"
)

# Le nouveau moteur DNN d'OpenCV 5 émet un avertissement bénin à chaque création.
cv2.utils.logging.setLogLevel(cv2.utils.logging.LOG_LEVEL_ERROR)


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def model_path() -> Path:
    """Chemin du modèle : ``FACE_MODEL_PATH`` s'il est défini, sinon le cache utilisateur."""
    return Path(os.environ.get("FACE_MODEL_PATH", DEFAULT_MODEL_PATH))


def ensure_model(path: Path | None = None) -> Path:
    """Télécharge le modèle YuNet s'il est absent et vérifie son empreinte."""
    path = Path(path) if path is not None else model_path()
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
            with urllib.request.urlopen(MODEL_URL, timeout=60) as response:
                tmp.write(response.read())
        Path(tmp.name).replace(path)
    digest = _sha256(path)
    if digest != MODEL_SHA256:
        raise RuntimeError(
            f"Empreinte inattendue pour {path} ({digest}) : supprimez le fichier "
            "pour forcer un nouveau téléchargement."
        )
    return path


@dataclass(frozen=True)
class Face:
    """Un visage détecté, en pixels de l'image analysée."""

    box: tuple[float, float, float, float]  # x, y, largeur, hauteur
    # œil droit, œil gauche, bout du nez, coin droit et coin gauche de la bouche
    landmarks: tuple[tuple[float, float], ...]
    score: float

    @property
    def width(self) -> float:
        return self.box[2]

    @property
    def area(self) -> float:
        return self.box[2] * self.box[3]

    @property
    def yaw_ratio(self) -> float:
        """Décalage horizontal du nez par rapport au milieu des yeux, en écarts inter-yeux.

        Proche de 0 pour un visage de face ; augmente en valeur absolue quand la
        tête tourne. C'est un indicateur grossier, pas une estimation d'angle.
        """
        (right_x, _), (left_x, _), (nose_x, _) = self.landmarks[:3]
        eye_distance = abs(left_x - right_x)
        if eye_distance < 1e-6:
            return 0.0
        return (nose_x - (right_x + left_x) / 2) / eye_distance


class YuNetFaceDetector:
    """Enveloppe de ``cv2.FaceDetectorYN``. Une instance par fil d'exécution.

    L'image est réduite à ``max_side`` pixels sur son plus grand côté avant la
    détection. À 640, un visage de face est retrouvé dès 32 px de large dans une image
    1280x720, contre 64 px à 320 (``docs/evaluation_pointing04.json``). En contrepartie,
    un visage qui remplit l'image peut être manqué : si rien n'est trouvé, une seconde
    passe est faite à ``fallback_side`` (``None`` pour la désactiver). Les coordonnées
    renvoyées sont celles de l'image d'origine.
    """

    def __init__(
        self,
        path: Path | None = None,
        score_threshold: float = 0.6,
        nms_threshold: float = 0.3,
        max_side: int = 640,
        fallback_side: int | None = 320,
    ) -> None:
        self.max_side = max_side
        self.fallback_side = fallback_side
        self._input_size = (max_side, max_side)
        self._detector = cv2.FaceDetectorYN.create(
            str(ensure_model(path)), "", self._input_size, score_threshold, nms_threshold, 5000
        )

    def detect(self, frame: np.ndarray) -> list[Face]:
        faces = self._detect_at(frame, self.max_side)
        if not faces and self.fallback_side and max(frame.shape[:2]) > self.fallback_side:
            faces = self._detect_at(frame, self.fallback_side)
        return faces

    def _detect_at(self, frame: np.ndarray, max_side: int) -> list[Face]:
        height, width = frame.shape[:2]
        scale = min(1.0, max_side / max(height, width))
        if scale < 1.0:
            width, height = round(width * scale), round(height * scale)
            frame = cv2.resize(frame, (width, height), interpolation=cv2.INTER_AREA)
        if (width, height) != self._input_size:
            self._input_size = (width, height)
            self._detector.setInputSize(self._input_size)
        _, rows = self._detector.detect(frame)
        if rows is None:
            return []
        return [
            Face(
                box=(
                    float(r[0]) / scale,
                    float(r[1]) / scale,
                    float(r[2]) / scale,
                    float(r[3]) / scale,
                ),
                landmarks=tuple(
                    (float(r[i]) / scale, float(r[i + 1]) / scale) for i in range(4, 14, 2)
                ),
                score=float(r[14]),
            )
            for r in rows
        ]
