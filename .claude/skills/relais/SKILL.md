---
name: relais
description: Reprendre une passation Alpine Ski Pro avec Codex à partir de Git et des vérifications consignées.
disable-model-invocation: true
---

Depuis la racine du dépôt, exécute `npm run --silent relais`. La commande est locale et fonctionne dans un clone neuf avec Node et Git.

Indique la branche, le commit et les modifications locales à préserver. Résume les résultats déjà mesurés et la prochaine action consignée pour le périmètre demandé. Attribue tout résultat GitHub au commit ou au lien qui le documente. Si la dernière passation se termine par un envoi en CI, applique la règle de pause d’`AGENTS.md`. Une demande de passation seule se termine après ce résumé.
