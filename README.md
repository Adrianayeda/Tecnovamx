# Sistema NFC con ESP32, RC522, OLED y camara

## Que incluye

- `prueba.html` / `prureba.html`: dashboard TECNOVA conectado a MySQL, NFC, IA y reportes.
- `api/`: endpoints PHP para registrar entidades, procesar NFC, ventas, alertas y evidencias.
- `database/sistema_nfc_full.sql`: esquema MySQL completo.
- `lector.py`: puente por USB serial del ESP32 a la app web.
- `ai/`: utilidades Python para deteccion facial y recorte centrado.
- `esp32/esp32_nfc_oled.ino`: version por USB serial.
- `esp32/esp32_nfc_wifi_oled.ino`: version recomendada por WiFi directa a la web.

## Flujo

### Flujo por WiFi

1. El ESP32 lee el UID del chip con el RC522.
2. El ESP32 envia ese UID por HTTP a `api/nfc.php` usando la IP local de tu laptop.
3. PHP identifica el tipo de UID, registra el movimiento y actualiza MySQL.
4. La interfaz web se refresca sola con KPI, tablas, alertas y graficas reales.
5. Cuando existe evidencia asociada, se guarda en `captures/` y queda ligada al movimiento o alerta.

### Flujo por USB serial

1. El ESP32 lee el UID del chip con el RC522.
2. El ESP32 manda ese UID por USB serial a la laptop.
3. `lector.py` recibe el UID y lo envia a `api/nfc.php`.
4. PHP guarda el movimiento y actualiza el tablero.
5. La interfaz puede capturar evidencia desde el navegador cuando se requiera.

## Conexiones sugeridas

### RC522 a ESP32

- SDA/SS -> GPIO 5
- SCK -> GPIO 18
- MOSI -> GPIO 23
- MISO -> GPIO 19
- RST -> GPIO 4
- 3.3V -> 3.3V
- GND -> GND

### OLED SSD1306 I2C a ESP32

- SDA -> GPIO 21
- SCL -> GPIO 22
- VCC -> 3.3V o 5V segun tu modulo
- GND -> GND

El sketch ya deja `RST_PIN` del RC522 en GPIO 4 para no chocar con el bus I2C de la OLED.

## Pasos rapidos por WiFi

1. Importa `database/sistema_nfc_full.sql` en phpMyAdmin.
2. Inicia Apache y MySQL en XAMPP.
3. Abre `esp32/esp32_nfc_wifi_oled.ino`.
4. Cambia estas 3 lineas:
   - `WIFI_SSID`
   - `WIFI_PASS`
   - `SERVER_URL`
5. Para esta laptop, la IP WiFi detectada es:
   - `192.168.100.130`
6. Entonces la URL debe quedar asi:
   - `http://192.168.100.130/dashboard/tecnova_updated/api/nfc.php`
7. Sube el sketch al ESP32.
8. Abre en la laptop:
   - `http://localhost/dashboard/tecnova_updated/`
9. Acepta permiso de camara.
10. Pasa un chip NFC y espera 2-3 segundos a que se actualice la web.

## IA facial por Python

Si quieres capturar una foto mejor encuadrada con zoom al rostro:

1. Instala dependencias:
   - `pip install -r ai/requirements.txt`
2. Ejecuta la utilidad:
   - `python ai/face_capture.py --save-once`
3. La captura se guarda en:
   - `captures/ai_faces/`

## Pasos rapidos por USB serial

1. Importa `database/sistema_nfc_full.sql` en phpMyAdmin.
2. Abre este proyecto en XAMPP con `http://localhost/dashboard/tecnova_updated/`.
3. Instala Python y luego:
   - `pip install pyserial requests`
4. Ajusta `COM3` en `lector.py` si tu ESP32 aparece con otro puerto.
5. Sube `esp32/esp32_nfc_oled.ino` al ESP32 desde Arduino IDE.
6. Ejecuta:
   - `python lector.py`
7. Abre la interfaz y acepta permiso de camara.

## Notas

- El ESP32 y la laptop deben estar conectados a la misma red WiFi si usas la version por red.
- Puede que Windows te pida permitir Apache en la red privada. Si lo bloquea, el ESP32 no podra entrar a la URL.
- La foto solo se toma cuando el movimiento detectado es `salida`.
- El UID se autocompleta en el formulario para registrar un chip nuevo.
- Si un chip no existe en la tabla `chips`, el sistema lo marca como no registrado.




python C:\xampp\htdocs\dashboard\tecnova_updated\lector.py
