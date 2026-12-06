# Cortina : terrain mesuré de référence

## Reproduire le terrain

Le modèle numérique de terrain (MNT) régional provient de levés LiDAR. Les six dalles couvrent un rectangle de 6 km × 4 km, le versant et la zone de dégagement à l’est de l’arrivée. La mosaïque conserve les cellules natives de 5 m, sans lissage ni décalage d’altitude. Le GeoTIFF est une référence de travail, pas encore un actif chargé par le jeu.

```sh
python3 tools/terrain/prepare-cortina-veneto.py /tmp/cortina-veneto-5m.tif
```

Dépendances : Python 3, curl, GDAL (outils CLI). Le script vérifie les empreintes des six archives publiques et valide que la grille est complète. En mode hors ligne, passer `--archives` avec les six archives `lidar-<id>.zip`. Le jeu et les dépôts de données n’incluent pas les fichiers de travail. Référentiel horizontal en mètres : RDN2008 / Italy zone (EPSG:7795, « fuso 12 »). Le papier de l’équipe de la Région emploie explicitement ce référentiel. Ne pas attribuer EPSG:3004 aux fichiers ASCII.

Source : [DTM LiDAR 5 m](https://idt2.regione.veneto.it/nuovo-dtm-derivato-da-dati-lidar/), Regione del Veneto – L.R. n. 28/76 – Formazione della Carta Tecnica Regionale. [Conditions de réutilisation et attribution](https://idt2.regione.veneto.it/condizioni_utilizzo_geoportale/) et [méthode de production](https://asitait.serversicuro.it/atti/ASITA2024/Pdf/61.pdf#page=1). Le [visualiseur olympique](https://idt2.regione.veneto.it/idt/webgis/viewer?webgisId=246) permet de consulter une couche distincte de 2 m, mais ne propose pas son téléchargement natif. Aucun raster de ce visualiseur ni aucune orthophoto n’est redistribué ici.

## Vérifier l’alignement

- Vérification de la mosaïque : 1200 colonnes × 800 lignes ; origine (3004000 E, 5158000 N), pas (5 m, −5 m). Contrôler les coordonnées de toute source avant de la superposer.
- Comparaison de travail avec les axes cartographiés du [Schuss](https://www.openstreetmap.org/way/99343082) et de [Stratofana](https://www.openstreetmap.org/way/243086802) (© contributeurs OpenStreetMap ; ces axes de pistes ne sont pas un relevé de compétition). Échantillonné tous les ~5 m, l’axe montre plusieurs fenêtres d’environ 30 m au-delà de 70 % au Schuss. Ce chiffre est un diagnostic du relief local, pas une mesure officielle de l’inclinaison maximale du tracé de course ou une cible à appliquer uniformément.
- Au raccord des deux axes près du refuge Duca d’Aosta, le MNT donne environ 2 088 m ; l’extrémité basse de l’axe public est à environ 1 564 m, quelques mètres de dénivelé au-dessus de l’arrivée de la course. Le passage par 2 195 m est distinct de celui par 2 160 m sur le Schuss. Ce sont des contrôles de plausibilité, pas des coordonnées de portillons ou de cellules.
- Valeurs à conserver pour la course féminine du 12 février : 2 105 m, altitude 2 195 → 1 560 m, 43 portes dont 39 changements de direction, selon le [résultat FIS final](https://medias4.fis-ski.com/pdf/2026/AL/5183/2026AL5183.pdf#page=5). Le plan olympique mélange deux altitudes de départ. Le MNT décrit le sol, pas la neige modelée, les portes, le bord des filets ni les installations temporaires.
- Suite côté jeu : aligner départ, bosses, raccords et arrivée sur ce référentiel. Conserver un axe de course séparé du terrain, ajouter les aménagements datés à partir des vues de course, et étiqueter les portes non relevées comme reconstruites. Utiliser une transformation documentée (origine projetée, orientation, unité et origine verticale), commune au maillage physique et visuel et indépendante du moteur.
