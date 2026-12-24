"""Rapport de l'exemple de la démo en ligne (mode relecture).

La démo hébergée n'a pas de serveur d'analyse : elle rejoue le résultat que le
backend a réellement produit sur ``exam_generated.webm``. Cette vidéo a été générée
par un modèle (Kling 3.0 Turbo, à partir d'une image de GPT Image 2.6) : les
personnes n'existent pas. Ce script l'analyse et écrit ``replay.json`` : le rapport
que renvoie ``POST /api/video/analyze``, le scénario relevé à l'œil et, pour chaque
image analysée, les visages et les signaux trouvés (pour l'incrustation dans le
lecteur ; l'API, elle, ne renvoie aucune coordonnée de visage).

Usage (depuis ``backend/``) : ``python -m demo.export_replay ../frontend/public/demo``

``--video fichier --json sortie.json`` analyse une autre vidéo, pour comparer OpenCV à
l'analyse faite dans le navigateur (``frontend/e2e/run.mjs``).
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from services.face_detector import YuNetFaceDetector
from services.video_analysis import (
    FaceDetector,
    FrameResult,
    Settings,
    analyze_video,
    iter_frames,
)

VIDEO_NAME = "exam_generated.webm"
REPLAY_NAME = "replay.json"

# Relevé à l'œil sur les images de la vidéo, sans regarder le résultat du détecteur.
SCENARIO = [
    {"type": "head_turned", "start_s": 7.0, "end_s": 10.5},
    {"type": "multiple_faces", "start_s": 12.0, "end_s": 15.7},
    {"type": "no_face", "start_s": 16.7, "end_s": 19.7},
]


def frame_trace(result: FrameResult) -> dict:
    """Résultat d'une image, arrondi au dixième de pixel."""
    return {
        "t": round(result.time_s, 2),
        "faces": [
            {
                "box": [round(v, 1) for v in face.box],
                "landmarks": [[round(x, 1), round(y, 1)] for x, y in face.landmarks],
            }
            for face in result.faces
        ],
        "events": list(result.events),
    }


def export_replay(
    output_dir: Path,
    detector: FaceDetector | None = None,
    settings: Settings | None = None,
) -> dict:
    """Analyse la vidéo de ``output_dir`` et y écrit ``replay.json`` ; renvoie son contenu."""
    settings = settings or Settings()
    detector = detector or YuNetFaceDetector()
    replay = {
        "video": VIDEO_NAME,
        "generated_by": "python -m demo.export_replay",
        "ground_truth": SCENARIO,
        **trace_video(output_dir / VIDEO_NAME, detector, settings),
    }
    (output_dir / REPLAY_NAME).write_text(
        json.dumps(replay, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
    )
    return replay


def trace_video(
    video: Path, detector: FaceDetector | None = None, settings: Settings | None = None
) -> dict:
    """Rapport et détail image par image d'une vidéo existante."""
    settings = settings or Settings()
    detector = detector or YuNetFaceDetector()
    return {
        "report": analyze_video(video, detector, settings),
        "frames": [frame_trace(result) for result, _ in iter_frames(video, detector, settings)],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("output_dir", type=Path, nargs="?")
    parser.add_argument("--video", type=Path, help="analyser cette vidéo au lieu de l'exemple")
    parser.add_argument("--json", type=Path, help="fichier à écrire avec --video")
    args = parser.parse_args()
    if args.video and args.json:
        args.json.write_text(json.dumps(trace_video(args.video)) + "\n", encoding="utf-8")
        return
    if not args.output_dir:
        parser.error("indiquez un dossier de sortie, ou --video et --json")
    replay = export_replay(args.output_dir)
    report = replay["report"]
    video = args.output_dir / VIDEO_NAME
    print(
        f"{video} : {video.stat().st_size / 1024:.0f} Ko — "
        f"{report['analyzed_frames']} images analysées, {len(report['events'])} passages"
    )
    for event in report["events"]:
        print(f"  {event['start_s']:5.1f} → {event['end_s']:5.1f} s  {event['label']}")


if __name__ == "__main__":
    main()
