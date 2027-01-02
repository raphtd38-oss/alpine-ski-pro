## Le vrai rythme du slalom — 2 janvier 2027

- Un virage de slalom dure 0,92 s au lieu de 1,27 sur le tracé d'essai d'une étude. De vrais coureurs : 0,90 s.
- À la Planai, les portes sont décalées de 2,35 m en moyenne au lieu de 1,83. Le coureur descend en 55,3 s au lieu de 61,5.
- Au clavier et à la souris, les joueurs simulés manquent 18 portes au lieu de 83, sur 27 descentes.
- Le tibia frappe le piquet juste après la main, et la course le compte.
- La caméra de slalom est plus haute. Le dos ne s'arrête plus net en bout de course.
- Au départ, il lève un bâton planté dès que l'arrière de son ski arrive dessus.
- Très penché, ses hanches restent là où ses deux jambes les portent.
- Les fixations de slalom sont réglées aussi dur que celles de géant : plus aucune petite chute ne déchausse, sur 90 essayées.
- Les records et les fantômes du slalom repartent à zéro. Les adversaires ont recouru.
- [Causes, mesures, sources et limites](SLALOM_REEL.md)

## La course à la télévision — 2 janvier 2027

- Le ralenti est filmé par 53 cadreurs, chacun sur sa plateforme, au bord des quatre pistes. Le coureur est huit fois plus grand à
  l'image et aucun arbre ne passe devant lui. Avant, une caméra volait à côté de lui.
  [Avant et maintenant](captures/television/avant-apres.jpg)
- Plateformes, caméras et cadreurs se voient pendant la course. La caméra est modelée dans Blender à la taille d'un vrai objectif.
- Le ralenti se règle tout seul (bouton AUTO) : vraie vitesse, puis 0,3× sur la chute, le saut, les virages les plus appuyés et la ligne.
- Il continue après la ligne, jusqu'à l'arrêt du coureur.
- Après l'arrivée, le coureur se relève vraiment. En descente, il restait plié en deux sur un talus.
- Les panneaux des portes se lisent des deux côtés.
- [Causes, mesures, sources et limites](TELEVISION.md)

## Le dos travaille, la bonne main écarte le piquet — 2 janvier 2027

- Le dos s'arrondit quand la neige pousse et se redresse entre deux virages. Il restait raide, quelle que soit la charge.
  [Avant et maintenant](captures/dos/avant-apres.jpg)
- Les hanches s'ouvrent plus et le bassin tourne avec le buste, comme chez les coureurs mesurés.
- En slalom et en géant, les mains vont au piquet. La main extérieure croise la poitrine ; avant, celle de l'intérieur frappait presque
  toujours. [Avant et maintenant](captures/dos/mains.jpg)
- Slalom : 56 piquets frappés sur 61, 50 couchés (50 et 34 avant). Géant : 41 et 38 sur 49 (33 et 15 avant).
- En slalom, la caméra est un peu plus près et plus haut.
- Les adversaires ont refait leurs 208 courses. Comptez 0,5 s de plus en géant.
- [Causes, mesures, sources et limites](DOS.md)

## Les contrôles du navigateur ont huit minutes chacun — 2 janvier 2027

- Deux mises en ligne de suite ont été bloquées par un contrôle trop court, jamais le même. Sans carte graphique, une image prend 0,2 à
  1,2 s, et les machines de GitHub vont du simple au double.
- Chaque contrôle a maintenant huit minutes au lieu de trois avant d'être arrêté (douze pour les relevés des quatre qualités d'image) : deux fois le temps le plus long relevé sur GitHub. Ce qu'il vérifie ne change pas.
- Le journal de GitHub donne la durée de chaque contrôle : on voit d'avance lequel approche de la limite.

## Les filets cèdent et freinent le coureur — 2 janvier 2027

- Un coureur qui part dans le filet s'y enfonce de quelques mètres. Le filet se creuse, les piquets s'arrachent, il s'arrête. Avant, le
  filet était un mur. [Avant et maintenant](captures/filets-souples/avant-apres.jpg)
- Le filet a sa vraie taille : 2 m de haut, un piquet tous les 1,90 m, une à trois rangées selon le danger.
- Arbres, juges, public et pylônes sont derrière un couloir vide de 8 m.
- Qui frôle le filet y laisse de la vitesse et repart.
- Un coureur tombé suit le vrai terrain : un talus le ralentit, une bosse le lance en l'air. Avant, il glissait comme sur un rail.
- Le contrôle automatique d'une chute dans le filet a plus de temps : la glissade qui suit dure deux fois plus longtemps.
- [Causes, mesures, sources et limites](FILETS_SOUPLES.md)

## La mise en ligne ne dépend plus d'un autre site — 2 janvier 2027

- Neuf modèles 3D étaient téléchargés ailleurs à chaque construction. Leur site est tombé en panne et bloquait toute mise en ligne.
- Le joueur ne les voyait plus : ils sont retirés. Les photos de neige et de roche sont maintenant dans le dépôt.
- Rien ne change à l'écran. [Provenance](ASSETS.md)

## De vraies ombres : le coureur touche la neige — 28 décembre 2026

- Le coureur a une ombre nette, à 2 ou 3 mm près, qui part de ses skis. Avant, elle commençait 22 à 30 cm plus loin, et il semblait
  flotter. [Avant et maintenant](captures/ombres/avant-apres.jpg)
- Par ciel couvert, la neige s'assombrit doucement sous lui, comme dans les images calculées par Blender.
  [Image](captures/ombres/couvert.jpg)
- Les seize piquets les plus utiles ont une ombre fine et droite, qui plie avec eux.
- La qualité basse a maintenant ces ombres aussi. Dans la vue casque, le coureur voit la sienne, tête comprise.
- [Causes, mesures, coût et limites](OMBRES.md)

## Dans une chute, un ski peut se détacher — 28 décembre 2026

- Dans une chute violente, une fixation peut s'ouvrir : environ une chute sur dix, un peu plus en descente et en super-G. Jamais dans
  une petite chute. [Image](captures/fixations/chute.jpg)
- Le ski part seul, son frein s'ouvre, il glisse, tourne et finit par s'arrêter. Il laisse sa trace et sa neige.
- Nouvelle fixation de course, modelée dans Blender : plaque, butée, talonnière à levier, frein.
  [Avant et maintenant](captures/fixations/avant-apres.jpg)
- Au ralenti, le ski repasse aux mêmes endroits. [Détails, sources et limites](FIXATIONS.md)

## Les piquets se couchent, les panneaux cèdent — 28 décembre 2026

- En slalom, le coureur frappe les piquets de la main : 50 sur 61. 34 se couchent sous lui et se relèvent derrière. Avant, aucun ne
  se couchait. [Avant et maintenant](captures/piquets/avant-apres.jpg)
- En géant, il s'appuie dans le panneau : les deux piquets plient, la toile suit.
- Qui passe au travers d'un panneau l'arrache et tombe. Le panneau ne l'arrête plus comme un mur.
- C'est pareil au ralenti et dans les reprises.
- 47 portes de slalom sont 29 cm plus près de la trajectoire. Les records du slalom et du géant repartent à zéro.
  [Détails, sources et limites](PIQUETS.md)
