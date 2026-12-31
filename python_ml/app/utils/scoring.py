"""Mathematical scoring utilities, normalization, rating affinity, and explanations."""

from __future__ import annotations

from datetime import datetime
import numpy as np


def min_max_normalize(values: np.ndarray, floor: float = 0.0) -> np.ndarray:
    """Scales a 1D NumPy array smoothly into [floor, 1.0]."""
    if values.size == 0:
        return values
    arr = np.asarray(values, dtype=np.float64)
    v_min = float(np.nanmin(arr))
    v_max = float(np.nanmax(arr))
    if v_max - v_min < 1e-9:
        return np.full_like(arr, max(floor, 0.5), dtype=np.float64)
    scaled = (arr - v_min) / (v_max - v_min)
    return floor + (1.0 - floor) * np.clip(scaled, 0.0, 1.0)


def rating_to_affinity_delta(rating_value: int) -> float:
    """Maps a 1–5 star rating into a directional preference weight.

    1–2 stars -> Negative preference
    3 stars   -> Moderate positive preference
    4–5 stars -> Strong positive preference
    """
    mapping = {
        1: -1.5,
        2: -0.8,
        3: 0.3,
        4: 1.2,
        5: 2.0,
    }
    return mapping.get(int(rating_value), 0.0)


def compute_recency_score(release_date: str | None) -> float:
    """Computes a normalized [0.35, 1.0] recency score based on release year."""
    current_year = datetime.utcnow().year
    if not release_date:
        return 0.5
    try:
        year = int(str(release_date)[:4])
    except ValueError:
        return 0.5
    if year < 1920:
        return 0.5
    age = max(0, current_year - year)
    return float(max(0.35, 1.0 - age * 0.025))


def build_explanation(
    matched_pref_genres: list[str],
    top_affinity_genre: str | None,
    content_sim: float,
    collab_score: float,
    most_similar_liked_title: str | None,
    rating: float,
) -> str:
    """Generates a concise, truthful explanation tied to the dominant ML signal."""
    if content_sim >= 0.45 and most_similar_liked_title:
        return f"Similar in themes and cast to {most_similar_liked_title}."
    if len(matched_pref_genres) >= 2:
        return f"Matches your favourite genres: {matched_pref_genres[0]} & {matched_pref_genres[1]}."
    if collab_score >= 0.65:
        return "Highly rated by viewers with similar taste patterns."
    if len(matched_pref_genres) == 1 and top_affinity_genre:
        return f"Matches {matched_pref_genres[0]} and your positive ratings in {top_affinity_genre}."
    if len(matched_pref_genres) == 1:
        return f"Matches your favourite {matched_pref_genres[0]} genre."
    if top_affinity_genre:
        return f"Aligned with {top_affinity_genre} movies you rated highly."
    return f"Critically acclaimed pick ({rating:.1f}/10) matching popular discovery trends."
