"""Hybrid Movie Recommendation Model combining Content-Based, Genre Preference,
Collaborative Filtering, Popularity, and Recency signals.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from app.config import HybridWeights, settings
from app.models.collaborative_model import CollaborativeFilteringModel
from app.models.content_model import ContentBasedModel
from app.utils.scoring import (
    build_explanation,
    compute_recency_score,
    min_max_normalize,
    rating_to_affinity_delta,
)


class HybridRecommendationModel:
    """Weighted hybrid recommender with cold-start handling and transparent explanations."""

    def __init__(
        self,
        content_model: ContentBasedModel,
        collaborative_model: CollaborativeFilteringModel,
        weights: HybridWeights = settings.weights,
    ) -> None:
        self.content_model = content_model
        self.collaborative_model = collaborative_model
        self.weights = weights

    def recommend(
        self,
        movies_df: pd.DataFrame,
        user_context: dict,
        limit: int = 10,
    ) -> tuple[bool, list[dict]]:
        """Ranks eligible unseen movies using the 5-signal hybrid formula."""
        if movies_df.empty:
            return True, []

        preferred_genres = {g.strip().lower(): g.strip() for g in user_context.get("preferred_genres", [])}
        user_ratings: dict[int, int] = user_context.get("ratings", {})
        user_favs: set[int] = set(user_context.get("favourites", []))
        watched_ids: set[int] = set(user_context.get("watched", []))
        excluded_ids = watched_ids | set(user_ratings.keys())

        # Positive seed movies for TF-IDF profile similarity (4-5 stars or favourited)
        positive_weights: dict[int, float] = {}
        for mid, stars in user_ratings.items():
            if stars >= 4:
                positive_weights[mid] = 1.5 if stars == 5 else 1.0
        for mid in user_favs:
            positive_weights[mid] = max(positive_weights.get(mid, 0.0), 1.25)

        content_sim_map, closest_seed_map = self.content_model.compute_user_profile_similarity(
            positive_weights
        )
        collab_map = self.collaborative_model.predict_ratings_for_user(user_context["user_id"])

        # Learn directional genre affinity from the user's real SQL ratings & favourites
        movie_row_by_id = {int(row["movie_id"]): row for _, row in movies_df.iterrows()}
        genre_affinity: dict[str, float] = {}
        for mid, stars in user_ratings.items():
            row = movie_row_by_id.get(mid)
            if row is None:
                continue
            delta = rating_to_affinity_delta(stars)
            for g in row.get("genres_list", []):
                genre_affinity[g] = genre_affinity.get(g, 0.0) + delta
        for mid in user_favs:
            row = movie_row_by_id.get(mid)
            if row is None:
                continue
            for g in row.get("genres_list", []):
                genre_affinity[g] = genre_affinity.get(g, 0.0) + 1.0

        max_abs_aff = max([1.0] + [abs(v) for v in genre_affinity.values()])

        is_cold_start = len(user_ratings) == 0 and len(user_favs) == 0

        # Normalize global popularity + catalog rating cleanly using NumPy
        pop_raw = movies_df["popularity"].to_numpy(dtype=np.float64)
        rating_raw = movies_df["rating"].to_numpy(dtype=np.float64)
        pop_norm_arr = min_max_normalize(pop_raw, floor=0.1) * 0.65 + np.clip(rating_raw / 10.0, 0.0, 1.0) * 0.35
        pop_by_id = {
            int(mid): float(pop_norm_arr[i])
            for i, mid in enumerate(movies_df["movie_id"].tolist())
        }

        candidates = movies_df[~movies_df["movie_id"].isin(excluded_ids)]
        if candidates.empty:
            candidates = movies_df

        scored_items: list[dict] = []
        w = self.weights
        has_cf_signal = len(collab_map) > 0

        for _, row in candidates.iterrows():
            mid = int(row["movie_id"])
            title = str(row["title"])
            genres_list: list[str] = list(row.get("genres_list", []))
            rating = float(row.get("rating", 0.0))
            release_date = str(row.get("release_date", ""))

            # 1. Genre Preference (0..1): combines selected favourite genres + learned rating affinity
            matched_pref_genres = [
                preferred_genres[g.lower()] for g in genres_list if g.lower() in preferred_genres
            ]
            if preferred_genres and genres_list:
                pref_ratio = len(matched_pref_genres) / min(len(genres_list), 3)
                pref_score = min(1.0, 0.15 + 0.85 * pref_ratio)
            else:
                pref_score = float(np.clip(rating / 10.0, 0.2, 1.0))

            top_affinity_genre = None
            if genre_affinity and genres_list:
                aff_vals = []
                best_aff = -1e9
                for g in genres_list:
                    val = genre_affinity.get(g, 0.0)
                    aff_vals.append(val)
                    if val > best_aff and val > 0:
                        best_aff = val
                        top_affinity_genre = g
                avg_aff = float(np.mean(aff_vals))
                learned_score = float(np.clip(0.5 + (avg_aff / max_abs_aff) * 0.5, 0.05, 1.0))
                genre_score = pref_score * 0.55 + learned_score * 0.45
            else:
                genre_score = pref_score

            # 2. Content Similarity (0..1) from TF-IDF cosine vectors
            if content_sim_map:
                content_score = float(content_sim_map.get(mid, 0.0))
                # Gently scale sparse TF-IDF cosine values so meaningful matches span [0.2, 1.0]
                if content_score > 0:
                    content_score = float(np.clip(content_score * 1.65, 0.0, 1.0))
            else:
                # Cold-start: content signal gracefully blends genre match & catalog quality
                content_score = float(np.clip(genre_score * 0.75 + (rating / 10.0) * 0.25, 0.0, 1.0))

            # 3. Collaborative Filtering (0..1)
            if has_cf_signal and mid in collab_map:
                cf_score = float(collab_map[mid])
            else:
                # Graceful fallback when user/movie lacks peer overlap
                cf_score = float(np.clip(genre_score * 0.5 + (rating / 10.0) * 0.5, 0.0, 1.0))

            # 4. Popularity & 5. Recency (0..1)
            pop_score = float(pop_by_id.get(mid, 0.5))
            recency_score = compute_recency_score(release_date)

            # Final weighted score [0..1]
            total = (
                content_score * w.content_similarity
                + genre_score * w.genre_preference
                + cf_score * w.collaborative_filtering
                + pop_score * w.popularity
                + recency_score * w.recency
            )
            total = float(np.clip(total, 0.0, 1.0))

            seed_id = closest_seed_map.get(mid)
            seed_title = str(movie_row_by_id[seed_id]["title"]) if seed_id in movie_row_by_id else None
            reason = build_explanation(
                matched_pref_genres=matched_pref_genres,
                top_affinity_genre=top_affinity_genre,
                content_sim=content_score,
                collab_score=cf_score if has_cf_signal and mid in collab_map else 0.0,
                most_similar_liked_title=seed_title,
                rating=rating,
            )

            scored_items.append(
                {
                    "movie_id": mid,
                    "title": title,
                    "genres": genres_list,
                    "score": round(total, 4),
                    "score_percent": round(total * 100, 1),
                    "breakdown": {
                        "content_similarity": round(content_score * 100, 1),
                        "genre_preference": round(genre_score * 100, 1),
                        "collaborative_filtering": round(cf_score * 100, 1),
                        "popularity": round(pop_score * 100, 1),
                        "recency": round(recency_score * 100, 1),
                        "total_score": round(total * 100, 1),
                    },
                    "reason": reason,
                }
            )

        scored_items.sort(key=lambda item: item["score"], reverse=True)
        return is_cold_start, scored_items[:limit]
