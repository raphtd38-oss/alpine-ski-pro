# Jalon 1 · Stabilisation — 12 décembre 2026

Ce document permet à une autre session de reprendre le travail sans contexte. Il couvre l'état mesuré avant les corrections, la cause de chaque échec, les correctifs, les mesures physiques et les échecs qui restent.

## 1. État initial mesuré (commit `e5f55a5`)

| Contrôle | Résultat |
|---|---|
| `npm test` | 279 réussis sur 298, **19 échecs** |
| `npm run build` | réussi |
| `npm run test:e2e` | 12 réussis sur 23, **11 échecs** |

**Échecs unitaires**

- SL Planai : les 10 manches.
- GS : les 6 manches (13, 17 et 21 m/s, manches 1 et 2).
- Super-G, pilote à boutons : 2 profils sur 5, `[30,15,80]` et `[30,16,92]`.
- `collision-full-descent` : 1 test.

**Échecs navigateur**

- Liés à l'environnement : 5 vidéos de chute (`ffmpeg` de Playwright absent de l'image) et `ultimate-realism`. Le pack CC0 vient de `dl.polyhaven.org`, que seule la CI peut joindre.
- Liés au code :
  - `race-framing` ;
  - `superg` (décollage sur la crête) ;
  - `touch-controls` (position de recherche de vitesse) ;
  - `worldcup-start-tv` (portillon non ouvert) ;
  - `v4-start-evidence`.

Le CI de `main` était vert juste avant la fusion de la PR nº 93 (exécution 48376752765) et rouge juste après (48972511963). Ces échecs sont donc des régressions de la reconstruction du skieur, pas des défauts anciens.

## 2. Causes et correctifs

### 2.1 Le ski intérieur freinait chaque virage

**Fichier :** `src/game/athlete/dynamics.ts`, contact par station.

**Cause.** Le cisaillement neige-ski était symétrique : `capacité × tanh(vLatérale / 0,47)`. Dans un virage, le ski intérieur glisse légèrement vers sa carre basse et recevait la même résistance que le ski extérieur, mais dans le mauvais sens. Mesure en SL sur glace à 9 m/s : ski intérieur à −358 N contre +679 N au ski extérieur, accélération latérale établie de 0,38 g (rayon de 21,9 m pour un ski de 12,5 m).

**Correctifs.**

- **Plateforme orientée.** La neige ne pousse la semelle que vers le côté où le ski est incliné, c'est-à-dire vers le centre du virage. Un glissement lent dans l'autre sens ne rencontre que la friction de semelle (`FREE_SIDE_FRICTION = 0,12`).
- **Accrochage de carre.** Au-delà d'environ 3 m/s de glissement vers la carre basse (`EDGE_CATCH_SLIP`), la carre accroche et la plateforme entière revient. Sans cela, un skieur pouvait dériver 1,7 s carres inversées à 78 km/h sans virer (porte 7 manquée dans le profil `[30,16,92]`).
- **Capacité de la plateforme.** Elle vaut `tan(angle de carre + angle de friction)`, avec μ = 0,08 et un plafond de 2,6 qui représente la rupture de la neige sous la carre. C'est la limite classique du cône de friction sur un plan incliné. La glace réduit la friction de semelle, pas la plateforme taillée par une carre affûtée.
- **Échelle de glissement.** Elle passe de 0,47 à 0,1 m/s (+0,35 × profondeur de neige molle). Une carre engagée atteint son effort à quelques centimètres par seconde de glissement, ce qui correspond à un virage coupé et non à un dérapage permanent.

### 2.2 Oscillation numérique au pas du solveur

**Cause.** La vitesse de flexion du ski déplace la carre latéralement (`sin roulis`). Le cisaillement couple donc la flexion au glissement latéral. En intégration explicite à 360 Hz, l'amortissement effectif dépassait la limite de stabilité (h·c/m ≈ 6 > 2). On observait une oscillation de période deux sous-pas : accélération latérale alternant entre 8 et 13 m/s².

