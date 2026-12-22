import tempfile
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, File, HTTPException, UploadFile

from services.video_analysis import InsufficientFramesError, VideoReadError, analyze_video

router = APIRouter()

MAX_UPLOAD_BYTES = 200 * 1024 * 1024
CHUNK_BYTES = 1024 * 1024
ALLOWED_SUFFIXES = {".mp4", ".avi", ".mov", ".mkv", ".webm", ".m4v"}


@router.post("/analyze")
def analyze(file: Annotated[UploadFile, File(description="Vidéo de l'examen")]) -> dict:
    """Analyse une vidéo envoyée et renvoie les passages à revoir.

    La vidéo est écrite dans un dossier temporaire, analysée puis supprimée :
    rien n'est conservé côté serveur.
    """
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in ALLOWED_SUFFIXES:
        raise HTTPException(
            status_code=415,
            detail=f"Format non pris en charge ({suffix or 'sans extension'}). "
            f"Formats acceptés : {', '.join(sorted(ALLOWED_SUFFIXES))}.",
        )

    with tempfile.TemporaryDirectory(prefix="detection_triche_") as tmp_dir:
        video_path = Path(tmp_dir) / f"upload{suffix}"
        written = 0
        with video_path.open("wb") as out:
            while chunk := file.file.read(CHUNK_BYTES):
                written += len(chunk)
                if written > MAX_UPLOAD_BYTES:
                    raise HTTPException(
                        status_code=413, detail="Vidéo trop volumineuse (200 Mo maximum)."
                    )
                out.write(chunk)
        try:
            return analyze_video(video_path)
        except InsufficientFramesError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        except VideoReadError as exc:
            raise HTTPException(status_code=400, detail="Vidéo illisible.") from exc
