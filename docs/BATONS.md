# Bâtons du skieur

> **Depuis le 27 décembre 2026**, le côté de la jambe se lit sur la charnière du genou et non à l'horizontale : dans un virage très penché, le bâton
> extérieur ne saute plus. Voir [VRAIS_VIRAGES.md](VRAIS_VIRAGES.md).

> Le dessin du skieur a été refait le 24 décembre 2026 : [SKIEUR.md](SKIEUR.md). `src/render/held-pole.ts` et son test sont remplacés par `src/render/racer/arms.ts`, `clear.ts` et `tests/racer-pole.test.ts`.

Les bâtons ne traversent plus le skieur, ses skis ni la neige, en course comme après une chute en super-G. En slalom, ils sont
droits et pendent le long des chaussures.

![Avant et après, en course](references/batons/en-course.jpg)

![Avant et après, une chute en super-G](references/batons/chute.jpg)

## Le problème

Les bras évitaient déjà le corps, mais personne ne vérifiait les bâtons. L'audit anatomique les mesure maintenant. Sur la
version publiée, il trouve :

| Part de la descente avec un défaut | Slalom | Géant | Super-G | Descente |
| --- | --- | --- | --- | --- |
| Bâton dans le corps (jusqu'à 12 cm) | 68 % | 81 % | 93 % | 92 % |
| Pointe sous la neige (jusqu'à 39 cm) | 5 % | 9 % | 2 % | 4 % |

Trois causes :

1. La direction du bâton venait de la mécanique, qui ne connaît pas la forme du corps.
2. En slalom, la garde des bras montait trop les mains : l'avant-bras pointait 48° au-dessus de l'horizontale. Le bâton
   était presque parallèle à l'avant-bras et le touchait sans arrêt.
3. Le bâton courbé, fait pour contourner le corps en recherche de vitesse, servait aussi en slalom.

## Ce qui change

- **Bras et bâton sont placés ensemble** (`holdPole`, `src/render/athlete.ts`). S'il reste moins de 5 cm, ils s'écartent peu
  à peu. S'il n'y a plus de place, le jeu prend le plus petit mouvement qui libère le bâton, puis seulement une autre position.
- **Le bâton passe sous le bras**, jamais par-dessus l'épaule, sauf s'il ne reste rien d'autre.
- **Dans un virage penché**, les bâtons partent vers l'arrière au lieu de descendre vers la neige qui remonte.
- **Slalom** : bâtons droits, coude ouvert de 40° de plus, mains plus basses et plus en avant. Dans les autres
  disciplines, hors recherche de vitesse, la même correction s'applique à 60 %.
- **La courbure** du bâton de géant, super-G et descente est tournée vers l'extérieur, le creux contre les hanches.
- **Après une chute** (`layPole`), chaque bâton se pose sur la neige à côté du corps. La main tourne avec lui.
- La forme du bâton et ses distances sont dans `src/render/held-pole.ts`.

C'est une correction de dessin : les forces, les temps et la commande ne changent pas.

## Mesures

Descente complète du pilote automatique, une mesure toutes les 50 ms :

| Après | Slalom | Géant | Super-G | Descente |
| --- | --- | --- | --- | --- |
| Mesures avec un défaut | 0 sur 1124 | 0 sur 1620 | 0 sur 2155 | 0 sur 1690 |
| Plus petite distance au corps ou aux skis | 6 mm | 6 mm | 6 mm | 6 mm |
| Plus petite hauteur sur la neige | 6 mm | 6 mm | 13 mm | 9 mm |
| Vitesse de rotation du bâton, 95e centile (avant) | 120°/s (75) | 95°/s (82) | 59°/s (69) | 61°/s (57) |
| À-coups de plus de 7° en une image (avant) | 14 (0) | 0 (0) | 1 (0) | 3 (0) |

- Slalom : avant-bras médian à 29° au-dessus de l'horizontale au lieu de 48° ; main à 1,18 m de la neige au lieu de 1,24 m.
- Cinq types de chute en super-G : aucun défaut, bâtons compris.
- Coût par image dans le conteneur, sans carte graphique : 0,1 à 0,2 ms au milieu, 0,4 ms au 95e centile, 11 ms au pire
  en slalom et 6 ms en super-G.

## Tests

- `tests/held-pole.test.ts` : forme du bâton, distance au corps, passage sous le bras.
- `athlete-biomechanics`, `athlete-disciplines` et `collision-v4` exigent aussi `poleClearance` et `poleHeight` positifs.
  `finish-moods` les vérifie par la liste des défauts. Aucun seuil existant ne change.

## Limites

- Il reste 14 à-coups par manche de slalom, soit un toutes les quatre secondes environ, quand le bâton doit changer de
  côté de l'avant-bras. Avant, il n'y en avait pas, parce que le bâton passait à travers.
- L'angle du poignet n'est pas vérifié. En recherche de vitesse, le bâton est à environ 29° de l'avant-bras : une vraie main
  desserre les doigts pour cela, celle du jeu reste fermée.
- Pendant une poussée au départ, la pointe peut être dans la neige : l'audit l'accepte tant que le bâton est planté.
- Les chutes des quatre disciplines sont testées depuis le 23 décembre 2026
  ([détails](JALON5_COLLISIONS.md#chutes-dans-les-quatre-disciplines-23-décembre-2026)).
- L'allure reste à juger par un œil de skieur.

## Sources

- Bâtons droits en slalom, courbés en super-G et en descente pour suivre le corps en recherche de vitesse, droits ou un peu
  courbés en géant : [Ski pole](https://www.wikipedia.org/wiki/Ski_pole),
  [Poles and Pole Straps](https://medium.com/alpine-race-method-for-adults/poles-and-protective-equipment-61455e16b0a1).
- Coudes un peu pliés, mains devant à hauteur de taille :
  [Outside](https://www.outsideonline.com/health/training-performance/skiing-pro-techniques-training-tips/?scope=anon).
  Avant-bras un peu relevés, coudes bas :
  [Neveitalia](https://en.neveitalia.it/tecnica/parti-del-corpo/video/la-giusta-postura-delle-braccia-vediamola-con-valerio-malfatto).
- Ces pages ont été lues par leur extrait de recherche. Les angles choisis (40°, 34°) sont des réglages du jeu.
