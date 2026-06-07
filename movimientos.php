<?php
$conn = new mysqli("localhost","root","","sistema_nfc");

$res = $conn->query("SELECT m.uid, CASE WHEN u.nombre IS NOT NULL THEN u.nombre ELSE p.nombre END as nombre, CASE WHEN u.nombre IS NOT NULL THEN 'Usuario' ELSE 'Producto' END as tipo, m.tipo_mov, m.fecha FROM movimientos m LEFT JOIN usuarios u ON m.uid = u.uid LEFT JOIN productos p ON m.uid = p.uid ORDER BY m.id DESC LIMIT 50");

$movimientos = [];
while($row = $res->fetch_assoc()){
    $movimientos[] = $row;
}

echo json_encode($movimientos);
?>