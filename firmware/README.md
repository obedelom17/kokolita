# Firmware ESP32 (kokolita_bin)
![Schéma de câblage](schema-cablage.png)

**Attention** : la broche ECHO d'un HC-SR04 sort 5 V, ce qui peut abîmer un GPIO de l'ESP32 (3,3 V). Utilise un diviseur 1 kΩ / 2 kΩ, ou un module 3,3 V (HC-SR04P, JSN-SR04T en mode 3,3 V).

Câblage HC-SR04 / JSN-SR04T : TRIG → GPIO 5, ECHO → GPIO 18, VCC → 5 V, GND → GND. Batterie : diviseur 100 kΩ/100 kΩ vers GPIO 34.
1. Copier `secrets.h.example` en `secrets.h` et remplir.
2. Arduino IDE : carte « ESP32 Dev Module », bibliothèque PubSubClient.
3. L'identifiant `BIN_ID` doit exister dans `data/bins.json` ; il sert aussi de client MQTT (voir `mosquitto/acl`).
4. Le capteur dort 10 min entre deux mesures (deep sleep) pour économiser la batterie.
Étalonnage : mesurer la distance capteur → fond du bac vide, puis la saisir dans `height_cm` du bac (`data/bins.json`). La distance « plein » (`full_cm`, 15 cm par défaut) se règle dans `config.py`.
## Sans matériel : Wokwi
Sur wokwi.com, nouveau projet ESP32 : copier `sketch.ino`, `secrets.h`, `diagram.json`, `libraries.txt` de `firmware/wokwi/`. Le broker public est réservé à la démonstration.

## Capture Wokwi pour la présentation
1. Ouvre la simulation (voir ci-dessus) et lance-la avec le bouton vert.
2. Fais une capture d'écran du circuit (ESP32 + capteur).
3. Enregistre-la dans `web/img/` sous le nom `photo-capteur.png` (ou `.jpg`).
4. Recharge `/capteur.html` : ta capture remplace mon schéma, à côté du code.
