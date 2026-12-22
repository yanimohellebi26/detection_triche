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


@dataclass(frozen=True)
class Settings:
    analysis_fps: float = 5.0  # images analysées par seconde de vidéo
    close_ratio: float = 0.5  # largeur du visage / largeur de l'image (seuil d'origine du projet)
    # |décalage du nez| en écarts inter-yeux ; calibré par demo.evaluate_head_pose
    yaw_threshold: float = 0.41
    min_event_s: float = 1.0  # durée minimale d'un segment signalé
    max_gap_s: float = 0.5  # trou toléré à l'intérieur d'un segment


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


def iter_frames(
    path: str | Path,
    detector: FaceDetector,
    settings: Settings,
    info: dict | None = None,
) -> Iterator[tuple[FrameResult, np.ndarray]]:
    """Parcourt la vidéo et renvoie, pour chaque image analysée, son résultat et l'image.

    Si ``info`` est fourni, il est complété avec ``fps``, ``step``, ``width``,
    ``height`` et, une fois la lecture terminée, ``frames`` (images lues).
    """
    info = {} if info is None else info
    capture = cv2.VideoCapture(str(path))
    if not capture.isOpened():
        raise VideoReadError(f"Impossible d'ouvrir la vidéo : {path}")
    fps = capture.get(cv2.CAP_PROP_FPS)
    if not fps or math.isnan(fps) or fps <= 0:
        fps = 25.0
    step = max(1, round(fps / settings.analysis_fps))
    info.update(fps=fps, step=step)
    index = 0
    try:
        while capture.grab():
            if index % step == 0:
                ok, frame = capture.retrieve()
                if not ok:
                    break
                faces = detector.detect(frame)
                result = FrameResult(
                    index=index,
                    time_s=index / fps,
                    faces=faces,
                    events=frame_events(faces, frame.shape[1], settings),
                )
                info.update(width=frame.shape[1], height=frame.shape[0])
                yield result, frame
            index += 1
    finally:
        info["frames"] = index
        capture.release()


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
            if t is not None and t - previous - sample_period_s <= settings.max_gap_s + 1e-9:
                previous = t
                continue
            end = previous + sample_period_s
            if end - start >= settings.min_event_s - 1e-9:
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

    fps, step = info["fps"], info["step"]
    events = build_segments(results, step / fps, settings)
    return {
        "video": {
            "frames": info["frames"],
            "fps": round(fps, 3),
            "duration_s": round(info["frames"] / fps, 2),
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
