# CineMatch Python AI/ML Recommendation Service

A FastAPI + Scikit-learn + Pandas + NumPy microservice implementing **Hybrid Movie Recommendations** using **TF-IDF Cosine Similarity**, **User Preference Learning**, and **User-User Collaborative Filtering**.

---

## Architecture

```
React SPA  -->  Node.js Express API (auth verified)  -->  Python FastAPI (/ml/*)  -->  SQL DB (PostgreSQL / MySQL)
```

- **Security:** Express verifies the user's authentication token, reads the authenticated `user_id` strictly from SQL, and calls FastAPI with the shared `X-ML-API-Key` header. Clients can never pass arbitrary `user_id` values.
- **Hybrid Scoring Formula:**
  ```
  Final Score =
    (Content Similarity      × 0.35) +
    (Genre Preference        × 0.25) +
    (Collaborative Filtering × 0.20) +
    (Movie Popularity        × 0.10) +
    (Recency                 × 0.10)
  ```
- **Cold-Start & Sparsity:** When a new user has no ratings or insufficient peer overlap exists, the model seamlessly blends selected genre preferences, content similarity, and popularity.

---

## Setup & Training (Local / VS Code)

```bash
cd python_ml
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

Configure `.env` (in `python_ml/.env` or project root `.env`):

```env
# PostgreSQL (matches AI Studio Cloud SQL & local Postgres)
SQL_HOST=localhost
SQL_USER=postgres
SQL_PASSWORD=your_password
SQL_DB_NAME=cinematch_db

# Or for MySQL:
# ML_DB_DIALECT=mysql
# DB_HOST=localhost
# DB_PORT=3306
# DB_USER=root
# DB_PASSWORD=your_password
# DB_NAME=cinematch_db

# Shared internal secret matching Node.js ML_SERVICE_API_KEY
ML_SERVICE_API_KEY=change-me-to-a-long-random-secret
```

### Train & Save Joblib Artifacts

```bash
python train_model.py
```

This generates:
- `trained_models/tfidf_vectorizer.joblib`
- `trained_models/movie_vectors.joblib`
- `trained_models/movie_index.joblib`
- `trained_models/collaborative_model.joblib`
- `trained_models/model_metadata.json`

It also evaluates **RMSE**, **Precision@5**, **Recall@5**, and **MAP@5** on real SQL rating data only (never fabricated metrics).

### Start the FastAPI Server

```bash
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Then add to your root Node.js `.env`:

```env
PYTHON_ML_URL=http://127.0.0.1:8000
ML_SERVICE_API_KEY=change-me-to-a-long-random-secret
```

### Run Unit Tests

```bash
pytest -v
```
