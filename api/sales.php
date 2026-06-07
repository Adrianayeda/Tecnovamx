<?php
declare(strict_types=1);

require_once __DIR__ . '/app.php';

function app_sale_item_resolve(mysqli $conn, array $item): ?array
{
    $uid = sanitize_uid((string) ($item['uid'] ?? ''));
    $productId = (int) ($item['product_id'] ?? 0);

    if ($productId > 0) {
        return app_fetch_one($conn, 'SELECT * FROM productos WHERE id = ? LIMIT 1', 'i', [$productId]);
    }

    if ($uid !== '') {
        $subject = app_resolve_subject_by_uid($conn, $uid);
        if (($subject['tipo'] ?? '') === 'producto') {
            return $subject['record'];
        }
    }

    return null;
}

try {
    $conn = app_db();
    $data = request_data();
    $items = $data['items'] ?? [];
    $realizadoPor = (int) ($data['realizado_por'] ?? 0);

    if (!is_array($items) || $items === []) {
        json_response(['ok' => false, 'message' => 'No hay items para vender.'], 422);
    }

    $subtotal = 0.0;
    $resolvedItems = [];

    foreach ($items as $item) {
        if (!is_array($item)) {
            continue;
        }
        $quantity = max(1, (int) ($item['quantity'] ?? $item['cantidad'] ?? 1));
        $product = app_sale_item_resolve($conn, $item);
        if (!$product) {
            json_response(['ok' => false, 'message' => 'Producto no encontrado en el carrito.'], 404);
        }
        if ((int) ($product['stock'] ?? 0) < $quantity) {
            json_response([
                'ok' => false,
                'message' => sprintf('Stock insuficiente para %s.', $product['nombre']),
            ], 409);
        }

        $price = (float) ($item['precio_unitario'] ?? $product['precio_unitario'] ?? 0);
        $lineTotal = $price * $quantity;
        $subtotal += $lineTotal;

        $resolvedItems[] = [
            'product' => $product,
            'quantity' => $quantity,
            'price' => $price,
            'line_total' => $lineTotal,
            'uid' => $item['uid'] ?? ($product['uid'] ?? ''),
        ];
    }

    if ($resolvedItems === []) {
        json_response(['ok' => false, 'message' => 'No se pudieron resolver items.'], 422);
    }

    $taxRate = (float) app_config_value($conn, 'tax_rate', 0.19);
    $tax = round($subtotal * $taxRate, 2);
    $total = round($subtotal + $tax, 2);

    $saleCode = app_code('VTA');
    $stmt = $conn->prepare(
        'INSERT INTO ventas (codigo, subtotal, impuesto, total, items, realizado_por, estado) VALUES (?, ?, ?, ?, ?, NULLIF(?, 0), ?)'
    );
    $estado = 'completada';
    $itemsCount = array_sum(array_map(static fn (array $row) => (int) $row['quantity'], $resolvedItems));
    $stmt->bind_param('sdddiis', $saleCode, $subtotal, $tax, $total, $itemsCount, $realizadoPor, $estado);
    $stmt->execute();
    $saleId = $stmt->insert_id;
    $stmt->close();

    foreach ($resolvedItems as $row) {
        $product = $row['product'];
        $quantity = $row['quantity'];
        $price = $row['price'];
        $lineTotal = $row['line_total'];
        $productId = (int) $product['id'];
        $remaining = max(0, (int) $product['stock'] - $quantity);
        $estadoProducto = $remaining > 0 ? 'activo' : 'agotado';

        $updateStmt = $conn->prepare('UPDATE productos SET uid = NULL, stock = ?, estado = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?');
        $updateStmt->bind_param('isi', $remaining, $estadoProducto, $productId);
        $updateStmt->execute();
        $updateStmt->close();

        $itemStmt = $conn->prepare(
            'INSERT INTO ventas_items (venta_id, producto_id, cantidad, precio_unitario, total_linea) VALUES (?, ?, ?, ?, ?)'
        );
        $itemStmt->bind_param('iiidd', $saleId, $productId, $quantity, $price, $lineTotal);
        $itemStmt->execute();
        $itemStmt->close();

        $subject = app_resolve_subject_by_uid($conn, (string) ($row['uid'] ?? ''));
        if (($subject['tipo'] ?? '') !== 'producto') {
            $subject = [
                'tipo' => 'producto',
                'uid' => (string) ($row['uid'] ?? ''),
                'tag' => null,
                'record' => $product,
            ];
        }

        $movementId = app_register_movement($conn, $subject, 'venta', 'Venta completada', [
            'source' => 'pos',
            'cantidad' => $quantity,
            'venta_id' => $saleId,
            'usuario_id' => $realizadoPor > 0 ? $realizadoPor : null,
        ]);

        $tagId = isset($subject['tag']['id']) ? (int) $subject['tag']['id'] : 0;
        if ($tagId > 0) {
            $clearTag = $conn->prepare(
                'UPDATE nfc_tags SET tipo = "libre", estado = "libre", usuario_id = NULL, producto_id = NULL, herramienta_id = NULL, label = NULL, area = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
            );
            $clearTag->bind_param('i', $tagId);
            $clearTag->execute();
            $clearTag->close();
        }
    }

    json_response([
        'ok' => true,
        'message' => 'Venta completada.',
        'sale' => [
            'id' => $saleId,
            'codigo' => $saleCode,
            'subtotal' => $subtotal,
            'impuesto' => $tax,
            'total' => $total,
            'items' => $itemsCount,
        ],
    ]);
} catch (Throwable $exception) {
    json_response(['ok' => false, 'message' => $exception->getMessage()], 500);
}
