#!/usr/bin/env bash
set -e

MYSQL_DATA="/home/runner/mysql-data"
MYSQL_RUN="/home/runner/mysql-run"
MYSQL_SOCK="$MYSQL_RUN/mysql.sock"
MYSQL_PID="$MYSQL_RUN/mysql.pid"

mkdir -p "$MYSQL_DATA" "$MYSQL_RUN"

# Stop any existing mysqld
if [ -f "$MYSQL_PID" ]; then
  OLD_PID=$(cat "$MYSQL_PID" 2>/dev/null || echo "")
  if [ -n "$OLD_PID" ] && kill -0 "$OLD_PID" 2>/dev/null; then
    kill "$OLD_PID" 2>/dev/null || true
    sleep 2
  fi
  rm -f "$MYSQL_PID" "$MYSQL_SOCK" "$MYSQL_SOCK.lock" 2>/dev/null || true
fi

# Initialize data dir if needed
if [ ! -d "$MYSQL_DATA/mysql" ]; then
  echo "[start.sh] Initializing MySQL data directory..."
  mysqld --initialize-insecure --user=runner --datadir="$MYSQL_DATA" 2>&1
fi

# Start MySQL
echo "[start.sh] Starting MySQL..."
mysqld --user=runner \
  --datadir="$MYSQL_DATA" \
  --socket="$MYSQL_SOCK" \
  --pid-file="$MYSQL_PID" \
  --port=3306 \
  --mysqlx=OFF \
  --bind-address=127.0.0.1 &

# Wait for MySQL to be ready
echo "[start.sh] Waiting for MySQL..."
for i in $(seq 1 30); do
  if mysqladmin -u root --socket="$MYSQL_SOCK" ping --silent 2>/dev/null; then
    echo "[start.sh] MySQL ready after ${i}s"
    break
  fi
  sleep 1
done

# Create DB and all tables with correct schema
mysql -u root --socket="$MYSQL_SOCK" 2>/dev/null << 'SQL'
CREATE DATABASE IF NOT EXISTS sistema_nfc CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE sistema_nfc;

CREATE TABLE IF NOT EXISTS configuracion (
  id INT AUTO_INCREMENT PRIMARY KEY,
  clave VARCHAR(100) UNIQUE NOT NULL,
  valor TEXT,
  tipo VARCHAR(30) DEFAULT 'string',
  descripcion VARCHAR(300)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS app_config (
  id INT AUTO_INCREMENT PRIMARY KEY,
  config_key VARCHAR(100) UNIQUE,
  config_value TEXT,
  data_type VARCHAR(30) DEFAULT 'string',
  group_name VARCHAR(100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS usuarios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  uid VARCHAR(50) UNIQUE DEFAULT NULL,
  nombre VARCHAR(200) NOT NULL,
  area VARCHAR(100),
  puesto VARCHAR(100),
  turno VARCHAR(50),
  tipo VARCHAR(50) DEFAULT 'empleado',
  estado VARCHAR(30) DEFAULT 'Activo',
  notas TEXT,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS rostros_empleados (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT,
  foto_general MEDIUMTEXT,
  foto_rostro MEDIUMTEXT,
  resultado_ia VARCHAR(100),
  confianza INT DEFAULT 0,
  face_descriptor MEDIUMTEXT DEFAULT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS productos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  uid VARCHAR(50) UNIQUE DEFAULT NULL,
  sku VARCHAR(100),
  nombre VARCHAR(200) NOT NULL,
  categoria VARCHAR(100),
  estado VARCHAR(30) DEFAULT 'Activo',
  stock INT DEFAULT 0,
  stock_minimo INT DEFAULT 5,
  precio_unitario DECIMAL(10,2) DEFAULT 0,
  ubicacion VARCHAR(200),
  notas TEXT,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS herramientas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  uid VARCHAR(50) UNIQUE DEFAULT NULL,
  nombre VARCHAR(200) NOT NULL,
  categoria VARCHAR(100),
  estado VARCHAR(30) DEFAULT 'Disponible',
  responsable_id INT DEFAULT NULL,
  notas TEXT,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS nfc_tags (
  id INT AUTO_INCREMENT PRIMARY KEY,
  uid VARCHAR(50) UNIQUE NOT NULL,
  tipo VARCHAR(50) DEFAULT 'libre',
  estado VARCHAR(30) DEFAULT 'libre',
  usuario_id INT DEFAULT NULL,
  producto_id INT DEFAULT NULL,
  herramienta_id INT DEFAULT NULL,
  label VARCHAR(200) DEFAULT NULL,
  area VARCHAR(100) DEFAULT NULL,
  notas TEXT,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS movimientos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nfc_tag_id INT DEFAULT NULL,
  usuario_id INT DEFAULT NULL,
  producto_id INT DEFAULT NULL,
  herramienta_id INT DEFAULT NULL,
  venta_id INT DEFAULT NULL,
  movimiento VARCHAR(50),
  tipo_objeto VARCHAR(50),
  uid_snapshot VARCHAR(50),
  status_message VARCHAR(500),
  source VARCHAR(50) DEFAULT 'nfc',
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS alertas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nfc_tag_id INT DEFAULT NULL,
  usuario_id INT DEFAULT NULL,
  producto_id INT DEFAULT NULL,
  herramienta_id INT DEFAULT NULL,
  tipo VARCHAR(50),
  nivel VARCHAR(30) DEFAULT 'medio',
  mensaje VARCHAR(500),
  estado VARCHAR(30) DEFAULT 'Pendiente',
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS evidencias (
  id INT AUTO_INCREMENT PRIMARY KEY,
  alert_id INT DEFAULT NULL,
  movimiento_id INT DEFAULT NULL,
  ruta_archivo VARCHAR(500),
  tipo VARCHAR(50) DEFAULT 'foto',
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ventas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  codigo VARCHAR(100),
  total DECIMAL(10,2) DEFAULT 0,
  items JSON,
  estado VARCHAR(30) DEFAULT 'completada',
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ventas_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  venta_id INT,
  producto_id INT,
  cantidad INT DEFAULT 1,
  precio_unitario DECIMAL(10,2) DEFAULT 0,
  subtotal DECIMAL(10,2) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ia_evidencias (
  id INT AUTO_INCREMENT PRIMARY KEY,
  empleado_id INT,
  nombre_detectado VARCHAR(200),
  confianza INT DEFAULT 0,
  foto_captura MEDIUMTEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
SQL

echo "[start.sh] Database ready. Starting PHP server on :5000..."
exec php -S 0.0.0.0:5000