**Correctif.** L'amortissement du contact linéarisé (`∂cisaillement/∂vLatérale`) est intégré de façon semi-implicite sur la flexion et sur le lacet de chaque ski. La physique reste à 120 Hz avec 3 sous-pas.

### 2.3 La dissociation du bassin renvoyait les skis hors du virage

**Cause.** La consigne de rotation du bassin était `braquage × 0,44`. Elle s'inversait à chaque changement de carres et saturait la butée de ±36°. L'impulsion de butée faisait alors tourner les skis à l'envers.

**Correctif.** Le bassin vise la direction moyenne de la trajectoire, filtrée avec 0,8 s en SL, 1,4 s en GS et 2,5 s en SG/DH. Les skis pivotent sous un bassin stable, c'est la contre-rotation du skieur de slalom. Le champ `Mechanics.course` porte cette direction.

### 2.4 Départ : le portillon ne s'ouvrait qu'après 1,10 s

**Fichiers :** `src/game/start-gate.ts`, `src/main.ts`.

**Cause.** Avant la PR nº 93, `main.ts` ajoutait directement à `vz` trois impulsions scriptées (jusqu'à 5,5 m/s²). La PR les a remplacées, à juste titre, par les vrais appuis des bâtons, limités à 170 N par bâton. Mais le skieur partait toujours de z = 3 m, soit 0,88 m derrière le point où ses tibias touchent la tige (z = 3,88). La seule poussée physique l'amenait à la tige en 1,10 s, au-delà des 0,92 s laissés par `worldcup-start-tv`.

**Correctif.** Au départ du Super-G, le coureur se place désormais les tibias à 5 cm de la tige (`START_STANCE_Z = 3,83`), bâtons plantés en aval, comme en Coupe du monde. La première poussée ouvre le portillon à 0,48 s dans le jeu. Le même calcul sur le moteur d'origine donne 0,55 s. Les tests unitaires qui partent de `initialState()` (z = 3) ne sont pas modifiés. Le contrat « spawn z = 3 » de `docs/v4-start.md` est mis à jour pour le jeu.

### 2.5 Caméra : le skieur ne faisait que 15 % de la hauteur d'écran

**Fichier :** `src/render/engine.ts`, poursuite Super-G.

**Cause.**

- Le test n'atteignait pas sa mesure, parce que les os `Head`, `LeftFoot` et `RightFoot` de l'ancien rig n'existent plus dans HM08.
- Une fois le test corrigé, le cadrage échouait réellement. Le compétiteur HM08 tient une position de recherche de vitesse basse et compacte : casque à environ 0,85 m au-dessus des chaussures. Avec l'ancienne caméra (4 m derrière, 2,15 m au-dessus, focale verticale de base de 51°), il occupait 15,5 % de la hauteur d'écran pour 23 à 40 % attendus.

**Correctif.** Constantes `SPEED_CHASE` :

- distance de 2,5 m (+0,012 s × vitesse) ;
- hauteur de 1,35 m ;
- visée abaissée de 0,5 m ;
- focale verticale de base de 38° en poursuite, hors cabane de départ et hors terrain mesuré.

Le skieur occupe alors 24,6 à 25 % de la hauteur. La porte suivante reste dans l'image et les chaussures restent au-dessus du bandeau.

### 2.6 Décollage jamais enregistré

**Cause.** `lastTakeoffZ` n'était écrit que si la garde au sol dépassait 2 cm lors du tout premier tick en l'air, le seul où `oldAir` est faux. Or la garde au sol part de zéro. Le décollage n'était donc jamais enregistré et le test de la crête échouait.

**Correctif.** On enregistre le moment où la garde au sol franchit 2 cm.

### 2.7 Deux tests périmés, expliqués et corrigés

- **`race-framing.spec.ts`.** Seuls les noms d'os changent : `Head`, `LeftFoot` et `RightFoot` deviennent `head`, `foot.L` et `foot.R` (rig HM08 depuis le commit `9dd64c2`). Les seuils ne changent pas.
- **`touch-controls.spec.ts`.** Depuis le commit `9dd64c2`, la posture affichée est l'articulation physique du tronc (`visualTuck` dérive de `sample.trunk`) et non plus un mélange piloté par les commandes. Une simulation figée ne peut plus changer la pose. Le test avance donc de 0,3 s de physique avec les commandes relâchées avant de lire la pose. L'assertion elle-même ne change pas.

## 3. Valeurs physiques relevées

Banc `tests/stabilisation-jalon1.test.ts`, exécuté à l'identique sur les deux versions (il ne lit que l'état public ; `OUT=fichier.json` enregistre les valeurs). Il fait désormais partie de `npm test`, avec des seuils tirés de ces mesures. Virage établi, `braquage = 1`, vitesse maintenue, sol plat.

