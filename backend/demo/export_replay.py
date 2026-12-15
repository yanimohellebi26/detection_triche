"""Fichiers de la démo en ligne (mode relecture).

La démo hébergée n'a pas de serveur d'analyse : elle rejoue le résultat que le
backend a réellement produit sur la vidéo synthétique. Ce script régénère les
deux fichiers que sert le frontend :

- ``exam_synthetic.webm`` : la vidéo synthétique (VP9, lisible par les navigateurs) ;
- ``replay.json`` : le rapport que renvoie ``POST /api/video/analyze`` pour cette
  vidéo, le scénario prévu et, pour chaque image analysée, les visages et les
  signaux trouvés (pour l'incrustation dans le lecteur ; l'API, elle, ne renvoie
  aucune coordonnée de visage).

L'analyse porte sur le fichier ``.webm`` lui-même : le rapport rejoué est celui
de la vidéo affichée.

Usage (depuis ``backend/``) : ``python -m demo.export_replay ../frontend/public/demo``
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from demo.synthetic_video import write_video
from services.face_detector import YuNetFaceDetector
from services.video_analysis import (
    FaceDetector,
    FrameResult,
    Settings,
    analyze_video,
    iter_frames,
)

VIDEO_NAME = "exam_synthetic.webm"
REPLAY_NAME = "replay.json"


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
    """Écrit la vidéo et ``replay.json`` dans ``output_dir`` ; renvoie le contenu du JSON."""
    settings = settings or Settings()
    detector = detector or YuNetFaceDetector()
    output_dir.mkdir(parents=True, exist_ok=True)
    video = output_dir / VIDEO_NAME
    truth = write_video(video)
    frames = [frame_trace(result) for result, _frame in iter_frames(video, detector, settings)]
    replay = {
        "video": VIDEO_NAME,
        "generated_by": "python -m demo.export_replay",
        "ground_truth": truth,
        "report": analyze_video(video, detector, settings),
        "frames": frames,
    }
    (output_dir / REPLAY_NAME).write_text(
        json.dumps(replay, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
    )
    return replay


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("output_dir", type=Path)
    args = parser.parse_args()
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
