<?php
declare(strict_types=1);

require_once __DIR__ . '/app.php';

try {
    $conn = app_db();

    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'GET') {
        json_response([
            'ok' => true,
            'config' => app_config_map($conn),
        ]);
    }

    $data = request_data();
    foreach ($data as $key => $value) {
        if (!is_string($key)) {
            continue;
        }
        $cleanValue = is_scalar($value) ? trim((string) $value) : '';
        app_config_set($conn, $key, $cleanValue, 'string', null);
    }

    json_response([
        'ok' => true,
        'message' => 'Configuracion guardada.',
        'config' => app_config_map($conn),
    ]);
} catch (Throwable $exception) {
    json_response(['ok' => false, 'message' => $exception->getMessage()], 500);
}

