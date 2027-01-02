# Atelier de l'arrivée

Ces scripts fabriquent tout ce qui entoure la ligne d'arrivée : tribunes, échafaudages, arche, écran géant, tentes et leur
mobilier, cabine de chronométrage, tour des caméras, caméra et trépied des cadreurs, coin du meilleur temps. Ils ne tournent pas dans la CI : le fichier final est
`public/assets/finish/arena.glb`.

```bash
PYTHON=python3 scripts/finish/build.sh /tmp/arrivee
```

Il faut environ dix minutes sur quatre cœurs. Les paquets Python sont ceux de [l'atelier des personnes](../people/README.md),
dont Blender (`bpy`). Aucun fichier extérieur n'est utilisé.

| Étape | Scripts |
| --- | --- |
| Formes : planches, profilés, poutres en treillis, toiles | `shapes.py`, avec `scripts/start/solid.py` |
| Bâches lacées, parois, toit et rideaux d'une tente : tissus simulés | `webs.py`, avec `scripts/people/cloth.py` |
| Matières, usure, neige apportée par les semelles | `stands.py` (`trodden`), avec `scripts/start/coat.py` |
| Tribunes, échafaudage, arche, écran géant | `stands.py` |
| Tentes et mobilier | `tents.py` |
| Cabine, tour des caméras, caméra et trépied des cadreurs, coin du meilleur temps, montants de la ligne | `cabins.py` |
| Arêtes arrondies et lumière rebondie : Cycles, le moteur de rendu de Blender | `scripts/blender/lamp.py` |
| Alléger, déplier et peindre tout sur une seule feuille | `scripts/start/sheet.py` |
| Écrire le fichier du jeu, chaque pièce une fois avec la place de ses copies | `build.py`, avec `scripts/start/glb.py` |

Un tissu déjà simulé est gardé dans le dossier de travail : il est refait seulement si sa coupe ou le code de simulation
change. `SPP=48` demande moins de rayons à Cycles, pour un essai deux fois plus court. `python3 build.py out --write` réécrit le
fichier du jeu sans refaire la lumière.

Explications, mesures et limites : [docs/ARRIVEE.md](../../docs/ARRIVEE.md) et [docs/TELEVISION.md](../../docs/TELEVISION.md).
