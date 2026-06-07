<?php
declare(strict_types=1);

require_once __DIR__ . '/app.php';

try {
    $conn = app_db();
    $format = strtolower(trim((string) ($_GET['format'] ?? 'json')));
    $report = strtolower(trim((string) ($_GET['report'] ?? 'inventory')));

    $rows = [];
    $extraRows = [];
    $title = 'Reporte TECNOVA';
    $inventoryHeaders = ['sku', 'nombre', 'categoria', 'ubicacion', 'stock', 'precio_unitario', 'valor'];
    $salesTodayHeaders = ['hora', 'codigo', 'total', 'items', 'estado'];
    $inventoryTotal = 0;
    $salesTodayQuantity = 0;
    $salesTodayAmount = 0.0;

    if ($report === 'inventory') {
        $title = 'Inventario TECNOVA';
        $rows = app_fetch_all($conn, 'SELECT sku, nombre, categoria, ubicacion, stock, precio_unitario, (stock * precio_unitario) AS valor FROM productos ORDER BY categoria, nombre');
    } elseif ($report === 'inventory_sales') {
        $title = 'Inventario y Ventas de Hoy TECNOVA';
        $rows = app_fetch_all($conn, 'SELECT sku, nombre, categoria, ubicacion, stock, precio_unitario, (stock * precio_unitario) AS valor FROM productos ORDER BY categoria, nombre');
        $inventoryTotalRow = app_fetch_one($conn, 'SELECT COALESCE(SUM(stock), 0) total FROM productos');
        $inventoryTotal = (int) ($inventoryTotalRow['total'] ?? 0);
        $salesTodaySummary = app_fetch_one(
            $conn,
            "SELECT COALESCE(SUM(items), 0) quantity_total, COALESCE(SUM(total), 0) amount_total
             FROM ventas
             WHERE DATE(created_at) = CURDATE() AND estado = 'completada'"
        );
        $salesTodayQuantity = (int) ($salesTodaySummary['quantity_total'] ?? 0);
        $salesTodayAmount = (float) ($salesTodaySummary['amount_total'] ?? 0);
        $extraRows = app_fetch_all(
            $conn,
            "SELECT DATE_FORMAT(created_at, '%H:%i') AS hora, codigo, total, items, estado
             FROM ventas
             WHERE DATE(created_at) = CURDATE() AND estado = 'completada'
             ORDER BY created_at DESC"
        );
    } elseif ($report === 'sales') {
        $title = 'Ventas TECNOVA';
        $rows = app_fetch_all($conn, 'SELECT codigo, subtotal, impuesto, total, items, estado, created_at FROM ventas ORDER BY id DESC');
    } elseif ($report === 'sales_today') {
        $title = 'Ventas de Hoy TECNOVA';
        $rows = app_fetch_all(
            $conn,
            "SELECT DATE_FORMAT(created_at, '%H:%i') AS hora, codigo, subtotal, impuesto, total, items, estado
             FROM ventas
             WHERE DATE(created_at) = CURDATE() AND estado = 'completada'
             ORDER BY created_at DESC"
        );
        $salesTodaySummary = app_fetch_one(
            $conn,
            "SELECT COALESCE(SUM(items), 0) quantity_total, COALESCE(SUM(total), 0) amount_total
             FROM ventas
             WHERE DATE(created_at) = CURDATE() AND estado = 'completada'"
        );
        $salesTodayQuantity = (int) ($salesTodaySummary['quantity_total'] ?? 0);
        $salesTodayAmount = (float) ($salesTodaySummary['amount_total'] ?? 0);
    } elseif ($report === 'movements') {
        $title = 'Movimientos TECNOVA';
        $rows = app_fetch_all($conn, "SELECT uid_snapshot, movimiento, tipo_objeto, cantidad, status_message, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at FROM movimientos ORDER BY id DESC");
    } elseif ($report === 'alerts') {
        $title = 'Alertas TECNOVA';
        $rows = app_fetch_all($conn, "SELECT tipo, nivel, mensaje, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at FROM alertas ORDER BY id DESC");
    } elseif ($report === 'thefts') {
        $title = 'Robos TECNOVA';
        $rows = app_fetch_all($conn, "SELECT mensaje, nivel, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at FROM alertas WHERE tipo = 'robo' ORDER BY id DESC");
    }

    if ($format === 'pdf') {
        $lines = [];
        if ($report === 'inventory' || $report === 'inventory_sales') {
            $lines[] = 'Resumen inventario';
            $lines[] = 'Cantidad total de inventario: ' . $inventoryTotal;
            $lines[] = '';
        }

        if ($report === 'sales' || $report === 'sales_today') {
            $lines[] = 'Venta realizada';
            $lines[] = 'Se vendieron artículos y se registró la operación en el sistema.';
            $lines[] = '';
        }

        if ($report === 'sales_today') {
            $lines[] = 'Resumen de ventas de hoy';
            $lines[] = 'Cantidad total vendida hoy: ' . $salesTodayQuantity;
            $lines[] = 'Monto total vendido hoy: $' . number_format($salesTodayAmount, 2);
            $lines[] = '';
        }

        if ($report === 'thefts') {
            $lines[] = 'Historial de robos y salidas no autorizadas';
            $lines[] = '';
        }

        foreach ($rows as $index => $row) {
            if ($index === 0 && $report === 'inventory_sales') {
                $lines[] = 'Inventario';
                $lines[] = implode(' | ', $inventoryHeaders);
            }
            $lines[] = implode(' | ', array_map(static fn ($value) => (string) $value, $row));
        }

        if ($report === 'inventory_sales' && $extraRows !== []) {
            $lines[] = '';
            $lines[] = 'Ventas de hoy';
            $lines[] = 'Cantidad total vendida hoy: ' . $salesTodayQuantity;
            $lines[] = 'Monto total vendido hoy: $' . number_format($salesTodayAmount, 2);
            $lines[] = '';
            $lines[] = implode(' | ', $salesTodayHeaders);
            foreach ($extraRows as $row) {
                $lines[] = implode(' | ', array_map(static fn ($value) => (string) $value, $row));
            }
        }

        $pdf = build_pdf($lines, $title, __DIR__ . '/../logo2.jpeg');
        header('Content-Type: application/pdf');
        header('Content-Disposition: attachment; filename="' . strtolower(str_replace(' ', '_', $title)) . '.pdf"');
        echo $pdf;
        exit;
    }

    if ($format === 'excel' || $format === 'csv') {
        $filename = strtolower(str_replace(' ', '_', $title)) . '.csv';
        header($format === 'excel' ? 'Content-Type: application/vnd.ms-excel; charset=utf-8' : 'Content-Type: text/csv; charset=utf-8');
        header('Content-Disposition: attachment; filename="' . $filename . '"');

        $output = fopen('php://output', 'w');
        if ($rows !== []) {
            fputcsv($output, array_keys($rows[0]));
            foreach ($rows as $row) {
                fputcsv($output, $row);
            }
        }
        fclose($output);
        exit;
    }

    json_response([
        'ok' => true,
        'report' => $report,
        'rows' => $rows,
        'extra_rows' => $extraRows,
    ]);
} catch (Throwable $exception) {
    json_response(['ok' => false, 'message' => $exception->getMessage()], 500);
}
