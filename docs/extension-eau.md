# Extension eau (conception, non codée)
Même capteur, même firmware, même topic `smartwaste/bins/<id>/telemetry`.
- **Caniveau ou canal** : capteur ultrason au-dessus de l'eau. `height_cm` = distance capteur → fond. Une distance qui diminue signifie un niveau qui monte. Le pourcentage « rempli » devient un risque de débordement.
- **Citerne ou château d'eau** : même principe. Alerte de niveau bas.
- **À coder** : un champ `kind` (`waste` ou `water`) dans `data/bins.json` ; exclure `water` de la planification des tournées ; pastille bleue ; alerte « risque d'inondation » ; seuils propres à l'eau.
- **Intérêt pour l'exposé** : couvre « gestion des déchets et de l'eau » (plan II.B) avec le même matériel.
