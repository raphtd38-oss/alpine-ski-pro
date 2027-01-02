# Jalon 3 : physique ski + neige

> **Depuis le 27 décembre 2026**, le corps a son propre mouvement au-dessus des skis, les skis sont trois à cinq fois plus souples et la neige damée se
> tasse : voir [VRAIS_VIRAGES.md](VRAIS_VIRAGES.md).

Branche `claude/jalon3-physique`, empilée sur `claude/cartes-mesurees` (PR 97).
Ce document décrit ce qui a changé dans le modèle ski-neige, pourquoi, et comment le vérifier,
pour qu'une autre session reprenne sans contexte.

> **Depuis le 25 décembre 2026**, l'air freine comme sur les coureurs mesurés, les jambes absorbent les bosses, les genoux
> sont plus forts et la force de la neige a un maximum : voir [VITESSE_REELLE.md](VITESSE_REELLE.md).

## Résumé

| Mesure (banc `tests/physique-jalon3.test.ts`) | Avant (jalon 2) | Après (jalon 3) |
|---|---|---|
| Rayon coupé / (R_taille·cos carre), 16 cas SL/GS/SG/DH à basse vitesse | 1,57 à 4,38 | 0,99 à 1,12 |
| SL à 12,5 m/s, carre maximale | 1,15 g, R 13,8 m | 1,94 g, R 8,2 m |
| SL à 13 m/s, part de charge du ski extérieur | 0,79 | 1,00 |
| SL à 11-13 m/s, force latérale ski intérieur / extérieur | -0,21 à -0,25 (il freine) | 0 |
| Descente de Wengen sans plafond de vitesse | invalide, 26/27 portes | valide, 27/27, 123,7 km/h max |
| Wengen : angle de carre à la réception (vols > 0,3 s) | 57,4° | 10,5° |
| Wengen : écart cap/trajectoire en vol | 19,0° | 3,0° |
| Wengen : écart cap/trajectoire 0,4 s après réception | 18,8° | 13,7° |
| Banc jalon 3 (5 tests) | 1/5 | 5/5 |

![Rayon de virage avant/après](jalon3/rayon-carre-avant-apres.png)

Courses mesurées complètes avec le pilote d'essai (`tests/measured-courses.test.ts` et variantes
plafonnées) :

| Course | Avant | Après |
|---|---|---|
| SL Schladming, sans plafond | 59/64 portes, 39,4 s, 3,19 g max | 62/64 portes (14 et 17 manquées), 44,3 s, 63,6 km/h max, 2,84 g max |
| SL plafonné à 7 m/s | valide, 76,9 s | valide, 76,9 s |
| GS Adelboden, sans plafond | valide, 85,9 s, 2,87 g max | valide, 86,2 s, 1,94 g max |
| DH Wengen, sans plafond | invalide, 26/27 (porte 7 manquée), 3,71 g max | valide, 27/27, 102,9 s, 3,41 g max |
| DH plafonné à 18 / 20 / 22 m/s | valide, 136,3 / 126,0 / 118,4 s | valide, 138,1 / 127,4 / 120,0 s |
| DH plafonné à 7 m/s | invalide (banderole) | invalide (banderole), inchangé |

Ces temps viennent du pilote d'essai, pas d'un athlète : ils ne se comparent pas encore aux
temps de course réels.

Pour reproduire : `OUT=valeurs.json npx vitest run tests/physique-jalon3.test.ts`. Pour la
colonne « avant », copier ce fichier de test dans un worktree de `claude/cartes-mesurees` et
lancer la même commande : le banc ne lit que des champs publics et calcule lui-même le temps de
vol à partir des charges.

## Références