| Mesure | Avant | Après |
|---|---|---|
| SL glace (grip 0,92, glace 0,72), 9 m/s : accélération latérale | 0,38 g | **0,86 g** |
| SL glace, 9 m/s : rayon | 21,9 m | **9,6 m** |
| SL glace, 9 m/s : effort latéral ski extérieur / intérieur | 679 / −358 N | 1 024 / −269 N |
| SL glace, 13 m/s : accélération latérale (rayon) | 0,61 g (28,3 m) | 1,08 g (15,9 m) |
| GS (grip 0,95, glace 0,75), 20 m/s | 1,20 g (34,1 m) | 1,82 g (22,5 m) |
| SG (grip 1, glace 0,3), 25 m/s | 1,45 g (43,9 m) | 1,78 g (35,8 m) |
| Départ SG, du GO à l'impulsion de la tige, depuis z = 3 | 1,098 s | 1,098 s |
| Départ SG, du GO à l'impulsion, au portillon (z = 3,83) | — | **0,553 s** (0,48 s en jeu) |
| SG Cortina, pilote ligne de course : temps | 102,4 s | 102,4 s |
| SG Cortina, pilote ligne de course : vitesse maximale | 115,5 km/h | 115,2 km/h |
| SG Cortina, pilote ligne de course : pic latéral au sol | 2,66 g | 1,31 g |

Lecture :

- Le rayon du SL passe d'un virage de géant à un virage de slalom. Selon Howe, un ski de 12,5 m de rayon à 66° de carre décrit environ 5 m.
- Le pic de 2,66 g en SG venait de l'oscillation numérique décrite en 2.2.
- Le temps de la ligne de course reste identique parce que le pilote de test régule sa vitesse par position de recherche de vitesse et freinage.

## 4. Résultats après correction

| Contrôle | Avant | Après |
|---|---|---|
| `npm test` | 279 / 298 | **286 / 299** (dont le nouveau banc) |
| `npm run build` | réussi | réussi |
| `npm run test:e2e` (local) | 12 / 23 | **22 / 23** (7 tests propres au LiDAR ignorés hors `VENETO_LIDAR=1`) |

Les **13 échecs unitaires restants échouaient tous déjà avant** : aucun test qui passait n'échoue désormais.

- **SL Planai, 10 manches.** Le pilote du test demande des pointes de 1,6 à 2,8 g à 9 m/s, soit des rayons d'environ 5 m. Le modèle atteint désormais 0,86 g établi (9,6 m). Il manque deux éléments :
  - l'appui actif de la jambe intérieure et l'équilibre en inclinaison, qui relèvent du jalon 3 (physique ski et neige) ;
  - l'angulation, qui relève du jalon 4 (biomécanique).
