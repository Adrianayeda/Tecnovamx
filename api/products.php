<?php
declare(strict_types=1);

require_once __DIR__ . '/app.php';

function app_normalize_product_category(string $category): string
{
    $normalized = strtolower(trim($category));
    $normalized = strtr($normalized, [
        'á' => 'a',
        'é' => 'e',
        'í' => 'i',
        'ó' => 'o',
        'ú' => 'u',
        'ñ' => 'n',
    ]);

    if (str_contains($normalized, 'electron')) {
        return 'Electrónica';
    }
    if (str_contains($normalized, 'herram')) {
        return 'Herramientas';
    }
    if (str_contains($normalized, 'material')) {
        return 'Materiales';
    }

    return $category;
}

try {
    $conn = app_db();

    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'GET') {
        json_response([
            'ok' => true,
            'products' => app_fetch_all(
                $conn,
                'SELECT p.*, nt.uid AS nfc_uid, nt.estado AS nfc_estado
                 FROM productos p
                 LEFT JOIN nfc_tags nt ON nt.producto_id = p.id
                 ORDER BY p.id DESC'
            ),
        ]);
    }

    $data = request_data();
    $action = strtolower(trim((string) ($data['action'] ?? 'save')));
    $productId = (int) ($data['id'] ?? 0);

    if ($action === 'delete') {
        if ($productId <= 0) {
            json_response(['ok' => false, 'message' => 'Producto no encontrado.'], 404);
        }

        $existingProduct = app_fetch_one($conn, 'SELECT * FROM productos WHERE id = ? LIMIT 1', 'i', [$productId]);
        if (!$existingProduct) {
            json_response(['ok' => false, 'message' => 'Producto no encontrado.'], 404);
        }

        $soldRows = app_fetch_one($conn, 'SELECT COUNT(*) total FROM ventas_items WHERE producto_id = ? LIMIT 1', 'i', [$productId]);
        if ((int) ($soldRows['total'] ?? 0) > 0) {
            json_response(['ok' => false, 'message' => 'No se puede eliminar un producto con ventas registradas.'], 409);
        }

        $existingUid = sanitize_uid((string) ($existingProduct['uid'] ?? ''));
        if ($existingUid !== '') {
            app_release_tag_by_uid($conn, $existingUid);
        }

        $stmt = $conn->prepare('DELETE FROM productos WHERE id = ?');
        $stmt->bind_param('i', $productId);
        $stmt->execute();
        $stmt->close();

        json_response(['ok' => true, 'message' => 'Producto eliminado correctamente.']);
    }

    $nombre = trim((string) ($data['nombre'] ?? ''));
    $categoria = app_normalize_product_category(trim((string) ($data['categoria'] ?? '')));
    $ubicacion = trim((string) ($data['ubicacion'] ?? ''));
    $cantidad = max(0, (int) ($data['cantidad'] ?? 0));
    $precio = (float) ($data['precio_unitario'] ?? 0);
    $stockMinimo = max(0, (int) ($data['stock_minimo'] ?? 0));
    $uid = sanitize_uid((string) ($data['uid'] ?? ''));
    $nfcMode = strtolower(trim((string) ($data['nfc_mode'] ?? '')));
    $notas = trim((string) ($data['notas'] ?? ''));

    if ($nombre === '' || $categoria === '' || $ubicacion === '') {
        json_response(['ok' => false, 'message' => 'Faltan datos del producto.'], 422);
    }

    $sku = strtoupper((string) ($data['sku'] ?? app_code('PROD')));
    $estado = (string) ($data['estado'] ?? ($cantidad > 0 ? 'activo' : 'agotado'));
    $existingProduct = $productId > 0 ? app_fetch_one($conn, 'SELECT * FROM productos WHERE id = ? LIMIT 1', 'i', [$productId]) : null;
    $shouldBindTag = $nfcMode !== 'sin-tag' && $uid !== '' && !in_array(strtolower($estado), ['extraviado', 'vendido'], true);
    $storedUid = $shouldBindTag ? $uid : '';

    if ($productId > 0) {
        $stmt = $conn->prepare(
            "UPDATE productos
             SET uid = NULLIF(?, ''), sku = ?, nombre = ?, categoria = ?, ubicacion = ?, precio_unitario = ?, stock = ?, stock_minimo = ?, estado = ?, notas = ?, updated_at = CURRENT_TIMESTAMP
             WHERE id = ?"
        );
        $stmt->bind_param('sssssdiissi', $storedUid, $sku, $nombre, $categoria, $ubicacion, $precio, $cantidad, $stockMinimo, $estado, $notas, $productId);
        $stmt->execute();
        $stmt->close();
    } else {
        $stmt = $conn->prepare(
            "INSERT INTO productos (uid, sku, nombre, categoria, ubicacion, precio_unitario, stock, stock_minimo, estado, notas)
             VALUES (NULLIF(?, ''), ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        );
        $stmt->bind_param('sssssdiiss', $storedUid, $sku, $nombre, $categoria, $ubicacion, $precio, $cantidad, $stockMinimo, $estado, $notas);
        $stmt->execute();
        $productId = $stmt->insert_id;
        $stmt->close();
    }

    $product = app_fetch_one($conn, 'SELECT * FROM productos WHERE id = ? LIMIT 1', 'i', [$productId]);
    $tag = null;
    $existingUid = sanitize_uid((string) ($existingProduct['uid'] ?? ''));
    if ($existingUid !== '' && (!$shouldBindTag || $existingUid !== $uid)) {
        $tag = app_release_tag_by_uid($conn, $existingUid);
    }

    if ($shouldBindTag) {
        $tag = app_sync_tag_for_subject($conn, $uid, array_merge($product ?? [], ['tipo' => 'producto']));
    }

    json_response([
        'ok' => true,
        'message' => 'Producto registrado correctamente.',
        'product' => $product,
        'tag' => $tag,
    ]);
} catch (Throwable $exception) {
    json_response(['ok' => false, 'message' => $exception->getMessage()], 500);
}
