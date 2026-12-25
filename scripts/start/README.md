# Atelier de la cabane de départ

Ces scripts fabriquent les objets du départ : portillon, table de chronométrage, râtelier, banc, vestes, sacs, extincteur,
caméra de toit, bâtons, casque et fixations. Ils fabriquent aussi les matelas de protection du départ et de l'arrivée. Ils ne
tournent pas dans la CI : les fichiers finals sont `public/assets/start/hut.glb` et `public/assets/start/mats.glb`.

```bash
PYTHON=python3 scripts/start/build.sh /tmp/cabane /tmp/coureur
```

Le premier dossier est celui de travail. Le second est celui de l'atelier du coureur (`scripts/racer/build.sh`), d'où viennent
le casque, le masque, la fixation et la poignée des bâtons. Il faut environ six minutes sur quatre cœurs. Les paquets Python
sont ceux de [l'atelier des personnes](../people/README.md).

| Étape | Scripts |
| --- | --- |
| Formes dures : boîtes, tubes, plaques, pièces tournées | `solid.py` |
| Matières : acier, peinture, plastique, bois, papier, neige, mots | `coat.py` |
| Modeler chaque objet, à sa place dans la cabane | `hut.py` |
| Vestes accrochées, sacs, housse de la table : tissus simulés | `cloths.py`, avec la simulation de `scripts/people` |
| Alléger, déplier et peindre tout sur une seule feuille | `sheet.py`, avec `scripts/people/bake.py` |
| Écrire le fichier du jeu | `build.py`, avec `glb.py` |
| Matelas : housse simulée sur la mousse, coutures, sangles, usure, fichier du jeu | `mats.py`, avec `glb.py` |
| Regarder un objet dans l'atelier (Blender) | `show.py` |

Un tissu déjà simulé est gardé dans le dossier de travail : il est refait seulement si sa coupe ou le code de simulation
change. `RAYS=48` calcule l'ombre avec moins de rayons, pour un essai rapide.

Explications, mesures et limites : [docs/CABANE_DEPART.md](../../docs/CABANE_DEPART.md) pour la cabane,
[docs/MATELAS.md](../../docs/MATELAS.md) pour les matelas.
