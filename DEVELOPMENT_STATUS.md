# État de développement · 29 décembre 2026

## Fenêtre grise avant le menu · PC 1.18.3.0

Le joueur a observé une fenêtre Windows au titre « Alpine Ski Pro » sans contenu. La cause exacte sur ce poste reste inconnue. Sous Linux, la 1.18.2 ouvrait le menu dans un chemin comportant accents, espaces, `%` et `#`. En retirant la page d’accueil **d’une copie de test**, la session se retrouvait avec un titre et un document vides. Une réponse 404 sans corps suffisait à produire ce symptôme sans échec explicite de la navigation.

- 9eb3fe9 remplace le détour par le chargement Chromium de fichiers `file:` par une lecture locale avec types explicites dans `desktop/game-protocol.cjs`. L’origine `ski://game`, les profils, les préférences et la CSP sont conservés. Les accès restent limités à l’arborescence du jeu. Les fichiers vides, absents ou inaccessibles sont signalés.
- `desktop/main.cjs` contrôle la présence du menu et des styles et surveille le démarrage pendant 20 secondes. En cas d’échec, il propose de relancer en mode secours. Le raccourci du menu Démarrer installé par `desktop/install.nsi` ajoute `--ski-compat`. Ce mode démarre en fenêtre et désactive la composition GPU et le cache disque des shaders pour cette exécution. Le journal `demarrage.log` est local au profil.
- 4776a05 ajoute le contrôle `desktop/check-launch.mjs` et le workflow [Windows startup smoke test](https://github.com/raphtd38-oss/alpine-ski-pro/actions/workflows/windows-launch.yml). Le workflow installe la complète dans une session Windows éphémère. Aucun téléversement de l’exécutable, du profil ou des captures.

### Essais locaux

- Les cinq tests de `node --test desktop/check-security.cjs` passent. Vérification des types, chemins accentués, appareils réservés Windows, origines non autorisées et documents manquants ou vides.
- Electron Linux avec profil temporaire et écran virtuel, option de test sans bac à sable. Le [menu complet](docs/commercial/menu-1183.png) affiche quatre pistes dans les deux modes. La sélection SL est active. Une valeur de test reste disponible à la relance. Une 404 vide injectée dans le processus de test produit le diagnostic `MENU`. Le test intercepte le dialogue, sans vérifier un clic dans la boîte Windows.
- Une vérification séparée a lancé la [piste de Schladming en mode secours](docs/commercial/secours-1183.png) avec Chromium logiciel et WebGL2. La scène de départ affiche 0/61. Aucune erreur de page, réponse HTTP en échec ou requête externe observée pendant cet essai. Aucun chiffre de performance déduit.
- TypeScript, construction Linux complète, constructions Windows démo et complète, `desktop/verify.mjs`, `npm run rights:check`, tests 7-Zip et comparaison des fichiers extraits de `resources/app` aux paquets réussis. L’avertissement de taille de Vite subsiste. Les ZIP de test ont été comparés octet par octet aux répertoires Windows, 196 fichiers en complète et 166 en démo.
- Préversion non signée. **Aucune exécution Windows locale**. Confirmer le résultat du workflow et la mise à jour sur le poste du joueur. Sur 368aaa9 le contrôle unitaire, le menu et le rig sont passés. Un [test navigateur de collision avec la banderole](https://github.com/raphtd38-oss/alpine-ski-pro/actions/runs/52468954499/job/162324238111) a dépassé 180 secondes pendant la fin de glissade. Ce contrôle indépendant reste à reprendre. La suite intégrale n’a pas été relancée localement.

| Installateur local | Octets | SHA-256 |
|---|---:|---|
| Alpine Ski Pro Demo-1.18.3.0-Setup.exe | 207 065 202 | `98e113cfe94848204f259ab4aecd8c73ff427718a1f82358c2ecc5f85a153284` |
| Alpine Ski Pro-1.18.3.0-Setup.exe | 227 920 648 | `26ba7c190554748aa88865e94986df946cda75bbc518945a4fbad3b6cb8f0077` |

## Appuis et réactivité · PC 1.18.2.0

[Résultats détaillés](docs/TRANSFERT_APPUI.md) · [Avant](docs/commercial/appuis-avant.png) · [Après](docs/commercial/appuis-apres.png) · [320 paires de mesures](docs/transfert-appui-120hz.csv).

| Sujet | Vérification locale |
|---|---|
| Direction | En mode direct et manuel, l’inversion de consigne à pleine amplitude prend 4 pas au lieu de 7 en GS, SG et DH. Le SL reste à 4. La dernière flèche pressée gagne pendant le chevauchement. Le stick efface l’ancienne consigne du clavier. |
| Appui | Redistribution de poussée entre les genoux et flexion en SL. Sur 304 inversions comparables, délai moyen de 332 à 294 ms. 223 plus rapides, 43 identiques, 38 plus lentes. Sur l’ensemble des 320 essais, 24 avec une charge totale sous 2 % du poids auparavant, aucun après. |
| Limites | Le SL manuel à faible vitesse après freinage reste plus lent dans 16 des 22 cas comparables. Sur la première série, la force maximale du GS augmente de 4,46 à 4,69 fois le poids. Ces essais de virage excluent les piquets et le délai matériel. |
| Entraînement | Répartition des charges et force totale dans le HUD sur grand écran, réglage de télémétrie existant, textes FR et EN. Aucune modification du classement, du format de sauvegarde ou des ressources PC. |
| Navigateur | Playwright sur Chromium Linux et WebGL2 logiciel, scénario `tests/browser/transfert.spec.ts` réussi. Appui gauche 35 %, droit 65 %, total 895 N. Vérification du clavier, du vol et du retour à la course. Une pose en virage vérifiée. Aucune nouvelle qualification de chute, de bannière ou de GPU. |
| Automatique | Un parcours par épreuve avec le solveur du jeu. Portes validées SL 61/61, GS 49/49, SG 41/41, DH 22/22. Ces quatre résultats ne couvrent pas toutes les météos. |

Les modifications se trouvent dans 426e6a9 et 73f899f, après la reprise des ombres des skis et des piquets de la PR 163. [Transmission](HANDOVER.md).

### Vérifications 1.18.2.0

- TypeScript et `npm run build:web` réussis. L’avertissement de taille du module principal Vite subsiste. Vitest a exécuté 13 fichiers ciblés avec 91 réussites. Seul le générateur des tables de réponse, réservé à `GENERATE=1`, est désactivé. La suite intégrale reste à suivre dans la [CI de la PR 162](https://github.com/raphtd38-oss/alpine-ski-pro/pull/162/checks).
- `npm run build:desktop -- --demo`, deux tests de sécurité et `desktop/smoke.mjs` sous Electron Linux avec profil temporaire, écran virtuel et option de test sans bac à sable. Le test vérifie l’absence d’API Node dans le renderer, les 17 notices locales, les modes d’écran, le départ sur Planai, la fermeture puis la relecture des préférences.
- `npm run build:windows -- --demo` puis `npm run build:windows` sous Linux. `desktop/verify.mjs` confirme les exécutables x64, icônes, versions et contenus. Extraction 7-Zip, 166 et 196 fichiers. Chaque arborescence est identique au répertoire de compilation hors désinstalleur généré par NSIS.
- `npm run rights:check` réussi, y compris le refus de contenu non recensé et de crédit manquant. Démo avec 1 axe et 1 561 maisons, complète avec 4 axes et 3 370 maisons. Inventaire de licences régénéré sans changement. Les [réserves de droits](ASSET_LICENSES.md) restent en vigueur.

| Installateur local non signé | Octets | SHA-256 |
|---|---:|---|
| Alpine Ski Pro Demo-1.18.2.0-Setup.exe | 207 062 975 | `294d00bc75d9166b9e8de31e4088ec7136ecdd0159e9b3a6faf82660f6b577be` |
| Alpine Ski Pro-1.18.2.0-Setup.exe | 227 918 418 | `dc4b7002e4ad2833755b475fda99cd7752f4b793ac8dc21b607697ad581a2a44` |

Les installateurs restent locaux. Aucun essai Windows réel, aucune signature, publication ou mise à jour de la version publique.

## Revue des droits · PC 1.18.1.0

Changement applicatif 2fe6ad6, après l’intégration des fixations et du modèle à 47 os dans aaa2756. La [revue](commercial/PREUVES.md) établit les licences des composants identifiés et les limites de la vérification. La [fiche du titulaire](commercial/TITULARITE.md) reste vierge. Le passage en vente reste suspendu aux points du [registre](ASSET_LICENSES.md).

| Avant | Maintenant |
|---|---|
| 5 textes dans licenses et 2 avis de terrain | 15 textes et 2 avis, accessibles hors connexion dans les deux éditions |
| 3 WAV selon le ZIP initial | Aucun échantillon PC, impacts et retour des piquets par Web Audio. Les trois MP3 restent exclus. Aucune modification du mix web. |
| Géométries imbriquées dans les données du jeu | Copie ouverte fournie en JSON et méthode des routes en Python. Planai seul en démo. 4 axes et 3 370 maisons dans la complète |
| FFmpeg par défaut d’Electron | Bibliothèque de profil Chromium sans codecs propriétaires activés, code source et neuf correctifs fournis |
| Contrôle partiel des médias | Manifeste de 93 fichiers statiques de la complète, sous-ensemble pour la démo, contrôle de chaque export de géométrie et essais de refus |

### Vérifications 1.18.1.0

- TypeScript, build:web, build:desktop -- --demo sous Linux, build:windows pour les deux éditions et assets:audit -- --require-pack réussis. Avertissement de taille des modules Vite conservé. Les 5 empreintes de sortie Planai sont cohérentes. Le changement de crédit a modifié le JSON, sans modification de la grille binaire.
- 42 tests Vitest réussis sur commercial, audio-mix, pole-sound, mountains et mountains-the-right-way-round. 2 contrôles de sécurité Electron réussis. npm run rights:check a vérifié les deux dossiers et rejeté sept altérations sur une copie de la démo. Vérification du cadre de projection des quatre axes avec les outils Python du projet.
- Chromium piloté par Playwright a comparé les 17 textes démo, 17 textes complets et 2 textes web aux fichiers respectifs, sans requête externe sur ces écrans. [Capture des crédits](docs/commercial/credits-pc.png). Electron Linux a affiché les 17 avis, lancé le SL, changé de mode d’affichage, fermé et retrouvé les préférences dans un profil temporaire. Pas d’essai sur Windows, de mesure GPU ni de qualification commerciale.
- Vérification PE x64 et licences sur les deux répertoires Windows. Installateurs non signés, extraits par 7-Zip sous Linux. Fichiers identiques aux répertoires contrôlés hors désinstalleur créé par NSIS. Les builds 1.18.0.0 sont conservés à titre historique.
- Le passage complet de la suite n’a pas été répété localement. Vérifier la CI de la PR 162. Le travail de cette passe porte sur les droits.

| Installateur local | Octets | SHA-256 |
|---|---:|---|
| Alpine Ski Pro Demo-1.18.1.0-Setup.exe | 207 054 872 | 6f3cc951f57862c4e4261ef15ad594bf0e32119fa1fcbe812974f944adaa585d |
| Alpine Ski Pro-1.18.1.0-Setup.exe | 227 910 295 | f8be4ecc7e6c0fda8b2512462b180e0fea53c44afeaeff0f3e799ee7b2575257 |

Branche commercial/desktop-preparation, départ main 28df556, après la PR 160, puis intégration de main 08dd87d (PR 161) sur la branche PC uniquement. Niveau de livraison interne. Les bilans antérieurs, notamment les résultats du corps HM08 dans CLAUDE.md, ne décrivent plus ce binaire.

## Architecture examinée

| Domaine | Fonctionnement et points de vigilance |
|---|---|
| Entrée et vue | Vite 8.3.8, TypeScript strict, page relative, menu HTML/CSS dans src/entry.ts et src/ui/lobby.css, chargement à la demande de src/main.ts. Les réglages de course et le HUD résident aussi dans src/ui/ui.ts. Conserver la séparation du menu et du moteur. |
| PlayCanvas | 2.24.1. WebGPU si disponible, repli WebGL2. src/render/engine.ts orchestre monde, caméra, athlète et effets. Le module Ammo distant fournit des capteurs optionnels au web, sans rôle d’autorité pour la course. Désactivé dans les deux éditions autonomes. |
| Mécanique | src/game/physics.ts à 120 Hz, trois sous-pas mécaniques, deux skis, adhérence, moments, pente et surface, chute et réception. Les changements de commande restent distincts du déplacement et des réactions de la neige. |
| Modèle | racer.glb validé par check_skier, 6 409 400 octets, 39 os, 88 706 triangles, 12 images, 8 matériaux et zéro clip de virage. Pose, forces, appuis et matériel partagés entre les quatre disciplines. Les spectateurs ont leurs mouvements distincts. |
| Terrains | SL Planai, GS Adelboden, SG Cortina, DH Wengen. Les fichiers de site fournissent relief et axe, le contexte et les panoramas la vue distante. Tracés reconstruits dans src/game/race-sets et chronos simulés dans rival-times. La référence analytique SG reste disponible hors démo. |
| Course | Race arbitre et chronomètre. PoleSimulation gère le contact. Course, entraînement, replay, fantôme, circuits, atelier et records existent. Les rivaux sont locaux. Aucun serveur compétitif. |
| Profils | src/game/storage.ts sépare les révisions de tracé et les fantômes. src/game/settings.ts normalise les options v1 avec migration du rythme. Pas de changement des clés historiques. Les profils Electron dépendent de l’origine et du nom d’édition, hors dossier d’installation. Le quota local et la restauration après corruption restent à tester sur Windows. |
| Performance | Les profils existants modulent neige, texture, couvert et ombres. Le profil personnalisé ajoute échelle de rendu, AA au démarrage, densité et détail des arbres, neige, ombres et filtrage du relief. Le budget d’images agit sur la présentation PlayCanvas, sans changer le pas de course. L’indicateur compte les rendus. Le coût des mises à jour CPU subsiste. |
| Dépendances | Deux verrous npm séparés pour conserver la chaîne web. Le paquetage télécharge Electron et les six textures approuvées au premier build. Les éditions autonomes n’exigent aucun serveur. Le contrôle des licences et des actifs tiers reste un préalable à la vente. |

## Changements mesurés

- En Super-G sur le profil analytique, test de 65 pas à droite ou gauche puis 30 en sens opposé, départ à 19 m/s. La commande directe change de signe au pas 7 au lieu de 11 (58,3 contre 91,7 ms). Au dernier pas, vitesse 23,446 contre 23,459 m/s. Forces normales gauche/droite 1 005,4 / 770,6 N contre 886,7 / 882,6 N. Ces chiffres décrivent cet essai de commande, pas le délai de bascule du corps entier. Aucun gain de FPS déduit.
- Assistance enrichie à 5, 50, 75 et 100 %, maintien des quatre anciennes valeurs. Les petites corrections n’imposent pas de freinage binaire à 5 %. À 100 %, le pilote suit le plan de vitesse et la ligne de course via les commandes. Tests sur relief mesuré, météo claire, skis de série, graine 1, avec détection des enfourchements. Un seul essai par discipline.

| Autopilote | Portes passées | Temps simulé en secondes |
|---|---:|---:|
| SL | 61/61 | 61,37 |
| GS | 49/49 | 76,34 |
| SG | 41/41 | 83,26 |
| DH | 22/22 | 69,64 |

- [Règlement FIS, livre IV](https://assets.fis-ski.com/f/252177/x/aaa441df78/icr-17-11-2026.pdf), consulté aux articles 661.4.1 à 661.4.1.3 et 804.3. Les deux pieds et les deux spatules doivent franchir la ligne d’origine, même avec un piquet déplacé. En SL simple, le côté de passage et la ligne imaginaire entre piquets comptent. Il existe une exception de perte régulière d’un ski. La mesure d’entraînement utilise skiFootprint, deux centres de chaussures et quatre instants de passage dans le plan de la porte. Elle ne modélise pas encore la ligne entre piquets successifs ni le déchaussage. Le score reste celui du centre avec tolérance de 12 cm et contrôle séparé d’enfourchement. Aucun changement de classement ou d’homologation revendiqué.

## Captures de contrôle

[Menu web avant](docs/commercial/accueil-web-avant.png) · [Menu démo Electron](docs/commercial/accueil-demo.png) · [Départ SL sous Electron Linux](docs/commercial/depart-demo.png). Images réelles en développement, dont le départ en rendu logiciel très faible. Les contextes diffèrent. Aucune comparaison de débit sur ces images.

## Historique des vérifications locales · PC 1.18.0.0

| Vérification | Résultat et limite |
|---|---|
| Référence 28df556 | npm ci et npm run build réussis avant changement. Capture du menu. Le test d’inversion a été mesuré avant de changer la rampe de commande. |
| TypeScript et Vite | build:web, build:desktop -- --demo sous Linux, build:windows et build:windows -- --demo réussis. Les deux derniers exécutent respectivement build:full et build:demo. Avertissement de gros module principal web, 2 647,46 ko avant et 2 650,07 ko après selon Vite. Pas de mesure de gain de FPS. |
| Vitest ciblé | 42/42 sur commercial, pilot-assist, storage, game-pace et performance. Puis 21/21 sur commercial, gate-clearance et collisions-jalon5, avec enfourchements pris en compte. Les groupes se recouvrent. |
| Playwright Chromium système | 11/11 sur lobby.spec.ts, dont atelier, crédits, contrôles, profil personnalisé, langue, simulation d’une manette au deuxième emplacement et relâchement à la perte de focus. Une première exécution a perdu le formulaire de l’atelier pendant le rechargement Vite. Suite relancée sans édition du code, sans modification de ce test. Les autres suites navigateur ne sont pas toutes exécutées localement. |
| Sécurité et ressources | 2/2 pour desktop/check-security.cjs. assets:audit -- --require-pack réussi, 15 actifs facultatifs présents. Cela vérifie les fichiers, pas une licence commerciale. |
| Electron Linux | Démarrage du menu et du SL, relance rapide, paramètres conservés après fermeture, absence de require/process dans la page, test des trois modes et rejet d’une taille incorrecte. Première tentative avec Ammo distant bloquée par CSP, appel supprimé côté PC. Rendu logiciel très lent, première capture de course expirée. Essai suivant en WebGL2 très faible à 760 × 480 avec capture, sans requête HTTP du jeu. Option de lancement de test --no-sandbox dans le conteneur uniquement. |
| Windows x64 | Compilation croisée Linux. Contrôle du format PE 64 bits, icône, version et contenu de chaque dossier, décompression intégrale des deux NSIS avec 7-Zip, comparaison binaire à la sortie attendue, seul Uninstall.exe est ajouté. Contrôle SHA-256 réussi. Aucune exécution sur Windows. |
| Cloisonnement | Une grille dans la démo, quatre dans la complète. Données de jeu hors moteur environ 40,75 et 67,54 Mo. Le code de compilation rejette les modules de tracé et de chronos exclusifs et vérifie les fichiers en sortie. |

Les 11 tests du lobby ont été exécutés sur Chromium via Playwright. Le script desktop/smoke.mjs a aussi été exécuté sous Xvfb avec la charge applicative finale de la démo Windows copiée dans Electron Linux de même version. Code de sortie 0. Le moteur lancé reste Linux.

### Empreintes des installateurs locaux

Version 1.18.0.0, paquets de test non signés. Les horodatages et les futures signatures peuvent modifier les empreintes des reconstructions.

| Paquet NSIS | Octets | SHA-256 |
|---|---:|---|
| Alpine Ski Pro Demo-1.18.0.0-Setup.exe | 188 655 263 | e05be4ef58377b4d29a5cfa0be2006cb65ce7e7efbeab6630f0305b496f2d650 |
| Alpine Ski Pro-1.18.0.0-Setup.exe | 209 434 911 | bb4a212f7e6ee23e5a9c377676ecc6cfa56c103122b35237fd6d3e03129bcae9 |

### Limite de la passe globale

La commande npm test lancée au début de la session sur la machine à deux cœurs a été arrêtée après 30 minutes, sans bilan final. Les fichiers ont évolué pendant cette passe. Ne pas la compter comme validation de la révision finale. Les deux groupes Vitest ciblés, les contrôles Electron et Playwright indiqués ci-dessus ont leur propre résultat. La suite intégrale et les scénarios navigateur 3D étendus restent à suivre sur la PR.
