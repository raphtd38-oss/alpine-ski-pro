# Jalon 7 : ambiance de course

22 décembre 2026. Branche `claude/jalon7-ambiance-1797896631`, posée sur le jalon 6.

![Avant à gauche, après à droite](references/jalon7-ambiance/avant-apres.jpg)

À gauche l'ancienne version, à droite la nouvelle : départ, préparation, dernière ligne droite, après la
ligne. Super-G de Cortina, qualité haute, WebGL2 logiciel.

## Ce qui n'allait pas

| Défaut visible | Cause |
|---|---|
| Départ sans vie : boîte bleu nuit vide, murs noirs, personnel en pantalon chromé | mobilier en cubes unis ; les cartes de brillance du costume d'origine restaient sous les vêtements d'hiver |
| Deux skieurs identiques dans la cabane | même combinaison pour le dossard 41 que pour le joueur |
| Arrivée : arche rouge en cubes, public en capsules, tentes coniques | formes primitives assemblées dans `world.ts` |
| Barrières qui ne rejoignaient pas les filets, public posé devant la zone d'arrêt | position fixe, sans lien avec le terrain ni avec la distance d'arrêt |
| Le coureur s'arrête et ne bouge plus | l'humeur du résultat (`finishMood`) était calculée mais rien ne l'utilisait |
| Plans TV d'arrivée : skieur de dos devant de la neige vide | caméra placée selon le signe de x, sans tenir compte des tribunes |
| « Direct · Cortina Super-G » affiché au départ de Wengen, Adelboden et Schladming | texte écrit en dur |

## Ce qui a changé

### Aire d'arrivée (`finish-compound.ts`, `finish-arena.ts`)

- **Plan calculé sur le vrai terrain.** `finishCompound(course)` place la barrière, les tribunes et
  l'écran à partir de la ligne, des filets et du relief mesuré. La même géométrie sert au décor, au regard
  du skieur, aux caméras et aux tests.
- **Distances d'arrêt mesurées** avec le solveur de la course (vitesse maximale, ±14° de cap, ±11 m) :
  SG 70 m, DH 63 m, GS 46 m, SL 34 m. La barrière matelassée ferme l'aire 14 à 20 m plus loin
  (88, 82, 64 et 54 m).
