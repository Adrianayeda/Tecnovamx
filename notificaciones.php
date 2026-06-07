<?php
$conn = new mysqli("localhost","root","","sistema_nfc");

$res = $conn->query("SELECT * FROM notificaciones ORDER BY id DESC");

while($row=$res->fetch_assoc()){
 echo $row['mensaje']."<br>";
}
?>