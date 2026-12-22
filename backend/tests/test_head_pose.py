"""Tests de l'évaluation sur la base Pointing'04 (hors ligne, sans les images)."""

import json
from pathlib import Path

import numpy as np
import pytest

from demo.evaluate_head_pose import (
    CONFIGS,
    NAME,
    Sample,
    calibrate,
    confusion,
    ensure_archive,
    paste_face,
)
from services.face_detector import YuNetFaceDetector
from services.video_analysis import Settings

REPORT = Path(__file__).resolve().parents[2] / "docs" / "evaluation_pointing04.json"


def sample(pan, yaw):
    return Sample(person=1, tilt=0, pan=pan, faces=0 if yaw is None else 1, yaw=yaw)


def test_file_name_gives_person_and_angles():
    match = NAME.search("Person08/person08123-30+45.jpg")
    assert match.groups() == ("08", "1", "23", "-30", "+45")
    assert NAME.search("Front/personne06246+0+0.jpg") is None


def test_missed_face_counts_as_missed_turn():
    samples = [sample(90, None), sample(-45, 0.8), sample(30, 0.5), sample(0, 0.1)]
    result = confusion(samples, 0.4, 45)
    assert [result[key] for key in ("tp", "fp", "fn", "tn")] == [1, 1, 1, 1]
    assert result["recall"] == result["specificity"] == 0.5


def test_calibration_separates_the_two_classes():
    threshold = calibrate([sample(0, 0.1), sample(30, 0.3), sample(45, 0.5), sample(-90, 0.9)])
    assert 0.3 <= threshold < 0.5


def test_pasted_image_keeps_the_frame_size():
    image = np.zeros((288, 384, 3), np.uint8)
    assert paste_face(image, 0.1).shape == paste_face(image, 8).shape == (720, 1280, 3)


def test_modified_archive_is_rejected(tmp_path):
    archive = tmp_path / "archive.tar.gz"
    archive.write_bytes(b"autre contenu")
    with pytest.raises(RuntimeError):
        ensure_archive(archive)


def test_settings_match_the_published_report(model_path):
    """Les réglages par défaut sont ceux que justifie le rapport versionné."""
    report = json.loads(REPORT.read_text(encoding="utf-8"))
    detector = YuNetFaceDetector(model_path)
    assert (detector.max_side, detector.fallback_side) == CONFIGS["640+320"]
    chosen = report["configs"]["640+320"]["calibrated_threshold"]
    assert chosen == Settings().yaw_threshold
