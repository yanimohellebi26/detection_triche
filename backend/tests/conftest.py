import pytest

from demo.synthetic_video import write_video
from services.face_detector import ensure_model


@pytest.fixture(scope="session")
def model_path():
    """Modèle YuNet (téléchargé une fois) ; les tests qui en dépendent sont ignorés hors ligne."""
    try:
        return ensure_model()
    except OSError as exc:  # pas de réseau : on ignore plutôt que d'échouer
        pytest.skip(f"Modèle YuNet indisponible : {exc}")


@pytest.fixture(scope="session")
def synthetic_video(tmp_path_factory):
    """Vidéo synthétique de 24 s et sa vérité terrain."""
    path = tmp_path_factory.mktemp("video") / "exam_synthetic.mp4"
    truth = write_video(path)
    return path, truth
