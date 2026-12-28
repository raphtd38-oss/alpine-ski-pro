# Alpine Ski Pro — instructions de développement

## Mandat commercial et continuité · 28 décembre 2026

**Avant toute modification**, Claude, Codex et les futurs agents doivent lire les six fichiers à la racine [CLAUDE.md](CLAUDE.md), [AGENTS.md](AGENTS.md), [ROADMAP.md](ROADMAP.md), [COMMERCIALIZATION.md](COMMERCIALIZATION.md), [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) et [HANDOVER.md](HANDOVER.md). Vérifier la branche et les modifications locales. Pour toute ressource, consulter [ASSET_LICENSES.md](ASSET_LICENSES.md) et les dossiers techniques liés. Le mandat commercial actuel remplace les anciennes autorisations de fusion ou publication et les bilans historiques contradictoires. Conserver le navigateur, PlayCanvas, TypeScript, Vite et le pas physique à 120 Hz.

Alpine Ski Pro est un projet destiné à devenir une véritable simulation commerciale de ski alpin sur PC. Première commercialisation visée sur itch.io, suivie d’une éventuelle commercialisation sur Steam. Disciplines visées et maintenues sur un socle commun — slalom spécial (SL), slalom géant (GS), Super-G (SG) et descente (DH).

Privilégier le réalisme physique, la qualité graphique, la biomécanique humaine, le plaisir de jouer, la précision des commandes, l’immersion, les performances, la stabilité, la qualité commerciale et la facilité de maintenance.

À chaque session de développement, actualiser DEVELOPMENT_STATUS.md, HANDOVER.md, la feuille de route et les journaux techniques concernés. Inscrire les fonctionnalités réalisées, les problèmes corrigés, ce qui reste à faire, les décisions techniques, les résultats des tests et leurs limites, les fichiers importants modifiés et la prochaine tâche recommandée. Ne jamais déclarer une fonctionnalité terminée sans l’avoir réellement implémentée et vérifiée.

Travailler sur une branche dédiée, préserver les versions antérieures et les données de sauvegarde. Regrouper les commits vérifiés dans un envoi unique. Pas de fusion automatique, de changement de la version publique, de compte, de paiement, de publication ou d’envoi à une boutique sans autorisation du propriétaire. Ne pas exposer d’artefacts commerciaux, secrets ou données personnelles sur le dépôt public.


## Athlète et biomécanique, depuis le 10 décembre 2026

Le [cahier de reconstruction](docs/athlete/RECONSTRUCTION.md) s’applique à toute modification du personnage, des commandes, du matériel, de la physique, des collisions, du rendu et des tests. Le propriétaire autorise le remplacement du rig 25 os, des directeurs de pose et du matériel fusionné. Les prescriptions historiques de conservation du personnage et de développement SG exclusif sont retirées. Les quatre disciplines partagent un corps, le Super-G sert à la qualification. Les archives de captures, d’animations et de CI décrivent des révisions antérieures.

Lire le [rapport de qualification](docs/athlete/QUALIFICATION.md) avant de modifier cette chaîne. Relever les erreurs dans la pose réellement affichée, y compris après un impact de bannière. Conserver les échecs de qualification et les valeurs brutes de pression. Le tag `baseline/athlete-2026-12-10` contient les modèles, les clips et les anciens outils archivés.

Préserver les courses, le terrain, les éclairages du décor, les portes élastiques, le seuil strict de bannière, les chronos et les replays. Lire les dossiers techniques correspondants avant de les modifier.

Pour Cortina, conserver les dalles sources, la mosaïque, les actifs distribués et leurs licences dans Git. Exécuter `tools/terrain/verify-cortina-veneto.py` avec Python pour reconstruire le relief hors ligne. Réserver le téléchargement régional à la restauration explicite avec `--fetch`. [Référence terrain](docs/CORTINA_TERRAIN_REFERENCE.md)

## Objectif et continuité

Construire progressivement un vrai simulateur de ski navigateur, sans installation chez le joueur. Préserver PlayCanvas + TypeScript + Vite et les fonctionnalités existantes. Lire README.md, docs/STATUS.md, docs/CORTINA_2026.md et docs/ROADMAP.md avant de modifier le jeu. La reconstruction du skieur est autorisée.

