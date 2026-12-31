"""Content-Based Filtering model using Scikit-learn TF-IDF Vectorizer & Cosine Similarity."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Optional

import joblib
import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.config import settings
from app.services.preprocessing import preprocess_movies_dataframe

logger = logging.getLogger(__name__)


class ContentBasedModel:
    """Builds and persists TF-IDF movie vectors and computes cosine similarity."""

    def __init__(self) -> None:
        self.vectorizer: Optional[TfidfVectorizer] = None
        self.movie_vectors = None
        self.movie_ids: list[int] = []
        self.id_to_index: dict[int, int] = {}

    @property
    def is_trained(self) -> bool:
        return self.vectorizer is not None and self.movie_vectors is not None and len(self.movie_ids) > 0

    def fit(self, raw_movies_df: pd.DataFrame) -> dict[str, int]:
        """Preprocesses movie metadata and trains the TF-IDF feature matrix."""
        df = preprocess_movies_dataframe(raw_movies_df)
        if df.empty:
            raise ValueError("Cannot train ContentBasedModel on an empty movies dataset.")

        self.vectorizer = TfidfVectorizer(
            max_features=settings.tfidf_max_features,
            ngram_range=(1, 2),
            stop_words="english",
            sublinear_tf=True,
        )
        self.movie_vectors = self.vectorizer.fit_transform(df["feature_soup"].tolist())
        self.movie_ids = df["movie_id"].astype(int).tolist()
        self.id_to_index = {mid: idx for idx, mid in enumerate(self.movie_ids)}

        vocab_size = len(self.vectorizer.vocabulary_)
        logger.info(
            "Trained TF-IDF content model on %d movies (vocabulary=%d).",
            len(self.movie_ids),
            vocab_size,
        )
        return {"movies_indexed": len(self.movie_ids), "vocabulary_size": vocab_size}

    def save(
        self,
        vectorizer_path: Path = settings.vectorizer_path,
        vectors_path: Path = settings.movie_vectors_path,
        index_path: Path = settings.movie_index_path,
    ) -> list[str]:
        """Saves trained TF-IDF vectorizer, matrix, and ID mapping using Joblib."""
        if not self.is_trained:
            raise RuntimeError("ContentBasedModel must be trained before saving.")
        vectorizer_path.parent.mkdir(parents=True, exist_ok=True)
        joblib.dump(self.vectorizer, vectorizer_path)
        joblib.dump(self.movie_vectors, vectors_path)
        joblib.dump({"movie_ids": self.movie_ids}, index_path)
        return [vectorizer_path.name, vectors_path.name, index_path.name]

    def load(
        self,
        vectorizer_path: Path = settings.vectorizer_path,
        vectors_path: Path = settings.movie_vectors_path,
        index_path: Path = settings.movie_index_path,
    ) -> bool:
        """Loads previously trained Joblib artifacts if present."""
        if not (vectorizer_path.exists() and vectors_path.exists() and index_path.exists()):
            return False
        self.vectorizer = joblib.load(vectorizer_path)
        self.movie_vectors = joblib.load(vectors_path)
        meta = joblib.load(index_path)
        self.movie_ids = [int(mid) for mid in meta.get("movie_ids", [])]
        self.id_to_index = {mid: idx for idx, mid in enumerate(self.movie_ids)}
        logger.info("Loaded Joblib TF-IDF model for %d movies.", len(self.movie_ids))
        return self.is_trained

    def get_similar_movie_scores(self, movie_id: int, limit: int = 10) -> list[tuple[int, float]]:
        """Computes cosine similarity of one movie against all others, excluding itself."""
        if not self.is_trained:
            return []
        idx = self.id_to_index.get(int(movie_id))
        if idx is None:
            return []

        sims = cosine_similarity(self.movie_vectors[idx], self.movie_vectors).ravel()
        sims[idx] = -1.0  # Exclude target movie itself

        top_indices = np.argsort(sims)[::-1][:limit]
        results: list[tuple[int, float]] = []
        for i in top_indices:
            score = float(sims[i])
            if score >= 0.0:
                results.append((self.movie_ids[int(i)], round(max(0.0, min(1.0, score)), 4)))
        return results

    def compute_user_profile_similarity(
        self,
        positive_movie_weights: dict[int, float],
    ) -> tuple[dict[int, float], dict[int, Optional[int]]]:
        """Computes cosine similarity between each movie and the user's weighted liked movies.

        Returns:
          - map of movie_id -> normalized similarity in [0, 1]
          - map of movie_id -> closest seed movie_id for generating accurate explanations
        """
        if not self.is_trained or not positive_movie_weights:
            return {}, {}

        seed_ids = [mid for mid, w in positive_movie_weights.items() if mid in self.id_to_index and w > 0]
        if not seed_ids:
            return {}, {}

        seed_indices = [self.id_to_index[mid] for mid in seed_ids]
        seed_weights = np.array([positive_movie_weights[mid] for mid in seed_ids], dtype=np.float64)
        seed_weights = seed_weights / max(1e-9, seed_weights.sum())

        sim_matrix = cosine_similarity(self.movie_vectors[seed_indices], self.movie_vectors)
        weighted_scores = np.average(sim_matrix, axis=0, weights=seed_weights)
        best_seed_idx = np.argmax(sim_matrix, axis=0)

        score_map: dict[int, float] = {}
        closest_map: dict[int, Optional[int]] = {}
        for col_idx, mid in enumerate(self.movie_ids):
            score_map[mid] = float(np.clip(weighted_scores[col_idx], 0.0, 1.0))
            closest_map[mid] = seed_ids[int(best_seed_idx[col_idx])]

        return score_map, closest_map
