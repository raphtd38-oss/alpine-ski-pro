# Qualification de l’athlète · Super-G

**Branche de développement, 12 décembre 2026. La qualification Super-G reste ouverte.** Le pilote a terminé le profil schématique de Cortina en 100,95 s avec 42 portes sur 42. Sur le relief Veneto, il a franchi la cellule après 133,00 s avec 30 portes validées sur 32. Les portes 7 et 10 manquées invalident son résultat. Dans les deux essais, le pilote utilise les commandes du joueur, le chronométrage et les collisions du jeu. La géométrie des portes Veneto est une reconstruction. [Essai schématique](evidence/course-profile.json) · [Essai Veneto](evidence/course-veneto.json) · [PR de développement nº 93](https://github.com/raphtd38-oss/alpine-ski-pro/pull/93)

## Corps, rig et mécanique

| Quantité vérifiée | Résultat et interprétation |
|---|---|
| Squelette anatomique de référence | 206 os pour le décompte adulte conventionnel, 80 axiaux et 126 appendiculaires. Le corps chaussé de jeu utilise un modèle réduit. |
| Rig graphique chargé | 83 os dans la palette glTF, dont 80 influencent directement la peau. La racine et deux os de paupières transmettent des transformations ou figurent dans la palette sans poids directs. |
| Éléments du rig pilotés pendant le ski | 30 transformations, bassin compris. Cinq segments rachidiens, trois segments cervicaux et la tête se coordonnent avec le bassin. Par côté, quatre éléments de jambe et six de la ceinture scapulaire, du bras et de la main sont pilotés. Les 30 phalanges pondérées se referment sur les poignées au montage et suivent les poignets. |
| Coordonnées physiques indépendantes en ski debout | **29**. Trois translations du système et du bassin, quatre coordonnées d’inclinaison, de flexion et de rotation du bassin et du tronc. Chaque ski a six coordonnées, hauteur, tangage, lacet, roulis, flexion et torsion. Le collier, l’épaule, le coude, la pronosupination et le tangage du bâton ajoutent cinq coordonnées de chaque côté. |
| Géométrie du GLB | 10 637 sommets pondérés, 39 100 triangles au total, 8 matériaux, 0 clip, 3 274 996 octets. Les deux skis déformables s’ajoutent au chargement. |
| Dimensions du corps | Taille de construction 1,82 m. Fémur 447,30 mm, tibia 455,23 mm, bras 264,71 mm, avant-bras 273,21 mm. Masse de calcul 80 kg plus 4 kg de masse équivalente à chaque ski. |

Les directions locales, débattements de l’athlète équipé, inerties, raideurs, amortissements et plafonds de couple des moteurs figurent dans le code. Les fléchisseurs et extenseurs du genou disposent d’activations antagonistes. Leur couple produit un effort axial par le bras de levier de la chaîne fermée. La réception sollicite les extenseurs en fonction de la vitesse d’approche et de la course de flexion disponible. Le tendon rotulien transmet la tension par un bras de levier dépendant du genou. Son allongement est une estimation quasi statique. La rotation tibiale terminale et la patella sont couplées à la flexion. Les autres groupes du tronc et des membres sont représentés par des couples nets. [Paramètres articulaires](../../src/game/athlete/anatomy.ts) · [Dynamique](../../src/game/athlete/dynamics.ts)

Le même rig sert aux quatre disciplines, au fantôme et aux replays. Le calcul à 120 Hz comprend trois sous-pas mécaniques de 1/360 s. Les commandes changent la demande de couple et de posture. Chaque ski reçoit les réactions normales et tangentielles de cinq stations, calculées sur sa forme déformée. Sur le MNT Veneto, le moteur renouvelle le plan de contact lorsqu’un point traverse une arête de triangle. Les efforts longitudinaux, latéraux et leurs moments modifient la vitesse et l’orientation. Le bassin conserve un écartement transversal des pieds imposé. Les muscles individuels, le rachis vertèbre par vertèbre, les ligaments séparés et la déformation des tissus mous restent hors du modèle résolu. [Profil des disciplines](../../src/game/discipline-physics.ts) · [Terrain Veneto](../../src/game/veneto-terrain.ts)

## Équipement et provenance

Le ski masculin de Super-G mesure 2,12 m, avec un rayon nominal de 46 m, un patin de 64 mm et un cambre initial de 6 mm. Chaque ski porte une semelle, des carres, une spatule et un talon. Le rendu échantillonne sa forme sur 36 intervalles. La hauteur d’appui de la chaussure est de 44 mm et la longueur de semelle de 312 mm. Coques, colliers sur pivot, chaussons, quatre crochets et leurs crémaillères, butées, talonnières et plaques sont modélisés. Les fixations restent engagées pendant la chute. Chaque bâton courbé se place dans sa propre main. À faible vitesse, une pointe plantée transmet un effort de compression jusqu’au relâchement. La géométrie des mains utilisée pour le calcul de cette poussée est réduite. [Géométrie commune aux contacts et au rendu](../../src/game/athlete/ski.ts) · [Fabrication du matériel](../../scripts/athlete/race_hardware.py)

Le règlement FIS 2026/27 et les fiches Kästle RX12 SG Factory FIS WC, Lange World Cup RS ZC, LOOK PX 18 Rockerace et Rossignol Hero GS–SG ont servi de références. Les constantes de neige, les raideurs, les masses équivalentes et le comportement de la fixation restent des hypothèses de simulation. Le corps, les poids et la peau HM08 proviennent d’assets MakeHuman CC0. L’atlas anatomique BodyParts3D reste disponible pour la consultation hors ligne. Les prix, formats, adaptations, liens et licences figurent dans le registre. [Recherche et liens fabricants](RECONSTRUCTION.md#matériel-de-référence) · [Sources et licences des assets](../ASSETS.md)

## Essais physiques et visuels

| Essai à 120 Hz | Profil schématique | MNT Veneto |
|---|---:|---:|
| Portes validées | 42 / 42 | 30 / 32 |
| Résultat | Course classée | Arrivée, deux portes manquées |
| Vitesse maximale | 116,31 km/h | 96,29 km/h |
| Réaction normale maximale divisée par le poids du système | 5,22 | 23,47 |
| Maximum sur une moyenne glissante de 100 ms | 3,38 | 9,99 |
| Pénétration maximale au contact | 30,7 mm | 68,9 mm |

Ces deux descentes utilisent le pilote de diagnostic qui anticipe le freinage et prend en compte le dévers ainsi que le rayon du ski SG. Les mesures d’une descente dépendent de la ligne et des commandes. Sur Veneto, le pic se produit à 364,65 m. Les essais Chromium avec les commandes de référence, prudentes et rapides atteignent tous la cellule et manquent les mêmes portes 7 et 10. [Commande du pilote](../../src/game/race-line-driver.ts) · [Relevé des trois descentes Chromium](evidence/chromium-veneto-descents.json) · [Protocole](../../tests/browser/veneto-lidar.spec.ts)

Un essai distinct reprend exactement le même état avant une compression, les mêmes commandes et les mêmes coefficients de neige. À 120 Hz, la préparation musculaire a abaissé le pic de 26,74 à 13,34 fois le poids du système et le maximum moyen sur 100 ms de 10,01 à 6,47. À 240 et 720 Hz, le nouveau pic atteint respectivement 10,74 et 10,50. L’écart du pic à la fréquence de jeu et la pénétration mesurée atteignant 52 mm sur cet essai demandent une nouvelle calibration. Ces forces sont celles du contact skis–neige. [Entrées du test](evidence/impact-inputs.json) · [Avant](evidence/impact-before.json) · [Après](evidence/impact-after.json)

Sur les deux virages photographiés, le ski extérieur reçoit 709 N dans un sens et 890 N dans l’autre. En vol, les deux réactions normales sont nulles. Au premier contact enregistré, elles atteignent 654 et 1 637 N. Le test Chromium vérifie la longueur des segments, les cibles de cheville et les poignées dans les virages, puis le maintien des deux chaussures à cinq instants après une collision. Il exige moins de 0,5 mm d’écart sur la longueur des segments et moins de 3 mm entre chaque cheville et sa cible. Sur les dix captures finales, le maximum mesuré est de 0,116 mm pour les segments et de 0,145 mm pour les chevilles. L’écart maximal entre le doigt témoin et la surface théorique de la poignée est de 1,797 mm. Une précédente chute présentait un écart de 337 mm. La contrainte physique de longueur s’applique désormais aussi pendant la chute. Sur la vue de chute corrigée, la neige occulte encore une partie des membres et du matériel. La collision du corps complet reste à traiter. [États physiques](evidence/samples.json) · [Mesures sur le rig affiché](evidence/poses.json)

[Face](evidence/face-avant.jpg) · [Dos](evidence/dos.jpg) · [Profil en recherche de vitesse](evidence/profil.jpg) · [Trois quarts en virage](evidence/trois-quarts.jpg) · [Visage](evidence/visage.jpg) · [Chaussage](evidence/chaussage.jpg) · [Prise de bâton](evidence/prise.jpg) · [Vol](evidence/vol.jpg) · [Réception](evidence/reception.jpg) · [Chute](evidence/chute.jpg) · [Vidéo du changement de carre, H.264, 864 × 648, 32 images à 12 i/s](evidence/changement-de-carre.mp4)

La séquence EPFL du Super-G masculin d’Almaty montre une alternance d’extension entre les jambes et un bassin qui traverse les appuis. Le jeu reproduit le signe de cette asymétrie et la flexion du tronc en recherche de vitesse. La vidéo sportive est monoculaire et comporte des occultations. Les pressions, couples et angles 3D de ce modèle restent à confronter à des données instrumentées sur neige. Le gros plan montre aussi les limites de finition des bords du col et du masque. [Référence EPFL et observations](RECONSTRUCTION.md) · [Angles projetés et occultations](../references/athlete-superg/reperes-video.json)

## Vérifications et performances

La compilation TypeScript/Vite et l’audit du pack de production ont réussi. **283 tests unitaires sur 299 ont réussi.** Dix scénarios de slalom et six de géant échouent encore. Les 16 contrôles ciblés du profil SG, des collisions et de l’approche des portes passent. Sur Chromium, le cadrage à 15 et 60 images/s, la descente complète du profil SG, le retour arrière du replay, la commande tactile de schuss et le départ télévisé ont réussi. Les deux scénarios de descente Veneto échouent sur les portes manquées. Les scénarios visuels de virage, vol, réception et chute avaient été vérifiés lors de la campagne précédente. [Tests du slalom](../../tests/slalom-clean-runs.test.ts) · [Tests du géant et de la descente](../../tests/gs-dh.test.ts)

| Mesure locale | Base avant reconstruction | Mesure intermédiaire du nouveau modèle |
|---|---:|---:|
| CPU par pas sur le profil schématique, médiane / P95 | 0,0049 / 0,0236 ms | 0,0638 / 0,1658 ms |
| Image WebGL2 en qualité basse sur Veneto, médiane / P95 | 473,4 / 568,4 ms | 510,1 / 1 013,8 ms |
| Appels de dessin / primitives | 352 / 261 198 | 170 / 230 710 |
| Mémoire graphique déclarée par le moteur | 713 474 568 octets | 705 431 104 octets |
| Chargement observé | 6 845 ms | 9 251 ms |

Les deux captures de performance utilisent le même terrain, le même cadrage, 960 × 720 et 32 images chronométrées sur SwiftShader. Le nombre d’appels de dessin baisse et le temps d’image observé augmente. Les temps de calcul sur cette machine logicielle, mesurés avant la dernière correction de réception, laissent ouverte la performance finale sur GPU joueur. [CPU avant](evidence/physics-before.json) · [CPU après](evidence/physics-after.json) · [Rendu avant](evidence/render-before.json) · [Rendu après](evidence/render-after.json)

## Reproduction et suite de qualification

Après préparation du MNT Veneto et du pack indiqués dans le dépôt, exécuter les commandes depuis la racine. Le script de capture prend l’URL d’un serveur Vite de développement. Les fichiers d’état accompagnent les images pour permettre leur comparaison.

```sh
npm run assets:verify
npm run assets:audit -- --require-pack
npm test
npm run build
node scripts/validate-athlete-course.mjs profile
node scripts/validate-athlete-course.mjs veneto
node scripts/validate-athlete-course.mjs impact
CHROMIUM_PATH=/usr/bin/chromium npm run test:e2e -- tests/browser/athlete-anatomy.spec.ts tests/browser/force-contact.spec.ts
node scripts/capture-competitor.mjs http://127.0.0.1:5173
```

Le point de restauration initial est le tag `baseline/athlete-2026-12-10` sur `61e46f0`. L’audit et les sources sont dans `22bbd20`, les appuis indépendants dans `8b5cb19`, le corps et le matériel dans `a773b07`. Le retrait des GLB classiques, A100/A250, rigs à 25 os, directeurs de pose et anciens générateurs est enregistré dans `9dd64c2`. La géométrie commune du ski et les chaînes anatomiques figurent dans `67c69a3`, la continuité du chaussage en chute dans `d8ae679` et la réception anticipée dans `fa8a30d`. La prochaine vérification sur piste porte sur la trajectoire à l’approche des portes 7 et 10 et les charges mesurées autour de la station 365 m. Les critères de qualification et de publication restent ouverts. [PR et état des validations](https://github.com/raphtd38-oss/alpine-ski-pro/pull/93/checks)
