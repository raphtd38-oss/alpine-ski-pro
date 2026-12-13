# Captures du traçage (PR 97)

Captures demandées par la revue de la PR 97 : mêmes points de vue avant et après la reprise
du traçage et du marquage bleu. Le contexte est dans `docs/TRACAGE_COUPE_DU_MONDE.md`.

- `avant/` : commit `2f247ed`, l'ancien générateur à temps égal et l'ancien marquage en
  voies latérales.
- `apres/` : branche `claude/cartes-mesurees` après la reprise. Le SL y est en slalom à
  piquet unique (ICR 804, commit `c0761ef`) : seuls les piquets de virage, sauf aux
  portes 1 et 64, à la porte retardée et aux combinaisons.
- Rendu : `?terrain=veneto&quality=high&renderer=webgl2`, 1920 × 1080, rendu logiciel
  (SwiftShader) dans le conteneur de développement. Les textures photographiques de roche
  (`npm run assets:alpine`) ne sont pas téléchargeables depuis ce conteneur : la roche
  utilise la texture de secours.

## Vues, pour chaque discipline (`SL`, `GS`, `SG`, `DH`)

| Fichier | Vue |
|---|---|
| `<D>-1-depart-joueur.jpg` | caméra du joueur, 14 m après le départ |
| `<D>-2-depart-aerien.jpg` | vue aérienne du départ |
| `<D>-3-milieu-joueur.jpg` | caméra du joueur au milieu |
| `<D>-4-milieu-aerien.jpg` | vue aérienne du milieu |
| `<D>-5-arrivee-joueur.jpg` | caméra du joueur avant l'arrivée |
| `<D>-6-arrivee-aerien.jpg` | vue aérienne de l'arrivée |
| `<D>-7-virage-serre-joueur.jpg` | caméra du joueur avant le virage le plus serré |
| `<D>-8-virage-serre-aerien.jpg` | vue aérienne de ce virage |
| `<D>-9-cassure-joueur.jpg` | caméra du joueur avant la plus forte cassure convexe (bosse, saut) |
| `<D>-10-cassure-cote.jpg` | depuis le bord de piste (3 m à l'intérieur du filet, 4 m au-dessus de la neige), au-dessus de cette cassure |
| `<D>-11-vue-ensemble.jpg` | vue d'ensemble du tracé |

## Points de vue (`views.json`)

Ils sont calculés une fois, sur le tracé « après », et réutilisés tels quels pour « avant » :

- **Virage le plus serré** (`tightZ`) : porte de rayon de ligne minimal (`auditCourse`,
  `src/game/course-audit.ts`), hors des deux premières portes.
- **Cassure** (`lipZ`) : station de l'axe où l'angle de descente sur les 12 m suivants
  dépasse le plus celui des 12 m précédents.
- `L` : longueur du parcours.

## Refaire les captures

```bash
npx vite --port 5181 --strictPort
```

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium node scripts/capture-trace-views.cjs http://localhost:5181 docs/tracage/apres SG
```

`CHROMIUM_PATH` n'est utile que dans un conteneur où le navigateur est préinstallé.
Pour « avant », lancer le même serveur dans un worktree de `2f247ed` (autre port) et
passer `docs/tracage/avant`. `ONLY=3,8` ne refait que les vues 3 et 8.

## Ligne d'arrivée (`arrivee/`)

- `avant-approche.jpg`, `avant-ligne.jpg` : images 3450 et 3520 de la vidéo du SG
  (`1a55ba0`). Le damier d'arrivée forme des trapèzes sombres qui s'enfoncent ou flottent
  sur le dévers.
- `apres-approche.jpg`, `apres-ligne.jpg`, `apres-cote.jpg` : même zone après le
  remplacement par une ligne de teinture (ICR 615.2), vue de la piste, de près et de côté.
  La grande bande bleue de la vue de près est l'ombre de l'arche.

## Vidéo d'une descente

`video/SG-cortina-1a55ba0.mp4` : la descente SG complète filmée sur `1a55ba0` (pilote de
référence), 43 portes sur 43, 1:45.77, 122 s de vidéo en 960×540. Elle montre encore le
damier d'arrivée, remplacé ensuite par la ligne de teinture (voir `arrivee/`).

`scripts/film-race-run.cjs` filme une descente complète avec la caméra du jeu. Le temps de
la page est l'horloge simulée de Playwright : exactement 1/30 s de jeu par image, quelle
que soit la vitesse du rendu logiciel. Les commandes viennent du pilote de test
(`src/game/race-line-driver.ts`), par le chemin normal des entrées, à chaque pas de
physique à 120 Hz. Physique, portes et juge sont ceux du jeu, sans modification.

- Une image vidéo = 33 ms de jeu et un seul rendu : le jeu dessine à 30 Hz de temps de jeu
  au lieu de 60, ce qui divise par deux le coût du rendu logiciel. La physique garde son pas
  fixe de 120 Hz (4 pas par image).
- `run.json` donne l'état final (portes, fautes, temps) et un relevé par porte.

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium node scripts/film-race-run.cjs http://localhost:5181 /tmp/film-SG SG 1280 720
```

```bash
ffmpeg -framerate 1000/33 -i /tmp/film-SG/f%05d.jpg -c:v libx264 -crf 23 -pix_fmt yuv420p SG.mp4
```
