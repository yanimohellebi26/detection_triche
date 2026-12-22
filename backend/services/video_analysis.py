"""Analyse d'une vidéo d'examen : repérer les moments à faire vérifier par un humain.

Le pipeline échantillonne la vidéo (5 images/s par défaut), détecte les visages
sur chaque image retenue, en déduit des signaux simples puis regroupe les images
consécutives en segments horodatés. Il ne conclut jamais à une triche : il
produit une liste de passages à revoir.
"""

from __future__ import annotations

import math
from collections.abc import Iterator
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Protocol

import cv2
import numpy as np

from services.face_detector import Face, YuNetFaceDetector

EVENT_LABELS: dict[str, str] = {
    "no_face": "Aucun visage détecté",
    "multiple_faces": "Plusieurs visages",
    "face_too_close": "Visage très proche de la caméra",
    "head_turned": "Tête tournée",
}
# Les polices Hershey d'OpenCV ne gèrent pas les accents : libellés ASCII pour l'incrustation.
OVERLAY_LABELS: dict[str, str] = {
    "no_face": "AUCUN VISAGE",
    "multiple_faces": "PLUSIEURS VISAGES",
    "face_too_close": "VISAGE TRES PROCHE",
    "head_turned": "TETE TOURNEE",
}


class FaceDetector(Protocol):
    def detect(self, frame: np.ndarray) -> list[Face]: ...


class VideoReadError(ValueError):
    """La vidéo ne peut pas être ouverte ou ne contient aucune image."""


class InsufficientFramesError(VideoReadError):
    """Trop peu d'images analysées pour la durée : un rapport serait trompeur."""


@dataclass(frozen=True)
class Settings:
    analysis_fps: float = 5.0  # images analysées par seconde de vidéo
    close_ratio: float = 0.5  # largeur du visage / largeur de l'image (seuil d'origine du projet)
    # |décalage du nez| en écarts inter-yeux ; calibré par demo.evaluate_head_pose
    yaw_threshold: float = 0.41
    min_event_s: float = 1.0  # durée minimale d'un segment signalé
    max_gap_s: float = 0.5  # trou toléré à l'intérieur d'un segment
    min_coverage: float = 0.2  # part minimale des images attendues, sinon erreur explicite


@dataclass
class FrameResult:
    index: int
    time_s: float
    faces: list[Face] = field(default_factory=list)
    events: list[str] = field(default_factory=list)


def frame_events(faces: list[Face], frame_width: int, settings: Settings) -> list[str]:
    """Signaux d'une image, dans l'ordre de ``EVENT_LABELS``."""
    if not faces:
        return ["no_face"]
    events = []
    if len(faces) > 1:
        events.append("multiple_faces")
    if any(face.width / frame_width > settings.close_ratio for face in faces):
        events.append("face_too_close")
    main_face = max(faces, key=lambda face: face.area)
    if abs(main_face.yaw_ratio) > settings.yaw_threshold:
        events.append("head_turned")
    return events


DEFAULT_FPS = 25.0
MAX_PLAUSIBLE_FPS = 240.0
ROUNDING_S = 0.002  # les conteneurs arrondissent souvent les horodatages à la milliseconde


class FrameClock:
    """Temps de chaque image, en secondes depuis la première.

    L'horodatage du fichier fait foi, car la cadence annoncée est fausse pour les
    vidéos à cadence variable (webcam, navigateur). S'il manque ou n'avance pas,
    l'image est placée une période après la précédente, à la cadence annoncée si
    elle est plausible, sinon à 25 images/s.
    """

    def __init__(self, declared_fps: float) -> None:
        plausible = math.isfinite(declared_fps) and 0 < declared_fps <= MAX_PLAUSIBLE_FPS
        self.period = 1 / (declared_fps if plausible else DEFAULT_FPS)
        self._origin: float | None = None
        self._time = 0.0

    def tick(self, raw_ms: float) -> float:
        raw = raw_ms / 1000 if math.isfinite(raw_ms) else 0.0
        if self._origin is None:
            self._origin = raw
            return self._time
        elapsed = raw - self._origin
        self._time = elapsed if elapsed > self._time else self._time + self.period
        return self._time


def iter_frames(
    path: str | Path,
    detector: FaceDetector,
    settings: Settings,
    info: dict | None = None,
) -> Iterator[tuple[FrameResult, np.ndarray]]:
    """Parcourt la vidéo et renvoie, pour chaque image analysée, son résultat et l'image.

    Les images retenues sont les plus proches des instants 0, 1/analysis_fps,
    2/analysis_fps, etc., d'après leur horodatage réel. Si ``info`` est fourni, il est
    complété avec ``width``, ``height`` et, une fois la lecture terminée, ``frames``
    (images lues), ``fps`` et ``duration_s``.
    """
    info = {} if info is None else info
    capture = cv2.VideoCapture(str(path))
    if not capture.isOpened():
        raise VideoReadError(f"Impossible d'ouvrir la vidéo : {path}")
    declared_fps = capture.get(cv2.CAP_PROP_FPS)
    clock = FrameClock(declared_fps)
    period = 1 / settings.analysis_fps
    times: list[float] = []
    target = 0  # numéro du prochain instant à analyser
    try:
        while capture.grab():
            time_s = clock.tick(capture.get(cv2.CAP_PROP_POS_MSEC))
            half_step = (time_s - times[-1]) / 2 if times else 0.0
            times.append(time_s)
            # L'image suivante serait plus loin de l'instant visé : c'est celle-ci qu'on garde.
            if time_s + half_step <= target * period - 1e-6:
                continue
            ok, frame = capture.retrieve()
            if not ok:
                break
            target = max(target, round(time_s / period)) + 1
            faces = detector.detect(frame)
            result = FrameResult(
                index=len(times) - 1,
                time_s=time_s,
                faces=faces,
                events=frame_events(faces, frame.shape[1], settings),
            )
            info.update(width=frame.shape[1], height=frame.shape[0])
            yield result, frame
    finally:
        info.update(frames=len(times), **_timing(times, clock.period))
        # Durée annoncée par le fichier (absente ou négative dans certains WebM).
        announced = capture.get(cv2.CAP_PROP_FRAME_COUNT) / declared_fps if declared_fps > 0 else 0
        info["announced_s"] = announced if math.isfinite(announced) else 0.0
        capture.release()


