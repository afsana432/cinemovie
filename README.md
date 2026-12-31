# CineMatch — Movie Recommendation System

**Tagline:** *Discover Movies That Match Your Mood.*

CineMatch is a full-stack movie discovery and personalized recommendation platform built with **React + TypeScript + Tailwind CSS**, **Node.js + Express**, **PostgreSQL (Cloud SQL) with Drizzle ORM**, **Firebase Authentication**, **Recharts**, and optional live **TMDB API** synchronization.

> **Database Note:** In AI Studio, Cloud SQL provisions **PostgreSQL** with **Drizzle ORM** (`src/db/schema.ts`). Companion MySQL reference scripts (`database/schema.sql` and `database/seed.sql`) are also included for academic documentation and local MySQL submissions.

---

## Core Features

- **Authentication & Profile**: Google Sign-In via Firebase Authentication verified server-side with `firebase-admin`. Automatic relational user provisioning in SQL plus editable full name and username.
- **Movie Discovery**: Trending, Popular, Top Rated, Upcoming, and Genre-based collections. Search by title/director, filter by genre, release era, and minimum rating, and sort by popularity, rating, release date, or title.
- **TMDB Backend Proxy**: Keeps `TMDB_API_KEY` strictly on the server (`src/services/tmdbService.ts`), synchronizing live movies, cast, runtime, trailers, and posters into the SQL database. When no API key is configured, the curated 30-film SQL catalog runs end-to-end.
- **Recommendation Engine** (`src/services/recommendationService.ts`):
  ```
  Recommendation Score =
    (Genre Match × 0.45) +
    (User Rating Preference × 0.25) +
    (Popularity Score × 0.15) +
    (Recency Score × 0.15)
  ```
  Scores are normalized to 0–100, excluding already-watched and already-rated movies, with cold-start handling and human-readable explanations.
- **Watchlist, Favourites & Watch History CRUD**: Duplicate-safe entries with `planned` / `watched` state transitions inside SQL transactions.
- **Ratings & Reviews CRUD**: 1–5 star ratings and written reviews per user per movie (upsert + edit + delete) feeding directly into genre affinity scores.
- **Analytics Dashboard**: 4 summary KPIs and 3 Recharts visualizations (Genre Preference Score, Rating Distribution, Monthly Watched Movies).

---

## Environment Setup

Copy `.env.example` to `.env` (or configure Secrets in AI Studio):

```env
# Optional: Live TMDB v3 API key from https://www.themoviedb.org/settings/api
TMDB_API_KEY=

# Cloud SQL PostgreSQL variables (injected automatically in AI Studio)
SQL_HOST=
SQL_USER=
SQL_PASSWORD=
SQL_DB_NAME=
SQL_ADMIN_USER=
SQL_ADMIN_PASSWORD=
```

### Local Development

```bash
npm install
npm run dev
```

The Express + Vite server runs on `http://localhost:3000`.

---

## REST API Endpoints

### Auth & Profile
- `GET /api/auth/me` *(Auth)* — Fetch authenticated user profile & preferred genres
- `PUT /api/auth/profile` *(Auth)* — Update full name and username

### Movies & Discovery
- `GET /api/genres` — List all 12 movie genres
- `GET /api/movies` — Filter/search/sort (`q`, `genre`, `year`, `minRating`, `sort`)
- `GET /api/movies/trending` — Trending movies (TMDB-synced when key is set)
- `GET /api/movies/popular` — Popular movies
- `GET /api/movies/top-rated` — Top rated movies
- `GET /api/movies/upcoming` — Upcoming releases
- `GET /api/movies/search?q=` — Title & overview search
- `GET /api/movies/:id` — Full movie details, cast, trailer, and similar movies

### Recommendations
- `GET /api/recommendations` *(Auth)* — Personalized recommendations with score breakdown
- `GET /api/recommendations/similar/:id` — Genre/rating/era similarity matches

### Preferences
- `GET /api/preferences` *(Auth)* — Get user's preferred genres
- `PUT /api/preferences` *(Auth)* — Replace preferred genres transactionally

### Watchlist & Watch History
- `GET /api/watchlist` *(Auth)* — List watchlist items
- `POST /api/watchlist` *(Auth)* — Add movie (duplicate-protected)
- `PUT /api/watchlist/:id` *(Auth)* — Update status (`planned` | `watched`)
- `DELETE /api/watchlist/:id` *(Auth)* — Remove from watchlist
- `POST /api/watch-history` *(Auth)* — Mark movie watched

### Favourites
- `GET /api/favourites` *(Auth)* — List favourite movies
- `POST /api/favourites` *(Auth)* — Add favourite (duplicate-protected)
- `DELETE /api/favourites/:id` *(Auth)* — Remove favourite

