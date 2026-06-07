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

void show(const String &a, const String &b = "", const String &c = "") {
  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(0, 0);
  display.println(a);
  if (b.length()) display.println(b);
  if (c.length()) display.println(c);
  display.display();
}

void setup() {
  Serial.begin(115200);
  delay(1500);

  Wire.begin();
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  show("ESP32 iniciado", "Serial 115200", "Esperando NFC");

  SPI.begin();
  rfid.PCD_Init();

  Serial.println("BOOT_OK");
  Serial.println("SERIAL_OK");
  Serial.println("ACERCA_UN_CHIP");
}

void loop() {
  static unsigned long lastBeat = 0;
  if (millis() - lastBeat > 3000) {
    lastBeat = millis();
    Serial.println("HEARTBEAT");
  }

  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) {
    return;
  }

  String uid = uidToString(&rfid.uid);
  show("Chip detectado", uid, "Enviado por serial");
  Serial.print("UID=");
  Serial.println(uid);

  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
  delay(1200);
}
