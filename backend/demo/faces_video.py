"""Vidéo de vrais visages pour comparer OpenCV et le navigateur (usage local, jamais versionnée).

Prend 120 photos de Pointing'04 (toutes les personnes, inclinaison verticale de 30° au plus),
les agrandit en 1280x960 pour que l'analyse doive les réduire, et les enchaîne à 5 images/s.

Usage (depuis ``backend/``) : ``python -m demo.faces_video demo/output/visages.webm``
"""

from __future__ import annotations

import argparse
from pathlib import Path

import cv2

from demo.evaluate_head_pose import DEFAULT_ARCHIVE, MAX_TILT, ensure_archive, read_images

FPS, SIZE, COUNT = 5, (1280, 960), 120


def write_faces_video(path: Path, archive: Path = DEFAULT_ARCHIVE) -> int:
    """Écrit la vidéo et renvoie le nombre d'images."""
    images = [item for item in read_images(ensure_archive(archive)) if abs(item[1]) <= MAX_TILT]
    chosen = [images[i * len(images) // COUNT] for i in range(COUNT)]
    path.parent.mkdir(parents=True, exist_ok=True)
    writer = cv2.VideoWriter(
        str(path),
        cv2.CAP_FFMPEG,
        cv2.VideoWriter_fourcc(*"VP80"),
        FPS,
        SIZE,
        [cv2.VIDEOWRITER_PROP_BITRATE, 8_000_000],
    )
    if not writer.isOpened():
        raise RuntimeError(f"Impossible d'écrire {path}")
    for *_angles, image in chosen:
        writer.write(cv2.resize(image, SIZE, interpolation=cv2.INTER_CUBIC))
    writer.release()
    return len(chosen)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("output", type=Path, help="fichier .webm à écrire")
    args = parser.parse_args()
    print(f"{args.output} : {write_faces_video(args.output)} images")


if __name__ == "__main__":
    main()
