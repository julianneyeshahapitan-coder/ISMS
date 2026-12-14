-- ISMS database update 2: messages between students, and more kinds of notifications.
-- Safe to run more than once. Open phpMyAdmin > isms > Import, and choose this file.
USE isms;

-- More kinds of notifications (messages, support replies, vouchers, store decisions)
ALTER TABLE notifications
  MODIFY category ENUM('order','review','watchlist','announcement','message','support','voucher','store') NOT NULL;

-- One conversation for every pair of students (user_one_id is always the smaller id)
CREATE TABLE IF NOT EXISTS chats (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_one_id      INT UNSIGNED NOT NULL,
  user_two_id      INT UNSIGNED NOT NULL,
  one_last_read_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
  two_last_read_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
  last_message_id  BIGINT UNSIGNED NULL,
  last_message_at  TIMESTAMP NULL DEFAULT NULL,
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_chat_pair (user_one_id, user_two_id),
  KEY idx_chat_two (user_two_id),
  CONSTRAINT fk_chat_one FOREIGN KEY (user_one_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_chat_two FOREIGN KEY (user_two_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS chat_messages (
  id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  chat_id    INT UNSIGNED NOT NULL,
  sender_id  INT UNSIGNED NOT NULL,
  body       TEXT NULL,
  image_url  VARCHAR(255) NULL,
  product_id INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_chat_messages (chat_id, id),
  CONSTRAINT fk_cm_chat    FOREIGN KEY (chat_id)    REFERENCES chats(id) ON DELETE CASCADE,
  CONSTRAINT fk_cm_sender  FOREIGN KEY (sender_id)  REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_cm_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Lets the notification list load quickly
ALTER TABLE notifications ADD INDEX IF NOT EXISTS idx_notifications_user_created (user_id, id);
