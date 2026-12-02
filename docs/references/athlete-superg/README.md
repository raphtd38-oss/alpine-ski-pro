# Le coureur dans le jeu de Cortina

Les paires ci-dessous proviennent du même moteur PlayCanvas, au même endroit sur la piste, avec la même résolution, la même lumière et les mêmes réglages de caméra. Chaque paire utilise les mêmes valeurs de vitesse, d’accélération, d’angle de carre et de pression par ski. Le numéro 27 suit la surface du torse et la visière laisse voir le bas du visage. La caméra de profil montre les deux jambes, les fixations et les bâtons.

| Vue | Maillage de la version d’origine | Nouveau skieur de la branche |
|---|---|---|
| Visage à l’arrêt | ![Visage avant](visage-avant.jpg) | ![Visage après](visage-apres.jpg) |
| Virage à 105 km/h | ![Virage avant](virage-avant.jpg) | ![Virage après](virage-apres.jpg) |

[Virage de profil](profil.jpg) · [Superposition du squelette et des charges](appuis.jpg) · [Recherche de vitesse](vitesse.jpg) · [Envol](vol.jpg)

Sur le virage montré, les genoux du modèle affichent environ 62,5° et 25,2° de flexion. En inversant les appuis, le genou le plus fléchi change de côté. Les six images sont des poses de contrôle reproductibles. Le tour de 42 portes décrit dans la documentation est une course distincte jouée dans le simulateur.

Le jeu compilé a également été ouvert avec les commandes tactiles de Chromium aux formats 390 × 844 et 844 × 390. Le bouton de départ, le pilote d’essai, le squelette, le ralenti et l’avance d’un pas ont été activés dans l’interface. Le test physique sur iPhone et Safari reste ouvert. [Portrait](telephone-portrait.jpg) · [Paysage](telephone-paysage.jpg) · [Lectures de l’interface](telephone.json)

Les rapports Khronos relèvent zéro erreur dans les deux GLB et neuf avertissements de tangentes générées au chargement pour les surfaces avec normal map. [Mesures des poses et inventaire GLB](mesures.json) · [12 mesures sur vidéo de Super-G](reperes-video.json) · [Documentation et sources Blender](../../ATHLETE_SUPERG.md)

## Revoir la descente complète

Le pilote a activé le portillon à 0,604 s, franchi les 42 portes et déclenché la cellule d’arrivée à 179,860 s. Le jeu a fourni 5 396 échantillons pour le replay. La lecture à demi-vitesse a été vérifiée dans le navigateur, puis arrêtée au même instant, à 82,725 s, pour comparer les caméras en conservant la position du coureur.

![Télévision, poursuite, rapprochée, subjective, frontale, latérale et arrière au même instant du replay](revue-cameras.jpg)

[Télévision](camera-television.jpg) · [Poursuite](camera-poursuite.jpg) · [Rapprochée](camera-rapprochee.jpg) · [Subjective](camera-subjective.jpg) · [Frontale](camera-frontale.jpg) · [Latérale](camera-laterale.jpg) · [Arrière](camera-arriere.jpg) · [Télémétrie de course et positions des sept caméras](tour-cameras.json)
