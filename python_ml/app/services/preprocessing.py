"""Data preprocessing and text normalization pipeline for TF-IDF feature extraction."""

from __future__ import annotations

import json
import re
from typing import Any

import pandas as pd

# Optional NLTK stopword enrichment; falls back cleanly to built-in scikit-learn English stopwords
try:
    from nltk.corpus import stopwords as _nltk_stopwords

    _EXTRA_STOPWORDS = set(_nltk_stopwords.words("english"))
except Exception:
    _EXTRA_STOPWORDS = set()

_NON_ALNUM_RE = re.compile(r"[^a-z0-9\s]+")
_MULTI_SPACE_RE = re.compile(r"\s+")


def clean_text(value: Any) -> str:
    """Lowercases, strips punctuation/special tokens, removes extra whitespace."""
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return ""
    text = str(value).lower()
    text = _NON_ALNUM_RE.sub(" ", text)
    text = _MULTI_SPACE_RE.sub(" ", text).strip()
    if _EXTRA_STOPWORDS:
        tokens = [tok for tok in text.split() if tok not in _EXTRA_STOPWORDS and len(tok) > 1]
        return " ".join(tokens)
    return text


def _extract_cast_names(raw_cast: Any, max_names: int = 5) -> str:
    """Parses JSON cast arrays safely and preserves multi-word names as cohesive tokens."""
    if not raw_cast:
        return ""
    if isinstance(raw_cast, list):
        members = raw_cast
    else:
        try:
            members = json.loads(str(raw_cast))
        except (ValueError, TypeError):
            return clean_text(raw_cast)
    if not isinstance(members, list):
        return ""
    tokens: list[str] = []
    for member in members[:max_names]:
        if isinstance(member, dict) and member.get("name"):
            cleaned = clean_text(member["name"]).replace(" ", "")
            if cleaned:
                tokens.append(cleaned)
        elif isinstance(member, str):
            cleaned = clean_text(member).replace(" ", "")
            if cleaned:
                tokens.append(cleaned)
    return " ".join(tokens)


def _collapse_name_token(value: Any) -> str:
    """Collapses director/genre multi-word strings so TF-IDF treats them as atomic features."""
    cleaned = clean_text(value)
    return cleaned.replace(" ", "") if cleaned else ""


def preprocess_movies_dataframe(movies_df: pd.DataFrame) -> pd.DataFrame:
    """Cleans movie rows, drops duplicates, handles missing fields, and builds TF-IDF soup.

    Expected columns:
      movie_id, title, overview, genres (list[str] or comma-separated str),
      director, cast_list, release_date, rating, popularity, vote_count
    """
    if movies_df.empty:
        return movies_df.copy()

    df = movies_df.copy()
    df["movie_id"] = pd.to_numeric(df["movie_id"], errors="coerce")
    df = df.dropna(subset=["movie_id"])
    df["movie_id"] = df["movie_id"].astype(int)

    # Deduplicate by internal movie_id and keep the most informative row
    df = df.drop_duplicates(subset=["movie_id"], keep="first").reset_index(drop=True)

    # Handle missing text & numeric fields cleanly
    df["title"] = df.get("title", pd.Series(dtype=str)).fillna("Untitled").astype(str).str.strip()
    df["overview"] = df.get("overview", pd.Series(dtype=str)).fillna("").astype(str)
    df["director"] = df.get("director", pd.Series(dtype=str)).fillna("").astype(str)
    df["release_date"] = df.get("release_date", pd.Series(dtype=str)).fillna("").astype(str)
    df["rating"] = pd.to_numeric(df.get("rating", 0), errors="coerce").fillna(0.0)
    df["popularity"] = pd.to_numeric(df.get("popularity", 0), errors="coerce").fillna(0.0)
    df["vote_count"] = pd.to_numeric(df.get("vote_count", 0), errors="coerce").fillna(0).astype(int)

    def normalize_genres(val: Any) -> list[str]:
        if isinstance(val, list):
            return [str(g).strip() for g in val if str(g).strip()]
        if not val or (isinstance(val, float) and pd.isna(val)):
            return []
        return [g.strip() for g in str(val).split(",") if g.strip()]

    df["genres_list"] = df.get("genres", pd.Series([[] for _ in range(len(df))])).apply(normalize_genres)

    # Build weighted feature soup for TF-IDF vectorization:
    # Genres repeated 3x, Director 2x, Title 2x, Cast 1x, Overview 1x
    soups: list[str] = []
    for _, row in df.iterrows():
        title_clean = clean_text(row["title"])
        overview_clean = clean_text(row["overview"])
        genre_tokens = " ".join(_collapse_name_token(g) for g in row["genres_list"])
        director_token = _collapse_name_token(row["director"])
        cast_tokens = _extract_cast_names(row.get("cast_list", ""))

        parts = [
            title_clean,
            title_clean,
            genre_tokens,
            genre_tokens,
            genre_tokens,
            director_token,
            director_token,
            cast_tokens,
            overview_clean,
        ]
        soup = " ".join(p for p in parts if p).strip()
        soups.append(soup if soup else "cinema feature film")

    df["feature_soup"] = soups
    return df
