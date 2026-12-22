# Départ de la descente de Wengen : 1 814 m au lieu de 1 870 m

22 décembre 2026.

## Constat

La descente partait à 1 870 m, au pied du Hundschopf. Les 330 premiers mètres de la piste sont une longue
traversée : 15 % de pente dans l'axe, 45 % de dévers. En course, on y arrive lancé. Dans le jeu, on y partait à
l'arrêt.

- Le pilote de référence y roulait à environ 30 km/h de la 14e à la 26e seconde.
- Avec le clavier et sans aide, environ un joueur simulé sur trois s'arrêtait à la porte 6 (panneau, piquet ou arrêt complet).

Le calage du tracé sur le relief a été vérifié sur les quatre sites : l'axe descend partout, il n'est ni décalé ni
inversé.

## Ce qui change

- **Départ à 1 814 m**, sous la traversée, au début d'une pente d'environ 40 %. Le relief et l'axe restent ceux de
  swissALTI3D et d'OpenStreetMap ; seul le point de départ change.
- **Section** : 1 777 m entre départ et arrivée, 1 942 m sur la piste, 527 m de dénivelé (avant : 2 080, 2 282 et 583 m).
- **22 portes** au lieu de 27, pour garder la même densité.
- **Temps enregistrés** : ceux de l'ancien parcours ne sont plus affichés, car ils ne sont pas comparables. Le nom,
  l'expérience et le nombre de manches sont conservés.

`tools/terrain/move-start.py` réécrit le repère d'un site à partir du relief déjà présent dans le dépôt. Lancé avec
l'ancienne altitude, il redonne exactement l'ancien axe (757 points, écart nul).

### Choix des portes

Les portes sont posées par `course-setter.ts`. 48 placements ont été essayés (22, 23 et 24 portes, 16 graines).
Le placement retenu est le meilleur de ceux que les trois pilotes de test finissent sans faute (sans plafond, à
20 m/s et à 22 m/s) avec des réceptions de saut dans les limites du jalon 3.

## Mesures

Vitesse du pilote de référence (km/h) :

| Temps après le départ | 5 s | 10 s | 15 s | 20 s | 30 s |
|---|---|---|---|---|---|
| Avant | 23 | 42 | 27 | 29 | 47 |
| Après | 38 | 76 | 71 | 77 | 96 |

Manches sans faute de 96 joueurs simulés par ligne (réaction de 0,18 et 0,25 s, trois allures). Ces joueurs n'ont pas
servi à choisir le placement des portes :

| Commande et aide | Avant | Après |
|---|---|---|
| Clavier, sans aide | 9 | 64 |
| Souris, sans aide | 28 | 82 |
| Clavier, « Intermédiaire » | 50 | 94 |
| Clavier, « Débutant » | 62 | 96 |

Physique au réglage par défaut du pilote de test : 127 km/h au maximum, écart de cap à la réception 4,3° (limite 15°),
carre à la réception 1,7° (limite 12°). La physique n'est pas modifiée.

![Portes 1 et 3, avant en haut, après en bas](captures/depart-descente/avant-apres.jpg)

## Slalom au clavier, sans aide

Mesuré au même moment, sans changement du jeu. Les joueurs simulés finissent, mais manquent des portes. Deux causes
possibles ont été écartées : un frein trop vite relâché (le tenir plus longtemps aggrave les résultats) et l'adoucissement
des touches (le supprimer n'aide que les joueurs sans temps de réaction). La souris donne le même résultat à 0,18 s de
réaction : la limite vient du rythme des portes face au temps de réaction du joueur simulé, qui n'anticipe pas ce rythme.

## Limites

- Le Hundschopf et la traversée de l'Alpweg ne sont pas dans le jeu. La piste complète demande un repère curviligne
  ([CARTES_MESUREES.md](CARTES_MESUREES.md)).
- Les joueurs simulés ne remplacent pas un essai par une personne.

## Tests

- Nouveau `tests/depart-descente.test.ts` : pente au départ, vitesse à 10 s, manches au clavier sans aide, temps enregistrés.
- Cinq tests existants citaient les dimensions de l'ancien parcours. Seules ces valeurs changent : dénivelé 583 → 527 m,
  27 → 22 portes, au moins 20 → 15 changements de direction en descente, 1 900 → 1 500 images dans une manche, et un
  commentaire. Aucune limite physique ou anatomique n'est touchée.
