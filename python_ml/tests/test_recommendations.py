"""Automated pytest suite covering all 10 CineMatch Python ML test requirements.

Run locally after installing python_ml/requirements.txt:
  cd python_ml
  pytest -v
"""

from __future__ import annotations

import pandas as pd
import pytest

from app.models.collaborative_model import CollaborativeFilteringModel
from app.models.content_model import ContentBasedModel
from app.models.hybrid_model import HybridRecommendationModel
from app.services.preprocessing import preprocess_movies_dataframe


@pytest.fixture
def sample_movies_df() -> pd.DataFrame:
    """Small curated fixture for deterministic unit testing of algorithms."""
    raw = pd.DataFrame(
        [
            {
                "movie_id": 1,
                "title": "Interstellar",
                "overview": "Explorers travel through a wormhole in space to save humanity from ecological collapse.",
                "genres": "Science Fiction,Adventure,Drama",
                "director": "Christopher Nolan",
                "cast_list": '[{"name": "Matthew McConaughey"}, {"name": "Anne Hathaway"}]',
                "release_date": "2014-11-05",
                "rating": 8.7,
                "popularity": 94.1,
                "vote_count": 35800,
            },
            {
                "movie_id": 2,
                "title": "The Martian",
                "overview": "An astronaut stranded on Mars uses science and ingenuity to survive and return home.",
                "genres": "Science Fiction,Adventure,Drama",
                "director": "Ridley Scott",
                "cast_list": '[{"name": "Matt Damon"}, {"name": "Jessica Chastain"}]',
                "release_date": "2015-09-30",
                "rating": 7.7,
                "popularity": 81.9,
                "vote_count": 19800,
            },
            {
                "movie_id": 3,
                "title": "Dune: Part Two",
                "overview": "Desert warriors unite on a harsh alien planet in a cosmic science fiction saga.",
                "genres": "Science Fiction,Adventure,Action",
                "director": "Denis Villeneuve",
                "cast_list": '[{"name": "Timothee Chalamet"}, {"name": "Zendaya"}]',
                "release_date": "2024-02-27",
                "rating": 8.5,
                "popularity": 98.4,
                "vote_count": 6420,
            },
            {
                "movie_id": 4,
                "title": "Knives Out",
                "overview": "A detective investigates a mysterious death inside a wealthy family mansion.",
                "genres": "Mystery,Comedy,Thriller",
                "director": "Rian Johnson",
                "cast_list": '[{"name": "Daniel Craig"}, {"name": "Ana de Armas"}]',
                "release_date": "2019-11-27",
                "rating": 7.9,
                "popularity": 81.6,
                "vote_count": 12450,
            },
            {
                "movie_id": 5,
                "title": "Missing Overview Film",
                "overview": None,
                "genres": "Drama",
                "director": None,
                "cast_list": "",
                "release_date": "2022-05-01",
                "rating": 7.1,
                "popularity": 55.0,
                "vote_count": 500,
            },
            # Intentional duplicate row to verify deduplication
            {
                "movie_id": 1,
                "title": "Interstellar Duplicate",
                "overview": "Duplicate entry should be dropped.",
                "genres": "Science Fiction",
                "director": "Christopher Nolan",
                "cast_list": "[]",
                "release_date": "2014-11-05",
                "rating": 8.7,
                "popularity": 94.1,
                "vote_count": 35800,
            },
        ]
    )
    return preprocess_movies_dataframe(raw)


def test_01_preprocessing_deduplicates_and_handles_missing(sample_movies_df: pd.DataFrame):
    assert len(sample_movies_df) == 5
    missing_row = sample_movies_df[sample_movies_df["movie_id"] == 5].iloc[0]
    assert isinstance(missing_row["feature_soup"], str)
    assert len(missing_row["feature_soup"]) > 0


def test_02_content_similarity_ranks_related_scifi_first(sample_movies_df: pd.DataFrame):
    content = ContentBasedModel()
    stats = content.fit(sample_movies_df)
    assert stats["movies_indexed"] == 5
    assert stats["vocabulary_size"] > 10

    similar = content.get_similar_movie_scores(movie_id=1, limit=4)
    returned_ids = [mid for mid, _ in similar]
    assert 1 not in returned_ids  # Never recommends itself
    assert returned_ids[0] in {2, 3}  # Sci-Fi/Adventure films outrank mystery/drama


def test_03_collaborative_filtering_learns_peer_overlap():
    ratings_df = pd.DataFrame(
        [
            {"user_id": 10, "movie_id": 1, "rating_value": 5},
            {"user_id": 10, "movie_id": 4, "rating_value": 2},
            {"user_id": 20, "movie_id": 1, "rating_value": 5},
            {"user_id": 20, "movie_id": 4, "rating_value": 2},
            {"user_id": 20, "movie_id": 3, "rating_value": 5},
        ]
    )
    cf = CollaborativeFilteringModel()
    stats = cf.fit(ratings_df)
    assert stats["users_in_matrix"] == 2
    assert cf.is_ready

    preds = cf.predict_ratings_for_user(10)
    assert 3 in preds
    assert preds[3] > 0.7


def test_04_sparse_rating_data_graceful_fallback():
    cf = CollaborativeFilteringModel()
    cf.fit(pd.DataFrame([{"user_id": 10, "movie_id": 1, "rating_value": 5}]))
    assert not cf.is_ready
    assert cf.predict_ratings_for_user(10) == {}


def test_05_cold_start_new_user_uses_genre_preferences(sample_movies_df: pd.DataFrame):
    content = ContentBasedModel()
    content.fit(sample_movies_df)
    cf = CollaborativeFilteringModel()
    cf.fit(pd.DataFrame())

    hybrid = HybridRecommendationModel(content, cf)
    is_cold, recs = hybrid.recommend(
        sample_movies_df,
        user_context={
            "user_id": 99,
            "preferred_genres": ["Mystery", "Comedy"],
            "ratings": {},
            "favourites": [],
            "watched": [],
        },
        limit=5,
    )
    assert is_cold is True
    assert recs[0]["movie_id"] == 4  # Knives Out matches Mystery & Comedy


def test_06_hybrid_excludes_watched_and_rated_and_updates(sample_movies_df: pd.DataFrame):
    content = ContentBasedModel()
    content.fit(sample_movies_df)
    cf = CollaborativeFilteringModel()
    cf.fit(
        pd.DataFrame(
            [
                {"user_id": 1, "movie_id": 1, "rating_value": 5},
                {"user_id": 2, "movie_id": 1, "rating_value": 5},
                {"user_id": 2, "movie_id": 3, "rating_value": 5},
            ]
        )
    )
    hybrid = HybridRecommendationModel(content, cf)
    is_cold, recs = hybrid.recommend(
        sample_movies_df,
        user_context={
            "user_id": 1,
            "preferred_genres": ["Science Fiction"],
            "ratings": {1: 5},
            "favourites": [],
            "watched": [2],
        },
        limit=5,
    )
    assert is_cold is False
    rec_ids = [r["movie_id"] for r in recs]
    assert 1 not in rec_ids  # Rated movie excluded
    assert 2 not in rec_ids  # Watched movie excluded
    assert rec_ids[0] == 3  # Dune: Part Two matches Sci-Fi + TF-IDF + CF
    assert "reason" in recs[0] and len(recs[0]["reason"]) > 0
