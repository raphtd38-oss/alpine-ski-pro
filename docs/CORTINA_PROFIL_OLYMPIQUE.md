# Cortina : profil de reconstruction, étape 1

## Références et limites

- [FIS, Super-G féminin olympique, codex 5183](https://medias4.fis-ski.com/pdf/2026/AL/5183/2026AL5183.pdf) : 2 105 m, 2 195 → 1 560 m, 635 m de dénivelé, 43 portes dont 39 directionnelles.
- [Plan et profil du livret olympique, page 10](https://clientcdn.fra1.cdn.digitaloceanspaces.com/olimpia.hu/documents/Milani-Cortina2026/alpesi/Results_Book_ALP.pdf#page=10) : repères Schuss, Duca d'Aosta, Delta, Gran Curvone, Scarpadon, Rumerlo. La planche indique 2 160 m alors que les résultats FIS indiquent 2 105 m ; son annotation de départ est également discordante. Elle n'est ni un jeu de coordonnées ni une base pour mesurer directement les pentes locales au pixel.
- [Profil technique de l'organisateur, page 9](https://cdn-vortex.juniper-xs.it/x00001/public/6741933FE17D471DA1781CD8C50E34BA/WebElements/D3C0FDE3CF5A45C48C35706C33A4033B.pdf#page=9) : profil d'une édition antérieure, départ indiqué à 2 160 m, Schuss annoncé à 64 %, succession des raidillons et replats, saut final. Il guide la forme relative ; la position exacte des sections pour la course olympique reste à caler.

Les stations du jeu restent **nominales** : 2 105 m affichés n'est pas une affirmation de longueur mesurée de la courbe 3D. Ce lot n'embarque ni MNT géoréférencé, ni coordonnées olympiques des portes ou des bâtiments, ni reproduction exacte de la neige préparée en 2026. La branche conserve les **42 portes reconstituées** et ne les présente pas comme les 43 placements officiels.

## Modifications jouables

- Profil distinct par secteur partagé par le rendu et la physique : pente soutenue du Schuss, rupture au pied de la pente, contraste de Scarpadon et replat inférieur, décélération sur un dégagement qui s'aplatit après la cellule. Dénivelé préservé.
- Le premier passage reste accessible. Les portes suivantes demandent une correction du ski à gauche puis à droite. Les tests à boutons retardés restent des essais simulés, pas des mesures humaines.
- Formes resserrées du Duca et du Dentino : le ski quitte le sol par la physique à vitesse suffisante, sans déclencheur artificiel. Les zones de réception et la validation de la cellule sont conservées.
- Fondations de chalets, pieds du talus et des falaises, supports des gradins et clôtures de l'arrivée plaqués sur la surface. Les tentes sont sorties de l'axe du freinage. Portique « Cortina / Arrivée » et ligne de chronométrage élargis. Le skieur continue de glisser et freine après la cellule, sans changer le chrono.
- Profil, expérience et compte de courses repris ; ancienne version, temps et fantômes conservés sous leur clé propre.

Reste à géoréférencer le corridor et les repères sur des données de terrain dont la couverture et la licence sont confirmées, à mesurer les pentes et dévers dans ce repère et à distinguer les portes vérifiables des portes reconstituées. Aucun résultat de performance sur Safari iPhone n'est revendiqué.

## Vérification de la branche

La compilation TypeScript/Vite, les 232 tests unitaires et deux essais Chromium ciblés ont réussi localement. Le scénario de jeu valide 42/42, un décollage sans bouton de saut et un chrono identique avant et après le freinage. Un autre scénario vérifie la séparation des anciens records et la sauvegarde du nouveau fantôme.

Le catalogue WFS de la Région Vénétie indique la dalle 5 m `12_2K_0196` au droit du refuge Duca d'Aosta ; les dalles adjacentes doivent encore être croisées avec l'axe du tracé. Ce contrôle valide l'index, pas l'intégration des fichiers d'altitude.
