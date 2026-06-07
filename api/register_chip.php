<?php
declare(strict_types=1);

require_once __DIR__ . '/../db.php';

try {
    $data = request_data();
    $uid = sanitize_uid((string) ($data['uid'] ?? ''));
    $name = trim((string) ($data['name'] ?? ''));
    $type = trim((string) ($data['type'] ?? 'persona'));
    $area = trim((string) ($data['area'] ?? ''));
    $notes = trim((string) ($data['notes'] ?? ''));

    if ($uid === '' || $name === '') {
        json_response(['ok' => false, 'message' => 'Faltan UID o nombre.'], 422);
    }

    $allowedTypes = ['persona', 'producto', 'visita'];
    if (!in_array($type, $allowedTypes, true)) {
        json_response(['ok' => false, 'message' => 'Tipo de chip no válido.'], 422);
    }

    $conn = db();

    $check = $conn->prepare('SELECT id, internal_id, label FROM chips WHERE uid = ? LIMIT 1');
    $check->bind_param('s', $uid);
    $check->execute();
    $existing = $check->get_result()->fetch_assoc();
    $check->close();

    if ($existing) {
        json_response([
            'ok' => false,
            'message' => 'Ese UID ya está registrado.',
            'chip' => $existing,
        ], 409);
    }

    $internalId = generate_internal_id($conn, $type);
    $stmt = $conn->prepare(
        'INSERT INTO chips (uid, internal_id, label, chip_type, area, notes) VALUES (?, ?, ?, ?, ?, ?)'
    );
    $stmt->bind_param('ssssss', $uid, $internalId, $name, $type, $area, $notes);
    $stmt->execute();
    $chipId = $stmt->insert_id;
    $stmt->close();

    $notification = sprintf('Chip %s registrado para %s.', $internalId, $name);
    $noteStmt = $conn->prepare('INSERT INTO notifications (chip_id, message) VALUES (?, ?)');
    $noteStmt->bind_param('is', $chipId, $notification);
    $noteStmt->execute();
    $noteStmt->close();

    json_response([
        'ok' => true,
        'message' => 'Chip registrado correctamente.',
        'chip' => [
            'id' => $chipId,
            'uid' => $uid,
            'internal_id' => $internalId,
            'label' => $name,
            'chip_type' => $type,
            'area' => $area,
            'notes' => $notes,
        ],
    ]);
} catch (Throwable $exception) {
    json_response(['ok' => false, 'message' => $exception->getMessage()], 500);
}
?>