- À la réception d'un saut, le tibia ne part plus de côté dans sa chaussure. [Détails](RACCORD_CHAUSSURE_SL.md#réception--le-genou-suit-sa-chaussure)

## Des filets sans marche — 28 décembre 2026

- Là où la piste tourne serré, les filets avaient des marches : 9,2 m d'un coup en géant, 5,5 m en descente. Il n'y en a plus.
  [Avant et maintenant](captures/filets/avant-apres.jpg)
- Un coureur tombé qui glissait contre eux pouvait être déplacé de 5,8 m d'une image à l'autre. C'est fini.
- Le filet dessiné est exactement celui qui retient le coureur. [Détails et limites](FILETS.md)

## Une vraie position de vitesse — 28 décembre 2026

- En descente et en super-G, le coureur se met en boule pour de bon : dos à plat, cuisses presque couchées. Son casque est à
  1,07 m de la neige en super-G (1,33 avant) et 1,09 m en descente (1,27). [Avant et maintenant](captures/position-de-vitesse/avant-apres.jpg)
- Il y reste autant que de vrais coureurs : 39 % de la descente (mesuré : 37 %) et 16 % du super-G (16 %). Avant : 5 et 2 %.
- Il ne hoche plus la tête : ses jambes prennent les bosses, son dos reste calme.
- À grande vitesse, l'avant et l'arrière des skis battent sur les petites bosses, 14 à 22 fois par seconde. On le voit au ralenti.
- Les temps ne changent pas, à un dixième près. Les records restent. [Détails, sources et limites](POSITION_DE_VITESSE.md)

## De vrais virages dans les quatre disciplines — 27 décembre 2026

- Les portes étaient presque en ligne. Elles sont décalées de 5,2 m en géant (2,2 avant), 8,4 m en super-G (6,3), 11,3 m en descente
  (7,3) et 1,4 m en slalom (0,9). [Les tracés vus du ciel](captures/vrais-virages/traces.jpg)
- Les skis et le corps suivent deux chemins. En géant, la neige pousse maintenant le coureur avec 1,95 fois son poids au plus fort du
  virage. Mesuré sur de vrais coureurs : 2. Avant : 1,4. [La courbe](captures/vrais-virages/force.jpg)
- Les jambes du slalom se plient pendant le virage, à 5° près comme chez les coureurs mesurés.
- La touche Espace fait enfin sauter : 1 s de vol et 39 m sur la bosse de Wengen.
- À petite vitesse, les skis tournent. Avant, un coureur ralenti ne pouvait plus rejoindre la porte suivante.
- Une flèche tenue dans un virage doux ne finit plus en virage à fond. Lâchée un peu trop tôt, elle laisse le skieur finir son virage.
- Quand il neige, le skieur sait que la neige tient moins. Il ne tombe plus en super-G.
- Derrière la ligne, il s'arrête skis en travers. Des filets invisibles l'y faisaient tomber.
- Les adversaires ont recouru les quatre pistes. Records et fantômes repartent à zéro ; le nom, les points et les circuits ouverts
  restent. [Détails, sources et limites](VRAIS_VIRAGES.md)

## Contrôle de l'ordre de dessin : il attend les premières images — 27 décembre 2026

- La publication des montagnes s'est arrêtée deux fois sur ce contrôle. Il donnait 15 secondes au jeu pour répondre. Sans carte
  graphique, la première image complète en demande 9,5 (8,1 avant les montagnes), et plus de 15 sur les machines de vérification.
- Il attend maintenant la réponse, sans limite à lui. Ce qu'il vérifie n'a pas changé : la même image dans les deux ordres.

## Les vraies montagnes, peintes par Blender — 27 décembre 2026

- Autour des quatre pistes, les pentes lisses et grises ont laissé place aux vraies montagnes : relief des relevés officiels, neige,
  forêts et rochers lus sur les images satellite, lumière calculée par Blender. [Avant et après](captures/montagnes/avant-apres.jpg)
- Les villages sont là. 3 308 maisons sont debout à leur vraie place, dont 1 549 autour du slalom. Huit modèles de chalets, de
  fermes et d'hôtels ont été construits dans Blender. [Schladming](captures/montagnes/schladming.jpg)
- L'ombre des rochers et des maisons tombe sur la piste, le coureur et le public. Avant, elle s'arrêtait à la neige.
- De minuscules trous dans la neige laissaient voir le ciel. Ils sont bouchés.
- En qualité basse, par temps couvert, la neige était gris foncé. Elle a la même clarté qu'en qualité élevée.
  [Détails, sources et limites](MONTAGNES.md)

## Les montagnes à l'endroit — 26 décembre 2026

- Les quatre pistes étaient affichées comme dans un miroir. Elles sont remises dans le bon sens : à Cortina, l'Antelao est à droite
  quand on descend, le Cristallo à gauche. [Avant et après](captures/endroit/sommets.jpg)
- Les virages à gauche et à droite sont donc échangés. Les temps, les records et les fantômes sont gardés.
- Les adversaires ont recouru les quatre pistes ; leurs temps bougent de 0,2 à 0,4 s en moyenne.
- La pointe d'un bâton ne passe plus sous la neige quand le bras est au bout de sa course.
- L'arrière des skis ne sort plus de l'image en super-G et en descente.
  [Détails, mesures et limites](ENDROIT.md)

## Une vraie aire d'arrivée, éclairée par Blender — 25 décembre 2026

- Les tentes ont une toile tendue, des parois lacées, des rideaux, et dedans des tables, des chauffages, des caisses et des gens
  qui travaillent. C'étaient des boîtes grises. [Avant et après](captures/arrivee/avant-apres.jpg)
- La cabine de chronométrage est un conteneur de bureau, avec deux personnes derrière la vitre, dans l'axe de la ligne.
- Le coin du meilleur temps a son estrade : fauteuil en cuir, mur aux couleurs de l'épreuve, skis, écran et photographes.
- Les tribunes ont des planchers d'acier, des bancs et un échafaudage posé tube par tube sur le terrain mesuré.
- L'arche, l'horloge, l'écran géant et la tour des caméras sont refaits de la même façon.
- Blender calcule la lumière qui rebondit entre les objets, la neige et les toiles, et arrondit toutes les arêtes.
- Les temps et les records ne changent pas. [Détails, mesures et limites](ARRIVEE.md)

## Un coureur qui s'échauffe et de vrais matelas — 25 décembre 2026

- Le dossard 41 s'échauffe pour de vrai dans la cabane : appuyé sur ses bâtons, il balance une jambe puis l'autre, plie les
  genoux et passe d'un ski sur l'autre. Avant, il restait en posture de course, bâtons en l'air.
  [Avant et après](captures/echauffement/avant-apres.jpg)
- Les barrières du départ et de l'arrivée sont de vrais matelas : housse en bâche avec ses plis, ses coutures, ses sangles et
  son usure, imprimé de l'épreuve net d'un matelas à l'autre, neige tassée au pied.
  [Avant et après](captures/matelas/avant-apres.jpg)
