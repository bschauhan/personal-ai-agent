-- Personal AI Agent - MySQL 8 Schema (Telegram Edition)

CREATE TABLE IF NOT EXISTS user_preferences (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  briefing_time VARCHAR(5) NOT NULL DEFAULT '08:00',
  timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
  news_topics JSON NOT NULL,
  ai_level ENUM('beginner', 'intermediate', 'advanced') NOT NULL DEFAULT 'beginner',
  telegram_user_id BIGINT NULL,
  telegram_chat_id BIGINT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_user_preferences_telegram_user (telegram_user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS oauth_tokens (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  provider VARCHAR(32) NOT NULL,
  access_token_enc TEXT NOT NULL,
  refresh_token_enc TEXT NULL,
  expires_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_oauth_tokens_provider (provider)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS trusted_stores (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  domain VARCHAR(191) NOT NULL,
  country VARCHAR(8) NOT NULL DEFAULT 'IN',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_trusted_stores_domain (domain)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS shopping_watchlists (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  item_query VARCHAR(255) NOT NULL,
  condition_type ENUM('new', 'refurbished', 'any') NOT NULL DEFAULT 'any',
  min_price DECIMAL(12, 2) NULL,
  max_price DECIMAL(12, 2) NOT NULL,
  currency VARCHAR(8) NOT NULL DEFAULT 'INR',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_watchlists_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS deal_alerts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  watchlist_id BIGINT UNSIGNED NOT NULL,
  store_domain VARCHAR(191) NOT NULL,
  title VARCHAR(255) NOT NULL,
  price DECIMAL(12, 2) NOT NULL,
  currency VARCHAR(8) NOT NULL DEFAULT 'INR',
  url VARCHAR(768) NOT NULL,
  sent_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_deal_alerts_watchlist_url (watchlist_id, url(255)),
  KEY idx_deal_alerts_sent_at (sent_at),
  CONSTRAINT fk_deal_alerts_watchlist
    FOREIGN KEY (watchlist_id) REFERENCES shopping_watchlists (id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS daily_briefings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  briefing_date DATE NOT NULL,
  summary_text MEDIUMTEXT NOT NULL,
  delivered_via ENUM('telegram', 'web', 'both') NOT NULL DEFAULT 'telegram',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_daily_briefings_date (briefing_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS agent_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  trigger_type ENUM('cron', 'telegram', 'web') NOT NULL,
  prompt TEXT NOT NULL,
  tools_used JSON NOT NULL,
  status ENUM('success', 'error', 'denied') NOT NULL DEFAULT 'success',
  error_message TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_agent_logs_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
