<?php
declare(strict_types=1);

require_once __DIR__ . '/../db.php';

function app_db(): mysqli
{
    return db();
}

function app_table_exists(mysqli $conn, string $table): bool
{
    $stmt = $conn->prepare(
        'SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ? LIMIT 1'
    );
    $stmt->bind_param('s', $table);
    $stmt->execute();
    $exists = (bool) $stmt->get_result()->fetch_row();
    $stmt->close();

    return $exists;
}

function app_column_exists(mysqli $conn, string $table, string $column): bool
{
    $stmt = $conn->prepare(
        'SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ? LIMIT 1'
    );
    $stmt->bind_param('ss', $table, $column);
    $stmt->execute();
    $exists = (bool) $stmt->get_result()->fetch_row();
    $stmt->close();

    return $exists;
}

function app_fetch_all(mysqli $conn, string $sql, string $types = '', array $params = []): array
{
    $stmt = $conn->prepare($sql);
    if ($types !== '' && $params !== []) {
        $stmt->bind_param($types, ...$params);
    }
    $stmt->execute();
    $result = $stmt->get_result();
    $rows = [];
    while ($row = $result->fetch_assoc()) {
        $rows[] = $row;
    }
    $stmt->close();

    return $rows;
}

function app_fetch_one(mysqli $conn, string $sql, string $types = '', array $params = []): ?array
{
    $rows = app_fetch_all($conn, $sql, $types, $params);

    return $rows[0] ?? null;
}

function app_config_map(mysqli $conn): array
{
    $rows = app_fetch_all($conn, 'SELECT clave, valor, tipo, descripcion FROM configuracion ORDER BY clave');
    $config = [];
    foreach ($rows as $row) {
        $config[$row['clave']] = $row['valor'];
    }

    return $config;
}

function app_config_value(mysqli $conn, string $key, mixed $default = null): mixed
{
    $row = app_fetch_one($conn, 'SELECT valor FROM configuracion WHERE clave = ? LIMIT 1', 's', [$key]);

    return $row ? $row['valor'] : $default;
}

function app_config_set(mysqli $conn, string $key, string $value, ?string $type = null, ?string $description = null): void
{
    $stmt = $conn->prepare(
        'INSERT INTO configuracion (clave, valor, tipo, descripcion) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE valor = VALUES(valor), tipo = COALESCE(VALUES(tipo), tipo), descripcion = COALESCE(VALUES(descripcion), descripcion)'
    );
    $stmt->bind_param('ssss', $key, $value, $type, $description);
    $stmt->execute();
    $stmt->close();
}

const APP_GMAIL_SENDER_EMAIL = 'ed.adria.romero@gmail.com';
const APP_GMAIL_APP_PASSWORD = 'gocoftndabitoogi';
const APP_GMAIL_RECIPIENT_KEY = 'gmail_recipient_email';
const APP_GMAIL_LEGACY_RECIPIENT_KEY = 'gmail_email';

function app_smtp_read_response($socket): string
{
    $lines = [];
    while (!feof($socket)) {
        $line = fgets($socket, 512);
        if ($line === false) {
            break;
        }

        $lines[] = rtrim($line, "\r\n");
        if (preg_match('/^\d{3}\s/', $line) === 1) {
            break;
        }
    }

    return implode("\n", $lines);
}

function app_smtp_expect($socket, array $expectedCodes): string
{
    $response = app_smtp_read_response($socket);
    $code = (int) substr($response, 0, 3);
    if (!in_array($code, $expectedCodes, true)) {
        throw new RuntimeException('Respuesta SMTP inesperada: ' . $response);
    }

    return $response;
}

function app_smtp_command($socket, string $command, array $expectedCodes): string
{
    fwrite($socket, $command . "\r\n");
    return app_smtp_expect($socket, $expectedCodes);
}

function app_recent_alert_duplicate(mysqli $conn, string $tipo, string $mensaje, array $context = [], int $windowSeconds = 10): ?array
{
    $movementId = isset($context['movimiento_id']) ? (int) $context['movimiento_id'] : 0;
    $tagId = isset($context['nfc_tag_id']) ? (int) $context['nfc_tag_id'] : 0;
    $userId = isset($context['usuario_id']) ? (int) $context['usuario_id'] : 0;
    $productId = isset($context['producto_id']) ? (int) $context['producto_id'] : 0;
    $toolId = isset($context['herramienta_id']) ? (int) $context['herramienta_id'] : 0;
    $rows = app_fetch_all(
        $conn,
        "SELECT *
         FROM alertas
         WHERE tipo = ?
           AND mensaje = ?
           AND created_at >= DATE_SUB(NOW(), INTERVAL ? SECOND)
         ORDER BY id DESC
         LIMIT 10",
        'ssi',
        [$tipo, $mensaje, $windowSeconds]
    );

    foreach ($rows as $row) {
        if (
            (int) ($row['movimiento_id'] ?? 0) === $movementId &&
            (int) ($row['nfc_tag_id'] ?? 0) === $tagId &&
            (int) ($row['usuario_id'] ?? 0) === $userId &&
            (int) ($row['producto_id'] ?? 0) === $productId &&
            (int) ($row['herramienta_id'] ?? 0) === $toolId
        ) {
            return $row;
        }
    }

    return null;
}

