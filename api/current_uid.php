<?php
declare(strict_types=1);

require_once __DIR__ . '/../db.php';

json_response([
    'ok' => true,
    'current_uid' => read_current_uid(),
]);
?>
