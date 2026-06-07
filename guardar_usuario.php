<?php
$conn = new mysqli("localhost","root","","sistema_nfc");

$uid = $_POST['uid'];
$nombre = $_POST['nombre'];
$tipo = $_POST['tipo'];

$conn->query("INSERT INTO usuarios(uid,nombre,tipo) VALUES('$uid','$nombre','$tipo')");

echo "Usuario registrado";
?>