- Portique d'arrivée en treillis avec bâche imprimée, tribunes sur échafaudage qui suivent la pente,
  écran géant, tentes d'équipes, cabine de chronométrage, tour de caméra, coin du leader, drapeaux.
  Tous ces objets ont été remodelés et éclairés avec Blender le 25 décembre 2026 ([l'arrivée](ARRIVEE.md)).
- **Écran géant en direct** : temps, vitesse, rang et image du jeu (qualités haute et ultra, 7 fois par
  seconde au plus).
- **Public** : environ 1 100 personnes en volume, toutes habillées et animées, depuis le 25 décembre 2026
  ([les personnes](PERSONNES.md)). Avant, chaque spectateur était une carte peinte.
  Juges de porte et public derrière les filets sur les 420 derniers mètres.

### Cabane de départ (`start-house.ts`)

- Mêmes dimensions qu'avant (8,1 × 4,45 m, contrôlées par `worldcup-tv-start.test.ts`), mais construite
  comme une cabane de télévision : toile imprimée au nom du site, toit translucide avec neige, poutres en
  treillis, tubes lumineux, montants de porte rembourrés.
- Dedans : table de chronométrage avec deux écrans et liste de départ, râtelier de skis, banc, sacs,
  vestes, extincteur. Dehors : barrières matelassées, drapeaux du pays hôte, staff et public.
  Ces objets et le portillon ont été refaits le 25 décembre 2026 : [CABANE_DEPART.md](CABANE_DEPART.md).
  Les barrières sont devenues de vrais matelas le même jour : [MATELAS.md](MATELAS.md).
- Le dossard 41 porte une combinaison bleue et un casque blanc. Il s'échauffe depuis le 25 décembre 2026 :
  [ECHAUFFEMENT.md](ECHAUFFEMENT.md). Les vêtements du personnel sont mats.

### Gestes du coureur (`athlete/finish-gesture.ts`)

Une fois arrêté, le coureur regarde l'écran géant et réagit à son résultat réel (records locaux) :

| Résultat | Geste |
|---|---|
| Meilleur temps | deux bras levés, secoués, tête haute |
| 2e ou 3e | un bras levé, salut |
| Plus loin ou disqualifié | plié sur les bâtons, tête basse |
| Entraînement ou assistance | debout, appuyé sur les bâtons, reprend son souffle |

Les angles d'épaule et de coude se mélangent à la posture issue des forces. Les virages n'utilisent
toujours aucune animation.

![Meilleur temps, podium, déception, entraînement](references/jalon7-ambiance/humeurs.jpg)

### Caméras TV d'arrivée (`engine.ts`)

La caméra se place à l'opposé de la tribune, à l'intérieur de la barrière. Le public est donc derrière le
coureur. Le dernier plan le montre de face. Les résultats s'affichent 2,8 s après l'arrêt au lieu de 1,8 s,
le temps de voir le geste.

## Mesures

Super-G de Cortina, qualité haute (`scripts/measure-render-cost.cjs`, temps processeur de `app.render()`) :

| Endroit | Appels de dessin, jalon 6 | Jalon 7 | Processeur, jalon 6 | Jalon 7 |
|---|---|---|---|---|
| z = 20 m (départ) | 962 | 834 | 11,9 ms | 11,3 ms |
| z = 500 m | 724 | 722 | | 7,7 ms |
| z = 1 300 m | 538 | 531 | | 6,2 ms |
| z = 1 720 m (arrivée) | 408 | 357 | 7,1 ms | 5,8 ms |

Les deux versions ont été mesurées à la suite, sur la même machine, pour le départ et l'arrivée. La course ne
change pas : le pilote de référence finit en 1:28.62 à 83 km/h dans les deux versions, 43 portes sur 43.

Audit anatomique du coureur arrêté, quatre humeurs, 8 s chacune (`auditFinish`) : 0 dépassement
d'amplitude, distance minimale entre segments 7,8 cm, à la neige 27 cm, aux skis 35 cm.

## Tests

- `tests/finish-compound.test.ts` : sur les quatre sites, aucun arrêt de skieur à moins de 6 m de la
  barrière du fond ni à moins de 2 m des côtés ; tribunes et écran hors de l'aire, au-dessus de la neige.
- `tests/finish-gesture.test.ts` : amplitudes, différences entre humeurs, continuité.
- `tests/browser/finish-moods.spec.ts` : descente complète, arrêt, quatre humeurs auditées sur le vrai rig.
- Résultats locaux : 428 tests unitaires réussis, 9 ignorés, 0 échec. Tests navigateur lancés : arrivée,
  départ TV (ordinateur et mobile), course, sites mesurés, LiDAR, biomécanique, terrain, menu et chutes réussis.
  Deux ne peuvent pas passer ici et passent en CI : `ultimate-realism` (textures photo téléchargées en CI) et
  `v4-start-evidence` (ffmpeg absent). `collision-v4` a été lancé sans la vidéo, pour la même raison.

## Systèmes supprimés

Remplacés, à retrouver dans l'historique Git : ancienne arène de `world.ts` (tribunes en cubes, public en
capsules, `arch()`, panneau de chrono) ; `structure()`, `furniture()` et `production()` de
`worldcup-start-compound.ts`.

## Limites

- Pas de carte graphique ici : les images par seconde et l'image WebGPU restent à vérifier sur un vrai PC.
- Dans les tribunes, dix personnes différentes reviennent avec d'autres couleurs et d'autres gestes ([limites](PERSONNES.md)).
- Les sites et les lieux sont réels, mais l'habillage est inventé : aucune marque ni sponsor.
