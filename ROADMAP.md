# Feuille de route PC

Reprendre par le premier point ouvert réalisable. Conserver le [détail historique](docs/ROADMAP.md). Les cases cochées désignent des vérifications limitées au périmètre indiqué.

## Avant tout test externe

- [x] Reproduire un accueil vide sur erreur de lecture et vérifier la détection dans les builds Electron Linux. Ajouter le mode secours et un test d’installation Windows sans publication d’artefact.
- [ ] Confirmer l’ouverture sur le PC Windows ayant montré une fenêtre grise. Lire les résultats du contrôle Windows de la branche et le [guide de dépannage](commercial/DISTRIBUTION.md). Contrôler le retour à l’affichage habituel après le lancement de secours.

- [x] Isoler les éditions, exclure les médias ElevenLabs et les actifs des autres courses de la démo, conserver le build navigateur.
- [x] Générer les exécutables x64 et installer une chaîne NSIS locale, valider le démarrage de Schladming sous Electron Linux.
- [ ] Qualifier sur Windows réel les deux installateurs et la désinstallation, relance à froid, sauvegarde N→N+1, réseau coupé, DPI, écran secondaire, Alt-Tab, clavier, Xbox et PlayStation en USB et Bluetooth.
- [x] Vérifier les sources MHR et OxyBrush, installer les mentions et l’export ODbL, isoler le son, livrer FFmpeg de profil Chromium et ses sources. [Preuves](commercial/PREUVES.md).
- [ ] Identifier le millésime des tuiles des panoramas et les apports historiques Mapterhorn, Mapzen et Overture. Vérifier que les méthodes fournies couvrent chaque transformation à partager.
- [ ] Vérifier titularité, noms et logo avec le propriétaire. Revoir les composants natifs selon les pays, puis signature, SmartScreen, sécurité et essai réel du paquet Windows.
- [ ] Sur une seconde machine, comparer les profils de qualité et les temps d’image sans assistance, avec assistance, en replay et par météo. Fixer les configurations avec ces mesures.
- [ ] Terminer les traductions des écrans de course, aides, résultats et atelier, tester l’anglais et les débordements. Ajouter ensuite de, it et es. Rendre les menus navigables entièrement à la manette.

## Améliorations de jeu

1. **Physique.** [320 inversions comparées](docs/TRANSFERT_APPUI.md) sur les quatre disciplines et trois météos, avec contrôles supplémentaires sur quatre pentes de Planai. Réduire les retards de transfert après freinage en SL manuel à 8 m/s, sans réintroduire de perte d’appui. Contrôler le pic de charge de 4,69 fois le poids en GS. Ensuite, mesurer les inversions au stick, le dévers, les transitions en vol et les virages de manches complètes. Garder les appuis bruts, les chronos de référence et les sauvegardes comparables.
2. **Biomécanique.** Revoir la flexion intérieure excessive en vitesse. Évaluer bassin, genou, cheville, position des bras, regard anticipé et plantation à partir des forces et du terrain. Vérifier les réceptions, les poses de chute et le chaussage sur le modèle de 47 os.
3. **Portes.** Comparer les nouvelles marges spatules/pieds au score actuel en entraînement, notamment sur SL à piquet unique et portes retardées. Quantifier les divergences avant de modifier les disqualifications. Tester panneaux, contacts légers à violents, déchaussage et énergie absorbée par les filets.
4. **Graphismes.** Profiler ombres, forêt, rendu de neige, traces et projections selon l’appui, équipements, tribunes, panorama et coût du départ. Tester la lisibilité des vitesses et des transitions météo. Pas d’objectif FPS annoncé sans banc réel.
5. **Sons.** Les sons PC sont synthétisés. Ajouter une foule originale non répétitive puis affiner les carres, le vent et les réceptions. Réserver les trois MP3 et les WAV d’origine aux usages autorisés après examen du dossier web.
6. **Pilotage.** Quatre essais automatiques propres par temps clair constituent un premier repère. Étendre aux autres neiges et réglages avec marches de 5 à 100 %, décompter fautes, risques de contact et coût du freinage. Optimiser le chrono en conservant la même mécanique que le joueur.

## Diffusion

Après les qualifications, revue du dossier [commercial](commercial/BOUTIQUE.md), captures réelles, prix et validation propriétaire, organiser la démo puis la version complète sur itch.io. Steam reste une phase distincte conditionnelle. Tout blocage doit être consigné et suivi de la prochaine tâche réalisable.
