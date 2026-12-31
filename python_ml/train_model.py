"""Standalone training and offline evaluation script for the CineMatch Python ML engine.

Usage:
  cd python_ml
  pip install -r requirements.txt
  python train_model.py
"""

from __future__ import annotations

import logging
import math
import numpy as np
import pandas as pd

from app.models.collaborative_model import CollaborativeFilteringModel
from app.services.data_loader import load_all_ratings_dataframe
from app.services.recommendation_service import get_runtime_state

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)


def evaluate_ranking_metrics(ratings_df: pd.DataFrame, k: int = 5) -> dict[str, float | None]:
    """Computes genuine leave-one-out / holdout RMSE, Precision@K, Recall@K, and MAP@K.

    Returns None for metrics when the real SQL database has insufficient ratings
    instead of fabricating accuracy percentages.
    """
    if ratings_df.empty or ratings_df["user_id"].nunique() < 2 or len(ratings_df) < 6:
        return {
            "rmse": None,
            "precision_at_k": None,
            "recall_at_k": None,
            "map_at_k": None,
        }

    # Chronological / deterministic 80-20 holdout per user with >= 2 ratings
    train_rows = []
    test_rows = []
    for uid, group in ratings_df.groupby("user_id"):
        if len(group) >= 2:
            test_rows.append(group.iloc[-1:])
            train_rows.append(group.iloc[:-1])
        else:
            train_rows.append(group)

    if not test_rows:
        return {"rmse": None, "precision_at_k": None, "recall_at_k": None, "map_at_k": None}

    train_df = pd.concat(train_rows, ignore_index=True)
    test_df = pd.concat(test_rows, ignore_index=True)

    cf = CollaborativeFilteringModel()
    cf.fit(train_df)

    squared_errors: list[float] = []
    precisions: list[float] = []
    recalls: list[float] = []
    average_precisions: list[float] = []

    for _, row in test_df.iterrows():
        uid = int(row["user_id"])
        mid = int(row["movie_id"])
        actual = float(row["rating_value"])
        pred = cf.predict_single_rating(uid, mid)
        if pred is not None:
            squared_errors.append((pred - actual) ** 2)

        preds = cf.predict_ratings_for_user(uid)
        ranked = [m for m, _ in sorted(preds.items(), key=lambda x: x[1], reverse=True)][:k]
        relevant = {mid} if actual >= 4.0 else set()
        if relevant and ranked:
            hits = sum(1 for item in ranked if item in relevant)
            precisions.append(hits / k)
            recalls.append(hits / len(relevant))
            rank_pos = ranked.index(mid) + 1 if mid in ranked else None
            average_precisions.append(1.0 / rank_pos if rank_pos else 0.0)

    return {
        "rmse": round(math.sqrt(float(np.mean(squared_errors))), 4) if squared_errors else None,
        "precision_at_k": round(float(np.mean(precisions)), 4) if precisions else None,
        "recall_at_k": round(float(np.mean(recalls)), 4) if recalls else None,
        "map_at_k": round(float(np.mean(average_precisions)), 4) if average_precisions else None,
    }


def main() -> None:
    state = get_runtime_state()
    summary = state.train_and_persist_models()
    print("=== CineMatch ML Training Complete ===")
    for key, value in summary.items():
        print(f"  {key}: {value}")

    ratings_df = load_all_ratings_dataframe()
    metrics = evaluate_ranking_metrics(ratings_df, k=5)
    print("\n=== Offline Evaluation Metrics (k=5, real SQL ratings only) ===")
    for metric, val in metrics.items():
        print(f"  {metric}: {val if val is not None else 'Insufficient rating data (need >= 2 users and >= 6 ratings)'}")


if __name__ == "__main__":
    main()
