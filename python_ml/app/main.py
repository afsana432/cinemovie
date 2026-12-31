"""FastAPI entry point for the CineMatch Python AI/ML Recommendation Service."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routes.recommendation_routes import router as recommendation_router
from app.services.recommendation_service import get_runtime_state

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Loads persisted Joblib models at startup without forcing eager database crashes."""
    state = get_runtime_state()
    loaded = state.load_artifacts_if_available()
    logger.info("CineMatch Python ML service started (artifacts_loaded=%s).", loaded)
    yield
    logger.info("CineMatch Python ML service shutting down.")


app = FastAPI(
    title="CineMatch ML Recommendation API",
    description="Hybrid movie recommendation service using TF-IDF, Cosine Similarity, and Collaborative Filtering.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-ML-API-Key"],
)

app.include_router(recommendation_router)


@app.get("/")
def root() -> dict[str, str]:
    return {"service": "cinematch-python-ml", "health": "/ml/health"}
