"""Orchestrates model training, Joblib loading, user profile cache refresh, and recommendations."""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from threading import Lock
from typing import Optional

import pandas as pd

from app.config import settings
from app.models.collaborative_model import CollaborativeFilteringModel
from app.models.content_model import ContentBasedModel
from app.models.hybrid_model import HybridRecommendationModel
from app.services.data_loader import (
    load_all_ratings_dataframe,
    load_movies_dataframe,
    load_user_context,
)
from app.services.preprocessing import preprocess_movies_dataframe

logger = logging.getLogger(__name__)


class MLRuntimeState:
    """In-memory holder for loaded Joblib ML models and cached user profiles."""

    def __init__(self) -> None:
        self._lock = Lock()
        self.content_model = ContentBasedModel()
        self.collaborative_model = CollaborativeFilteringModel()
        self.movies_df: Optional[pd.DataFrame] = None
        self.user_profile_cache: dict[int, dict] = {}
        self.model_version: str = "untrained"

    def load_artifacts_if_available(self) -> bool:
        """Loads persisted Joblib artifacts from trained_models/ without retraining."""
        with self._lock:
            content_ok = self.content_model.load()
            self.collaborative_model.load()
            if settings.metadata_path.exists():
                try:
                    meta = json.loads(settings.metadata_path.read_text(encoding="utf-8"))
                    self.model_version = str(meta.get("model_version", "loaded"))
                except Exception:
                    self.model_version = "loaded"
            return content_ok

    def ensure_ready(self) -> None:
        """Ensures movie DataFrame and TF-IDF model are loaded into memory."""
        if self.movies_df is None or self.movies_df.empty:
            raw_movies = load_movies_dataframe()
            self.movies_df = preprocess_movies_dataframe(raw_movies)

        if not self.content_model.is_trained:
            if not self.load_artifacts_if_available():
                self.train_and_persist_models()

    def train_and_persist_models(self) -> dict:
        """Trains content-based & collaborative models from real SQL data and saves via Joblib."""
        with self._lock:
            raw_movies = load_movies_dataframe()
            self.movies_df = preprocess_movies_dataframe(raw_movies)
            content_stats = self.content_model.fit(raw_movies)

            ratings_df = load_all_ratings_dataframe()
            cf_stats = self.collaborative_model.fit(ratings_df)

            artifacts = self.content_model.save()
            artifacts.append(self.collaborative_model.save())

            self.model_version = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
            meta = {
                "model_version": self.model_version,
                "trained_at": datetime.now(timezone.utc).isoformat(),
                "weights": settings.weights.as_dict(),
                **content_stats,
                **cf_stats,
            }
            settings.metadata_path.parent.mkdir(parents=True, exist_ok=True)
            settings.metadata_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")
            self.user_profile_cache.clear()
            logger.info("Saved trained ML artifacts (%s): %s", self.model_version, artifacts)
            return {**meta, "artifacts": artifacts}

    def refresh_user_profile(self, user_id: int) -> dict:
        """Reloads a user's real preferences, ratings, favourites, and watch history from SQL."""
        ctx = load_user_context(user_id)
        self.user_profile_cache[int(user_id)] = ctx
        return ctx

    def get_user_profile(self, user_id: int) -> dict:
        uid = int(user_id)
        if uid not in self.user_profile_cache:
            return self.refresh_user_profile(uid)
        return self.user_profile_cache[uid]


_runtime_state = MLRuntimeState()


def get_runtime_state() -> MLRuntimeState:
    return _runtime_state


def get_personalized_recommendations(user_id: int, limit: int = 10) -> dict:
    """Public recommendation entry point matching the CineMatch ML specification.

    1. Retrieves the user's favourite genres, ratings, favourites, and watch history from SQL.
    2. Runs the HybridRecommendationModel (Content + Genre + CF + Popularity + Recency).
    3. Excludes watched & rated movies.
    4. Returns ranked recommendations with normalized scores and explanations.
    """
    state = get_runtime_state()
    state.ensure_ready()

    user_ctx = state.refresh_user_profile(user_id)
    hybrid = HybridRecommendationModel(
        content_model=state.content_model,
        collaborative_model=state.collaborative_model,
        weights=settings.weights,
    )
    is_cold_start, recs = hybrid.recommend(
        movies_df=state.movies_df if state.movies_df is not None else pd.DataFrame(),
        user_context=user_ctx,
        limit=limit,
    )

    return {
        "user_id": int(user_id),
        "engine": "python_hybrid_ml",
        "is_cold_start": is_cold_start,
        "weights": settings.weights.as_dict(),
        "recommendations": recs,
    }


def update_user_profile(user_id: int) -> dict:
    """Refreshes a single user's cached ML profile after new ratings or preference edits."""
    state = get_runtime_state()
    ctx = state.refresh_user_profile(user_id)
    # Also refresh collaborative matrix lightly when ratings exist
    try:
        ratings_df = load_all_ratings_dataframe()
        if not ratings_df.empty:
            state.collaborative_model.fit(ratings_df)
            state.collaborative_model.save()
    except Exception as exc:
        logger.warning("Skipped CF matrix refresh for user %d: %s", user_id, exc)
    return {
        "status": "updated",
        "user_id": int(user_id),
        "preferred_genres_count": len(ctx["preferred_genres"]),
        "ratings_count": len(ctx["ratings"]),
        "watched_count": len(ctx["watched"]),
    }
