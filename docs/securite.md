# Sécurité et vie privée

## Déjà en place
- MQTT : accès anonyme refusé, mots de passe (`scripts/make-mqtt-users.bat`).
- Droits par sujet (`mosquitto/acl`) : un ESP32 ne publie que sur `smartwaste/bins/<son client_id>/telemetry`. Un capteur volé ne peut pas usurper un autre bac.
- Validation des messages côté Python : plages de distance, batterie, anomalies.
- Signalements citoyens : texte limité à 280 caractères, 1 par 30 s, aucune donnée personnelle stockée (l'adresse IP sert au seul limiteur, en mémoire).

## Lancer en mode sécurisé
1. `scripts\make-mqtt-users.bat`
2. `docker compose up -d mosquitto`
3. `set MQTT_USER=collector` puis `set MQTT_PASSWORD=...` puis `python -m smartwaste live`
Essai anonyme local : `set MQTT_CONF=mosquitto.dev.conf` avant `docker compose up`.

## TLS (chiffrement) : à activer avant un vrai déploiement
Créer une autorité et un certificat serveur (openssl), les placer dans `mosquitto/`, décommenter le bloc `8883` de `mosquitto.conf`, puis utiliser `esp.setCACert` + `WiFiClientSecure` dans le firmware.

## Clé agent (rôles)
- **Citoyen** : sans clé. Voit la carte, signale un problème.
- **Agent / superviseur** : `set ADMIN_KEY=ma-cle` avant de lancer. Planification, analyse et liste des signalements demandent alors la clé (saisie une fois dans le navigateur, page `/chauffeur.html` incluse).
- Les exports CSV, GeoJSON et PDF restent ouverts (open data, sans donnée personnelle).
- Limite : une seule clé partagée, pas de comptes individuels.

## TLS
`scripts/make-certs.sh`, puis `MQTT_CONF=mosquitto.tls.conf docker compose up -d mosquitto` et `MQTT_TLS=1 MQTT_CA=mosquitto/ca.crt MQTT_PORT=8883`. Non testé ici. Côté ESP32 : `WiFiClientSecure` + `setCACert` (non codé).

## Signalement WhatsApp / SMS
`WHATSAPP_NUMBER` et `SMS_NUMBER` affichent des liens pré-remplis sur `/signaler.html`. Le message part vers le numéro d'un agent. Il n'entre pas automatiquement dans la base (WhatsApp Business API non utilisée).

## Non fait
- Comptes individuels, OTA signé, interface en éwé (traduction à faire relire par un locuteur).
- Conformité à la loi togolaise de 2019 sur les données personnelles : à vérifier avant toute collecte réelle.
