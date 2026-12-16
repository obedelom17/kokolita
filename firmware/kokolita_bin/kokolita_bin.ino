// Kokolita - capteur de remplissage. ESP32 + HC-SR04 / JSN-SR04T.
// Publie {"distance_cm":..,"battery_v":..,"ts":..} sur smartwaste/bins/<BIN_ID>/telemetry
// Bibliotheque requise: PubSubClient (Nick O'Leary).
#include <WiFi.h>
#include <PubSubClient.h>
#include <time.h>
#include "secrets.h"

#define PIN_TRIG 5
#define PIN_ECHO 18
#define PIN_BAT 34              // diviseur 100k/100k vers la batterie
#define SLEEP_MIN 10            // minutes entre deux mesures
#define SAMPLES 7

WiFiClient net;
PubSubClient mqtt(net);

float readCm() {
  digitalWrite(PIN_TRIG, LOW); delayMicroseconds(3);
  digitalWrite(PIN_TRIG, HIGH); delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);
  unsigned long us = pulseIn(PIN_ECHO, HIGH, 30000UL);
  return us ? us * 0.0343f / 2.0f : -1;
}

float medianCm() {                // la mediane rejette les echos parasites
  float v[SAMPLES]; int n = 0;
  for (int i = 0; i < SAMPLES; i++) { float d = readCm(); if (d > 2 && d < 400) v[n++] = d; delay(60); }
  if (!n) return -1;
  for (int i = 1; i < n; i++) { float k = v[i]; int j = i - 1; while (j >= 0 && v[j] > k) { v[j + 1] = v[j]; j--; } v[j + 1] = k; }
  return v[n / 2];
}

float batteryV() { return analogReadMilliVolts(PIN_BAT) * 2.0f / 1000.0f; }

void sleepNow() {
  esp_sleep_enable_timer_wakeup((uint64_t)SLEEP_MIN * 60ULL * 1000000ULL);
  esp_deep_sleep_start();
}

void setup() {
  pinMode(PIN_TRIG, OUTPUT); pinMode(PIN_ECHO, INPUT);
  float d = medianCm();
  if (d < 0) sleepNow();          // capteur muet: on reessaie au prochain reveil
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) delay(500);
  if (WiFi.status() != WL_CONNECTED) sleepNow();
  configTime(0, 0, "pool.ntp.org");
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  for (int i = 0; i < 5 && !mqtt.connected(); i++) {
    if (!mqtt.connect(BIN_ID, MQTT_USER, MQTT_PASS)) delay(1000);   // client_id = BIN_ID (voir mosquitto/acl)
  }
  if (mqtt.connected()) {
    time_t now = time(nullptr);
    char topic[64], body[120];
    snprintf(topic, sizeof topic, "smartwaste/bins/%s/telemetry", BIN_ID);
    if (now > 1700000000) snprintf(body, sizeof body, "{\"distance_cm\":%.1f,\"battery_v\":%.2f,\"ts\":%ld}", d, batteryV(), (long)now);
    else snprintf(body, sizeof body, "{\"distance_cm\":%.1f,\"battery_v\":%.2f}", d, batteryV());
    mqtt.publish(topic, body, false);
    mqtt.loop(); delay(200);
  }
  sleepNow();
}

void loop() {}
