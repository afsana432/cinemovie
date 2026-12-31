"""User-User Collaborative Filtering model using Cosine Similarity over the rating matrix."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Optional

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics.pairwise import cosine_similarity

from app.config import settings

logger = logging.getLogger(__name__)


class CollaborativeFilteringModel:
    """Computes user-to-user taste similarities and predicts interest scores for unseen movies.

    Gracefully handles sparse data and cold-start users by returning empty predictions
    so the Hybrid Model falls back smoothly to Content-Based Filtering and Genre Preferences.
    """

    def __init__(self) -> None:
        self.rating_matrix: Optional[pd.DataFrame] = None
        self.user_mean_ratings: dict[int, float] = {}
        self.user_similarity: Optional[np.ndarray] = None
        self.user_ids: list[int] = []
        self.user_id_to_idx: dict[int, int] = {}

    @property
    def is_ready(self) -> bool:
        return (
            self.rating_matrix is not None
            and self.user_similarity is not None
            and len(self.user_ids) >= 2
        )

    def fit(self, ratings_df: pd.DataFrame) -> dict[str, int]:
        """Builds a mean-centered user-movie rating matrix and user similarity matrix."""
        if ratings_df.empty:
            self.rating_matrix = None
            self.user_similarity = None
            self.user_ids = []
            self.user_id_to_idx = {}
            self.user_mean_ratings = {}
            return {"users_in_matrix": 0, "ratings_used": 0}

        clean_df = ratings_df.copy()
        clean_df["user_id"] = pd.to_numeric(clean_df["user_id"], errors="coerce")
        clean_df["movie_id"] = pd.to_numeric(clean_df["movie_id"], errors="coerce")
        clean_df["rating_value"] = pd.to_numeric(clean_df["rating_value"], errors="coerce")
        clean_df = clean_df.dropna(subset=["user_id", "movie_id", "rating_value"])
        clean_df["user_id"] = clean_df["user_id"].astype(int)
        clean_df["movie_id"] = clean_df["movie_id"].astype(int)
        clean_df["rating_value"] = clean_df["rating_value"].clip(1.0, 5.0)
        clean_df = clean_df.drop_duplicates(subset=["user_id", "movie_id"], keep="last")

        pivot = clean_df.pivot(index="user_id", columns="movie_id", values="rating_value")
        self.user_ids = [int(uid) for uid in pivot.index.tolist()]
        self.user_id_to_idx = {uid: idx for idx, uid in enumerate(self.user_ids)}

        # Mean-center each user's ratings to remove strict/generous grading bias
        row_means = pivot.mean(axis=1).fillna(3.0)
        self.user_mean_ratings = {int(uid): float(val) for uid, val in row_means.items()}
        centered = pivot.sub(row_means, axis=0).fillna(0.0)

        self.rating_matrix = pivot
        if len(self.user_ids) >= 2:
            self.user_similarity = cosine_similarity(centered.values)
            np.fill_diagonal(self.user_similarity, 0.0)
        else:
            self.user_similarity = np.zeros((len(self.user_ids), len(self.user_ids)), dtype=np.float64)

        logger.info(
            "Trained collaborative model: %d users, %d movies, %d ratings.",
            len(self.user_ids),
            pivot.shape[1],
            len(clean_df),
        )
        return {"users_in_matrix": len(self.user_ids), "ratings_used": len(clean_df)}

    def save(self, path: Path = settings.collaborative_path) -> str:
        path.parent.mkdir(parents=True, exist_ok=True)
        joblib.dump(
            {
                "rating_matrix": self.rating_matrix,
                "user_mean_ratings": self.user_mean_ratings,
                "user_similarity": self.user_similarity,
                "user_ids": self.user_ids,
            },
            path,
        )
        return path.name

    def load(self, path: Path = settings.collaborative_path) -> bool:
        if not path.exists():
            return False
        data = joblib.load(path)
        self.rating_matrix = data.get("rating_matrix")
        self.user_mean_ratings = data.get("user_mean_ratings", {})
        self.user_similarity = data.get("user_similarity")
        self.user_ids = data.get("user_ids", [])
        self.user_id_to_idx = {int(uid): idx for idx, uid in enumerate(self.user_ids)}
        return self.is_ready

    def predict_ratings_for_user(self, user_id: int) -> dict[int, float]:
        """Predicts normalized [0, 1] collaborative preference scores for movies rated by peers."""
        if not self.is_ready or self.rating_matrix is None or self.user_similarity is None:
            return {}

        idx = self.user_id_to_idx.get(int(user_id))
        if idx is None:
            return {}

        sims = self.user_similarity[idx]
        positive_peer_indices = np.where(sims > 0.0)[0]
        if positive_peer_indices.size == 0:
            return {}

        # Select top-K most similar neighbours
        sorted_peers = positive_peer_indices[np.argsort(sims[positive_peer_indices])[::-1]][
            : settings.cf_neighbors
        ]
        target_mean = self.user_mean_ratings.get(int(user_id), 3.0)

        predictions: dict[int, float] = {}
        for movie_id in self.rating_matrix.columns:
            weighted_sum = 0.0
            sim_sum = 0.0
            for peer_idx in sorted_peers:
                peer_uid = self.user_ids[int(peer_idx)]
                peer_rating = self.rating_matrix.loc[peer_uid, movie_id]
                if pd.notna(peer_rating):
                    sim = float(sims[peer_idx])
                    peer_mean = self.user_mean_ratings.get(peer_uid, 3.0)
                    weighted_sum += sim * (float(peer_rating) - peer_mean)
                    sim_sum += abs(sim)
            if sim_sum > 1e-6:
                predicted_stars = float(np.clip(target_mean + weighted_sum / sim_sum, 1.0, 5.0))
                predictions[int(movie_id)] = (predicted_stars - 1.0) / 4.0  # Scale [1..5] -> [0..1]

        return predictions

    def predict_single_rating(self, user_id: int, movie_id: int) -> Optional[float]:
        """Predicts a raw 1–5 star rating for offline RMSE evaluation."""
        scores = self.predict_ratings_for_user(user_id)
        norm = scores.get(int(movie_id))
        if norm is None:
            return None
        return round(1.0 + norm * 4.0, 4)
