# Kokolita

Kokolita est un système de gestion intelligente des déchets à Lomé: des capteurs de remplissage envoient leurs mesures en MQTT, un service Python estime le remplissage de chaque bac, prévoit sa saturation et planifie les tournées de collecte, affichées sur une carte interactive.

Projet de l'exposé de Big Data, sujet 6: *Les villes intelligentes, l'IoT au service de la gouvernance urbaine*.

## Principe

```mermaid
flowchart LR
    A[ESP32 + capteur ultrason] -- "MQTT: distance_cm" --> B[(Mosquitto)]
    S[Simulateur Python] -. "même contrat" .-> B
    B --> C[Collecteur Python]
    C --> D[(SQLite: historique)]
    C --> E[API FastAPI]
    E --> F[Planificateur de tournées]
    E --> G[Carte Leaflet]
```

| Étape | Rôle | Fichier |
|---|---|---|
| Mesure | Distance mesurée sous le couvercle, publiée en MQTT | `docs/mqtt-contract.md` |
| Collecte | Validation, filtre médian, conversion en remplissage | `collector.py`, `estimator.py` |
| Historique | Série temporelle par bac | `store.py` |
| Prévision | Heures avant saturation par régression linéaire depuis la dernière vidange | `estimator.py` |
| Tournées | Plus proche voisin, amélioration 2-opt, découpage selon la capacité du camion | `routing.py` |
| Restitution | API REST et carte | `api.py`, `web/` |

Les bacs sont collectés selon leur état réel, pas selon un calendrier fixe. L'interface compare la distance de la tournée proposée à celle d'une tournée fixe qui passerait par tous les bacs.

## Démarrage rapide

Prérequis: Python 3.10+, Docker.

```bash
git clone https://github.com/obedelom17/kokolita.git
cd kokolita
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
make install        # ou: pip install -e ".[dev]"
make broker         # broker MQTT Mosquitto sur le port 1883
make run            # API et carte sur http://localhost:8000
make sim            # dans un autre terminal: capteurs simulés
```

Sans `make`: `docker compose up -d mosquitto`, `uvicorn smartwaste.api:app --port 8000`, `python -m smartwaste.simulator`.

Ouvrir <http://localhost:8000>. Les bacs apparaissent après quelques secondes. Le simulateur accélère le temps (`--speed 600`) pour montrer des cycles de remplissage et de vidange en direct.

## Brancher les vrais capteurs

1. Arrêter le simulateur.
2. Faire publier les ESP32 selon [`docs/mqtt-contract.md`](docs/mqtt-contract.md).
3. Pointer le firmware vers le broker (variables `MQTT_HOST`, `MQTT_PORT`, et si besoin `MQTT_USER`, `MQTT_PASSWORD` côté Python).

## API

| Route | Description |
|---|---|
| `GET /api/bins` | État de tous les bacs et position du dépôt |
| `GET /api/bins/{id}/history` | Historique de remplissage |
| `GET /api/route?threshold=75&capacity=4000` | Tournées pour les bacs au-dessus du seuil (%), capacité du camion en litres |
| `GET /api/health` | Nombre de bacs et de capteurs actifs |

Documentation interactive: <http://localhost:8000/docs>.

## Hypothèses et limites

- Les positions des bacs et du dépôt dans `data/bins.json` sont indicatives. À remplacer par les emplacements réels.
- Les distances de tournée sont à vol d'oiseau multipliées par 1,3 (détour urbain). Pour des distances routières exactes, remplacer `_d` dans `routing.py` par un appel à OSRM.
- Le tracé sur la carte relie les arrêts en ligne droite.
- Le modèle de prévision est linéaire. Il suffit pour un remplissage régulier, pas pour des pics (marchés, fêtes).
- Mosquitto est configuré en accès anonyme pour le développement. Activer l'authentification et TLS avant tout déploiement.

## Tests

```bash
make test
```

## Contribuer

1. Créer une branche: `git switch -c ma-fonctionnalite`
2. Committer, pousser, ouvrir une Pull Request vers `main`.
3. Lancer `make test` avant de pousser.

## Équipe

Exposé de Big Data. Partie capteurs ESP32: un autre membre du groupe. Partie application: ce dépôt.
# kokolita
