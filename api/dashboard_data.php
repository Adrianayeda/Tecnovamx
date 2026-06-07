<?php
declare(strict_types=1);

require_once __DIR__ . '/app.php';

function app_month_series(array $rows, string $labelKey, string $valueKey): array
{
    $labels = [];
    $values = [];
    foreach ($rows as $row) {
        $labels[] = $row[$labelKey];
        $values[] = (float) $row[$valueKey];
    }

    return ['labels' => $labels, 'values' => $values];
}

try {
    $conn = app_db();

    $config = app_config_map($conn);
    app_reconcile_missing_tags($conn);

    $employeesTotal = app_fetch_one($conn, "SELECT COUNT(*) total FROM usuarios WHERE tipo = 'empleado'");
    $productsTotal = app_fetch_one($conn, 'SELECT COUNT(*) total FROM productos');
    $toolsTotal = app_fetch_one(
        $conn,
        "SELECT
            (SELECT COUNT(*) FROM herramientas) +
            (SELECT COUNT(*) FROM productos WHERE LOWER(categoria) = 'herramientas') AS total"
    );
    $salesTodayTotal = app_fetch_one($conn, "SELECT COALESCE(SUM(total), 0) total FROM ventas WHERE estado = 'completada' AND DATE(created_at) = CURDATE()");
    $alertsActiveTotal = app_fetch_one($conn, "SELECT COUNT(*) total FROM alertas WHERE DATE(created_at) = CURDATE() AND tipo IN ('robo','salida_no_autorizada','acceso_no_autorizado')");
    $theftsDetectedTotal = app_fetch_one($conn, "SELECT COUNT(*) total FROM alertas WHERE tipo = 'robo'");
    $inventoryValueTotal = app_fetch_one($conn, 'SELECT COALESCE(SUM(stock * precio_unitario), 0) total FROM productos');
    $nfcFreeTotal = app_fetch_one($conn, "SELECT COUNT(*) total FROM nfc_tags WHERE estado = 'libre'");

    $stats = [
        'employees' => (int) ($employeesTotal['total'] ?? 0),
        'products' => (int) ($productsTotal['total'] ?? 0),
        'tools' => (int) ($toolsTotal['total'] ?? 0),
        'sales_today' => (float) ($salesTodayTotal['total'] ?? 0),
        'alerts_active' => (int) ($alertsActiveTotal['total'] ?? 0),
        'thefts_detected' => (int) ($theftsDetectedTotal['total'] ?? 0),
        'inventory_value' => (float) ($inventoryValueTotal['total'] ?? 0),
        'nfc_free' => (int) ($nfcFreeTotal['total'] ?? 0),
    ];

    $products = app_fetch_all(
        $conn,
        "SELECT p.*, nt.uid AS nfc_uid, nt.estado AS nfc_estado
         FROM productos p
         LEFT JOIN nfc_tags nt ON nt.producto_id = p.id
         ORDER BY p.updated_at DESC, p.id DESC
         LIMIT 200"
    );

    $employees = app_fetch_all(
        $conn,
        "SELECT u.*,
                nt.uid AS nfc_uid,
                nt.estado AS nfc_estado,
                re.foto_general,
                re.foto_rostro,
                re.resultado_ia,
                re.confianza,
                re.face_descriptor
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
         ORDER BY u.updated_at DESC, u.id DESC
         LIMIT 200"
    );

    $tools = app_fetch_all(
        $conn,
        "SELECT h.*, nt.uid AS nfc_uid, nt.estado AS nfc_estado
         FROM herramientas h
         LEFT JOIN nfc_tags nt ON nt.herramienta_id = h.id
         ORDER BY h.updated_at DESC, h.id DESC
         LIMIT 200"
    );

    $tags = app_fetch_all(
        $conn,
        "SELECT nt.*,
                COALESCE(u.nombre, p.nombre, h.nombre, nt.label) AS asignado_a
         FROM nfc_tags nt
         LEFT JOIN usuarios u ON u.id = nt.usuario_id
         LEFT JOIN productos p ON p.id = nt.producto_id
         LEFT JOIN herramientas h ON h.id = nt.herramienta_id
         ORDER BY nt.updated_at DESC, nt.id DESC
         LIMIT 250"
    );

    $recentMovements = app_fetch_all(
        $conn,
        "SELECT *
         FROM (
             SELECT
                 m.id,
                 m.created_at,
                 m.movimiento,
                 m.tipo_objeto,
                 m.uid_snapshot,
                 COALESCE(u.nombre, p.nombre, h.nombre, m.uid_snapshot) AS nombre,
                 COALESCE(u.area, p.categoria, h.categoria, '') AS area,
                 nt.tipo AS tag_tipo,
                 m.status_message,
                 m.source
             FROM movimientos m
             LEFT JOIN nfc_tags nt ON nt.id = m.nfc_tag_id
             LEFT JOIN usuarios u ON u.id = m.usuario_id
             LEFT JOIN productos p ON p.id = m.producto_id
             LEFT JOIN herramientas h ON h.id = m.herramienta_id

             UNION ALL

             SELECT
                 (v.id * 1000) + vi.id AS id,
                 v.created_at,
                 'venta' AS movimiento,
                 'producto' AS tipo_objeto,
                 '' AS uid_snapshot,
                 COALESCE(p.nombre, CONCAT('Producto #', vi.producto_id)) AS nombre,
                 COALESCE(p.categoria, '') AS area,
                 NULL AS tag_tipo,
                 CONCAT('Venta completada', CASE WHEN v.codigo IS NOT NULL AND v.codigo <> '' THEN CONCAT(' - ', v.codigo) ELSE '' END) AS status_message,
                 'pos' AS source
             FROM ventas v
             INNER JOIN ventas_items vi ON vi.venta_id = v.id
             LEFT JOIN movimientos m ON m.venta_id = v.id AND m.producto_id = vi.producto_id AND m.movimiento = 'venta'
             LEFT JOIN productos p ON p.id = vi.producto_id
             WHERE v.estado = 'completada'
               AND m.id IS NULL
         ) events
         ORDER BY created_at DESC, id DESC
         LIMIT 80"
    );

    $salesHistory = app_fetch_all(
        $conn,
        "SELECT v.id, v.codigo, v.total, v.items, v.estado, v.created_at,
                GROUP_CONCAT(COALESCE(p.nombre, CONCAT('Producto #', vi.producto_id)) ORDER BY vi.id SEPARATOR ', ') AS productos
         FROM ventas v
         LEFT JOIN ventas_items vi ON vi.venta_id = v.id
         LEFT JOIN productos p ON p.id = vi.producto_id
         WHERE v.estado = 'completada'
         GROUP BY v.id
         ORDER BY v.id DESC
         LIMIT 50"
    );

    $alerts = app_fetch_all(
        $conn,
        "SELECT a.*,
                COALESCE(u.nombre, p.nombre, h.nombre, nt.label) AS nombre,
                nt.uid AS uid
         FROM alertas a
         LEFT JOIN nfc_tags nt ON nt.id = a.nfc_tag_id
         LEFT JOIN usuarios u ON u.id = a.usuario_id
         LEFT JOIN productos p ON p.id = a.producto_id
         LEFT JOIN herramientas h ON h.id = a.herramienta_id
         ORDER BY a.id DESC
         LIMIT 100"
    );

    $evidences = app_fetch_all(
        $conn,
        "SELECT e.*,
                a.tipo AS alerta_tipo,
                a.nivel,
                COALESCE(u.nombre, p.nombre, h.nombre, '') AS nombre
         FROM evidencias e
         LEFT JOIN alertas a ON a.id = e.alert_id
         LEFT JOIN movimientos m ON m.id = e.movimiento_id
         LEFT JOIN usuarios u ON u.id = m.usuario_id
         LEFT JOIN productos p ON p.id = m.producto_id
         LEFT JOIN herramientas h ON h.id = m.herramienta_id
         ORDER BY e.id DESC
         LIMIT 60"
    );

    $faces = app_fetch_all(
        $conn,
        "SELECT re.*, u.nombre
         FROM rostros_empleados re
         LEFT JOIN usuarios u ON u.id = re.usuario_id
         ORDER BY re.id DESC
         LIMIT 20"
    );

    $inventoryCategory = app_fetch_all(
        $conn,
        "SELECT categoria AS label, SUM(stock) AS value
         FROM productos
         GROUP BY categoria
         ORDER BY value DESC"
    );

    $salesTodayByHour = app_fetch_all(
        $conn,
        "SELECT DATE_FORMAT(created_at, '%H:00') AS label, COALESCE(SUM(total), 0) AS value
         FROM ventas
         WHERE DATE(created_at) = CURDATE() AND estado = 'completada'
         GROUP BY HOUR(created_at), DATE_FORMAT(created_at, '%H:00')
         ORDER BY HOUR(created_at)"
    );

    $salesWeekByDay = app_fetch_all(
        $conn,
        "SELECT DATE_FORMAT(created_at, '%d/%m') AS label, COALESCE(SUM(total), 0) AS value
         FROM ventas
         WHERE estado = 'completada' AND created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
         GROUP BY DATE(created_at), DATE_FORMAT(created_at, '%d/%m')
         ORDER BY DATE(created_at)"
    );

    $salesMonthByDay = app_fetch_all(
        $conn,
        "SELECT DATE_FORMAT(created_at, '%d/%m') AS label, COALESCE(SUM(total), 0) AS value
         FROM ventas
         WHERE estado = 'completada' AND created_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)
         GROUP BY DATE(created_at), DATE_FORMAT(created_at, '%d/%m')
         ORDER BY DATE(created_at)"
    );

    $salesYearByMonth = app_fetch_all(
        $conn,
        "SELECT DATE_FORMAT(created_at, '%Y-%m') AS label, COALESCE(SUM(total), 0) AS value
         FROM ventas
         WHERE estado = 'completada' AND created_at >= DATE_SUB(CURDATE(), INTERVAL 11 MONTH)
         GROUP BY DATE_FORMAT(created_at, '%Y-%m')
         ORDER BY DATE_FORMAT(created_at, '%Y-%m')"
    );

    $movementsTodayByHour = app_fetch_all(
        $conn,
        "SELECT DATE_FORMAT(created_at, '%H:00') AS label,
                SUM(CASE WHEN movimiento = 'entrada' THEN 1 ELSE 0 END) AS entradas,
                SUM(CASE WHEN movimiento = 'salida' THEN 1 ELSE 0 END) AS salidas
         FROM movimientos
         WHERE DATE(created_at) = CURDATE()
         GROUP BY HOUR(created_at), DATE_FORMAT(created_at, '%H:00')
         ORDER BY HOUR(created_at)"
    );

    $movementsWeekByDay = app_fetch_all(
        $conn,
        "SELECT DATE_FORMAT(created_at, '%d/%m') AS label,
                SUM(CASE WHEN movimiento = 'entrada' THEN 1 ELSE 0 END) AS entradas,
                SUM(CASE WHEN movimiento = 'salida' THEN 1 ELSE 0 END) AS salidas
         FROM movimientos
         WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
         GROUP BY DATE(created_at), DATE_FORMAT(created_at, '%d/%m')
         ORDER BY DATE(created_at)"
    );

    $movementsMonthByDay = app_fetch_all(
        $conn,
        "SELECT DATE_FORMAT(created_at, '%d/%m') AS label,
                SUM(CASE WHEN movimiento = 'entrada' THEN 1 ELSE 0 END) AS entradas,
                SUM(CASE WHEN movimiento = 'salida' THEN 1 ELSE 0 END) AS salidas
         FROM movimientos
         WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)
         GROUP BY DATE(created_at), DATE_FORMAT(created_at, '%d/%m')
         ORDER BY DATE(created_at)"
    );

    $movementsYearByMonth = app_fetch_all(
        $conn,
        "SELECT DATE_FORMAT(created_at, '%Y-%m') AS label,
                SUM(CASE WHEN movimiento = 'entrada' THEN 1 ELSE 0 END) AS entradas,
                SUM(CASE WHEN movimiento = 'salida' THEN 1 ELSE 0 END) AS salidas
         FROM movimientos
         WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 11 MONTH)
         GROUP BY DATE_FORMAT(created_at, '%Y-%m')
         ORDER BY DATE_FORMAT(created_at, '%Y-%m')"
    );

    $alertsByMonth = app_fetch_all(
        $conn,
        "SELECT DATE_FORMAT(created_at, '%Y-%m') AS label, COUNT(*) AS value
         FROM alertas
         WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 5 MONTH)
         GROUP BY DATE_FORMAT(created_at, '%Y-%m')
         ORDER BY label"
    );

    $nfcUsage = app_fetch_all(
        $conn,
        "SELECT tipo AS label, COUNT(*) AS value
         FROM nfc_tags
         GROUP BY tipo
         ORDER BY value DESC"
    );

    $pendingEvidence = app_fetch_one(
        $conn,
        "SELECT e.id, e.ruta_archivo, e.tipo, e.created_at
         FROM evidencias e
         ORDER BY e.id DESC
         LIMIT 1"
    );

    json_response([
        'ok' => true,
        'config' => $config,
        'stats' => $stats,
        'products' => $products,
        'employees' => $employees,
        'tools' => $tools,
        'tags' => $tags,
        'movements' => $recentMovements,
        'sales' => $salesHistory,
        'alerts' => $alerts,
        'evidences' => $evidences,
        'faces' => $faces,
        'charts' => [
            'inventory_category' => app_month_series($inventoryCategory, 'label', 'value'),
            'sales_today' => app_month_series($salesTodayByHour, 'label', 'value'),
            'sales_periods' => [
                'today' => app_month_series($salesTodayByHour, 'label', 'value'),
                'week' => app_month_series($salesWeekByDay, 'label', 'value'),
                'month' => app_month_series($salesMonthByDay, 'label', 'value'),
                'year' => app_month_series($salesYearByMonth, 'label', 'value'),
            ],
            'movements_day' => $movementsWeekByDay,
            'movements_periods' => [
                'today' => $movementsTodayByHour,
                'week' => $movementsWeekByDay,
                'month' => $movementsMonthByDay,
                'year' => $movementsYearByMonth,
            ],
            'alerts_month' => app_month_series($alertsByMonth, 'label', 'value'),
            'nfc_usage' => app_month_series($nfcUsage, 'label', 'value'),
            'inventory_value' => $stats['inventory_value'],
        ],
        'current_uid' => read_current_uid(),
        'server_time' => date('Y-m-d H:i:s'),
        'pending_evidence' => $pendingEvidence,
    ]);
} catch (Throwable $exception) {
    json_response(['ok' => false, 'message' => $exception->getMessage()], 500);
}
