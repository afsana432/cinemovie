"""SQL data loader retrieving movies, genres, preferences, ratings, favourites, and watch history."""

from __future__ import annotations

import logging
import pandas as pd
from sqlalchemy import text

from app.database.connection import get_engine, resolve_dialect

logger = logging.getLogger(__name__)


def _is_postgres() -> bool:
    return resolve_dialect() == "postgresql"


def load_movies_dataframe() -> pd.DataFrame:
    """Loads all movies joined with their aggregated genre names into a Pandas DataFrame."""
    engine = get_engine()
    if _is_postgres():
        query = text(
            """
            SELECT
              m.id AS movie_id,
              m.tmdb_id,
              m.title,
              m.overview,
              m.release_date,
              m.rating,
              m.vote_count,
              m.popularity,
              m.runtime,
              m.director,
              m.cast_list,
              COALESCE(STRING_AGG(DISTINCT g.name, ','), '') AS genres
            FROM movies m
            LEFT JOIN movie_genres mg ON mg.movie_id = m.id
            LEFT JOIN genres g ON g.id = mg.genre_id
            GROUP BY m.id
            ORDER BY m.id ASC
            """
        )
    else:
        query = text(
            """
            SELECT
              m.movie_id AS movie_id,
              m.tmdb_id,
              m.title,
              m.overview,
              m.release_date,
              m.rating,
              m.vote_count,
              m.popularity,
              m.runtime,
              m.director,
              '' AS cast_list,
              COALESCE(GROUP_CONCAT(DISTINCT g.genre_name SEPARATOR ','), '') AS genres
            FROM Movies m
            LEFT JOIN Movie_Genres mg ON mg.movie_id = m.movie_id
            LEFT JOIN Genres g ON g.genre_id = mg.genre_id
            GROUP BY m.movie_id
            ORDER BY m.movie_id ASC
            """
        )

    with engine.connect() as conn:
        df = pd.read_sql_query(query, conn)
    logger.info("Loaded %d movies from SQL database.", len(df))
    return df


def load_all_ratings_dataframe() -> pd.DataFrame:
    """Loads all real user ratings from SQL (never fabricated ratings)."""
    engine = get_engine()
    if _is_postgres():
        query = text(
            """
            SELECT user_id, movie_id, rating_value, updated_at
            FROM ratings
            ORDER BY user_id ASC, movie_id ASC
            """
        )
    else:
        query = text(
            """
            SELECT user_id, movie_id, rating_value, updated_at
            FROM Ratings
            ORDER BY user_id ASC, movie_id ASC
            """
        )

    with engine.connect() as conn:
        df = pd.read_sql_query(query, conn)
    return df


def load_user_context(user_id: int) -> dict:
    """Loads a single user's preferences, ratings, favourites, and watched movie IDs."""
    engine = get_engine()
    if _is_postgres():
        prefs_sql = text(
            """
            SELECT g.name AS genre_name
            FROM user_preferences up
            INNER JOIN genres g ON g.id = up.genre_id
            WHERE up.user_id = :user_id
            """
        )
        ratings_sql = text(
            "SELECT movie_id, rating_value FROM ratings WHERE user_id = :user_id"
        )
        favs_sql = text(
            "SELECT movie_id FROM favourites WHERE user_id = :user_id"
        )
        history_sql = text(
            "SELECT movie_id FROM watch_history WHERE user_id = :user_id"
        )
    else:
        prefs_sql = text(
            """
            SELECT g.genre_name AS genre_name
            FROM User_Preferences up
            INNER JOIN Genres g ON g.genre_id = up.genre_id
            WHERE up.user_id = :user_id
            """
        )
        ratings_sql = text(
            "SELECT movie_id, rating_value FROM Ratings WHERE user_id = :user_id"
        )
        favs_sql = text(
            "SELECT movie_id FROM Favourites WHERE user_id = :user_id"
        )
        history_sql = text(
            "SELECT movie_id FROM Watch_History WHERE user_id = :user_id"
        )

    params = {"user_id": int(user_id)}
    with engine.connect() as conn:
        pref_rows = conn.execute(prefs_sql, params).fetchall()
        rating_rows = conn.execute(ratings_sql, params).fetchall()
        fav_rows = conn.execute(favs_sql, params).fetchall()
        history_rows = conn.execute(history_sql, params).fetchall()

    return {
        "user_id": int(user_id),
        "preferred_genres": [str(r[0]) for r in pref_rows if r[0]],
        "ratings": {int(r[0]): int(r[1]) for r in rating_rows},
        "favourites": [int(r[0]) for r in fav_rows],
        "watched": [int(r[0]) for r in history_rows],
    }
