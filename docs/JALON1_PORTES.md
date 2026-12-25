# Jalon 1 · portes franchissables à vitesse de course — 21 décembre 2026

> **23 décembre 2026 :** les portes et la perte de vitesse en virage ont été refaites. Les nombres de portes et les
> temps ci-dessous décrivent l'ancien tracé. Voir [VIRAGES_SANS_FREIN.md](VIRAGES_SANS_FREIN.md).

Critère de CLAUDE.md : toutes les portes passent à vitesse de course sur une trajectoire réaliste, et un
test automatique le vérifie. Avant ce travail, quatre tests échouaient (SL à 7 et 8 m/s, GS en course
libre, Wengen) et le Super-G de Cortina piégeait les joueurs à la 25e porte. Aucun test existant n'a été
modifié. La physique du skieur ne change pas.

## Résultat

Pilote de référence, neige claire, six manches par réglage. La première est exacte, les cinq autres
reçoivent une petite erreur de direction (écart-type 3 % du braquage).

| Course | Avant : manches propres | Après | Temps après | Vitesse max. |
|---|---|---|---|---|
| Super-G Cortina | 1 / 6 (101,8 s) | **6 / 6** | 88,5 s | 111 km/h |
| Géant Adelboden, libre | 0 / 6 | **6 / 6** | 83 s | 77 à 80 km/h |
| Géant, plafonné à 18 m/s | 1 / 6 | **6 / 6** | 84 s | 66 km/h |
| Slalom Planai, 7 m/s | 0 / 6 | **6 / 6** | 77 s | 27 km/h |
| Slalom, 8 m/s | 0 / 6 | **6 / 6** | 70 s | 31 km/h |
| Slalom, 9 m/s | 0 / 6 | 4 / 6 | 65 s | 34 km/h |
| Descente Wengen, libre | 0 / 6 | **5 / 6** | 112 s | 126 à 132 km/h |
| Descente, 20 et 22 m/s | 12 / 12 | 12 / 12 | 131 et 125 s | 73 et 80 km/h |

Références réelles : Super-G olympique dames de Cortina du 12 février 2026, 1:23,41 sur 2105 m ; géant
d'Adelboden, environ 75,6 s par manche ; slalom de Schladming, environ 57 s
([CARTES_MESUREES.md](CARTES_MESUREES.md)).

### Joueurs simulés à Cortina, sans assistance

`tests/simulated-player.ts` joue comme une personne : il voit la course avec 0,18 s de retard, anticipe
85 % de ce retard, se trompe un peu sur le braquage (5 %) et passe par la même chaîne que le jeu (mise
en forme de la commande, rythme Calme, assistance, physique). Huit manches au clavier, huit à la souris.

| Tracé | Clavier, manches propres | Souris, manches propres |
|---|---|---|
| Avant | 0 / 8 (la plupart tombent à la 24e ou 25e porte) | 1 / 8 |
| Après | **7 / 8** | **8 / 8** |

Avec un retard de 0,12 à 0,22 s et d'autres erreurs, le même modèle finit 35 manches sur 41 au lieu de
7 sur 33. Ce sont des joueurs simulés : ils comparent deux tracés, ils ne prédisent pas le taux de
réussite d'une vraie personne.

![Cortina, milieu de piste, avant et après](references/jalon1-portes/cortina-milieu-avant-apres.jpg)

## Causes

1. **Le tracé demandait presque tout ce que tiennent les skis.** Le Super-G était calculé pour 1,6 g,
   alors que les skis du jeu tiennent 1,77 g braqués à fond : il restait 10 % de marge pour une erreur.
2. **La pente sous la porte était mal comptée.** Un virage vers l'amont doit aussi retenir la pente
   latérale, et une pente raide presse moins les skis sur la neige. Aux portes 24 à 26 de Cortina, le dévers
   est de 16 à 36 %. Aux portes 46 à 48 d'Adelboden, il atteint 40 %.
3. **Des virages étaient placés là où l'on vole.** En l'air, les skis ne dirigent rien. La porte 28 de Cortina
   tombait sur une réception après 0,57 s de vol.
4. **Le pilote de référence choisissait sa vitesse comme sur du plat.** Il ignorait le dévers, la raideur
   et l'allègement sur les bosses. Il arrivait trop vite à la porte 15 du géant et à la porte 16 de Wengen
   (trois vols d'affilée avant un virage, 7 à 10 m d'écart).
5. **Slalom : des verticales trop serrées et un pilote trop mou.** Entre deux portes verticales de 4,2 à 5 m,
   la ligne demandait un rayon de 6 m, et le ski en tient 9 au mieux à cette vitesse. Un virage y dure
   0,7 s : le pilote avait encore 0,5 m de retard en arrivant au piquet.

