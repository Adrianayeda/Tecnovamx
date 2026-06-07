import json
import re
import time
from pathlib import Path

import requests
import serial
from serial.tools import list_ports

PREFERRED_PORT = "COM3"
COMMON_BAUD_RATES = [115200, 9600, 57600, 74880]
API_URL = "http://localhost/dashboard/tecnova_updated/api/nfc.php"
RUNTIME_FILE = Path(__file__).with_name("runtime").joinpath("current_uid.json")


def write_runtime(uid: str) -> None:
    RUNTIME_FILE.parent.mkdir(parents=True, exist_ok=True)
    RUNTIME_FILE.write_text(
        json.dumps(
            {
                "uid": uid,
                "updated_at": time.strftime("%Y-%m-%d %H:%M:%S"),
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )


def post_uid(uid: str) -> str:
    try:
        response = requests.post(API_URL, json={"uid": uid}, timeout=5)
        payload = response.json()
        if payload.get("ok"):
            return payload.get("device_message", "OK")
        return payload.get("device_message") or payload.get("message", "ERROR")
    except Exception as exc:
        print(f"[ERROR] No se pudo reportar el UID: {exc}")
        return "ERROR WEB"


def list_candidate_ports() -> list[str]:
    ports = []
    for port in list_ports.comports():
        description = (port.description or "").lower()
        if "ch340" in description or "usb" in description or port.device.upper() == PREFERRED_PORT:
            ports.append(port.device)

    if PREFERRED_PORT not in ports:
        ports.insert(0, PREFERRED_PORT)

    seen = set()
    unique_ports = []
    for port in ports:
        if port not in seen:
            seen.add(port)
            unique_ports.append(port)

    return unique_ports


def extract_uid(raw: str) -> str:
    line = raw.strip().upper()
    patterns = [
        r"UID\s*[:=]\s*([0-9A-F]{7,24})\b",
        r"\b([0-9A-F]{7,24})\b",
    ]

    for pattern in patterns:
        match = re.search(pattern, line)
        if match:
            candidate = match.group(1)
            if len(candidate) % 2 != 0:
                candidate = "0" + candidate
            if 8 <= len(candidate) <= 24:
                return candidate

    return ""


def wait_for_uid(device: serial.Serial, seconds: int = 15) -> str:
    deadline = time.time() + seconds
    while time.time() < deadline:
        raw = device.readline().decode(errors="ignore").strip()
        if raw:
            print(f"[SERIAL] {raw}")
            uid = extract_uid(raw)
            if uid:
                return uid
    return ""


def connect_device() -> tuple[serial.Serial, str, int]:
    ports = list_candidate_ports()
    print(f"[INFO] Puertos candidatos: {', '.join(ports)}")

    for port in ports:
        for baud_rate in COMMON_BAUD_RATES:
            try:
                print(f"[INFO] Probando {port} a {baud_rate}...")
                device = serial.Serial(port, baud_rate, timeout=1)
                time.sleep(2)
                print(f"[OK] Puerto abierto en {port} a {baud_rate}. Esperando lecturas...")
                return device, port, baud_rate
            except Exception as exc:
                print(f"[WARN] No se pudo abrir {port} a {baud_rate}: {exc}")

    raise RuntimeError(
        "No se pudo abrir ningun puerto serial. Cierra Serial Monitor y verifica el COM."
    )


def main() -> None:
    print("[INFO] Iniciando lector NFC robusto...")
    device, port, baud_rate = connect_device()
    print(f"[INFO] Escuchando en {port} a {baud_rate} baudios...")

    while True:
        raw = device.readline().decode(errors="ignore").strip()
        if not raw:
            continue

        print(f"[SERIAL] {raw}")
        uid = extract_uid(raw)
        if not uid:
            continue

        print(f"[UID] {uid}")
        write_runtime(uid)
        reply = post_uid(uid)
        print(f"[RESP] {reply}")
        device.write((reply + "\n").encode("utf-8"))


if __name__ == "__main__":
    main()
