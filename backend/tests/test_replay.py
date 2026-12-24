"""Tests des fichiers de la démo en ligne (mode relecture)."""

import json
import shutil
from pathlib import Path

import pytest

from demo.export_replay import REPLAY_NAME, VIDEO_NAME, export_replay, frame_trace
from services.face_detector import Face, YuNetFaceDetector
from services.video_analysis import FrameResult

PUBLISHED = Path(__file__).resolve().parents[2] / "frontend" / "public" / "demo"


def segments(report):
    return [(e["type"], e["start_s"], e["end_s"]) for e in report["events"]]


def test_frame_trace_rounds_coordinates_and_keeps_events():
    face = Face(
        box=(10.04, 20.06, 30.0, 40.0),
        landmarks=((1.04, 2.0), (3.0, 4.0), (5.0, 6.0), (7.0, 8.0), (9.0, 10.06)),
        score=0.9,
    )
    result = FrameResult(index=3, time_s=0.30000001, faces=[face], events=["head_turned"])
    assert frame_trace(result) == {
        "t": 0.3,
        "faces": [
            {
                "box": [10.0, 20.1, 30.0, 40.0],
                "landmarks": [[1.0, 2.0], [3.0, 4.0], [5.0, 6.0], [7.0, 8.0], [9.0, 10.1]],
            }
        ],
        "events": ["head_turned"],
    }


def test_published_replay_is_consistent():
    """Le fichier servi par le frontend correspond à la vidéo publiée et au scénario."""
    replay = json.loads((PUBLISHED / REPLAY_NAME).read_text(encoding="utf-8"))
    assert (PUBLISHED / replay["video"]).is_file()
    report = replay["report"]
    assert len(replay["frames"]) == report["analyzed_frames"]
    truth = replay["ground_truth"]
    assert [e["type"] for e in report["events"]] == [t["type"] for t in truth]
    for event, expected in zip(report["events"], truth, strict=True):
        assert event["start_s"] == pytest.approx(expected["start_s"], abs=0.4)
        assert event["end_s"] == pytest.approx(expected["end_s"], abs=0.4)


def test_export_reproduces_the_published_report(model_path, tmp_path):
    """Analyser de nouveau la vidéo publiée redonne les mêmes passages."""
    shutil.copy(PUBLISHED / VIDEO_NAME, tmp_path)
    replay = export_replay(tmp_path, detector=YuNetFaceDetector(model_path))
    written = json.loads((tmp_path / REPLAY_NAME).read_text(encoding="utf-8"))
    assert written == replay
    published = json.loads((PUBLISHED / REPLAY_NAME).read_text(encoding="utf-8"))
    found, expected = segments(replay["report"]), segments(published["report"])
    assert len(found) == len(expected)
    for (f_type, f_start, f_end), (e_type, e_start, e_end) in zip(found, expected, strict=True):
        assert f_type == e_type
        assert f_start == pytest.approx(e_start, abs=0.4)
        assert f_end == pytest.approx(e_end, abs=0.4)
