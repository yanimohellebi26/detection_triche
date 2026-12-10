import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from routes import video
from services.face_detector import ensure_model

logger = logging.getLogger("detection_triche")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Télécharge le modèle de détection dès le démarrage plutôt qu'à la première requête.
    try:
        logger.info("Modèle de détection prêt : %s", ensure_model())
    except Exception:  # le serveur démarre quand même ; l'erreur réapparaîtra à l'analyse
        logger.exception("Modèle de détection indisponible")
    yield


app = FastAPI(
    title="Détection de triche — aide à la surveillance d'examen",
    description=(
        "Analyse une vidéo d'examen et renvoie les passages à faire vérifier par un humain "
        "(absence, plusieurs visages, visage très proche, tête tournée)."
    ),
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get(
        "CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
    ).split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

app.include_router(video.router, prefix="/api/video", tags=["Analyse vidéo"])


@app.get("/")
def read_root() -> dict:
    return {"message": "API de détection de triche — documentation sur /docs"}


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok"}
