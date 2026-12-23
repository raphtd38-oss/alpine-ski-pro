# Interface V6 · menus et habillage de course (18 décembre 2026)

Refonte complète de l’interface à la demande du propriétaire : l’ancien HUD de course
(chrono centré flottant, barre d’instruments étirée en bas, liste des touches et FPS
permanents) et les deux menus aux styles différents étaient jugés « moches et bizarres ».
Objectif : une présentation inspirée des vrais jeux de sport et de l’habillage TV des
courses de Coupe du monde, sans copier une marque, un diffuseur ou un jeu existant.

Captures avant/après : [references/interface-v6](references/interface-v6/README.md).

## Principes retenus

- **Habillage TV générique** : boîtes pleines bleu nuit, angles vifs, chiffres condensés
  tabulaires (Barlow Condensed, déjà sous licence OFL dans le projet), un seul accent
  « course » (`--accent`), écarts verts (en avance) / rouges (en retard), or pour un record.
- **Information au bon moment** : statut (déséquilibre, DSQ, DNF, replay) affiché seulement
  quand il y a un problème ; aide clavier visible 9 s puis effacée ; télémétrie (carres,
  FPS) seulement si l’option « Télémétrie » est active.
- **Pas d’effet verre dépoli, pas de dégradés arc-en-ciel**, contrastes élevés sur la neige.
- **Un seul langage visuel** pour le lobby, l’écran d’épreuve, la pause et l’arrivée
  (jetons CSS communs dans `src/ui/style.css`, repris par `src/ui/lobby.css`).

## HUD de course (`src/ui/ui.ts`, `src/ui/style.css`)

| Zone | Contenu | Données |
| --- | --- | --- |
| Haut gauche | Bloc chrono TV : dossard 27, nom du profil, discipline, temps, intermédiaire et écart, écart en direct au record | `#time`, `#split`, `#split-delta`, `#live-gap` |
| Haut droite | Pastille « EN COURSE », épreuve, caméra et pause | `.race-brand`, `#change-camera`, `#pause` |
| Droite | Rail vertical départ → arrivée, une graduation par porte, losange du skieur | `--progress`, `#rail-ticks` |
| Bas gauche | Cadran de vitesse (arc 270°, pleine échelle 150 km/h) | `#speed`, `--speed` |
| Bas centre | Statut si anomalie, compteur de portes, porte suivante et distance, aide clavier temporaire | `#race-status`, `#gates`, `#next-gate` |
| Bas droite | Télémétrie facultative, distance restante, barre de progression | `#remaining`, `.edge-info` |

- `UI.setGauges(progress, kmh)` écrit `--progress` et `--speed` sur `#hud` ; plus aucune
  largeur en ligne n’est modifiée à chaque image.
- `UI.setSplit(index, temps, référence)` affiche l’intermédiaire et l’écart au meilleur
  intermédiaire personnel ; la ligne s’anime 5 s à chaque nouvel intermédiaire.
- `UI.setStatus(texte)` ne touche le DOM que si le statut change.
- `UI.text()` n’écrit plus si le texte est identique (le HUD est rafraîchi à 20 Hz).

### Écart en direct au record (`src/game/live-gap.ts`)

Comme la « ligne du leader virtuel » des retransmissions : à chaque rafraîchissement, le
temps de course est comparé au temps du fantôme du record personnel **à la même station**
(premier passage, interpolation linéaire entre images enregistrées). Curseur amorti O(1),
réinitialisé si la station recule. Affiché seulement en course, hors replay et hors chute,
quand un fantôme existe. Tests : `tests/live-gap.test.ts` (6 cas).

## Écrans

- **Lobby** (`src/entry.ts`, `src/ui/lobby.css`) : menu principal vertical (Jouer,
  Équipement, Records, Paramètres, Commandes), cartes d’épreuve (longueur, dénivelé, ski,
  record local), barre de sélection (météo, assistance, ski) et boutons de lancement, puce
  de profil (niveau, XP, courses). Toujours sans WebGL avant le choix d’une épreuve.
  Navigation clavier : ← → ou 1–4 pour choisir, Entrée pour la course, T pour
  l’entraînement, Échap pour revenir à Jouer.
- **Écran d’épreuve** (`#menu`, avant le départ ou après « Menu de l’épreuve ») : fiche de
  la piste, record, équipement, conditions, assistance, lien de changement de discipline.
- **Pause** : menu ancré à gauche, course figée visible à droite.
- **Arrivée** : rang personnel (ou DSQ/DNF), temps, écart au meilleur temps précédent,
  intermédiaires avec écarts, cinq meilleurs temps locaux, portes validées. Le HUD est
  masqué derrière ce tableau.
- **Chargement** : épreuve choisie, barre animée et conseil de pilotage.

## Manette (API Gamepad, schéma standard)

Déjà présent : stick gauche (direction), RT (schuss), LT (frein), A (impulsion).
Ajouté dans `src/game/input.ts` : croix directionnelle (direction, haut = schuss,
bas = frein), Start = pause/reprise, Y = caméra, Back/Select = recommencer. Les boutons de
menu sont lus par une boucle `requestAnimationFrame`, pour fonctionner aussi en pause.
Non vérifié sur une manette physique dans ce cloud.

## Compatibilité des tests

Sélecteurs conservés : `#play`, `#train`, `#hud`, `.timing`, `.race-bottom`, `.race-brand`,
`#time`, `#split`, `#gates`, `#next-gate`, `#toast`, `#pause`, `#continue`, `#restart`,
`#restart-quick`, `#home`, `#again`, `#replay`, `#replay-controls`, `#replay-seek`,
`[data-replay-speed]`, `[data-nav]`, `[data-color]`, `[data-touch]`, `#course-name`,
`#course-length`, `#course-drop`, `#discipline-label`, `#modal`, et dans le lobby
`#asp-race`, `#asp-training`, `[data-course]`, `[data-suit]`, `#asp-save`, noms des
boutons (« Jouer », « Équipement », « Records », « Paramètres », « Commandes »), libellé
« Trajectoire pointillée ». Le bloc chrono reste en haut à gauche et le bandeau
d’information en haut, au-dessus du skieur (contrainte de `race-framing.spec.ts`). Aucun
test n’a été modifié.

## Limites

- Pas de classement en ligne. Depuis le 23 décembre 2026, le rang et les écarts se calculent contre 26
  adversaires inventés ([ADVERSAIRES.md](ADVERSAIRES.md)).
- Le fond du lobby reste une illustration vectorielle ; un visuel tiré du moteur
  nécessiterait un rendu GPU réel de qualité.
- Mise en page vérifiée en 1280×720 (captures) et par les tests mobiles existants
  (844×390, 390 px) ; pas de test sur écran 4K ni lecteur d’écran complet.
