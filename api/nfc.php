<?php
declare(strict_types=1);

require_once __DIR__ . '/app.php';

function app_next_employee_movement(mysqli $conn, array $subject): string
{
    $tagId = isset($subject['tag']['id']) ? (int) $subject['tag']['id'] : null;
    $last = app_last_movement($conn, $tagId, (string) ($subject['uid'] ?? ''));
    return (($last['movimiento'] ?? '') === 'entrada') ? 'salida' : 'entrada';
}

function app_next_tool_movement(mysqli $conn, array $subject): string
{
    $tagId = isset($subject['tag']['id']) ? (int) $subject['tag']['id'] : null;
    $last = app_last_movement($conn, $tagId, (string) ($subject['uid'] ?? ''));
    return (($last['movimiento'] ?? '') === 'prestamo') ? 'devolucion' : 'prestamo';
}

function app_update_product_stock(mysqli $conn, int $productId, int $delta, ?string $estado = null): array
{
    if ($estado === null) {
        $stmt = $conn->prepare(
            'UPDATE productos
             SET stock = GREATEST(stock + ?, 0),
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?'
        );
        $stmt->bind_param('ii', $delta, $productId);
    } else {
        $stmt = $conn->prepare(
            'UPDATE productos
             SET stock = GREATEST(stock + ?, 0),
                 estado = ?,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?'
        );
        $stmt->bind_param('isi', $delta, $estado, $productId);
    }
    $stmt->execute();
    $stmt->close();

    return app_fetch_one($conn, 'SELECT * FROM productos WHERE id = ? LIMIT 1', 'i', [$productId]) ?? [];
}

function app_update_tool_state(mysqli $conn, int $toolId, string $estado, ?int $responsableId = null): array
{
    if ($responsableId === null) {
        $stmt = $conn->prepare(
            'UPDATE herramientas
             SET estado = ?, responsable_id = NULL, updated_at = CURRENT_TIMESTAMP
             WHERE id = ?'
        );
        $stmt->bind_param('si', $estado, $toolId);
    } else {
        $stmt = $conn->prepare(
            'UPDATE herramientas
             SET estado = ?, responsable_id = ?, updated_at = CURRENT_TIMESTAMP
             WHERE id = ?'
        );
        $stmt->bind_param('sii', $estado, $responsableId, $toolId);
    }
    $stmt->execute();
    $stmt->close();

    return app_fetch_one($conn, 'SELECT * FROM herramientas WHERE id = ? LIMIT 1', 'i', [$toolId]) ?? [];
}

function app_build_device_message(string $movement, string $tipo, ?string $name = null): string
{
    $prefix = match ($movement) {
        'entrada' => 'ENTRADA OK',
        'salida' => 'SALIDA OK',
        'venta' => 'VENTA OK',
        'prestamo' => 'PRESTAMO OK',
        'devolucion' => 'DEVOLUCION OK',
        'extraviado' => 'EXTRAVIADO',
        default => 'OK',
    };

    return $name ? sprintf('%s - %s', $prefix, $name) : $prefix;
}

