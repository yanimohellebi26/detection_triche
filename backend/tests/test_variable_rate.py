"""Vidéos à cadence variable : horodatage réel, échantillonnage et erreur explicite."""

import math
import random
from pathlib import Path

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from demo.synthetic_video import ground_truth
from main import app
from services.face_detector import YuNetFaceDetector
from services.video_analysis import (
    FrameClock,
    FrameResult,
    InsufficientFramesError,
    Settings,
    analyze_video,
    build_segments,
)

DEMO_VIDEO = Path(__file__).resolve().parents[2] / "frontend/public/demo/exam_synthetic.webm"

# Identifiants EBML/Matroska utiles
SEGMENT, TRACKS, TRACK_ENTRY, CLUSTER, BLOCK_GROUP = (
    0x18538067,
    0x1654AE6B,
    0xAE,
    0x1F43B675,
    0xA0,
)
DEFAULT_DURATION, SIMPLE_BLOCK, BLOCK = 0x23E383, 0xA3, 0xA1


def _vint(data, pos, keep_marker):
    """Lit un entier EBML à longueur variable ; renvoie (valeur, position suivante)."""
    length = 9 - data[pos].bit_length()
    value = int.from_bytes(data[pos : pos + length], "big")
    return (value if keep_marker else value & ~(1 << (7 * length))), pos + length


def _elements(data, pos, end):
    """Éléments EBML utiles : (identifiant, début, début du contenu, fin)."""
    while pos < end:
        ident, after_id = _vint(data, pos, keep_marker=True)
        size, body = _vint(data, after_id, keep_marker=False)
        stop = min(body + size, end)
        if ident in (SEGMENT, TRACKS, TRACK_ENTRY, CLUSTER, BLOCK_GROUP):
            yield from _elements(data, body, stop)
        yield ident, pos, body, stop
        pos = stop


def make_irregular(source, target, shift_ms):
    """Retire ``DefaultDuration`` et décale l'horodatage de chaque image (WebM)."""
    data = bytearray(source.read_bytes())
    index = removed = 0
    for ident, start, body, stop in list(_elements(data, 0, len(data))):
        if ident == DEFAULT_DURATION:
            # Remplacé par un élément Void de même taille.
            data[start:stop] = bytes([0xEC, 0x80 | (stop - start - 2)]) + bytes(stop - start - 2)
            removed += 1
        elif ident in (SIMPLE_BLOCK, BLOCK):
            # Numéro de piste (1 octet), puis horodatage relatif signé sur 2 octets.
            stamp = int.from_bytes(data[body + 1 : body + 3], "big", signed=True)
            stamp += shift_ms(index)
            data[body + 1 : body + 3] = stamp.to_bytes(2, "big", signed=True)
            index += 1
    assert removed == 1 and index == 240
    target.write_bytes(data)


@pytest.fixture(scope="module")
def irregular_video(tmp_path_factory):
    path = tmp_path_factory.mktemp("vfr") / "irregular.webm"
    rng = random.Random(0)
    make_irregular(DEMO_VIDEO, path, lambda i: rng.randint(-20, 20) if i else 0)
    return path


class NoFaceDetector:
    def detect(self, frame):
        return []


def test_irregular_webm_keeps_its_duration_and_passages(irregular_video, model_path):
    report = analyze_video(irregular_video, detector=YuNetFaceDetector(model_path))
    assert report["video"]["duration_s"] == pytest.approx(24.0, abs=0.2)
    assert report["video"]["frames"] == 240
    assert report["video"]["fps"] == pytest.approx(10.0, abs=0.1)
    assert report["analyzed_frames"] == pytest.approx(120, abs=3)
    truth = ground_truth()
    assert [e["type"] for e in report["events"]] == [t["type"] for t in truth]
    for event, expected in zip(report["events"], truth, strict=True):
        assert event["start_s"] == pytest.approx(expected["start_s"], abs=0.3)
        assert event["end_s"] == pytest.approx(expected["end_s"], abs=0.3)


def test_too_few_frames_for_the_duration_is_an_error(tmp_path, monkeypatch):
    """Une image toutes les 10 s ne permet pas de conclure : pas de rapport vide."""
    path = tmp_path / "sparse.avi"
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"MJPG"), 10, (160, 120))
    for _ in range(12):
        writer.write(np.zeros((120, 160, 3), np.uint8))
    writer.release()
    monkeypatch.setattr(FrameClock, "tick", _every_ten_seconds())
    with pytest.raises(InsufficientFramesError, match="images"):
        analyze_video(path, detector=NoFaceDetector())


def test_truncated_video_is_an_error(tmp_path):
    path = tmp_path / "truncated.webm"
    data = DEMO_VIDEO.read_bytes()
    path.write_bytes(data[: len(data) // 10])
    with pytest.raises(InsufficientFramesError):
        analyze_video(path, detector=NoFaceDetector())


def _every_ten_seconds():
    times = iter(range(0, 1000, 10))
    return lambda self, _raw_ms: float(next(times))


def test_api_explains_the_insufficient_frames_error(monkeypatch):
    def fail(_path):
        raise InsufficientFramesError("Seulement 2 images analysées pour 24 s de vidéo.")

    monkeypatch.setattr("routes.video.analyze_video", fail)
    response = TestClient(app).post("/api/video/analyze", files={"file": ("a.webm", b"x")})
    assert response.status_code == 422
    assert response.json()["detail"].startswith("Seulement 2 images")


# --- Horloge ------------------------------------------------------------------


def test_clock_follows_real_timestamps_from_the_first_frame():
    clock = FrameClock(1000.0)
    assert [clock.tick(ms) for ms in (500, 620, 700)] == pytest.approx([0.0, 0.12, 0.2])


@pytest.mark.parametrize("raw", [0.0, -1.0, math.nan])
def test_clock_falls_back_to_the_declared_rate(raw):
    clock = FrameClock(10.0)
    assert [clock.tick(raw) for _ in range(4)] == pytest.approx([0.0, 0.1, 0.2, 0.3])


def test_clock_fallback_ignores_an_absurd_rate():
    clock = FrameClock(1000.0)  # cadence annoncée par OpenCV quand le fichier n'en donne pas
    assert [clock.tick(0.0) for _ in range(3)] == pytest.approx([0.0, 0.04, 0.08])


def test_one_second_passage_survives_millisecond_rounding():
    times = [0.0, 0.2, 0.4, 0.6, 0.799]
    results = [FrameResult(index=i, time_s=t, events=["no_face"]) for i, t in enumerate(times)]
    assert len(build_segments(results, 0.2, Settings())) == 1
