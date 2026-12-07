# Alpine Ski Pro — V4 Environment: handoff / reprise

Ce document est le point d'entrée durable pour tout autre chat ou développeur. Lire également docs/environment-v4.md, la PR #75 et les derniers commits. Ne jamais supposer que le travail est terminé.

## Périmètre
- Dépôt: https://github.com/raphtd38-oss/alpine-ski-pro
- Branche: v4/environment ; PR brouillon: https://github.com/raphtd38-oss/alpine-ski-pro/pull/75
- Référence initiale: bb2b99aece0a04ada6061936576d29871734adb8
- Dernier commit inspecté avant ce journal: 1e69af61b2d626cb2dfc0084f76861cdc9ed43eb
- Ne pas modifier main, le tracé, la physique, le personnage, ni les données LiDAR. Ne pas fusionner. Pas de Work, Codex ou achat de crédits.

## État connu au 7 décembre 2026
Le premier patch environnement sépare les matériaux visuels neige damée, poudreuse, glace et roche sur le terrain mesuré. Il modifie l'écologie et les silhouettes des conifères, les budgets des quatre qualités, les UV et couleurs du calcaire et l'apparence des traces/projections. Voir le diff de la PR pour le détail. Aucun résultat de rendu ni gain de FPS n'est encore validé par ce journal.
- Profil: src/render/environment-profile.ts
- Intégration: src/render/world.ts, alpine-tree-geometry.ts, cortina-atmosphere.ts, engine.ts, effects.ts
- Tests: tests/environment-profile.test.ts, tests/browser/environment-v4.spec.ts
- CI initiale: https://github.com/raphtd38-oss/alpine-ski-pro/actions/runs/47889223711
- État CI relevé: 47889223711: in_progress / sans conclusion.
- Captures et mesures: pas encore récupérées ni inspectées. Ne pas en inventer.

## Reproduire et reprendre
1. Récupérer la branche et vérifier son dernier SHA; consulter CI et diff avant tout changement.
2. Suivre .github/workflows/ci.yml pour préparer le DEM Veneto et le pack CC0; npm ci; npm test; npm run build.
3. VENETO_LIDAR=1 npx playwright test tests/browser/environment-v4.spec.ts ; récupérer les PNG et JSON de test-results et l'artefact browser-evidence.
4. Comparer les 10 secteurs et les quatre qualités aux références de docs/environment-v4.md. Documenter les anomalies observées, les métriques et les limites du GPU de test.
5. Priorités restantes: compilation/rendu, arbres réalistes et LOD, matériaux et lumière, optimisation mesurée, compression KTX2/instanciation si justifiées. Ne pas déclarer ces éléments réalisés sans preuve.

## Protocole de transmission obligatoire
Avant de terminer chaque session, même inachevée: enregistrer sur cette branche les changements cohérents et mettre à jour ce journal avec SHA inspecté, fichiers, décisions, commandes, tests (réussis/échoués/non exécutés), liens vers les preuves, blocages et prochaines actions. Préserver les commits concurrents; aucun force-push. Les artefacts CI expirables doivent être clairement identifiés. Ne jamais publier de secrets. Laisser la PR en brouillon jusqu'à validation. Chaque autre chat peut repartir de ce journal, sans avoir besoin de l'historique de conversation.
