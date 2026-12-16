# Firmware ESP32 (kokolita_bin)
Câblage HC-SR04 / JSN-SR04T : TRIG → GPIO 5, ECHO → GPIO 18, VCC → 5 V, GND → GND. Batterie : diviseur 100 kΩ/100 kΩ vers GPIO 34.
1. Copier `secrets.h.example` en `secrets.h` et remplir.
2. Arduino IDE : carte « ESP32 Dev Module », bibliothèque PubSubClient.
3. L'identifiant `BIN_ID` doit exister dans `data/bins.json` ; il sert aussi de client MQTT (voir `mosquitto/acl`).
4. Le capteur dort 10 min entre deux mesures (deep sleep) pour économiser la batterie.
Étalonnage : mesurer la distance capteur → fond du bac vide, puis la saisir dans `height_cm` du bac (`data/bins.json`). La distance « plein » (`full_cm`, 15 cm par défaut) se règle dans `config.py`.
## Sans matériel : Wokwi
Sur wokwi.com, nouveau projet ESP32 : copier `sketch.ino`, `secrets.h`, `diagram.json`, `libraries.txt` de `firmware/wokwi/`. Le broker public est réservé à la démonstration.
