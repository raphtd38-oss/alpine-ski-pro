# Distribution contrôlée

## Guide d’installation Windows pour les testeurs

1. Vérifier la provenance et le SHA-256 du fichier de développement fourni. Les installateurs expérimentaux sont non signés. En cas d’alerte, interrompre et contacter le fournisseur.
2. Fermer le jeu. Pour une mise à jour, copier le dossier correspondant dans %APPDATA% vers un emplacement sûr. Lancer le fichier Setup de la bonne édition sous le compte habituel.
3. Le chemin prévu est %LOCALAPPDATA%\\Programs\\Alpine Ski Pro ou Alpine Ski Pro Demo. Chercher le nom correspondant dans Démarrer. Sélectionner la discipline puis Course chronométrée. Pour revenir au menu, quitter la manche puis choisir Changer de discipline.
4. Si l’affichage est inutilisable, fermer le jeu et renommer display.json dans le profil. Ne pas supprimer Local Storage. Pour désinstaller, utiliser Applications installées. Le profil doit rester disponible.
5. Qualification en attente sur Windows. Tester en compte standard, hors connexion, chemins accentués, second lancement, redémarrage, remplacement N par N+1, désinstallation et réinstallation. Vérifier record, fantôme, réglages et séparation entre éditions.

## Si la fenêtre reste grise au lancement

1. Fermer toutes les fenêtres du jeu. Lancer l’installateur 1.18.3 de la même édition sous le même compte. Le remplacement de la version précédente conserve le profil hors du répertoire d’installation. Ne pas supprimer le dossier de sauvegarde.
2. Ouvrir Alpine Ski Pro depuis Démarrer. Si le menu reste vide, fermer le jeu puis ouvrir **Alpine Ski Pro - Secours**. L’équivalent pour la démo est **Alpine Ski Pro Demo - Secours**. Le paramètre `--ski-compat` force le mode fenêtré au démarrage et modifie uniquement le rendu de la fenêtre et le cache graphique. Il ne modifie pas les préférences enregistrées au lancement.
3. En cas de dialogue d’erreur, relever le code. En l’absence de dialogue, appuyer sur Windows + R et ouvrir `%APPDATA%\Alpine Ski Pro\demarrage.log` (ajouter « Demo » au nom du dossier pour la démo). Communiquer uniquement les dernières lignes pertinentes après avoir masqué tout nom de compte ou chemin personnel. Ce journal reste local.
4. Si « Menu prêt » est présent malgré une fenêtre grise, vérifier en priorité le rendu de la fenêtre et le pilote graphique. Si le journal contient « Lecture ENOENT », contrôler le fichier manquant dans `resources\app\game`. Une erreur d’accès se distingue d’un fichier manquant. Conserver les protections Windows.

## Droits et pièces à conserver

Comparer la version et les empreintes au [bilan de qualification](../DEVELOPMENT_STATUS.md). Depuis Crédits, ouvrir les avis des sources. Conserver LICENSE et LICENSES.chromium.html, le dossier sources/ffmpeg, les dossiers resources/app/game/licenses et resources/app/game/open-data. Préserver la faculté de remplacer la bibliothèque FFmpeg. Ne pas chiffrer ou verrouiller les bases dérivées. Toute bande-annonce doit employer uniquement des images du jeu et du son dont les droits promotionnels sont établis. Retirer les anciens médias web des montages commerciaux.

## Guide itch.io pour le propriétaire

- Avant publication, valider la chaîne des droits, le nom, les avis, les tests Windows et les tailles. Fixer le prix réel, les langues et la politique de mises à jour. Le montant dans config.json alimente le menu seulement.
- Sur une page existante autorisée, préparer un brouillon privé téléchargeable. Reporter le texte relu, les captures de la version testée et les configurations mesurées. Déclarer Windows x64 uniquement après qualification.
- Séparer la démo gratuite du jeu payant. Préparer deux archives du contenu des répertoires win32-demo et win32-full, avec les licences, ou les deux installateurs testés. Pour butler préférer les dossiers portables et deux canaux différents. Vérifier le classement « démo » et les permissions après chaque mise à jour.
- Contrôler le téléchargement en visiteur et en testeur autorisé, l’accès à la seule démo, les empreintes et une mise à niveau. Renseigner storeURL seulement après confirmation de l’adresse. Obtenir l’autorisation explicite du propriétaire avant toute diffusion. Conserver N-1 et son manifeste pour le retour arrière.

## Guide Steam pour une phase ultérieure

- Après décision du propriétaire, consulter les exigences Steamworks en vigueur, réserver une fiche jeu et une fiche démo distinctes. Ne jamais déposer de clés, identifiants de test ou fichiers de compte dans Git.
- Prévoir des dépôts de contenu séparés, un exécutable de lancement par application et une branche de test restreinte. Garder une version autonome fonctionnelle sans client.
- Essayer hors ligne, mise à niveau et installation propre. Pour le Cloud, exporter un format versionné du profil, jamais le répertoire Chromium brut. Tester les conflits entre deux PC. Séparer les classements selon tracé, chronométrage et assistance.
- Valider les bibliothèques et mentions, les captures et les langues. Préparer revue de boutique et revue de build selon les délais officiels. Exiger une décision humaine distincte pour toute mise en ligne.
