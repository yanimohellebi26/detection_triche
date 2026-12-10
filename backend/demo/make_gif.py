"""GIF annoté du pipeline sur la vidéo synthétique, pour le README.

Usage (depuis ``backend/``) : ``python -m demo.make_gif ../docs/demo.gif``
Nécessite Pillow (``requirements-dev.txt``).
"""

from __future__ import annotations

import argparse
import tempfile
from pathlib import Path

import cv2
from PIL import Image

from demo.synthetic_video import write_video
from services.face_detector import YuNetFaceDetector
from services.video_analysis import Settings, annotate, iter_frames


def make_gif(output: Path, width: int = 360, fps: float = 5.0) -> int:
    settings = Settings(analysis_fps=fps)
    images = []
    with tempfile.TemporaryDirectory() as tmp:
        video = Path(tmp) / "exam_synthetic.mp4"
        write_video(video)
        for result, frame in iter_frames(video, YuNetFaceDetector(), settings):
            frame = annotate(frame, result)
            height = round(frame.shape[0] * width / frame.shape[1])
            frame = cv2.resize(frame, (width, height), interpolation=cv2.INTER_AREA)
            rgb = Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
            images.append(rgb.quantize(colors=64, method=Image.Quantize.MEDIANCUT))
    output.parent.mkdir(parents=True, exist_ok=True)
    images[0].save(
        output,
        save_all=True,
        append_images=images[1:],
        duration=round(1000 / fps),
        loop=0,
        optimize=True,
    )
    return len(images)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    count = make_gif(args.output)
    print(f"{args.output} : {count} images, {args.output.stat().st_size / 1024:.0f} Ko")


if __name__ == "__main__":
    main()
