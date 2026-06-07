CREATE DATABASE IF NOT EXISTS sistema_nfc CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE sistema_nfc;

CREATE TABLE IF NOT EXISTS usuarios (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    uid VARCHAR(32) NOT NULL UNIQUE,
    internal_id VARCHAR(32) NOT NULL UNIQUE,
    nombre VARCHAR(140) NOT NULL,
    correo VARCHAR(140) DEFAULT NULL,
    tipo ENUM('empleado','jefe','visitante','contratista') NOT NULL DEFAULT 'empleado',
    area VARCHAR(120) DEFAULT NULL,
    puesto VARCHAR(120) DEFAULT NULL,
    horario VARCHAR(80) DEFAULT NULL,
    estado ENUM('Activo','Inactivo','Licencia','Despedido') NOT NULL DEFAULT 'Activo',
    notas TEXT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS productos (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    uid VARCHAR(32) DEFAULT NULL UNIQUE,
    sku VARCHAR(32) NOT NULL UNIQUE,
    nombre VARCHAR(180) NOT NULL,
    categoria VARCHAR(80) NOT NULL,
    ubicacion VARCHAR(120) DEFAULT NULL,
    precio_unitario DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    stock INT UNSIGNED NOT NULL DEFAULT 0,
    stock_minimo INT UNSIGNED NOT NULL DEFAULT 0,
    estado ENUM('activo','agotado','extraviado','vendido') NOT NULL DEFAULT 'activo',
    notas TEXT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS herramientas (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    uid VARCHAR(32) DEFAULT NULL UNIQUE,
    codigo VARCHAR(32) NOT NULL UNIQUE,
    nombre VARCHAR(180) NOT NULL,
    categoria VARCHAR(80) DEFAULT NULL,
    responsable_id INT UNSIGNED DEFAULT NULL,
    estado ENUM('disponible','prestado','mantenimiento','perdido') NOT NULL DEFAULT 'disponible',
    notas TEXT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_herramientas_responsable FOREIGN KEY (responsable_id) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS nfc_tags (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    uid VARCHAR(32) NOT NULL UNIQUE,
    tipo ENUM('empleado','producto','herramienta','libre') NOT NULL DEFAULT 'libre',
    estado ENUM('libre','asignado','retirado') NOT NULL DEFAULT 'libre',
    usuario_id INT UNSIGNED DEFAULT NULL,
    producto_id INT UNSIGNED DEFAULT NULL,
    herramienta_id INT UNSIGNED DEFAULT NULL,
    label VARCHAR(140) DEFAULT NULL,
    area VARCHAR(120) DEFAULT NULL,
    notas TEXT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    last_seen_at TIMESTAMP NULL DEFAULT NULL,
    CONSTRAINT fk_nfc_tags_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL,
    CONSTRAINT fk_nfc_tags_producto FOREIGN KEY (producto_id) REFERENCES productos(id) ON DELETE SET NULL,
    CONSTRAINT fk_nfc_tags_herramienta FOREIGN KEY (herramienta_id) REFERENCES herramientas(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ventas (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    codigo VARCHAR(32) NOT NULL UNIQUE,
    subtotal DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    impuesto DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    total DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    items INT UNSIGNED NOT NULL DEFAULT 0,
    realizado_por INT UNSIGNED DEFAULT NULL,
    estado ENUM('completada','cancelada') NOT NULL DEFAULT 'completada',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_ventas_usuario FOREIGN KEY (realizado_por) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ventas_items (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    venta_id INT UNSIGNED NOT NULL,
    producto_id INT UNSIGNED NOT NULL,
    cantidad INT UNSIGNED NOT NULL DEFAULT 1,
    precio_unitario DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    total_linea DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    CONSTRAINT fk_ventas_items_venta FOREIGN KEY (venta_id) REFERENCES ventas(id) ON DELETE CASCADE,
    CONSTRAINT fk_ventas_items_producto FOREIGN KEY (producto_id) REFERENCES productos(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS movimientos (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    nfc_tag_id INT UNSIGNED DEFAULT NULL,
    uid_snapshot VARCHAR(32) NOT NULL,
    movimiento ENUM('entrada','salida','venta','prestamo','devolucion','extraviado','otro') NOT NULL,
    tipo_objeto ENUM('empleado','producto','herramienta','desconocido') NOT NULL,
    usuario_id INT UNSIGNED DEFAULT NULL,
    producto_id INT UNSIGNED DEFAULT NULL,
    herramienta_id INT UNSIGNED DEFAULT NULL,
    venta_id INT UNSIGNED DEFAULT NULL,
    cantidad INT UNSIGNED DEFAULT 1,
    status_message VARCHAR(190) DEFAULT NULL,
    source VARCHAR(80) NOT NULL DEFAULT 'web',
    foto_general VARCHAR(255) DEFAULT NULL,
    foto_rostro VARCHAR(255) DEFAULT NULL,
    resultado_ia VARCHAR(140) DEFAULT NULL,
    confianza DECIMAL(5,2) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_movimientos_nfc FOREIGN KEY (nfc_tag_id) REFERENCES nfc_tags(id) ON DELETE SET NULL,
    CONSTRAINT fk_movimientos_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL,
    CONSTRAINT fk_movimientos_producto FOREIGN KEY (producto_id) REFERENCES productos(id) ON DELETE SET NULL,
    CONSTRAINT fk_movimientos_herramienta FOREIGN KEY (herramienta_id) REFERENCES herramientas(id) ON DELETE SET NULL,
    CONSTRAINT fk_movimientos_venta FOREIGN KEY (venta_id) REFERENCES ventas(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS alertas (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    movimiento_id INT UNSIGNED DEFAULT NULL,
    nivel ENUM('critica','alta','media','baja') NOT NULL DEFAULT 'media',
    tipo ENUM('robo','salida_no_autorizada','falta_inventario','acceso_no_autorizado','herramienta_fuera') NOT NULL,
    mensaje VARCHAR(255) NOT NULL,
    nfc_tag_id INT UNSIGNED DEFAULT NULL,
    usuario_id INT UNSIGNED DEFAULT NULL,
    producto_id INT UNSIGNED DEFAULT NULL,
    herramienta_id INT UNSIGNED DEFAULT NULL,
    evidencia_id INT UNSIGNED DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_alertas_movimiento FOREIGN KEY (movimiento_id) REFERENCES movimientos(id) ON DELETE SET NULL,
    CONSTRAINT fk_alertas_nfc FOREIGN KEY (nfc_tag_id) REFERENCES nfc_tags(id) ON DELETE SET NULL,
    CONSTRAINT fk_alertas_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL,
    CONSTRAINT fk_alertas_producto FOREIGN KEY (producto_id) REFERENCES productos(id) ON DELETE SET NULL,
    CONSTRAINT fk_alertas_herramienta FOREIGN KEY (herramienta_id) REFERENCES herramientas(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS evidencias (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    alert_id INT UNSIGNED DEFAULT NULL,
    movimiento_id INT UNSIGNED DEFAULT NULL,
    tipo ENUM('foto','video','recorte') NOT NULL,
    ruta_archivo VARCHAR(255) NOT NULL,
    descripcion VARCHAR(255) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_evidencias_alerta FOREIGN KEY (alert_id) REFERENCES alertas(id) ON DELETE SET NULL,
    CONSTRAINT fk_evidencias_movimiento FOREIGN KEY (movimiento_id) REFERENCES movimientos(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rostros_empleados (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT UNSIGNED DEFAULT NULL,
    foto_general VARCHAR(255) DEFAULT NULL,
    foto_rostro VARCHAR(255) DEFAULT NULL,
    resultado_ia VARCHAR(140) DEFAULT NULL,
    confianza DECIMAL(5,2) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_rostros_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS configuracion (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    clave VARCHAR(80) NOT NULL UNIQUE,
    valor TEXT NOT NULL,
    tipo VARCHAR(40) DEFAULT NULL,
    descripcion VARCHAR(255) DEFAULT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    nfc_tag_id INT UNSIGNED DEFAULT NULL,
    movimiento_id INT UNSIGNED DEFAULT NULL,
    message VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_notifications_nfc FOREIGN KEY (nfc_tag_id) REFERENCES nfc_tags(id) ON DELETE SET NULL,
    CONSTRAINT fk_notifications_movimiento FOREIGN KEY (movimiento_id) REFERENCES movimientos(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_usuarios_uid ON usuarios(uid);
CREATE INDEX idx_usuarios_area ON usuarios(area);
CREATE INDEX idx_productos_categoria ON productos(categoria);
CREATE INDEX idx_productos_estado ON productos(estado);
CREATE INDEX idx_herramientas_estado ON herramientas(estado);
CREATE INDEX idx_nfc_tags_tipo_estado ON nfc_tags(tipo, estado);
CREATE INDEX idx_ventas_created_at ON ventas(created_at);
CREATE INDEX idx_movimientos_created_at ON movimientos(created_at);
CREATE INDEX idx_movimientos_uid_snapshot ON movimientos(uid_snapshot);
CREATE INDEX idx_alertas_created_at ON alertas(created_at);
CREATE INDEX idx_evidencias_created_at ON evidencias(created_at);
CREATE INDEX idx_rostros_created_at ON rostros_empleados(created_at);

INSERT INTO configuracion (clave, valor, tipo, descripcion) VALUES
('platform_name', 'TECNOVA', 'string', 'Nombre de la plataforma'),
('company_name', 'Tu Empresa', 'string', 'Nombre comercial'),
('gmail_recipient_email', '', 'string', 'Correo destinatario de notificaciones Gmail'),
('gmail_email', '', 'string', 'Compatibilidad con configuracion anterior de Gmail'),
('gmail_app_password', '', 'password', 'Password de aplicacion Gmail'),
('tax_rate', '0.19', 'number', 'Impuesto por defecto'),
('serial_port', 'COM3', 'string', 'Puerto serial del ESP32'),
('baudrate', '115200', 'number', 'Velocidad serial del ESP32')
ON DUPLICATE KEY UPDATE
    valor = VALUES(valor),
    tipo = VALUES(tipo),
    descripcion = VALUES(descripcion);