try {
    $data = request_data();
    $uid = sanitize_uid((string) ($data['uid'] ?? ''));
    $action = strtolower(trim((string) ($data['action'] ?? 'auto')));
    $source = trim((string) ($data['source'] ?? 'esp32'));
    $quantity = max(1, (int) ($data['quantity'] ?? 1));
    $loanAuthorized = !empty($data['loan_authorized']);
    $saleId = (int) ($data['sale_id'] ?? 0);
    $userId = (int) ($data['usuario_id'] ?? 0);
    $confidence = isset($data['confidence']) ? (float) $data['confidence'] : null;

    if ($uid === '') {
        json_response(['ok' => false, 'message' => 'UID vacio.'], 422);
    }

    write_current_uid($uid);
    $conn = app_db();
    $subject = app_resolve_subject_by_uid($conn, $uid);

    if (($subject['tipo'] ?? 'desconocido') === 'desconocido') {
        if ($action === 'extraviado') {
            $movementId = app_register_movement($conn, $subject, 'extraviado', 'UID marcado como extraviado.', [
                'source' => $source,
                'cantidad' => $quantity,
                'confianza' => $confidence,
            ]);
            $alertId = app_create_alert($conn, 'falta_inventario', 'media', 'Tag marcado como extraviado en punto de venta.', [
                'movimiento_id' => $movementId,
            ]);

            json_response([
                'ok' => true,
                'message' => 'Tag marcado como extraviado.',
                'device_message' => 'EXTRAVIADO',
                'uid' => $uid,
                'subject' => $subject,
                'movement' => [
                    'id' => $movementId,
                    'tipo' => 'extraviado',
                    'message' => 'UID marcado como extraviado.',
                ],
                'alert' => ['id' => $alertId, 'tipo' => 'falta_inventario'],
            ]);
        }

        $movementId = app_register_movement($conn, $subject, 'otro', 'UID no registrado', [
            'source' => $source,
            'cantidad' => $quantity,
            'confianza' => $confidence,
        ]);
        $alertId = app_create_alert($conn, 'acceso_no_autorizado', 'alta', 'UID no registrado detectado en lector.', [
            'movimiento_id' => $movementId,
        ]);

        json_response([
            'ok' => false,
            'message' => 'UID no registrado.',
            'device_message' => 'NO REGISTRADO',
            'uid' => $uid,
            'subject' => $subject,
            'movement' => null,
            'alert' => ['id' => $alertId, 'tipo' => 'acceso_no_autorizado'],
        ], 404);
    }

    $tipo = (string) $subject['tipo'];
    $record = $subject['record'] ?? [];
    $movement = match ($tipo) {
        'empleado' => in_array($action, ['entrada', 'salida'], true) ? $action : app_next_employee_movement($conn, $subject),
        'producto' => in_array($action, ['entrada', 'salida', 'venta', 'extraviado'], true) ? $action : 'salida',
        'herramienta' => in_array($action, ['prestamo', 'devolucion'], true) ? $action : app_next_tool_movement($conn, $subject),
        default => 'otro',
    };

    $message = app_build_device_message($movement, $tipo, (string) ($record['nombre'] ?? $record['label'] ?? $record['codigo'] ?? ''));
    $context = [
        'source' => $source,
        'cantidad' => $quantity,
        'venta_id' => $saleId > 0 ? $saleId : null,
        'prestamo_autorizado' => $loanAuthorized,
        'usuario_id' => $userId > 0 ? $userId : null,
        'confianza' => $confidence,
    ];

    $alert = null;
    $updatedRecord = $record;
    $tagId = isset($subject['tag']['id']) ? (int) $subject['tag']['id'] : null;
    $duplicateMovement = app_recent_duplicate_movement($conn, $tagId, $uid, $movement, $source, 2);
    if ($duplicateMovement) {
        if ($tagId !== null) {
            $stmt = $conn->prepare('UPDATE nfc_tags SET last_seen_at = CURRENT_TIMESTAMP WHERE id = ?');
            $stmt->bind_param('i', $tagId);
            $stmt->execute();
            $stmt->close();
        }

        json_response([
            'ok' => true,
            'uid' => $uid,
            'subject' => [
                'tipo' => $tipo,
                'record' => $updatedRecord,
                'tag' => $subject['tag'],
            ],
            'movement' => [
                'id' => (int) ($duplicateMovement['id'] ?? 0),
                'tipo' => (string) ($duplicateMovement['movimiento'] ?? $movement),
                'message' => (string) ($duplicateMovement['status_message'] ?? $message),
            ],
            'alert' => $alert,
            'device_message' => $message,
            'duplicate' => true,
        ]);
    }

    $movementId = app_register_movement($conn, $subject, $movement, $message, $context);

    if ($tipo === 'producto') {
        $productId = (int) ($record['id'] ?? 0);
        if ($movement === 'entrada') {
            $updatedRecord = app_update_product_stock($conn, $productId, $quantity, 'activo');
        } elseif ($movement === 'salida') {
            $updatedRecord = app_update_product_stock($conn, $productId, -$quantity, null);
            $alert = app_record_theft_check($conn, $subject, $movement, $context, $movementId);
        } elseif ($movement === 'venta') {
            $updatedRecord = app_update_product_stock($conn, $productId, -$quantity, null);
            if (!empty($record) && (int) ($record['stock'] ?? 0) <= $quantity) {
                $stmt = $conn->prepare('UPDATE productos SET estado = ? WHERE id = ?');
                $estado = 'agotado';
                $stmt->bind_param('si', $estado, $productId);
                $stmt->execute();
                $stmt->close();
            }
        } elseif ($movement === 'extraviado') {
            $updatedRecord = app_update_product_stock($conn, $productId, -$quantity, 'extraviado');
            app_release_tag_by_uid($conn, $uid);
            $alertId = app_create_alert($conn, 'falta_inventario', 'media', 'Producto marcado como extraviado.', [
                'movimiento_id' => $movementId,
                'producto_id' => $productId,
            ]);
            $alert = ['id' => $alertId, 'tipo' => 'falta_inventario'];
        }
    }

    if ($tipo === 'herramienta') {
        $toolId = (int) ($record['id'] ?? 0);
        if ($movement === 'prestamo') {
            $updatedRecord = app_update_tool_state($conn, $toolId, 'prestado', $userId > 0 ? $userId : null);
        } elseif ($movement === 'devolucion') {
            $updatedRecord = app_update_tool_state($conn, $toolId, 'disponible', null);
        }
    }

    if ($tipo === 'empleado') {
        $movementLabel = $movement === 'entrada' ? 'Entrada registrada' : 'Salida registrada';
        $message = sprintf('%s - %s', $movementLabel, $record['nombre'] ?? 'Empleado');
        $stmt = $conn->prepare('UPDATE movimientos SET status_message = ? WHERE id = ?');
        $stmt->bind_param('si', $message, $movementId);
        $stmt->execute();
        $stmt->close();
    }

    $tagId = isset($subject['tag']['id']) ? (int) $subject['tag']['id'] : null;
    if ($tagId !== null) {
        $stmt = $conn->prepare('UPDATE nfc_tags SET last_seen_at = CURRENT_TIMESTAMP WHERE id = ?');
        $stmt->bind_param('i', $tagId);
        $stmt->execute();
        $stmt->close();
    }

    $response = [
        'ok' => true,
        'uid' => $uid,
        'subject' => [
            'tipo' => $tipo,
            'record' => $updatedRecord,
            'tag' => $subject['tag'],
        ],
        'movement' => [
            'id' => $movementId,
            'tipo' => $movement,
            'message' => $message,
        ],
        'alert' => $alert,
        'device_message' => app_build_device_message($movement, $tipo, (string) ($record['nombre'] ?? $record['label'] ?? $record['codigo'] ?? '')),
    ];

    if ($tipo === 'producto' && $movement === 'venta') {
        $response['device_message'] = 'VENTA REGISTRADA';
    }

    json_response($response);
} catch (Throwable $exception) {
    json_response(['ok' => false, 'message' => $exception->getMessage()], 500);
}
