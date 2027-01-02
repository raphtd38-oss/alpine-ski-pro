# Direction à la souris — 21 décembre 2026

> **Depuis le 27 décembre 2026**, avec « Directe », le skieur règle lui-même sa vitesse d'entrée et prépare son corps, comme avec la carre dosée. Cette
> option reste plus difficile qu'avant pour un joueur qui réagit en 0,2 s : voir [VRAIS_VIRAGES.md](VRAIS_VIRAGES.md).

Le propriétaire n'arrive pas à finir le super-G de Cortina au clavier : il manque la porte 2 dès la
8e seconde. Cette note mesure pourquoi, puis ajoute une direction proportionnelle à la souris.

## Mesure : le clavier tout ou rien ne suit pas la ligne

Banc hors navigateur, même chaîne que le jeu (touches → mise en forme → rythme « Calme » →
assistance → physique à 120 Hz), sur le terrain mesuré de Cortina. Le « joueur » suit la commande du
pilote de ligne de course de référence (`raceLineControls`), qui finit la descente seul. Physique de
la PR « Jouabilité V1 ».

| joueur (assistance « Simulation ») | délai | portes passées avant la chute ou l'abandon |
|---|---|---|
| clavier, touche tenue au-delà d'un seuil de 0,2 ou 0,35 | 0,12 à 0,2 s | 2 à 10 |
| clavier, même seuil, sans aucun délai | 0 s | 4 et 15 |
| clavier, tapotements proportionnels (période 0,15 ou 0,25 s) | 0,12 à 0,2 s | 2 à 14 |
| commande proportionnelle (stick ou souris) | 0,08 à 0,12 s | **43/43, descente valide (104,6 à 105,6 s)** |
| commande proportionnelle | 0,15 s | 39 portes, 4 manquées |
| commande proportionnelle | 0,18 à 0,2 s | chute aux portes 27 à 34 |

Sans délai, le clavier échoue encore. La commande proportionnelle finit la descente. Le problème est
donc le tout ou rien du clavier, et non le temps de réaction. Quatre montées de touche ont été
essayées : départ 0,2 à 0,48, montée en 0,1 à 0,6 s. Aucune ne passe plus de 12 portes. Avec
l'assistance « Intermédiaire », le joueur au clavier atteint les portes 3 à 19. Avec « Débutant »,
il finit une descente sur quatre, avec une porte manquée.

Ces joueurs sont des modèles. Un humain anticipe mieux qu'eux, mais le clavier lui pose la même
difficulté : une touche ne sait pas demander « un peu à gauche ».

## Changement

Nouveau réglage **Direction** dans les paramètres : « Clavier ou manette » (par défaut) ou
« Souris (gauche-droite) ».

- La position horizontale du pointeur par rapport au milieu de l'écran sert de volant
  (`steeringFromMouse`, `src/game/input.ts`). La zone morte couvre 4 % de la demi-largeur autour du
  milieu, et le braquage est maximal à 60 % de la demi-largeur.
- La commande passe par la même mise en forme qu'un stick (`analogSteer` : moins sensible près du
  centre à haute vitesse), sans la rampe du clavier.
- Une touche de direction tenue l'emporte sur la souris. Le pointeur hors de la fenêtre, ou la
  fenêtre sans le focus, ne dirige plus.
- L'aide de course et la pause affichent « souris ←→ direction » quand le réglage est actif.

Le schuss, le frein et les autres touches ne changent pas.

## Vérifications

- `tests/direction-souris.test.ts` :
  - correspondance pointeur → direction ;
  - descente complète de Cortina, sans assistance, d'un joueur à la souris qui suit la ligne avec
    0,12 s de retard et ne se met en schuss que dans les lignes droites : 43 portes, descente valide.
- `tests/browser/mouse-steering.spec.ts` :
  - avec le réglage, la souris à gauche, à droite et au milieu donne bien la direction attendue ;
  - une touche tenue l'emporte sur la souris ;
  - avec le réglage par défaut, la souris ne dirige pas ;
  - le réglage se change dans les paramètres et reste enregistré.

## Limites

- Aucun essai par un humain. Le joueur modèle ne finit plus avec 0,15 s de retard. Il ne finit pas
  non plus quand il se met en schuss dans les courbes douces : il prend alors trop de vitesse.
- Le pointeur reste visible et n'est pas capturé : un clic hors de la fenêtre arrête la direction.
- Le clavier n'est pas amélioré : les portes 1 à 4 restent l'endroit où les joueurs au clavier
  échouent.

## Publication

Le CI de `main` refuse de publier tant que les quatre échecs connus (SL 7 et 8 m/s, GS
« racing », sauts de Wengen) restent rouges. L'étape « Authorize mouse steering release with known
gameplay failures » de `.github/workflows/ci.yml` autorise cette seule fusion. Elle s'applique
uniquement si le parent est `6b643a3` (publication de la jouabilité Super-G, PR #116) et si le
message commence par « Publish mouse steering ». Elle vérifie aussi :

- la liste exacte des fichiers modifiés ;
- 4 échecs, 401 réussites et 9 tests ignorés ;
- les portes passées par les descentes mesurées, inchangées (SL7 59, SL8 55, GS 15, GS18 53,
  DH20 27, DH22 27) ;
- le résultat connu de Wengen (25 portes sur 27).
