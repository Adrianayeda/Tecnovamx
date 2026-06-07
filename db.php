<?php
declare(strict_types=1);

mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);

const DB_HOST = 'localhost';
const DB_NAME = 'sistema_nfc';
const DB_USER = 'root';
const DB_PASS = '';
const DB_SOCK = '/home/runner/mysql-run/mysql.sock';
const RUNTIME_DIR = __DIR__ . DIRECTORY_SEPARATOR . 'runtime';
const CURRENT_UID_FILE = RUNTIME_DIR . DIRECTORY_SEPARATOR . 'current_uid.json';
const CAPTURES_DIR = __DIR__ . DIRECTORY_SEPARATOR . 'captures';

function db(): mysqli
{
    static $connection = null;

    if ($connection instanceof mysqli) {
        return $connection;
    }

    $connection = new mysqli(DB_HOST, DB_USER, DB_PASS, DB_NAME, 0, DB_SOCK);
    $connection->set_charset('utf8mb4');

    return $connection;
}

function json_response(array $payload, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function request_data(): array
{
    $contentType = $_SERVER['CONTENT_TYPE'] ?? '';
    if (str_contains($contentType, 'application/json')) {
        $raw = file_get_contents('php://input');
        $decoded = json_decode($raw ?: '[]', true);
        return is_array($decoded) ? $decoded : [];
    }

    return $_POST;
}

function sanitize_uid(string $uid): string
{
    return strtoupper(trim(preg_replace('/[^a-fA-F0-9]/', '', $uid) ?? ''));
}

function internal_id_prefix(string $type): string
{
    return match ($type) {
        'empleado' => 'EMP',
        'producto' => 'PRO',
        'herramienta' => 'HER',
        'visita' => 'VIS',
        default => 'NFC',
    };
}

function generate_internal_id(mysqli $conn, string $type, string $table, string $column): string
{
    $prefix = internal_id_prefix($type);

    do {
        $candidate = sprintf('%s-%s-%03d', $prefix, date('Ymd'), random_int(1, 999));
        $stmt = $conn->prepare("SELECT id FROM {$table} WHERE {$column} = ? LIMIT 1");
        $stmt->bind_param('s', $candidate);
        $stmt->execute();
        $exists = $stmt->get_result()->fetch_assoc();
        $stmt->close();
    } while ($exists);

    return $candidate;
}

function ensure_runtime(): void
{
    if (!is_dir(RUNTIME_DIR)) {
        mkdir(RUNTIME_DIR, 0777, true);
    }

    if (!is_dir(CAPTURES_DIR)) {
        mkdir(CAPTURES_DIR, 0777, true);
    }
}

function write_current_uid(string $uid): void
{
    ensure_runtime();

    file_put_contents(
        CURRENT_UID_FILE,
        json_encode([
            'uid' => $uid,
            'updated_at' => date('Y-m-d H:i:s'),
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
    );
}

function read_current_uid(): array
{
    if (!file_exists(CURRENT_UID_FILE)) {
        return ['uid' => '', 'updated_at' => null];
    }

    $decoded = json_decode((string) file_get_contents(CURRENT_UID_FILE), true);
    if (!is_array($decoded)) {
        return ['uid' => '', 'updated_at' => null];
    }

    return [
        'uid' => (string) ($decoded['uid'] ?? ''),
        'updated_at' => $decoded['updated_at'] ?? null,
    ];
}

function pdf_escape_text(string $text): string
{
    return str_replace(['\\', '(', ')'], ['\\\\', '\\(', '\\)'], $text);
}

function build_pdf(array $lines, string $title = 'Reporte', ?string $logoPath = null): string
{
    $useLogo = $logoPath !== null && is_file($logoPath);
    $logoBinary = $useLogo ? (string) file_get_contents($logoPath) : '';
    $logoInfo = $useLogo ? @getimagesize($logoPath) : false;
    $logoWidth = $useLogo && is_array($logoInfo) ? (int) ($logoInfo[0] ?? 0) : 0;
    $logoHeight = $useLogo && is_array($logoInfo) ? (int) ($logoInfo[1] ?? 0) : 0;

    $content = '';
    $contentY = 724;
    if ($useLogo && $logoBinary !== '' && $logoWidth > 0 && $logoHeight > 0) {
        $boxWidth = 34;
        $boxHeight = 34;
        $content .= "q {$boxWidth} 0 0 {$boxHeight} 40 744 cm /Im1 Do Q\n";
        $content .= "BT /F1 14 Tf 84 764 Td (" . pdf_escape_text($title) . ") Tj ET\n";
        $contentY = 730;
    } else {
        $content .= "BT /F1 14 Tf 40 760 Td (" . pdf_escape_text($title) . ") Tj ET\n";
        $contentY = 740;
    }

    foreach ($lines as $line) {
        $safe = pdf_escape_text((string) $line);
        $content .= "BT /F1 10 Tf 40 {$contentY} Td ({$safe}) Tj ET\n";
        $contentY -= 14;
        if ($contentY < 40) {
            break;
        }
    }

    $objects = [];
    $objects[] = "1 0 obj<< /Type /Catalog /Pages 2 0 R>>endobj";
    $objects[] = "2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1>>endobj";
    $resources = '<< /Font << /F1 5 0 R >>';
    if ($useLogo && $logoBinary !== '' && $logoWidth > 0 && $logoHeight > 0) {
        $resources .= ' /XObject << /Im1 6 0 R >>';
    }
    $resources .= ' >>';
    $pageObject = "3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources {$resources} >>endobj";
    $objects[] = $pageObject;
    $streamLength = strlen($content);
    $objects[] = "4 0 obj<< /Length {$streamLength}>>stream\n{$content}endstream\nendobj";
    $objects[] = "5 0 obj<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica>>endobj";
    if ($useLogo && $logoBinary !== '' && $logoWidth > 0 && $logoHeight > 0) {
        $objects[] = "6 0 obj<< /Type /XObject /Subtype /Image /Width {$logoWidth} /Height {$logoHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " . strlen($logoBinary) . ">>stream\n{$logoBinary}\nendstream\nendobj";
    }

    $body = "%PDF-1.4\n";
    $offsets = [0];
    foreach ($objects as $object) {
        $offsets[] = strlen($body);
        $body .= $object . "\n";
    }

    $xrefPos = strlen($body);
    $xref = "xref\n0 " . count($offsets) . "\n";
    $xref .= sprintf("%010d 65535 f \n", 0);
    for ($index = 1; $index < count($offsets); $index++) {
        $xref .= sprintf("%010d 00000 n \n", $offsets[$index]);
    }

    $trailer = "trailer<< /Size " . count($offsets) . " /Root 1 0 R>>\nstartxref\n{$xrefPos}\n%%EOF";

    return $body . $xref . $trailer;
}
?>
