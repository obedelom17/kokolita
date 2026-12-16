#!/bin/sh
read -r -p "Mot de passe collector: " CP; read -r -p "Mot de passe esp32: " EP
docker run --rm -v "$PWD/mosquitto:/work" eclipse-mosquitto:2 sh -c "mosquitto_passwd -c -b /work/passwd collector '$CP' && mosquitto_passwd -b /work/passwd esp32 '$EP'"
