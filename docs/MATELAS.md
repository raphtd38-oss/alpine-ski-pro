# Les matelas de protection du départ et de l'arrivée

Mise à jour : 25 décembre 2026. Ce document couvre les matelas qui bordent la rampe de départ et qui ferment l'aire d'arrivée,
la neige tassée à leur pied et l'écriture des imprimés de la course. La physique, les temps et les records ne changent pas.

![Avant et après, mêmes points de vue](captures/matelas/avant-apres.jpg)

## Ce qui n'allait pas

| Défaut de la version publiée | Cause |
| --- | --- |
| Les barrières étaient des boudins lisses et gonflés, sans couture ni pli. | Une surface arrondie, la même tous les 2 m. |
| Elles semblaient posées sur la neige comme un ruban. | Rien ne cachait leur pied. |
| Les mots étaient petits et flous. | Une bande de 70 à 85 points de haut par face. Il y en a maintenant 314. |
| Les imprimés n'avaient pas la même écriture que le jeu. | Une police d'ordinateur ordinaire, Arial. |

## Un matelas

Chaque matelas est un bloc de mousse de 2 m de long, 1,22 m de haut et 56 cm d'épaisseur, dans une housse en bâche.

- **La housse est simulée.** Elle est un peu plus grande que la mousse (2 %), froncée le long de ses coutures, puis elle tombe sous
  son poids. Ses faces gonflent de quelques centimètres et ses plis sont ceux d'une bâche épaisse, larges, jamais fins.
- **Elle est cousue et équipée.** Passepoil sur les arêtes, imprimé soudé sur la face, rabat qui ferme le joint, poignées,
  sangles et boucles au dos, œillets, aérations.
- **Elle a servi.** Frottements gris des skis et des pelles, saleté séchée au pied, traces de pliage.
- **Il y a deux modèles**, posés en alternance, pour qu'un pli ne se répète pas d'un matelas à l'autre.

![De près : coutures, joints, imprimé et neige au pied](captures/matelas/details.jpg)

## Dans le jeu

- `public/assets/start/mats.glb` (155 Kio) contient les deux modèles, 268 triangles chacun, et une feuille peinte commune.
- `src/render/safety-mats.ts` pose les rangées. Chaque matelas touche le précédent, suit la pente et penche un peu selon le
  terrain. Dans une courbe, les coins qui se toucheraient sont pressés l'un contre l'autre, comme de la mousse.
- L'imprimé de l'épreuve va d'un matelas à l'autre et se lit dans le bon sens depuis la piste : nom de la station, épreuve,
  nom du jeu, bandes de couleur. Il change avec la piste.
- La neige est tassée contre les matelas, des deux côtés, en bourrelet irrégulier. Elle a la même matière que la neige de la
  montagne, avec plus de grumeaux.
- Il y a 21 ou 22 matelas au départ, et 128 à l'arrivée du slalom, 156 en géant, 163 en super-G, 154 en descente.
- `src/render/print.ts` réunit les noms des épreuves et l'écriture de tous les imprimés : matelas, cabane, portique, tribunes,
  tentes, écrans et panneaux. C'est celle des menus et des dossards, Barlow Condensed.

Un défaut trouvé en les posant est corrigé : la première tribune touchait la barrière par un coin. Les trois tribunes du côté
laissent maintenant plus d'un mètre pour passer derrière les matelas.

Les anciens boudins sont retirés du code (`MeshBatch.cushions`), avec leurs images peintes.

## Coût d'une image

Images de 1280 × 720 en qualité haute, dessinées par le processeur (pas de carte graphique ici), moyennes de trois moments du
film de départ et de deux moments de l'arrivée.

| | Film : appels de dessin | Film : temps d'une image | Arrivée : appels de dessin | Arrivée : temps d'une image |
| --- | --- | --- | --- | --- |
| Slalom | 254 → 255 | 1,35 → 1,34 s | 316 → 320 | 1,80 → 1,82 s |
| Géant | 230 → 231 | 1,55 → 1,47 s | 460 → 464 | 2,17 → 2,19 s |
| Super-G | 221 → 222 | 1,22 → 1,25 s | 296 → 300 | 2,28 → 2,27 s |
| Descente | 230 → 231 | 1,63 → 1,63 s | 284 → 288 | 2,61 → 2,74 s |

Le film de départ coûte autant qu'avant et l'arrivée environ 2 % de plus. Une rangée entière est un seul objet à dessiner : à
l'arrivée, 34 000 à 44 000 triangles pour les matelas et 22 000 à 27 000 pour la neige. Les mesures sur une vraie carte
graphique restent à faire.

## Refaire les matelas

Ils sont fabriqués par `scripts/start/mats.py`, dans [l'atelier de la cabane](../scripts/start/README.md). Deux fabrications
donnent le même fichier, octet pour octet.

## Contrôles

`tests/safety-mats.test.ts` vérifie, sur le vrai fichier et sur le terrain mesuré des quatre pistes :

- le poids du fichier, les triangles, et que l'ombrage de chaque face regarde du bon côté ;
- que les matelas se suivent sans trou le long de leur ligne, leur face vers les coureurs, et qu'il en manque moins d'un ;
- qu'aucun ne traverse son voisin, qu'aucun coin ne flotte au-dessus de la neige et que leur dessus reste à plus de 72 cm d'elle ;
- que les morceaux de l'imprimé se suivent dans le sens de la lecture ;
- que la neige du pied est posée sur le sol, visible d'en haut, et reste sous 36 cm ;
- que personne dans le public n'est à moins de 30 cm du dos d'un matelas.

## Limites

- Les matelas ne bougent pas quand un skieur les touche. À l'arrivée, le skieur s'arrête toujours avant
  ([contrôle de l'aire](JALON7_AMBIANCE.md)).
- Les dimensions sont celles d'un matelas courant ; elles ne viennent pas d'un règlement ni d'un fabricant.
- Les matelas en pied des filets, le long de la piste, n'existent pas encore.
