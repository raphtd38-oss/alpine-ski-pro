# Position de vitesse : basse, calme, et des skis qui battent

28 décembre 2026. Suite de la demande du propriétaire : améliorer « surtout le réalisme, la physique, le skieur, toutes les
disciplines ». Cette page parle de la descente et du super-G, là où l'air freine le plus.

![Le même instant, avant et maintenant](captures/position-de-vitesse/avant-apres.jpg)

## En bref

- Le coureur se met vraiment en boule : dos à plat, cuisses presque couchées, mains devant le visage.
- Il y passe autant de temps que de vrais coureurs, et il reste calme.
- À grande vitesse, l'avant et l'arrière de ses skis battent sur les petites bosses.

| | Super-G | Descente |
|---|---|---|
| Temps passé en position basse : avant | 1,6 % | 5,3 % |
| Maintenant | **15,8 %** | **38,6 %** |
| Mesuré sur de vraies courses | 16,2 % | 36,8 % |
| Haut du casque au-dessus de la neige : avant | 1,33 m | 1,27 m |
| Maintenant | **1,07 m** | **1,09 m** |
| Hanche extérieure au plus ouvert : avant → maintenant (mesuré) | 110 → 97° (106 ± 9) | 105 → 91° (89 ± 6) |
| Hanche intérieure au plus plié : avant → maintenant (mesuré) | 68 → 58° (70 ± 6) | 60 → 54° (66 ± 3) |

Valeurs du coureur de référence sur une course entière. Les hauteurs sont des médianes, en position complète.

Depuis le 2 janvier 2027, son dos s'arrondit davantage et son bassin bascule moins ([DOS.md](DOS.md)) : 16,2 et 41,0 % du temps en position
basse, casque à 1,06 et 1,08 m, hanche intérieure à 61 et 55°. La hanche extérieure s'ouvre trop : 114 et 106°.

« Position basse » a ici le sens de Gilgien et al. (2018) : le centre de masse suit un rayon de plus de 125 m et l'antenne du
casque est à moins de 0,6 fois la taille du coureur plus 6 cm de la neige. Pour notre coureur de 1,82 m : 1,15 m. Je compte 3 cm
entre l'antenne et le haut du casque, donc 1,12 m.

## Pourquoi il était trop haut

1. **Le dos était compté depuis la verticale.** Sur une pente de 20°, un dos penché de 79° se dresse encore de 31° au-dessus de la
   neige. Or l'air arrive le long de la neige. Le dos est maintenant compté depuis les skis : 70°, sur le plat comme dans le raide.
2. **Les genoux se pliaient trop peu** : 82° en super-G et 88° en descente. Ils visent 95° et 100°. Des cuisses dressées coûtent
   plus d'air qu'un dos relevé : 1,2 % par degré contre 0,8 % (Elfmark et al. 2021).
3. **Le dos servait de balancier.** Il se relevait à chaque bosse pour garder l'équilibre. Dans la position de vitesse, les jambes
   prennent maintenant les bosses et le dos garde 20 % de ce jeu : il bouge de 9°, sur neuf dixièmes du temps.
4. **Il se redressait dès 18° de carre.** Les descendeurs, eux, tournent doucement sans quitter leur position : leurs hanches
   restent pliées dans le virage (Alhammoud et al. 2020). Il commence maintenant à s'ouvrir à 28° et finit à 45°.
5. **Hors de la position de vitesse, son dos était trop droit** pour ces deux disciplines : 44 et 52° avant, 54 et 64° maintenant,
   et il se plie davantage quand les jambes se plient.

La tête suit : le cou peut se relever de 67° au lieu de 62°, dans la limite de l'audit (70°). Le regard passe 21 à 22° sous la ligne
de neige ; les yeux font le reste.

Le slalom et le géant gardent leurs postures de virage. Seul leur dos en position de vitesse est, lui aussi, compté depuis les skis.

## Les skis battent

Devant la chaussure et derrière elle, un ski est une lame tenue par un bout. Une bosse qui passe plus vite que la lame ne peut
suivre la jette en l'air, et elle retombe. `src/render/racer/flutter.ts` calcule ce mouvement 360 fois par seconde pour les quatre
bouts : une masse, un ressort, un peu d'amortissement, et la neige qui pousse mais ne tire jamais.

