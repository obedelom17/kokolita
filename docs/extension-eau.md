# Extension eau (codée)
Même capteur, même firmware, même topic `smartwaste/bins/<id>/telemetry`.
- **Caniveau ou canal** : capteur ultrason au-dessus de l'eau. `height_cm` = distance capteur → fond. Une distance qui diminue signifie un niveau qui monte. Le pourcentage « rempli » devient un risque de débordement.
- **Citerne ou château d'eau** : même principe. Alerte de niveau bas.
- **Codé** : champ `kind` (`waste` ou `water`) dans `data/bins.json`. Un capteur `water` est exclu des tournées et du compteur « bacs à collecter », a une pastille bleue et une alerte « risque de débordement ». Deux capteurs de démonstration : `eau-001`, `eau-002` (positions indicatives).
- **Limites** : seuils identiques aux bacs ; la légende de statuts compte aussi les capteurs d eau ; pas de pluviométrie.
- **Intérêt pour l'exposé** : couvre « gestion des déchets et de l'eau » (plan II.B) avec le même matériel.