### Ratings & Reviews
- `GET /api/ratings/:movieId` — Fetch reviews and average rating
- `POST /api/ratings` *(Auth)* — Create/update rating & review (records watch history)
- `PUT /api/ratings/:id` *(Auth)* — Update own review
- `DELETE /api/ratings/:id` *(Auth)* — Delete own review

### Dashboard
- `GET /api/dashboard/stats` *(Auth)* — Totals, charts, recent watches/ratings, and top recommendations

---

## System Design Diagrams (Mermaid)

### 1. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
  USERS ||--o{ USER_PREFERENCES : sets
  GENRES ||--o{ USER_PREFERENCES : selected_in
  MOVIES ||--o{ MOVIE_GENRES : has
  GENRES ||--o{ MOVIE_GENRES : categorizes
  USERS ||--o{ RATINGS : writes
  MOVIES ||--o{ RATINGS : receives
  USERS ||--o{ WATCHLIST : saves
  MOVIES ||--o{ WATCHLIST : listed_in
  USERS ||--o{ FAVOURITES : likes
  MOVIES ||--o{ FAVOURITES : favourited_in
  USERS ||--o{ WATCH_HISTORY : watches
  MOVIES ||--o{ WATCH_HISTORY : logged_in
```

### 2. Data Flow Diagram (DFD Level 0)

```mermaid
flowchart LR
  U[User] <--> S[CineMatch Web System]
  S <--> DB[(SQL Database)]
  S <--> TMDB[TMDB API]
  U <--> AUTH[Firebase Auth]
```

### 3. Recommendation Algorithm Flowchart

```mermaid
flowchart TD
  A[Start: GET /api/recommendations] --> B[Fetch User Preferences, Ratings, Favourites & Watch History]
  B --> C[Exclude Watched & Rated Movies]
  C --> D[Compute Genre Match 0-100]
  D --> E[Compute Rating Affinity 0-100]
  E --> F[Normalize Popularity & Recency 0-100]
  F --> G[Weighted Score = 0.45G + 0.25R + 0.15P + 0.15Y]
  G --> H[Generate Human Explanation String]
  H --> I[Sort Descending & Return Top N]
```

### 4. System Architecture

```mermaid
flowchart TB
  FE[React + Vite + Recharts SPA] -->|Axios + Bearer Token| API[Express REST API server.ts]
  API -->|firebase-admin verifyIdToken| FA[Firebase Auth]
  API -->|Drizzle ORM Pool| DB[(Cloud SQL PostgreSQL)]
  API -->|Server-side Proxy| TMDB[TMDB v3 API]
```

---

## Test Plan (16 Core Cases)

Execute these against the live app or via Postman with a valid Firebase Bearer token:

| ID | Description | Input | Expected Output |
|---|---|---|---|
| TC-01 | Register / first sign-in | Valid Google Auth session | User upserted in SQL; `/api/auth/me` returns 200 |
| TC-02 | Duplicate username update | Existing username via `PUT /api/auth/profile` | HTTP 409 conflict |
| TC-03 | Authenticated access | Valid Bearer token on `/api/watchlist` | HTTP 200 with user items |
| TC-04 | Unauthenticated protected route | No token on `/api/recommendations` | HTTP 401 Unauthorized |
| TC-05 | Search movie | `GET /api/movies/search?q=Dune` | Matching movie returned |
| TC-06 | Filter by genre | `GET /api/movies?genre=Science%20Fiction` | Only Sci-Fi movies returned |
| TC-07 | Add to watchlist | `POST /api/watchlist { movieId }` | HTTP 201 saved in SQL |
| TC-08 | Duplicate watchlist add | Same `movieId` again | HTTP 409 duplicate prevented |
| TC-09 | Mark movie watched | `PUT /api/watchlist/:id { status: 'watched' }` | Status updated + added to `watch_history` |
| TC-10 | Remove from watchlist | `DELETE /api/watchlist/:id` | HTTP 200 deleted |
| TC-11 | Add to favourites | `POST /api/favourites { movieId }` | HTTP 201 saved |
| TC-12 | Submit movie rating | `POST /api/ratings { movieId, ratingValue: 5, review }` | HTTP 201 upserted |
| TC-13 | Update existing rating | `PUT /api/ratings/:id { ratingValue: 4, review }` | HTTP 200 updated |
| TC-14 | Delete review | `DELETE /api/ratings/:id` | HTTP 200 deleted |
| TC-15 | Save genre preferences | `PUT /api/preferences { genreIds }` | Replaced transactionally |
| TC-16 | Dashboard statistics | `GET /api/dashboard/stats` | Accurate counts + 3 chart datasets |

---

## Deployment Checklist

1. Provision PostgreSQL (Cloud SQL / Render / Neon) and apply schema (`npx drizzle-kit push --config=src/db/drizzle.config.ts`).
2. Set `TMDB_API_KEY`, `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, and `SQL_DB_NAME` on the host.
3. Build frontend with `npm run build` and start production server with `npm run start`.
4. Verify live health and TMDB connectivity before sharing the public URL.
