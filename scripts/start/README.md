# Atelier de la cabane de départ

Ces scripts fabriquent les objets du départ : portillon, table de chronométrage, râtelier, banc, vestes, sacs, extincteur,
caméra de toit, bâtons, casque et fixations. Ils ne tournent pas dans la CI : le fichier final est
`public/assets/start/hut.glb`.

```bash
PYTHON=python3 scripts/start/build.sh /tmp/cabane /tmp/coureur
```

Le premier dossier est celui de travail. Le second est celui de l'atelier du coureur (`scripts/racer/build.sh`), d'où viennent
le casque, le masque, la fixation et la poignée des bâtons. Il faut environ cinq minutes sur quatre cœurs. Les paquets Python
sont ceux de [l'atelier des personnes](../people/README.md).

| Étape | Scripts |
| --- | --- |
| Formes dures : boîtes, tubes, plaques, pièces tournées | `solid.py` |
| Matières : acier, peinture, plastique, bois, papier, neige, mots | `coat.py` |
| Modeler chaque objet, à sa place dans la cabane | `hut.py` |
| Vestes accrochées, sacs, housse de la table : tissus simulés | `cloths.py`, avec la simulation de `scripts/people` |
| Alléger, déplier et peindre tout sur une seule feuille | `sheet.py`, avec `scripts/people/bake.py` |
| Écrire le fichier du jeu | `build.py` |
| Regarder un objet dans l'atelier (Blender) | `show.py` |

Un tissu déjà simulé est gardé dans le dossier de travail : il est refait seulement si sa coupe ou le code de simulation
change. `RAYS=48` calcule l'ombre avec moins de rayons, pour un essai rapide.

Explications, mesures et limites : [docs/CABANE_DEPART.md](../../docs/CABANE_DEPART.md).
