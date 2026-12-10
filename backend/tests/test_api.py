"""Tests de l'API HTTP."""

import pytest
from fastapi.testclient import TestClient

from main import app


@pytest.fixture(scope="module")
def client():
    return TestClient(app)


def test_root_and_health(client):
    assert client.get("/").status_code == 200
    assert client.get("/api/health").json() == {"status": "ok"}


def test_rejects_unsupported_extension(client):
    response = client.post("/api/video/analyze", files={"file": ("notes.txt", b"bonjour")})
    assert response.status_code == 415


def test_rejects_unreadable_video(client, model_path):
    response = client.post("/api/video/analyze", files={"file": ("cassee.mp4", b"\x00" * 64)})
    assert response.status_code == 400


def test_analyzes_uploaded_video(client, model_path, synthetic_video):
    path, truth = synthetic_video
    with path.open("rb") as video:
        response = client.post(
            "/api/video/analyze", files={"file": ("examen.mp4", video, "video/mp4")}
        )
    assert response.status_code == 200
    report = response.json()
    assert report["flagged"] is True
    assert [e["type"] for e in report["events"]] == [t["type"] for t in truth]