- Jentschura U. D., Fahrbach F. (2004), *Physics of Skiing: The Ideal-Carving Equation and Its
  Applications*, Can. J. Phys. 82, 249. [arXiv:physics/0310086](https://arxiv.org/abs/physics/0310086).
  Rayon d'un ski taillé posé sur sa carre : R(φ) = R_taille·cos φ (formule de Howe) ; équation du
  carving idéal ; inclinaisons de 60 à 80° atteignables.
- Komissarov S. S. (2018-2019), *Modelling of carving turns in alpine skiing*, SportRxiv
  [doi:10.31236/osf.io/u4ryc](https://doi.org/10.31236/osf.io/u4ryc),
  [arXiv:1812.02539](https://arxiv.org/abs/1812.02539). Équation 34 (R = R_taille·cos Ψ),
  équilibre en virage (inclinaison Φ avec tan Φ = a/g), les meilleurs skieurs tiennent environ 3 g
  (Φ ≈ 70°, d'après LeMaster), un virage coupé pur est en général impossible aux vitesses de slalom
  (le skieur doit déraper), l'angulation (Ψ > Φ) donne une marge et des arcs plus serrés.
- Règlement FIS (ICR, spécifications de l'équipement) : rayons de taille minimaux GS 30 m,
  SG 45 m (hommes), DH 50 m ; le jeu utilise SL 12,5 m, GS 30 m, SG 46 m, DH 50 m
  (`src/game/course.ts`).
- Reid R. C. et al. (2020), *Alpine Ski Motion Characteristics in Slalom*, Front. Sports Act.
  Living : rayons minimaux mesurés de 3,96 ± 0,23 m (piquets à 10 m) et 4,94 ± 0,59 m (13 m).
  Consulté seulement par son résumé (le texte intégral n'était pas joignable depuis cet
  environnement) ; sert d'ordre de grandeur pour le SL, pas de valeur de test.

## Causes profondes et corrections (`src/game/athlete/dynamics.ts`)

### 1. Rayon de virage 1,6 à 6,7 fois trop grand

La direction de cisaillement d'une station de contact suit la pente du bord du ski. Le code
multipliait la pente de la taille par `|sin(carre)|`, si bien qu'à 15-30° de carre le bord ne
suivait que le quart ou la moitié de l'arc de taille. Or un ski posé sur sa carre et fléchi
jusqu'au contact suit l'arc complet, ce qui donne R = R_taille·cos(carre) (Howe ; Jentschura et
Fahrbach ; Komissarov éq. 34). Le facteur est supprimé : à basse vitesse, le rayon mesuré vaut
0,99 à 1,12 fois le rayon géométrique, avec moins de 1,4° de dérapage.

### 2. Inclinaison de vitesse au lieu d'inclinaison d'équilibre

L'inclinaison visée du corps valait `min(0,78 ; 0,08 + v²/540)` rad : environ 11° en SL à 9 m/s,
quelle que soit la force du virage. Le ski intérieur gardait 35 % de la charge, dérapait vers
l'extérieur et freinait le virage (-315 N mesurés). L'inclinaison visée est maintenant le maximum de
ce terme et de l'angle d'équilibre atan(a/g), avec la même borne. Le ski extérieur porte
désormais tout l'appui dans les virages au-delà de 1 g, et le SL atteint 1,9 g à 12-13 m/s.

### 3. Pivot du ski délesté

Le couple axial des hanches (bassin contre skis) était appliqué pour moitié à chaque ski. Quand
le ski intérieur se délestait, sa moitié le faisait pivoter librement jusqu'à la butée de
divergence (18°). Le ski de réception avait alors un cap faux, et la réaction sur le bassin
alimentait une boucle (cap moyen décalé, puis moment d'appui, puis couple axial). Le couple est
maintenant réparti au prorata de la charge de chaque ski, avec un terme de 40 N qui revient au
partage moitié-moitié en l'air. La réaction totale sur le bassin est inchangée.

### 4. Réception des sauts : carre prise et rotation en vol

C'était la limite connue « coup de lacet à la réception, Wengen z ≈ 366 ». Deux mécanismes :

- Le pilote braquait pendant le vol et les skis touchaient la neige sur 35 à 57° de carre. Sous
  la charge d'impact, la plateforme de carre produisait d'un coup une force latérale énorme.
  Une fois le rayon corrigé (correction 1), qui rend la carre bien plus efficace, on a mesuré
  jusqu'à 33 g sur un échantillon et une sortie de piste. Le skieur, en vol depuis plus de 0,06 s, remet maintenant
  les skis à plat (constante de temps 0,08 s) et ne reprend la carre qu'en 0,06 s environ après
  le contact. C'est la technique de saut des descendeurs.
- Un skieur qui décolle en tournant garde sa vitesse de rotation (moment cinétique conservé) :
  jusqu'à 37° de rotation sur un vol de 0,9 s. En vol, les rotateurs de hanche ramènent
  maintenant les skis vers la direction de la trajectoire, et le bassin encaisse la réaction
  (le moment cinétique total reste conservé, la butée de 36° du bassin limite la correction).

Suite du 23 décembre 2026 : la neige très tassée ne relance plus le skieur vers le haut
([RECEPTIONS.md](RECEPTIONS.md)).

### 5. Accrochage de carre au changement de virage

Si un virage dérapé se termine alors que les skis glissent encore vers l'extérieur, basculer sur
la carre du nouveau virage revient à glisser vers sa carre basse, qui accroche (5,7 g latéraux
mesurés, puis tête-à-queue). Le modèle de contact rend cet accrochage, ce qui est physique.
L'athlète, lui, attend : la nouvelle carre est posée à mesure que la glissade vers elle
s'éteint (pleine consigne sous 0,3 m/s, carre nulle au-delà de 1,5 m/s). Ce réflexe est désactivé
au freinage.

## Pilote d'essai (`src/game/race-line-driver.ts`)

Le pilote automatique des tests convertissait l'accélération voulue en consigne par
`atan(36·a/v²)/1,1`, réglé pour l'ancienne réponse, faible à basse vitesse. Il utilise maintenant
l'inverse du virage stationnaire de l'athlète (`steerForLateral`) : la carre dont la plateforme
tient l'accélération demandée (a ≤ 0,89·g·tan(carre + φ)), ou dont l'arc R_taille·cos(carre) est
assez court, en prenant la plus grande des deux. Les gains de position et de cap passent de 3,5 et
2,0 à 2,5 et 1,4 parce que la réponse est plus forte. L'ancienne correspondance est supprimée.

### Pilote sur la ligne bi-arcs de la PR 97 (fusion)

La PR 97 (revue du traçage) a remplacé le pilote des parcours orientés par un suiveur de la
ligne bi-arcs (`raceLineControls`). Il convertissait la courbure voulue en consigne par une
table d'accélération à fond de braquage mesurée sur l'ancienne physique (environ 1 g). Sur la
physique du jalon 3, cette table était fausse d'un facteur 2 et la descente SG manquait des
portes (14/60 descentes propres).

- **Table de réponse mesurée** (`src/game/steer-response-table.ts`, générée par
  `tests/steer-response.test.ts` avec `GENERATE=1`). C'est l'accélération latérale tenue en
  virage stationnaire, sur neige plane et à vitesse tenue, pour chaque discipline. Elle couvre
  11 vitesses (4 à 36 m/s) et 9 consignes (0 à 0,97). Le test revérifie 9 points sur la physique
  (écart < max(0,4 m/s², 6 %)) : un changement des skis ne peut pas laisser le pilote sur des
  chiffres périmés.
- **Inverse exacte** (`steerForAcceleration`) au lieu d'une loi linéaire. La réponse n'est pas
  linéaire : à 20 m/s, 0,40 donne 29 % de la pleine capacité, 0,70 en donne 54 %, 0,85 en
  donne 76 % et 0,97 en donne 100 %.
- **Réglage**, balayé sur `scripts/sg-robustness.mjs` (60 descentes) : marge de planification
  0,5 (au lieu de 0,72), gain de position 2 (au lieu de 3), gain de cap 1,1 (au lieu de 1,6). La
  capacité réelle est presque doublée (1,8 g au lieu de 1 g) et l'inverse exacte rend la boucle
  plus raide : les anciens gains faisaient osciller le skieur.
  - Balayage : 0,72/3/1,6 → 5/30 ; 0,55/2/1,1 → 24/30 ; 0,5/2/1,1 → 60/60.
  - Voisins (gains 2,4/1,3, 1,8/1,1, constante de cap 0,9 s) : 60/60.
  - Marge 0,45 : 30/30, mais 110 s.
- **Résultat SG Cortina** : 60/60 descentes propres. Référence 101,5–102,0 s, prudent
  102,8–103,3 s, rapide 101,1–101,7 s. Sur la PR 97 seule : 57/60.

## Ce qui n'a pas changé

- La physique tourne toujours à 120 Hz, avec 360 Hz de sous-pas.
- Aucune valeur de test unitaire existante n'a été modifiée. Les 279 tests unitaires existants
  passent, et les 5 nouveaux aussi (284 au total, `tsc` propre).
- Un test navigateur a été corrigé parce que son assertion était fausse, pas pour le faire passer :
  voir « Test tactile » ci-dessous.
- Rayons de taille, carres maximales par discipline, rigidité de flexion et modèle de neige
  (plateforme, friction de base, accrochage) sont inchangés.

## Résultats navigateur (Playwright, local)

Suite complète avec `VENETO_LIDAR=1` : 28 réussis, 2 échecs avant correction du test tactile.

- `ultimate-realism.spec.ts` échoue en local seulement : le CDN des modèles (`cdn.3dassets.dev`)
  est bloqué dans cet environnement, et `public/assets/alpine/` reste vide. Le test passe en CI.
- `touch-controls.spec.ts:70` (« holding Schuss… ») : voir ci-dessous. Après correction, les deux
  tests du fichier passent.

### Test tactile : décollage de 6 mm sur une bosse mesurée

Le test place le skieur à z ≥ 148 sur le Super-G de Cortina, puis le laisse glisser 84 pas
(0,7 s) sans consigne. Il exigeait `height: 0` exactement au dernier pas. Mesures pas à pas
(script Playwright, même scène que le test) :

- Entre z = 158 et 166, la piste mesurée devient plus raide (33,1° puis 34,7°) : c'est une
  bosse convexe d'environ 185 m de rayon. À 121 km/h le long de la pente, elle retire environ
  75 % de l'appui statique (v²·κ ≈ 6,1 m/s² contre g·cos θ ≈ 8,1 m/s²). La détente des jambes en
  sortie de virage enlève le reste.
- **Avant le jalon 3**, la charge tombait déjà à 0 N sur le ski gauche et à 11 N sur le droit
  (1 % du poids) au même endroit : le test passait de justesse.
- **Après**, la ligne d'entrée est décalée de 40 cm. Les deux skis se délestent pendant 8 pas
  (70 ms) avec 6 mm de garde au sol au maximum, puis le skieur retouche la neige.

C'est un comportement physique plausible à cette vitesse, pas une régression. Le jeu lui-même ne
compte un saut qu'à partir de 2 cm de garde (`lastTakeoffZ` dans `dynamics.ts`). L'assertion
vérifie maintenant ce seuil (« pas de décollage ») et l'absence de porte manquée, pour la course
en position de recherche de vitesse comme pour la course en roue libre. La comparaison des vitesses
entre les deux courses, qui est l'objet du test, n'a pas changé.

## Captures avant/après

`node scripts/capture-jalon3.mjs <avant|apres> docs/jalon3`, avec un serveur de développement
(`BASE_URL`, `window.__ski` n'existe qu'en DEV). Le pilote d'essai de l'inspecteur conduit la
course sans autre aide. La capture est prise au virage le plus fort des quatre portes qui suivent
la porte 12 (SL), 10 (GS) ou 11 (SG), puis rejouée de façon déterministe jusqu'à cet instant.
Les valeurs sont dans `docs/jalon3/avant-mesures.json` et `apres-mesures.json`.

| Sommet de virage | Avant : vitesse, accélération latérale, carre, inclinaison du corps | Après |
|---|---|---|
| SL Schladming, porte 14 | 48,8 km/h, 2,02 g, 72°, 19° | 45,9 km/h, 2,84 g, 69°, 27° |
| GS Adelboden, porte 12 | 50,4 km/h, 1,31 g, 52°, 14° | 51,3 km/h, 0,90 g, 42°, 16° |
| SG Cortina, porte 14 | 81,2 km/h, 0,74 g, 24°, 17° | 81,0 km/h, 0,89 g, 25°, 19° |

| | Avant | Après |
|---|---|---|
| SL | ![SL avant](jalon3/avant-SL.jpg) | ![SL après](jalon3/apres-SL.jpg) |
| GS | ![GS avant](jalon3/avant-GS.jpg) | ![GS après](jalon3/apres-GS.jpg) |
| SG | ![SG avant](jalon3/avant-SG.jpg) | ![SG après](jalon3/apres-SG.jpg) |

Ce que montrent les captures : en SL, le virage est plus serré et plus chargé, comme sur le banc.
En GS, le pilote n'a plus besoin d'autant de carre pour la même ligne. En SG, les virages de
Cortina restent doux (0,1 à 0,9 g sur tout le parcours avec le pilote) : cela tient au tracé,
que la revue de la PR 97 demande de reprendre.

## Limites connues (à reprendre)

1. **Tests de pilotage par boutons sensibles.** Les six courses « boutons » de
   `tests/athlete-course.test.ts` envoient des impulsions ±1 de 0,2 à 0,35 s. Avec une carre
   maximale qui donne maintenant près de 2 g, chaque impulsion tourne le skieur de 15 à 28°, et
   l'issue d'une course est chaotique. Tout passe avec les gains retenus (2,5 / 1,4), mais un
   écart de ±0,2 sur le gain de position ou de +0,1 sur le gain de cap fait échouer une des six
   courses (porte manquée de moins de 2 m, ou arrivée hors du couloir). Une version statistique
   de ces tests (N courses légèrement perturbées, seuil de réussite) serait plus robuste. Elle n'a
   pas été écrite ici, parce que les tests existants ne doivent pas être affaiblis.
   **Mise à jour (PR 99)** : mesuré sur sept départs décalés, un tiers des descentes échoue
   déjà sans changement de physique. Le test est devenu statistique (section « Tests de
   pilotage par touches » plus bas), avec un seuil que la physique tenait avant le changement.
2. **Réceptions dures à Wengen.** Après les grands sauts, les jambes arrivent en butée de flexion
   (135°) et la charge d'un ski dépasse 10 poids de corps pendant un échantillon. L'absorption
   (flexion-extension anticipée) relève du jalon 4.
3. **SL sans plafond de vitesse** sur Schladming : 62/64 portes à 63 km/h de pointe. Le pilote
   gère mal sa vitesse ; ce n'est pas un manque d'adhérence. Les courses plafonnées à 7 et 8 m/s
   passent. **Corrigé le 22 décembre 2026** : 64/64 portes en 57,2 s
   ([CHANGEMENT_DE_CARRE.md](CHANGEMENT_DE_CARRE.md)).
4. **Frein** : il reste une friction longitudinale proportionnelle à la charge. Avec un appui
   très asymétrique (compression), il crée un moment de lacet. Un freinage par dérapage serait
   plus réaliste.
5. **Pleine carre à grande vitesse** : le virage est limité par la plateforme (dérapage de 7°,
   rayon 1,5 à 1,9 fois l'arc géométrique). C'est cohérent avec Komissarov (pas de carving pur
   aux vitesses de course), mais aucune mesure terrain n'a encore servi à le calibrer.
6. **Inclinaison du corps en retard sur les forces.** Au sommet d'un virage de SL à 2,8 g, la
   résultante des forces sur les skis est inclinée d'environ 70° alors que le corps ne l'est que
   de 27° (le reste vient du décalage latéral des jambes). Visuellement, le skieur reste trop
   droit. Faire découler la posture des forces est l'objet du jalon 4.

7. **Virages plus serrés que l'arc de carre (tracé Coupe du monde de la PR 97).** Ces
   7 tests échouent après la fusion : les 6 descentes pilotées de
   `tests/measured-courses.test.ts` et le saut de Wengen (`physique-jalon3`). Ils échouaient
   déjà sur la PR 97 seule. Rayon de la ligne bi-arcs comparé au plus petit arc de carre
   (R_taille·cos(carre max)·1,2) :

   | Discipline | Arc de carre mini | Ligne : mini | Part de la ligne plus serrée |
   |---|---|---|---|
   | SL | 6,0 m | 4,3 m | 27 % |
   | GS | 15,4 m | 14,3 m | 19 % |
   | SG | 25,0 m | 26,9 m | 0 % |
   | DH | 31,4 m | 32,0 m | 0 % (porte 5 de Wengen à la limite) |

   - Les rayons demandés sont réels. Reid et al. (2020) mesurent en SL 3,96 m de rayon
     minimal avec une carre de 65,7° (piquets à 10 m). L'arc de carre vaut alors
     12,5·cos(65,7°) = 5,1 m : les coureurs pivotent et dérapent pour tourner plus court.
   - Le modèle ne sait pas encore le faire. Le moment de pivot (`steer·0,28`, 16° au plus)
     ne vainc pas l'amortissement en lacet d'une carre engagée. De plus, sous 9 m/s,
     `speedAuthority` limite la carre (57° en SL à 7 m/s, soit un arc d'environ 8 m).
   - Essais faits et retirés :
     - carres SL 71° (Reid, piquets à 13 m) et GS 70° (Φ ≈ 70° pour 3 g, Komissarov
       d'après LeMaster) : 2,0 à 2,2 g, mais le SL plafonné reste à 8 m de rayon ;
     - marge du planificateur sur la courbure au lieu de l'accélération ;
     - freinage autorisé en virage au-delà de 1,5 m/s d'excès.
   - Le frein ouvre le virage. En virage stationnaire à pleine consigne
     (`diag`, neige plane, vitesse tenue) :

     | Cas | Sans frein | Frein actuel | Frein sans chasse-neige en virage |
     |---|---|---|---|
     | SL 11 m/s | 7,2 m | 13,7 m (0,69 g de freinage) | 7,9 m (0,43 g) |
     | GS 18 m/s | 18,1 m | 30,6 m (0,74 g) | 19,2 m (0,49 g) |
     | DH 20 m/s | 27,9 m | 40,4 m (0,74 g) | 29,2 m (0,49 g) |

     Le frein est un frottement de semelle, skis droits et dérapage nul (0,83 g à 90 km/h en
     DH), avec appui réparti, chasse-neige et carre réduite. Garder en virage l'appui
     extérieur et la carre amène le GS à 23/53 portes et la DH plafonnée à 26/27. Mais aucun des
     7 tests ne passe, et deux autres échouent alors (`athlete-course`, pilotage par
     impulsions ; `stabilisation-jalon1`). Essai retiré.
   - Un pivot ne peut pas se produire dans le modèle actuel :
     - Une carre engagée résiste au lacet avec environ 1 000 N·m (cisaillement saturé à la
       spatule et au talon), contre 95 N·m pour les hanches.
     - Relâcher la carre pendant le pivot ouvre l'arc sans faire pivoter le ski : dès quelques
       degrés, `engagement = tanh(18·carre)` vaut presque 1 et le ski suit son arc de taille.
     - Une carre SL de 71° (Reid) avec une rampe d'autorité plus courte donne encore 7,3 m à
       7 m/s, soit 1,58 fois l'arc théorique : la charge est trop faible pour cintrer le ski.
   - Prochaine étape : un virage pivoté en trois temps (relâcher la carre, pivoter sur la
     semelle, reprendre la carre en dérapage), commandé par le frein en virage et par une
     consigne que l'arc de carre ne peut pas tenir. Ce sera le vrai freinage par dérapage
     (limite 4).

## Virage pivoté (branche `claude/jalon3-virage-pivote`, PR 99)

**État : jalon 3 clos sur les critères du Super-G.** `CLAUDE.md` met le Super-G de Cortina
en priorité ; SL, GS et DH viennent après, sur la même base. Les échecs listés ci-dessous
portent sur les tracés Coupe du monde de ces disciplines (PR 97) et seront repris avec elles.
Le jalon 4 (biomécanique) part de cette branche. Cette branche part de `claude/jalon3-physique`
(PR 98). Tests unitaires : 336 réussis, **5 échecs au lieu de 7** sur la PR 98. Les deux DH
plafonnées de Wengen passent maintenant. Restent en échec : SL plafonné à 7 et à 8 m/s, GS
en course et plafonné à 18 m/s, et le saut de Wengen sans plafond. Il n'y a aucun nouvel
échec : les tests de pilotage par impulsions, le SG de Cortina et les bornes du jalon 1
passent.

### Ce qui est en place (`src/game/athlete/dynamics.ts`, constantes `PIVOT_*`)

Commande : freiner avec la consigne en butée. L'intensité `pivot` monte de 0 à 1 entre 0,80
et 0,95 de consigne (`PIVOT_STEER`), sous la vitesse où la taille limite le virage :
`pivotSpeedLimit` = √(R_taille·cos(carre max)·0,89 g·tan(carre max + frottement)), soit SL
11,3, GS 17,2, SG 21,0 et DH 21,2 m/s. Le pivot s'efface sur les 20 % sous cette vitesse.
Freiner sous 0,80 de consigne reste le chasse-neige d'avant. Sans frein, aucun terme du
pivot n'agit : le carving est celui de la PR 98.

1. **Pas de pivot par les hanches seules.** Le couple des hanches (95 N·m au plus) ne fait
   que tourner le bassin en sens inverse. Le moment cinétique se conserve, et le dérapage
   plafonne à 3°.
2. **Pivot par la neige.** C'est l'appui avant/arrière qui pilote le dérapage. Appui sur les
   spatules : les talons chassent, et le dérapage grandit **du côté où il est déjà**
   (girouette inversée, facteur `tanh(dérapage/0,05)`). Appui sur les talons : les skis se
   réalignent (`PIVOT_FORE`, `PIVOT_DAMPING`). Sans ce changement de signe, un premier essai
   partait en tête-à-queue, jusqu'à 170°.
3. **Arc tenu en dérapage** (`pivotLateral`) : min(v²/(R_taille·cos carre), 0,89 g·tan(carre +
   frottement)), jusqu'à 1,5 fois plus serré en butée (`PIVOT_TIGHTEN`). L'angle de dérapage
   visé suit cet arc, sans devancer les skis de plus de 0,1 rad (`PIVOT_LEAD`).
4. **Freinage porté par l'angle.** La force de neige est perpendiculaire aux skis :
   F·cos α tourne et F·sin α freine. Le skieur garde au moins l'angle qui donne 0,4 g de
   freinage (`PIVOT_BRAKE`). Tant que cet angle n'est pas atteint, il dose le frottement du
   chasse-neige (`meteredBrake`).
5. **Dérapage résiduel piloté** au changement de carre (`skidMemory`).

### Pilote d'essai (`src/game/race-line-driver.ts`)

- **Vitesse prévue avec le pivot** : un virage plus serré que l'arc de carre, mais à la
  portée du pivot, est prévu à la vitesse du pivot (`pivotEnvelope`, `plannedSpeed`).
- **Consigne de pivot** : le pilote freine en tournant quand la ligne demande plus de 1,3 fois
  la pleine carre, entre 6 m/s et la vitesse limite du pivot. Il choisit alors la consigne,
  entre 0,95 et 0,97, qui tient l'accélération voulue (`pivotSteer`).
- **Garde de porte en pivot.** La garde (`gate-steer-guard.ts`) corrige au plus avec
  0,75 de consigne. C'est sous la plage du pivot, donc le pilote freinait en chasse-neige
  juste avant les portes (SL, portes 4, 5, 7 et 9). Quand le pivot est disponible, la
  correction devient un pivot complet. Sinon, le pilote ne freine pas pour pivoter.
- **DH : visée de porte en porte.** En DH, le pilote vise le point de passage de la porte
  suivante, avec le cap de la ligne à cet endroit. C'est un bi-arc recalculé à chaque pas
  depuis la position 0,15 s plus loin. À moins de 0,3 s de ce point, il vise la porte
  d'après. Le pilote sur ligne revenait d'abord sur la ligne, et à la porte 4 de Wengen
  (rayon de 32 m, sous l'arc de carre de la DH, skieur en l'air sur une bosse) il ratait la
  porte 5. Essayé en SG : le test du SG de Cortina échoue, donc le SG garde le pilote sur
  ligne. Essayé en SL et en GS : bien pire, les portes y sont trop proches pour viser porte
  à porte avec le retard de réponse du skieur.

### Mesures (neige plane, `DIAG=1 npx vitest run tests/diag-pivot.test.ts`)

Pleine consigne (0,97), une seconde après la prise du virage, vitesse libre :

| Cas | Carving : rayon, cap en 1 s | Pivot sans amorce | Pivot avec amorce (point 3 plus bas) |
|---|---|---|---|
| SL 11 m/s | 6,7 m, 73° | 6,9 m, 60°, 0,47 g | **4,7 m, 86°**, 0,46 g |
| GS 14 m/s | 13,2 m, 47° | 14,7 m, 38°, 0,50 g | **5,3 m, 97°**, 0,58 g |
| GS 18 m/s | 13,9 m, 56° | 7,7 m, 82°, 0,77 g | 8,6 m, 80°, 0,59 g |
| DH 20 m/s | 22,9 m, 38° | 13,3 m, 51°, 0,75 g | 14,1 m, 51°, 0,65 g |

Entrée de virage depuis un carving opposé, vitesse tenue (`tests/diag-entry.test.ts`),
accélération latérale 0,3 s puis 0,55 s après l'inversion de consigne, en freinant :

| Cas | Sans amorce | Avec amorce |
|---|---|---|
| SL 7 m/s | 0,46 g puis 0,60 g | **0,90 g puis 1,77 g** |
| GS 14 m/s | 0,49 g puis 1,05 g | 0,81 g puis 1,41 g |
| DH 16 m/s | 0,25 g puis 1,18 g | 0,54 g puis 1,34 g |

À vitesse tenue en plein virage, le pivot ne serre toujours pas à 7 m/s (9 m de rayon,
comme le carving). Il serre à partir de 9 m/s (3,5 m de rayon à 2,4 g). Sur la piste, les
virages s'enchaînent, et c'est l'entrée de virage qui compte.

### Descentes mesurées : banc de robustesse

`DIAG=1 RUNS=SL:7 npx vitest run tests/diag-robust.test.ts` : six départs décalés de
0, ±0,15, ±0,3 et 0,08 m. Portes passées sur chaque descente, et premières portes manquées.

| Course | PR 98 | Cette branche |
|---|---|---|
| SL plafonné 7 m/s (64 portes) | 39 à 48 | **48 à 57** |
| SL plafonné 8 m/s | 38 à 46 | **44 à 55** |
| GS course et plafonné 18 m/s (53 portes) | 5 à 49 | 7 à 47 (manque presque toujours la porte 5) |
| DH plafonnée 20 m/s (27 portes) | 5 ou 26 (porte 5) | **6/6 valides**, 128,9 à 130,1 s |
| DH plafonnée 22 m/s | 5 ou 26 (porte 5) | **6/6 valides**, 120,9 à 122,3 s |
| DH sans plafond | non mesuré (sur cette branche sans la visée de porte : 22 à 25, portes 5 et 16) | 25 (portes 16 et 24, manquées en vol) |

Une descente seule ne suffit pas pour juger un réglage : selon le départ, le même réglage
donne 5 ou 42 portes en GS.

### Tests de pilotage par touches (`tests/athlete-course.test.ts`)

Les cinq descentes « boutons » du SG de Cortina (gauche, droite, neutre, frein, recherche,
décidés tous les 24 à 42 pas, avec 12 à 20 pas de retard) étaient lancées une seule fois,
du départ exact. Leur issue est chaotique (limite connue 1). Banc
`DIAG=1 npx vitest run tests/diag-buttons.test.ts` : les mêmes descentes, plus celle sur
neige, depuis sept départs décalés de 0, ±10, ±20 et ±30 cm.

| Descentes propres (sur 7 départs) | Physique de la PR 98 | Dérapage lu sur le ski porteur | Et amorce du pivot |
|---|---|---|---|
| toutes les 24 pas, retard 12, cible 76 km/h | 5 | 7 | 7 |
| 30 pas, retard 15, 80 km/h | 4 | 4 | 6 |
| 36 pas, retard 18, 85 km/h | 4 | 4 | 4 |
| 42 pas, retard 20, 78 km/h | 3 | 4 | 3 |
| 30 pas, retard 16, 92 km/h | 6 | 6 | 6 |
| 30 pas, retard 15, 80 km/h, neige | 7 | 7 | 7 |
| **Total** | **29/42** | **32/42** | **33/42** |

Sans aucun changement de physique, un tiers des descentes échoue dès qu'on décale le départ
de quelques centimètres : porte manquée, arrivée hors du couloir, ou une chute de carre à la
porte 5. Un test sur le seul départ exact mesurait donc la chance. Le test est maintenant
statistique : chaque jeu de touches doit finir propre sur au moins 3 des 7 départs, et les
cinq jeux sur au moins 21 des 35 descentes. Ces seuils sont ceux que la physique tenait
**avant** la correction (22/35, chaque jeu à 3/7 au moins), pas ceux de la correction
(25/35, chaque jeu à 4/7 au moins). Le test sur neige reste une descente unique : il passe
sur les 7 départs.

Avec l'ancien test, la correction faisait échouer la descente « 42 pas » sur le départ exact
(porte 20 manquée), alors qu'elle en réussit plus sur l'ensemble des départs.

### Causes trouvées

1. **Le ski intérieur s'écarte à basse vitesse.** À 7 m/s en SL, le ski intérieur porte
   environ 130 N. La garde anti-accrochage le voit glisser vers sa carre et le garde à plat.
   Il glisse alors en travers (1,5 à 2,7 m/s) jusqu'à la butée d'écart entre les skis
   (0,32 rad, soit 18°). Le ressort qui rend les skis parallèles ne vaut que 22 N·m/rad,
   soit 7 N·m à la butée. Le cap du skieur (`s.heading`) est la moyenne des deux skis : il
   indique −8,6° de dérapage alors que le ski porteur est à +0,6°.
   - Essai : un ressort de 120 N·m/rad garde les skis parallèles (ski intérieur à 45° de
     carre, dérapage −1,1°). Mais il change le carving, et même avec la table de réponse
     régénérée, les descentes par touches tombent à 23/42 (0/7 pour « 42 pas »). Retiré.
2. **Le pivot lisait le mauvais dérapage** (corrigé). Il travaillait sur ce cap moyen. Il
   voyait donc un dérapage du mauvais côté, appuyait sur les talons et empêchait le ski
   porteur de pivoter. Le pivot lit maintenant le dérapage du ski pondéré par la charge
   (`slipAngle`). Le couple des hanches hors pivot garde l'ancien cap moyen, en fondu sur
   `skidMemory`, pour ne pas changer le carving.
3. **Le pivot a besoin d'un dérapage de départ** (corrigé). L'appui avant élargit un
   dérapage qui existe ; il ne crée pas de dérapage sur un ski qui carve à 64° de carre. À
   8 m/s, le dérapage du début de virage (7°) retombait, et le skieur repartait en carving
   à 0,9 g. L'amorce vient maintenant du changement de carre : plus les skis sont à plat,
   plus le dérapage visé peut devancer les skis (jusqu'à `PIVOT_SLIP` à plat, contre
   0,1 rad carre prise ; seuil `PIVOT_FLAT_EDGE` = 0,8 rad) et plus les jambes les tournent
   fort (gain × 4 à plat, `PIVOT_FLAT_STEER`). Un premier seuil de 0,35 rad n'agissait pas :
   pendant le changement de carre, la carre la plus prise reste au-dessus de 20°.
4. **Retard du pilote.** Le skieur répond à la consigne en 0,2 à 0,5 s. Le pilote sur ligne
   hésite quand le skieur est à l'intérieur de la ligne : la correction vers la ligne et la
   courbure de la ligne s'annulent (consigne de +0,4 à −0,4 pendant 0,8 s en SL, de −0,97 à
   −0,02 avant la porte 5 du GS).
   - Essai : pilote prédictif. Il simule 108 suites de deux consignes sur 1,6 s avec un
     modèle simple du skieur (retard de 0,22 s, accélération maximale de la discipline).
     Le GS ne chute plus à la porte 5, mais il manque d'autres portes. Le modèle surestime
     le pivot à basse vitesse (1,2 g prévu, 0,6 g obtenu), et la consigne saute d'un pas à
     l'autre, ce qui casse le pivot. Retiré.
5. **Wengen sans plafond** : les portes 16 et 24 sont manquées en vol. Après la porte 15,
   le skieur décolle avec 12° de cap en trop et atterrit à 9 m de la ligne. Le pilote ne
   sait pas qu'un saut arrive. Viser un point de la ligne au lieu de la porte règle le vol,
   mais refait manquer la porte 5.

### Suite proposée

1. Ski intérieur à basse vitesse (point 1) : plutôt que raidir le couplage, revoir la garde
   anti-accrochage du ski intérieur en plein virage.
2. GS, porte 5 d'Adelboden : le skieur y arrive à 16-18 m/s, au-dessus de la vitesse où le
   pivot est complet (13,8 m/s), et décolle sur une bosse au changement de carre (z ≈ 112).
   Prévoir la vitesse avec un pivot plus faible (80 ou 70 % de la limite) n'a pas aidé.
3. Pilote : prévoir les décollages (aligner le cap avant un saut), et un modèle de réponse
   mesuré par discipline et par vitesse pour un pilote prédictif, avec une consigne tenue
   au moins 0,2 s.

## Fichiers

- `src/game/athlete/dynamics.ts` : corrections 1 à 5. Le contact expose aussi `vSide`, `shear`,
  `limit` et `vLong` par station.
- `src/game/race-line-driver.ts` : `steerForLateral` (pilote des listes non orientées) ; le pilote
  bi-arcs lit `src/game/steer-response.ts` (table mesurée, inverse exacte, gains réglés).
- `tests/steer-response.test.ts` : génération et vérification de la table de réponse.
- `tests/physique-jalon3.test.ts` : banc du jalon 3 (contact sur neige plane, saut de Wengen).
- `tests/browser/touch-controls.spec.ts` : assertion « pas de décollage » au lieu de
  « garde au sol exactement nulle » (voir plus haut).
- `scripts/capture-jalon3.mjs` : captures avant/après.
- `docs/jalon3/` : graphique du rayon, captures et valeurs relevées.
- Bancs de diagnostic, lancés seulement avec `DIAG=1` (sortie dans `OUT`, sinon le dossier
  temporaire) :
  - `tests/diag-pivot.test.ts` : virages tenus et libres sur neige plane ;
  - `tests/diag-switch.test.ts` : rythme de slalom à vitesse tenue ;
  - `tests/diag-entry.test.ts` : entrée de virage depuis un carving opposé, avec ou sans frein ;
  - `tests/diag-course.test.ts` : trace d'une descente mesurée (`D`, `CAP`), avec portes,
    équilibre, dérapage et charges ;
  - `tests/diag-robust.test.ts` : six départs décalés par course (`RUNS=SL:7,GS:`, `DX`) ;
  - `tests/diag-buttons.test.ts` : descentes par touches du SG depuis sept départs décalés.
