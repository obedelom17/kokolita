# Comment fonctionne la démo (à expliquer pendant l'exposé)

La démo reproduit la vraie vie, sans matériel. Tout suit une **horloge simulée** affichée en haut (heure de Lomé).
Le sélecteur règle la vitesse : « 1 s = 2 min » par défaut.

## Le cycle, étape par étape
1. **Les bacs se remplissent.** Chaque bac a son rythme (1 à 3 % par heure, plus vite aux heures de pointe du matin et du soir). Il ne se vide jamais seul. À 100 %, il déborde.
2. **Le capteur mesure.** Un ESP32 mesure la distance jusqu'aux déchets et publie en MQTT. Le serveur Python convertit en pourcentage.
3. **Le système signale.** Quand un bac atteint le seuil (75 % par défaut), une notification apparaît : « X atteint 75 % : à collecter ».
4. **L'agent décide.** « Proposer la tournée » montre l'itinéraire optimisé sans rien lancer. « Envoyer les camions » lance la mission.
5. **Les camions roulent.** Chaque camion suit son itinéraire à 24 km/h : dépôt, bacs à collecter, décharge, dépôt.
6. **Le bac n'est vidé qu'au passage du camion.** Après 4 minutes de collecte, le bac repart à près de 0 %. La charge du camion augmente.
7. **Déchargement.** Le camion va à la décharge (15 minutes), dépose sa charge, puis rentre au dépôt.
8. **Boucle.** Les bacs recommencent à se remplir. L'agent suit tout dans le panneau « Camions en tournée ».

## Hypothèses (modifiables dans `config.py`)
Vitesse 24 km/h, 4 min par bac, 15 min de déchargement, détour routier ×1,3 sans carte routière.
La position de la décharge est indicative (`landfill_lat`, `landfill_lon`).
Mode réel : même cycle, mais les niveaux viennent des capteurs et l'horloge est réelle.
