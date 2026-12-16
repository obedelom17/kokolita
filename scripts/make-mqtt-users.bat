@echo off
REM Cree mosquitto\passwd avec les comptes collector et esp32.
set /p CP=Mot de passe collector: 
set /p EP=Mot de passe esp32: 
docker run --rm -v "%cd%\mosquitto:/work" eclipse-mosquitto:2 sh -c "mosquitto_passwd -c -b /work/passwd collector %CP% && mosquitto_passwd -b /work/passwd esp32 %EP%"
echo Fait. Lance ensuite: set MQTT_USER=collector ^& set MQTT_PASSWORD=%CP% ^& python -m smartwaste live
