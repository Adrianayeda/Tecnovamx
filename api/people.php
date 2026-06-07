<?php
declare(strict_types=1);
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

require_once __DIR__ . '/app.php';

try {
    $conn = app_db();
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

    if ($method === 'GET') {
        $rows = app_fetch_all($conn,
            "SELECT u.id, u.nombre AS name, u.cargo AS role, u.descripcion AS description,
                    u.foto AS photoUrl, re.face_descriptor, u.created_at AS createdAt
             FROM usuarios u
             LEFT JOIN rostros_empleados re ON re.usuario_id = u.id
             WHERE u.activo = 1
             ORDER BY u.id DESC"
        );
        $people = array_map(function($r) {
            return [
                'id'             => (int)$r['id'],
                'name'           => $r['name'] ?? '',
                'role'           => $r['role'] ?? null,
                'description'    => $r['description'] ?? null,
                'photoUrl'       => $r['photoUrl'] ?? null,
                'faceDescriptor' => $r['face_descriptor'] ? json_decode($r['face_descriptor'], true) : [],
                'createdAt'      => $r['createdAt'] ?? date('c'),
            ];
        }, $rows);
        json_response($people);

    } elseif ($method === 'POST') {
        $body = json_decode(file_get_contents('php://input'), true) ?? [];
        $name  = trim($body['name'] ?? '');
        if (!$name) { http_response_code(400); json_response(['error' => 'name required']); exit; }

        $role        = $body['role'] ?? null;
        $description = $body['description'] ?? null;
        $photoUrl    = $body['photoUrl'] ?? null;
        $descriptor  = isset($body['faceDescriptor']) ? json_encode($body['faceDescriptor']) : null;

        $conn->begin_transaction();
        $conn->execute_query(
            "INSERT INTO usuarios (nombre, cargo, descripcion, foto, activo) VALUES (?, ?, ?, ?, 1)",
            [$name, $role, $description, $photoUrl]
        );
        $userId = $conn->insert_id;
        if ($descriptor) {
            $conn->execute_query(
                "INSERT INTO rostros_empleados (usuario_id, face_descriptor) VALUES (?, ?)
                 ON DUPLICATE KEY UPDATE face_descriptor = VALUES(face_descriptor)",
                [$userId, $descriptor]
            );
        }
        $conn->commit();

        json_response([
            'id'             => $userId,
            'name'           => $name,
            'role'           => $role,
            'description'    => $description,
            'photoUrl'       => $photoUrl,
            'faceDescriptor' => $body['faceDescriptor'] ?? [],
            'createdAt'      => date('c'),
        ]);

    } elseif ($method === 'DELETE') {
        $id = (int)($_GET['id'] ?? 0);
        if (!$id) { http_response_code(400); json_response(['error' => 'id required']); exit; }
        $conn->execute_query("DELETE FROM rostros_empleados WHERE usuario_id = ?", [$id]);
        $conn->execute_query("UPDATE usuarios SET activo = 0 WHERE id = ?", [$id]);
        json_response(['ok' => true]);

    } else {
        http_response_code(405);
        json_response(['error' => 'Method not allowed']);
    }
} catch (Throwable $e) {
    http_response_code(500);
    json_response(['error' => $e->getMessage()]);
}
