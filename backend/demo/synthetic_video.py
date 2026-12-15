"""Vidéo d'examen synthétique avec vérité terrain connue.

Aucune personne réelle : le « candidat » est un visage dessiné avec OpenCV,
que YuNet détecte comme un visage. Le scénario enchaîne des passages normaux
et des situations à signaler ; on sait donc exactement ce que le pipeline
devrait trouver, ce qui permet un contrôle chiffré et reproductible.

Usage : ``python -m demo.synthetic_video sortie.mp4`` (depuis ``backend/``).
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import cv2
import numpy as np

WIDTH, HEIGHT, FPS = 480, 360, 10

# (début_s, fin_s, situation)
SCENARIO: list[tuple[float, float, str]] = [
    (0.0, 4.0, "normal"),
    (4.0, 7.0, "absent"),
    (7.0, 10.0, "normal"),
    (10.0, 11.5, "turned_right"),
    (11.5, 13.0, "turned_left"),
    (13.0, 15.0, "normal"),
    (15.0, 18.0, "two_faces"),
    (18.0, 21.0, "close"),
    (21.0, 24.0, "normal"),
]

# Événement attendu pour chaque situation (``None`` : rien à signaler).
EXPECTED_EVENT: dict[str, str | None] = {
    "normal": None,
    "absent": "no_face",
    "turned_right": "head_turned",
    "turned_left": "head_turned",
    "two_faces": "multiple_faces",
    "close": "face_too_close",
}

SKIN, HAIR, EYE_WHITE, IRIS = (150, 180, 225), (40, 50, 70), (255, 255, 255), (60, 40, 30)
NOSE, MOUTH = (110, 130, 180), (80, 80, 170)
SKIN_SHADE, SHIRT = (125, 155, 200), (120, 90, 60)


def draw_face(canvas: np.ndarray, cx: int, cy: int, size: int, turn: float = 0.0) -> None:
    """Dessine un visage stylisé ; ``turn`` ∈ [-1, 1] simule une rotation de la tête."""
    s = size
    # cou et épaules, puis oreilles, sous la tête
    cv2.rectangle(
        canvas,
        (cx - int(0.3 * s), cy + int(0.6 * s)),
        (cx + int(0.3 * s), cy + int(1.3 * s)),
        SKIN_SHADE,
        -1,
    )
    cv2.ellipse(
        canvas,
        (cx, cy + int(1.9 * s)),
        (int(1.6 * s), int(0.8 * s)),
        0,
        180,
        360,
        SHIRT,
        -1,
        cv2.LINE_AA,
    )
    for side in (-1, 1):
        ear_x = cx + side * int(0.78 * s) - int(turn * 0.15 * s)
        cv2.ellipse(
            canvas,
            (ear_x, cy),
            (int(0.13 * s), int(0.22 * s)),
            0,
            0,
            360,
            SKIN_SHADE,
            -1,
            cv2.LINE_AA,
        )
    cv2.ellipse(canvas, (cx, cy), (int(0.8 * s), s), 0, 0, 360, SKIN, -1, cv2.LINE_AA)
    cv2.ellipse(
        canvas,
        (cx, cy - int(0.55 * s)),
        (int(0.85 * s), int(0.5 * s)),
        0,
        180,
        360,
        HAIR,
        -1,
        cv2.LINE_AA,
    )
    fx = cx + int(turn * 0.3 * s)
    for dx in (-0.33, 0.33):
        # l'œil situé du côté opposé à la rotation se rapproche (effet de raccourci)
        k = 1.0 - 0.45 * abs(turn) if (dx > 0) == (turn < 0) else 1.0
        ex, ey = fx + int(dx * k * s), cy - int(0.12 * s)
        cv2.ellipse(
            canvas,
            (ex, ey),
            (int(0.16 * k * s), int(0.09 * s)),
            0,
            0,
            360,
            EYE_WHITE,
            -1,
            cv2.LINE_AA,
        )
        cv2.circle(canvas, (ex + int(turn * 0.05 * s), ey), int(0.07 * s), IRIS, -1, cv2.LINE_AA)
        brow = int(0.18 * k * s)
        cv2.line(
            canvas,
            (ex - brow, ey - int(0.18 * s)),
            (ex + brow, ey - int(0.2 * s)),
            HAIR,
            max(2, int(0.05 * s)),
            cv2.LINE_AA,
        )
    nx = fx + int(turn * 0.2 * s)
    tip = 0.1 if turn > 0 else -0.1
    nose = np.array(
        [
            [nx, cy - int(0.05 * s)],
            [nx + int(tip * s), cy + int(0.25 * s)],
            [nx - int(0.02 * s), cy + int(0.27 * s)],
        ],
        np.int32,
    )
    cv2.polylines(canvas, [nose], False, NOSE, max(2, int(0.04 * s)), cv2.LINE_AA)
    cv2.ellipse(
        canvas,
        (fx + int(turn * 0.1 * s), cy + int(0.5 * s)),
        (int(0.24 * s), int(0.1 * s)),
        0,
        0,
        180,
        MOUTH,
        max(2, int(0.06 * s)),
        cv2.LINE_AA,
    )


def situation_at(t: float) -> str:
    for start, end, situation in SCENARIO:
        if start <= t < end:
            return situation
    return SCENARIO[-1][2]


def duration_s() -> float:
    return SCENARIO[-1][1]


def render_frame(t: float, rng: np.random.Generator) -> np.ndarray:
    frame = np.empty((HEIGHT, WIDTH, 3), np.uint8)
    frame[:] = (200, 205, 210)
    cv2.rectangle(frame, (0, 290), (WIDTH, HEIGHT), (70, 110, 150), -1)  # table
    situation = situation_at(t)
    cx = int(240 + 12 * math.sin(2 * math.pi * t / 3))
    cy = int(170 + 4 * math.sin(2 * math.pi * t / 2))
    if situation == "close":
        draw_face(frame, 240, 175, 175)
    elif situation != "absent":
        turn = {"turned_right": 1.3, "turned_left": -1.3}.get(situation, 0.0)
        draw_face(frame, cx, cy, 70, turn)
        if situation == "two_faces":
            draw_face(frame, 400, 150, 50, -0.2)
    noise = rng.normal(0, 3, frame.shape)
    return np.clip(frame + noise, 0, 255).astype(np.uint8)


def ground_truth() -> list[dict]:
    """Segments attendus, au format des événements du rapport (fusion des segments contigus)."""
    segments: list[dict] = []
    for start, end, situation in SCENARIO:
        event = EXPECTED_EVENT[situation]
        if event is None:
            continue
        if segments and segments[-1]["type"] == event and segments[-1]["end_s"] == start:
            segments[-1]["end_s"] = end
        else:
            segments.append({"type": event, "start_s": start, "end_s": end})
    return segments


# Débit du .webm (VP8, lisible par les navigateurs) : ≈ 0,9 Mo pour 24 s. Sans limite,
# le bruit de capteur simulé porte le fichier à plus de 5 Mo.
WEBM_BITRATE = 300_000


def _open_writer(path: Path) -> cv2.VideoWriter:
    if path.suffix.lower() == ".webm":
        return cv2.VideoWriter(
            str(path),
            cv2.CAP_FFMPEG,
            cv2.VideoWriter_fourcc(*"VP80"),
            FPS,
            (WIDTH, HEIGHT),
            [cv2.VIDEOWRITER_PROP_BITRATE, WEBM_BITRATE],
        )
    return cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), FPS, (WIDTH, HEIGHT))


def write_video(path: str | Path, seed: int = 0) -> list[dict]:
    """Écrit la vidéo (480×360, 10 i/s ; MPEG-4, ou VP8 si .webm) et renvoie la vérité terrain."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    writer = _open_writer(path)
    if not writer.isOpened():
        raise RuntimeError(f"Impossible d'écrire {path}")
    rng = np.random.default_rng(seed)
    for i in range(int(duration_s() * FPS)):
        writer.write(render_frame(i / FPS, rng))
    writer.release()
    return ground_truth()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("output", type=Path, help="fichier .mp4 (ou .webm) à écrire")
    args = parser.parse_args()
    truth = write_video(args.output)
    print(json.dumps({"video": str(args.output), "ground_truth": truth}, indent=2))


if __name__ == "__main__":
    main()
