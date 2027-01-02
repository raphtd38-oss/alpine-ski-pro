# Chutes : les skis se détachent

28 décembre 2026. Suite de la demande du propriétaire : améliorer « surtout le réalisme, la physique, le skieur, toutes les
disciplines », et se servir beaucoup de Blender.

![Un ski se détache pendant une chute](captures/fixations/chute.jpg)

## En bref

- Dans une chute violente, une fixation peut s'ouvrir. Le ski part seul, son frein s'ouvre, il glisse et s'arrête.
- Dans une petite chute, les skis restent aux pieds, comme avec de vraies fixations de course, réglées très dur.
- La fixation est nouvelle, modelée dans Blender : plaque, butée, talonnière à levier, frein.
- Au ralenti, le ski repasse exactement au même endroit.

| 600 chutes prises tout au long des courses, suivies 5 s | Slalom | Géant | Super-G | Descente |
|---|---|---|---|---|
| Un ski au moins se détache : avant | jamais | jamais | jamais | jamais |
| Maintenant, sur 150 chutes | **8** | **11** | **18** | **21** |
| Chutes à moins de 32 km/h, sur 56 | 0 | 0 | 0 | 0 |

## La nouvelle fixation

![La fixation, avant et maintenant](captures/fixations/avant-apres.jpg)

L'ancienne était un bloc sans détail. La nouvelle est faite par un script de Blender (`scripts/racer/binding.py`), en deux
versions : une dense, dont on tire le relief et les ombres, et une légère pour le jeu.

![Les deux versions vues dans Blender](captures/fixations/blender.jpg)

- La plaque de course, vissée au ski.
- La butée, avec ses deux mâchoires et sa fenêtre de réglage.
- La talonnière, sur son rail, avec son levier.
- Le frein : une pédale sous le talon et deux bras.

Trois pièces bougent : le frein descend, sa pédale remonte et la talonnière bascule quand la chaussure s'en va. Pour cela, le
squelette passe de 39 à 47 os. Le fichier du coureur pèse 6,5 Mo et compte 86 400 triangles, contre 88 706 avant.

## Quand s'ouvre-t-elle ?

La chaussure est tenue par des ressorts. Elle tourne un peu dans sa fixation, qui la lâche au bout de sa course.

| | Valeur | D'où elle vient |
|---|---|---|
| Réglage : slalom, géant, super-G, descente | 18, 18, 20, 22 | Fixations de course faites pour 14 à 24 ou 20 à 30. Le réglage de chacun n'est pas publié : **mon choix**. Le slalom était à 16 : 3 petites chutes sur 166 y déchaussaient. À 18, aucune sur 90 (2 janvier 2027). Les parts de chutes qui déchaussent, plus haut, datent du réglage à 16 |
| Couple qui ouvre la butée | 10 N·m par unité | De mémoire, **non vérifié** |
| Couple qui ouvre la talonnière | 38 N·m par unité | 194 à 271 N·m pour un réglage de 6 |
| Course de la butée, de la talonnière | 22 mm, 28 mm | Fiches d'une fixation du commerce |

- Rien ne lâche un coureur jeté en arrière. C'est la faiblesse connue des vraies fixations.
- **La jambe s'enroule d'abord.** Une jambe est plus souple qu'une fixation de course. Le couple n'arrive à la fixation que si la
  neige retient le ski sur une certaine distance : 15 cm environ, **valeur choisie**. À 100 km/h c'est immédiat. Au pas, le ski a le
  temps de se dégager. Sans cette règle, une chute à 4 km/h pouvait ouvrir une fixation réglée à 18.
- Un ski qui pique du bout ou se plante sur sa carre accroche plus la neige. C'est ce qui le tord. Ces frottements sont aussi
  **mes valeurs**.

### Combien de fois ?

Je n'ai trouvé aucun chiffre publié pour toutes les chutes de Coupe du monde. Sur vingt chutes filmées où un genou a été blessé, les
fixations se sont ouvertes trois fois, et après la blessure. Une fois sur sept, dans des cas graves. Ici : une chute sur dix, toutes
gravités confondues, et deux sur quinze en descente et en super-G.

## Le ski seul

- Il garde sa vitesse, tourne, rebondit et tombe comme un solide de 4 kg.
- Son frein le retient. La norme demande qu'il ralentisse un ski sur une pente de 28°. Ses bras frottent donc à plus de 0,53 fois le
  poids du ski : 0,8 ici. Lâché à 8 m/s sur cette pente, le ski s'arrête au bout de 31 m.
- Couché sur le côté, son frein en l'air, il file. En descente, l'un d'eux garde 33 m/s pendant trois secondes.
- Il ne traverse ni le coureur ni les filets.
- Il laisse sa propre trace, fine, et jette sa propre neige. La trace du coureur reste la sienne.

