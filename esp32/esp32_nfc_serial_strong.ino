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

MFRC522 rfid(SS_PIN, RST_PIN);
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);

String lastUid = "";
unsigned long lastReadAt = 0;
unsigned long lastHeartbeat = 0;

void drawMessage(const String &line1, const String &line2 = "", const String &line3 = "") {
  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(0, 0);
  display.println("NFC por Python");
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

void setup() {
  Serial.begin(9600);
  delay(1200);

  SPI.begin();
  rfid.PCD_Init();

  Wire.begin();
  if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
    while (true) {
      delay(10);
    }
  }

  drawMessage("Listo", "Acerca un chip");
  Serial.println("BOOT_OK");
  Serial.println("MODE=SERIAL_STRONG");
}

void loop() {
  if (millis() - lastHeartbeat > 4000) {
    lastHeartbeat = millis();
    Serial.println("HEARTBEAT");
  }

  if (Serial.available()) {
    String answer = Serial.readStringUntil('\n');
    answer.trim();
    if (answer.length() > 0) {
      drawMessage("Respuesta PC", answer, lastUid);
    }
  }

  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) {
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

  Serial.print("UID=");
  Serial.println(uid);
  Serial.println(uid);
  drawMessage("UID detectado", uid, "Mandado a Python");

  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
  delay(300);
}
