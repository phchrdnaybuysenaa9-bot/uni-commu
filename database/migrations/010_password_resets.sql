USE `unicommu_dev`;

CREATE TABLE `password_resets` (
  `user_id` BIGINT UNSIGNED NOT NULL,
  `challenge_hash` BINARY(32) NOT NULL,
  `code_hash` BINARY(32) DEFAULT NULL,
  `expires_at` DATETIME NOT NULL,
  `attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`user_id`),
  UNIQUE KEY `uq_password_reset_challenge` (`challenge_hash`),
  CONSTRAINT `fk_password_reset_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `ck_password_reset_attempts` CHECK (`attempts` <= 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
