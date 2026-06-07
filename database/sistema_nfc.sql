CREATE DATABASE IF NOT EXISTS sistema_nfc CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE sistema_nfc;

CREATE TABLE IF NOT EXISTS chips (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    uid VARCHAR(32) NOT NULL UNIQUE,
    internal_id VARCHAR(24) NOT NULL UNIQUE,
    label VARCHAR(120) NOT NULL,
    chip_type ENUM('persona', 'producto', 'visita') NOT NULL DEFAULT 'persona',
    area VARCHAR(120) DEFAULT NULL,
    notes TEXT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS events (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    chip_id INT UNSIGNED NOT NULL,
    uid_snapshot VARCHAR(32) NOT NULL,
    movement ENUM('entrada', 'salida') NOT NULL,
    source VARCHAR(50) NOT NULL DEFAULT 'esp32-usb',
    status_message VARCHAR(190) DEFAULT NULL,
    photo_path VARCHAR(255) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_events_chip FOREIGN KEY (chip_id) REFERENCES chips(id)
);

CREATE TABLE IF NOT EXISTS notifications (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    chip_id INT UNSIGNED DEFAULT NULL,
    event_id INT UNSIGNED DEFAULT NULL,
    message VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_notifications_chip FOREIGN KEY (chip_id) REFERENCES chips(id),
    CONSTRAINT fk_notifications_event FOREIGN KEY (event_id) REFERENCES events(id)
);
