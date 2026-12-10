import os

import pytest

from demo.synthetic_video import write_video
from services.face_detector import ensure_model


@pytest.fixture(scope="session")
def model_path():
    """Modèle YuNet (téléchargé une fois).

    Hors ligne, les tests qui en dépendent sont ignorés ; en intégration continue
    (variable ``CI``), l'absence du modèle est une erreur.
    """
    try:
        return ensure_model()
    except OSError as exc:
        if os.environ.get("CI"):
            raise
        pytest.skip(f"Modèle YuNet indisponible : {exc}")


@pytest.fixture(scope="session")
def synthetic_video(tmp_path_factory):
    """Vidéo synthétique de 24 s et sa vérité terrain."""
    path = tmp_path_factory.mktemp("video") / "exam_synthetic.mp4"
    truth = write_video(path)
    return path, truth
