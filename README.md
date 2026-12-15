# Kokolita

Kokolita surveille des poubelles connectées à Lomé. Chaque poubelle dit à quel point elle est pleine. Le logiciel affiche tout sur une carte, prévoit quand chaque poubelle sera pleine, et calcule le trajet du camion de ramassage le plus court.

Projet de l'exposé de Big Data, sujet 6: *Les villes intelligentes, l'IoT au service de la gouvernance urbaine*.

Ce document est écrit pour des personnes qui débutent. Si un mot est inconnu, regarde la partie [Petit lexique](#petit-lexique).

---

## Sommaire

1. [Voir le résultat en 5 minutes](#1-voir-le-résultat-en-5-minutes)
2. [Si la carte n'apparaît pas](#2-si-la-carte-napparaît-pas)
3. [À quoi sert chaque outil, et pourquoi ce choix](#3-à-quoi-sert-chaque-outil-et-pourquoi-ce-choix)
4. [Comment ça marche, étape par étape](#4-comment-ça-marche-étape-par-étape)
5. [Les calculs expliqués simplement](#5-les-calculs-expliqués-simplement)
6. [Lire l'écran](#6-lire-lécran)
7. [Brancher les vrais capteurs ESP32](#7-brancher-les-vrais-capteurs-esp32)
8. [Travailler à plusieurs avec GitHub](#8-travailler-à-plusieurs-avec-github)
9. [Où se trouve quoi dans le projet](#9-où-se-trouve-quoi-dans-le-projet)
10. [Questions probables à l'oral](#10-questions-probables-à-loral)
11. [Limites connues](#11-limites-connues)
12. [Petit lexique](#petit-lexique)

---

## 1. Voir le résultat en 5 minutes

Tu n'as besoin ni de capteur, ni de Docker, ni de serveur. Le **mode démo** invente des mesures réalistes pour 12 poubelles de Lomé.

### Étape 1: installer Python (une seule fois)

1. Va sur <https://www.python.org/downloads/> et télécharge la dernière version.
2. Lance l'installateur.
3. **Coche la case « Add python.exe to PATH »** en bas de la première fenêtre. C'est l'erreur la plus fréquente: sans cette case, rien ne marchera.
4. Clique sur « Install Now ».

Pour vérifier, ouvre l'invite de commandes (touche Windows, tape `cmd`, Entrée) et écris `python --version`. Un numéro de version doit s'afficher.

### Étape 2: récupérer le projet

- **Avec le zip**: clic droit sur `kokolita.zip`, « Extraire tout ». Mets le dossier dans un endroit simple, par exemple `C:\Projets\kokolita`.
- **Avec GitHub**: voir la [partie 8](#8-travailler-à-plusieurs-avec-github).

### Étape 3: lancer

**Windows**: double-clique sur le fichier **`start-demo.bat`**.

La première fois, l'installation prend une à deux minutes. Une fenêtre noire s'ouvre, le navigateur s'ouvre ensuite tout seul sur la carte. **Ne ferme pas la fenêtre noire**: c'est elle qui fait tourner le logiciel. Pour arrêter, ferme-la.

**Mac ou Linux**: dans un terminal, `./start-demo.sh`.

**À la main** (si le double-clic ne marche pas), dans l'invite de commandes:

```bat
cd C:\Projets\kokolita
python -m venv .venv
.venv\Scripts\activate.bat
pip install -e .
python -m smartwaste demo
```

Le navigateur s'ouvre sur <http://127.0.0.1:8000>. Si ce n'est pas le cas, ouvre cette adresse toi-même.

### Étape 4: essayer

1. Attends 5 secondes: les poubelles se remplissent et changent de couleur.
2. Clique sur une poubelle: un panneau montre son historique et la prévision.
3. Clique sur **Planifier la tournée**: le trajet se dessine et un camion le parcourt.
4. Déplace le curseur « Seuil de collecte » puis recommence pour voir le trajet changer.

---

## 2. Si la carte n'apparaît pas

Ce qui s'affiche dépend de ce que tu vois. Fais les vérifications dans l'ordre.

| Ce que tu vois | Cause | Solution |
|---|---|---|
| Page blanche, rien du tout | Le logiciel n'est pas lancé | Vérifie que la fenêtre noire est ouverte. Sinon relance `start-demo.bat` |
| `'python' is not recognized` | Python mal installé | Réinstalle Python en cochant « Add python.exe to PATH ». Ferme puis rouvre l'invite de commandes |
| `'uvicorn' is not recognized` | Normal: on n'utilise plus cette commande | Utilise `python -m smartwaste demo` |
| `'make' is not recognized` | `make` n'existe pas sous Windows | Ignore `make`, utilise `start-demo.bat` |
| Panneau à gauche visible mais fond de carte gris ou vide | Pas d'internet, ou le réseau bloque les fonds de carte | Vérifie la connexion. Essaie avec le partage de connexion du téléphone |
| Message « Fond de carte indisponible » | Idem | Idem, puis recharge la page avec `F5` |
| Carte visible mais 0/12 capteurs et « Aucune mesure » | Aucune mesure n'arrive | Tu es en mode `live` sans capteurs. Lance `python -m smartwaste demo` |
| Carte inclinée mais lente ou saccadée | L'ordinateur calcule la 3D | Active l'accélération graphique du navigateur. Chrome, Edge ou Firefox récents conviennent |
| `Address already in use` | Une ancienne fenêtre tourne encore | Ferme toutes les fenêtres noires, relance. Ou: `python -m smartwaste demo --port 8001` |
| Erreur pendant `pip install` | Internet coupé | Reconnecte-toi, relance |

**Pourquoi le fond de carte est-il en ligne ?** Les photos satellite viennent du service Esri World Imagery, les noms de rues et de quartiers d'OpenFreeMap. Aucun des deux ne demande de clé. Un premier essai avec un autre service avait affiché « API KEY REQUIRED » sur toute la carte parce que ce service est devenu payant. Si un service tombe, change l'adresse correspondante dans l'objet `STYLE` au début de `web/app.js`.

**Pourquoi pas Google Maps ?** Google Maps et Street View exigent une clé API liée à une carte bancaire, et leurs conditions d'utilisation interdisent de reproduire leurs images ailleurs. La vue satellite inclinée de Kokolita donne le même type de rendu avec des sources libres. Street View n'a pas d'équivalent libre.

---

## 3. À quoi sert chaque outil, et pourquoi ce choix

Les quatre outils sont imposés par l'énoncé: ESP32 avec capteur ultrason, MQTT, Python, carte interactive.

| Outil | Rôle, en une phrase | Pourquoi lui |
|---|---|---|
| **ESP32 + capteur ultrason** | Un petit ordinateur à quelques euros avec un « sonar » fixé sous le couvercle. Il mesure la distance entre le couvercle et les déchets | Wi-Fi intégré, faible consommation, très répandu. Le sonar est bon marché et ne touche pas les déchets |
| **MQTT** | Le facteur: un système de messages entre les capteurs et le logiciel | Très léger, prévu pour des objets qui ont peu d'énergie. Un capteur envoie 40 octets, une fois toutes les quelques minutes |
| **Python** | Le cerveau: reçoit, calcule, prévoit, planifie | Lisible par tout le monde, excellent pour les données, beaucoup de bibliothèques |
| **Carte interactive** | L'écran du responsable de la collecte | Une liste ne montre pas où sont les poubelles. Une carte oui |

Choix complémentaires, et leurs raisons:

| Choix | Raison |
|---|---|
| **FastAPI** pour le serveur | Simple, rapide, et génère seul une page de documentation (`/docs`) |
| **SQLite** pour garder l'historique | Un simple fichier, aucune installation. Suffisant pour l'exposé. Pour une vraie ville, on passerait à TimescaleDB ou InfluxDB |
| **MapLibre + imagerie Esri + OpenFreeMap** pour la carte | Photos satellite, noms de lieux, vue 3D inclinée, animations fluides. Gratuit, sans clé |
| **Mode démo intégré** | Chacun peut voir le projet sans matériel ni broker. Indispensable pour une présentation fiable |
| **Simulateur qui respecte le même format** que les ESP32 | Le jour où les vrais capteurs arrivent, rien ne change côté logiciel |

---

## 4. Comment ça marche, étape par étape

Imagine une poubelle, une boîte aux lettres, un bureau et un écran.

```mermaid
flowchart LR
    A["1. ESP32 + sonar<br/>mesure la distance"] -- "2. message MQTT" --> B[("Broker Mosquitto<br/>la boîte aux lettres")]
    B --> C["3. Python<br/>valide, filtre, calcule"]
    C --> D[("4. SQLite<br/>historique")]
    C --> E["5. Prévision<br/>et tournées"]
    E --> F["6. Carte<br/>dans le navigateur"]
    S["Simulateur<br/>(à la place des ESP32)"] -.-> B
```

1. **Mesure.** Le sonar envoie un son et mesure le temps de retour de l'écho. Poubelle vide: l'écho revient après une longue distance. Poubelle pleine: la distance est courte.
2. **Message.** L'ESP32 envoie un petit texte, par exemple `{"distance_cm": 63.2, "battery_v": 3.91}`, à l'adresse `smartwaste/bins/lome-001/telemetry`. Cette adresse s'appelle un *topic*.
3. **Réception.** Le *broker* (Mosquitto) garde les messages et les distribue à ceux qui les attendent. Notre programme Python s'est abonné à tous les topics de poubelles.
4. **Contrôle.** Python vérifie le message: format correct, poubelle connue, distance plausible. Un message cassé est ignoré, pas planté.
5. **Calcul.** La distance devient un pourcentage de remplissage (voir [partie 5](#5-les-calculs-expliqués-simplement)).
6. **Mémoire.** Chaque mesure est enregistrée. Sans historique, impossible de prévoir.
7. **Décision.** Python classe la poubelle: normale, à surveiller, à collecter, critique. Il calcule aussi dans combien d'heures elle sera pleine.
8. **Affichage.** Le navigateur demande les données toutes les 2,5 secondes et met la carte à jour.
9. **Tournée.** Quand tu cliques sur « Planifier », Python choisit les poubelles à vider et calcule l'ordre de passage du camion.

**Le lien avec le Big Data.** Les 3 V:
- **Volume**: des milliers de capteurs envoyant des mesures toutes les quelques minutes, c'est des millions de lignes par mois.
- **Vitesse**: les messages arrivent en continu, on réagit en quelques secondes.
- **Variété**: distances, tensions de batterie, positions GPS, horodatages, états.

---

## 5. Les calculs expliqués simplement

### Du centimètre au pourcentage

On connaît la hauteur intérieure de la poubelle (`height_cm`). On sait aussi que les déchets ne montent jamais tout contre le couvercle: on garde 15 cm de marge (`full_cm`).

```
remplissage = (hauteur − distance mesurée) ÷ (hauteur − 15) × 100
```

Exemple: poubelle de 125 cm, sonar qui mesure 70 cm. `(125 − 70) ÷ (125 − 15) = 50 %`.

### Le filtre contre les mesures folles

Un sac qui bouge ou une mouche devant le capteur peut donner une distance absurde. Python garde les **3 dernières** mesures et prend la **médiane** (celle du milieu). Exemple: 60, 12, 61 devient 60. Le 12 est ignoré.

### La prévision « plein dans X heures »

On trace une droite à travers les mesures de remplissage dans le temps (**régression linéaire**). La pente donne la vitesse de remplissage. On en déduit le temps restant avant 100 %.

Si le remplissage chute brutalement de plus de 25 points, c'est que le camion est passé: on oublie tout ce qui précède et on repart de zéro. Il faut au moins 5 mesures pour faire une prévision.

### Les états d'une poubelle

| État | Condition |
|---|---|
| Normal | Moins de 50 % |
| À surveiller | Entre 50 % et le seuil de collecte |
| À collecter | Au moins 75 %, ou pleine dans moins de 8 heures |
| Critique | Au moins 90 % |
| Hors ligne | Aucun message depuis plus de 120 secondes |
| Aucune mesure | Rien reçu depuis le démarrage |

Les valeurs se changent dans `src/smartwaste/config.py`.

### La tournée du camion

Trouver le meilleur ordre de passage est un problème célèbre (*le voyageur de commerce*). Tester tous les ordres est impossible dès qu'il y a beaucoup d'arrêts. On utilise donc deux astuces:

1. **Plus proche voisin**: depuis le dépôt, on va toujours à la poubelle la plus proche, puis à la plus proche de celle-là, etc. Rapide, mais pas optimal.
2. **2-opt**: on prend deux portions du trajet et on les inverse si ça raccourcit le total. On répète tant que ça améliore. Cela supprime les croisements inutiles.

Ensuite, si le camion est plein (4 000 litres par défaut), on coupe le trajet en plusieurs tournées, chacune repartant du dépôt.

La distance est calculée à vol d'oiseau, multipliée par 1,3 pour tenir compte des routes qui ne sont pas droites. C'est une approximation.

### Le pourcentage d'économie

On le compare à une **tournée fixe** qui passerait par *toutes* les poubelles, pleines ou non, comme le font de nombreuses villes aujourd'hui. Le gain montre l'intérêt des capteurs: on ne se déplace que pour ce qui est utile, donc moins de carburant, de temps et d'émissions.

---

## 6. Lire l'écran

| Élément | Signification |
|---|---|
| **Pastille en haut à gauche** | « Mode démo » (données inventées), « En direct » (capteurs réels connectés), « Broker hors ligne » (problème de connexion MQTT) |
| **Gros chiffre** | Nombre de poubelles à vider |
| **Barre colorée** | Répartition des états. Chaque couleur est un état |
| **Boutons en haut à droite** | Étiquettes (noms de rues et lieux), Orbite (la caméra tourne seule après 22 secondes d'inactivité), Vue du dessus |
| **Bandeau « Capteur, MQTT, Python, Carte »** | Un point lumineux le traverse à chaque message reçu. Il illustre la chaîne de données pendant l'exposé |
| **Poubelles sur la carte** | Le niveau coloré dans la capsule montre son remplissage. Le cercle posé au sol émet des ondes, plus rapides quand la poubelle est critique. Un faisceau rouge s'élève des poubelles critiques. Un flash signale un nouveau message |
| **Courbe miniature de chaque ligne** | Les 40 dernières mesures de la poubelle |
| **Bande du bas** | Coordonnées sous la souris, zoom, inclinaison, cap |
| **Messages reçus** (en bas à droite) | Les derniers messages arrivés, en direct |
| **Panneau de droite** | Détail d'une poubelle: jauge, courbe, prévision, batterie. Ligne pointillée de la courbe: seuil de 75 % |
| **Tournée** | Les cercles numérotés donnent l'ordre de passage. Le carré bleu est le camion. Le carré noir est le dépôt |

Raccourcis: `Échap` ferme le panneau de droite. Clic droit maintenu + glisser tourne et incline la carte. Les chiffres du panneau sont des compteurs à rouleaux.

---

## 7. Brancher les vrais capteurs ESP32

Un membre du groupe développe la partie ESP32. Pour que ses capteurs fonctionnent avec ce logiciel, il suffit qu'ils respectent le contrat décrit dans [`docs/mqtt-contract.md`](docs/mqtt-contract.md):

```
Topic   : smartwaste/bins/<bin_id>/telemetry
Contenu : {"distance_cm": 63.2, "battery_v": 3.91}
```

### Lancer en mode réel

Il faut un broker MQTT. Le plus simple est Docker (<https://www.docker.com/products/docker-desktop/>):

```bat
docker compose up -d mosquitto
python -m smartwaste live
```

Sans Docker, installe Mosquitto (<https://mosquitto.org/download/>) puis lance-le avec la configuration du projet:

```bat
"C:\Program Files\mosquitto\mosquitto.exe" -c mosquitto\mosquitto.conf -v
```

Pour tester sans matériel (broker lancé), ouvre un deuxième terminal:

```bat
.venv\Scripts\activate.bat
python -m smartwaste.simulator
```

### Ajouter une poubelle

Ouvre `data/bins.json` et ajoute un bloc:

```json
{"id": "lome-013", "name": "Nom du lieu", "lat": 6.15, "lon": 1.22, "volume_l": 660, "height_cm": 125}
```

L'`id` doit être identique à celui que l'ESP32 met dans le topic. Relance ensuite le logiciel.

Les positions actuelles sont indicatives. Remplacez-les par les vrais emplacements.

---

## 8. Travailler à plusieurs avec GitHub

GitHub est un dossier partagé sur internet qui garde **toutes les versions** du projet. Chacun travaille sur sa copie, puis envoie ses modifications. Rien n'est jamais perdu.

### Une seule fois

1. Crée un compte sur <https://github.com>.
2. Installe Git: <https://git-scm.com/download/win>.
3. Donne ton nom d'utilisateur GitHub au propriétaire du dépôt, qui t'ajoute dans **Settings, Collaborators, Add people**. Tu reçois un mail d'invitation à accepter.
4. Récupère le projet:

```bat
git clone https://github.com/obedelom17/kokolita.git
cd kokolita
```

### À chaque session de travail

```bat
git pull
```
Récupère le travail des autres. **Toujours en premier.**

```bat
git switch -c ma-modification
```
Crée ta propre branche. Tu travailles sans gêner les autres.

Modifie les fichiers. Puis:

```bat
git add .
git commit -m "Explique en une phrase ce que tu as changé"
git push -u origin ma-modification
```

Sur GitHub, clique sur le bouton vert **Compare & pull request**. Un camarade relit, puis clique sur **Merge**.

### Règles simples

- Une modification = une branche = une phrase claire dans le message.
- Ne jamais travailler directement sur `main`.
- Lancer `pytest` avant d'envoyer (voir ci-dessous).
- En cas de « conflit »: deux personnes ont modifié la même ligne. Git marque les deux versions dans le fichier. Garde la bonne, supprime les marques `<<<<<<<`, `=======`, `>>>>>>>`, puis `git add .` et `git commit`.

### Lancer les tests

```bat
.venv\Scripts\activate.bat
pip install -e ".[dev]"
pytest
```

20 tests vérifient les calculs, la validation des messages et l'API. Ils doivent tous passer.

---

## 9. Où se trouve quoi dans le projet

```
kokolita/
├── start-demo.bat          Double-clic: lance la démo (Windows)
├── start-demo.sh           Idem pour Mac et Linux
├── README.md               Ce document
├── data/
│   └── bins.json           Les poubelles et le dépôt (noms, positions, tailles)
├── docs/
│   └── mqtt-contract.md    Format des messages, pour le membre ESP32
├── src/smartwaste/
│   ├── __main__.py         Commande « python -m smartwaste demo|live »
│   ├── config.py           Réglages: seuils, capacité du camion, broker
│   ├── collector.py        Reçoit, valide et interprète les messages MQTT
│   ├── estimator.py        Distance en %, filtre, prévision de saturation
│   ├── store.py            Historique dans SQLite
│   ├── routing.py          Calcul des tournées
│   ├── api.py              Serveur web: les adresses /api/...
│   └── simulator.py        Faux capteurs
├── web/
│   ├── index.html          Structure de la page
│   ├── style.css           Apparence et animations
│   └── app.js              Carte, panneaux, tournée animée
├── tests/                  Tests automatiques
├── mosquitto/              Réglages du broker
└── docker-compose.yml      Lance le broker avec Docker
```

Pour modifier l'apparence: `web/style.css`. Pour les seuils: `src/smartwaste/config.py`. Pour les poubelles: `data/bins.json`.

Les adresses de l'API, testables dans le navigateur pendant que le logiciel tourne:

| Adresse | Donne |
|---|---|
| `/api/bins` | L'état de toutes les poubelles |
| `/api/bins/lome-001/history` | L'historique d'une poubelle |
| `/api/route?threshold=75` | Les tournées pour les poubelles au-dessus de 75 % |
| `/api/feed` | Les derniers messages reçus |
| `/docs` | Documentation interactive générée automatiquement |

---

## 10. Questions probables à l'oral

**Pourquoi mesurer par ultrason et pas avec une balance ?**
Le sonar est peu coûteux, simple à installer sous un couvercle, et ne s'use pas par contact avec les déchets. Une balance mesure le poids, pas le volume: un sac de plastique est plein mais léger.

**Pourquoi MQTT et pas HTTP ?**
MQTT envoie des messages minuscules, garde une connexion légère, et gère les coupures de réseau. Pour un capteur sur batterie, chaque octet économisé prolonge l'autonomie.

**Que se passe-t-il si le réseau est coupé ?**
Le logiciel marque la poubelle « hors ligne » après 120 secondes. Elle n'est plus comptée comme fiable. Dès le retour du réseau, le capteur reprend.

**Que fait-on d'une mesure absurde ?**
Hors plage: rejetée. Dans la plage mais isolée: neutralisée par le filtre médian.

**Comment passer à toute la ville ?**
Changer SQLite pour une base de séries temporelles, utiliser un broker en grappe, et un moteur de routage réel (OSRM) à la place de la distance à vol d'oiseau.

**Où est la protection de la vie privée ?**
Les capteurs ne collectent aucune donnée sur les personnes, seulement des distances. En production: authentification MQTT et chiffrement TLS.

**Quel est le gain réel ?**
Le pourcentage affiché compare une tournée basée sur les mesures à une tournée fixe. Il dépend des données. Avec le simulateur, il est de l'ordre de 30 à 45 %. Ce chiffre ne remplace pas une mesure terrain.

---

## 11. Limites connues

- Les positions des poubelles et du dépôt sont indicatives.
- Les distances de tournée sont des estimations (vol d'oiseau multiplié par 1,3). Le tracé sur la carte relie les arrêts en ligne droite, pas par les rues.
- La prévision est linéaire: elle ne devine pas les pics (marchés, fêtes).
- Mosquitto est configuré sans mot de passe, pour le développement seulement.
- Le fond de carte demande internet. L'imagerie Esri est gratuite pour un usage non commercial avec mention de la source (affichée en bas à droite). Résolution variable selon les quartiers.
- Les données du mode démo sont inventées.

---

## Petit lexique

| Mot | Sens |
|---|---|
| **IoT** | Internet des objets: des objets du quotidien reliés à internet |
| **ESP32** | Petite carte électronique programmable avec Wi-Fi |
| **MQTT** | Protocole de messages légers entre objets connectés |
| **Broker** | Le serveur qui reçoit les messages et les redistribue |
| **Topic** | L'« adresse » d'un message MQTT |
| **API** | Les adresses web par lesquelles le navigateur demande des données au logiciel |
| **Médiane** | La valeur du milieu d'une liste triée |
| **Régression linéaire** | Tracer la droite qui passe au plus près d'une série de points |
| **Smart city** | Ville qui utilise des capteurs et des données pour mieux gérer ses services |
| **Branche** | Copie de travail du projet dans Git, pour modifier sans risque |
| **Pull request** | Demande de fusion d'une branche dans le projet principal, relue par un camarade |
