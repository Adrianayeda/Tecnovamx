<?php
declare(strict_types=1);

require_once __DIR__ . '/app.php';

try {
    $data = request_data();
    $movementId = (int) ($data['movement_id'] ?? 0);
    $alertId = (int) ($data['alert_id'] ?? 0);
    $tipo = trim((string) ($data['tipo'] ?? 'foto'));
    $image = (string) ($data['image'] ?? '');
    $description = trim((string) ($data['description'] ?? ''));
    $uploadedVideo = $_FILES['video'] ?? null;

    if ($image === '' && (!$uploadedVideo || (int) ($uploadedVideo['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK)) {
        json_response(['ok' => false, 'message' => 'Debes enviar imagen o video.'], 422);
    }

    ensure_runtime();
    $folder = CAPTURES_DIR . DIRECTORY_SEPARATOR . date('Ymd');
    if (!is_dir($folder)) {
        mkdir($folder, 0777, true);
    }

    $safeType = preg_replace('/[^a-z0-9_-]/i', '', $tipo) ?: 'foto';
    $imagePath = null;
    $videoPath = null;
    $paths = [];
    $conn = app_db();

    if ($image !== '') {
        if (!preg_match('/^data:image\/[a-zA-Z0-9.+-]+;base64,/', $image)) {
            json_response(['ok' => false, 'message' => 'Formato de imagen no soportado.'], 422);
        }

        $binary = base64_decode(substr($image, strpos($image, ',') + 1), true);
        if ($binary === false) {
            json_response(['ok' => false, 'message' => 'No se pudo decodificar la imagen.'], 422);
        }

        $fileName = sprintf('%s_%s_%s.jpg', $safeType, $movementId > 0 ? 'mov' . $movementId : 'gen', date('Ymd_His'));
        $absolutePath = $folder . DIRECTORY_SEPARATOR . $fileName;
        file_put_contents($absolutePath, $binary);
        $imagePath = 'captures/' . date('Ymd') . '/' . $fileName;
        $paths[] = $imagePath;

        if ($movementId > 0) {
            $column = $safeType === 'foto_rostro' ? 'foto_rostro' : 'foto_general';
            $stmt = $conn->prepare("UPDATE movimientos SET {$column} = ?, resultado_ia = COALESCE(resultado_ia, ?), confianza = COALESCE(confianza, ?) WHERE id = ?");
            $resultadoIa = trim((string) ($data['resultado_ia'] ?? ''));
            $confianza = isset($data['confianza']) && $data['confianza'] !== '' ? (float) $data['confianza'] : null;
            $stmt->bind_param('ssdi', $imagePath, $resultadoIa, $confianza, $movementId);
            $stmt->execute();
            $stmt->close();
        }

        $evidenceId = app_create_evidence($conn, $alertId, $movementId > 0 ? $movementId : null, $safeType, $imagePath, $description ?: null);
        if ($alertId > 0 && $safeType !== 'video') {
            app_notify_alert_evidence_email($conn, $alertId, $absolutePath, 'Evidencia #' . $evidenceId);
        }
    }

    if ($uploadedVideo && (int) ($uploadedVideo['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_OK) {
        $originalName = (string) ($uploadedVideo['name'] ?? 'robo.webm');
        $extension = pathinfo($originalName, PATHINFO_EXTENSION) ?: 'webm';
        $videoName = sprintf('%s_%s_%s.%s', $safeType === 'video' ? 'video' : $safeType, $movementId > 0 ? 'mov' . $movementId : 'gen', date('Ymd_His'), preg_replace('/[^a-z0-9]/i', '', $extension) ?: 'webm');
        $videoPath = $folder . DIRECTORY_SEPARATOR . $videoName;
        move_uploaded_file((string) $uploadedVideo['tmp_name'], $videoPath);
        $videoPath = 'captures/' . date('Ymd') . '/' . $videoName;
        $paths[] = $videoPath;

        app_create_evidence($conn, $alertId, $movementId > 0 ? $movementId : null, 'video', $videoPath, $description ?: null);
    }

    json_response([
        'ok' => true,
        'message' => 'Evidencia guardada correctamente.',
        'path' => $paths[0] ?? null,
        'paths' => $paths,
    ]);
} catch (Throwable $exception) {
    json_response(['ok' => false, 'message' => $exception->getMessage()], 500);
}
