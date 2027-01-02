# Piquets et panneaux : ils cèdent

28 décembre 2026, mains refaites le 2 janvier 2027. Suite de la demande du propriétaire : améliorer « surtout le réalisme, la physique,
le skieur, toutes les disciplines ».

![Les mains dans le piquet, avant et depuis le 2 janvier](captures/dos/mains.jpg)

## En bref

- En slalom, le coureur frappe les piquets de la main, avec la coquille de son bâton. Le plus souvent, c'est la main extérieure : elle
  croise la poitrine. Ils se couchent sous lui et se relèvent derrière.
- En géant, ses mains poussent le panneau : les deux piquets plient, la toile suit.
- Qui passe au travers d'un panneau l'arrache et tombe. Le panneau ne l'arrête plus comme un mur.
- Ce que l'on voit au ralenti et dans les reprises est la même chose qu'en course.

| Coureur de référence, course entière | Slalom | Géant | Super-G | Descente |
|---|---|---|---|---|
| Piquets de virage qui bougent : avant | 5 sur 61 | 11 sur 49 | 5 sur 41 | 0 sur 22 |
| Le 28 décembre, frappés | 50 | 33 | 7 | 0 |
| Maintenant, frappés | **56** | **41** | **8** | **0** |
| Piquets couchés, à plus de 69° : avant | 0 | 0 | 0 | 0 |
| Le 28 décembre | 34 | 15 | 5 | 0 |
| Maintenant | **50** | **38** | **5** | **0** |
| Piquet le plus penché : avant | 8° | 17° | 25° | – |
| Maintenant | 119° | 126° | 117° | – |
| Panneaux arrachés par un coureur qui passe la porte | – | 0 | 0 | 0 |

En super-G et en descente, le coureur passe plus loin des piquets : c'est normal, il va trop vite pour s'y frotter. Ses bras y restent près
du corps, et 2 des 8 panneaux qu'il touche en super-G le sont encore d'abord avec le casque.

## Pourquoi les piquets restaient debout

1. **Le piquet dessiné ne voyait pas le coureur.** Il suivait un ressort que la physique du jeu poussait quand le milieu des skis
   passait assez près. La main, le bras et le tibia dessinés passaient au travers, ou à côté : 33 fois au travers en géant.
2. **Dans une reprise, rien ne le poussait.** Le jeu n'y calcule plus de contacts : les piquets ne bougeaient jamais.
3. **Le coureur de slalom passait trop loin.** Ses skis étaient à 1,00 m du piquet, au milieu du classement des portes. Son bras
   n'y arrivait pas.
4. **Un coureur qui tombait dans un panneau s'arrêtait net.** Un mur invisible le tenait sur la ligne de la porte.

## Ce qui a changé

### Le piquet

Un tube sur une charnière à ressort, au ras de la neige, qui fouette quand on le frappe (`src/render/gates/pole.ts`). Il est
calculé 480 fois par seconde, ou plus quand le coureur est dessus : celui-ci n'avance jamais de plus de 2,5 cm entre deux pas.
Le piquet ne peut pas traverser ce que l'on voit du coureur : bras, coquilles, jambes, chaussures, tronc, tête.

| Piquet | Valeur | D'où elle vient |
|---|---|---|
| Hauteur, diamètre, masse | 1,80 m, 31 mm, 300 g par mètre | Règlement de la FIS, 4.3 |
| Partie qui plie | 20 cm au ras de la neige | 30 cm au plus, 4.3.5 |
| Se relève après 120° | oui, en 0,6 s | exigé, 4.6.1 |
| Raideur du tube | 55 N·m² | études : 20 à 80 |
| Tient debout, puis cède | 10 N·m, puis 5 N·m par radian | **mon choix**, aucune mesure trouvée |
| Frein quand il remonte | sept fois plus fort que dans la chute | idée du brevet EP 0 077 313, **valeur choisie** |

Frappé par une main à 36 km/h, il est à plat 0,16 s après et de nouveau debout 0,6 s plus tard.

### Le panneau

Une toile de 14 × 8 mailles, plus claire au loin, tendue entre les deux piquets (`src/render/gates/panel.ts`). Le vent et le
coureur la poussent, elle se plie et ne s'étire pas. Elle se détache du piquet de virage quand le tronc ou la tête passe par
l'ouverture, au-delà d'un tiers de sa largeur. Elle reste quand seul le piquet est frappé. La FIS teste les panneaux de ces deux
façons.

### Le bras

Le 28 décembre, la mauvaise main frappait : celle de l'intérieur du virage, 46 fois sur 50 en slalom. Les entraîneurs apprennent
l'inverse. La main extérieure croise la poitrine et écarte le piquet, ferme, sans coup de poing. Elle ne le fait que si les skis passent
près de lui.

