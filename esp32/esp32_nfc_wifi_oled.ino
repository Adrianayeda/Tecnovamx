#include <WiFi.h>
#include <HTTPClient.h>
#include <SPI.h>
#include <MFRC522.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

#define SS_PIN 5
#define RST_PIN 4
#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_RESET -1

const char* WIFI_SSID = "PON_AQUI_TU_WIFI";
const char* WIFI_PASS = "PON_AQUI_TU_PASSWORD";
const char* SERVER_URL = "http://192.168.100.130/dashboard/tecnova_updated/api/nfc.php";

MFRC522 rfid(SS_PIN, RST_PIN);
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);

String lastUid = "";
unsigned long lastReadAt = 0;
unsigned long lastWifiDraw = 0;

void drawMessage(const String &line1, const String &line2 = "", const String &line3 = "") {
  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(0, 0);
  display.println("Control NFC WiFi");
  display.drawLine(0, 10, 127, 10, SSD1306_WHITE);
  display.setCursor(0, 18);
  display.println(line1);
  if (line2.length() > 0) {
    display.println(line2);
  }
  if (line3.length() > 0) {
    display.println(line3);
  }
  display.display();
}

String uidToString(MFRC522::Uid *uid) {
  String result = "";
  for (byte i = 0; i < uid->size; i++) {
    if (uid->uidByte[i] < 0x10) {
      result += "0";
    }
    result += String(uid->uidByte[i], HEX);
  }
  result.toUpperCase();
  return result;
}

String readJsonValue(const String& json, const String& key) {
  String pattern = "\"" + key + "\":";
  int start = json.indexOf(pattern);
  if (start < 0) {
    return "";
  }

  start += pattern.length();
  while (start < json.length() && (json[start] == ' ' || json[start] == '\"')) {
    start++;
  }

  int end = start;
  while (end < json.length() && json[end] != '\"' && json[end] != ',' && json[end] != '}') {
    end++;
  }

  return json.substring(start, end);
}

void connectWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  drawMessage("Conectando WiFi", WIFI_SSID);

  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 30) {
    delay(500);
    attempts++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    drawMessage("WiFi conectado", WiFi.localIP().toString(), "Listo para NFC");
  } else {
    drawMessage("WiFi fallo", "Revisa clave/red");
  }
}

String sendUidToServer(const String& uid) {
  if (WiFi.status() != WL_CONNECTED) {
    connectWifi();
  }

  if (WiFi.status() != WL_CONNECTED) {
    return "SIN WIFI";
  }

  HTTPClient http;
  http.begin(SERVER_URL);
  http.addHeader("Content-Type", "application/json");

  String payload = "{\"uid\":\"" + uid + "\"}";
  int httpCode = http.POST(payload);
  String response = httpCode > 0 ? http.getString() : "";
  http.end();

  if (httpCode <= 0) {
    return "ERROR HTTP";
  }

  String deviceMessage = readJsonValue(response, "device_message");
  if (deviceMessage.length() > 0) {
    return deviceMessage;
  }

  String message = readJsonValue(response, "message");
  if (message.length() > 0) {
    return message;
  }

  return "OK";
}

void setup() {
  Serial.begin(115200);
  SPI.begin();
  rfid.PCD_Init();
  Wire.begin();

  if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
    while (true) {
      delay(10);
    }
  }

  drawMessage("Iniciando...", "ESP32 + RC522");
  connectWifi();
}

void loop() {
  if (WiFi.status() != WL_CONNECTED && millis() - lastWifiDraw > 8000) {
    lastWifiDraw = millis();
    connectWifi();
  }

  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) {
    if (millis() - lastReadAt > 6000) {
      drawMessage("Esperando chip", WiFi.status() == WL_CONNECTED ? WiFi.localIP().toString() : "Sin WiFi");
    }
    return;
  }

  String uid = uidToString(&rfid.uid);
  if (uid == lastUid && millis() - lastReadAt < 2500) {
    rfid.PICC_HaltA();
    rfid.PCD_StopCrypto1();
    return;
  }

  lastUid = uid;
  lastReadAt = millis();
  drawMessage("UID detectado", uid, "Enviando web...");
  Serial.println(uid);

  String serverReply = sendUidToServer(uid);
  drawMessage("UID: " + uid, serverReply, "Web actualizada");

  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
}
