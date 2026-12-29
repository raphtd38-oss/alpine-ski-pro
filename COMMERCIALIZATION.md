# Préparation à la vente

## Préversion PC 1.18.3.0

Le [guide Windows](commercial/DISTRIBUTION.md) couvre les fenêtres grises, le raccourci de secours et le journal local. Le workflow `windows-launch.yml` vérifie le démarrage sans téléverser le jeu, les captures ni le profil. Le workflow de paquets privés reste séparé. Aucun actif ou service tiers ajouté. Les réserves de droits, de signature et d’essai sur matériel réel restent ouvertes.

## Préversion PC 1.18.2.0

Les [installateurs locaux et leurs empreintes](DEVELOPMENT_STATUS.md) incluent les changements de pilotage et le [panneau des appuis](docs/TRANSFERT_APPUI.md). Le manifeste de contenu et les dépendances restent inchangés. Les captures d’essai figées servent au contrôle interne. Les droits encore ouverts, la qualification Windows et la signature restent à traiter avant diffusion.

## Droits et composants de la version 1.18.1

Lire le [registre](ASSET_LICENSES.md) et les [vérifications des fournisseurs](commercial/PREUVES.md). Les autorisations restantes sont consignées dans la [fiche à compléter hors dépôt](commercial/TITULARITE.md). Le [projet de licence joueur](commercial/LICENCE_JOUEUR_PROJET.md) est une proposition distincte des paquets et reste à valider. Ne jamais imposer de restrictions sur les bases ODbL, les composants libres ou le remplacement et le débogage de FFmpeg. Les médias sonores des éditions PC sont synthétisés à l’exécution.

La construction de bureau utilise Node 24, la commande tar (GNU tar ou équivalent système à qualifier sous Windows), les archives Electron et FFmpeg x64, les sources Chromium et les paramètres et correctifs d’Electron. Le premier build nécessite l’accès à GitHub, raw.githubusercontent.com, chromium.googlesource.com et, à défaut de textures locales, Poly Haven. Les sources FFmpeg validées sont conservées dans release/.cache-ffmpeg puis copiées dans sources/ffmpeg à côté de l’exécutable. Livrer le dossier complet, licences et sources incluses. Le jeu n’en dépend pas pour ses courses hors ligne.

1. Générer les deux éditions et exécuter `npm run rights:check`. Le contrôle compare les fichiers statiques et bases ouvertes aux versions examinées. Il exclut les médias non recensés. Ce contrôle ne qualifie pas le contenu du code JavaScript ni les créations incorporées par programmation.
2. En cas de changement, justifier les droits dans ASSET_LICENSES.md, comparer les textes de licence et les fichiers, puis mettre à jour les seules empreintes concernées dans commercial/pc-files.json. Ne pas régénérer ce fichier à l’aveugle. Le script d’inventaire ne le modifie pas.
3. Vérifier les deux paquets Windows par `node desktop/verify.mjs`. Recontrôler le contenu installé, le remplacement du composant LGPL, les 17 notices du menu et l’accès sans frais aux données de resources/app/game/open-data. Conserver les sources avec la version diffusée.
4. Si les conditions s’y prêtent après validation du propriétaire, joindre aussi les données et leur méthode à part à la fiche de téléchargement, sans surcoût ni verrou. La copie déjà incluse doit rester accessible.

**Stade actuel — builds de développement locaux, sans autorisation de vente.** Le dépôt GitHub est public et contient déjà les sources et les données des quatre courses. La séparation des paquets réduit leur contenu. Elle ne rend pas privé ce qui se trouve déjà dans Git. Avant d’ajouter des ressources confidentielles, convenir d’une source privée et d’un environnement de compilation privé. Aucun DRM ni service obligatoire.

## Construire

Utiliser Node 24, npm ci à la racine, puis npm ci --prefix desktop pour les outils de packaging isolés. Le script desktop installe ce second verrou s’il manque. Internet est nécessaire au premier approvisionnement de npm, des six textures Poly Haven et d’Electron. Utiliser le cache et le verrou pour reproduire les entrées. Les courses des éditions compilées ne font appel à aucun serveur.

