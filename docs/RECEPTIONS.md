# Réceptions et neige écrasée

> **Depuis le 27 décembre 2026**, la neige damée s'écrase pour de bon au-delà de 8 mm et ne renvoie plus le skieur. Il garde ses skis sur la neige à
> Wengen ; les grands sauts viennent de la touche Espace (1 s de vol sur la bosse à 740 m du départ). Le relief relevé en été ne contient
> pas les sauts que les organisateurs façonnent dans la neige, et aucun n'est inventé : voir [VRAIS_VIRAGES.md](VRAIS_VIRAGES.md).

> **Depuis le 25 décembre 2026**, le skieur garde ses skis au sol sur les bosses et prépare sa réception en l'air, genoux à 43°. Les mesures
> de cette page datent d'avant : voir [VITESSE_REELLE.md](VITESSE_REELLE.md).

23 décembre 2026. À Wengen, un joueur au clavier qui ne freinait jamais tombait une fois sur trois, le plus souvent au
même endroit : vers 780 m de course. Il s'y envolait à plus de 2 m, touchait la neige, rebondissait et partait en travers.

![Le même joueur simulé avant et après, au passage du tunnel de Wengen](captures/receptions/avant-apres-tunnel.jpg)

## Deux causes

**La neige renvoyait le skieur.** Elle réagissait comme un ressort : une réception à 9 m/s le relançait vers le haut à
3,6 m/s, puis il repartait en l'air pendant un tiers de seconde. Il se reposait alors sans carre, les skis de travers.

**La piste avait une marche de 2,5 m.** Le relevé d'altitude suit le sol. À 770 m de course, un chemin passe sous la
piste par un petit tunnel : le relevé y creuse un fossé et la pente passe de 65 % à 20 % en 15 m. L'hiver, ce passage est
recouvert de neige.

## Ce qui change

- `src/game/athlete/dynamics.ts` : au-delà de 20 mm de neige tassée, la couche reste écrasée. Elle porte le skieur, mais
  ne lui rend plus son élan. Dans un virage ou sur une petite bosse, rien ne change.
- `src/game/veneto-terrain.ts` et `src/game/course-v4.ts` : `coverUnderpasses` recouvre le passage du tunnel jusqu'à la
  droite qui joint ses deux bords. Elle ajoute de la neige et n'en enlève jamais. Le terrain dessiné et le terrain skié
  restent le même fichier.
- Aucune porte n'est déplacée et les records restent valables.

Des quatre pistes, seule celle de Wengen a un tunnel sous son tracé.

## Mesures

Chute d'une hauteur donnant 9 m/s d'impact, sur une pente régulière :

| | Descente | Géant | Slalom |
|---|---|---|---|
| Vitesse de renvoi (m/s) | 3,6 → 2,2 | 3,5 → 2,2 | 3,3 → 2,1 |
| Deuxième vol (s) | 0,35 → 0,13 | 0,27 → 0 | 0,17 → 0 |

De 3 à 7 m/s d'impact, le résultat est le même qu'avant.

Passage du tunnel, douze joueurs au clavier avant et après :

| | Avant | Après |
|---|---|---|
| Pente sur le passage | 63 à 68 %, puis 17 à 24 % | 34 à 41 % |
| Hauteur du vol, 20 m plus bas | 0,87 à 2,30 m | 0,01 à 0,10 m |
| Chutes à la réception | 5 | 0 |

Descente entière, sans jamais freiner, sans assistance, rythme Calme. « Propre » : toutes les portes passées.

| Joueurs simulés | Avant | Après |
|---|---|---|
| Clavier, trois séries de 32 | 22, 27 et 26 propres | 28, 32 et 32 propres |
| Souris, 16 | 15 propres | 16 propres |
| Clavier lent (0,28 s de retard, 8 % d'erreur), 16 | 9 propres | 14 propres |

Sur 48 descentes, les skis se posent à moins de 3,3° de la trajectoire, contre 93° au pire avant. Slalom, géant et
super-G ne bougent pas.

## Limites

- Les chutes qui restent en descente ont lieu aux portes 8 et 20 à 22.
- La hauteur exacte de la neige au-dessus du tunnel n'est pas publiée. La droite entre les deux bords est une estimation.
- Les 20 mm à partir desquels la neige reste écrasée sont un réglage du jeu, pas une mesure de cette piste.
- Des joueurs simulés comparent deux versions. Ils ne prédisent pas ce que fera une personne.

## Sources

- M. Mössner et ses collègues, *Modeling the ski-snow contact in skiing turns using a hypoplastic vs an elastic
  force-penetration relation*, Scandinavian Journal of Medicine & Science in Sports 24(3), 577-585, 2014 : la neige garde
  presque l'enfoncement de la charge maximale. [Notice](https://lida.sport-iat.de/twm/Record/4031752?lng=en), consultée
  par son résumé.
- OpenStreetMap, tunnel du Mendelssohnweg (way 225747616), lu dans Overture Maps, version 2026-11-18.0, licence ODbL.

## Fichiers

`tests/reception.test.ts` vérifie la neige écrasée, la pente au-dessus du tunnel et les réceptions en course. Il échoue sur
l'ancienne version. L'outil `tests/reglage-des-portes.test.ts` accepte maintenant `VIRAGES` (part des virages de départ à
garder) et `HASARD` (graine). Les portes qu'il proposait pour la descente et le géant n'étaient pas meilleures sur
d'autres joueurs : elles ne sont pas retenues.
