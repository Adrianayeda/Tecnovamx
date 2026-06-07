<?php
$conn = new mysqli("localhost","root","","sistema_nfc");

$uid = $_POST['uid'];
$nombre = $_POST['nombre'];

$conn->query("INSERT INTO productos(uid,nombre) VALUES('$uid','$nombre')");

echo "Producto registrado";
?>