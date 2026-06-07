<?php
$conn = new mysqli("localhost","root","","sistema_nfc");

$uid = $_GET['uid'];

// Buscar usuario
$usuario = $conn->query("SELECT * FROM usuarios WHERE uid='$uid'");
$producto = $conn->query("SELECT * FROM productos WHERE uid='$uid'");

function ultimoMovimiento($conn,$uid){
    $res = $conn->query("SELECT tipo_mov FROM movimientos WHERE uid='$uid' ORDER BY id DESC LIMIT 1");
    if($res->num_rows>0){
        $row = $res->fetch_assoc();
        return ($row['tipo_mov']=='entrada')?'salida':'entrada';
    } else {
        return 'entrada';
    }
}

if($usuario->num_rows>0){
    $u = $usuario->fetch_assoc();
    $mov = ultimoMovimiento($conn,$uid);

    $conn->query("INSERT INTO movimientos(uid,tipo_mov) VALUES('$uid','$mov')");

    $msg = "Usuario ".$u['nombre']." ".$mov;
    $conn->query("INSERT INTO notificaciones(mensaje) VALUES('$msg')");

    echo $msg;

} elseif($producto->num_rows>0){
    $p = $producto->fetch_assoc();
    $mov = ultimoMovimiento($conn,$uid);

    $conn->query("INSERT INTO movimientos(uid,tipo_mov) VALUES('$uid','$mov')");

    $msg = "Producto ".$p['nombre']." ".$mov;
    $conn->query("INSERT INTO notificaciones(mensaje) VALUES('$msg')");

    echo $msg;

} else {
    echo "NO REGISTRADO";
}
?>