function app_send_gmail_mail(
    string $recipientEmail,
    string $subject,
    string $body,
    string $senderEmail,
    string $appPassword,
    ?string $htmlBody = null,
    array $attachments = []
): bool
{
    $recipientEmail = trim($recipientEmail);
    $senderEmail = trim($senderEmail);
    $appPassword = trim($appPassword);

    if ($recipientEmail === '' || $senderEmail === '' || $appPassword === '') {
        return false;
    }

    $socket = @stream_socket_client('tcp://smtp.gmail.com:587', $errno, $errstr, 15);
    if (!$socket) {
        throw new RuntimeException('No se pudo abrir SMTP: ' . $errstr);
    }

    stream_set_timeout($socket, 15);
    try {
        app_smtp_expect($socket, [220]);
        app_smtp_command($socket, 'EHLO tecnova.local', [250]);
        app_smtp_command($socket, 'STARTTLS', [220]);

        if (!stream_socket_enable_crypto($socket, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) {
            throw new RuntimeException('No se pudo iniciar TLS en SMTP.');
        }

        app_smtp_command($socket, 'EHLO tecnova.local', [250]);
        app_smtp_command($socket, 'AUTH LOGIN', [334]);
        app_smtp_command($socket, base64_encode($senderEmail), [334]);
        app_smtp_command($socket, base64_encode($appPassword), [235]);
        app_smtp_command($socket, 'MAIL FROM:<' . $senderEmail . '>', [250]);
        app_smtp_command($socket, 'RCPT TO:<' . $recipientEmail . '>', [250, 251]);
        app_smtp_command($socket, 'DATA', [354]);

        $textBody = $body;
        $message = [
            'From: TECNOVA <' . $senderEmail . '>',
            'To: ' . $recipientEmail,
            'Subject: ' . $subject,
            'MIME-Version: 1.0',
        ];

        if ($htmlBody !== null) {
            $relatedBoundary = 'related_' . bin2hex(random_bytes(8));
            $alternativeBoundary = 'alt_' . bin2hex(random_bytes(8));
            $hasAttachments = $attachments !== [];
            if ($hasAttachments) {
                $message[] = 'Content-Type: multipart/mixed; boundary="' . $relatedBoundary . '"';
            } else {
                $message[] = 'Content-Type: multipart/related; boundary="' . $relatedBoundary . '"';
            }
            $message[] = '';
            $message[] = '--' . $relatedBoundary;
            $message[] = 'Content-Type: multipart/alternative; boundary="' . $alternativeBoundary . '"';
            $message[] = '';
            $message[] = '--' . $alternativeBoundary;
            $message[] = 'Content-Type: text/plain; charset=UTF-8';
            $message[] = 'Content-Transfer-Encoding: 8bit';
            $message[] = '';
            $message[] = $textBody;
            $message[] = '--' . $alternativeBoundary;
            $message[] = 'Content-Type: text/html; charset=UTF-8';
            $message[] = 'Content-Transfer-Encoding: 8bit';
            $message[] = '';
            $message[] = $htmlBody;
            $message[] = '--' . $alternativeBoundary . '--';
            $logoPath = __DIR__ . '/../logo.jpeg';
            if (is_file($logoPath)) {
                $message[] = '--' . $relatedBoundary;
                $message[] = 'Content-Type: image/jpeg; name="logo.jpeg"';
                $message[] = 'Content-Transfer-Encoding: base64';
                $message[] = 'Content-ID: <tecnova-logo>';
                $message[] = 'Content-Disposition: inline; filename="logo.jpeg"';
                $message[] = '';
                $message[] = chunk_split(base64_encode((string) file_get_contents($logoPath)), 76, "\r\n");
            }
            foreach ($attachments as $attachment) {
                $filePath = (string) ($attachment['path'] ?? '');
                if (!is_file($filePath)) {
                    continue;
                }
                $mimeType = (string) ($attachment['mime'] ?? 'application/octet-stream');
                $fileName = (string) ($attachment['filename'] ?? basename($filePath));
                $contentId = trim((string) ($attachment['cid'] ?? ''));
                $inline = !empty($attachment['inline']);
                $message[] = '--' . $relatedBoundary;
                $message[] = 'Content-Type: ' . $mimeType . '; name="' . $fileName . '"';
                $message[] = 'Content-Transfer-Encoding: base64';
                if ($contentId !== '') {
                    $message[] = 'Content-ID: <' . $contentId . '>';
                }
                $message[] = 'Content-Disposition: ' . ($inline ? 'inline' : 'attachment') . '; filename="' . $fileName . '"';
                $message[] = '';
                $message[] = chunk_split(base64_encode((string) file_get_contents($filePath)), 76, "\r\n");
            }
            $message[] = '--' . $relatedBoundary . '--';
        } else {
            $message[] = 'Content-Type: text/plain; charset=UTF-8';
            $message[] = '';
            $message[] = $textBody;
        }

        $payload = str_replace("\n.", "\n..", implode("\r\n", $message));
        fwrite($socket, $payload . "\r\n.\r\n");

        app_smtp_expect($socket, [250]);
        app_smtp_command($socket, 'QUIT', [221]);
        fclose($socket);
        return true;
    } catch (Throwable $exception) {
        fclose($socket);
        throw $exception;
    }
}

function app_notify_alert_email(mysqli $conn, array $alert, array $context = []): void
{
    $recipientEmail = trim((string) app_config_value(
        $conn,
        APP_GMAIL_RECIPIENT_KEY,
        ''
    ));
    $appPassword = APP_GMAIL_APP_PASSWORD;
    if ($recipientEmail === '' || $appPassword === '') {
        return;
    }

    $subject = sprintf(
        'TECNOVA %s - %s',
        strtoupper((string) ($alert['nivel'] ?? 'ALERTA')),
        (string) ($alert['tipo'] ?? 'notificacion')
    );

    $bodyLines = [
        'Se generó una alerta en TECNOVA.',
        '',
        'Tipo: ' . (string) ($alert['tipo'] ?? 'alerta'),
        'Nivel: ' . (string) ($alert['nivel'] ?? 'medio'),
        'Mensaje: ' . (string) ($alert['mensaje'] ?? ''),
        'Fecha: ' . date('Y-m-d H:i:s'),
    ];

    if (!empty($context['movimiento_id'])) {
        $bodyLines[] = 'Movimiento ID: ' . (string) $context['movimiento_id'];
    }
    if (!empty($context['nfc_tag_id'])) {
        $bodyLines[] = 'Tag NFC ID: ' . (string) $context['nfc_tag_id'];
    }
    if (!empty($context['usuario_id'])) {
        $bodyLines[] = 'Usuario ID: ' . (string) $context['usuario_id'];
    }
    if (!empty($context['producto_id'])) {
        $bodyLines[] = 'Producto ID: ' . (string) $context['producto_id'];
    }
    if (!empty($context['herramienta_id'])) {
        $bodyLines[] = 'Herramienta ID: ' . (string) $context['herramienta_id'];
    }

    $bodyLines[] = '';
    $bodyLines[] = 'Mensaje generado por el sistema de monitoreo TECNOVA.';

    $htmlBody = '<div style="font-family:Arial,sans-serif;background:#0f172a;color:#e2e8f0;padding:24px;border-radius:16px">'
        . '<div style="text-align:center;margin-bottom:20px"><img src="cid:tecnova-logo" alt="TECNOVA" style="max-width:150px;height:auto;border:3px solid #d4af37;border-radius:14px;padding:4px;background:#111827"></div>'
        . '<h2 style="margin:0 0 12px;color:#22d3ee">Alerta TECNOVA</h2>'
        . '<p style="margin:0 0 8px">Tipo: <strong>' . htmlspecialchars((string) ($alert['tipo'] ?? 'alerta'), ENT_QUOTES, 'UTF-8') . '</strong></p>'
        . '<p style="margin:0 0 8px">Nivel: <strong>' . htmlspecialchars((string) ($alert['nivel'] ?? 'medio'), ENT_QUOTES, 'UTF-8') . '</strong></p>'
        . '<p style="margin:0 0 12px">Mensaje: ' . htmlspecialchars((string) ($alert['mensaje'] ?? ''), ENT_QUOTES, 'UTF-8') . '</p>'
        . '<div style="margin:18px 0;padding-top:14px;border-top:1px solid rgba(148,163,184,0.25);font-size:12px;color:#94a3b8">'
        . 'TECNOVA | Seguridad e inventario | Tecnova Technologies'
        . '<br>Este mensaje fue generado automaticamente por el sistema.'
        . '</div>'
        . '</div>';

    try {
        app_send_gmail_mail(
            $recipientEmail,
            $subject,
            implode("\n", $bodyLines),
            APP_GMAIL_SENDER_EMAIL,
            $appPassword,
            $htmlBody
        );
    } catch (Throwable $exception) {
        error_log('No se pudo enviar correo TECNOVA: ' . $exception->getMessage());
    }
}

function app_notify_alert_evidence_email(mysqli $conn, int $alertId, string $evidencePath, string $evidenceLabel = 'Evidencia'): void
{
    $recipientEmail = trim((string) app_config_value(
        $conn,
        APP_GMAIL_RECIPIENT_KEY,
        ''
    ));
    $appPassword = APP_GMAIL_APP_PASSWORD;
    if ($recipientEmail === '' || $appPassword === '') {
        return;
    }

    $alert = app_fetch_one($conn, 'SELECT * FROM alertas WHERE id = ? LIMIT 1', 'i', [$alertId]);
    if (!$alert) {
        return;
    }

    $absolutePath = $evidencePath;
    if (!is_file($absolutePath)) {
        $absolutePath = __DIR__ . '/../' . ltrim($evidencePath, '/\\');
    }

    if (!is_file($absolutePath)) {
        return;
    }

    $subject = sprintf(
        'TECNOVA ROBO - evidencia %s',
        strtoupper((string) ($alert['tipo'] ?? 'alerta'))
    );

    $body = sprintf(
        "Se adjunta evidencia del evento.\nTipo: %s\nNivel: %s\nMensaje: %s\nFecha: %s",
        (string) ($alert['tipo'] ?? 'alerta'),
        (string) ($alert['nivel'] ?? 'medio'),
        (string) ($alert['mensaje'] ?? ''),
        date('Y-m-d H:i:s')
    );

    $htmlBody = '<div style="font-family:Arial,sans-serif;background:#0f172a;color:#e2e8f0;padding:24px;border-radius:16px">'
        . '<div style="text-align:center;margin-bottom:20px">'
        . '<img src="cid:tecnova-logo" alt="TECNOVA" style="max-width:150px;height:auto;border:3px solid #d4af37;border-radius:14px;padding:6px;background:#111827">'
        . '</div>'
        . '<h2 style="margin:0 0 12px;color:#fbbf24">Evidencia de robo</h2>'
        . '<p style="margin:0 0 8px">Tipo: <strong>' . htmlspecialchars((string) ($alert['tipo'] ?? 'alerta'), ENT_QUOTES, 'UTF-8') . '</strong></p>'
        . '<p style="margin:0 0 8px">Nivel: <strong>' . htmlspecialchars((string) ($alert['nivel'] ?? 'medio'), ENT_QUOTES, 'UTF-8') . '</strong></p>'
        . '<p style="margin:0 0 12px">Mensaje: ' . htmlspecialchars((string) ($alert['mensaje'] ?? ''), ENT_QUOTES, 'UTF-8') . '</p>'
        . '<div style="margin:16px 0;padding:14px;border:1px solid rgba(212,175,55,0.35);border-radius:14px;background:rgba(15,23,42,0.8)">'
        . '<img src="cid:evidence-photo" alt="' . htmlspecialchars($evidenceLabel, ENT_QUOTES, 'UTF-8') . '" style="max-width:100%;height:auto;border-radius:12px;border:2px solid #d4af37;">'
        . '</div>'
        . '<div style="margin:18px 0;padding-top:14px;border-top:1px solid rgba(148,163,184,0.25);font-size:12px;color:#94a3b8">'
        . 'TECNOVA | Seguridad e inventario | Tecnova Technologies'
        . '<br>Este mensaje fue generado automaticamente por el sistema.'
        . '</div>'
        . '</div>';

    try {
        app_send_gmail_mail(
            $recipientEmail,
            $subject,
            $body,
            APP_GMAIL_SENDER_EMAIL,
            $appPassword,
            $htmlBody,
            [
                [
                    'path' => $absolutePath,
                    'mime' => 'image/jpeg',
                    'cid' => 'evidence-photo',
                    'filename' => basename($absolutePath),
                    'inline' => true,
                ],
            ]
        );
    } catch (Throwable $exception) {
        error_log('No se pudo enviar correo de evidencia TECNOVA: ' . $exception->getMessage());
    }
}

function app_subject_label(array $subject): string
{
    return (string) ($subject['nombre'] ?? $subject['label'] ?? $subject['codigo'] ?? $subject['codigo'] ?? 'Sin nombre');
}

function app_subject_kind(array $subject): string
{
    $tipo = strtolower(trim((string) ($subject['tipo'] ?? $subject['tipo_uid'] ?? '')));
    if (in_array($tipo, ['empleado', 'producto', 'herramienta'], true)) {
        return $tipo;
    }

    if (array_key_exists('correo', $subject) || array_key_exists('puesto', $subject) || array_key_exists('horario', $subject)) {
        return 'empleado';
    }

    if (array_key_exists('sku', $subject) || array_key_exists('stock', $subject) || array_key_exists('precio_unitario', $subject) || array_key_exists('categoria', $subject) && array_key_exists('ubicacion', $subject)) {
        return 'producto';
    }

    if (array_key_exists('codigo', $subject) || array_key_exists('responsable_id', $subject)) {
        return 'herramienta';
    }

    return 'desconocido';
}

function app_sync_tag_for_subject(mysqli $conn, string $uid, array $subject): ?array
{
    $tipo = app_subject_kind($subject);
    if (!in_array($tipo, ['empleado', 'producto', 'herramienta'], true)) {
        return null;
    }

    $tag = app_fetch_one($conn, 'SELECT * FROM nfc_tags WHERE uid = ? LIMIT 1', 's', [$uid]);
    $estado = ((string) ($subject['estado'] ?? '') === 'extraviado') ? 'retirado' : 'asignado';
    $label = app_subject_label($subject);
    $area = (string) ($subject['area'] ?? '');

    if ($tag) {
        $stmt = $conn->prepare(
            'UPDATE nfc_tags SET tipo = ?, estado = ?, usuario_id = ?, producto_id = ?, herramienta_id = ?, label = ?, area = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
        );
        $usuarioId = $tipo === 'empleado' ? (int) ($subject['id'] ?? 0) : null;
        $productoId = $tipo === 'producto' ? (int) ($subject['id'] ?? 0) : null;
        $herramientaId = $tipo === 'herramienta' ? (int) ($subject['id'] ?? 0) : null;
        $tagId = (int) $tag['id'];
        $stmt->bind_param('ssiiissi', $tipo, $estado, $usuarioId, $productoId, $herramientaId, $label, $area, $tagId);
        $stmt->execute();
        $stmt->close();

        return app_fetch_one($conn, 'SELECT * FROM nfc_tags WHERE id = ? LIMIT 1', 'i', [$tagId]);
    }

    $usuarioId = $tipo === 'empleado' ? (int) ($subject['id'] ?? 0) : null;
    $productoId = $tipo === 'producto' ? (int) ($subject['id'] ?? 0) : null;
    $herramientaId = $tipo === 'herramienta' ? (int) ($subject['id'] ?? 0) : null;
    $stmt = $conn->prepare(
        'INSERT INTO nfc_tags (uid, tipo, estado, usuario_id, producto_id, herramienta_id, label, area, notas) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    $notes = (string) ($subject['notas'] ?? '');
    $stmt->bind_param('sssiiisss', $uid, $tipo, $estado, $usuarioId, $productoId, $herramientaId, $label, $area, $notes);
    $stmt->execute();
    $tagId = $stmt->insert_id;
    $stmt->close();

    return app_fetch_one($conn, 'SELECT * FROM nfc_tags WHERE id = ? LIMIT 1', 'i', [$tagId]);
}

function app_release_tag_record(mysqli $conn, array $tag): ?array
{
    $tagId = (int) ($tag['id'] ?? 0);
    if ($tagId <= 0) {
        return null;
    }

    $linkedProductId = (int) ($tag['producto_id'] ?? 0);
    if ($linkedProductId > 0) {
        $stmt = $conn->prepare('UPDATE productos SET uid = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?');
        $stmt->bind_param('i', $linkedProductId);
        $stmt->execute();
        $stmt->close();
    }

    $linkedUserId = (int) ($tag['usuario_id'] ?? 0);
    if ($linkedUserId > 0) {
        $stmt = $conn->prepare('UPDATE usuarios SET uid = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?');
        $stmt->bind_param('i', $linkedUserId);
        $stmt->execute();
        $stmt->close();
    }

    $linkedToolId = (int) ($tag['herramienta_id'] ?? 0);
    if ($linkedToolId > 0) {
        $stmt = $conn->prepare('UPDATE herramientas SET uid = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?');
        $stmt->bind_param('i', $linkedToolId);
        $stmt->execute();
        $stmt->close();
    }

    $stmt = $conn->prepare(
        'UPDATE nfc_tags
         SET tipo = "libre", estado = "libre", usuario_id = NULL, producto_id = NULL, herramienta_id = NULL, label = NULL, area = NULL, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?'
    );
    $stmt->bind_param('i', $tagId);
    $stmt->execute();
    $stmt->close();

    return app_fetch_one($conn, 'SELECT * FROM nfc_tags WHERE id = ? LIMIT 1', 'i', [$tagId]);
}

function app_release_tag_by_id(mysqli $conn, int $tagId): ?array
{
    if ($tagId <= 0) {
        return null;
    }

    $tag = app_fetch_one($conn, 'SELECT * FROM nfc_tags WHERE id = ? LIMIT 1', 'i', [$tagId]);
    if (!$tag) {
        return null;
    }

    return app_release_tag_record($conn, $tag);
}

function app_release_tag_by_uid(mysqli $conn, string $uid): ?array
{
    $uid = sanitize_uid($uid);
    if ($uid === '') {
        return null;
    }

    $tag = app_fetch_one($conn, 'SELECT * FROM nfc_tags WHERE uid = ? LIMIT 1', 's', [$uid]);
    if (!$tag) {
        return null;
    }

    return app_release_tag_record($conn, $tag);
}

function app_recent_duplicate_movement(mysqli $conn, ?int $tagId, string $uid, string $movement, string $source, int $windowSeconds = 2): ?array
{
    $windowSeconds = max(1, $windowSeconds);

    if ($tagId !== null && $tagId > 0) {
        return app_fetch_one(
            $conn,
            'SELECT * FROM movimientos
             WHERE nfc_tag_id = ? AND movimiento = ? AND source = ? AND created_at >= DATE_SUB(NOW(), INTERVAL ? SECOND)
             ORDER BY id DESC
             LIMIT 1',
            'issi',
            [$tagId, $movement, $source, $windowSeconds]
        );
    }

    if ($uid !== '') {
        return app_fetch_one(
            $conn,
            'SELECT * FROM movimientos
             WHERE uid_snapshot = ? AND movimiento = ? AND source = ? AND created_at >= DATE_SUB(NOW(), INTERVAL ? SECOND)
             ORDER BY id DESC
             LIMIT 1',
            'sssi',
            [$uid, $movement, $source, $windowSeconds]
        );
    }

    return null;
}

function app_resolve_subject_by_uid(mysqli $conn, string $uid): array
{
    $uid = sanitize_uid($uid);
    if ($uid === '') {
        return [
            'tipo' => 'desconocido',
            'tag' => null,
            'record' => null,
            'uid' => '',
        ];
    }

    $tag = app_fetch_one(
        $conn,
        'SELECT nt.*, u.nombre, u.area AS usuario_area, u.puesto, u.estado AS usuario_estado,
                p.nombre AS producto_nombre, p.categoria, p.ubicacion, p.precio_unitario, p.stock, p.stock_minimo, p.estado AS producto_estado,
                h.nombre AS herramienta_nombre, h.estado AS herramienta_estado, h.responsable_id
         FROM nfc_tags nt
         LEFT JOIN usuarios u ON u.id = nt.usuario_id
         LEFT JOIN productos p ON p.id = nt.producto_id
         LEFT JOIN herramientas h ON h.id = nt.herramienta_id
         WHERE nt.uid = ?
         LIMIT 1',
        's',
        [$uid]
    );

    if ($tag) {
        $tipo = (string) $tag['tipo'];
        $record = null;
        if ($tipo === 'empleado' && !empty($tag['usuario_id'])) {
            $record = app_fetch_one($conn, 'SELECT * FROM usuarios WHERE id = ? LIMIT 1', 'i', [(int) $tag['usuario_id']]);
        } elseif ($tipo === 'producto' && !empty($tag['producto_id'])) {
            $record = app_fetch_one($conn, 'SELECT * FROM productos WHERE id = ? LIMIT 1', 'i', [(int) $tag['producto_id']]);
        } elseif ($tipo === 'herramienta' && !empty($tag['herramienta_id'])) {
            $record = app_fetch_one($conn, 'SELECT * FROM herramientas WHERE id = ? LIMIT 1', 'i', [(int) $tag['herramienta_id']]);
        }

        return [
            'tipo' => $tipo,
            'uid' => $uid,
            'tag' => $tag,
            'record' => $record,
        ];
    }

    $empleado = app_fetch_one($conn, 'SELECT * FROM usuarios WHERE uid = ? LIMIT 1', 's', [$uid]);
    if ($empleado) {
        $tag = app_sync_tag_for_subject($conn, $uid, $empleado);

        return ['tipo' => 'empleado', 'uid' => $uid, 'tag' => $tag, 'record' => $empleado];
    }

    $producto = app_fetch_one($conn, 'SELECT * FROM productos WHERE uid = ? LIMIT 1', 's', [$uid]);
    if ($producto) {
        $tag = app_sync_tag_for_subject($conn, $uid, $producto);

        return ['tipo' => 'producto', 'uid' => $uid, 'tag' => $tag, 'record' => $producto];
    }

    $herramienta = app_fetch_one($conn, 'SELECT * FROM herramientas WHERE uid = ? LIMIT 1', 's', [$uid]);
    if ($herramienta) {
        $tag = app_sync_tag_for_subject($conn, $uid, $herramienta);

        return ['tipo' => 'herramienta', 'uid' => $uid, 'tag' => $tag, 'record' => $herramienta];
    }

    return [
        'tipo' => 'desconocido',
        'uid' => $uid,
        'tag' => null,
        'record' => null,
    ];
}

function app_reconcile_missing_tags(mysqli $conn): void
{
    $employees = app_fetch_all(
        $conn,
        "SELECT u.*
         FROM usuarios u
         LEFT JOIN nfc_tags nt ON nt.usuario_id = u.id
         WHERE u.uid IS NOT NULL AND u.uid <> '' AND nt.id IS NULL
         LIMIT 200"
    );
    foreach ($employees as $employee) {
        app_sync_tag_for_subject($conn, (string) $employee['uid'], array_merge($employee, ['tipo' => 'empleado']));
    }

    $products = app_fetch_all(
        $conn,
        "SELECT p.*
         FROM productos p
         LEFT JOIN nfc_tags nt ON nt.producto_id = p.id
         WHERE p.uid IS NOT NULL AND p.uid <> '' AND nt.id IS NULL
         LIMIT 200"
    );
    foreach ($products as $product) {
        app_sync_tag_for_subject($conn, (string) $product['uid'], array_merge($product, ['tipo' => 'producto']));
    }

    $tools = app_fetch_all(
        $conn,
        "SELECT h.*
         FROM herramientas h
         LEFT JOIN nfc_tags nt ON nt.herramienta_id = h.id
         WHERE h.uid IS NOT NULL AND h.uid <> '' AND nt.id IS NULL
         LIMIT 200"
    );
    foreach ($tools as $tool) {
        app_sync_tag_for_subject($conn, (string) $tool['uid'], array_merge($tool, ['tipo' => 'herramienta']));
    }
}

function app_last_movement(mysqli $conn, ?int $tagId = null, ?string $uid = null): ?array
{
    if ($tagId > 0) {
        return app_fetch_one(
            $conn,
            'SELECT * FROM movimientos WHERE nfc_tag_id = ? ORDER BY id DESC LIMIT 1',
            'i',
            [$tagId]
        );
    }

    if ($uid !== null && $uid !== '') {
        return app_fetch_one(
            $conn,
            'SELECT * FROM movimientos WHERE uid_snapshot = ? ORDER BY id DESC LIMIT 1',
            's',
            [$uid]
        );
    }

    return null;
}

function app_register_movement(
    mysqli $conn,
    array $subject,
    string $movement,
    string $message,
    array $context = []
): int {
    $tagId = isset($subject['tag']['id']) ? (int) $subject['tag']['id'] : 0;
    $tipo = app_subject_kind($subject);
    $uid = (string) ($subject['uid'] ?? '');
    $userId = isset($subject['record']['id']) && $tipo === 'empleado' ? (int) $subject['record']['id'] : 0;
    $productId = isset($subject['record']['id']) && $tipo === 'producto' ? (int) $subject['record']['id'] : 0;
    $toolId = isset($subject['record']['id']) && $tipo === 'herramienta' ? (int) $subject['record']['id'] : 0;
    $saleId = isset($context['venta_id']) ? (int) $context['venta_id'] : 0;
    $quantity = max(1, (int) ($context['cantidad'] ?? 1));
    $source = (string) ($context['source'] ?? 'web');
    $fotoGeneral = $context['foto_general'] ?? null;
    $fotoRostro = $context['foto_rostro'] ?? null;
    $resultadoIa = $context['resultado_ia'] ?? null;
    $confianza = isset($context['confianza']) ? (float) $context['confianza'] : null;

    $stmt = $conn->prepare(
        'INSERT INTO movimientos
            (nfc_tag_id, uid_snapshot, movimiento, tipo_objeto, usuario_id, producto_id, herramienta_id, venta_id, cantidad, status_message, source, foto_general, foto_rostro, resultado_ia, confianza)
         VALUES (NULLIF(?, 0), ?, ?, ?, NULLIF(?, 0), NULLIF(?, 0), NULLIF(?, 0), NULLIF(?, 0), ?, ?, ?, ?, ?, ?, ?)'
    );
    $stmt->bind_param(
        'isssiiiiisssssd',
        $tagId,
        $uid,
        $movement,
        $tipo,
        $userId,
        $productId,
        $toolId,
        $saleId,
        $quantity,
        $message,
        $source,
        $fotoGeneral,
        $fotoRostro,
        $resultadoIa,
        $confianza
    );
    $stmt->execute();
    $movementId = $stmt->insert_id;
    $stmt->close();

    if ($tagId !== null) {
        $tagStmt = $conn->prepare('UPDATE nfc_tags SET estado = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?');
        $tagState = in_array($movement, ['entrada', 'venta', 'prestamo', 'devolucion'], true) ? 'asignado' : 'libre';
        $tagStmt->bind_param('si', $tagState, $tagId);
        $tagStmt->execute();
        $tagStmt->close();
    }

    return $movementId;
}

function app_create_alert(
    mysqli $conn,
    string $tipo,
    string $nivel,
    string $mensaje,
    array $context = []
): int {
    $duplicateAlert = app_recent_alert_duplicate($conn, $tipo, $mensaje, $context);
    if ($duplicateAlert) {
        return (int) ($duplicateAlert['id'] ?? 0);
    }

    $stmt = $conn->prepare(
        'INSERT INTO alertas (movimiento_id, nivel, tipo, mensaje, nfc_tag_id, usuario_id, producto_id, herramienta_id)
         VALUES (NULLIF(?, 0), ?, ?, ?, NULLIF(?, 0), NULLIF(?, 0), NULLIF(?, 0), NULLIF(?, 0))'
    );
    $movementId = isset($context['movimiento_id']) ? (int) $context['movimiento_id'] : 0;
    $tagId = isset($context['nfc_tag_id']) ? (int) $context['nfc_tag_id'] : 0;
    $userId = isset($context['usuario_id']) ? (int) $context['usuario_id'] : 0;
    $productId = isset($context['producto_id']) ? (int) $context['producto_id'] : 0;
    $toolId = isset($context['herramienta_id']) ? (int) $context['herramienta_id'] : 0;
    $stmt->bind_param('isssiiii', $movementId, $nivel, $tipo, $mensaje, $tagId, $userId, $productId, $toolId);
    $stmt->execute();
    $alertId = $stmt->insert_id;
    $stmt->close();

    if ($tipo !== 'robo') {
        app_notify_alert_email($conn, [
            'tipo' => $tipo,
            'nivel' => $nivel,
            'mensaje' => $mensaje,
        ], $context);
    }

    return $alertId;
}

function app_create_evidence(
    mysqli $conn,
    int $alertId,
    ?int $movementId,
    string $tipo,
    string $filePath,
    ?string $description = null
): int {
    $stmt = $conn->prepare(
        'INSERT INTO evidencias (alert_id, movimiento_id, tipo, ruta_archivo, descripcion) VALUES (NULLIF(?, 0), NULLIF(?, 0), ?, ?, ?)'
    );
    $movementValue = $movementId ?? 0;
    $stmt->bind_param('iisss', $alertId, $movementValue, $tipo, $filePath, $description);
    $stmt->execute();
    $evidenceId = $stmt->insert_id;
    $stmt->close();

    return $evidenceId;
}

function app_record_theft_check(mysqli $conn, array $subject, string $movement, array $context, int $movementId): ?array
{
    $tipo = app_subject_kind($subject);
    if ($tipo !== 'producto' || $movement !== 'salida') {
        return null;
    }

    $ventaAutorizada = !empty($context['venta_id']);
    $prestamoAutorizado = !empty($context['prestamo_autorizado']);

    if ($ventaAutorizada || $prestamoAutorizado) {
        return null;
    }

    $product = $subject['record'] ?? [];
    $message = sprintf('Posible robo detectado en %s (%s).', $product['nombre'] ?? 'producto', $subject['uid'] ?? '');
    $alertId = app_create_alert($conn, 'robo', 'critica', $message, [
        'movimiento_id' => $movementId,
        'nfc_tag_id' => isset($subject['tag']['id']) ? (int) $subject['tag']['id'] : null,
        'producto_id' => isset($product['id']) ? (int) $product['id'] : null,
    ]);

    return [
        'alert_id' => $alertId,
        'mensaje' => $message,
        'nivel' => 'critica',
    ];
}

function app_money(float|int|string|null $value): string
{
    return number_format((float) $value, 2, '.', '');
}

function app_code(string $prefix): string
{
    return sprintf('%s-%s-%04d', $prefix, date('Ymd'), random_int(1, 9999));
}

function app_format_date(?string $dateText): ?string
{
    if (!$dateText) {
        return null;
    }

    return date('Y-m-d H:i:s', strtotime($dateText) ?: time());
}
