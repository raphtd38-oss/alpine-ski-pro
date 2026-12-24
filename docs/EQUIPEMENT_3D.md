# Réalisme de l'équipement 3D

> Matériel de l'ancien skieur, refait le 24 décembre 2026 : [SKIEUR.md](SKIEUR.md). Les observations et les références restent utiles.

19 décembre 2026. Le casque, les lunettes, les chaussures et les fixations du skieur (`public/assets/racer/competitor.glb`) sont reconstruits par `scripts/athlete/race_hardware.py`. Tout est modélisé ici, sans marque ni logo. Les photos de course et de matériel fournies par le joueur ont servi de référence de forme uniquement.

## Changements

| Élément | Avant | Après |
|---|---|---|
| Casque | Coque arrondie, oreillettes rondes posées à l'extérieur, comme un casque audio | Coque rigide qui descend sur les oreilles et la nuque. Encoche à la tempe pour la sangle des lunettes, jonc en élastomère sur le bord, aérations moulées sur les oreillettes |
| Calage | Dimensions fixes | Coque calée sur la peau réelle de la tête HM08 : au moins 11 mm de mousse partout |
| Jugulaire | Tige qui flottait près de la joue | Sangle qui part de l'intérieur de l'oreillette et passe sous la mâchoire, à 4,5 mm de la peau |
| Lunettes | Bandeau fin, au même rayon que la coque (chevauchement) | Bandeau de 34 mm posé 3 mm au-dessus de la coque, avec bandes de silicone. Jonc moulé autour de l'écran |
| Plaque | Couche sombre peu visible | Plaque en aluminium à extrémités carrées sur une couche d'amortissement en élastomère, plus étroite que le patin |
| Fixations | Butée et talonnière en dôme | Boîtiers carrés et effilés avec capot métallique. Talonnière avec coupelle sur le talon de la chaussure. Bras de freins repliés le long de la plaque |
| Chaussure | Semelle ovale | Talon et butée de semelle carrés, sur lesquels serrent les mâchoires. Strap de serrage avec came en haut du collier |

La hauteur entre la semelle de ski et la semelle de chaussure ne change pas : 44 mm sous la chaussure. Le règlement FIS des équipements de compétition fixe le maximum à 50 mm. Les ancrages de chaussure, la cinématique et la physique ne changent pas.

## Vérification

- `scripts/check_skier.mjs` (lancé par `npm test`) mesure, en pose de référence, la distance entre chaque sommet du casque, de la jugulaire et des lunettes et chaque triangle de peau de la tête. Le test échoue si l'équipement entre dans la tête, ou s'il reste moins de 8 mm de mousse sous la coque.
  - Mesures : casque à 2,5 mm de la peau au plus près (la jugulaire), coque à 9,4 mm, lunettes à 9,5 mm.
  - Ce test échoue sur l'ancien GLB (« Race helmet enters the head »). Les anciennes oreillettes traversaient les oreilles.
- Le build est reproductible : la même archive source donne le même GLB, à l'octet près.
- Taille du GLB : 3,57 Mo, sous la limite de 4 Mo de l'audit des ressources.
- Le panneau d'analyse (`?anatomie=1`) a un nouveau cadrage « Casque » ou « Chaussures et plaques » pour les gros plans.

## Captures (avant / après)

`docs/references/equipement-3d/` : `avant-casque` / `apres-casque`, `avant-casque-face` / `apres-casque-face`, `avant-fixations` / `apres-fixations`, `avant-talons` / `apres-talons`.
