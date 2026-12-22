# Jalon 6 : graphismes de Cortina

21 décembre 2026. Branche `claude/jalon6-graphismes-1797893456`.

![Avant à gauche, après à droite](references/jalon6-graphismes/cortina-avant-apres.jpg)

À gauche l'ancienne version, à droite la nouvelle, aux mêmes endroits de la piste (z = 14 m, z = 900 m,
vue aérienne), qualité haute, sans les textures photo de la CI.

## Ce qui n'allait pas

| Défaut visible | Cause |
|---|---|
| Parois beiges à motif de toile, triangles nets à la limite de la neige | la roche était coloriée par sommet (mailles de 5 m) sur une petite texture répétée |
| Montagnes lointaines lisses, forêts lointaines en aplat gris | couleur par sommet sur des mailles de 50 m |
| Arbres noirs en cône, traits de neige réguliers | branches peintes sans espace entre les étages, 45 % de largeur pour la hauteur |
| Ombres bleu vif | la lumière d'ambiance venait du seul bleu du ciel, sans la neige ni les nuages |
| Neige uniforme, aucun signe de course | aucune trace des coureurs précédents |
| 24 à 38 images/s dans la vidéo du propriétaire | environ 2 000 appels de dessin par image, dont 900 pour le public de l'arrivée, même à 1,6 km |

## Ce qui a changé

- **Terrain au pixel** (`src/render/terrain-shading.ts`). Les sommets ne portent plus que des données
  (ensoleillement, distance aux filets, part de roche ou de forêt, glace). Le shader dessine la
  dolomie : bancs horizontaux ondulés, taches ocre, coulures sombres, fissures, neige sur les vires.
  Il dessine aussi la forêt lointaine, les plaques de neige soufflée et le passage de la piste damée à
  la neige naturelle. Le relief fin vient d'une carte de pentes, filtrée avec la distance. Le terrain
  physique ne change pas.
- **WebGL2 et WebGPU.** Le jeu choisit WebGPU quand la carte graphique le permet. Le shader existe donc
  en GLSL et en WGSL.
- **Conifères** (`conifer-cards.ts`). Silhouettes plus étroites (0,29 de la hauteur), étages séparés,
  rameaux qui tombent, coussins de neige irréguliers. À moins de 42 m des filets, les arbres portent en
  plus de vraies branches en volume, affichées seulement près du coureur.
- **Lumière des ombres** (`cortina-environment-light.ts`). De jour, l'ambiance compte la neige au sol,
  les pentes ensoleillées et les nuages. L'exposition baisse de 0,92 à 0,84 : la neige au soleil reste
  sous le blanc et garde son relief.
- **Traces des coureurs précédents** (`race-tracks.ts`). Vingt-six paires de skis suivent la ligne de
  course de référence, légères en ligne droite et marquées dans les virages. Elles montrent aussi au
  joueur où passe le tracé. L'adhérence ne change pas.
- **Appels de dessin** (`prop-batches.ts`, `realistic-gates.ts`, `cortina-relief.ts`). Poteaux, projecteurs,
  tribunes et public sont regroupés et masqués au-delà d'une distance utile. Les petites pièces des
  portes disparaissent après 110 m.

Systèmes retirés : la couleur de roche par sommet (`reliefAlbedo`, strates et teintes dans `world.ts`).

## Coût du rendu

`node scripts/measure-render-cost.cjs`, super-G, qualité haute. Le temps est celui de `app.render()` sur le
processeur ; il ne dépend pas de la carte graphique.

| Endroit | Appels avant | après | Triangles avant | après | Processeur avant | après |
|---|---|---|---|---|---|---|
| z = 20 m (départ) | 2 354 | 962 | 1,47 M | 1,08 M | 19,7 ms | 9,9 ms |
| z = 500 m | 2 031 | 724 | 1,36 M | 1,19 M | 17,9 ms | 9,4 ms |
| z = 1 300 m (forêt) | 1 727 | 538 | 1,12 M | 0,93 M | 16,6 ms | 7,4 ms |
| z = 2 000 m (arrivée) | 238 | 177 | 0,31 M | 0,34 M | 6,1 ms | 4,2 ms |

À 60 images/s, une image dispose de 16,7 ms. L'ancien rendu dépassait donc ce budget sur le processeur
seul, avant même la physique et la carte graphique (mesuré sur la machine de travail, 4 cœurs).

Ce tableau ne dit rien du calcul des pixels, que ce jalon avait augmenté d'environ moitié. Corrigé ensuite :
[COUT_IMAGE.md](COUT_IMAGE.md).

## Tests

- `tests/terrain-shading.test.ts` : codage des sommets, textures sans couture, mêmes réglages en GLSL et
  en WGSL, lumière d'ombre, traces sur la ligne de course, groupes d'objets.
- `tests/browser/terrain-shader.spec.ts` : le shader se compile et s'affiche en WebGL2 ; le code WGSL
  produit par le moteur se compile. Sans ce test, une erreur WGSL ferait disparaître la montagne chez les
  joueurs seulement, car la CI n'a pas de vraie carte graphique.
- Suite unitaire : 413 réussis, 9 ignorés, 0 échec.
- Scénarios navigateur liés au rendu, en local : 13 réussis sur 14. `ultimate-realism` échoue seulement
  parce que les textures CC0 ne se téléchargent pas ici ; la CI les a.

## Limites

- **Images par seconde non mesurées sur une vraie carte graphique.** L'environnement de travail n'en a
  pas. Les branches en volume ajoutent des triangles ; le gain vient des appels de dessin.
- **L'image WebGPU n'a pas été vue.** Le rendu WebGPU logiciel plante ici, même avec un matériau standard.
  Le code compile, mais il faut un coup d'œil sur une vraie machine. Repli : `?renderer=webgl2`.
- Les textures photo CC0 ne se téléchargent pas ici. La CI les ajoute à la neige et à la roche des
  rochers isolés, pas aux parois.
- Le relief régional reste à 50 m : la silhouette des sommets est juste mais adoucie.

## Références

- Dolomia Principale : dolomie claire du Trias, litée, dont le nom allemand est Hauptdolomit
  ([ISPRA, fiche de la formation](https://www.isprambiente.gov.it/contentfiles/00002900/2943-quad-7-vi-dolomia-principale.pdf),
  [Wikipedia, « Main Dolomite »](https://en.wikipedia.org/wiki/Main_Dolomite)). L'épaisseur des bancs, les
  taches ocre et les coulures sombres sont réglées à l'œil, sans mesure publiée.
- Albédo de la neige fraîche : 0,80 à 0,90 (Warren, 1982, *Optical properties of snow*). C'est ce qui
  justifie la part de lumière renvoyée par le sol dans les ombres.