## Travail

- Branche de référence pour la V1 : main après fusion de release/v1-solid-base. Le workflow déploie cette branche pour les versions de développement, ainsi que main. Les modifications V1 explicitement autorisées peuvent être fusionnées après validation de CI ; documenter précisément la publication.
- npm ci ; npm test ; npm run build ; npm run test:e2e. Dans ce Cloud : CHROMIUM_PATH=/usr/bin/chromium npm run test:e2e.
- Simulation pure à 120 Hz dans src/game. Ne jamais faire dépendre la physique du taux de rendu.
- Les collisions de piquets (src/game/poles.ts) et la validation des portes (race.ts) sont distinctes : un impact légal ne disqualifie pas.
- La vue est dans src/render ; l'interface et le profil dans src/ui et src/game/storage.ts.
- Les contrôles de test window.__ski n'existent qu'en mode Vite DEV, jamais en production.
- Toute ressource ajoutée doit être originale ou disposer de provenance/licence vérifiée, enregistrée dans docs/ASSETS.md. Les sons ElevenLabs ne sont pas CC0.
- Ne pas promettre un rendu AAA, une certification FIS, 60 FPS, ni un backend mondial non mesuré ou absent.
- Un test CPU/Chromium SwiftShader ne constitue pas un benchmark GPU joueur.
- Mettre à jour STATUS et ROADMAP après chaque session, avec le résultat des vérifications et les limites honnêtes.
- L'utilisateur autorise le développement et la publication de versions jouables sur ce dépôt. Continuer les améliorations demandées sans redemander cette autorisation.


## Crédits et validations GitHub

Regrouper les changements vérifiés localement dans un seul envoi. Dès que cet envoi déclenche les validations GitHub, terminer la session en donnant le lien des contrôles. Cette pause vaut aussi pour les travaux indépendants. Reprendre à la demande du propriétaire.

## Ressources et outils de production 3D (référence permanente)

La sélection réelle du Studio Kit 2026 transmis par le joueur (11 GLB, 42 PBR, scripts, LOD) est documentée dans `docs/STUDIO_KIT_2026.md` : conserver les gains vérifiés, ne jamais réintroduire les terrains de démonstration comme terrain physique ou des modèles plus stylisés par simple nouveauté.

**Avant toute modification du rendu, des textures, d'un GLB, d'un rig ou d'une animation :** lire docs/RESOURCE_CATALOG.md, docs/ASSET_WORKFLOW.md, docs/ASSETS.md et scripts/alpine-pack.json. Ce sont les connaissances vérifiées du projet.

- Chercher les nouveaux modèles et textures **CC0** via npm run assets:search -- "snow" --type texture ou --type model. Les API publiques Poly Haven / ambientCG ne requièrent pas de compte ; Poly Haven exige un User-Agent identifiable et un crédit pour l'utilisation de l'API. Les téléchargements réels du jeu restent à versionner via des manifestes, pas au runtime.
- Tester npm run assets:doctor pour détecter Blender, glTF Transform, Khronos KTX-Software et le validateur GLB présents sur le poste. L'absence d'un outil facultatif n'empêche pas de tester la physique ; ne jamais prétendre qu'il est installé.
- Contrôler npm run assets:audit avant intégration et publication, étendre le registre des assets avec la provenance/licence de chaque nouveau fichier. Une désignation « free » ne vaut pas CC0. Respecter les restrictions exactes de Mixamo/Quaternius et ne pas créer de comptes/paiements sans intervention du propriétaire.
- Utiliser scripts/blender/export_glb.py pour les scènes originales, et scripts/asset_tools.mjs pour inspecter/optimiser les GLB lorsque ces logiciels sont disponibles. Tester toujours joints, animations, poids, UV et chargement PlayCanvas ; vérifier le nouveau corps en jeu avant toute publication.
- KTX2/BasisU et LOD dynamique nécessitent un chargement PlayCanvas / décodeur et des benchmarks GPU réels : ne pas simplement convertir les fichiers et déclarer le jeu optimisé.