- **GS, manches 1 et 2 à 17 m/s et manche 1 à 21 m/s.** Le skieur passe environ 0,5 m à l'intérieur du piquet de virage dans les chevauchements, par sous-virage à vitesse élevée. Même cause.
- **`ultimate-realism` (navigateur).** Il exige le pack d'actifs téléchargé en CI.

Toutes les manches de Super-G, discipline prioritaire, passent :

- ligne de course ;
- les 5 profils à boutons ;
- neige ;
- collision sur la descente complète.

## 4 bis. Captures avant / après

Dans `docs/captures/jalon1/avant` et `docs/captures/jalon1/apres` : mêmes scènes, même pilote, même graine. Les valeurs relevées sont dans `values.json`. Le script de capture pilote le jeu par `window.__ski` (serveur de développement).

| Scène | Avant | Après |
|---|---|---|
| Départ, avant le GO | z = 3,00 m, tibias 0,88 m derrière le portillon | z = 3,83 m, tibias contre le portillon |
| GO + 0,92 s | portillon fermé, chrono non lancé (« TOP ») | portillon ouvert à 0,553 s, chrono lancé |
| Schuss, 96 km/h | skieur à 15 % de la hauteur de l'image | skieur à environ 25 % |
| Porte 7, 57 km/h | porte passée, 0 manquée | porte passée, 0 manquée |

## 5. Références

- R. Howe, *The New Skiing Mechanics*, 2ᵉ éd., McIntire Publishing, 2001. Rayon d'un virage coupé : R = R_taille · cos θ.
- FIS, *Specifications for Alpine Competition Equipment* : rayons minimaux de 30 m en GS, 45 m en SG (hommes) et 50 m en DH. Les skis du jeu font 30, 46 et 50 m.
- FIS, *Alpine Timing Booklet* v2.65, §15.2 : portillon de départ (déjà cité dans `start-gate.ts`).
- M. Gilgien et al., « Mechanics of turning and jumping and skier speed are associated with injury risk in men's World Cup alpine skiing: a comparison between the competition disciplines », *Br J Sports Med* 48 (2014) 742-747. Ordres de grandeur des rayons et vitesses par discipline.

## 6. Pour reprendre

- Banc de mesure : `OUT=mesures.json npx vitest run tests/stabilisation-jalon1.test.ts`.
- Paramètres du contact : constantes en tête de `src/game/athlete/dynamics.ts` (`BASE_FRICTION`, `PLATFORM_LIMIT`, `FREE_SIDE_FRICTION`, `PLATFORM_SLIP`, `EDGE_CATCH_SLIP`, `CARVING_SLIP`, `COURSE_LAG`). Une grille sur ces paramètres a été parcourue. Les pilotes à boutons du SG sont chaotiques : un petit changement du départ suffit à changer le profil qui échoue. Il faut juger un réglage sur l'ensemble des fichiers `slalom-clean-runs`, `gs-dh`, `athlete-course`, `collision-full-descent`, `force-contact`, `athlete-dynamics` et `carving-v15`.
- L'accrochage de carre ne produit pas encore de couple de roulis qui remettrait le ski à plat. Ce travail revient au jalon 5 (chutes physiques).

## 7. Échecs restants : analyse détaillée

Cette section consigne l'enquête menée après la première version de la PR. Elle n'a pas abouti à un correctif fusionnable, mais elle délimite le travail nécessaire.

### 7.1 Historique du test SL Planai

| Commit | Moteur | Pilote du test | Portes passées (sur 64) |
|---|---|---|---|
| `61e46f0` (avant la PR nº 93) | ancien | anticipation 0,25 s, braquage en vitesse | 64, les 10 manches |
| `8b5cb19`, `a773b07` | nouveau | ancien pilote | échec, 10 manches sur 10 |
| `9dd64c2` | nouveau | nouveau pilote : anticipation 0,39 s, modèle a = v² · tan(1,12 · braquage) / 12,5 | manche 1 : 2 (DNF) ; manche 2 : 22 à 25 |
| `d8ae679`, `e5f55a5` (main) | nouveau | nouveau pilote | 25 à 28 |
| cette branche | nouveau + plateforme orientée | nouveau pilote | environ 14 |

