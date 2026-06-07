<?php
declare(strict_types=1);
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

require_once __DIR__ . '/app.php';

try {
    $conn  = app_db();
    $total = (int)app_fetch_one($conn, "SELECT COUNT(*) FROM usuarios WHERE activo = 1")['COUNT(*)'];
    $recent = (int)app_fetch_one($conn,
        "SELECT COUNT(*) FROM usuarios WHERE activo = 1 AND created_at >= NOW() - INTERVAL 7 DAY"
    )['COUNT(*)'];
    json_response(['total' => $total, 'recentlyAdded' => $recent]);
} catch (Throwable $e) {
    http_response_code(500);
    json_response(['error' => $e->getMessage()]);
}
