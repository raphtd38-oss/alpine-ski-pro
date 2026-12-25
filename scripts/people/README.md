# Atelier des personnes

Ces scripts fabriquent le public, les officiels et l'équipe du coureur. Ils ne tournent pas dans la CI : les fichiers finaux
sont `public/assets/people/people.glb` et `public/assets/people/people-motion.bin`.

```bash
PYTHON=python3 scripts/people/build.sh /tmp/personnes
```

Il faut 6 Go de disque, 12 Go de mémoire et environ une demi-heure sur quatre cœurs. Paquets Python utilisés : bpy 5.3.1,
open3d 0.20.0, numba 0.68.1, numpy 2.5.5, scipy 1.18.1, pillow 13.0.0, scikit-image 0.26.0, xatlas 0.0.11,
meshoptimizer 0.2.30a0.

| Étape | Scripts |
| --- | --- |
| Télécharger les modèles et les mouvements (Microsoft Rocketbox, licence MIT) | `fetch.sh` |
| Les convertir en tableaux | `rigs.py` (modèles), `clips.py` (mouvements), dans Blender |
| Dire qui existe, ce qu'il porte, tient et fait | `cast.py` |
| Mettre un corps dans une posture | `pose.py` |
| Couper les vêtements, les enfiler | `field.py`, `meshcut.py`, `wear.py`, `cloth.py`, `dress.py` |
| Bottes, gants, lunettes, bonnets, objets | `gear.py`, `hat.py`, `props.py` |
| Coutures, fermetures, matelassage, maille, mots | `paint.py`, `finish.py` |
| Quatre versions légères et leurs images | `bake.py`, appelé par `make.py` |
| Couper les gestes en boucles | `moves.py`, `gestures.py` |
| Écrire les fichiers du jeu | `pack.py` |
| Regarder le résultat dans l'atelier | `look.py`, puis `view.py` (Blender, avec `cy.py`) |

Refaire une seule personne, dans le dossier de travail :

```bash
cd /tmp/personnes && PEOPLE_WORK=$PWD python3 ~/alpine-ski-pro/scripts/people/make.py coach
```

Les vêtements déjà simulés sont gardés dans `out/` : ils sont refaits seulement si la coupe, la posture ou le code de
simulation changent.

Explications, mesures et limites : [docs/PERSONNES.md](../../docs/PERSONNES.md).