Ce test n'a donc jamais réussi depuis la réécriture de la physique. Sur cette branche, il passe moins de portes que sur `main` : la plateforme orientée (2.1) triple l'accélération latérale établie, mais elle rend le ski plus « rapide » que ce que suppose le pilote (voir 7.2).

### 7.2 Ce que le pilote attend du skieur

Le pilote vise le point de la ligne situé 0,39 s plus loin et inverse le modèle a = v² · tan(1,12 · braquage) / 12,5. Il suppose donc un retard d'environ 0,39 s entre la commande et l'effort latéral.

Mesure, braquage sinusoïdal de période 1,6 à 2,4 s à 9 m/s (`diag/sl-sine`, non versionné) :

- **demi-braquage :** premier harmonique de 0,37 à 0,42 g, pour 0,40 g attendu, avec un retard de 0,15 à 0,21 s ;
- **plein braquage :** 0,65 à 0,84 g, pour 1,13 g attendu.

Sur la piste, le skieur tourne environ 0,3 s trop tôt : le sommet de sa courbe arrive 3 à 4 m avant la porte. Il tourne aussi trop peu, de ±0,9 m au lieu de ±1,2 à 1,8 m. Il enfourche donc le piquet de virage. Ralentir la bascule des carres (`edgeResponse` SL de 1,65 à 0,6) recale la phase et fait passer les portes manquées de 50 à environ 30. Il reste un déficit d'amplitude.

### 7.3 Causes physiques trouvées en virage établi

Virage établi sur sol plat, 9 m/s, braquage maximal, diagnostic poste par poste :

1. **Les skis s'écartent jusqu'à la butée de 0,32 rad.** Le ski intérieur pointe 17° à l'extérieur de la trajectoire et glisse en travers à 2 à 3 m/s vers sa carre basse. Il freine le virage. Le cap moyen retarde de 0,13 rad sur la trajectoire, dans toutes les disciplines.
2. **Le bassin bute à 36°.** La direction filtrée (`COURSE_LAG`) reste en retard pendant tout un virage établi.
3. **L'inclinaison du corps est plafonnée à 0,08 + v²/540 rad.** Cela donne 13° à 9 m/s, alors que l'équilibre demande atan(a/g), soit environ 49° à 1,14 g. Le ski extérieur ne porte que 65 % de la charge, au lieu d'environ 80 %.

**Essai.** Skis tenus parallèles (butée de 0,08 rad) et inclinaison prise égale à atan(a/g) :

- SL à 9 m/s : de 0,86 à 1,32 g (rayon de 9,6 à 6,3 m ; Howe donne 5,1 m) ;
- SL à 13 m/s : de 1,08 à 1,96 g ;
- les manches GS à 17 m/s passent.

En revanche, les manches GS à 21 m/s et deux profils à boutons du SG échouent alors. Le slalom reste à 25 à 35 portes manquées, même avec une bascule plus lente. Rien de cet essai n'est fusionné ; le correctif provisoire est conservé hors dépôt.

### 7.4 Le changement de carres

Après l'inversion du braquage, les skis sont déjà sur les nouvelles carres alors que leur lacet tourne encore dans le sens de l'ancien virage. Ils glissent alors vers leur carre basse, qui n'offre que la friction de semelle, et l'effort latéral reste entre 0,1 et 0,3 g pendant 0,3 à 0,4 s.

Deux causes :

- **Le ressort qui ramène le bassin vers la pente agit à contre-sens.** Il se décharge sur les skis au moment précis où ils sont libres, avec un couple de +25 à +30 N·m contre −40 à −50 N·m de braquage.
- **Le modèle n'a qu'un seul corps en translation.** Les skis ne peuvent pas passer sous le centre de masse pendant que celui-ci file droit (le « cross-under »).

