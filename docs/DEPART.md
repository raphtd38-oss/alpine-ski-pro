# Départ : rampe, appui sur les bâtons, poussées et caméras

> Le dessin des poussées a été refait avec le skieur le 24 décembre 2026 : [SKIEUR.md](SKIEUR.md). La physique du départ n'a pas changé.

23 décembre 2026. Le propriétaire, vidéo à l'appui : « là le départ, il n'y a rien de réaliste ». En super-G, le skieur
allait à 4 km/h trois secondes après le signal. Il est maintenant à 33.

![Les poussées vues de côté, avant et après](captures/depart-portillon/poussees-avant-apres.jpg)

## Causes

**La piste ne descendait pas.** Le palier de la cabane était taillé dans le relevé, qui a un point tous les 5 m. À cette
finesse, il devait continuer à plat 3 m après la tige du portillon. Le skieur y rampait pendant trois à quatre secondes.

**Les bâtons poussaient à peine.** Chacun donnait au plus 170 N et sortait de la neige dès que la main arrivait à la
hanche. Un vrai coureur pousse jusqu'à ce que ses bras soient loin derrière lui.

**Le skieur n'attendait pas sur ses bâtons.** Il se tenait droit, les bâtons derrière lui et les skis en biais.

**Les caméras visaient son ancienne place.** Il attend à 3,83 m depuis le jalon 1, elles étaient réglées sur 3 m. Le plan
« Au portillon » montrait donc le coureur suivant. Un dégradé sombre couvrait aussi le bas de l'écran pendant toute la course.

## Ce qui change

**Rampe** (`startDeck`, `src/game/veneto-terrain.ts`). Le palier a sa propre grille, un point tous les 50 cm, raccordée au
relevé à 2 mm près. Il s'arrête 25 cm après la tige et plonge dans la pente mesurée, avec un bord arrondi sur 1,5 m. La
neige affichée et la neige skiée restent la même.

**Attente** (`gateStance` et `plantInGate`, `src/game/athlete/start-push.ts`). Les bâtons sont plantés devant la tige. Le skieur
respire, se baisse, recule bras tendus, puis se jette en avant dans la dernière demi-seconde. Sa posture tient compte du
poids porté par les bâtons.

**Poussées** (`pushArms`, même fichier). La pointe est fixe dans la neige et la main reste sur la poignée : c'est l'avancée
du corps qui donne l'angle du bras et du bâton, sans animation. La force va le long du bâton. Elle vaut 300 N à l'arrêt,
15 % de plus en slalom et en géant, et baisse avec la vitesse jusqu'à zéro à 12 m/s. Chaque main lâche quand son bras est
à 46° derrière la verticale, puis les bras reviennent et frappent de nouveau, tant que le skieur va à moins de 29 km/h. En
dévers, chaque bâton se plante quand sa propre pointe touche la neige.

**Dessin** (`pushPole` et `grasp`, `src/render/athlete.ts`). La main s'écarte juste assez pour que le bras et le bâton
passent à côté des jambes. Une fois lâchée, la pointe sort de son trou et suit le skieur au-dessus de la neige.

**Caméras** (`src/render/worldcup-start-broadcast.ts`). Tous les plans visent la vraie place du skieur, et le dernier le
suit dans la pente. Le film garde sa durée.

![Le film du départ, avant et après](captures/depart-portillon/plans-avant-apres.jpg)

**Écran.** Le dégradé sombre a disparu, les textes ont leur propre fond. Le compte à rebours est placé plus haut et ne
cache plus le skieur. On n'entend plus de bâton frapper la neige pendant l'attente.

## Mesures

Pilote de référence des tests, à la souris, avant puis après. Vitesses en km/h, temps après le signal.

| | 1 s | 2 s | 3 s | 5 s | Manche complète |
|---|---|---|---|---|---|
| Super-G | 1 → 12 | 3 → 23 | 3 → 32 | 17 → 54 | 106,52 → 103,61 s, 41 portes sur 41 |
| Descente | 3 → 12 | 8 → 26 | 14 → 33 | 37 → 56 | 90,05 → 88,20 s, 22 portes sur 22 |
| Géant | 4 → 13 | 7 → 19 | 14 → 21 | 21 → 29 | 84,20 → 82,97 s, 49 portes sur 49 |
| Slalom | 3 → 13 | 7 → 22 | 11 → 24 | 26 → 34 | 61,38 → 58,14 s, 61 portes sur 61 |

- La tige s'ouvre 0,47 s après le signal en slalom et en géant, 0,50 s en super-G et en descente.
- Première poussée : jusqu'à 336 N par bâton en slalom et en géant, 295 N en super-G et en descente. Elle dure environ
  une seconde. Les suivantes sont plus courtes et plus faibles.
- Plus loin sur la piste, le pilote passe aux mêmes endroits à la même vitesse qu'avant.
- 793 images contrôlées par discipline, de l'attente à la fin des poussées : aucune articulation hors de ses limites, aucun
  membre ni bâton dans le corps, les skis ou la neige.
- Une pointe plantée est dessinée à moins d'un centimètre de son trou. Dans le dernier dixième de seconde d'une poussée, le
  bras est tendu et la pointe glisse, de 21 cm au plus.

## Records

Une à trois secondes gagnées au départ rendent les anciens temps injouables. Les tableaux des quatre disciplines repartent
donc de zéro. Le nom, les points et le nombre de courses sont gardés, et les anciens temps restent dans le navigateur. Les
versions sont réunies en haut de `src/game/storage.ts` (`VENETO_LAYOUTS`, `MEASURED_ARCHIVE`).

## Tests

- `tests/depart-portillon.test.ts` : rampe, attente, enchaînement des poussées, ouverture de la tige, cadrage du coureur
  dans chaque plan, archives des temps.
- `tests/browser/depart-portillon.spec.ts` : corps et bâtons dessinés, dans les quatre disciplines.
- `tests/worldcup-tv-start.test.ts` exigeait une caméra pointée à 3 m, l'ancienne place du skieur. Il exige maintenant la vraie.
- `tests/depart-descente.test.ts` exigeait 65 km/h dix secondes après le départ. À cet instant, le skieur est désormais 20 m
  plus loin et ralentit déjà pour la troisième porte. Le test exige 65 km/h en moins de 8 s, atteints en 6,1 s contre 7,8
  avant. La vitesse minimale demandée ensuite ne change pas.

## Sources

- Règlement FIS, article 613.2 : le coureur se tient détendu et prend vite de la vitesse après le départ.
  [ICR 2022](https://assets.fis-ski.com/f/252177/8663e3cdf7/icr_30-03-22_final.pdf),
  [guide américain 2023](https://www.usskiandsnowboard.org/sites/default/files/files-resources/files/2022/2023_Alpine_Guide.pdf).
- Supej, Nedergaard, Nord et Holmberg, 2019, *Journal of Sports Sciences* 37(6), 647-655, lu dans son résumé : la technique
  de départ change le résultat sur le plat, pas sur une rampe raide.
  [Notice](https://www.ucviden.dk/en/publications/the-impact-of-start-strategy-on-start-performance-in-alpine-skiin/)
- Force d'une poussée simultanée : 200 à 400 N par bâton, voir [SLALOM_NERVOSITE.md](SLALOM_NERVOSITE.md).

## Limites

- Pas de pas de patineur. Ils manquent surtout en géant, où la piste ne descend que de 9° au départ.
- Aucune vitesse mesurée sur un vrai départ de Coupe du monde n'a été trouvée pour comparer.
- À essayer par le propriétaire.
