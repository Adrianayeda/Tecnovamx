<?php
declare(strict_types=1);

require_once __DIR__ . '/app.php';

function app_delete_evidence_file(string $relativePath): void
{
    $relativePath = ltrim(trim($relativePath), '/\\');
    if ($relativePath === '') {
        return;
    }

    $absolutePath = __DIR__ . '/../' . $relativePath;
    $baseDir = realpath(__DIR__ . '/../captures');
    $realPath = realpath($absolutePath);

    if ($baseDir && $realPath && str_starts_with($realPath, $baseDir) && is_file($realPath)) {
        @unlink($realPath);
    }
}

try {
    $conn = app_db();
    $data = request_data();
    $evidenceId = (int) ($data['id'] ?? 0);

    if ($evidenceId <= 0) {
        json_response(['ok' => false, 'message' => 'Evidencia no encontrada.'], 404);
    }

    $evidence = app_fetch_one($conn, 'SELECT * FROM evidencias WHERE id = ? LIMIT 1', 'i', [$evidenceId]);
    if (!$evidence) {
        json_response(['ok' => false, 'message' => 'Evidencia no encontrada.'], 404);
    }

    $filePath = (string) ($evidence['ruta_archivo'] ?? '');
    if ($filePath !== '') {
        app_delete_evidence_file($filePath);
    }

    $stmt = $conn->prepare('DELETE FROM evidencias WHERE id = ?');
    $stmt->bind_param('i', $evidenceId);
    $stmt->execute();
    $stmt->close();

    json_response(['ok' => true, 'message' => 'Evidencia eliminada correctamente.']);
} catch (Throwable $exception) {
    json_response(['ok' => false, 'message' => $exception->getMessage()], 500);
}