| Hauteur de la spatule, 95 % du temps sous | 60 à 80 km/h | 80 à 100 km/h | Plus de 115 km/h |
|---|---|---|---|
| Géant | 19 mm, 14 fois par seconde | — | — |
| Super-G | 19 mm, 16 fois | 23 mm, 18 fois | 28 mm, 21 fois |
| Descente | 10 mm, 16 fois | 20 mm, 18 fois | 25 mm, 22 fois |

- Plus il va vite et moins il est chargé, plus il bat. Sur une carre chargée, il reste plus près de la neige : 11 mm. Au slalom, à
  35 km/h, il bat peu et lentement : 11 mm, 7 fois par seconde.
- Dans la neige fraîche, il bat moins. En l'air, il s'arrête en moins d'une demi-seconde.
- **C'est seulement montré.** Les forces du virage viennent toujours du ski entier : les temps ne changent pas.
- Il est calculé au moment du dessin. Un ralenti ne garde que 30 images par seconde, trop peu pour un mouvement aussi rapide : il
  refait donc le calcul, et c'est là qu'on le voit le mieux.

Les fréquences visées viennent de Spörri et al. (2017) : les tibias tremblent surtout entre 10 et 20 Hz, les skis entre 15 et 25.
La taille des petites bosses (0,45 et 1,1 m), leur hauteur et l'amortissement de la lame sont **mes hypothèses** : je n'ai pas trouvé
de mesure publiée que je puisse lire.

## Temps de course

Le coureur de référence met le même temps, au dixième : 83,1 s en super-G et 69,6 s en descente. Ses jambes plus pliées changent un
peu ses appuis. Les 104 adversaires de ces deux disciplines ont donc recouru leur piste ([ADVERSAIRES.md](ADVERSAIRES.md)). Dans
chaque discipline, 263 courses simulées (au clavier et à la souris, de 0 à 0,28 s de réaction, avec ou sans frein) passent toutes les
portes, comme avant.

## Tests

- `tests/position-de-vitesse.test.ts` : part du temps en position basse, hauteur du casque, dos, calme, regard et hanche intérieure, contre
  les mesures ; les deux hanches ensemble sont dans `tests/dos-rond.test.ts`. Il échoue sur l'ancienne posture.
- `tests/skis-qui-battent.test.ts` : fréquence, hauteur, effet de la vitesse, de la charge et de la neige fraîche, jamais sous la neige,
  arrêt en l'air.
- `tests/posture-forces.test.ts` : la limite du dos hors de la position de vitesse passe de 55 à 72° en super-G et de 63 à 82° en
  descente. L'ancienne limite recopiait l'ancienne posture ; les hanches mesurées demandent un dos plus plié. Slalom et géant :
  inchangés.

## Sources

- Gilgien M., Kröll J., Spörri J., Crivelli P., Müller E. (2018). *Application of dGNSS in Alpine Ski Racing*. Front. Physiol. 9:145.
  <https://doi.org/10.3389/fphys.2018.00145>
- Alhammoud M. et al. (2020). Angles des genoux et des hanches de 253 courses. Front. Sports Act. Living 2:56.
  <https://doi.org/10.3389/fspor.2020.00056>
- Elfmark O. et al. (2021). *Aerodynamic investigation of tucked positions in alpine skiing*. J. Biomech. 119, 110327 (résumé lu).
  <https://uis.brage.unit.no/uis-xmlui/handle/11250/3051286>
- Spörri J. et al. (2017). *The Use of Body Worn Sensors for Detecting the Vibrations Acting on the Lower Back in Alpine Ski Racing*.
  Front. Physiol. 8:522. <https://doi.org/10.3389/fphys.2017.00522>

## Limites

- La jambe intérieure est encore 9 à 11° trop pliée à la hanche, dans les deux disciplines.
- Aucune étude lue ne donne l'angle des genoux en position de vitesse. 95 et 100° sont choisis pour que la hauteur du casque et le temps
  passé en bas soient ceux des mesures.
- La résistance de l'air dépend de la commande du joueur, pas de la posture dessinée.
