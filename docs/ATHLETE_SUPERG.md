# Observer le skieur de Super-G à Cortina

> Archive. Ce modèle a été retiré du jeu. Le skieur actuel : [SKIEUR.md](SKIEUR.md).

Le dossard 27 dispute le Super-G de Cortina sur le tracé de 42 portes, depuis le départ télévisé jusqu’à la cellule d’arrivée. Les deux fichiers Blender restent dans le dépôt et seuls les assets de jeu entrent dans la compilation web.

## Jouer et inspecter

[Ouvrir l’inspection dans le jeu](https://raphtd38-oss.github.io/alpine-ski-pro/?anatomie=1) · [Comparer les poses](references/athlete-superg/README.md) · [Voir le cadrage en course](references/course-cortina/README.md)

Lancer `npm ci`, puis `npm run dev`. Ouvrir `/?anatomie=1` et toucher **Prendre le départ**. Ouvrir **Analyse du skieur** pour tourner autour du coureur, régler la hauteur et la distance, ou superposer le squelette. Le trait orange représente la réaction normale de la neige et la croix rose situe le centre de masse corporel estimé. L’option **Pilote d’essai** fait parcourir le tracé avec les mêmes commandes que le joueur. Les essais en mode anatomie sont exclus des records.

Le sélecteur **Lecture** donne accès au quart de vitesse et à l’arrêt. **Un pas** avance le simulateur de 1/120 s. **Enregistrer CSV**, puis **Exporter CSV**, livre les mesures de course. Les angles de genou sont calculés sur les trois articulations rendues. Les angles des colliers sont relatifs à leur position de montage. La différence maximale de longueur des os est indiquée en millimètres. `?racer=seamless` permet d’examiner le maillage d’origine. `?racer=classic` charge le modèle historique.

## Contenu de production

| Fichier | Contenu |
|---|---|
| [Anatomie-de-reference.blend](../artwork/athlete/Anatomie-de-reference.blend) | Atlas anatomique adulte en mètres, organisé par collections et identifiants FMA et BodyParts3D. Il contient 203 éléments osseux, 323 éléments musculaires, 6 tendineux, 8 ligamentaires et 37 cartilagineux. Une surface référencée par plusieurs concepts est comptée une seule fois. |
| [Skieur-Super-G.blend](../artwork/athlete/Skieur-Super-G.blend) | Athlète équipé, matériaux, actions, clés de forme et contrôles de pieds et de mains. La propriété `IK` de l’armature mélange les chaînes de deux segments et la pose FK. Les cibles et les repères de flexion des coudes et des genoux sont éditables. |
| [Modèle détaillé](../public/assets/racer/athlete-full.glb) et [modèle mobile](../public/assets/racer/athlete-mobile.glb) | Squelette jouable à 25 articulations, deux colliers mobiles, combinaison, dossard, tête, yeux, masque, casque, skis et bâtons. Les cartes de matériau sont embarquées dans les GLB. Le numéro du dossard est imprimé dans le jeu sur le vêtement ajusté à la peau du torse. |
| [Mouvements échantillonnés](../artwork/athlete/mouvements.json.gz) | 12 séquences supplémentaires, 835 poses prélevées dans PlayCanvas à 30 Hz et 9 animations héritées. Le fichier conserve les transformations et les poids des clés de forme. |
| [Construction des GLB](../scripts/athlete/build_racer.py), [scènes Blender](../scripts/athlete/authoring.py) et [capture des actions](../scripts/athlete/bake-motion.mjs) | Construction reproductible à partir des modèles d’origine et du maillage MakeHuman vérifié par SHA-256. L’exporteur de mouvement vérifie les 42 portes avant d’écrire son archive. |
| [Contrôleur de course](../src/render/superg-race-pose-director.ts), [posture](../src/render/superg-human-reconstruction.ts), [effort musculaire](../src/render/racer-physiology.ts) et [inspection](../src/render/athlete-inspection.ts) | Rendu temps réel du joueur, des appuis et des mains, adaptation au relief et regard vers la prochaine porte. |

Les douze séquences couvrent l’attente et la respiration, les flexions et les épaules, la préparation des appuis, la poussée au portillon, les deux côtés de virage, le changement de carres, la position de vitesse, la compression, l’envol, la réception et la cellule d’arrivée. À chaque image de jeu, le contrôleur utilise les contacts, la télémétrie et la pose interpolée de la course. Dans Blender, la bibliothèque permet aussi de lire les séquences indépendamment.

## Références et décisions de mouvement

La photo en virage fournie par le propriétaire montre les jambes à des niveaux de flexion différents et le haut du corps dissocié. La vue de face en recherche de vitesse montre les poignets rapprochés sous le regard. Dans le jeu, l’appui extérieur modifie le déplacement latéral du bassin. La jambe intérieure peut fléchir davantage pendant que le tronc et la tête se stabilisent. Le jeu mesure la longueur des segments après application des rotations. Le solveur ajuste la position atteignable du bassin et garde les pieds attachés à leurs fixations.

Les travaux sur le ski alpin d’élite ont servi à distinguer les contraintes de virage, de réception et de recherche de vitesse. Les constantes du jeu restent des réglages de simulation. [Mesures sur 29 descentes de Super-G](https://pubmed.ncbi.nlm.nih.gov/33345047/) · [Position aérodynamique en ski alpin](https://pubmed.ncbi.nlm.nih.gov/33684652/) · [Saut et réception](https://pubmed.ncbi.nlm.nih.gov/25123506/) · [Forces transmises par la chaussure](https://pubmed.ncbi.nlm.nih.gov/1517256/)

Les groupes musculaires suivent les forces normales par ski et les angles de genou. La montée et la baisse d’activation utilisent deux durées de réponse. La fatigue, la respiration et l’anticipation de la courbure du terrain pilotent des corrections de quelques millimètres dans le vêtement. Le centre de masse affiché utilise des masses segmentaires rapportées dans la littérature. L’atlas de référence reste indépendant du calcul temps réel. [Anthropométrie de De Leva](https://pubmed.ncbi.nlm.nih.gov/8872282/) · [Modèle musculosquelettique de Rajagopal](https://pmc.ncbi.nlm.nih.gov/articles/PMC5507211/)

À Cortina, les vues d’arrivée de Marco Odermatt et d’Aleksander Aamodt Kilde ont servi de références de tenue et d’attitude. Le flux vidéo intégral de RSI était géorestreint. Pour analyser le mouvement, la séquence 14 du Super-G masculin d’Almaty 2017 a été examinée sur 11,6 s à 25 images/s, de face et de côté. Les 12 images annotées ont été mesurées à la résolution de leur recadrage. À 4,48 s, les flexions projetées valent 2,9° à droite et 68,1° à gauche. À 10,48 s, l’asymétrie s’inverse. L’angle apparent dépend de la perspective et de l’occultation. Les mesures du jeu sont tridimensionnelles. [RSI, Cortina](https://www.rsi.ch/sport/sci-alpino/Odermatt-torna-e-vince-un-altro-super-G--1809517.html) · [EPFL Ski2DPose](https://www.epfl.ch/labs/cvlab/data/ski-2dpose-dataset/) · [Douze mesures et occultations](references/athlete-superg/reperes-video.json)

## Vérification et limites de cette version

La descente automatique a passé les 42 portes, avec collisions de piquets, portillon et cellule d’arrivée actifs. Le tour d’essai a duré 179,86 s. Le freinage conservateur du pilote rend le mouvement observable. Le chrono est celui du simulateur. Les tests de pose exercent 0, 20, 50, 80, 100, 120 et 140 km/h avec des changements d’appui et des cas d’envol ou de réception. Ils mesurent les os du personnage affiché et l’erreur de cible aux chevilles et aux poignées des bâtons.

Les limites du collier (−5° à +9° autour de la pose de montage) sont un choix de production. Les dimensions et le rayon physiques de l’équipement de jeu restent 2,05 m et 36 m. Une homologation par catégorie exigerait des paramètres et une validation propres à l’équipement. [Spécifications FIS 2026/27](https://assets.fis-ski.com/f/252177/x/509846f40d/specifications_for_alpine_competition_equipment_19-11-2026.pdf)

Le visage comporte deux clés d’expression, les yeux et des paupières. Les détails cutanés de gros plan, les dents et le contrôle indépendant des doigts restent à développer. L’atlas documente les structures disponibles. L’activation des groupes musculaires est une approximation fonctionnelle. Une simulation muscle–tendon individuelle, cinq niveaux de détail, une transition vers un ragdoll articulé et la totalité des gestes demandés restent à réaliser. La comparaison sur une même course de Coupe du monde avec reconstruction 3D calibrée et la mesure des 60 FPS sur appareils physiques restent ouvertes.

## Reproduire les exports

Depuis la racine du dépôt, avec Python 3, NumPy et Blender 4.3 ou ultérieur :

```sh
python scripts/athlete/build_racer.py --cache /tmp/alpine-athlete
blender -b --python scripts/athlete/authoring.py
```

Pour régénérer l’atlas, fournir à `blender -b --python scripts/athlete/authoring.py -- DOSSIER` l’archive officielle `isa_BP3D_4.0_obj_99.zip` et le tableau `isa_element_parts.txt`. Pour ressaisir les mouvements, démarrer Vite et lancer `CHROMIUM_PATH=/usr/bin/chromium node scripts/athlete/bake-motion.mjs`, puis reconstruire les GLB. Les deux sources Blender servent à l’édition hors ligne. [Origines et licences](ASSETS.md)
