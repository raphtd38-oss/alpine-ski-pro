# Adversaires : 26 coureurs à battre sur trois circuits

23 décembre 2026. Le propriétaire : « c'est chiant à jouer ». Une course ne se comparait qu'à ses propres temps. Elle se
court maintenant contre 26 adversaires : un nom à rattraper, un rang à chaque porte, un podium qui ouvre un circuit plus
rapide.

![La course, l'écran géant et le résultat, avant et après](captures/adversaires/avant-apres.jpg)

## En jeu

**Avant le départ.** L'accueil et la fiche de l'épreuve donnent le circuit et le temps du premier. Le chronomètre
l'affiche aussi pendant le compte à rebours : « À BATTRE YUKIMORI 01:26.30 ».

**Pendant la descente.** Une ligne sous le chrono donne le rang à chaque porte et l'écart avec le coureur juste devant.
Elle passe au vert quand on gagne une place, au rouge quand on en perd une. À chaque temps intermédiaire, le rang et
l'écart avec le premier s'affichent en grand pendant 2,8 secondes.

**À l'arrivée.** Le rang remplace les instruments. L'écran géant montre le skieur en direct et le classement. Le skieur
lève les bras s'il est sur le podium ou s'il bat son record.

**Le résultat.** Le podium, les coureurs autour du joueur, le rang à chaque intermédiaire et ce qui manque pour le podium.

**Trois circuits par discipline** : Régional, National, International. Un podium ouvre le suivant. Les disciplines
avancent séparément, et on peut revenir à un circuit déjà ouvert.

![Circuit et temps à battre à l'accueil, rang des records](captures/adversaires/accueil.jpg)

| Course | Adversaires | Rang | Ouvre un circuit |
|---|---|---|---|
| Chronométrée, sans aide | oui | oui | oui |
| Chronométrée, avec une aide au pilotage | oui | à titre indicatif | non |
| Entraînement | non | non | non |

## D'où viennent leurs temps

Les 52 coureurs sont inventés, noms compris. Leurs temps ne sont ni tirés au hasard ni repris de vraies courses : chacun a
couru les quatre pistes sur la physique du jeu, piloté par le joueur simulé des tests. Chacun a son temps de réaction, sa
précision et sa prise de risque : la part de ce que tiennent ses skis qu'il ose utiliser dans les virages. Les moins bons
freinent aussi en tournant et se baissent un peu plus tard en position de recherche de vitesse. Les techniciens sont meilleurs en slalom et en géant, les descendeurs en vitesse.

La moitié des coureurs d'un circuit se retrouve dans le suivant : le milieu de tableau du Régional forme la fin du National.

| Temps en s | Régional : 1er / 3e / dernier | National | International |
|---|---|---|---|
| Slalom | 57,5 / 60,1 / 72,0 | 55,6 / 55,9 / 67,4 | 55,2 / 55,4 / 59,0 |
| Géant | 80,0 / 80,6 / 93,1 | 78,9 / 79,2 / 83,6 | 78,5 / 78,6 / 80,5 |
| Super-G | 91,7 / 92,2 / 103,2 | 87,9 / 88,4 / 95,6 | 86,3 / 86,4 / 91,3 |
| Descente | 73,4 / 73,8 / 83,3 | 72,9 / 73,0 / 75,6 | 72,6 / 72,6 / 73,8 |

Temps recalculés le 27 décembre 2026 avec les vrais virages et les portes décalées ([VRAIS_VIRAGES.md](VRAIS_VIRAGES.md)) :
les tracés tournent plus, les courses durent donc plus longtemps. Le super-G et la descente ont été refaits le 28 décembre avec la
position de vitesse basse ([POSITION_DE_VITESSE.md](POSITION_DE_VITESSE.md)) : quelques centièmes changent. Le même jour, chaque piquet
frappé s'est mis à coûter ce qu'il pèse ([PIQUETS.md](PIQUETS.md)) : 0,3 s de plus en slalom et en géant. Tout a été refait le 2 janvier 2027
avec le dos et les mains des vrais coureurs ([DOS.md](DOS.md)) : 0,4 à 0,8 s de plus en géant, presque rien ailleurs. Le même jour, le slalom
a pris son vrai rythme ([SLALOM_REEL.md](SLALOM_REEL.md)) : 6 s de moins pour les meilleurs.

Les temps à chaque porte sont gardés dans `src/game/rival-times/`, deux caractères par porte. Quand il neige, la glisse
est plus lente pour tout le monde : leurs temps sont allongés de 3,9 à 7,2 % selon la discipline, mesurés de la même façon.

## Est-ce jouable ?

Rang d'un joueur simulé au clavier, 0,18 s de réaction, sans aide, sur le circuit Régional. L'allure est la part de la
vitesse possible qu'il ose garder. À 100 %, il freine là où le pilote de référence freine. Le joueur prudent freine aussi dans
les virages, dès qu'il va un dixième trop vite pour son allure.

| | Ne freine jamais | Allure 100 % | Prudent, 80 % | Très prudent, 60 % |
|---|---|---|---|---|
| Slalom | 2e | 2e | 12e | 14e |
| Géant | 1er | 1er | 8e | 25e |
| Super-G | 1er | 1er | 13e | 27e |
| Descente | 1er | 1er | 7e | 24e |

À l'International, celui qui ne freine jamais gagne le géant. Il finit 6e en super-G et 13e en descente, à moins de sept dixièmes
du premier. En slalom, il finit 24e, à 2,6 s du premier, depuis que les meilleurs y ont leur vrai rythme (2 janvier 2027) : à revoir.

## Fichiers

| Fichier | Rôle |
|---|---|
| `src/game/circuits.ts` | Les trois circuits et celui qui se court |
| `src/game/rivals.ts` | Les coureurs, l'ordre de départ, le rang à une porte et le classement |
| `src/game/rival-times.ts` et `rival-times/` | Temps calculés, à ne pas modifier à la main |
| `src/game/storage.ts` | Circuit le plus haut ouvert, enregistré avec la carrière |
| `src/ui/ui.ts`, `src/entry.ts` | Course, résultat, fiche de l'épreuve, accueil |
| `src/render/finish-arena.ts` | Classement et image en direct sur l'écran géant |

**Après un changement de physique, de neige ou de tracé**, les temps ne correspondent plus et `tests/adversaires.test.ts`
échoue. Les recalculer, quatre minutes environ avec une commande par discipline en parallèle :

```bash
GENERATE=all npx vitest run tests/adversaires.test.ts
```

Le test compare strictement les deux meilleurs coureurs, et l'avant-dernier à 5 s près. `Math.sin` et `Math.exp` n'ont pas
la même dernière décimale d'un moteur JavaScript à l'autre. Un coureur précis fait la même descente partout ; un coureur qui
dérape et saute amplifie cet écart, jusqu'à 2,8 s entre Node 22 et Node 24. Les temps enregistrés restent les mêmes pour
tous les joueurs.

## Corrigé au passage

**Écran géant noir.** L'image en direct était prise avant le dessin de la scène, quand le navigateur a déjà vidé l'image
précédente. L'écran alternait entre le noir et un fond bleu. Elle est maintenant prise juste après le dessin, et cadrée sur
le skieur.

## Vérifications

- `tests/adversaires.test.ts` : les temps enregistrés sont ceux de la physique, les circuits se suivent du plus lent au
  plus rapide, un joueur prudent au clavier finit au milieu du premier circuit, un joueur à pleine allure y vise le
  podium, égalités et écarts au centième, circuits ouverts un par un et enregistrés.
- `tests/browser/adversaires.spec.ts` : une vraie course dans le navigateur, du temps à battre au circuit ouvert.
- Écrans regardés en 1920×1080, 1280×720, 1024×768, 844×390 et 390×844.

## Limites

- Les adversaires ont le même temps à chaque course. Seuls la discipline, le circuit et la neige le changent.
- On ne les voit pas skier : le fantôme reste celui du meilleur temps du joueur.
- Pas de saison ni de points au général.
- Le tracé schématique du super-G, réservé aux tests, n'a pas d'adversaires.
- Une dizaine de recherches n'a trouvé aucun coureur connu portant ces noms, sans pouvoir le garantir pour tous.
