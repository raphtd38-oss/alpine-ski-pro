# Feuille de route PC

Reprendre par le premier point ouvert réalisable. Conserver le [détail historique](docs/ROADMAP.md). Les cases cochées désignent des vérifications limitées au périmètre indiqué.

## Avant tout test externe

- [x] Isoler les éditions, exclure les médias ElevenLabs et les actifs des autres courses de la démo, conserver le build navigateur.
- [x] Générer les exécutables x64 et installer une chaîne NSIS locale, valider le démarrage de Schladming sous Electron Linux.
- [ ] Qualifier sur Windows réel les deux installateurs et la désinstallation, relance à froid, sauvegarde N→N+1, réseau coupé, DPI, écran secondaire, Alt-Tab, clavier, Xbox et PlayStation en USB et Bluetooth.
- [x] Vérifier les sources MHR et OxyBrush, installer les mentions et l’export ODbL, isoler le son, livrer FFmpeg de profil Chromium et ses sources. [Preuves](commercial/PREUVES.md).
- [ ] Identifier le millésime des tuiles des panoramas et les apports historiques Mapterhorn, Mapzen et Overture. Vérifier que les méthodes fournies couvrent chaque transformation à partager.
- [ ] Vérifier titularité, noms et logo avec le propriétaire. Revoir les composants natifs selon les pays, puis signature, SmartScreen, sécurité et essai réel du paquet Windows.
- [ ] Sur une seconde machine, comparer les profils de qualité et les temps d’image sans assistance, avec assistance, en replay et par météo. Fixer les configurations avec ces mesures.
- [ ] Terminer les traductions des écrans de course, aides, résultats et atelier, tester l’anglais et les débordements. Ajouter ensuite de, it et es. Rendre les menus navigables entièrement à la manette.

## Améliorations de jeu

1. **Physique.** [Acquis](docs/CHANGEMENT_DE_CARRE.md) et [essais PC](DEVELOPMENT_STATUS.md). En mode direct, mesurer maintenant le délai entre commande, inversion de charge extérieure et changement de courbure à plusieurs vitesses. Comparer SL/GS/SG/DH sur neige dure, fraîche, pente, dévers et transition en vol. Contrôler dérapage, freinage et conservation de vitesse. Garder les trajectoires de référence, les appuis bruts et les sauvegardes comparables.
2. **Biomécanique.** Revoir la flexion intérieure excessive en vitesse. Évaluer bassin, genou, cheville, position des bras, regard anticipé et plantation à partir des forces et du terrain. Vérifier les réceptions, les poses de chute et le chaussage sur le modèle de 39 os.
3. **Portes.** Comparer les nouvelles marges spatules/pieds au score actuel en entraînement, notamment sur SL à piquet unique et portes retardées. Quantifier les divergences avant de modifier les disqualifications. Tester panneaux, contacts légers à violents, déchaussage et énergie absorbée par les filets.
4. **Graphismes.** Profiler ombres, forêt, rendu de neige, traces et projections selon l’appui, équipements, tribunes, panorama et coût du départ. Tester la lisibilité des vitesses et des transitions météo. Pas d’objectif FPS annoncé sans banc réel.
5. **Sons.** Les sons PC sont synthétisés. Ajouter une foule originale non répétitive puis affiner les carres, le vent et les réceptions. Réserver les trois MP3 et les WAV d’origine aux usages autorisés après examen du dossier web.
6. **Pilotage.** Quatre essais automatiques propres par temps clair constituent un premier repère. Étendre aux autres neiges et réglages avec marches de 5 à 100 %, décompter fautes, risques de contact et coût du freinage. Optimiser le chrono en conservant la même mécanique que le joueur.

## Diffusion

Après les qualifications, revue du dossier [commercial](commercial/BOUTIQUE.md), captures réelles, prix et validation propriétaire, organiser la démo puis la version complète sur itch.io. Steam reste une phase distincte conditionnelle. Tout blocage doit être consigné et suivi de la prochaine tâche réalisable.
