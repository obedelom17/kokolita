#!/bin/sh
# Certificats pour MQTT TLS (auto-signés, pour essai). Place les fichiers dans mosquitto/.
set -e; cd "$(dirname "$0")/../mosquitto"
HOST="${1:-localhost}"
openssl req -x509 -newkey rsa:2048 -nodes -days 365 -keyout ca.key -out ca.crt -subj "/CN=Kokolita-CA"
openssl req -newkey rsa:2048 -nodes -keyout server.key -out server.csr -subj "/CN=$HOST"
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial -out server.crt -days 365
echo "OK. Lance: MQTT_CONF=mosquitto.tls.conf docker compose up -d mosquitto  puis MQTT_TLS=1 MQTT_CA=mosquitto/ca.crt MQTT_PORT=8883"
