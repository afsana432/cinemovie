"""Pydantic validation schemas and internal service API key guard."""

from __future__ import annotations

import hmac
from typing import Optional

from fastapi import Header, HTTPException, status
from pydantic import BaseModel, Field

from app.config import settings


def verify_internal_api_key(x_ml_api_key: Optional[str] = Header(default=None)) -> None:
    """Protects internal /ml/* endpoints with constant-time shared key comparison.

    When ML_SERVICE_API_KEY is configured in the environment, callers (e.g. Node.js Express)
    must send the matching `X-ML-API-Key` header.
    """
    expected = settings.ml_service_api_key
    if not expected:
        return
    if not x_ml_api_key or not hmac.compare_digest(x_ml_api_key.strip(), expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized: Invalid or missing X-ML-API-Key header.",
        )


class RecommendationRequest(BaseModel):
    user_id: int = Field(..., gt=0, description="Authenticated user's internal SQL user ID.")
    limit: int = Field(default=10, ge=1, le=50, description="Maximum number of recommendations to return.")


class SimilarMoviesRequest(BaseModel):
    movie_id: int = Field(..., gt=0, description="Target movie's internal SQL movie ID.")
    limit: int = Field(default=10, ge=1, le=30, description="Maximum number of similar movies to return.")


class UpdateProfileRequest(BaseModel):
    user_id: int = Field(..., gt=0, description="Authenticated user's internal SQL user ID.")


class ScoreBreakdownResponse(BaseModel):
    content_similarity: float
    genre_preference: float
    collaborative_filtering: float
    popularity: float
    recency: float
    total_score: float


class RecommendedMovieItem(BaseModel):
    movie_id: int
    title: str
    genres: list[str]
    score: float
    score_percent: float
    breakdown: ScoreBreakdownResponse
    reason: str


class RecommendationsResponse(BaseModel):
    user_id: int
    engine: str = "python_hybrid_ml"
    is_cold_start: bool
    weights: dict[str, float]
    recommendations: list[RecommendedMovieItem]


class SimilarMovieItem(BaseModel):
    movie_id: int
    title: str
    genres: list[str]
    similarity: float


class SimilarMoviesResponse(BaseModel):
    movie_id: int
    engine: str = "python_tfidf_cosine"
    similar_movies: list[SimilarMovieItem]


class TrainResponse(BaseModel):
    status: str
    movies_indexed: int
    users_in_matrix: int
    ratings_used: int
    vocabulary_size: int
    model_version: str
    artifacts: list[str]


class HealthResponse(BaseModel):
    status: str
    service: str
    model_loaded: bool
    database_connected: bool
    weights: dict[str, float]