J'ai suivi 22 skis perdus jusqu'à l'arrêt :

| | Slalom | Géant | Super-G | Descente |
|---|---|---|---|---|
| Skis suivis | 4 | 2 | 8 | 8 |
| Distance parcourue seul | 8 à 30 m | 80 et 107 m | 21 à 173 m | 40 à 125 m |
| Temps avant l'arrêt | 2 à 4 s | 6 et 12 s | 3 à 10 s | 4 à 7 s |

- **Un ski perdu roulait sans jamais s'arrêter.** Il dévalait la pente en tournant sur lui-même comme une bûche, à 13 km/h, et ses
  points de contact ne frottaient plus. En vrai, il s'enfonce un peu à chaque tour. La neige prend maintenant 4,5 cm fois son appui
  à ce qui roule. C'est **ma valeur** : celle qui arrête une roue haute comme la fixation, 8 cm, sur la pente de 28° de la norme.

## Vérifier

- `tests/fixations.test.ts` : la fixation s'ouvre à son réglage et jamais vers l'arrière, le frein passe sous la semelle et arrête le
  ski dans l'essai de la norme, 36 chutes prises dans les courses gardent un corps entier et des skis sur la neige et dans les filets,
  les petites chutes ne déchaussent pas, un ski qui roule finit par s'arrêter, le ralenti rend les mêmes places.
- `tests/neige-projetee.test.ts` : la trace et la neige du ski seul.
- `tests/browser/game.spec.ts`, `superg.spec.ts` et `athlete-anatomy.spec.ts` attendent maintenant 47 os. C'est le squelette qui a changé.

## Limites

- Le ski est rigide pendant la chute : il ne plie pas quand il tape.
- Un ski parti loin du coureur n'a qu'une ombre grossière. Près de lui, elle est nette depuis la correction suivante :
  [OMBRES.md](OMBRES.md).
- La fixation ne s'ouvre qu'une fois : personne ne vient ramasser le ski.
- Le coureur ne cherche pas à relever ses skis, comme le font les vrais.
- Calculer une chute prend toujours environ 3 ms par image dans le conteneur de développement.

## Trouvé en chemin

En descente, une image d'une chute montrait un corps emmêlé pendant un soixantième de seconde. Avant chaque image, une dernière passe
remet les pièces du corps en place, toutes au même poids. Quand le dos est plié à fond, elle pouvait éloigner le buste un peu plus à
chaque tour. Elle repart maintenant avec les vrais poids dès qu'elle s'emballe. Sur les 600 chutes, aucune image n'est fausse.

## Sources

Je n'ai lu que des extraits de celles marquées d'une étoile : elles ne s'ouvrent pas depuis cette machine.

- [Shea et al., Orthopaedic Journal of Sports Medicine, 2014](https://pmc.ncbi.nlm.nih.gov/articles/PMC4555526) : cite l'étude de Bere et al.
  sur vingt chutes filmées de Coupe du monde. Dans dix-sept, les fixations ne se sont pas ouvertes.
- [FIS, analyse vidéo de quatre blessures du genou, 2012-2013](https://assets.fis-ski.com/f/252177/5e09a8518a/reportaclvideoanalysisfisiss2012-13season_neutral.pdf) * :
  aucune ouverture dans trois cas, une après la blessure dans le quatrième.
- [Nimmervoll et al., Frontiers in Sports and Active Living, 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8077231) : la butée s'ouvre de côté, la talonnière
  vers le haut, le réglage suit la norme ISO 11088, et les chutes en arrière avec torsion n'ouvrent souvent rien.
- [ISO 11087, freins de ski, 2015](https://standards.iteh.ai/catalog/standards/iso/89a428e3-1403-410a-82bb-7a7562f3eb01/iso-11087-2015) * et
  [édition de 1997](https://cdn.standards.iteh.ai/samples/19074/eb17da26dd00451da99fb01a66b95a61/ISO-11087-1997.pdf) * : essai sur une pente
  de 28° environ. Le frottement de 0,53 est ma déduction.
- [ISO 8061, réglage](https://www.iso.org/standard/75609.html) *
- [Atomic Icon 30](https://www.atomic.com/en/shop-emea/icon-30.html) * : réglage de 20 à 30.
- [Ski Magazine, All about DIN](https://www.skimag.com/gear/all-about-din) * : 194 à 271 N·m vers l'avant pour un réglage de 6.
- [Look Pivot, courses élastiques](https://www.evo.com/en-ca/alpine-ski-bindings/look-pivot-20-15-gw) * : 45 mm à la butée, des deux côtés
  ensemble, et 28 mm au talon.
