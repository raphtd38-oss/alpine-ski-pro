# Appui continu et touche dosable

> **Depuis le 27 décembre 2026**, la physique du virage est refaite et les parcours aussi. L'appui reste continu en virage tenu ; les mesures de cette page
> datent d'avant : voir [VRAIS_VIRAGES.md](VRAIS_VIRAGES.md).

23 décembre 2026. Le propriétaire décrivait un virage qui « bloque » : « des fois il te met une feinte, il tourne pas trop
à gauche, après il retourne à gauche ». En géant et en super-G, cela arrivait encore une dizaine de fois par descente. La
touche restait appuyée, mais le skieur cessait de tourner pendant un à trois dixièmes de seconde.

![Force latérale d'un virage tenu, avant et après](captures/appui-continu/virage-tenu.png)

## Causes

**Les jambes faisaient sauter le skieur.** Après le changement de carre, l'athlète se redresse en poussant sur ses
jambes. Rien n'arrêtait cette poussée avant la butée du genou : le corps continuait de monter, soulevait les skis de
quelques centimètres et le virage s'arrêtait, faute de neige sous les carres.

**La force de la neige battait.** Sous une carre qui glisse, le calcul faisait passer la spatule de l'accroche complète à
rien, puis l'inverse, à chaque pas de calcul. En géant, la force latérale sautait ainsi de 0,6 g pendant 4 % du temps
passé en virage.

**Le bassin dépassait les skis.** Il suit les skis avec un retard dans le virage et les rattrape à la fin. Mal amorti, il
les dépassait et les entraînait de 10 à 20° de plus vers l'ancien virage, touche déjà relâchée.

**Au clavier, c'était tout ou rien.** En super-G et en descente, une touche donnait toute la carre en 0,1 s et le skieur
tournait de 40 à 50° par seconde. Le temps de voir le virage, il était trop tard. Tant que les jambes sautaient, cela se
voyait peu : chaque saut coupait le virage.

## Ce qui change

Dans `src/game/athlete/dynamics.ts` :

- `EXTENSION_BRAKE` : l'athlète pousse moins dès que la hauteur qui lui reste ne suffit plus à s'arrêter en douceur. Cette
  hauteur diminue quand il s'incline.
- La pente de la force d'accroche est prise entre l'arrêt et le glissement actuel (sécante), et non plus au point de
  glissement (tangente), qui est presque nulle sous une carre qui glisse.
- `settling` : le retour du bassin s'arrête sans dépassement (amortissement critique) quand la commande est relâchée.
  Dans le virage, rien ne change.

Dans `src/game/steer-shaping.ts` :

- `SPEED_BUILD_SECONDS` : en super-G et en descente, une touche part de la même valeur qu'avant (48 % à pleine vitesse) et
  monte à fond en 0,6 s au lieu de 0,1. Un appui bref corrige, un appui tenu tourne à fond. Le slalom, le géant, la
  souris et la manette ne changent pas.

Avec le frein, la flèche garde sa réponse immédiate : elle demande le pivot.

Le skieur tourne mieux, donc plus serré : au clavier, il coupait parfois trop près d'un piquet. Treize portes du géant
sont déplacées, de 2,8 m au plus, et vingt-six du super-G, de 6,3 m au plus. Leur nombre ne change pas et les tracés
tournent un peu plus (31,5° par porte au lieu de 31,2 en géant, 37,9 au lieu de 37,3 en super-G). Les records du géant et
du super-G repartent donc de zéro ; la progression du joueur est gardée.

## Mesures

Huit descentes au clavier par discipline, sans freiner, avant et après :

| Par descente | Géant | Super-G | Descente |
|---|---|---|---|
| Skis en l'air en plein virage | 9,1 → 0,9 | 10,0 → 2,3 | 3,3 → 0 |
| Temps sans réponse, touche tenue | 10,6 → 1,1 % | 11,9 → 0,7 % | 8,9 → 6,5 % |
| Battement de la force, part du temps en virage | 4,5 → 0,1 % | 0,3 → 0 % | 0,3 → 0 % |
| Dérive vers l'ancien virage après relâche, 9e décile | 8,8 → 4,9° | 4,2 → 3,0° | 2,9 → 2,8° |
| Genou extérieur en virage, 1er décile | 29 → 44° | 21 → 32° | 23 → 37° |

« Sans réponse » : moins de 0,3 g du côté demandé après 0,35 s d'appui. En descente, il reste un retard de 0,07 s toutes
les huit descentes.

Une touche en super-G à 90 km/h, sur le plat :

| | Avant | Après |
|---|---|---|
| Force de 0,5 g atteinte en | 0,21 s | 0,23 s |
| Force maximale du virage | 3,0 g | 2,2 g |
| Changement de côté : 1 g de l'autre côté en | 0,48 s | 0,49 s |
| Appui bref de 0,15 s : virage obtenu | 4° | 2° |

Descentes propres (toutes les portes passées) des mêmes joueurs simulés, sans assistance, rythme Calme :

| | Slalom | Géant | Super-G | Descente |
|---|---|---|---|---|
| Clavier sans freiner, 64 | 62 → 61 | 56 → 62 | 56 → 61 | 59 → **64** |
| Souris sans freiner, 16 | 16 → 16 | 14 → 16 | 16 → 15 | 16 → 16 |
| Clavier, freine au besoin, 32 | 31 → 30 | 27 → 28 | 31 → 31 | 31 → 32 |
| Clavier lent sans freiner, 32 | 7 → 6 | 15 → 10 | 15 → 9 | 27 → 29 |
| Clavier lent, freine au besoin, 32 | 11 → 4 | 10 → 14 | 17 → 20 | 24 → 30 |

Clavier et souris : 0,2 s de retard et 5 % d'erreur. « Lent » : 0,28 s et 8 %. Un écart de 4 descentes sur 32 peut venir du
hasard. En slalom, sur 48 autres descentes de joueurs lents qui freinent, 6 sont propres, contre 7 avant.

La table de réponse des virages établis (`steer-response-table.ts`) reste valable : l'écart ne dépasse 0,25 m/s² et 5 %
à la fois qu'en trois points sur 396. Le calcul de la physique coûte autant qu'avant.

## Tests

- Nouveau `tests/appui-continu.test.ts` : virage tenu sur pente régulière, skis au sol et réponse en course, battement,
  touche dosée, progression gardée. Les contrôles de virage échouent sur l'ancienne version.
- `tests/jouabilite-v1.test.ts` : la simulation du clavier reçoit maintenant la discipline, comme dans le jeu. Cela ne
  changeait rien en super-G jusqu'ici. Les temps et les seuils sont les mêmes.
- `tests/reception.test.ts` : seul le parcours de descente doit encore comporter des vols. En géant et en super-G, presque
  tous venaient de la poussée des jambes. Les vols comptent dès 0,08 s au lieu de 0,2, le seuil d'angle ne change pas.
- `tests/reglage-des-portes.test.ts` (outil) : `PORTES=17-21` règle un passage seul et `JOUEURS=4` y met plus de joueurs.

## Limites

- Un joueur lent qui ne freine jamais finit moins souvent proprement en géant et en super-G : 19 fois sur 64, contre 30.
- En slalom, une touche tenue répond avec 0,08 s de retard une à deux fois par manche, contre une fois toutes les deux
  manches avant.
- Il reste deux envols par super-G, dont celui de la rupture de pente à 315 m du départ (de 5 à 20 % en 4 m). Il n'y en a
  plus depuis le 25 décembre 2026 : les jambes absorbent ([VITESSE_REELLE.md](VITESSE_REELLE.md)).
- La jambe extérieure s'ouvre encore plus que celle de vrais coureurs : 32 à 44° de flexion au premier décile, contre
  environ 50° au minimum dans les virages mesurés.
- `EXTENSION_BRAKE` (30 % du poids) et la montée en 0,6 s sont des réglages du jeu, choisis avec des joueurs simulés. Ils
  comparent deux versions et ne prédisent pas ce que fera une personne.

## Source

M. Alhammoud et ses collègues, *On-Field Ski Kinematic According to Leg and Discipline in Elite Alpine Skiers*, Frontiers
in Sports and Active Living, 2020, 253 descentes de 20 coureurs d'élite : le genou extérieur s'ouvre jusqu'à environ 130°
(50° de flexion). [Article](https://pmc.ncbi.nlm.nih.gov/articles/PMC7739787/), consulté par des résumés de recherche ;
valeur approchée.
