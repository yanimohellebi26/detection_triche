"""Tests du pipeline d'analyse vidéo."""

import cv2
import numpy as np
import pytest

from services.face_detector import Face, YuNetFaceDetector
from services.video_analysis import (
    FrameResult,
    Settings,
    VideoReadError,
    analyze_video,
    build_segments,
    frame_events,
)

SETTINGS = Settings()


def make_face(x=100.0, width=80.0, nose_offset=0.0, eye_distance=30.0):
    """Visage factice : yeux centrés dans la boîte, nez décalé de ``nose_offset`` px."""
    center = x + width / 2
    landmarks = (
        (center - eye_distance / 2, 50.0),
        (center + eye_distance / 2, 50.0),
        (center + nose_offset, 65.0),
        (center - 10, 80.0),
        (center + 10, 80.0),
    )
    return Face(box=(x, 20.0, width, width * 1.2), landmarks=landmarks, score=0.9)


# --- Repères et règles par image -------------------------------------------


def test_yaw_ratio_is_zero_for_frontal_face():
    assert make_face().yaw_ratio == pytest.approx(0.0)


def test_yaw_ratio_sign_follows_nose_offset():
    assert make_face(nose_offset=15).yaw_ratio == pytest.approx(0.5)
    assert make_face(nose_offset=-15).yaw_ratio == pytest.approx(-0.5)


def test_yaw_ratio_handles_degenerate_landmarks():
    assert make_face(eye_distance=0).yaw_ratio == 0.0


def test_no_face_is_flagged():
    assert frame_events([], 640, SETTINGS) == ["no_face"]


def test_single_frontal_face_is_not_flagged():
    assert frame_events([make_face()], 640, SETTINGS) == []


def test_multiple_faces_are_flagged():
    events = frame_events([make_face(x=50), make_face(x=400)], 640, SETTINGS)
    assert events == ["multiple_faces"]


def test_face_wider_than_half_the_frame_is_flagged():
    assert frame_events([make_face(width=330)], 640, SETTINGS) == ["face_too_close"]
    assert frame_events([make_face(width=310)], 640, SETTINGS) == []


def test_turned_head_is_flagged_on_largest_face_only():
    turned_small = make_face(x=500, width=40, nose_offset=15)
    frontal_large = make_face(x=100, width=120)
    assert "head_turned" not in frame_events([turned_small, frontal_large], 640, SETTINGS)


def test_head_turned_threshold():
    assert frame_events([make_face(nose_offset=-13)], 640, SETTINGS) == ["head_turned"]  # 0,43
    assert frame_events([make_face(nose_offset=-12)], 640, SETTINGS) == []  # 0,40


# --- Regroupement en segments ----------------------------------------------


def results_from(flags, period=0.2):
    """Une image toutes les ``period`` secondes ; ``True`` = aucun visage."""
    return [
        FrameResult(index=i, time_s=i * period, events=["no_face"] if flag else [])
        for i, flag in enumerate(flags)
    ]


def test_consecutive_frames_form_one_segment():
    segments = build_segments(results_from([0, 1, 1, 1, 1, 1, 1, 0]), 0.2, SETTINGS)
    assert [(s["type"], s["start_s"], s["end_s"]) for s in segments] == [("no_face", 0.2, 1.4)]


def test_short_gaps_are_bridged_and_long_gaps_split():
    bridged = build_segments(results_from([1] * 5 + [0, 0] + [1] * 5), 0.2, SETTINGS)
    assert len(bridged) == 1 and bridged[0]["end_s"] == pytest.approx(2.4)
    split = build_segments(results_from([1] * 5 + [0] * 4 + [1] * 5), 0.2, SETTINGS)
    assert [(s["start_s"], s["end_s"]) for s in split] == [(0.0, 1.0), (1.8, 2.8)]


def test_segments_shorter_than_minimum_are_dropped():
    assert build_segments(results_from([0, 1, 1, 0, 0, 0, 0]), 0.2, SETTINGS) == []


# --- Lecture de fichiers -----------------------------------------------------


class NoFaceDetector:
    def detect(self, frame):
        return []


def write_blank_video(path, seconds=3, fps=10, size=(160, 120)):
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), fps, size)
    for _ in range(seconds * fps):
        writer.write(np.zeros((size[1], size[0], 3), np.uint8))
    writer.release()


def test_unreadable_file_raises(tmp_path):
    bogus = tmp_path / "bogus.mp4"
    bogus.write_bytes(b"pas une video")
    with pytest.raises(VideoReadError):
        analyze_video(bogus, detector=NoFaceDetector())


def test_report_structure_on_empty_scene(tmp_path):
    video = tmp_path / "blank.mp4"
    write_blank_video(video)
    report = analyze_video(video, detector=NoFaceDetector())
    assert report["video"] == {
        "frames": 30,
        "fps": 10.0,
        "duration_s": 3.0,
        "width": 160,
        "height": 120,
    }
    assert report["analyzed_frames"] == 15  # 5 images/s sur une vidéo à 10 images/s
    assert report["frames_with_face"] == 0
    assert report["flagged"] is True
    assert [(e["type"], e["start_s"], e["end_s"]) for e in report["events"]] == [
        ("no_face", 0.0, 3.0)
    ]


# --- Détecteur réel (modèle YuNet) ------------------------------------------


def test_detector_finds_the_synthetic_face(model_path):
    from demo.synthetic_video import HEIGHT, WIDTH, draw_face

    frame = np.full((HEIGHT, WIDTH, 3), 205, np.uint8)
    draw_face(frame, 240, 170, 70)
    faces = YuNetFaceDetector(model_path).detect(frame)
    assert len(faces) == 1
    x, y, w, h = faces[0].box
    assert x < 240 < x + w and y < 170 < y + h  # coordonnées ramenées à l'image d'origine


def test_pipeline_recovers_the_synthetic_scenario(model_path, synthetic_video):
    path, truth = synthetic_video
    report = analyze_video(path, detector=YuNetFaceDetector(model_path))
    found = [(e["type"], e["start_s"], e["end_s"]) for e in report["events"]]
    expected = [(t["type"], t["start_s"], t["end_s"]) for t in truth]
    assert len(found) == len(expected)
    for (f_type, f_start, f_end), (e_type, e_start, e_end) in zip(found, expected, strict=True):
        assert f_type == e_type
        assert f_start == pytest.approx(e_start, abs=0.4)
        assert f_end == pytest.approx(e_end, abs=0.4)
