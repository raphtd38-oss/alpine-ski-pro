# Coût d'une image

22 décembre 2026. Ce document explique pourquoi le jalon 6 avait rendu chaque image plus chère, et la correction.

## Le problème

Le jalon 6 a divisé par deux les appels de dessin et le temps du processeur ([mesures](JALON6_GRAPHISMES.md)).
Il n'avait pas mesuré l'autre moitié du travail : le calcul de la couleur de chaque pixel, fait par la carte
graphique. Ce coût a augmenté d'environ moitié. Deux effets s'ajoutaient :

- **Ordre de dessin.** Le moteur regroupait les objets par matériau. Une pente ou un arbre lointain dessiné tôt
  était calculé en entier, puis recouvert par ce qui se trouve devant. Le défaut existait avant le jalon 6, mais
  un pixel de montagne y coûtait peu.
- **Roche et forêt par pixel.** La nouvelle matière du terrain lit ses deux cartes de bruit jusqu'à 27 fois par
  pixel de roche, et le filtrage anisotrope multipliait chaque lecture (jusqu'à 4 en qualité moyenne, 8 en haute,
  12 en ultra).

Le test `environment-v4` (qualité moyenne) a dépassé sa limite de 480 s deux fois de suite sur `main`, ce qui a
bloqué la publication du jeu. Ce n'était pas une machine de CI lente.

## La correction

- `engine.ts` et `far-relief.ts` : les objets opaques sont dessinés du plus proche au plus lointain, et le ciel en
  dernier. La carte graphique écarte les pixels cachés avant de calculer leur couleur.
- `environment-profile.ts` : `TERRAIN_MAP_ANISOTROPY` règle le filtrage des deux cartes de bruit à part (1, 1, 2 et
  4 selon la qualité). Les textures de neige de la piste gardent le leur.

## Mesures

Rendu logiciel (sans carte graphique), 1280 × 720, qualité moyenne, Cortina. Temps par image en millisecondes,
moyenne de trois passages alternés :

| Version | Porte 1 | Porte 15 | Porte 29 | Porte 43 | Moyenne |
|---|---|---|---|---|---|
| Avant le jalon 6 (version publiée) | 1 383 | 1 682 | 1 335 | 772 | 1 293 |
| Jalons 6 et 7 | 2 434 | 2 281 | 1 978 | 1 227 | 1 980 |
| Avec cette correction | 1 217 | 1 412 | 1 162 | 845 | 1 159 |

Le temps du processeur par image ne change pas (8,6 et 8,9 ms au départ, 6,1 et 6,1 ms à 1 300 m).

L'image reste la même :
- ordre de dessin : dans une même image figée, 30 à 268 pixels sur 921 600 changent, sur des bords de feuillage ;
- filtrage : écart moyen de 0,2 à 1,1 niveau sur 255 ; la roche lointaine est à peine plus douce.

## Essai abandonné

Un masque invisible du terrain devant les montagnes lointaines : le relief régional s'arrête déjà au bord du
terrain LiDAR, donc très peu de pixels étaient cachés. Aucun gain mesurable.

## Durée du test « V4 medium » en CI

Ce test place le skieur devant dix portes et prend une capture à chacune. En CI, il a dépassé sa limite de 8 minutes le
22 décembre 2026, sur une PR qui ne touchait pas au rendu. Les deux passages précédents étaient déjà lents : 11,3 puis
12,2 minutes pour ses quatre qualités.

La scène est figée, mais chaque capture attendait que le jeu redessine six ou sept fois la même image. Le dessin est
maintenant suspendu pendant la capture, et les mesures sont lues avant. En local, le test passe de 2,2 à 1,1 minute.
Les dix captures sont les mêmes : l'écart moyen est d'au plus 0,14 niveau sur 255, comme entre deux captures successives
de la même scène. Les vérifications et la limite de temps ne changent pas.

## Vérifier

- `tests/browser/draw-order.spec.ts` dessine la même image dans les deux ordres et compare les pixels.
- Le rendu logiciel exagère le coût des pixels par rapport à une vraie carte graphique. Le gain en images par
  seconde reste à mesurer sur la machine du propriétaire.

## Lumières du jour et neige en mouvement (24 décembre 2026)

De jour, chaque pixel de la piste était éclairé par trois projecteurs en plus du soleil au réglage élevé, dont un avec sa
carte d'ombres. Ils sont éteints : seul le soleil reste. Ce gain dépasse le coût de la neige en mouvement.

Rendu logiciel, 1280 × 720, qualité élevée, au plus fort d'une gerbe. Médiane de sept dessins de la même image :

| Instant | Avant, ms | Après, ms | Appels de dessin avant | Après |
|---|---|---|---|---|
| Slalom, 20,5 s | 2 286 | 2 003 | 437 | 366 |
| Géant, 26,5 s | 2 329 | 1 559 | 645 | 587 |
| Super-G, 44,5 s | 2 044 | 2 008 | 390 | 394 |
| Descente, 65,5 s | 2 473 | 1 797 | 343 | 312 |

Le calcul des flocons prend 0,1 à 0,8 ms de processeur par image. Le temps sur une vraie carte graphique n'est pas mesuré.
[Détails](NEIGE_PROJETEE.md)
