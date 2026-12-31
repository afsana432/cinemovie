"""Configuration for the CineMatch Python AI/ML Recommendation Service."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
# Load python_ml/.env first if present, falling back to project root .env
load_dotenv(BASE_DIR / ".env")
load_dotenv(BASE_DIR.parent / ".env")


@dataclass(frozen=True)
class HybridWeights:
    """Configurable weights for the hybrid recommendation scoring formula.

    Final Score =
      (Content Similarity * 0.35) +
      (Genre Preference * 0.25) +
      (Collaborative Filtering * 0.20) +
      (Movie Popularity * 0.10) +
      (Recency * 0.10)
    """

    content_similarity: float = 0.35
    genre_preference: float = 0.25
    collaborative_filtering: float = 0.20
    popularity: float = 0.10
    recency: float = 0.10

    def as_dict(self) -> dict[str, float]:
        return {
            "content_similarity": self.content_similarity,
            "genre_preference": self.genre_preference,
            "collaborative_filtering": self.collaborative_filtering,
            "popularity": self.popularity,
            "recency": self.recency,
        }


@dataclass(frozen=True)
class Settings:
    """Runtime settings read exclusively from environment variables."""

    # Database configuration: supports either PostgreSQL (Cloud SQL / local) or MySQL (cinematch_db)
    db_dialect: str = os.getenv("ML_DB_DIALECT", "auto").strip().lower()
    db_host: str = os.getenv("DB_HOST") or os.getenv("SQL_HOST", "localhost")
    db_port: str = os.getenv("DB_PORT", "")
    db_user: str = os.getenv("DB_USER") or os.getenv("SQL_USER", "")
    db_password: str = os.getenv("DB_PASSWORD") or os.getenv("SQL_PASSWORD", "")
    db_name: str = os.getenv("DB_NAME") or os.getenv("SQL_DB_NAME", "cinematch_db")

    # Service security: shared internal API key required on /ml/* endpoints (except /ml/health)
    ml_service_api_key: str = os.getenv("ML_SERVICE_API_KEY", "").strip()
    allowed_origins: list[str] = field(
        default_factory=lambda: [
            origin.strip()
            for origin in os.getenv("ML_ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
            if origin.strip()
        ]
    )

    # Server & artifact paths
    host: str = os.getenv("ML_HOST", "127.0.0.1")
    port: int = int(os.getenv("ML_PORT", "8000"))
    trained_models_dir: Path = BASE_DIR / "trained_models"
    vectorizer_path: Path = BASE_DIR / "trained_models" / "tfidf_vectorizer.joblib"
    movie_vectors_path: Path = BASE_DIR / "trained_models" / "movie_vectors.joblib"
    movie_index_path: Path = BASE_DIR / "trained_models" / "movie_index.joblib"
    collaborative_path: Path = BASE_DIR / "trained_models" / "collaborative_model.joblib"
    metadata_path: Path = BASE_DIR / "trained_models" / "model_metadata.json"

    # TF-IDF & Collaborative parameters
    tfidf_max_features: int = int(os.getenv("TFIDF_MAX_FEATURES", "5000"))
    min_cf_ratings: int = int(os.getenv("MIN_CF_RATINGS", "3"))
    cf_neighbors: int = int(os.getenv("CF_NEIGHBORS", "10"))
    weights: HybridWeights = field(default_factory=HybridWeights)


settings = Settings()
