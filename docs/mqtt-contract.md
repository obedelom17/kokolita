# Contrat MQTT

Ce document fixe l'interface entre les capteurs ESP32 et le backend Python.
Le firmware doit le respecter. Le simulateur (`python -m smartwaste.simulator`) l'applique déjà.

## Topic

```
smartwaste/bins/<bin_id>/telemetry
```

`<bin_id>` est l'identifiant du bac dans `data/bins.json` (exemple: `lome-001`).

## Charge utile (JSON, UTF-8)

```json
{"distance_cm": 63.2, "battery_v": 3.91, "ts": 1766000000}
```

| Champ | Type | Obligatoire | Description |
|---|---|---|---|
| `distance_cm` | nombre | oui | Distance capteur-déchets, entre 0 et 450 cm |
| `battery_v` | nombre | non | Tension de la batterie en volts |
| `ts` | entier | non | Horodatage Unix en secondes. Absent: le serveur utilise l'heure de réception |

Le backend calcule le taux de remplissage. Le firmware n'envoie que la distance brute.

## Recommandations firmware

- Publier en QoS 1, sans `retain`.
- Mesurer 5 fois et envoyer la médiane (le backend applique un second filtre médian sur 3 messages).
- Période d'émission: 5 à 15 minutes en production, avec deep sleep entre deux mesures.
- Un bac sans message pendant plus de 120 s est marqué hors ligne dans l'interface. Ajuster `offline_after_s` dans `config.py` à la période réelle.
- Capteur étanche conseillé pour l'extérieur (JSN-SR04T, zone morte d'environ 20 cm).
- Hauteur de montage: noter la hauteur interne du bac dans `height_cm`. Le remplissage vaut 0 % à cette distance et 100 % à `full_cm` (15 cm par défaut).

## Ajouter un bac

Ajouter une entrée dans `data/bins.json` (id, nom, coordonnées, volume, hauteur interne), puis relancer l'API.
