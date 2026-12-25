# Veneto LiDAR — expérimentation v1 (PR #66)

Cette page archive le fonctionnement de la PR nº 66. Sur la branche de développement actuelle, Git contient les six dalles, le terrain distribué et les données de l’axe. La commande de reproduction hors ligne et les licences figurent dans la [référence terrain](CORTINA_TERRAIN_REFERENCE.md).

**Ne pas publier**. Le jeu par défaut reste celui de la PR #66. L'expérience est activée exclusivement avec `?terrain=veneto`; si l'actif est absent ou invalide, le démarrage échoue explicitement, sans revenir au profil inventé.

## Préparer puis essayer

Dépendances : Python 3, GDAL CLI, curl, numpy, rasterio, pyproj, Node et npm.

```sh
git fetch origin test/cortina-veneto-lidar-v1
git switch --create cortina-veneto-local origin/test/cortina-veneto-lidar-v1
python3 tools/terrain/prepare-cortina-veneto.py /tmp/cortina-veneto-5m.tif
python3 tools/terrain/export-cortina-veneto.py /tmp/cortina-veneto-5m.tif
npm ci
npm run assets:alpine
npm run dev
```

Ouvrir http://localhost:5173/?terrain=veneto&quality=low&renderer=webgl2. Pour une copie hors ligne, l'assemblage accepte `--archives` (six ZIP originaux) et l'export accepte `--osm-dir` (les deux réponses XML OSM full) ou un LineString EPSG:7795 explicitement vérifié avec `--route`. Les fichiers générés ne sont pas inclus dans le commit.

```sh
npx vitest run tests/veneto-terrain.test.ts
npm run build
npx playwright install chromium
VENETO_LIDAR=1 npx playwright test tests/browser/veneto-lidar.spec.ts
```

Un workflow PR séparé, sans déploiement, exécute la génération et les tests. S'il arrive à la compilation, l'artefact ZIP `veneto-experiment-unvalidated-build` contient dist/ : le servir en HTTP (par exemple `python3 -m http.server 8080` dans le dossier décompressé), ouvrir `/?terrain=veneto&quality=low&renderer=webgl2`. Ce n'est pas une version publique validée.

## Ce qui change

- Les cellules de 5 m restent dans leur grille EPSG:7795 d'origine, découpée sans rééchantillonnage. L'export inclut une marge et l'espace de dégagement. La rotation est rigide, sans dilatation.
- Départ et arrivée : intersections **estimées** du centre de piste OSM avec les altitudes 2195 et 1560 m, non coordonnées officielles de la cellule. Si la fin de l'axe s'arrête trop haut, prolongement estimé jusqu'à 100 m maximum. Échec explicite si couverture insuffisante, si altitude inaccessible ou si l'axe se replie dans le repère longitudinal.
- Rendu et physique partagent le même triangle natif (même diagonale). Depuis le 25 décembre 2026, la neige damée est une surface courbe découpée tous les 1,25 m, la même à l'image et sous les skis ([VITESSE_REELLE.md](VITESSE_REELLE.md)). Les altitudes sont relatives au départ. Les coordonnées hors grille sont bornées pour éviter des erreurs de caméra; ce bord n'est pas du terrain mesuré. Les maillages sont découpés en blocs de 64 cellules.
- Aucun relief artificiel, fausse falaise ou ancien repère graphique n'est ajouté dans le mode mesuré. La scène est volontairement dépouillée. Les portiques, portes, clôtures et l'arène existante sont encore des placements de jeu, non des installations olympiques relevées.
- 43 groupes de portes dont 39 marqués directionnels; quatre groupes de passage (indices 0, 13, 28, 42). **Toutes les positions sont estimées** par espacement longitudinal et alternance latérale. Elles ne sont pas déduites d'une vidéo porte par porte, ni encore optimisées autour des sauts. La distance longitudinale en jeu est la projection horizontale du départ à l'arrivée, pas la longueur officielle FIS de 2105 m. Le code n'étire pas le relief pour faire coïncider artificiellement ces deux nombres.
- Le MNT décrit le sol nu. Le Dentino étant un aménagement de neige, il n'est pas reconstitué par le MNT seul. La neige modelée, les coordonnées du Duca et des autres sauts, l'arrivée réelle, le décor, les filets, les zones de réception et la longueur 3D doivent être calés sur les vues de course avant toute publication.
- Le namespace de sauvegarde `alpine-ski-pro:cortina-2026:veneto-lidar-v1` est isolé. Aucune suppression des records et fantômes du profil précédent (y compris les fantômes IndexedDB).
- Le moteur de saut existant est conservé. Une grille triangulaire peut introduire des ruptures de normale à la traversée de ses arêtes : le test réel des décollages/réceptions reste indispensable. Les données n'ont pas été artificiellement lissées pour masquer ce problème.

## Validation effectuée dans le chat

24 assertions JavaScript sur une grille synthétique 3×3, en exécutant le module TypeScript dont les annotations de types ont été retirées : projection inverse, altitudes, cohérence des huit triangles, orientation, nombres et stations des portes, rejet de taille invalide. Ce n'est pas une compilation TypeScript complète. Les tests Vitest et Playwright ont été ajoutés mais doivent être exécutés sur le dépôt et les actifs. Aucun test Safari iPhone effectué.

Source MNT : Regione del Veneto – L.R. n. 28/76 – Formazione della Carta Tecnica Regionale, https://idt2.regione.veneto.it/nuovo-dtm-derivato-da-dati-lidar/ ; axe cartographique © contributeurs OpenStreetMap (https://www.openstreetmap.org/copyright), ways 99343082 et 243086802. Voir CORTINA_TERRAIN_REFERENCE.md pour la provenance et les conditions.