| Premier contact, coureur de référence | Slalom : avant → maintenant | Géant : avant → maintenant |
|---|---|---|
| Bras extérieur, qui croise | 2 → **37** | 0 → **16** |
| Bras intérieur | 46 → **19** | 25 → **23** |
| Tête, ou une jambe | 2 → **0** | 8 → **2** |

Comment il fait (`src/render/racer/arms.ts`) :

1. **Il voit le piquet venir.** Un piquet qu'il va toucher reste presque dans la même direction pendant qu'il approche, et cette
   direction dit où il passera. Le jeu s'en sert de la même façon. Un dixième de seconde avant le choc, il se trompe de 8 cm en slalom et
   de 12 cm en géant.
2. **Il choisit sa main** quand le geste commence, 0,4 s avant. Le piquet passe devant la poitrine : la main extérieure croise. Il passe
   plus loin, sur le côté : la main intérieure le prend. Il ne change d'avis que s'il s'est nettement trompé.
3. **La main est devant le piquet un dixième de seconde avant le choc**, à 42 ou 48 cm devant l'épaule. Elle y reste un vingtième de
   seconde, puis revient.
4. Le bras qui croise passe en premier. L'autre lui laisse la place.

Le geste reste humain : la main la plus vive va à 7,9 m/s dans le corps, et ses accélérations restent celles des autres gestes.

La première version de ce geste prévoyait le piquet par sa vitesse. Elle se trompait de 15 à 45 cm un dixième de seconde avant le choc et
corrigeait d'un coup : les tests des mouvements brusques l'ont refusée.

### Les portes du slalom

47 portes sur 61 se rapprochent du coureur, de 29 cm en moyenne et de 39 cm au plus. Sa trajectoire ne change pas. Ses skis
passent maintenant à 0,73 m du piquet, au milieu du classement, et jamais à moins de 0,57 m. Une étude de coureurs conseille
0,40 m ou plus (Goodwin). Du coup les portes sont aussi plus décalées : 1,83 m en moyenne au lieu de 1,41.

Depuis le 2 janvier 2027, les skis passent à 0,59 m et les portes sont décalées de 2,35 m : [SLALOM_REEL.md](SLALOM_REEL.md).

Les règles de la FIS tiennent toujours : distances entre piquets, ordre des portes, largeurs, marge aux filets.

### Ce que cela lui coûte

Chaque piquet prend au coureur l'élan qu'il reçoit, et pas plus (`src/game/poles.ts`).

| Contact | Comme s'il ramassait | À chaque fois |
|---|---|---|
| Main, en slalom | 1,06 kg | 1,2 % de sa vitesse |
| Main, avec un panneau de géant | 1,36 kg | 1,5 % |
| Bras qui frôle un panneau, en super-G et en descente | 0,79 kg | 0,9 % |
| Tibia ensuite (1,66 kg depuis le 2 janvier 2027, voir plus bas) | 0,91 kg | 1 % |
| Au travers d'un panneau | 70 N·s, la force d'arrachage de la FIS | 3 % à 100 km/h |

Une main qui pousse le piquet vers le bas lui donne deux fois plus d'élan qu'un bras qui le frôle. Ce que l'on voit et ce que la course
compte s'accordent : sur tout le parcours, le corps dessiné donne aux piquets l'élan de 57 kg en slalom, la course en compte 67. En géant
51 et 57, en super-G 10 et 7.

Depuis que le coureur de slalom passe plus vite et plus près, son tibia frappe presque tous les piquets, 0,06 s après sa main. À la
hauteur d'un tibia, le piquet a alors à peine bougé : à eux deux, ils lui donnent autant qu'un tibia seul à un piquet debout, 2,7 kg. La course
le compte maintenant ainsi (132 kg sur tout le parcours ; le corps dessiné en donne 119).

Résultat sur le coureur de référence, avant les piquets qui cèdent, le 28 décembre et maintenant : 61,1, 61,4 et 61,5 s en slalom, 75,9,
76,3 et 76,9 en géant, 83,1, 83,3 et 83,2 en super-G, 69,6 les trois fois en descente. Les adversaires ont recouru. Les records et les
fantômes du slalom et du géant étaient repartis à zéro le 28 décembre.

## Est-ce jouable ?

192 joueurs simulés dans les quatre disciplines, au clavier ou à la souris, qui réagissent en 0,20 ou 0,28 s, par temps clair et sous la neige :
191 passent toutes les portes.

En slalom, le coureur cache par moments le piquet qu'il va frapper, sur les six derniers mètres. Son virage est alors lancé, et la
porte d'après est toujours visible. Avant ces six mètres, rien ne cache le piquet.

## Un coureur qui tombe