| Commande | Produit |
|---|---|
| npm run build ou npm run build:web | dist, version navigateur habituelle avec prébuild. npm run assets:alpine pour le pack facultatif comme en CI |
| npm run build:demo | release/demo, Planai SL, données de portes et d’adversaires limitées à SL |
| npm run build:full | release/full, SL, GS, SG, DH, équipements, modes et progression existants |
| npm run build:desktop | Paquet autonome x64 de la plateforme courante Linux ou Windows, complète par défaut |
| npm run build:desktop -- --demo | Paquet autonome de démonstration |
| npm run build:windows | release/win32-full/Alpine Ski Pro.exe et installateur Setup dans release |
| npm run build:windows -- --demo | release/win32-demo/Alpine Ski Pro Demo.exe et installateur distinct |

Pour les installateurs, fournir NSIS 3 dans PATH ou la variable MAKENSIS avec le chemin du compilateur. Les répertoires autonomes doivent rester entiers. Un .exe seul ne contient pas le moteur et la piste. Chaque build régénère sa sortie. Ne pas lancer deux builds d’une même édition en parallèle. Le numéro de fichier est la version de package.json suivie du numéro de run GitHub, zéro en local. Incrémenter la version de base pour une diffusion, conserver l’empreinte et la révision Git de chaque paquet.

Les archives Electron 45.8.2 et les six textures sont vérifiées par empreinte. resedit applique la version et l’icône, sans reprendre la signature d’origine. Signer le binaire final puis l’installateur avec un processus sécurisé avant commercialisation, et vérifier les signatures. Aucune clé de signature dans ce dépôt.

## Contrôles de livraison

- npm test, npm run test:e2e, npm run assets:audit -- --require-pack après import, node --test desktop/check-security.cjs. Après les deux builds Windows, node desktop/verify.mjs contrôle les ressources PE, icônes, versions, grilles et exclusions. Ces contrôles ne lancent pas Windows.
- Sous Linux graphique, après build:desktop -- --demo, node desktop/smoke.mjs utilise un profil temporaire. Sur un runner isolé sans sandbox système, l’option de test --ci-no-sandbox ne concerne que le lancement de test. Ne jamais l’incorporer au produit.
- Tester les liens directs de démo, la sélection par clavier, plusieurs redémarrages et une manche terminée. Comparer le paquet décompressé au manifeste. Interdire les cartes de sources, clés, fichiers cachés, anciens bundles ou actifs non approuvés.
- .github/workflows/windows-private.yml est limité à un dépôt privé, sur demande ou push de la branche dédiée, conservation de sept jours, sans publication. Il restera sans production d’artefact ici. Ne pas utiliser les artefacts du workflow Pages pour une vente.
- [Audit](ASSET_LICENSES.md), [descriptions](commercial/BOUTIQUE.md), [fonctionnalités, FAQ et configurations](commercial/FAQ.md), [installation et publication](commercial/DISTRIBUTION.md), [captures et bande-annonce](commercial/MEDIAS.md), [notes](commercial/RELEASE_NOTES.md).

## Architecture et arbitrages

Le menu reste léger. Les cartes et liens sont filtrés à l’entrée, au démarrage et dans le chargement du site. scripts/edition.mjs empêche le chargement des modules exclusifs dans la démo et copie une liste explicite de fichiers. Le moteur, les modèles communs, le code des disciplines et les mentions géographiques restent partagés. Aucun MP3 ni WAV du navigateur dans les paquets commerciaux. Le navigateur conserve son comportement antérieur, y compris les ressources optionnelles.

Electron sert les fichiers locaux par ski://game/. Le contexte est isolé, Node désactivé côté page, sandbox activée, CSP locale, navigations externes et fenêtres bloquées. Le pont expose lecture de l’affichage, application de valeurs autorisées, fermeture et ouverture d’une adresse itch.io fixe si configurée. Aucun chemin ou URL arbitraire transmis par la page. Les deux profils utilisent des répertoires séparés dans AppData/Roaming. Conserver noms, origine, clés et migrations. Le système de fichiers du jeu et les profils ne sont pas chiffrés.

Dans commercial/config.json, priceEUR vaut 9,99 € et storeURL est vide. Le bouton reste désactivé. Aucune offre, aucun compte, aucun paiement. Les conditions tarifaires et l’accès aux mises à jour restent à décider.

src/platform/services.ts déclare les contrats facultatifs pour les succès, statistiques, classements, fantômes, présence, sauvegardes et sessions multijoueur. Aucun SDK ni simulation de Steam. Un futur adaptateur devra rester optionnel, vérifier les temps et versions, solliciter le consentement avant tout envoi et conserver un chemin local indépendant. Le serveur et le protocole de compétition restent à concevoir.
