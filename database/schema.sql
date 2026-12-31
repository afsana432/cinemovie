-- CineMatch MySQL Reference Schema (cinematch_db)
-- Note: The live AI Studio Cloud SQL deployment uses PostgreSQL with Drizzle ORM (see src/db/schema.ts).
-- This MySQL script is provided as a companion deliverable for local MySQL / college project submissions.

CREATE DATABASE IF NOT EXISTS cinematch_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE cinematch_db;

CREATE TABLE Users (
  user_id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  username VARCHAR(60) NOT NULL UNIQUE,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_users_email (email),
  INDEX idx_users_username (username)
);

CREATE TABLE Genres (
  genre_id INT AUTO_INCREMENT PRIMARY KEY,
  tmdb_genre_id INT NOT NULL UNIQUE,
  genre_name VARCHAR(80) NOT NULL UNIQUE
);

CREATE TABLE Movies (
  movie_id INT AUTO_INCREMENT PRIMARY KEY,
  tmdb_id INT NOT NULL UNIQUE,
  title VARCHAR(255) NOT NULL,
  overview TEXT,
  release_date DATE,
  poster_path VARCHAR(500),
  backdrop_path VARCHAR(500),
  rating DECIMAL(3,1) DEFAULT 0.0,
  vote_count INT DEFAULT 0,
  popularity DECIMAL(6,2) DEFAULT 0.00,
  runtime INT,
  director VARCHAR(160),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_movies_title (title),
  INDEX idx_movies_release_date (release_date),
  INDEX idx_movies_rating (rating)
);

CREATE TABLE Movie_Genres (
  id INT AUTO_INCREMENT PRIMARY KEY,
  movie_id INT NOT NULL,
  genre_id INT NOT NULL,
  UNIQUE KEY uq_movie_genre (movie_id, genre_id),
  FOREIGN KEY (movie_id) REFERENCES Movies(movie_id) ON DELETE CASCADE,
  FOREIGN KEY (genre_id) REFERENCES Genres(genre_id) ON DELETE CASCADE
);

CREATE TABLE User_Preferences (
  preference_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  genre_id INT NOT NULL,
  UNIQUE KEY uq_user_genre_pref (user_id, genre_id),
  FOREIGN KEY (user_id) REFERENCES Users(user_id) ON DELETE CASCADE,
  FOREIGN KEY (genre_id) REFERENCES Genres(genre_id) ON DELETE CASCADE
);

CREATE TABLE Ratings (
  rating_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  movie_id INT NOT NULL,
  rating_value TINYINT NOT NULL CHECK (rating_value BETWEEN 1 AND 5),
  review TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_user_movie_rating (user_id, movie_id),
  INDEX idx_ratings_movie (movie_id),
  FOREIGN KEY (user_id) REFERENCES Users(user_id) ON DELETE CASCADE,
  FOREIGN KEY (movie_id) REFERENCES Movies(movie_id) ON DELETE CASCADE
);

CREATE TABLE Watchlist (
  watchlist_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  movie_id INT NOT NULL,
  status ENUM('planned', 'watched') NOT NULL DEFAULT 'planned',
  added_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_user_movie_watchlist (user_id, movie_id),
  FOREIGN KEY (user_id) REFERENCES Users(user_id) ON DELETE CASCADE,
  FOREIGN KEY (movie_id) REFERENCES Movies(movie_id) ON DELETE CASCADE
);

CREATE TABLE Favourites (
  favourite_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  movie_id INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_user_movie_fav (user_id, movie_id),
  FOREIGN KEY (user_id) REFERENCES Users(user_id) ON DELETE CASCADE,
  FOREIGN KEY (movie_id) REFERENCES Movies(movie_id) ON DELETE CASCADE
);

CREATE TABLE Watch_History (
  history_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  movie_id INT NOT NULL,
  watched_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_user_movie_history (user_id, movie_id),
  INDEX idx_watch_history_date (watched_at),
  FOREIGN KEY (user_id) REFERENCES Users(user_id) ON DELETE CASCADE,
  FOREIGN KEY (movie_id) REFERENCES Movies(movie_id) ON DELETE CASCADE
);
