"""Movie-to-movie TF-IDF Cosine Similarity service."""

from __future__ import annotations

from app.services.recommendation_service import get_runtime_state


def get_similar_movies(movie_id: int, limit: int = 10) -> list[dict]:
    """Retrieves top similar movies using TF-IDF cosine similarity, excluding the target."""
    state = get_runtime_state()
    state.ensure_ready()

    matches = state.content_model.get_similar_movie_scores(int(movie_id), limit=limit)
    if not matches or state.movies_df is None or state.movies_df.empty:
        return []

    lookup = {
        int(row["movie_id"]): {
            "title": str(row["title"]),
            "genres": list(row.get("genres_list", [])),
        }
        for _, row in state.movies_df.iterrows()
    }

    output: list[dict] = []
    for sim_movie_id, score in matches:
        if sim_movie_id == int(movie_id):
            continue
        meta = lookup.get(sim_movie_id)
        if not meta:
            continue
        output.append(
            {
                "movie_id": sim_movie_id,
                "title": meta["title"],
                "genres": meta["genres"],
                "similarity": score,
            }
        )
    return output