- Il traverse le panneau, qui s'ouvre, et perd un peu d'élan. Sa chute continue de l'autre côté.
- Il glisse sous la toile, dont le bas est à plus d'un mètre, et bute dans les piquets, qui plient.
- Un piquet passé entre les deux chaussures le fait toujours tomber dans une porte à panneaux. En slalom, la porte est manquée et il
  continue.

![Un coureur au travers d'un panneau](captures/piquets/panneau.jpg)

## Ce que je n'ai pas pu mesurer

- **La charnière.** Je n'ai trouvé aucune valeur publiée de sa raideur, de son frein, ni du temps que met un vrai piquet à se
  relever.
- **La vitesse perdue à chaque piquet.** Les études disent qu'elle existe, et qu'elle pèse plus sur un coureur léger. Pas combien.
- **La toile** : sa masse, sa prise au vent et son rebond sont des estimations.
- **La hauteur du premier contact.** Mesurée vers 0,8 m sur de vrais coureurs. Ici la main touche vers 1,20 m en slalom et 0,81 m en
  géant : en slalom notre coureur se tient plus droit, car nos portes sont encore moins décalées que les vraies (3 à 4,5 m dans les
  essais mesurés).
- **Quelle main en géant.** Je n'ai rien trouvé là-dessus. Que la main extérieure n'y prenne que les panneaux qui passent devant la
  poitrine est mon choix.
- **Un joueur qui zigzague très près d'un piquet** lui donne parfois, à l'image, bien plus d'élan : le piquet dessiné est raide et pressé
  au pied. La course garde sa perte constante.
- Le piquet ne se casse pas, ne sort pas de son trou et ne vole pas.

## Sources

Les trois textes de la FIS et les études en accès fermé n'ont pas pu être ouverts depuis cette machine. Je n'en ai lu que les
extraits donnés par le moteur de recherche.

- [FIS, Specifications for Flex Poles, 2020](https://assets.fis-ski.com/f/252177/fc0f441715/specifications_for_-flex_-poles_alpine_courses_nov-2020.pdf)
- [FIS, Specifications for Release Panels, 2019](https://assets.fis-ski.com/f/252177/a6692fcb69/specifications_for_gate_panels_alpine_courses_2019.pdf) :
  70 N·s au milieu doivent l'arracher, 110 N·s sur le piquet de virage ne le doivent pas
- [FIS, règlement international, novembre 2026, article 690](https://assets.fis-ski.com/f/252177/x/aaa441df78/icr-17-11-2026.pdf)
- [Schindelwig et al., modèle d'un choc contre un piquet](https://doi.org/10.1177/1754337117700260) : raideur du tube, environ
  130 chocs par course, premier contact à 44 % de la taille du coureur
- [Brevet européen EP 0 077 313](https://data.epo.org/publication-server/rest/v1.0/publication-dates/19870325/patents/EP0077313NWB1/document.html) :
  un piquet qui remonte trop vite déséquilibre le coureur, d'où un frein
- [Goodwin, Kinematic Considerations of Elite Alpine Slalom Ski Racers](https://ojs.ub.uni-konstanz.de/cpa/article/view/1750/1649)
- [Lešnik et Žvan, 2007](https://hrcak.srce.hr/15887) : la ligne passe contre le piquet et le centre de gravité au-dessus

La main qui écarte le piquet, lue elle aussi par extraits :

- [Fédération américaine de ski, exercice « Angled gate »](https://my.usskiandsnowboard.org/sites/default/files/documents/athletics/education/2012-13/documents/Angled.pdf) :
  apprendre à écarter le piquet du bras extérieur
- [Même série, exercice « Diamond »](https://my.usskiandsnowboard.org/sites/default/files/documents/athletics/education/2012-13/documents/Diamond.pdf) :
  le bras est ferme et ne donne pas de coup de poing
- [Racer Ex, « Clearing up the issue »](https://racerex.com/clearing-up-the-issue-an-anti-cross-blocking-manifesto) : la main extérieure
  n'écarte le piquet que si les skis passent près de lui
- [Alpine Race Method, slalom](https://medium.com/alpine-race-method-for-adults/slalom-969d345745) : corps bas, main extérieure ; corps
  droit, bras intérieur

## Vérifier

- `tests/piquets.test.ts` : charnière, toile, courses entières à 30, 60 et 120 images par seconde et au ralenti. Le jeu compte les
  mêmes piquets que ceux que l'on voit frappés. En slalom et en géant, les mains touchent d'abord, l'extérieure au moins trois fois sur
  dix, la tête presque jamais.
- `tests/realistic-gates.test.ts`, `tests/poles.test.ts`, `tests/banner-collision.test.ts`, `tests/collision-v4.test.ts` : réécrits
  là où ils décrivaient les anciens ressorts et le mur.
- `tests/trace-fis.test.ts`, `tests/sans-freiner.test.ts` : règles de la FIS, sans freiner.
