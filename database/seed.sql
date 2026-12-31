-- CineMatch MySQL Seed Data (cinematch_db)
USE cinematch_db;

INSERT INTO Genres (tmdb_genre_id, genre_name) VALUES
  (28, 'Action'),
  (12, 'Adventure'),
  (35, 'Comedy'),
  (18, 'Drama'),
  (27, 'Horror'),
  (10749, 'Romance'),
  (53, 'Thriller'),
  (878, 'Science Fiction'),
  (14, 'Fantasy'),
  (16, 'Animation'),
  (9648, 'Mystery'),
  (99, 'Documentary')
ON DUPLICATE KEY UPDATE genre_name = VALUES(genre_name);

INSERT INTO Movies (tmdb_id, title, overview, release_date, rating, vote_count, popularity, runtime, director) VALUES
  (693134, 'Dune: Part Two', 'Paul Atreides unites with Chani and the Fremen while seeking revenge against the conspirators who destroyed his family.', '2024-02-27', 8.5, 6420, 98.40, 166, 'Denis Villeneuve'),
  (157336, 'Interstellar', 'A team of explorers travels through a newly discovered wormhole in search of a habitable planet.', '2014-11-05', 8.7, 35800, 94.10, 169, 'Christopher Nolan'),
  (335984, 'Blade Runner 2049', 'A young blade runner unearths a long-buried secret with the potential to plunge society into chaos.', '2017-10-04', 8.0, 13900, 88.20, 164, 'Denis Villeneuve'),
  (546554, 'Knives Out', 'Detective Benoit Blanc investigates the mysterious death of renowned crime novelist Harlan Thrombey.', '2019-11-27', 7.9, 12450, 81.60, 130, 'Rian Johnson'),
  (120, 'The Lord of the Rings: The Fellowship of the Ring', 'A meek Hobbit and eight companions embark on a quest to destroy the One Ring.', '2001-12-18', 8.8, 25100, 91.50, 178, 'Peter Jackson'),
  (872585, 'Oppenheimer', 'The story of J. Robert Oppenheimer and the development of the atomic bomb.', '2023-07-19', 8.3, 9800, 92.80, 180, 'Christopher Nolan'),
  (496243, 'Parasite', 'Ki-taek''s family becomes entangled with the wealthy Park family in a darkly comic thriller.', '2019-05-30', 8.5, 18300, 86.70, 132, 'Bong Joon-ho'),
  (27205, 'Inception', 'A thief who steals secrets through dream-sharing technology is tasked with planting an idea.', '2010-07-15', 8.4, 36400, 93.20, 148, 'Christopher Nolan'),
  (155, 'The Dark Knight', 'Batman faces the Joker, an anarchic criminal mastermind threatening Gotham City.', '2008-07-16', 8.5, 32900, 90.40, 152, 'Christopher Nolan'),
  (569094, 'Spider-Man: Across the Spider-Verse', 'Miles Morales is catapulted across the Multiverse to confront a new threat.', '2023-05-31', 8.4, 7200, 89.50, 140, 'Joaquim Dos Santos')
ON DUPLICATE KEY UPDATE title = VALUES(title);

-- Sample genre mappings
INSERT IGNORE INTO Movie_Genres (movie_id, genre_id)
SELECT m.movie_id, g.genre_id FROM Movies m JOIN Genres g ON (
  (m.tmdb_id = 693134 AND g.genre_name IN ('Science Fiction', 'Adventure', 'Action')) OR
  (m.tmdb_id = 157336 AND g.genre_name IN ('Science Fiction', 'Adventure', 'Drama')) OR
  (m.tmdb_id = 335984 AND g.genre_name IN ('Science Fiction', 'Drama', 'Mystery')) OR
  (m.tmdb_id = 546554 AND g.genre_name IN ('Mystery', 'Comedy', 'Thriller')) OR
  (m.tmdb_id = 120 AND g.genre_name IN ('Fantasy', 'Adventure', 'Action')) OR
  (m.tmdb_id = 872585 AND g.genre_name IN ('Drama', 'Thriller')) OR
  (m.tmdb_id = 496243 AND g.genre_name IN ('Thriller', 'Drama', 'Comedy')) OR
  (m.tmdb_id = 27205 AND g.genre_name IN ('Action', 'Science Fiction', 'Thriller')) OR
  (m.tmdb_id = 155 AND g.genre_name IN ('Action', 'Thriller', 'Drama')) OR
  (m.tmdb_id = 569094 AND g.genre_name IN ('Animation', 'Action', 'Adventure', 'Science Fiction'))
);