- Tous les imprimés et les écrans de la course ont l'écriture du jeu.
- La première tribune de l'arrivée ne touche plus la barrière.
- La combinaison du dossard 41 n'a plus de taches noires.
- Le départ, les temps et les records ne changent pas.
  [L'échauffement](ECHAUFFEMENT.md) · [Les matelas](MATELAS.md)

## Un départ avec de vrais objets — 25 décembre 2026

- Le portillon ressemble à un vrai : poteau d'aluminium, boîtier avec ses câbles, bras noir au bout orange et blanc.
  [Avant et après](captures/cabane/avant-apres.jpg)
- Le râtelier porte les skis de la discipline, à leur vraie longueur et avec leurs fixations. Ils étaient des bandes de couleur
  avec des boîtes noires.
- Vestes accrochées, sacs et housse de la table sont en tissu simulé, avec de vrais plis. C'étaient des formes gonflées.
- La table a ses deux écrans, son ordinateur, sa radio, ses feuilles et ses gobelets. Un casque avec son masque attend sur le banc.
- Chaque objet fait de l'ombre sur la neige.
- Le bras s'ouvre au même moment qu'avant ; les temps et les records ne changent pas.
  [Détails, mesures et limites](CABANE_DEPART.md)

## De vraies personnes autour de la piste — 25 décembre 2026

- Le public n'est plus fait de cartes plates : environ 1 100 personnes en volume par piste, avec dix visages, des vestes
  aux vrais plis et des gestes enregistrés. [Avant et après](captures/personnes/avant-apres.jpg)
- Elles attendent, suivent le coureur des yeux, puis applaudissent, lèvent les bras, agitent une cloche ou un drapeau quand
  il approche.
- Au départ, l'entraîneur, son assistante, le physiothérapeute et le starter du jury sont quatre personnes différentes. L'équipe
  porte les couleurs du coureur.
- Juges de porte, ouvriers de piste et photographes ont leur chasuble et leur matériel.
- L'ancien modèle unique et ses vêtements superposés sont retirés du jeu. [Détails, mesures et limites](PERSONNES.md)

## Une caméra qui suit la course — 25 décembre 2026

- La caméra ne pivote plus avec les skis : elle suit la piste. On voit les skis passer sous le corps et le skieur aller à
  gauche et à droite. [Avant et après](captures/camera/avant-apres.jpg)
- En slalom, l'image tourne cinq fois moins et la porte d'après reste en vue tout le temps, contre 70 % avant.
  [La rotation de l'image](captures/camera/rotation.png)
- La troisième vue est dans le casque du skieur, avec ses gants, ses bâtons et ses skis.
  [Avant et après](captures/camera/casque.jpg)
- Le vent grandit jusqu'à 130 km/h ; il plafonnait à 85. Chaque porte fait un souffle du côté où elle passe, à la place du
  bip. Un saut se termine par un choc sourd.
- Sur ordinateur, le nombre de portes est à côté de la vitesse et ne couvre plus les skis.
  [Détails, mesures et limites](CAMERA.md)

## Des gestes de coureur — 25 décembre 2026

- Le skieur n'a plus l'air assis : jambe extérieure longue, hanches dans le virage, épaules presque droites.
  [Avant et après](captures/gestes/avant-apres.jpg)
- Ses genoux travaillent comme ceux des coureurs mesurés sur la neige, dans les quatre disciplines.
  [Les deux genoux pendant un virage](captures/gestes/genoux.png)
- Le buste et la tête sont calmes : en géant, les à-coups de la tête passent de 8 à 3 g.
- Il ouvre sa recherche de vitesse quand il met de la carre, plus tard en super-G et en descente.
- Le ski intérieur avance un peu, comme en vrai.
- Au ralenti, les bras vont à la vitesse des skis.
- Les temps ne changent pas : la posture n'agit pas sur la physique. [Détails, mesures et sources](GESTES.md)

## Vraie vitesse et flèches qu'on peut tenir — 25 décembre 2026

- La flèche se tient pendant tout le virage : le skieur met la carre qu'il faut. « Prise de carre : directe » rend
  l'ancienne commande. [Avant et après](captures/vitesse-reelle/avant-apres.jpg)
- Les vitesses sont celles des courses : 88 km/h de moyenne en super-G au lieu de 75, 103 en descente au lieu de 89.
- La course se joue en temps réel. « Calme » et « Détente » restent dans les réglages.
- Le skieur plie les jambes sur les bosses au lieu de s'envoler. Il reste un vrai saut, au tunnel de Wengen.
- La piste est lisse, à l'image comme sous les skis. [Avant et après](captures/vitesse-reelle/piste-lisse.jpg)
- Slalom, géant et super-G retracés : chaque porte fait tourner.
- Les adversaires sont simulés de nouveau et les temps enregistrés repartent de zéro. Le niveau et les circuits ouverts
  restent. [Détails, mesures et sources](VITESSE_REELLE.md)

## Une vraie forêt — 24 décembre 2026

- Épicéas, épicéas enneigés, mélèzes d'hiver et pins cembro remplacent les arbres peints. Chaque branche est modelée, la
  neige est posée dessus. [Avant et après](captures/foret/avant-apres.jpg)
- Près de la piste, un arbre a toutes ses branches. Plus loin, sa photo le remplace sans que l'on voie le changement.
- La forêt est presque deux fois plus dense en qualité haute, pour le même temps de calcul.
- La physique, les temps et les records ne changent pas. [Détails, mesures et sources](FORET.md)

## Neige en mouvement et vraie lumière du jour — 24 décembre 2026

- Les skis lancent la neige qu'ils déplacent : une gerbe en dérapage, quelques éclats en virage coupé, rien en l'air. Le
  ralenti montre la même neige que la course. [Avant et après](captures/neige/avant-apres.jpg)
- Traces en relief derrière chaque ski : rainure, bourrelet et ombre. Un skieur qui tombe laisse une traînée.
- En plein jour, trois projecteurs éclairaient la piste plus fort que le soleil et effaçaient son relief, surtout en
  slalom. Ils sont éteints, et chaque piste a son exposition.
- « Couvert » a un vrai plafond gris. « Neige / brume » a de la neige qui tombe.
  [Avant et après](captures/neige/temps.jpg)
- Les skis dessinés ne passent plus sous la neige. Les temps et les records ne changent pas.
  [Détails, mesures et sources](NEIGE_PROJETEE.md)

## Un skieur refait de zéro — 24 décembre 2026

- Corps, visage, combinaison, casque, chaussures, fixations, gants, bâtons et skis sont nouveaux.
  [Avant et après](captures/skieur/avant-apres.jpg)
- Tous les gestes sont réécrits. Le bassin bascule avec le tronc, les mains sont portées comme dans chaque discipline, et
  le bassin ne saute plus sur les cassures du terrain.
- Les chutes sont simulées : quinze solides reliés par les articulations. Le ralenti rejoue la même chute.
- Chaque image est contrôlée : aucune articulation hors de ses amplitudes, aucun membre à travers le corps, les skis, les
  bâtons ou la neige.
- La physique de la descente n'a pas changé : mêmes temps, mêmes records.
- L'ancien skieur et ses outils quittent le dépôt. [Détails, mesures et sources](SKIEUR.md)

## 26 adversaires et trois circuits — 23 décembre 2026

- Chaque course chronométrée se court contre 26 adversaires inventés : un temps à battre, un rang à chaque porte, un
  classement à l'arrivée. [Avant et après](captures/adversaires/avant-apres.jpg)
- Trois circuits par discipline : Régional, National, International. Un podium ouvre le suivant.
- Leurs temps sont calculés sur la physique du jeu. Un joueur prudent au clavier finit au milieu du premier circuit.
- Écran géant de l'arrivée : l'image en direct était noire. Il montre maintenant le skieur et le classement.
- Accueil et fiche de l'épreuve : circuit, temps à battre et rang des records.
- Nouveaux tests `adversaires`, unitaires et dans le navigateur. [Détails](ADVERSAIRES.md)

## L'accueil fonctionne après une première course — 23 décembre 2026

- Dès qu'un temps était enregistré, la page d'accueil n'affichait plus aucune épreuve : plus moyen de choisir une piste.
  Le défaut datait de l'interface V6, le 19 décembre.
- Le record de l'accueil est coupé au centième, comme le temps de la course. Il pouvait afficher un centième de plus.
- Nouveau test : un skieur qui a déjà couru retrouve les quatre épreuves et son record.

## Habillage de course lisible et vraies distances — 23 décembre 2026

- Le nom du jeu, la piste et la réglette de progression ont un fond plein. Ils se perdaient dans la neige et les arbres.
  [Avant et après](captures/habillage/avant-apres.jpg)
- « Restant », la distance de la porte et la fiche de chaque piste donnent les mètres vraiment skiés. Ils donnaient la
  projection sur la ligne départ-arrivée : 466 m pour un slalom de 565 m, 1 754 m au lieu de 2 146 m en super-G.
- Nouveau test `course-cards` : les fiches du menu correspondent au terrain chargé.

## Un vrai départ — 23 décembre 2026

- Le skieur attend appuyé sur ses bâtons, se jette en avant et pousse deux ou trois fois, bras jusque derrière les hanches.
  En super-G, il est à 33 km/h après trois secondes, contre 4.
  [Avant et après](captures/depart-portillon/poussees-avant-apres.jpg)
- La piste plonge juste après le portillon, dans les quatre disciplines. Elle restait plate 3 m de trop.
- Film du départ : chaque plan montre ton skieur. « Au portillon » montrait le coureur suivant.
  [Avant et après](captures/depart-portillon/plans-avant-apres.jpg)
- La bande sombre du bas de l'écran a disparu, et le compte à rebours ne cache plus le skieur.
- Les records des quatre disciplines repartent de zéro, la progression est gardée.
- Nouveaux tests `depart-portillon` : rampe, attente, poussées, cadrage, corps et bâtons dessinés. [Détails](DEPART.md)

## La posture calculée enfin à l'écran — 23 décembre 2026

- Entre deux pas de physique, l'image perdait une partie de la posture calculée : flexion du tronc, avancée du bassin,
  garde des bras en slalom. Le skieur du jeu et du ralenti est maintenant celui que les tests contrôlent. Le tronc était
  dessiné en moyenne à 10° de sa vraie flexion en slalom, 18 à 27° dans les autres disciplines.
  [Avant et après](captures/posture-affichee/avant-apres.jpg)
- Nouveau test `posture-interpolee.test.ts` : aucun élément de la posture ne peut plus se perdre. [Détails](JALON4_BIOMECANIQUE.md)

## Vraie roche et glace sans bords — 23 décembre 2026

- Falaises : fissures, écailles et creux d'une roche photographiée, à la place d'un aspect brossé. Visible dès le départ
  de Cortina, entre les deux parois. [Avant et après](captures/roche-et-glace/avant-apres.jpg)
- Le talus enneigé au départ de Wengen n'est plus une plaque beige.
- Glace : teintée et lustrée au pixel, sans les aplats à bords droits. L'adhérence ne change pas.
- Image WebGPU enfin contrôlée : la même qu'en WebGL2. [Détails et mesures](JALON6_GRAPHISMES.md)

## Décor sans jouets — 23 décembre 2026

- Les sapins en cônes rayés, les boules grises, la cabane et les panneaux roses posés au bord des quatre pistes ont
  disparu : 73 à 84 objets par piste en qualité haute, visibles seulement dans le jeu publié. Restent la vraie forêt et le relief mesuré.
  [Avant et après](captures/decor-sans-jouets/avant-apres.jpg)
- 1,3 Mo de moins à télécharger.
- Les tests navigateur des quatre pistes vérifient qu'aucun de ces modèles ne revient.

## Panneaux de porte à l'endroit — 23 décembre 2026

- Géant, super-G, descente : le nom du jeu se lisait à l'envers sur un panneau sur deux, celui de gauche. Il se lit
  maintenant à l'endroit des deux côtés. [Avant et après](captures/logo-portes/avant-apres.jpg)
- Nouveau test `panneaux-lisibles.test.ts` sur toutes les portes des trois parcours.

## Appui continu et touche dosable — 23 décembre 2026

- Géant, super-G, descente : le skieur ne décolle plus en plein virage. Une touche tenue tourne sans coupure.
- Super-G et descente au clavier : un appui bref corrige, un appui tenu tourne à fond. La touche monte en 0,6 s au lieu de 0,1.
- Fin de virage : les skis ne sont plus entraînés vers l'ancien virage une fois la touche relâchée.
- Géant : 13 portes déplacées, super-G : 26. Leurs records repartent de zéro, la progression est gardée.
- Clavier sans freiner : 248 joueurs simulés sur 256 passent toutes les portes, contre 233.
- Nouveau test `appui-continu.test.ts`. [Documentation](APPUI_CONTINU.md).

## Réceptions en descente — 23 décembre 2026

- Une réception dure tasse la neige : elle ne renvoie plus le skieur en l'air.
- Wengen : le petit tunnel sous la piste est recouvert de neige. Le relevé y creusait un fossé de 2,5 m.
- Descente au clavier sans freiner : 92 joueurs simulés sur 96 passent toutes les portes, contre 75.
- Nouveau test `reception.test.ts`. [Documentation](RECEPTIONS.md).

## Abandon affiché 4 s après la chute — 23 décembre 2026

- Après une chute, le résultat s'affiche au bout de 4 s. Avant, il fallait attendre l'arrêt du corps, parfois plus de 25 s.
- Changer d'onglet sur l'écran de résultat ne le remplace plus par le menu pause.
- Tests unitaires : 30 s au lieu de 5 pour ceux qui ne fixent pas leur limite. Une course entière simulée la dépassait sur une machine de CI lente. [Documentation](JALON5_COLLISIONS.md).

## Chutes dans toutes les disciplines — 23 décembre 2026

- Skieur tombé : plus aucun membre dans le corps, les skis ou la neige en slalom, en géant et en descente.
- La chute part de la dernière posture dessinée : plus de saut d'une image à l'autre au moment du choc.
- L'audit ne se trompe plus quand le skieur est à l'envers. [Documentation](JALON5_COLLISIONS.md).

## Bâtons du skieur — 23 décembre 2026

- Les bâtons ne traversent plus le corps, les skis ni la neige, dans les quatre disciplines.
- Slalom : bâtons droits, mains plus basses et plus en avant.
- Skieur tombé : les bâtons se posent sur la neige au lieu d'y disparaître.
- L'audit anatomique mesure aussi les bâtons. [Documentation](BATONS.md).

## Skier sans freiner, tracés refaits — 23 décembre 2026

- Neige : un virage coupé coûte de la vitesse, beaucoup en slalom, peu en descente (`turn-loss.ts`).
- Portes refaites et gardées comme données (`src/game/race-sets/`) : slalom 61, géant 49, super-G 41, descente 22.
- Slalom : épingles et verticales retirées, contre la règle ICR 803.2, car impossibles sans freiner au clavier.
- Super-G et descente : les skis ne restent plus bloqués dans l'ancien virage quand on braque de l'autre côté.
- La même commande donne le même virage sur une bosse et dans un creux.
- Les records repartent de zéro, car le tracé a changé ; la progression est conservée.
- Nouveau test `sans-freiner.test.ts` et outil `reglage-des-portes.test.ts`. [Documentation](VIRAGES_SANS_FREIN.md).

## Slalom au clavier — 22 décembre 2026

- Frein déjà tenu puis flèche : virage freiné, sans pivot. Flèche puis frein : pivot immédiat, comme avant.
- Les deux gestes sont indiqués dans la page « Commandes ».
- `tests/simulated-player.ts` : option `brakesInTurns`. Nouveau `tests/slalom-clavier.test.ts`.
- Correction : les portes manquées ne venaient pas du temps de réaction. [Documentation](SLALOM_CLAVIER.md).

## Test du décor deux fois plus court — 22 décembre 2026

- `environment-v4.spec.ts` ne redessine plus la même image pendant ses captures : 1,1 minute au lieu de 2,2 en local.
  Mêmes images, mêmes vérifications. [Détails](COUT_IMAGE.md).

## Départ de la descente — 22 décembre 2026

- Wengen part à 1 814 m au lieu de 1 870 m : 1 777 m, 527 m de dénivelé, 22 portes.
- `tools/terrain/move-start.py` : déplace le départ d'un site sans retélécharger le relief.
- Les temps de l'ancien parcours ne sont plus affichés ; la progression est conservée.
- `tests/simulated-player.ts` : vitesse au fil de la manche (`speeds`).
- Nouveau `tests/depart-descente.test.ts`. [Documentation](DEPART_DESCENTE.md).

## Géant au clavier sans aide — 22 décembre 2026

- `steer-shaping.ts` : en géant, frein et flèche donnent un virage freiné, puis le pivot après 0,4 s.
- `tests/simulated-player.ts` : allure du joueur (`pace`) ; le joueur tient compte du frein dans ce qu'il prévoit de ses touches.
- Nouveau `tests/geant-clavier.test.ts`.
- [Documentation](CHANGEMENT_DE_CARRE.md).

## Coût d'une image — 22 décembre 2026

- `engine.ts`, `far-relief.ts` : objets opaques dessinés du plus proche au plus lointain, ciel en dernier.
- `environment-profile.ts` : `TERRAIN_MAP_ANISOTROPY`, filtrage propre aux deux cartes de bruit du terrain.
- Nouveau `tests/browser/draw-order.spec.ts` : même image dans les deux ordres de dessin.
- [Documentation](COUT_IMAGE.md).

## Changement de carre et aide au pilotage — 22 décembre 2026

- `athlete/dynamics.ts` : en slalom et en géant, un dérapage resté de l'ancien virage est aligné dès que le joueur braque de l'autre côté ; la garde de carre lit l'angle du dérapage.
- `race-line-driver.ts` : en slalom et en géant, la vitesse prévue compte la pente pendant le freinage ; nouvelles marges.
- `pilot-assist.ts` : allure plus calme aux niveaux « Débutant » et « Intermédiaire ».
- `ui.ts` : « Relancer avec l'aide » après une manche perdue sans aide ; la ligne « Aucun temps validé » s'affiche sur une seule ligne.
- Nouveaux `tests/changement-de-carre.test.ts`, `tests/course-libre.test.ts`, `tests/aide-au-pilotage.test.ts` et `tests/browser/assist-offer.spec.ts`.
- [Documentation](CHANGEMENT_DE_CARRE.md).

## Jalon 4 : anatomie dans les quatre disciplines — 22 décembre 2026

- `athlete.ts` : `relieve()` déplace le bassin et tourne les genoux du minimum nécessaire pour que chaque jambe ait une pose possible ; rotation du tronc bornée ; mains devant et écartées hors recherche de vitesse.
- `athlete-audit.ts` : distance signée entre un membre et un ski.
- Nouveau `tests/browser/athlete-disciplines.spec.ts` : descentes complètes de GS, SL et DH sans aucun défaut anatomique.
- [Documentation](JALON4_BIOMECANIQUE.md).

## Jalon 7 : ambiance de course — 22 décembre 2026

- `finish-compound.ts` et `finish-arena.ts` : aire d'arrivée calculée sur le terrain mesuré (portique, tribunes, écran géant en direct, tentes, barrière au-delà des distances d'arrêt). Remplace l'ancienne arène en cubes et le public en capsules.
- `people-atlas.ts` : environ 1 000 spectateurs tirés du modèle du personnel, un seul atlas calculé au chargement.
- `start-house.ts` : cabane de départ imprimée, meublée et éclairée, barrières, drapeaux du pays hôte et public dehors. Dossard 41 en bleu, vêtements du personnel mats.
- `athlete/finish-gesture.ts` : le coureur arrêté réagit à son résultat (quatre humeurs) en regardant l'écran géant.
- `engine.ts` : plans TV d'arrivée devant la tribune, puis de face ; le bandeau du départ nomme le bon site et la bonne discipline.
- Résultats affichés 2,8 s après l'arrêt au lieu de 1,8 s.
- Nouveaux `tests/finish-compound.test.ts`, `tests/finish-gesture.test.ts` et `tests/browser/finish-moods.spec.ts`.
- [Documentation](JALON7_AMBIANCE.md).

## Jalon 6 : graphismes — 21 décembre 2026

- `terrain-shading.ts` : shader de terrain au pixel (dolomie litée, neige sur les vires, forêt lointaine, neige soufflée), en GLSL et en WGSL. Remplace la couleur de roche par sommet.
- `conifer-cards.ts` : arbres repeints, plus étroits, avec de vraies branches en volume près de la piste.
- `race-tracks.ts` : traces des coureurs précédents le long de la ligne de course.
- `cortina-environment-light.ts` : les ombres reçoivent la lumière renvoyée par la neige et les nuages ; exposition de jour 0,84.
- `prop-batches.ts` : objets fixes regroupés. Au départ de Cortina, 962 appels de dessin au lieu de 2 354 et 9,9 ms de processeur par image au lieu de 19,7.
- Nouveaux `tests/terrain-shading.test.ts`, `tests/browser/terrain-shader.spec.ts` et `scripts/measure-render-cost.cjs`.
- [Documentation](JALON6_GRAPHISMES.md).

## Jalon 1 : portes franchissables à vitesse de course — 21 décembre 2026

- `course-setter.ts` : charge de virage diminuée du dévers et de la raideur (`pitchLoad`), virage limité en vol et à la réception (`landingSwingM`, `landings()`), intervalle minimal (`minStepM`), ligne naturelle sur les murs en dévers (`wallShiftM`).
- `measured-gate-sets.ts` : Super-G à 1,2 g, géant et slalom à 1,4 g, descente à 1,3 g ; portes verticales du slalom de 5,3 à 5,9 m. Tables FIS de `docs/traces/` régénérées, 0 écart.
- `race-line-driver.ts` : la vitesse prévue compte la pente latérale, la raideur et les bosses (SL, GS, DH) ; réglages par discipline ; skis à plat en l'air.
- Nouveaux `tests/simulated-player.ts` et `tests/joueurs-simules.test.ts` : joueurs imparfaits au clavier et à la souris sur Cortina.
- `ci.yml` : suppression des étapes qui autorisaient une publication avec des échecs connus.
- [Documentation](JALON1_PORTES.md).

## Direction à la souris — 21 décembre 2026

- `input.ts` : réglage `steering` (« keys » par défaut, « mouse »). Avec la souris, l'écart du pointeur au milieu de l'écran donne une direction proportionnelle (`steeringFromMouse` : zone morte 4 %, braquage maximal à 60 % de la demi-largeur), mise en forme comme un stick. Une touche tenue l'emporte.
- Paramètres : liste « Direction ». Aides de course et de pause : « souris ←→ direction ».
- Nouveaux tests `tests/direction-souris.test.ts` (descente valide de Cortina à la souris, sans assistance) et `tests/browser/mouse-steering.spec.ts`.
- [Documentation](DIRECTION_SOURIS.md).

## Super-G : changements de carre, AZERTY, départ — 19 décembre 2026

- `dynamics.ts` : en SG et en DH, la garde anti-accrochage du ski extérieur du nouveau virage lit l'angle de glissement (`CATCH_SLIDE_ANGLE` = 0,06 rad puis 0,26 rad) au lieu d'une vitesse fixe (0,3 à 1,5 m/s). Ski extérieur à +0,25 s du changement de direction : −43,5° au lieu de −0,3° ; cap sur 0,8 s : −8,2° au lieu de +6,9°. Robots à touches : 31/35 descentes propres au lieu de 26/35. Le ski intérieur garde l'ancienne bande : avec l'angle, la jambe intérieure dessinée dépassait 40° d'abduction de hanche (`athlete-biomechanics.spec.ts`). SL et GS inchangés.
- `input.ts` : `KeyQ` tourne aussi à gauche et `KeyZ` met aussi en schuss (`STEER_KEYS`). L'aide affiche les lettres du clavier du joueur (Q D Z S sur AZERTY).
- Départ : murs, toit, cadre de porte, écrans et coureur en attente sont masqués quand la caméra du joueur est dans la cabane (`setCameraInside`). Les plans TV ne changent pas.
- R relance avec un décompte de 3 s, sans la cinématique, qui reste disponible dans la pause. Le message de porte manquée indique « R pour repartir ».
- Nouveau test `tests/jouabilite-v1.test.ts` (changement de carre à Cortina, touches AZERTY).
- [Documentation](JOUABILITE_V1.md).

## Rythme de jeu calme — 19 décembre 2026

- Réglage « Rythme de jeu » : Calme 80 % (défaut), Détente 65 %, Course 100 % (jeu d'avant). L'horloge de course ralentit ; la physique tourne toujours à 120 Hz par pas de 1/120 s, vitesses et chronos restent ceux de la course.
- Direction au clavier lissée (`SteerEase`) en Calme et Détente : libération de l'ancienne carre en 350–367 ms réelles au lieu de 133–150 ms ; la commande atteint toujours la pleine carre, la manette n'est pas lissée.
- SL en Calme et Détente : caméra de poursuite standard (4,65 m, 2,6 m, 51° + 11°), tremblement divisé par 2, flou de vitesse coupé.
- [Documentation](RYTHME_CALME.md), tests `tests/game-pace.test.ts`.

## Slalom : tibia dans la chaussure — 19 décembre 2026

- Le bassin est dessiné avec l'inclinaison de la neige sous les chaussures : la réaction et les carres se mesurent depuis la neige, pas depuis la verticale. La physique ne change pas.
- Le genou pivote pour garder le tibia dans le plan de la chaussure. Ce pivot reste borné par les amplitudes de la hanche et par le dégagement entre les jambes et entre la cuisse et les mains.
- Décalage médian du tibia au collier en virages SL enchaînés : 4,6 cm avant, 1,6 cm après ; à la réception : 1,9 cm avant, moins de 0,1 cm après. L'audit du Super-G reste à 0 violation.
- Nouveau test en mouvement `boot-fit-motion` : virages enchaînés, virage à droite, réception.
- [Documentation](RACCORD_CHAUSSURE_SL.md).

## Posture de slalomeur — 19 décembre 2026

- SL seulement, rendu seulement : la posture dessinée (`posture.ts`) et les bras (`render/athlete.ts`) changent ; physique, commandes, chronos et autres disciplines inchangés (écart 0 sur les images enregistrées).
- Jambe d'appui dessinée depuis l'inclinaison (carres + charge) : fléchie au changement de carre, jamais verrouillée (≥ 22°). Bassin 0,31–0,70 m au lieu de 0,35–0,83 m sur l'enchaînement de référence.
- Buste ≤ 45° hors schuss (76° auparavant entre les piquets) ; schuss dessiné seulement avec W/↑ sur skis presque à plat, garde de slalom revenue en 0,3 à 0,8 s dès que les carres prennent.
- Garde de slalom sur les angles mécaniques des bras, sans geste déclenché par les portes. Trois tests ajoutés dans `tests/posture-forces.test.ts`.
- [Documentation](SL_POSTURE.md).

## Géant : changements de carre et tracés techniques — 19 décembre 2026

- Profil physique propre au géant (`edgeRate` 2, `edgeBrake` 10, `bankRate` 2, `bankLead` 1, `kneeFloor` 0,35, `retraction` 0,35, `startPush` 1,7). Le super-G et la descente restent neutres.
- Libération de l'ancienne carre en 150 à 167 ms au lieu de 217 à 233 ms ; réponse établie inchangée (environ 1,8 g braqué à fond).
- `course-setter.ts` : rayon minimal des portes calculé avec la pente latérale (`deversLoad`, SL et GS seulement). SL et GS sont bornés à 1,6 g au lieu de 2,8 et 2,5 g.
- GS plafonné à 18 m/s : 53/53 portes, manche valide. SL : 59/55 portes au lieu de 52/49.
- Nouveau banc `tests/gs-transition.test.ts`. Le test de confinement du profil de slalom couvre maintenant SG et DH (règle changée, expliquée dans la documentation).
- [Documentation](GS_TRANSITIONS.md).

## Slalom : vitesse et nervosité — 19 décembre 2026

- Profil physique propre au slalom (`edgeRate`, `edgeBrake`, `bankRate`, `bankLead`, `kneeFloor`, `retraction`, `startPush`). Il ne change ni GS, ni SG, ni DH.
- Libération de l'ancienne carre en 125 à 158 ms au lieu de 208 à 233 ms. Changement de cap de 50° en 0,94 à 1,21 s au lieu de 1,27 à 1,48 s.
- Départ plus franc : 46 km/h 2 s après les poussées, au lieu de 16,5 km/h.
- Sensibilité des commandes selon la vitesse (`steer-shaping.ts`). Elle ne lit que les commandes et la vitesse : ce n'est pas une assistance.
- Caméra SL plus proche et plus basse, champ de vision dynamique, vibrations du relief, flou périphérique désactivable, son des carres selon la pression.
- Le rendu interpole aussi le cap, la carre et la pose entre les pas de 120 Hz.
- [Documentation](SLALOM_NERVOSITE.md).

## Postures de course — 19 décembre 2026

- Le bassin pivote autour de l'axe des chevilles (`pose.swing`). Le tibia d'appui repose sur la languette : inclinaison de tige de 15° plus la flexion mesurée de la tige.
- La flexion du tronc (`pose.flex`) équilibre le centre de masse sur la réaction sagittale de la neige (segments de Winter). Elle ne descend pas sous la consigne aérodynamique et le bassin peut reculer de 8° au plus.
- `dynamics.ts` transmet les forces de neige avant et verticale, ainsi que l'angle des tiges. La physique ne change pas.
- Protège-tibias et protège-mains de slalom, affichés seulement en SL, avec un test de dégagement de la combinaison dans `scripts/check_skier.mjs`.
- [Documentation](POSTURES_COURSE.md).

## Interface V6 — 18 décembre 2026

- HUD de course façon retransmission TV : chrono avec dossard et nom, intermédiaires avec écart vert/rouge, écart en direct au record personnel, cadran de vitesse, compteur de portes et porte suivante, rail de progression avec une graduation par porte, distance restante.
- Statut (déséquilibre, DSQ, DNF, replay) visible seulement en cas d’anomalie ; aide clavier effacée après 9 s ; télémétrie et FPS seulement avec l’option Télémétrie.
- Lobby refait : menu principal vertical, cartes d’épreuve avec record local, barre de sélection, profil joueur, navigation clavier (← →, 1–4, Entrée, T, Échap).
- Écran d’épreuve, pause ancrée à gauche, tableau d’arrivée (rang personnel, écarts aux intermédiaires, meilleurs temps), écran de chargement avec conseils.
- Manette : croix directionnelle, Start (pause), Y (caméra), Back (recommencer).
- [Documentation](INTERFACE_V6.md).

## Équipement 3D — 19 décembre 2026

- Casque à coque rigide sur les oreilles, calé sur la tête. Jugulaire sous la mâchoire. Lunettes avec bandeau à silicone et jonc moulé.
- Plaque de course, butée et talonnière carrées, bras de freins, talon et butée de semelle, strap de serrage.
- Test de dégagement casque/lunettes contre la peau de la tête dans `scripts/check_skier.mjs`.

## Atelier matériel — 19 décembre 2026

- Page Équipement refaite en atelier : onglets SL, GS, SG, DH, fiche technique, banc d'essai mesuré sur la physique, fiche de réglages (longueur, rayon, flex, angle de carre), bornes FIS.
- Réglages enregistrés par discipline et appliqués en course (`src/game/ski-setup.ts`, `src/game/setup-bench.ts`).
- Tests : `tests/ski-setup.test.ts`, nouveau test navigateur dans `tests/browser/lobby.spec.ts`.

## V1.18 — 20 novembre 2026

- Roche photographique CC0 Rock Face 03 : albédo, normale OpenGL et ARM sur les trois familles de falaises ; provenance, tailles et empreintes contrôlées.
- Crêtes plus larges et détaillées, fractures, corniches de neige et orientation des faces corrigée. Rameaux secondaires en volume pour la forêt proche.
- Neige damée avec détail Snow 02 ; normales des deux bordures corrigées et cartes de poudreuse partagées. Régression testée dans les quatre profils.
- Éclairage d’environnement ciel/neige préfiltré, lumière du soir et profondeur de brume. Correction du skybox automatique surpeignant le ciel.
- Halos respectant leur transparence, sans grands rectangles blancs ; suppression des faux aplats lumineux sur la piste, éclairée par les spots 3D existants.
- [Preuves, tests et mesures](references/graphics-v118/README.md). Relief artistique, mesures GPU joueur non disponibles. Coureur, simulation, 42 portes, seuil strict >45 %, chrono et contrôles conservés.

## V1.17.1 — 19 novembre 2026

- Suppression de quatre requêtes audio vers des MP3 optionnels absents (`carving`, `ice`, `wind`, `crowd-long`). Les six fichiers réellement livrés, les synthèses Web Audio et les ambiances existantes restent actifs.
- Régression navigateur : vérifier le type MIME audio en plus du statut HTTP pour détecter les fichiers manquants masqués par le repli HTML de Vite.
- V1.17 a été publiée après CI (PR #42, workflow 44405241026). Le correctif du banc IK de la PR #43 passe 174 tests unitaires et 7 tests navigateur sans assertions PlayCanvas ; fusion `83e2636`.

## 1.10.0 — 17 novembre 2026 — Studio Kit 3D / PBR / LOD

- Analyse de l'archive utilisateur Studio Kit 2026 (11 GLB, 42 cartes PBR, scripts et rapports). Réutilisation **sélective** ; aucun remplacement aveugle de modèles au rendu inférieur ou du terrain physique.
- PBR original inspiré des recettes du kit `granite_alpine` / `slate_ridge` : albédo, normales et rugosité sur les faces rocheuses groupées des quatre secteurs de Super-G, UV et tangentes inclus.
- Distance de visibilité des modèles CC0 de décor, par qualité graphique, avec hystérésis et fond alpin groupé toujours présent.
- Athlète GLB à 18 joints maintenant équipé de cartes OpenGL de micro-normales de tissage/carbone, roughness/metallic et ambient occlusion embarquées avec ses textures UV, selon les principes du générateur PBR du kit.
- Gerbes de neige à la réception des sauts, séparées des gerbes du carving et bornées selon la qualité (y compris léger retour visuel en qualité basse).
- Nouveaux tests unitaires pour LOD et neige, contrôles du générateur GLB PBR plus stricts. Rapport d'intégration et empreintes dans `docs/STUDIO_KIT_2026.md`.
- Pas de mocap, de nouveaux scans photo ni de benchmark FPS matériel garantis.

## 1.9.0 — 17 novembre 2026 — sécurité de réception et vrai textile du coureur

- Après inspection de la capture de saut : maintien de la caméra lissée au-dessus de la piste pour supprimer le grand vide bleu, et ski topsheet UV bleu nuit / graphite avec motif compétition original à la place du matériau orange prototype.

- Après les cinq crêtes majeures de Super-G, les portes sont décalées hors de l'appel (-18 m) et d'une zone libre de réception (+80 m), avec intervalle minimal de 36 m ; ces marges sont des choix de gameplay et ne remplacent pas les règles FIS.
- La teinture bleue des deux bords devient irrégulière et texturée comme un colorant pulvérisé, avec barres de repérage aux abords des sauts et guides autour des portes ; toutes les bandes partagent un mesh.
- Skieur glTF à 18 os conservé mais désormais réellement **texturé** : UV propres avec coutures cylindriques, PNG albédo intégrés au GLB pour trame technique, éléments carbone, dossard n°61 et masque réfléchissant.
- Nouvel habillage de combinaison bleu glacier / bleu nuit et liserés turquoise, sans recopier des sponsors ou modèles propriétaires.
- Tests de structure PNG/GLB et UV, assertions de sécurité de l'espacement, vérification navigateur des surfaces texturées et du colorant atomisé.
- Les textures sont originales et restent un progrès semi-réaliste : aucun photo-scan ni mocap haute précision revendiqué.

## 1.8.0 — 16 novembre 2026 — Super-G sinueux et vrai geste de chronométrage

- Nouvelle ligne centrale de vitesse qui s'enroule à travers plusieurs vallons ; le sol, les bords neigeux, les filets et les portes suivent la même trajectoire.
- Espacement des portes SG non uniforme (minimum >25 m), portes ouvertes 7,6 m / verticales 10 m, alternance rouge/bleu inchangée.
- Marquages bleus continus de part et d'autre de la piste, rappels sur bosses et aux portes, tous épousant le terrain et regroupés en un mesh.
- Évolution originale du paysage : forêt d'épicéas, glacier dénudé, roche d'arête, puis zone d'arrivée, avec rochers groupés et panneaux de secteur.
- Fanions textiles incurvés et structurés, textures originales 1024×512 tissées avec ourlets et œillets. Toujours des piquets flexibles amortis au contact.
- Départ plus ressemblant à une cabane de compétition avec parois jaunes originales, cadres, compteurs et portillon amorti à ouverture lors du passage.
- Fin du geste de célébration : le coureur tend la main vers l'avant et vers le bas pour rencontrer une cellule photoélectrique. Interruption de faisceau et chrono interpolés à l'intérieur du tick 120 Hz.
- Replays précédents compatibles grâce au champ d'animation facultatif `finishReach`. Tests du chronométrage, des nouvelles courbes et captures Chromium.
- L'ensemble reste original, sans assets CarveMania ni logo sponsor non autorisé ; ni photoréalisme AAA ni homologation officielle revendiqués.

## 1.7.0 — 16 novembre 2026 — Super-G entièrement repensé

- Course originale `Glacier Express` étendue à 1 980 m avec 34 portes alternées, virages espacés, reliefs de compression et cinq bosses importantes.
- Relief terrain identique dans l'image et dans les calculs de physique ; décollage naturel automatique au franchissement rapide d'une crête, trajectoire balistique et amortissement de la réception. Simulation stable à 120 Hz, sans prétention à l'homologation.
- Portes de Super-G à quatre piquets visuels et deux petits panneaux textiles de taille inspirée des prescriptions FIS ; les deux pivots internes gardent les collisions/ressorts antérieurs.
- Original chalet de départ Super-G, portillons chrono articulés, barrettes de couleur et marquages bleus à l'approche des sauts.
- Animation du skieur : impulsion sur les bâtons au départ, flexion en vol, épaules qui accompagnent le piquet, main levée après la ligne d'arrivée. Résultat légèrement différé en SG pour rendre la célébration visible.
- Traces SL/GS/DH, records et anciens replays préservés ; nouvelles données d'animation enregistrées comme champs optionnels.
- Tests unitaires dédiés au terrain, aux portes, aux décollages et test Chromium du départ, de la piste et du matériel.
- Sources de référence consultées : FIS ICR 2024 / broadcaster manual et les vidéos fournies par le joueur ; aucune texture, logo ou moteur propriétaire copié.

## 1.6.0 — 16 novembre 2026 — intégration sélective des fichiers fournis

- Nouvel état `skid` avec perte puis récupération progressive d'adhérence, effet réduit pour rester jouable ; prise de carre progressive conservée.
- Mesure de `pressure` depuis la courbure du terrain, compression visuelle du skieur, légère vibration de caméra et FOV croissant avec la vitesse.
- Zones de neige fraîche/poudreuse déterministes sur les bords de piste et sous la neige, avec adhérence et freinage spécifiques ; affichage du type de neige dans le HUD.
- Distinction des chocs de protections de tibia et de bras sur les piquets, résonance élastique amortie de leur pointe supérieure et réactions corporelles déjà existantes conservées.
- Deux nouvelles couches de son procédural (vibration des carres et souffle de poudreuse), sans remplacer les MP3 ElevenLabs intégrés.
- Deux nouveaux canaux optionnels dans les replays, compatibles avec les sauvegardes V1.5.
- Tests de non-régression et validations GitHub Actions avant publication.
- Éléments issus de deux propositions utilisateurs (`alpine-ski-pro-v1.5.patch` et `alpine-ski-pro-v1.5-fichiers.zip`) intégrés de manière sélective, sans écraser l'avatar V1.5.

## 1.5.0 — 16 novembre 2026

- Carving : transfert de poids dépendant de la vitesse, adhérence modulée par la charge et vibrations déterministes sur neige dure.
- Animations : articulation de jambes et chevilles affinée, bassin plus engagé, compensation du torse et réaction aux collisions de piquets.
- Portes : deuxième section souple, flexion non linéaire et retour élastique ; règles et chronométrage préservés.
- Audio : frottement granuleux synthétique sur carres fortement sollicitées ; MP3 ElevenLabs carving toujours absent.
- Replays : nouvelles données de posture enregistrées et interpolées, anciennes sauvegardes compatibles.
- Tests supplémentaires de simulation, replay et rendu navigateur.

# Historique

## 0.1.1 — 16 novembre 2026

- Charge extérieure et flexion influencent le rayon ; longueur des skis prise en compte dans la réponse et l'adhérence. La force latérale totale est bornée par le contact.
- Flexion de la géométrie des skis, conservée dans les nouveaux replays ; anciens replays compatibles.
- Neige avec normales procédurales et zones de granite sur les versants.
- Écran d'arrivée avec chronomètre réel, pente adoucie vers l'aire de décélération, tribunes alignées au terrain.
- Préférences persistantes, reprise robuste après sauvegarde corrompue, écart au record aux intermédiaires.
- Navigation mobile accessible, icônes et retrait de la vignette pendant la course.
- Repli WebGPU renforcé : détection d'adaptateur matériel et test d'allocation avant de lier le canvas. Récupération vers WebGL 2 après certaines erreurs de périphérique.
- Gestion des matériaux améliorée lors des changements d'équipement.
- Correction de l’affichage des centièmes au passage d’une minute.
- 19 tests unitaires ; nouveaux contrôles du rendu et du build de production.

## 0.1.0 — 15 novembre 2026

- Première boucle complète de slalom, athlète GLB riggé, simulation 120 Hz, piquets articulés.
- Quatre tracés, équipements, caméras, météo/qualité, interface, chronos, DQ, records, fantôme et replay.
- Profil et XP local, son ElevenLabs (musique, impacts, public) et synthèse neige/vent.
- GitHub Actions, documentation et PR #1. Tests Cloud et GitHub réussis ; Pages bloqué par l'activation propriétaire.

## 1.17 — 18 novembre 2026, contact et forces Super-G

Carres et directions de skis transmises par le solveur 120 Hz ; pression normale directionnelle, suppression des forces de neige en vol, suspension amortie, IK de semelles sur pente/dévers et pieds libres en vol. Correction du côté extérieur du rig après yaw 180°, pose à faible vitesse, hauteur du bassin et traces depuis les contacts réels. 42 portes reconstituées, archives de records préservées, sunset par défaut, branches volumétriques à la place de trois couches de cônes. Tests du squelette réel et navigateur ajoutés ; preuves/limites dans REALISM_2026_11_18.md.

- Validation visuelle V1.17 : correction du plan de clipping trop court qui coupait le dôme du ciel et affichait un grand disque rose à l’horizon.
