# Cortina : terrain mesuré de référence

## Reproduire le terrain

Le modèle numérique de terrain (MNT) régional provient de levés LiDAR. Les six dalles couvrent un rectangle de 6 km × 4 km, le versant et la zone de dégagement à l’est de l’arrivée. La mosaïque GeoTIFF et la grille Float32 livrée au jeu conservent les 960 000 altitudes natives, espacées de 5 m en RDN2008 / Italy zone (EPSG:7795, « fuso 12 »). [Méthode de production régionale](https://asitait.serversicuro.it/atti/ASITA2024/Pdf/61.pdf#page=1)

Git conserve les six ZIP originaux, les géométries des deux chemins OpenStreetMap et le GeoTIFF dans `data/terrain/cortina-veneto/`. La version distribuée contient la grille binaire, ses métadonnées et les crédits dans `public/terrain/`. Un clone neuf suffit à reproduire le terrain. Le manifeste SHA-256 couvre les onze fichiers de données et reprend les six empreintes régionales épinglées avant leur archivage. [Manifeste](../data/terrain/cortina-veneto/SHA256SUMS) · [Mentions distribuées](../public/terrain/NOTICE.txt)

Pour effectuer la même vérification que GitHub Actions, utiliser Python 3 avec NumPy, rasterio, pyproj et les utilitaires GDAL. Depuis la racine du dépôt, exécuter la commande suivante.

```sh
python3 tools/terrain/verify-cortina-veneto.py
```

La vérification contrôle chaque empreinte, reconstruit dans un dossier temporaire puis compare, octet pour octet, les altitudes des deux GeoTIFF, de l’export frais et de la grille livrée. Elle contrôle également la projection, la transformation affine, les dimensions, le masque et les métadonnées. Seuls les calculs de projection de l’axe OSM admettent un écart numérique entre versions de PROJ/NumPy, de 1 µm sur les coordonnées et distances ou de 10⁻¹² sur la direction unitaire. Les métadonnées distribuées ont aussi leur propre empreinte exacte.

Si un ZIP manque ou est endommagé, la vérification s’arrête en indiquant le fichier. Pour restaurer les fichiers attendus depuis le serveur officiel, choisir un nom de sortie GeoTIFF disponible et exécuter explicitement la commande ci-dessous. Le téléchargement utilise curl avec cinq tentatives au total et un délai de 300 secondes par tentative. Un ZIP de remplacement prend sa place uniquement après vérification de son empreinte. `--archives DOSSIER` permet d’utiliser un autre répertoire.

```sh
python3 tools/terrain/prepare-cortina-veneto.py /tmp/cortina-restaure.tif --fetch
```

Le MNT est distribué sous Italian Open Data License 2.0 avec la mention « Regione del Veneto – L.R. n. 28/76 – Formazione della Carta Tecnica Regionale ». La source est le produit téléchargeable DTM LiDAR 5 m. Le visualiseur olympique présente une couche de 2 m distincte. [Produit régional](https://idt2.regione.veneto.it/nuovo-dtm-derivato-da-dati-lidar/) · [Conditions régionales](https://idt2.regione.veneto.it/condizioni_utilizzo_geoportale/) · [IODL 2.0](https://www.dati.gov.it/content/italian-open-data-license-v20) · [Visualiseur olympique](https://idt2.regione.veneto.it/idt/webgis/viewer?webgisId=246)

Les extraits XML des chemins 99343082 et 243086802 (version 13 des deux chemins) conservent les identifiants, les versions et l’ordre des nœuds ainsi que leurs coordonnées d’origine. Ces extraits et l’axe dérivé sont distribués sous ODbL 1.0, © les contributeurs d’OpenStreetMap. [Schuss](https://www.openstreetmap.org/way/99343082) · [Stratofana](https://www.openstreetmap.org/way/243086802) · [Conditions OSM](https://www.openstreetmap.org/copyright) · [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)

## Vérifier l’alignement

- Vérification de la mosaïque : 1200 colonnes × 800 lignes ; origine (3004000 E, 5158000 N), pas (5 m, −5 m). Contrôler les coordonnées de toute source avant de la superposer.
- Comparaison de travail avec les axes cartographiés du [Schuss](https://www.openstreetmap.org/way/99343082) et de [Stratofana](https://www.openstreetmap.org/way/243086802) (© contributeurs OpenStreetMap ; ces axes de pistes ne sont pas un relevé de compétition). Échantillonné tous les ~5 m, l’axe montre plusieurs fenêtres d’environ 30 m au-delà de 70 % au Schuss. Ce chiffre est un diagnostic du relief local, pas une mesure officielle de l’inclinaison maximale du tracé de course ou une cible à appliquer uniformément.
- Au raccord des deux axes près du refuge Duca d’Aosta, le MNT donne environ 2 088 m ; l’extrémité basse de l’axe public est à environ 1 564 m, quelques mètres de dénivelé au-dessus de l’arrivée de la course. Le passage par 2 195 m est distinct de celui par 2 160 m sur le Schuss. Ce sont des contrôles de plausibilité, pas des coordonnées de portillons ou de cellules.
- Valeurs à conserver pour la course féminine du 12 février : 2 105 m, altitude 2 195 → 1 560 m, 43 portes dont 39 changements de direction, selon le [résultat FIS final](https://medias4.fis-ski.com/pdf/2026/AL/5183/2026AL5183.pdf#page=5). Le plan olympique mélange deux altitudes de départ. Le MNT décrit le sol, pas la neige modelée, les portes, le bord des filets ni les installations temporaires.
- Suite côté jeu : aligner départ, bosses, raccords et arrivée sur ce référentiel. Conserver un axe de course séparé du terrain, ajouter les aménagements datés à partir des vues de course, et étiqueter les portes non relevées comme reconstruites. Utiliser une transformation documentée (origine projetée, orientation, unité et origine verticale), commune au maillage physique et visuel et indépendante du moteur.
