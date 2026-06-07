<?php
declare(strict_types=1);

require_once __DIR__ . '/app.php';

try {
    $conn = app_db();

    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'GET') {
        json_response([
            'ok' => true,
            'users' => app_fetch_all(
                $conn,
                "SELECT u.*,
                        nt.uid AS nfc_uid,
                        nt.estado AS nfc_estado,
                        re.foto_general,
                        re.foto_rostro,
                        re.resultado_ia,
                        re.confianza
                 FROM usuarios u
                 LEFT JOIN nfc_tags nt ON nt.usuario_id = u.id
                 LEFT JOIN (
                     SELECT re1.*
                     FROM rostros_empleados re1
                     INNER JOIN (
                         SELECT usuario_id, MAX(id) AS max_id
                         FROM rostros_empleados
                         GROUP BY usuario_id
                     ) latest ON latest.max_id = re1.id
                 ) re ON re.usuario_id = u.id
                 ORDER BY u.id DESC"
            ),
        ]);
    }

    $data = request_data();
    $nombre = trim((string) ($data['nombre'] ?? ''));
    $correo = trim((string) ($data['correo'] ?? ''));
    $area = trim((string) ($data['area'] ?? ''));
    $puesto = trim((string) ($data['puesto'] ?? ''));
    $horario = trim((string) ($data['horario'] ?? ''));
    $estado = trim((string) ($data['estado'] ?? 'Activo'));
    $uid = sanitize_uid((string) ($data['uid'] ?? ''));
    $notas = trim((string) ($data['notas'] ?? ''));
    $fotoGeneral = trim((string) ($data['foto_general'] ?? ''));
    $fotoRostro = trim((string) ($data['foto_rostro'] ?? ''));
    $resultadoIa = trim((string) ($data['resultado_ia'] ?? ''));
    $confianza = isset($data['confianza']) && $data['confianza'] !== '' ? (float) $data['confianza'] : null;
    $faceDescriptorRaw = $data['face_descriptor'] ?? null;
    $faceDescriptor = null;
    if (is_array($faceDescriptorRaw) && count($faceDescriptorRaw) === 128) {
        $faceDescriptor = json_encode(array_values($faceDescriptorRaw));
    } elseif (is_string($faceDescriptorRaw) && strlen($faceDescriptorRaw) > 10) {
        $decoded = json_decode($faceDescriptorRaw, true);
        if (is_array($decoded) && count($decoded) === 128) {
            $faceDescriptor = $faceDescriptorRaw;
        }
    }

    if (!app_column_exists($conn, 'rostros_empleados', 'face_descriptor')) {
        $conn->query('ALTER TABLE rostros_empleados ADD COLUMN face_descriptor MEDIUMTEXT DEFAULT NULL');
    }

    $storeImage = static function (string $image, string $prefix) {
        if ($image === '' || !preg_match('/^data:image\/[a-zA-Z0-9.+-]+;base64,/', $image)) {
            return $image;
        }

        $binary = base64_decode(substr($image, strpos($image, ',') + 1), true);
        if ($binary === false) {
            return $image;
        }

        ensure_runtime();
        $folder = CAPTURES_DIR . DIRECTORY_SEPARATOR . 'faces';
        if (!is_dir($folder)) {
            mkdir($folder, 0777, true);
        }

        $fileName = sprintf('%s_%s_%s.jpg', $prefix, date('Ymd_His'), bin2hex(random_bytes(3)));
        file_put_contents($folder . DIRECTORY_SEPARATOR . $fileName, $binary);

        return 'captures/faces/' . $fileName;
    };

    $fotoGeneral = $storeImage($fotoGeneral, 'general');
    $fotoRostro = $storeImage($fotoRostro, 'rostro');

    if ($nombre === '' || $correo === '' || $area === '' || $puesto === '') {
        json_response(['ok' => false, 'message' => 'Faltan datos del empleado.'], 422);
    }

    $userId = (int) ($data['id'] ?? 0);
    $existingUser = $userId > 0 ? app_fetch_one($conn, 'SELECT * FROM usuarios WHERE id = ? LIMIT 1', 'i', [$userId]) : null;
    $shouldBindTag = $uid !== '' && in_array($estado, ['Activo'], true);
    $storedUid = $shouldBindTag ? $uid : '';
    if ($userId > 0) {
        $stmt = $conn->prepare(
            "UPDATE usuarios
             SET uid = NULLIF(?, ''), nombre = ?, correo = ?, area = ?, puesto = ?, horario = ?, estado = ?, notas = ?, updated_at = CURRENT_TIMESTAMP
             WHERE id = ?"
        );
        $stmt->bind_param('ssssssssi', $storedUid, $nombre, $correo, $area, $puesto, $horario, $estado, $notas, $userId);
        $stmt->execute();
        $stmt->close();
    } else {
        $internalId = app_code('EMP');
        $stmt = $conn->prepare(
            "INSERT INTO usuarios (uid, internal_id, nombre, correo, tipo, area, puesto, horario, estado, notas)
             VALUES (NULLIF(?, ''), ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        );
        $tipo = 'empleado';
        $stmt->bind_param('ssssssssss', $storedUid, $internalId, $nombre, $correo, $tipo, $area, $puesto, $horario, $estado, $notas);
        $stmt->execute();
        $userId = $stmt->insert_id;
        $stmt->close();
    }

    $existingFace = $userId > 0
        ? app_fetch_one($conn, 'SELECT id FROM rostros_empleados WHERE usuario_id = ? ORDER BY id DESC LIMIT 1', 'i', [$userId])
        : null;

    if ($fotoGeneral !== '' || $fotoRostro !== '' || $resultadoIa !== '' || $confianza !== null || $faceDescriptor !== null) {
        if ($existingFace) {
            $faceStmt = $conn->prepare(
                'UPDATE rostros_empleados
                 SET foto_general = ?, foto_rostro = ?, resultado_ia = ?, confianza = ?, face_descriptor = COALESCE(?, face_descriptor)
                 WHERE id = ?'
            );
            $faceId = (int) $existingFace['id'];
            $faceStmt->bind_param('sssdsi', $fotoGeneral, $fotoRostro, $resultadoIa, $confianza, $faceDescriptor, $faceId);
            $faceStmt->execute();
            $faceStmt->close();
        } else {
            $faceStmt = $conn->prepare(
                'INSERT INTO rostros_empleados (usuario_id, foto_general, foto_rostro, resultado_ia, confianza, face_descriptor) VALUES (?, ?, ?, ?, ?, ?)'
            );
            $faceStmt->bind_param('isssds', $userId, $fotoGeneral, $fotoRostro, $resultadoIa, $confianza, $faceDescriptor);
            $faceStmt->execute();
            $faceStmt->close();
        }
    }

    $user = app_fetch_one($conn, 'SELECT * FROM usuarios WHERE id = ? LIMIT 1', 'i', [$userId]);
    $tag = null;
    $existingUid = sanitize_uid((string) ($existingUser['uid'] ?? ''));
    if ($existingUid !== '' && (!$shouldBindTag || $existingUid !== $uid)) {
        $tag = app_release_tag_by_uid($conn, $existingUid);
    }

    if ($shouldBindTag) {
        $tag = app_sync_tag_for_subject($conn, $uid, array_merge($user ?? [], ['tipo' => 'empleado']));
    }

    json_response([
        'ok' => true,
        'message' => 'Empleado registrado correctamente.',
        'user' => $user,
        'tag' => $tag,
    ]);
} catch (Throwable $exception) {
    json_response(['ok' => false, 'message' => $exception->getMessage()], 500);
}
