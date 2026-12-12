# Alpine Ski Pro

Alpine Ski Pro simule le ski alpin dans le navigateur avec PlayCanvas et TypeScript. Sur la branche de reconstruction, le compétiteur, son équipement de course et le contact avec la neige sont intégrés au jeu. Le Super-G sert à la qualification. Le slalom, le géant et la descente utilisent le même corps. [Rapport de qualification et captures](docs/athlete/QUALIFICATION.md) · [Site public](https://raphtd38-oss.github.io/alpine-ski-pro/)

## Athlète et parcours

- Le joueur agit sur le transfert d’appui, la prise de carre, la flexion et l’extension. Le solveur intègre les forces de chaque ski à 120 Hz, avec trois sous-pas mécaniques par pas de course.
- Le corps HM08 utilise 83 os de rig. Le maillage habillé, les chaussures à collier articulé, les fixations, les bâtons et les deux skis déformables ont des fonctions distinctes. Les matériaux et les sources éditables sont documentés. [Provenance](docs/ASSETS.md)
- Cortina dispose du relief préparé Veneto et de ses portes estimées, ainsi que du profil schématique à 42 portes. Le terrain Veneto se charge avec `?terrain=veneto`, le profil avec `?terrain=profile`. Le départ conserve sa cabane, son portillon et son chronométrage. La partie inclut météo, caméras, entraînement, records, fantôme et replays.
- Le Super-G s’ouvre par défaut. Les autres épreuves sont accessibles avec `?discipline=SL`, `?discipline=GS` et `?discipline=DH`. Pour examiner les appuis et les articulations en Super-G, ouvrir `?anatomie=1` et cocher **Squelette et appuis**.

## Commandes

| Entrée | Action |
|---|---|
| A / ← et D / → | Prise de carres |
| W / ↑ | Recherche de vitesse, poussée des bâtons à très faible vitesse |
| S / ↓ | Freinage |
| Espace | Impulsion |
| C | Changement de caméra |
| R | Recommencer |
| Échap | Pause |
| Écran tactile | Flèches pour tourner. Maintenir **SCHUSS** pour prendre la position de recherche de vitesse ou **FREIN** pour ralentir. |
| Manette standard | Stick gauche pour tourner, gâchette droite pour le schuss et gâchette gauche pour freiner. |

Choisir **Prendre le départ** ou **S’entraîner**. Les options graphiques, la météo et la couleur de combinaison sont conservées. Les résultats et les replays sont enregistrés localement par tracé.

## Développement et vérification

```bash
npm ci
npm run assets:alpine
npm run assets:audit -- --require-pack
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Le workflow [GitHub Actions](.github/workflows/ci.yml) vérifie le code, les assets autorisés, les tests et Chromium avant publication sur GitHub Pages. Les ressources 3D GLB et PBR approuvées restent chargées dans le navigateur.

### Travailler avec Claude Code et Codex

Les deux outils suivent `AGENTS.md`. Depuis la racine du dépôt, `npm run --silent relais` affiche la branche, le dernier commit, les modifications locales, les worktrees et la dernière passation. Cette lecture fonctionne hors ligne avec Git et Node, dès le clonage. Dans Claude Code, lancer `claude` depuis cette même racine et saisir `/relais`. Si le poste demande une connexion, utiliser `claude auth login` dans son propre terminal. [Consignes communes](AGENTS.md) · [Passation actuelle](docs/STATUS.md) · [Installation officielle de Claude Code](https://code.claude.com/docs/en/setup)

Pour intervenir à deux sur la PR nº 93, partir du commit convenu sur `development/athlete-contact-rebuild`. L’exemple ci-dessous ouvre la copie de Claude sur ce commit pendant que Codex conserve la première. Les deux agents peuvent aussi prendre le relais sur la même branche à des moments différents.

```sh
git switch development/athlete-contact-rebuild
git worktree add -b claude/diagnostic-veneto ../alpine-claude HEAD
cd ../alpine-claude
npm run --silent relais
claude
```

Préparer les dépendances et le pack dans chaque nouvelle copie qui doit exécuter le jeu. Affecter à chaque agent ses fichiers et un port Playwright libre. Par exemple, lancer le test Veneto sur le port 5181 dans la copie de Claude, et utiliser 5182 pour des tests distincts dans celle de Codex. Un port explicitement demandé et déjà occupé fait échouer le lancement. Sur ce Cloud, Chromium est disponible avec `CHROMIUM_PATH=/usr/bin/chromium`.

```sh
ALPINE_E2E_PORT=5181 VENETO_LIDAR=1 npm run test:e2e -- tests/browser/veneto-lidar.spec.ts
```

Transmettre le SHA du commit et le résultat des essais au responsable de l’intégration. Entre deux machines, rendre le commit accessible sur une branche Git convenue. Le responsable réunit les changements sur la branche de la PR. Dès l’envoi qui déclenche GitHub Actions, les deux agents s’arrêtent. [Contrôles de la PR nº 93](https://github.com/raphtd38-oss/alpine-ski-pro/pull/93/checks)

## Documentation

- [État du développement](docs/STATUS.md)
- [Feuille de route](docs/ROADMAP.md)
- [Cortina 2026 : reconstruction du parcours, provenance et limites](docs/CORTINA_2026.md)
- [Départ FIS-inspiré V1.11](docs/V111_START.md)
- [Studio Kit 2026](docs/STUDIO_KIT_2026.md)
- [Licence et provenance des assets](docs/ASSETS.md)
- [Inventaire des moteurs, plugins et outils de développement](docs/TOOLS_AND_RESOURCES.md)
- [Outils 3D vérifiés](docs/RESOURCE_CATALOG.md)
- [Historique technique](docs/CHANGELOG.md)

## Historique des versions précédentes

### Nettoyage V1.12

Les cinq captures obsolètes de `docs/screenshots/` et l'ancien générateur `scripts/build_skier.py` ont été retirés. Ils ne faisaient pas partie du bundle de jeu. Git conserve l'historique ; **la suppression de fichiers ne rend pas ChatGPT moins limité**. La diminution réelle du poids à télécharger dépend surtout des modèles et des textures qui restent en production.

## Cortina Sunset — décor cinématique enrichi

- Massifs de dolomie rosée stratifiés et crêtes enneigées ajoutés autour de la piste.
- Sous-bois plus dense : grands épicéas, conifères sombres, mélèzes et branches poudrées de neige ; densité adaptée au niveau graphique.
- Fines rainures de damage qui suivent les virages de la piste, sans modifier le relief ou la physique.
- Filets A rouges à mailles visibles, plateformes TV, petit village alpin lointain avec fenêtres éclairées.
- Projecteurs LED déjà en place complétés par halos doux en lumière additive, reflets au sol conformes au relief et nuages roses dans le ciel sunset.
- Les 34 portes Super-G, les fanions souples, les collisions, les contrôles et les règles sont inchangés par cette extension visuelle.
- Décor entièrement procédural et original : l'image de référence est une direction artistique, **pas** une texture projetée ni une reconstruction GPS/photogrammétrique.

## V1.15 — Ultimate Realism, première passe

- Nouvelle biomécanique de transfert de charge : accélération latérale, flexion des genoux et bassin plus engagé, skis gauche/droit et dérive suivis indépendamment, uniquement dans le rendu 25 os.
- **15 vrais projecteurs spot** orientés sur la piste ; 1 à 4 lumières actives selon le niveau graphique, avec une seule ombre locale au maximum.
- Matériau calcaire PBR doté de micro-normales UV, gerbe de neige dépendante de la pression réelle sur chaque ski (correction du virage à droite).
- Les règles des portes flexibles et le seuil de chute strict **>45%**, la physique 120 Hz et le chrono restent inchangés.
- Voir [l'audit, les preuves et les limites de V1.15](docs/ULTIMATE_REALISM_V115.md). Aucun FPS réel ni rendu photo-identique n'est revendiqué.

## V1.16 — Cortina Visual Geology Upgrade (novembre 2026)

- Anciennes falaises artificielles cylindriques remplacées par des **parois rocheuses stratifiées** : crêtes dentelées sur plusieurs sommets, érosion et fissures, névés discontinus, teintes calcaires chaudes au sunset.
- Nouveau générateur géométrique pur et testable `src/render/cortina-geology.ts`, utilisé **à la fois** par les falaises proches du Schuss et par les massifs lointains. Un maillage groupé, qualité graphique adaptée, pas de nouvelle dépendance.
- Ajout de bourrelets de neige irréguliers **hors de la bande de course** sur les deux bords, conformes à la pente existante, `src/render/cortina-snow-banks.ts`.
- Forêts plus naturelles : troncs visibles, épicéas et mélèzes légèrement inclinés, avec leurs branches et dépôts de neige, tous regroupés par maillage.
- Aucun changement de skieur, portes, contact banderole, 45 %, chronomètre, enregistrement, tracé, physique à 120 Hz.
- L'environnement reste une reconstitution artistique et pas une photogrammétrie exacte de Cortina. Voir [notes V1.16](docs/CORTINA_VISUAL_V116.md).


### Extension visuelle Cortina 2026 — repères photographiques

Un nouveau module original de décor (`src/render/cortina-reference-landmarks.ts`) ajoute des falaises continues à strates, corniches enneigées, conifères et mélèzes hivernaux détaillés en premier plan, et éboulis le long de la piste de Super-G. La géométrie est regroupée et plafonnée selon la qualité graphique. Les images de référence fournies ne sont **pas** intégrées comme textures. Cette extension préserve les 34 portes, la physique à 120 Hz et la piste active ; il ne s'agit pas encore d'un terrain topographiquement exact. Voir `docs/CORTINA_2026.md`.


### Ambiance JO 2026 — ciel de jour fidèle aux photographies

Depuis cette extension, le rendu par défaut privilégie un ciel bleu diurne, un soleil neutre d'hiver, un brouillard d'horizon bleu et un éclairage ambiant naturel correspondant mieux aux photographies de Cortina lors des compétitions. L'ancien ciel rose de crépuscule et son éclairage ne sont pas supprimés : ajouter `?lighting=sunset` à l'URL pour les retrouver. Le profil de ciel est procédural (sans image ni HDRI copié) et les spots, les filets, les portes, la physique et le skieur restent en place. Ceci n'est pas une simulation de météo ou d'éphéméride exacte du 12 février 2026.