## Règles du traceur (`course-setter.ts`, `measured-gate-sets.ts`)

| Règle | Champ | Super-G | Géant | Slalom | Descente |
|---|---|---|---|---|---|
| Charge de virage prévue | `aMaxG` | 1,6 → 1,2 g | 1,6 → 1,4 g | 1,6 → 1,4 g | 1,5 → 1,3 g |
| Dévers retiré de cette charge | `deversLoad` | oui (nouveau) | oui | oui | oui (nouveau) |
| Raideur comptée aussi | `pitchLoad` | non | oui | oui | oui |
| Virage limité en vol et à la réception | `landingSwingM` | 2 m | – | – | 2 m |
| Intervalle minimal entre portes | `minStepM` | 30 m | – | – | – |
| Porte décalée | `delayGapM` | 25–32 → 36–44 m | – | – | – |
| Ligne naturelle sur un mur en dévers | `wallShiftM` | – | – | – | 7 m |
| Largeur des portes verticales | `verticalWidthM` | – | – | 4,2–5 → 5,3–5,9 m | – |

Le vol est prévu par `landings()` : le skieur quitte la neige sur la pente des derniers mètres et suit une
parabole. Au-delà de 0,3 s de vol, la zone va de l'envol à 0,8 s après la réception.

Tous les tracés restent dans le règlement FIS (ICR, édition du 17 novembre 2026) :
`node scripts/export-gate-tables.mjs` donne 0 écart sur les 187 portes, et `tests/trace-fis.test.ts` passe.
Les tables de `docs/traces/` sont à jour. Le nombre de portes et de changements de direction ne change pas.

## Pilote de référence (`race-line-driver.ts`)

> **Depuis le 25 décembre 2026**, il connaît aussi sa vitesse dans un virage plus serré que le rayon de ses skis, et ses
> marges ont changé : voir [VITESSE_REELLE.md](VITESSE_REELLE.md). Le tableau ci-dessous est l'ancien réglage.

Dans un virage de courbure `c`, les skis doivent donner `v²·c` plus la pente latérale vers l'aval. Leur
prise est proportionnelle à ce qui les presse sur la neige : cosinus de la pente, moins l'allègement
`v²·courbure de la bosse / g`. La vitesse prévue est la plus haute qui respecte ce bilan, avec freinage
anticipé. En l'air, le pilote garde les skis à plat.

| | Part de la prise utilisée | Compte le terrain | Anticipation | Gain d'écart à la ligne |
|---|---|---|---|---|
| SL | 66 % (50 % avant le 22 décembre) | oui, freinage compris | 0,28 s | 4 |
| GS | 72 % (60 % avant le 22 décembre) | oui, freinage compris | 0,35 s | 2 |
| SG | 50 % | non | 0,35 s | 2 |
| DH | 55 % | oui | 0,35 s | 2 |

Le Super-G garde le calcul simple. Avec le bilan complet, les joueurs simulés finissent 16 fois sur 16,
mais en 96,7 s au lieu de 93,3 s, plus loin du temps réel. L'assistance au pilotage lit la même vitesse prévue.

## Valeurs essayées

Super-G, joueurs simulés, manches propres : charge 1,15 g 27/33 ; 1,2 g 32/41 sans règle de réception, 35/41
avec un écart limité à 2 m, 28/41 à 2,5 m, 31/41 à 3 m ; 1,25 g 22/33 ; porte décalée à 32–40 m 26/41, à 40–48 m
29/41. Géant libre avec le nouveau pilote : 1,3 g 0/6 ; 1,4 g 6/6 en 83 s ; 1,5 g 6/6 en 86 s ; 1,6 g 6/6 en 99 s.

## CI

La suite unitaire est verte (407 réussis, 9 ignorés). Les onze étapes
« Authorize … with known gameplay failures » de `.github/workflows/ci.yml` sont supprimées : une publication
demande de nouveau que tous les tests unitaires et navigateur passent.

## Limites

- Les positions réelles des portes de 2026 ne sont pas publiées : ces tracés restent calculés.
- Corrigé le 22 décembre 2026 : le slalom en course libre passe les 64 portes ([CHANGEMENT_DE_CARRE.md](CHANGEMENT_DE_CARRE.md)).
- La porte 5 de Wengen, juste après le Hundschopf (dévers de 50 à 78 % et deux vols à 45 km/h), reste la plus
  sensible : de petits changements de tracé suffisent à la faire manquer.
- Le temps de référence du Super-G (88,5 s) reste 5 s au-dessus du temps réel.

## Reprendre

`npx vitest run tests/joueurs-simules.test.ts tests/measured-courses.test.ts --disable-console-intercept`
affiche les temps et les portes. Juger un réglage sur plusieurs manches bruitées, jamais sur une seule : une
manche isolée peut basculer pour un centimètre.
