# Posture de slalomeur (SL) · 19 décembre 2026

> Le dessin du skieur a été refait le 24 décembre 2026 : [SKIEUR.md](SKIEUR.md). `src/game/athlete/posture.ts` sert toujours, `src/render/athlete.ts` a été retiré.

Correctif de rendu ciblé sur le slalom. La physique, les commandes, les chronos
et les autres disciplines ne changent pas : la posture dessinée est calculée à
côté de la mécanique (`src/game/athlete/posture.ts`) et n'agit pas sur elle.

## Cause

Sur un enchaînement SL à 0 % d'assistance, la posture dessinée prenait une
silhouette de schuss sans que W/↑ soit tenu :

- au changement de carre, la jambe d'appui restait presque tendue (genou à 17°
  dessiné) car la mécanique ne la fléchit qu'une fois l'inclinaison retombée ;
  le bassin remontait jusqu'à 0,83 m en début de virage, puis redescendait ;
- derrière ce bassin, l'équilibre sagittal repliait le buste jusqu'à 76°
  (le schuss en dessine 79°) ;
- les avant-bras convergeaient vers l'axe du corps : mains basses et serrées.

## Correctif (SL seulement)

- Jambes : la jambe d'appui est dessinée depuis l'inclinaison que donnent les
  carres et la charge, à longueur L(98°)/cos i, bornée à 22° de flexion (jamais
  verrouillée). Le genou mécanique est gardé quand il est plus fléchi
  (absorption, schuss).
- Buste : flexion dessinée limitée à 45° hors schuss ; si l'équilibre en
  demande plus, le tibia appuie jusqu'à 10° de plus sur la languette.
- Schuss : la part de recherche de vitesse dessinée vaut la part mécanique
  multipliée par un facteur « skis à plat » (carres sous 6°, nulle au-delà de
  18°), filtrée sur 0,25 s. Les mains reviennent devant en 0,3 à 0,8 s.
- Bras (`src/render/athlete.ts`) : garde de slalom ajoutée aux angles
  mécaniques, épaule +22°, coude −40° (depuis le 23 décembre 2026), bras un peu écartés, avant-bras vers l'avant.
  Aucun geste n'est déclenché par les portes ; la réaction mécanique existante
  au contact réel d'un piquet (`poleImpact`) est conservée.

## Mesures (même enchaînement, mêmes entrées, 0 % d'assistance)

Physique identique avant/après sur les 271 + 103 images enregistrées
(position, vitesse, carres, charge, angles mécaniques : écart 0).

| Fenêtre virage gauche → transition → virage droit | Avant | Après |
| --- | --- | --- |
| Hauteur du bassin dessinée (m) | 0,35 à 0,83 | 0,31 à 0,70 |
| Vitesse de montée max du bassin (m/s) | 2,6 | 1,8 |
| Flexion du buste dessinée | 22° à 76° | 22° à 45° |
| Genou d'appui dessiné à la transition | 17° | 27° (puis 90 à 108°) |
| W tenu, skis à plat : flexion du buste | 79° | 79° |

![Avant / après](sl-posture/sl-avant-apres.jpg)
![W tenu : à plat puis en carvant](sl-posture/sl-schuss-w.jpg)
![Retour progressif des mains](sl-posture/sl-retour-mains.jpg)

## Limites

- La hauteur du bassin varie encore avec l'inclinaison (67° au sommet du
  virage) : c'est la géométrie, pas un rebond.
- L'audit anatomique d'une descente SL complète (pilote automatique) échoue
  déjà sur main : 382 dépassements ; 400 avec ce correctif, dans les mêmes
  catégories (jambes, rotations du tronc et de la hanche), aucun sur les bras.
- Les bâtons gardaient leur orientation mécanique et pointaient parfois vers l'avant dans les virages très inclinés.
  Corrigé le 23 décembre 2026 ([BATONS.md](BATONS.md)).