Essais sans effet notable : raideur de ce ressort, couple de braquage plus fort, couple asservi à la vitesse de lacet de carving, retard de la direction filtrée.

### 7.5 Ce qu'il faut pour finir

- **SL et GS.** Il faut un vrai équilibre en roulis : l'inclinaison du centre de masse comme pendule, la carre égale à l'inclinaison plus l'angulation, et le passage des skis sous le corps. Il faut aussi un braquage par rotation des jambes, avec un bassin et un bâton qui servent d'appui. C'est le contenu du jalon 3 (physique ski et neige). Juger chaque réglage sur toute la suite : les pilotes du SG et du GS sont chaotiques.
- **LiDAR Cortina (2 tests navigateur).** Le tracé place la porte 7 à 61 m latéralement pour 44 m de dénivelé dans la pente, juste avant une marche de terrain (60 % de pente, −48 % de dévers, z = 345 à 362). Cela demande un rayon d'environ 28 m à 7,4 m/s. C'est le placement des portes du jalon 2.

## 8. Diagnostic du 19 décembre 2026 : GS mesuré (Adelboden), porte 5

État de `main` après l'interface V6 : il reste 5 échecs, tous des descentes du pilote d'essai (`tests/measured-courses.test.ts` : SL 7 et 8 m/s, GS libre et plafonné à 18 m/s ; `tests/physique-jalon3.test.ts` : saut de Wengen). Rien n'a été corrigé ici. Cette section donne la cause mesurée de l'échec GS, pour la prochaine session.

### 8.1 Ce qui se passe

Le pilote passe 4 portes sur 53 et chute à t ≈ 15,6 s. Ce n'est pas un enfourchement : il **percute le piquet extérieur** de la porte d'indice 4 (x = 12,26 ; z = 116,98).

Trace mesurée, à 120 Hz, dans le repère de la porte (x à travers, z normal) :

