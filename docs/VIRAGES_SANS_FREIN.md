# Skier sans freiner, sur des tracés qui tournent plus — 23 décembre 2026

> **Depuis le 27 décembre 2026**, les portes sont plus décalées dans les quatre disciplines et la physique des virages a changé. La règle reste la
> même : tout passe sans freiner (`tests/sans-freiner.test.ts`). Les tracés, les temps et la perte dans le virage de cette page datent
> d'avant : voir [VRAIS_VIRAGES.md](VRAIS_VIRAGES.md).

> **Depuis le 25 décembre 2026**, l'air freine comme sur les coureurs mesurés, le skieur dose sa carre, et le slalom, le géant et le super-G
> sont retracés. La perte dans le virage est recalée avec eux : 68, 26, 17 et 15,5 % de la force latérale (facteur 25,4,
> exposant 4/3). Les temps et les joueurs simulés de cette page datent d'avant : voir [VITESSE_REELLE.md](VITESSE_REELLE.md).

Demande du propriétaire : « essaie de faire un slalom sans freiner et de tout passer, c'est impossible » ; en super-G et
en géant, les portes « ne tournent pas assez » ; il autorise à supprimer des portes et à tout refaire.

C'était vrai. Sur la version précédente, un joueur simulé parfait (sans retard ni erreur) qui ne freine jamais manquait
25 portes sur 64 en slalom, 14 sur 53 en géant, 2 sur 43 en super-G et 1 sur 22 en descente. Au clavier, avec 0,2 s de
retard, il en manquait 31, 42, 11 et 1 par manche.

## Résultat

Joueurs simulés qui ne touchent jamais au frein, sans assistance, rythme Calme. « Propre » : toutes les portes passées.

| Joueur qui ne freine jamais | Slalom | Géant | Super-G | Descente |
|---|---|---|---|---|
| Parfait (sans retard ni erreur) | propre | propre | propre | propre |
| Clavier, 32 joueurs | 31 propres | 26 propres | 30 propres | 28 propres* |
| Souris, 16 joueurs | 16 propres | 16 propres | 16 propres | 16 propres |
| Clavier lent, 16 joueurs | 5 propres | 6 propres | 9 propres | 14 propres* |

Clavier et souris : 0,2 s de retard et 5 % d'erreur de direction. « Lent » : 0,28 s et 8 %.

\* Depuis la correction des réceptions ([RECEPTIONS.md](RECEPTIONS.md)) ; 22 et 9 avant elle.

Depuis, la physique du virage, la touche du super-G et de la descente et quelques portes ont changé : au clavier, 62
joueurs sur 64 sont propres en géant, 61 en super-G et 64 en descente ([APPUI_CONTINU.md](APPUI_CONTINU.md)).

Le même joueur parfait, sans freiner, avant et après :

| | Slalom | Géant | Super-G | Descente |
|---|---|---|---|---|
| Portes manquées | 25 → **0** | 14 (chute) → **0** | 2 → **0** | 1 → **0** |
| Vitesse moyenne (km/h) | 65 → 32 | 69 → 56 | 79 → 71 | 82 → 76 |
| Vitesse maximale (km/h) | 96 → 51 | 94 → 87 | 110 → 103 | 112 → 107 |
| Angle de carre, 95e centile | 64° → 53° | 61° → 50° | 57° → 47° | 41° → 35° |
| Accélération latérale, 95e centile (g) | 2,1 → 1,2 | 2,2 → 1,3 | 1,8 → 1,1 | 0,9 → 0,8 |

| | Slalom | Géant | Super-G | Descente |
|---|---|---|---|---|
| Portes, avant → après | 64 → 61 | 53 → 49 | 43 → 41 | 22 → 22 |
| Virage moyen de la ligne par porte, avant → après | 23° → 22° | 28° → **31°** | 29° → **36°** | 14° → 15° |
| Temps du joueur parfait sans freiner | 59 s | 82 s | 101 s | 91 s |
| Vainqueur réel en 2026 | environ 57 s | environ 75,6 s | 83,4 s | — (départ réduit) |

![Tracés avant et après](references/virages-sans-frein/traces-avant-apres.jpg)

![Milieu de piste, avant et après](references/virages-sans-frein/milieu-aerien.jpg)

Captures sans les modèles de sapins et de roches téléchargés à la publication (remplacés par le décor de secours).

## Causes

1. **Un virage coupé ne coûtait presque rien.** La neige freinait la semelle (2 %) et le dérapage, pas la carre. Sur
   une pente de 25 à 30 %, le skieur accélérait donc de porte en porte jusqu'à une vitesse où ses skis ne tiennent plus
   le rayon demandé. Il ne restait que le frein.
2. **Les tracés étaient calculés pour une vitesse choisie, pas pour celle qu'on atteint.** Un tracé plus droit
   n'arrange rien : on y va plus vite. Un tracé qui tourne tient la vitesse. Il y a donc deux équilibres, et les
   anciens tracés étaient entre les deux.
3. **Au pied d'un mur, la même carre tournait deux à trois fois plus.** La neige pousse plus fort sous les skis dans un
   creux et moins sur une bosse. À la porte 47 du géant, le joueur demandait 0,9 g et en recevait 3,3.
4. **En super-G et en descente, un virage pouvait rester bloqué.** Après un virage, les skis continuaient de pivoter
   du même côté pendant une demi-seconde alors que la flèche opposée était tenue. C'est le défaut du premier message
   (« des fois il bloque à tourner »). Le remède existait depuis le 22 décembre, mais seulement en slalom et en géant.

## Physique

