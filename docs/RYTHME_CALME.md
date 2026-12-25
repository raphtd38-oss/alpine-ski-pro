# Rythme de jeu calme

> **Depuis le 25 décembre 2026**, « Course — temps réel » est le rythme par défaut, « Calme » et « Détente » restent au choix. Le skieur
> dose sa carre, et la direction au clavier est la même dans les trois rythmes : les deux colonnes et les mesures de
> direction ci-dessous ne valent plus. Voir [VITESSE_REELLE.md](VITESSE_REELLE.md).

Retour joueur (19 décembre 2026) après la PR #109 (vitesse et réactivité du
slalom) : « injouable, trop rapide ». Les points cités : vitesse du skieur,
virages trop nerveux, caméra. Le joueur veut un jeu plus simple et plus calme.

## Ce qui change

Nouveau réglage **Paramètres › Rythme de jeu** (`src/game/game-pace.ts`),
pour toutes les disciplines :

| Rythme | Horloge de course | Direction au clavier | Caméra SL |
|---|---|---|---|
| Calme — 80 % (défaut) | 0,8 s de course par seconde réelle | pleine carre en 0,17 s de course | caméra standard |
| Détente — 65 % | 0,65 s par seconde réelle | pleine carre en 0,22 s de course | caméra standard |
| Course — 100 % | inchangée | inchangée (PR #109) | caméra slalom proche (PR #109) |

- **Horloge** : `main.ts` donne `realDt × timeScale` à l'horloge fixe. La
  physique tourne toujours en pas de 1/120 s, seulement moins de pas par
  seconde réelle. Forces, portes, vitesses (km/h affichés) et chronos restent
  ceux de la course : un même enchaînement de commandes donne le même résultat
  dans les trois rythmes.
- **Direction au clavier** : `SteerEase` limite la vitesse de variation de la
  commande après `SteerShaper` (6 puis 4,5 pleines carres par seconde de
  course). La commande va toujours où le joueur la pointe et atteint la pleine
  carre : ce n'est pas une assistance. La manette analogique n'est pas lissée.
- **Caméra** (rythmes Calme et Détente, SL) : poursuite standard des pistes
  mesurées (4,65 m + 0,028 m par m/s, hauteur 2,6 m) au lieu de la poursuite
  slalom proche (3,55 m, 2,15 m), objectif standard (51° + 11°) au lieu de
  l'objectif slalom (50° + 13° dès 14 m/s), tremblement de neige divisé par 2,
  flou de vitesse coupé (il reste disponible en rythme Course).
  **Remplacé le 25 décembre 2026** : les trois rythmes ont la même caméra. En Calme et en Détente, l'objectif s'ouvre deux
  fois moins avec la vitesse, et l'image ne penche pas et ne vibre pas. [CAMERA.md](CAMERA.md)

![Caméra SL : rythme Course (avant) et Calme (après)](rythme-calme/camera-avant-apres.jpg)

Ni la physique (`discipline-physics.ts`), ni `SteerShaper`, ni les constantes
de la PR #109 ne changent : le rythme Course est exactement le jeu d'avant.

## Mesures

Banc de changement de carre (neige plate, vitesse tenue, clavier simulé à
60 images/s, temps en millisecondes réelles) :

| Vitesse | Rythme | Vitesse ressentie | Touche → carre 0,5 rad | Libération ancienne carre | Nouvelle carre 0,5 rad | Cap +50° |
|---|---|---|---|---|---|---|
| 40 km/h | Course | 40 km/h | 133 ms | 133 ms | 200 ms | 983 ms |
| 40 km/h | Calme | 32 km/h | 250 ms | 350 ms | 483 ms | 1533 ms |
| 40 km/h | Détente | 26 km/h | 350 ms | 517 ms | 717 ms | 2000 ms |
| 50 km/h | Course | 50 km/h | 133 ms | 150 ms | 217 ms | 1033 ms |
| 50 km/h | Calme | 40 km/h | 250 ms | 367 ms | 483 ms | 1633 ms |
| 50 km/h | Détente | 33 km/h | 350 ms | 533 ms | 733 ms | > 2000 ms |

Jeu réel (Chromium sans GPU, SL Planai) : 1,02 s de course par seconde réelle
en rythme Course, 0,825 en Calme.

Difficulté : le pilote de la ligne de course passé par `SteerEase` franchit sur
le SL mesuré 57 à 60 portes sur 64 (plafond 7 m/s) et 55 à 59 (plafond 8 m/s)
selon le taux, contre 59 et 55 sans lissage. Pas de baisse systématique.

Tests : `tests/game-pace.test.ts`.

## Limites

- Les records restent comptés en rythme Calme : la physique et le chrono sont
  ceux de la course, mais le joueur a plus de temps réel pour réagir.
- Le compte à rebours et le replay suivent aussi l'horloge ralentie.
- Pas encore d'essai par un joueur.
