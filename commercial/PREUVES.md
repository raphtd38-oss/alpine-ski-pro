# Vérifications des droits · PC 1.18.1.0

Revue du 28 décembre 2026 pour les éditions démo et complète. [Registre](../ASSET_LICENSES.md) · [Inventaire](INVENTAIRE.md) · [Éléments à confirmer en privé](TITULARITE.md).

Les [48 empreintes de sources](sources.sha256) identifient les réponses consultées, les textes et les archives, par URL publique. Une page dynamique peut changer d’empreinte sans changement de licence. Une empreinte permet de comparer deux fichiers. Elle ne prouve ni l’identité du titulaire ni une cession. Les textes redistribuables figurent dans [docs/licenses](../docs/licenses/). Aucun compte ou achat n’a été utilisé pour acquérir des droits.

## Personnage et ressources graphiques

| Composant | Vérification réalisée | Décision |
|---|---|---|
| Meta MHR | [Publication 1.2.2](https://github.com/facebookresearch/MHR/releases/tag/v1.2.2). Les SHA-256 des ZIP common et lod1 concordent avec le manifeste. Le LICENSE.txt extrait de chacun correspond octet pour octet au [texte embarqué](../docs/licenses/MHR-Apache-2.0.txt). | Apache 2.0 autorise l’usage commercial. Corps adapté et déformations signalés dans [Modifications](../docs/licenses/Modifications.txt). Le corps n’a pas été recalculé pendant cette revue. |
| Forme de référence | [OxyBrush à la révision contrôlée](https://github.com/crisprintsstuff/OxyBrush/tree/a361351c9cedbfcfe9e72c628f912004ac772717) identifie les bases humaines Blender Studio sous CC0 1.0. Le fichier human_male.oxb a exactement le SHA-256 de [la fiche du skieur](../docs/SKIEUR.md), eb14e9b7cded61ddb6e310354f46235906f77b3199753423cd4267227e14020a. | Exploitation commerciale permise par la déclaration CC0 du fournisseur intermédiaire. Page Blender inaccessible pendant cette revue. La référence sert à ajuster le corps, sans livraison du fichier OXB. |
| Personnes et gestes | [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/LICENSE.md). Texte MIT identique après l’en-tête du projet. Les personnages sources et gestes sont répertoriés dans [Personnes](../docs/PERSONNES.md). | Garder le copyright et la permission MIT. Les vêtements et les décors créés dans le projet relèvent de la titularité interne. |
| Six textures | [Poly Haven](https://polyhaven.com/license) autorise les actifs sous CC0. Les fiches [Snow 02](https://api.polyhaven.com/info/snow_02) et [Rock Face 03](https://api.polyhaven.com/info/rock_face_03) confirment les auteurs cités. | Crédits conservés. Images seules, sans redistribution du site. Les six empreintes sont imposées au build. |
| Polices et moteur | Comparaison binaire avec node_modules pour PlayCanvas 2.24.1, Barlow et Barlow Condensed 5.3.0. | MIT et OFL 1.1 accompagnent les fichiers. L’amorçage Vite est couvert par le texte MIT de Vite 8.3.8. |

## Alpine Snow Village · navigateur uniquement

Le [manifeste de l’éditeur](https://3dassets.dev/api/v1/packs/alpine-snow-village) déclare chacun des neuf modèles publié, généré avec Claude Fable 5.1, sous CC0 1.0, sans attribution imposée. L’identifiant, l’URL CDN v1 et le poids concordent avec les fichiers importés. Auteur individuel non indiqué. Les [conditions](https://3dassets.dev/license) réservent les droits de marque et de la personnalité. Les empreintes locales figurent dans l’inventaire.

| Fiche de l’éditeur | Fichier dans public/assets/alpine | ID | Octets |
|---|---|---|---|
| [Chalet Evergreen (Alpine Snow Village)](https://3dassets.dev/assets/alpine-snow-village-chalet-evergreen-a86828b8) | chalet.glb | 19780 | 475236 |
| [Mountain Guesthouse (Alpine Snow Village)](https://3dassets.dev/assets/alpine-snow-village-mountain-guesthouse-e73afadb) | guesthouse.glb | 19785 | 525020 |
| [Grand Alpine Fir (Alpine Snow Village)](https://3dassets.dev/assets/alpine-snow-village-grand-alpine-fir-847a3d2a) | fir.glb | 19789 | 147864 |
| [Windswept Mountain Pine (Alpine Snow Village)](https://3dassets.dev/assets/alpine-snow-village-windswept-mountain-pine-e7302601) | pine.glb | 19786 | 47536 |
| [Snowy Fir Sapling (Alpine Snow Village)](https://3dassets.dev/assets/alpine-snow-village-snowy-fir-sapling-5ab231ab) | sapling.glb | 19788 | 19872 |
| [Deep Snow Boulder (Alpine Snow Village)](https://3dassets.dev/assets/alpine-snow-village-deep-snow-boulder-93cd8fff) | boulder.glb | 19791 | 15768 |
| [Snowy Rock Outcrop (Alpine Snow Village)](https://3dassets.dev/assets/alpine-snow-village-snowy-rock-outcrop-29450a59) | outcrop.glb | 19793 | 26308 |
| [Glacial Blue Rock (Alpine Snow Village)](https://3dassets.dev/assets/alpine-snow-village-glacial-blue-rock-5c0ca084) | glacial-rock.glb | 19792 | 12752 |
| [Mountain Wayfinding Post (Alpine Snow Village)](https://3dassets.dev/assets/alpine-snow-village-mountain-wayfinding-post-45a584f0) | wayfinding.glb | 19808 | 18304 |

## Sons, musique et références non distribuées

Les [conditions ElevenLabs](https://elevenlabs.io/docs/help-center/legal/can-i-publish-the-content-i-generate-on-the-platform) excluent l’usage commercial des générations sur un compte gratuit. Une formule payante peut ouvrir des droits sous réserve du produit utilisé, des conditions à la date de génération et des exclusions bêta. Un abonnement souscrit plus tard ne justifie pas une génération ancienne. Aucune preuve de la formule applicable aux trois MP3 n’a été établie. Les WAV créés selon les enveloppes du ZIP d’origine restent eux aussi hors des paquets PC. Le moteur de son temps réel produit les impacts, le retour du piquet, le vent et les carres. Aucune musique n’est livrée sur PC. Ne pas réutiliser les anciens enregistrements dans une publicité, une vidéo de boutique ou une démo promotionnelle.

Les GLB de référence AssetSmith, atlas anatomiques historiques, captures et vidéos archivées ne sont pas distribués. Conserver cette séparation. Vérifier les droits de diffusion gratuite du site existant indépendamment du contrôle PC.

## Cartographie

| Couche | Source vérifiée | Application |
|---|---|---|
| Autriche, altitude 10 m | [Mapzen, DGM Österreich](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) cite CC BY 3.0 Autriche. | La grille Planai à 5 m, son exporteur et les avis créditent cette version et le rééchantillonnage. La licence 4.0 des couches Mapterhorn concerne une autre distribution. |
| Suisse | [Conditions](https://www.swisstopo.admin.ch/fr/conditions-utilisation-geodonnees-et-geoservices-gratuit) autorisant explicitement transformation, distribution et commerce. [Mentions dans les jeux vidéo](https://www.swisstopo.admin.ch/fr/source-ogd-swisstopo). | © swisstopo figure au générique et dans le dossier terrain. |
| Vénétie | [Conditions régionales](https://idt2.regione.veneto.it/condizioni_utilizzo_geoportale/), [DTM](https://idt2.regione.veneto.it/nuovo-dtm-derivato-da-dati-lidar/), [IODL 2.0](https://www.dati.gov.it/content/italian-open-data-license-v20). | Mention régionale reprise à l’identique. Dalles et mosaïque préservées. |
| Occupation et images | [ESA WorldCover v200](https://doi.org/10.5281/zenodo.7254221) et [autorisation de la Commission européenne](https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice). | CC BY 4.0 sur WorldCover. Reproduction, adaptation et diffusion des données Sentinel autorisées sous conditions. Mentions de modification et années conservées. |
| Panoramas | [Catalogue Mapterhorn](https://download.mapterhorn.com/attribution.json) et copies des licences at1, at10, atsalzburg, atoberoesterreich, itbozen et ittrentino. [Citation INGV](https://tinitaly.pi.ingv.it/Download_Area1_1.html). | Les six PDF confirment respectivement CC BY 4.0 pour les quatre couches autrichiennes, CC0 pour Bolzano et CC BY 2.5 **Italie** pour Trento. Citation Tarquini et al. et DOI ajoutés. Le catalogue courant ne prouve pas le contenu exact des tuiles utilisées à l’époque. |
| Axes, maisons et routes | [Overture](https://docs.overturemaps.org/attribution/) classe base, buildings et transportation sous ODbL. [OSMF](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines#Computer_games_and_simulations) accepte les crédits dans les jeux. | Générique, droits et avis complets, bases dérivées et méthode en clair. Vérifier la disponibilité des éditions historiques et le périmètre des données incorporées aux panoramas. |

Les mesures de partage suivent les [articles 4.2 à 4.7](https://opendatacommons.org/licenses/odbl/1-0/). Le dossier open-data fournit directement aux destinataires, sans connexion ou paiement supplémentaire, les axes et bâtiments distribués, avec projection, unités et origine. La transformation des routes est incluse en Python. Les autres entrées du relief et le logiciel conservent leurs conditions propres. La démo ne contient que les données de Planai. Le contrôle compare chaque fiche au lecteur binaire réel. Les axes recalculés par le compagnon Python et leurs origines correspondent aux outils de production sur les quatre sites. La reconstruction depuis les archives distantes Overture n’a pas été refaite. Conserver la copie exploitable et la méthode avec chaque version, y compris si un distributeur ajoute un conditionnement.

## Exécutable et installateur

- La [révision Electron](https://github.com/electron/electron/blob/v45.8.2/DEPS) pointe vers Node 24.24.0 et Chromium 156.0.8078.159. Les avis Electron, Node et Chromium sont conservés. Le texte Node inclut les licences de ses composants.
- La [configuration standard](https://github.com/electron/electron/blob/v45.8.2/build/args/all.gn) active les codecs propriétaires. La [variante FFmpeg](https://github.com/electron/electron/blob/v45.8.2/build/args/ffmpeg.gn) publiée à part les désactive. Les deux bibliothèques utilisées correspondent aux archives x64 des sommes officielles. La bibliothèque partagée reste remplaçable.
- Le [verrou](../desktop/ffmpeg.json) identifie la révision indiquée dans [Chromium DEPS](https://github.com/chromium/chromium/blob/156.0.8078.159/DEPS), les paramètres et les neuf correctifs ordonnés. Tous ont été appliqués sans erreur à une copie de contrôle du source. Sources, correctifs, paramètres, [instructions](../docs/licenses/Distribution-PC.txt) et texte LGPL 2.1 livrés avec le programme. Compilation de FFmpeg depuis ces sources non reproduite et absence de brevet tiers non garantie.
- [NSIS 3.11](https://github.com/kichik/nsis/blob/v311/COPYING) autorise l’usage commercial du stub et de la compression zlib sélectionnée explicitement. Les autres modules de compression ne sont pas sélectionnés. Revoir la notice si l’outil change.

## Logiciel et créations internes

Les conditions [OpenAI](https://openai.com/policies/eu-terms-of-use/), [Anthropic grand public](https://www.anthropic.com/legal/consumer-terms) et [Anthropic professionnelles](https://www.anthropic.com/legal/commercial-terms) décrivent des droits sur les sorties dans les limites du droit applicable et du contrat. Elles ne prouvent ni le titulaire du compte qui a réalisé une contribution, ni les droits sur les fichiers fournis en entrée, ni l’exclusivité. L’historique Git contient aussi des commits sans compte rattaché. Il faut relier les contributions au titulaire et documenter uniquement les cessions effectivement nécessaires. Ne jamais déposer factures, coordonnées, extraits de compte ou signatures dans ce dépôt public.