- **Perte dans le virage** (`src/game/turn-loss.ts`). Une carre qui coupe la neige de biais est repoussée vers
  l'arrière. Komissarov (2022) utilise cette force de coupe, plutôt qu'un frottement très fort, pour les virages dérapés
  et en chasse-neige mesurés par Sahashi et Ichino. **L'appliquer au virage coupé est une hypothèse du jeu** : la spatule,
  que le rayon de coupe place de biais, creuse le sillon où passe le reste du ski. La perte est une part de la force
  latérale, qui croît avec l'angle de la spatule (demi-longueur sur rayon de coupe) : 76 % en slalom, 26 % en géant,
  16 % en super-G, 14 % en descente. Le facteur (45) et l'exposant (3/2) sont calés, pas mesurés : le joueur parfait qui
  ne freine pas met alors à peu près le temps du vainqueur en slalom, et 8 % de plus en géant. La neige profonde freine
  davantage.
- **Réflexe de compression** (`dynamics.ts`). L'athlète pose moins de carre quand la neige le pousse plus, et plus quand
  il est allégé (rapport borné de 0,6 à 3, retard de 40 ms). La même commande donne alors le même virage sur une bosse et
  dans un creux.
- **Changement de carre en super-G et en descente.** Même remède qu'en slalom et en géant
  ([CHANGEMENT_DE_CARRE.md](CHANGEMENT_DE_CARRE.md)). Sur 74 inversions de virage en super-G, à des endroits différents,
  4 laissaient la carre à plat pendant plus de 0,5 s ; il n'y en a plus. Les trois tests qui interdisaient ce remède
  alors passent maintenant.
- Le ski intérieur garde 10 % de sa carre quand il est tenu à plat, comme la jambe qui le porte.

## Tracés

Les portes sont maintenant des données (`src/game/race-sets/*.json`), et non plus calculées au chargement.

1. Le traceur (`course-setter.ts`) prévoit la vitesse d'un skieur qui ne freine jamais et équilibre les virages pour
   lui, avec le dévers réel sous la ligne.
2. Plusieurs dizaines de tracés sont skiés par des joueurs simulés ; on garde celui qui tourne le plus parmi ceux
   qu'ils passent.
3. `tests/reglage-des-portes.test.ts` fait skier 28 joueurs, déplace une porte près de celles qu'ils manquent et garde
   le changement s'ils en manquent moins. Le tracé ne peut pas perdre plus de 5 % de ses virages.

```bash
PARCOURS=SG MINUTES=30 npx vitest run tests/reglage-des-portes.test.ts --disable-console-intercept
```

Toutes les règles FIS de largeur, d'écart et de nombre de changements de direction restent vérifiées, sauf une.

**Écart assumé avec le règlement.** La règle ICR 803.2 demande au slalom au moins trois épingles et une à trois
verticales. Elles sont retirées : sur une cinquantaine de slaloms tracés avec elles sur la nouvelle physique, les joueurs
au clavier qui ne freinent pas en manquaient presque à chaque manche. Le traceur sait toujours les poser (`combos`).

La descente garde ses 22 portes, dont quelques-unes déplacées.

## Tests

- Nouveau : `tests/sans-freiner.test.ts`. Dans chaque discipline, sans freiner : le joueur parfait passe tout, au moins
  8 joueurs sur 12 sont propres au clavier comme à la souris, le tracé tourne assez, les règles FIS tiennent.
- Modifiés parce que la demande change le tracé : nombre de portes (`cortina-measured-course`, `joueurs-simules`,
  `veneto-terrain`, `environment-v4`, `measured-sites`, `veneto-lidar`) ; épingles et verticales du slalom (`trace-fis`,
  `single-pole-slalom`).
- `boot-fit-motion` (tibia dans la chaussure) : ses virages enchaînés durent 0,6 s, 0,7 s et 0,9 s au lieu de trois fois
  0,9 s. Un virage de slalom braqué à fond pendant 0,9 s ralentit maintenant le skieur à 24 km/h, et il ne peut plus
  s'incliner à plus de 57° dans le suivant. Les seuils du test ne changent pas.
- La barrière de l'aire d'arrivée est à 30 m de l'axe au lieu de 27 : le skieur y glisse jusqu'à 27,1 m.
- Les records de l'ancien tracé ne sont plus affichés ; la progression est conservée.

## Limites

- Au clavier, une manche de slalom sans freiner dure environ 81 s, contre 59 s pour le joueur parfait : chaque appui long
  braque à fond et coûte de la vitesse.
- Des joueurs simulés comparent deux versions. Ils ne prédisent pas ce que fera une personne.
- Un joueur lent qui ne freine jamais tombe ou manque encore des portes, une fois sur deux ou plus.
- Le super-G sans freiner est 21 % plus lent que la vraie course : il tourne plus, et le joueur est moins rapide qu'une
  championne olympique.
- Les positions exactes des portes de 2026 ne sont pas publiées : ces tracés sont ceux du jeu.

## Sources

- S. S. Komissarov, *Mechanics of wedge turns in alpine skiing*, Sports Engineering 25:4, 2022,
  [DOI 10.1007/s12283-022-00367-4](https://link.springer.com/10.1007/s12283-022-00367-4), et les mesures de T. Sahashi et
  S. Ichino qu'il reprend. Consultés par leur résumé, pas en entier.
- FIS, *International Competition Rules*, édition du 17 novembre 2026, articles 701, 801, 803, 804, 901, 1001 et 1003.
- Temps réels : [CARTES_MESUREES.md](CARTES_MESUREES.md) (Schladming, Adelboden) et [JALON2_CORTINA.md](JALON2_CORTINA.md) (Cortina).
