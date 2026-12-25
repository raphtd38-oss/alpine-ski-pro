# Le coureur qui attend son tour

Mise à jour : 25 décembre 2026. Ce document couvre le dossard 41, qui s'échauffe derrière le joueur dans la cabane de départ,
et que l'on voit dans le film de départ. La physique, les temps et les records ne changent pas.

![Avant et après, mêmes instants du film](captures/echauffement/avant-apres.jpg)

## Ce qui n'allait pas

Le dossard 41 attendait en posture de course, les bâtons tenus en l'air, et ne faisait que plier un peu les genoux. Son ancien
geste réglait une vingtaine d'angles d'un modèle qui n'existe plus : depuis que le skieur a été refait, seules la hauteur du
bassin et l'inclinaison du buste étaient encore lues. Sa combinaison avait aussi des panneaux noirs que l'on prenait pour des
taches.

## Le geste

Il fait ce que l'on voit dans une vraie cabane de départ, en boucle de 14 secondes :

1. il passe son poids sur un ski, lève l'autre et balance la jambe deux fois ;
2. il plie deux fois les genoux, comme avant de partir ;
3. il balance l'autre jambe ;
4. il passe d'un pied sur l'autre, regarde la piste et recommence.

L'ordre et la durée des gestes viennent d'une personne filmée en capture de mouvement qui secoue ses jambes
(`m_idle_shake_leg_01`, bibliothèque Rocketbox). Entre deux positions, chaque mouvement suit la courbe la plus douce
possible, celle que l'on mesure sur les gestes humains (Flash et Hogan, 1985).

**La jambe se balance vers l'avant, pas vers l'arrière.** Avec un ski de 2,1 m et un tibia tenu par la chaussure, on ne peut pas
passer le pied derrière soi : la spatule planterait dans la neige. Le ski avance donc, spatule relevée, puis revient.

**Le corps est calculé, comme celui du joueur.** Le geste donne seulement la place des pieds, du bassin et du regard. Le même
calcul que pour le joueur en tire la posture, l'équilibre et la prise des bâtons. C'est pourquoi le dossard 41 garde des proportions
et des plis justes.

## Mesures

| Mesure, dans les quatre disciplines | Valeur |
| --- | --- |
| Articulations hors de leurs limites | 0 |
| Genou | 22 à 72° |
| Flexion de la hanche | 17 à 79° |
| Hauteur du pied levé | jusqu'à 15 cm, 34 cm en avant |
| Ski levé au-dessus de la neige | 3 à 8 cm au point le plus bas |
| Poids au-dessus du ski d'appui | le bassin y est de 12 cm ; il part avant que l'autre ski quitte la neige |
| Pointes des bâtons | restent dans leur trou, à moins de 1 mm |
| Distance entre le ski levé et l'autre | plus de 29 cm |

## Dans le jeu

- `src/render/start-warm-up.ts` donne la place des pieds, du bassin, des bâtons et du regard à chaque instant.
- `src/render/worldcup-start-compound.ts` le fait jouer, à l'heure du film de départ. Une pause ou un ralenti donne la même posture.
- `src/game/athlete/posture.ts` accepte maintenant un pied plus avancé que l'autre, et `anatomy.ts` un regard choisi.
- L'ancien fichier `src/render/worldcup-start-motion.ts` et son test sont retirés : ils commandaient les os de l'ancien
  modèle. Leurs garanties sont reprises par le nouveau test, sur le corps que l'on voit.
- La deuxième combinaison du jeu a des panneaux gris clair à la place du noir ([le skieur](SKIEUR.md)).

## Contrôles

`tests/start-warm-up.test.ts` vérifie, dans les quatre disciplines :

- les articulations, le tibia dans sa chaussure, les membres qui ne se touchent pas ;
- les bâtons dans leurs trous et les deux skis au bon endroit aux instants des plans du film ;
- le poids au-dessus du ski d'appui avant que l'autre quitte la neige ;
- une boucle sans à-coup, et la même posture quand on revoit le film.

Les tests du film de départ dans le navigateur n'ont pas changé.

## Limites

- Les doigts ne bougent pas séparément.
- La combinaison suit les os : elle ne fait pas de nouveaux plis quand la jambe se lève.
- La boucle est la même dans les quatre disciplines ; seuls les skis, les bâtons et la tenue changent.

## Sources

- T. Flash et N. Hogan, « The coordination of arm movements: an experimentally confirmed mathematical model », *Journal of
  Neuroscience* 5(7), 1985, p. 1688-1703. La formule est reprise de [Sharkawy, 2021](https://arxiv.org/abs/2102.07459), équation 5.2.
- Microsoft, *Rocketbox Avatar Library*, licence MIT : geste enregistré `m_idle_shake_leg_01`, mesuré pour l'ordre et les durées.
  [Dépôt](https://github.com/microsoft/Microsoft-Rocketbox), [licence](licenses/Rocketbox-MIT.txt)
