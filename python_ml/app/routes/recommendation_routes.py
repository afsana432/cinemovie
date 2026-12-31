"""FastAPI router exposing /ml/* AI/ML recommendation endpoints."""

from __future__ import annotations

import logging
from fastapi import APIRouter, Depends, HTTPException, status

from app.config import settings
from app.database.connection import check_db_connection
from app.services.recommendation_service import (
    get_personalized_recommendations,
    get_runtime_state,
    update_user_profile,
)
from app.services.similarity_service import get_similar_movies
from app.utils.validation import (
    HealthResponse,
    RecommendationRequest,
    RecommendationsResponse,
    SimilarMoviesRequest,
    SimilarMoviesResponse,
    TrainResponse,
    UpdateProfileRequest,
    verify_internal_api_key,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ml", tags=["Machine Learning"])


@router.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    """Checks whether the Python FastAPI ML service, model artifacts, and DB are ready."""
    state = get_runtime_state()
    return HealthResponse(
        status="ok",
        service="cinematch-python-ml",
        model_loaded=state.content_model.is_trained,
        database_connected=check_db_connection(),
        weights=settings.weights.as_dict(),
    )


@router.post(
    "/recommendations",
    response_model=RecommendationsResponse,
    dependencies=[Depends(verify_internal_api_key)],
)
def recommendations_endpoint(payload: RecommendationRequest) -> RecommendationsResponse:
    """Generates personalized hybrid movie recommendations for an authenticated user."""
    try:
        result = get_personalized_recommendations(user_id=payload.user_id, limit=payload.limit)
        return RecommendationsResponse(**result)
    except Exception as exc:
        logger.exception("Failed generating recommendations for user %d: %s", payload.user_id, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to generate ML recommendations.",
        ) from exc


@router.post(
    "/similar-movies",
    response_model=SimilarMoviesResponse,
    dependencies=[Depends(verify_internal_api_key)],
)
def similar_movies_endpoint(payload: SimilarMoviesRequest) -> SimilarMoviesResponse:
    """Finds movies similar to a target movie using TF-IDF cosine similarity."""
    try:
        items = get_similar_movies(movie_id=payload.movie_id, limit=payload.limit)
        return SimilarMoviesResponse(movie_id=payload.movie_id, similar_movies=items)
    except Exception as exc:
        logger.exception("Failed fetching similar movies for movie %d: %s", payload.movie_id, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to compute similar movies.",
        ) from exc


@router.post(
    "/update-user-profile",
    dependencies=[Depends(verify_internal_api_key)],
)
def update_user_profile_endpoint(payload: UpdateProfileRequest) -> dict:
    """Refreshes cached user profile and collaborative matrix after ratings/preference edits."""
    try:
        return update_user_profile(user_id=payload.user_id)
    except Exception as exc:
        logger.exception("Failed updating ML profile for user %d: %s", payload.user_id, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to update user recommendation profile.",
        ) from exc


@router.post(
    "/train",
    response_model=TrainResponse,
    dependencies=[Depends(verify_internal_api_key)],
)
def train_endpoint() -> TrainResponse:
    """Rebuilds and persists the TF-IDF content model and collaborative filtering matrix."""
    try:
        state = get_runtime_state()
        stats = state.train_and_persist_models()
        return TrainResponse(
            status="trained",
            movies_indexed=stats["movies_indexed"],
            users_in_matrix=stats["users_in_matrix"],
            ratings_used=stats["ratings_used"],
            vocabulary_size=stats["vocabulary_size"],
            model_version=stats["model_version"],
            artifacts=stats["artifacts"],
        )
    except Exception as exc:
        logger.exception("Model training failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to train recommendation models.",
        ) from exc