| Tick | x local (m) | z local (m) | v (m/s) | Braquage | Carre (rad) | Latéral (m/s²) |
|---|---|---|---|---|---|---|
| 1830 | −3,80 | −20,8 | 14,0 | +0,97 | 1,19 | 33,5 |
| 1866 | −3,28 | −16,5 | 15,3 | +0,55 | 0,92 | 14,9 |
| 1896 | −1,88 | −12,9 | 15,5 | −0,97 | −0,13 | 3,1 |
| 1950 | +0,91 | −6,1 | 17,1 | −0,97 | −0,56 | −6,0 |
| 1962–1974 | +1,5 → +2,1 | −4,5 → −2,9 | 17,0 | −0,97 | −0,7 → −0,8 | 0 (en l'air, h = 0,04 m) |
| 1992 | +2,92 | −0,5 | 17,2 | −0,97 | −0,61 | −10,2 |

1. Après la porte d'indice 3, le pilote garde le braquage maximal jusqu'à 3,4 g et dépasse sa ligne : cap 0,58 rad au lieu d'environ 0,49 rad.
2. Le changement de carres prend environ **0,7 s**. La carre passe de +0,92 à −0,56 rad entre les ticks 1866 et 1950. Pendant ce temps, les skis glissent à plat (skid 0,67) et le cap continue de monter.
3. Un petit décollage (0,1 s) tombe juste au moment où la nouvelle carre devrait mordre.

### 8.2 La ligne de course demande l'impossible

`measuredRacingLine` enchaîne, sans segment de transition :
- un arc de **R = 14,9 m** après la porte d'indice 3 (≈ 1,3 g à 14 m/s) ;
- puis, au même point (s ≈ 114 m), un arc de sens opposé de **R = 25,4 m** ;
- puis **R = 15,8 m** sur la porte d'indice 4 (≈ 1,65 g à 16 m/s).

Le changement de carres serait donc instantané. Or la physique met environ 0,7 s, soit environ 10 m à 15 m/s. La réponse en virage établi suffirait pourtant à 17 m/s : 17,7 m/s², soit 1,8 g (`steer-response-table.ts`). Le blocage vient de la transition, pas de la force maximale.

### 8.3 Essais faits (non retenus)

| Essai | Portes GS passées |
|---|---|
| Base (anticipation `PREVIEW_S` 0,35 s) | 4/53 |
| `PREVIEW_S` 0,5 s | 15/53 |
| `PREVIEW_S` 0,65 s et 0,8 s | 3/53 |
| Vitesse plafonnée à 14 m/s | 14/53 |
| Vitesse plafonnée à 13 m/s | 15/53 (chute sur banderole) |
| Vitesse plafonnée à 12 m/s | 24/53, et déjà 92 s à la porte 24 : trop lent pour la fenêtre 65–110 s |

Le résultat saute d'un extrême à l'autre pour de petits changements. Régler les constantes du pilote ne suffira pas.

### 8.4 Pistes pour finir le jalon 1

- **Ligne avec transitions.** Entre deux arcs de sens opposé, insérer un segment de transition long de v · t_carre (t_carre ≈ 0,5–0,7 s), et resserrer les arcs en conséquence, sans dépasser la réponse établie de la table.
- **Pilote prédictif.** Toutes les 0,1 à 0,2 s, simuler quelques braquages candidats sur environ 1 s avec la vraie physique, puis garder celui qui franchit la porte suivante avec une marge au piquet. Coût mesuré : `stepPhysics` 0,19 ms par pas, `structuredClone` de l'état 0,03 ms. Une décision toutes les 0,25 s, avec 5 candidats sur 0,8 s, coûte environ 50 s par manche de GS en test.
  - Contrainte : `raceLineControls` sert aussi à l'assistance au pilotage en jeu (`pilot-assist.ts`). La version prédictive doit donc rester réservée aux tests et à l'inspecteur, sinon la fréquence d'images s'effondre.
- **Physique (jalon 3) : transition de carres plus courte.** En GS, une transition dure environ 0,3–0,4 s en course réelle. Il faudrait vérifier ce qui retient la carre à plat dans `athlete/dynamics.ts`.

### 8.5 Essai d'un pilote prédictif (non retenu)

Essai fait le 19 décembre. Toutes les 0,2 s, le pilote simulait la vraie physique 2,4 s à l'avance, sur une copie de l'état. Si la suite prévue manquait ou enfourchait l'une des deux portes suivantes, touchait un piquet ou chutait, il décalait la ligne visée (de −3 à +3 m) et pouvait freiner 0,3 s.

| Descente | Base | Prédictif | Prédictif sans freinage |
|---|---|---|---|
| GS (libre et à 18 m/s) | 4/53 | 24/53, 109 s | 15/53 |
| SL à 7 m/s | 55/64 | 40/64, 106 s | — |
| SL à 8 m/s | 51/64 | 46/64, 101 s | — |
| DH à 20 et 22 m/s | 27/27 | 27/27 | — |

La porte 5 du GS passe. Ensuite, le skieur perd sa vitesse, jusqu'à 4–7 m/s. Le freinage en pivot du pilote de base y contribue. Or, à basse vitesse, les skis de GS ne tournent presque plus : 1,6 m/s² à 6 m/s, soit R ≈ 22 m, contre R ≈ 14 m entre 11 et 14 m/s (`steer-response-table.ts`). Les manches deviennent trop lentes pour les fenêtres de temps, et la suite des 6 descentes prend plus de 6 min. Code retiré.

**Conclusion.** Les 5 échecs relèvent de la physique du virage, c'est-à-dire du jalon 3 : transition de carres d'environ 0,7 s, rayon minimal élevé à basse vitesse en GS, et virages de SL plus serrés que la carre seule ne le permet. Un meilleur pilote d'essai ne suffit pas.
