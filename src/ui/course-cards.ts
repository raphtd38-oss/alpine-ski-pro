/** Facts shown in the lobby, which never loads terrain or WebGL. Lengths are
 * skied on the snow along the piste axis, as `remainingOnSnow` measures them on
 * the loaded terrain; tests/course-cards.test.ts keeps the two together. */
export const COURSE_CARDS = [
  { id:"SL", title:"Slalom", place:"Schladming", country:"AUT", piste:"Planai", tag:"TECHNIQUE", desc:"Enchaînez les changements de carres d’une porte à l’autre, sans temps mort.", ski:"165 cm", radius:"12,5 m", length:"565 m", drop:"214 m", color:"#f2a93b" },
  { id:"GS", title:"Géant", place:"Adelboden", country:"SUI", piste:"Chuenisbärgli", tag:"PRÉCISION", desc:"Maîtrisez la pression et les grandes courbes sur un relief exigeant.", ski:"193 cm", radius:"30 m", length:"1 366 m", drop:"420 m", color:"#5ec2f0" },
  { id:"SG", title:"Super-G", place:"Cortina d’Ampezzo", country:"ITA", piste:"Olympia delle Tofane", tag:"VITESSE", desc:"Anticipez les compressions, les sauts et les trajectoires à haute vitesse.", ski:"212 cm", radius:"46 m", length:"2 146 m", drop:"635 m", color:"#ff6a45" },
  { id:"DH", title:"Descente", place:"Wengen", country:"SUI", piste:"Lauberhorn", tag:"ENGAGEMENT", desc:"Cherchez la vitesse et la stabilité sur les longues sections de glisse.", ski:"218 cm", radius:"50 m", length:"2 023 m", drop:"527 m", color:"#9fd37a" },
] as const;
