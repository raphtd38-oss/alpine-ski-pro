# Atelier de la forêt

Ces scripts fabriquent les arbres du jeu. Ils ne tournent pas dans la CI : les fichiers finaux sont
`public/assets/forest/forest.glb` et `src/render/forest/trees.json`.

- `wood.py` : bois, aiguilles et neige d'un rameau, en triangles.
- `branch.py` : les sept branches (épicéa, pin cembro, mélèze), vues de dessus, de dessous et de côté.
- `tree.py` : les dix arbres, leur lumière intérieure, leurs images lointaines, le fichier final.
- `build.sh` : tout refaire (environ trois minutes, 4 Go de mémoire).

Mode d'emploi, mesures et sources : [docs/FORET.md](../../docs/FORET.md).