def _timing(times: list[float], declared_period: float) -> dict:
    """Durée (dernière image comprise) et cadence moyenne mesurées sur les images lues."""
    if len(times) < 2:
        return {"duration_s": declared_period, "fps": 1 / declared_period}
    duration = times[-1] + float(np.median(np.diff(times)))
    fps = len(times) / duration
    if math.isclose(fps * declared_period, 1, rel_tol=0.01):
        fps = 1 / declared_period  # cadence fixe : on garde la valeur exacte du fichier
    return {"duration_s": duration, "fps": fps}


def build_segments(
    results: list[FrameResult], sample_period_s: float, settings: Settings
) -> list[dict]:
    """Regroupe les images signalées en segments ``[début, fin)`` par type d'événement."""
    segments = []
    for event in EVENT_LABELS:
        times = [r.time_s for r in results if event in r.events]
        if not times:
            continue
        start = previous = times[0]
        for t in [*times[1:], None]:
            if t is not None and t - previous - sample_period_s <= settings.max_gap_s + ROUNDING_S:
                previous = t
                continue
            end = previous + sample_period_s
            if end - start >= settings.min_event_s - ROUNDING_S:
                segments.append(
                    {
                        "type": event,
                        "label": EVENT_LABELS[event],
                        "start_s": round(start, 2),
                        "end_s": round(end, 2),
                        "duration_s": round(end - start, 2),
                    }
                )
            if t is not None:
                start = previous = t
    return sorted(segments, key=lambda s: (s["start_s"], s["type"]))


def analyze_video(
    path: str | Path,
    detector: FaceDetector | None = None,
    settings: Settings | None = None,
) -> dict:
    """Analyse complète d'un fichier vidéo ; renvoie un rapport sérialisable en JSON."""
    settings = settings or Settings()
    detector = detector or YuNetFaceDetector()
    info: dict = {}
    results = [result for result, _frame in iter_frames(path, detector, settings, info)]
    if not results:
        raise VideoReadError(f"Aucune image lisible dans la vidéo : {path}")

    duration = info["duration_s"]
    # Un fichier tronqué annonce une durée plus longue que ce qui a pu être lu.
    expected_s = max(duration, info["announced_s"])
    if len(results) < settings.min_coverage * settings.analysis_fps * expected_s:
        raise InsufficientFramesError(
            f"Seulement {len(results)} images analysées pour {expected_s:.0f} s de vidéo : "
            "trop peu pour établir un rapport. Le fichier est peut-être endommagé ou "
            "enregistré à une cadence trop faible."
        )
    # Une vidéo plus lente que la cadence d'analyse est échantillonnée à sa propre cadence.
    spacing = float(np.median(np.diff([r.time_s for r in results]))) if len(results) > 1 else 0.0
    events = build_segments(results, max(spacing, 1 / settings.analysis_fps), settings)
    return {
        "video": {
            "frames": info["frames"],
            "fps": round(info["fps"], 3),
            "duration_s": round(duration, 2),
            "width": info["width"],
            "height": info["height"],
        },
        "settings": asdict(settings),
        "analyzed_frames": len(results),
        "frames_with_face": sum(1 for r in results if r.faces),
        "frame_counts": {
            event: sum(1 for r in results if event in r.events) for event in EVENT_LABELS
        },
        "events": events,
        "flagged": bool(events),
    }


def annotate(frame: np.ndarray, result: FrameResult) -> np.ndarray:
    """Dessine les visages, les repères et les signaux de l'image (pour la démo)."""
    out = frame.copy()
    color = (0, 140, 255) if result.events else (80, 200, 60)
    for face in result.faces:
        x, y, w, h = (int(round(v)) for v in face.box)
        cv2.rectangle(out, (x, y), (x + w, y + h), color, 2, cv2.LINE_AA)
        for lx, ly in face.landmarks:
            cv2.circle(out, (int(lx), int(ly)), 2, (255, 255, 255), -1, cv2.LINE_AA)
    banner = " | ".join(OVERLAY_LABELS[e] for e in result.events) or "RAS"
    cv2.rectangle(out, (0, 0), (out.shape[1], 26), (30, 30, 30), -1)
    cv2.putText(
        out,
        f"{result.time_s:5.1f} s  {banner}",
        (8, 18),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.5,
        color,
        1,
        cv2.LINE_AA,
    )
    return out
