import "@fontsource/barlow/latin-400.css";
import "@fontsource/barlow/latin-500.css";
import "@fontsource/barlow/latin-600.css";
import "@fontsource/barlow/latin-700.css";
import "@fontsource/barlow-condensed/latin-500.css";
import "@fontsource/barlow-condensed/latin-600.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource/barlow-condensed/latin-700-italic.css";
import "./ui/style.css";
import "./ui/lobby.css";
import "./ui/records.css";
import { currentRecordKey, hasRecording } from "./game/storage";
import { readRecords } from "./game/records";
import { formatTime } from "./game/timing";
import { GAME_PACES, normalizeGamePace } from "./game/game-pace";
import { showRecords, type Rankings } from "./ui/records";
import { readSettings, writeSettings } from "./game/settings";
import { ASSIST_LEVELS, normalizeAssistLevel, assistLabel } from "./game/assist-level";
import type { Discipline, Quality, Weather } from "./game/types";
import { SETUP_RANGES, FIS_MINIMUM, defaultSetup, normalizeSetup, isStockSetup, equipmentWithSetup, type SkiSetup } from "./game/ski-setup";

const params = new URLSearchParams(location.search);
/** Lobby facts only: the lobby never loads terrain or WebGL. Lengths and drops
 * are the horizontal projections and drops of COURSES in src/game/course.ts. */
const courses = [
  { id:"SL", title:"Slalom", place:"Schladming", country:"AUT", piste:"Planai", tag:"TECHNIQUE", desc:"Enchaînez les changements de carres, les portes serrées et les combinaisons.", ski:"165 cm", radius:"12,5 m", length:"466 m", drop:"214 m", color:"#f2a93b" },
  { id:"GS", title:"Géant", place:"Adelboden", country:"SUI", piste:"Chuenisbärgli", tag:"PRÉCISION", desc:"Maîtrisez la pression et les grandes courbes sur un relief exigeant.", ski:"193 cm", radius:"30 m", length:"1 225 m", drop:"420 m", color:"#5ec2f0" },
  { id:"SG", title:"Super-G", place:"Cortina d’Ampezzo", country:"ITA", piste:"Olympia delle Tofane", tag:"VITESSE", desc:"Anticipez les compressions, les sauts et les trajectoires à haute vitesse.", ski:"212 cm", radius:"46 m", length:"2 105 m", drop:"635 m", color:"#ff6a45" },
  { id:"DH", title:"Descente", place:"Wengen", country:"SUI", piste:"Lauberhorn", tag:"ENGAGEMENT", desc:"Cherchez la vitesse et la stabilité sur les longues sections de glisse.", ski:"218 cm", radius:"50 m", length:"1 777 m", drop:"527 m", color:"#9fd37a" },
] as const;
type CourseCard = (typeof courses)[number];
const validDiscipline = (id: string | null): id is Discipline => courses.some(c=>c.id===id);
const TIPS = [
  "Regardez deux portes à l’avance : la ligne se prépare avant la porte, pas dedans.",
  "En Super-G, un virage carvé conserve la vitesse ; un dérapage la détruit.",
  "Relâchez le schuss avant une compression pour garder les skis au contact de la neige.",
  "Un effleurement de piquet est permis : seule la porte manquée disqualifie.",
  "Appuyez sur C pour changer de caméra, et sur G pour afficher la trajectoire.",
  "L’assistance au pilotage se règle dans Paramètres ; ses chronos restent hors records.",
];
const esc = (s:string) => s.replace(/[&<>"']/g,c=>(({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"} as Record<string,string>)[c] ?? c));

// Explicit deep links and developer inspection routes keep their original behavior.
if (validDiscipline(params.get("discipline")) || ["terrain","anatomie","quality"].some(k=>params.has(k))) {
  const id=params.get("discipline");
  const card=courses.find(c=>c.id===(validDiscipline(id)?id:"SG"))!;
  const event=document.querySelector("#loading-event");
  if(event) event.textContent=`${card.title} · ${card.place} · ${card.piste}`;
  const text=document.querySelector("#loading-text");
  if(text) text.textContent=params.get("launch")==="training"?"Préparation de l’entraînement…":"Préparation de la piste…";
  const tip=document.querySelector("#loading-tip");
  if(tip) tip.innerHTML=`<b>CONSEIL</b>${esc(TIPS[Math.floor(Math.random()*TIPS.length)])}`;
  void import("./main");
} else {
  lobby();
}

/** Read each large save once. Keep only the times, not its ghost frames. */
function profile() {
  let best = { name: "Athlète", xp: 0, completed: 0 };
  const rankings: Rankings = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith("alpine-ski-pro:")) continue;
      let d;
      try { d = JSON.parse(localStorage.getItem(key) ?? "null"); }
      catch { continue; } // A corrupted archive must not hide another discipline.
      if (d && Number.isFinite(d.xp) && d.xp >= best.xp) {
        best = {
          name: typeof d.name === "string" && d.name.trim() ? d.name.slice(0, 32) : best.name,
          xp: Math.max(0, d.xp),
          completed: Number.isFinite(d.completed) ? d.completed : 0,
        };
      }
      const event = courses.find(c => key === currentRecordKey(c.id));
      if (event) {
        const runs = readRecords(d?.records?.[event.id], event.id);
        rankings[event.id] = { runs, hasReplay: hasRecording(d?.ghosts?.[event.id], runs[0]) };
      }
    }
  } catch { /* Storage is unavailable. The lobby still works. */ }
  return { ...best, level: Math.floor(best.xp / 500) + 1, rankings };
}

function lobby() {
  const root = document.querySelector<HTMLElement>("#app")!;
  const settings = readSettings();
  let selected: CourseCard | undefined;
  let view = "race";
  let gearDiscipline: Discipline = "SG";
  const gearDraft: Partial<Record<Discipline, SkiSetup>> = {};
  const beforeImport: Partial<Record<Discipline, SkiSetup>> = {};
  const BENCH_KMH: Record<Discipline, readonly number[]> = {SL:[30,40,50],GS:[45,60,75],SG:[65,85,105],DH:[75,100,120]};
  const num=(v:number,digits=0)=>v.toLocaleString("fr-FR",{minimumFractionDigits:digits,maximumFractionDigits:digits});
  const setupValue=(k:keyof SkiSetup,v:number)=>k==="length"?`${Math.round(v*100)} cm`:k==="radius"?`${num(v,1)} m`:k==="flex"?`${Math.round(v)} %`:`${num(v,1)}°`;
  const skiName=(d:Discipline,s:SkiSetup)=>`${{SL:"Precision",GS:"Giant",SG:"Super-G",DH:"Downhill"}[d]} ${Math.round(s.length*100)}`;
  const specList=(d:Discipline,s:SkiSetup)=>{const b=defaultSetup(d);return (["length","radius","flex","edgeAngle"] as const).map(k=>`<div class="${Math.abs(s[k]-b[k])>1e-9?"changed":""}"><dt>${{length:"Longueur",radius:"Rayon",flex:"Flex",edgeAngle:"Carre"}[k]}</dt><dd>${setupValue(k,s[k])}</dd></div>`).join("");};
  const stockBench: Partial<Record<Discipline, {g:number;radius:number}[]>> = {};
  let benchTimer = 0, benchRun = 0;
  function scheduleBench(d:Discipline, setup:SkiSetup, delay=350){
    clearTimeout(benchTimer);
    const run=++benchRun;
    benchTimer=window.setTimeout(async()=>{
      const [{benchSetup},{EQUIPMENT}]=await Promise.all([import("./game/setup-bench"),import("./game/course")]);
      if(run!==benchRun) return;
      const stock=stockBench[d]??=benchSetup(d,EQUIPMENT[d]);
      const mine=benchSetup(d,equipmentWithSetup(EQUIPMENT[d],setup));
      const body=document.querySelector("#asp-bench");
      if(run!==benchRun||!body||gearDiscipline!==d||view!=="gear") return;
      body.innerHTML=BENCH_KMH[d].map((k,i)=>{const diff=mine[i].g-stock[i].g;return `<tr><th scope="row">${k} km/h</th><td>${num(stock[i].g,2)} g<small>R ${num(stock[i].radius,1)} m</small></td><td class="${diff>.005?"up":diff<-.005?"down":""}">${num(mine[i].g,2)} g<small>R ${num(mine[i].radius,1)} m</small></td></tr>`;}).join("");
    },delay);
  }
  let me = profile();
  const profileBadge = () => `<span class="asp-level"><small>NIV</small>${me.level}</span><span class="asp-who"><b>${esc(me.name)}</b><small>${me.xp} XP · ${me.completed} course${me.completed > 1 ? "s" : ""}</small><i style="--xp:${((me.xp%500)/500).toFixed(3)}"></i></span>`;
  // Back from a race, a restored tab may still hold the previous ranking.
  window.addEventListener("pageshow", e => {
    if (e.persisted) {
      me = profile();
      root.querySelector(".asp-profile")!.innerHTML = profileBadge();
      if (view === "race" || view === "records") render();
    }
  });
  root.classList.add("asp-lobby");
  document.querySelector<HTMLElement>("#game")!.hidden=true;
  document.querySelector("#loading")?.remove();
  const views:[string,string,string][]=[["race","Jouer","Course et entraînement"],["gear","Équipement","Skis et combinaison"],["records","Records","Vos meilleurs temps"],["settings","Paramètres","Graphismes et aides"],["help","Commandes","Clavier et manette"]];
  root.innerHTML = `
  <div class="asp-scene" aria-hidden="true">
    <div class="asp-sky"></div>
    <svg class="asp-mountains" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="asp-far" x2="0" y2="1"><stop stop-color="#b9cfdc"/><stop offset="1" stop-color="#4f6a80"/></linearGradient>
        <linearGradient id="asp-near" x2=".35" y2="1"><stop stop-color="#f3f7f9"/><stop offset=".55" stop-color="#a9bccb"/><stop offset="1" stop-color="#3f5a70"/></linearGradient>
        <linearGradient id="asp-rock" x2=".7" y2="1"><stop stop-color="#5b6f80"/><stop offset="1" stop-color="#1c3043"/></linearGradient>
        <linearGradient id="asp-slope" x2="0" y2="1"><stop stop-color="#dfe9ef"/><stop offset=".5" stop-color="#9fb4c3"/><stop offset="1" stop-color="#1a2d3f"/></linearGradient>
        <filter id="asp-grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .55  0 0 0 0 .6  0 0 0 .08 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>
        <filter id="asp-soft"><feGaussianBlur stdDeviation="2.4"/></filter>
      </defs>
      <path filter="url(#asp-soft)" fill="url(#asp-far)" opacity=".8" d="M0 470 70 420 120 438 190 330 236 360 300 250 352 300 395 268 470 352 540 300 610 372 690 286 748 330 820 210 870 248 930 222 1010 318 1080 288 1160 346 1240 262 1310 300 1395 226 1470 318 1600 300V900H0Z"/>
      <path fill="url(#asp-near)" d="M0 640 120 520 170 536 260 420 300 446 372 330 420 372 470 340 560 470 620 430 700 520 780 440 850 360 900 300 960 240 1000 282 1040 252 1120 360 1180 330 1260 420 1330 380 1410 452 1490 400 1600 470V900H0Z"/>
      <path fill="url(#asp-rock)" opacity=".85" d="m372 330 48 42 50-32 34 66-52-24-26 58-30-70-36 96-40-36zM960 240l40 42 40-30 80 108-70-46-20 76-36-80-28 30-22-62-40 110-60 38zM1260 420l70-40 80 72-62-22-30 44-36-40z"/>
      <path fill="url(#asp-slope)" d="M0 720Q260 600 560 690T1120 650Q1360 590 1600 680V900H0Z"/>
      <rect width="1600" height="900" filter="url(#asp-grain)" fill="#fff"/>
    </svg>
    <div class="asp-mist"></div><div class="asp-shade"></div>
  </div>
  <div class="asp-shell">
    <header class="asp-header"><a href="./" class="asp-logo" aria-label="Accueil"><span class="asp-mark" aria-hidden="true"></span><span>ALPINE <b>SKI PRO</b><small>ALPINE RACING SIMULATION</small></span></a>
      <div class="asp-profile" title="Profil local">${profileBadge()}</div>
    </header>
    <div class="asp-body">
      <nav class="asp-nav" aria-label="Menu principal">${views.map(([id,name,sub],i)=>`<button data-view="${id}" aria-label="${name}" aria-pressed="${id===view}"><span class="asp-nav-n" aria-hidden="true">0${i+1}</span><span class="asp-nav-t" aria-hidden="true">${name}<small>${sub}</small></span></button>`).join("")}</nav>
      <main class="asp-main" id="asp-content"></main>
    </div>
    <footer class="asp-footer"><span class="asp-keys" id="asp-keys"></span><span>SIMULATION ALPINE · 4 DISCIPLINES · PROGRESSION LOCALE</span></footer>
  </div>`;
  const content = root.querySelector<HTMLElement>("#asp-content")!;
  const keys = root.querySelector<HTMLElement>("#asp-keys")!;
  function launch(mode:"race"|"training"|"record", id = selected?.id) {
    if(!id) return;
    const url=new URL(location.href);
    url.searchParams.set("discipline",id);
    url.searchParams.set("launch",mode);
    if (id === "SG") url.searchParams.set("terrain", "veneto");
    location.assign(url.toString());
  }
  function open(next:string, equipment = selected?.id) {
    if (next === "gear" && equipment && view !== "gear") gearDiscipline = equipment;
    view=next;
    root.querySelectorAll<HTMLButtonElement>("[data-view]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.view===view)));
    render();
  }
  function select(card:CourseCard|undefined, focus=true) {
    selected=card;
    render();
    if(focus) content.querySelector<HTMLButtonElement>('[data-course="'+selected?.id+'"]')?.focus({preventScroll:true});
  }
  const gate=(id:string)=>id==="SL"
    ? '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 4v34" stroke="currentColor" stroke-width="3"/><path d="M14 38h12" stroke="currentColor" stroke-width="2" opacity=".5"/></svg>'
    : '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M8 4v34M32 4v34" stroke="currentColor" stroke-width="2.4"/><path d="M8 7h24v14H8z" fill="currentColor"/></svg>';
  function render() {
    keys.innerHTML=view==="race"
      ? "<kbd>←</kbd><kbd>→</kbd> Choisir &nbsp; <kbd>Entrée</kbd> Course &nbsp; <kbd>T</kbd> Entraînement"
      : "<kbd>Échap</kbd> Retour";
    if(view==="race") {
      content.innerHTML=`<section class="asp-event">
      <div class="asp-heading"><div><div class="asp-kicker">CIRCUIT ALPIN · SAISON 2026</div><h2>Choisissez votre discipline</h2></div><span>4 ÉPREUVES</span></div>
      <div class="asp-cards">${courses.map(c=>{const best=me.rankings[c.id]?.runs[0]?.time;return `<button class="asp-card" data-course="${c.id}" aria-pressed="${selected?.id===c.id}" style="--accent:${c.color}"><span class="asp-card-code" aria-hidden="true">${c.id}</span><span class="asp-card-top"><span>${c.country} · ${c.place}</span><span class="asp-card-tag">${c.tag}</span></span><span class="asp-card-gate">${gate(c.id)}</span><span class="asp-card-name">${c.title}</span><span class="asp-card-place">${c.piste}</span><span class="asp-card-stats"><span><b>${c.length}</b>longueur</span><span><b>${c.drop}</b>dénivelé</span><span><b>${settings.setups?.[c.id] ? Math.round(settings.setups[c.id]!.length * 100) + " cm" : c.ski}</b>ski</span></span><span class="asp-card-best">RECORD <b>${best===undefined?"—":formatTime(best)}</b></span></button>`;}).join("")}</div>
      <section class="asp-selection ${selected?"":"empty"}" aria-live="polite" style="--accent:${selected?.color??"#ff6a45"}"><div class="asp-sel-info"><small>${selected ? selected.country+" · "+selected.place : "AUCUNE ÉPREUVE SÉLECTIONNÉE"}</small><h3>${selected ? selected.title+" · "+selected.piste : "Sélectionnez une épreuve"}</h3><p>${selected?.desc ?? "Choisissez une carte, puis prenez le départ d’une course chronométrée ou d’un entraînement."}</p></div>${selected?`<dl class="asp-sel-facts"><div><dt>Météo</dt><dd>${["Grand beau","Couvert","Neige / brume"][["clear","overcast","snow"].indexOf(settings.weather)]??"—"}</dd></div><div><dt>Assistance</dt><dd>${assistLabel(normalizeAssistLevel(settings.assist))}</dd></div><div><dt>Ski</dt><dd>${settings.setups?.[selected.id]?`${Math.round(settings.setups[selected.id]!.length*100)} cm · R ${num(settings.setups[selected.id]!.radius,1)} m · réglé`:`${selected.ski} · R ${selected.radius}`}</dd></div></dl>`:""}<div class="asp-actions"><button class="asp-primary" id="asp-race" ${selected?"":"disabled"}>COURSE CHRONOMÉTRÉE <span aria-hidden="true">→</span></button><button class="asp-secondary" id="asp-training" ${selected?"":"disabled"}>ENTRAÎNEMENT</button></div></section></section>`;
      content.querySelectorAll<HTMLButtonElement>("[data-course]").forEach(b=>b.onclick=()=>select(courses.find(c=>c.id===b.dataset.course)));
      content.querySelector<HTMLButtonElement>("#asp-race")!.onclick=()=>launch("race");
      content.querySelector<HTMLButtonElement>("#asp-training")!.onclick=()=>launch("training");
    } else if(view==="settings") {
      const toggle=(k:"autoPerformance"|"sound"|"ghost"|"raceLine"|"edges"|"motionBlur",name:string,hint:string)=>`<label class="asp-toggle"><span>${name}<small>${hint}</small></span><input type="checkbox" name="${k}" ${settings[k]!==false?"checked":""}></label>`;
      content.innerHTML=`<div class="asp-page"><div class="asp-kicker">CONFIGURATION</div><h1>Paramètres</h1><p>Réglez le rendu et les aides avant le chargement de la piste.</p><form id="asp-settings" class="asp-form">
      <fieldset><legend>Pilotage</legend><label>Assistance au pilotage<select name="assist">${ASSIST_LEVELS.map(l=>`<option value="${l.id}" ${l.id===normalizeAssistLevel(settings.assist)?"selected":""}>${l.label}</option>`).join("")}</select><small>Intermédiaire conseillé pour apprendre. Chronos assistés hors records simulation.</small></label>
        <label>Rythme de jeu<select name="pace">${GAME_PACES.map(p=>`<option value="${p.id}" ${p.id===settings.pace?"selected":""}>${p.label}</option>`).join("")}</select><small>La vitesse de jeu change. Le chronomètre mesure toujours le temps de course.</small></label>
        <label>Direction<select name="steering"><option value="keys">Clavier</option><option value="mouse" ${settings.steering==="mouse"?"selected":""}>Souris</option></select></label>
        ${toggle("raceLine","Trajectoire assistée","Ligne pointillée en course (touche G)")}${toggle("edges","Télémétrie des carres","Angle de carre et images par seconde")}</fieldset>
      <fieldset><legend>Graphismes</legend><label>Qualité graphique<select name="quality">${["low","medium","high","ultra"].map((q,i)=>`<option value="${q}" ${settings.quality===q?"selected":""}>${["Faible","Moyenne","Élevée","Ultra"][i]}</option>`).join("")}</select></label>${toggle("autoPerformance","Fluidité automatique","Résolution et ombres ajustées si nécessaire")}${toggle("motionBlur","Flou de vitesse","Bordure de l’écran seulement, centre toujours net")}</fieldset>
      <fieldset><legend>Course et audio</legend><label>Météo<select name="weather">${["clear","overcast","snow"].map((q,i)=>`<option value="${q}" ${settings.weather===q?"selected":""}>${["Grand beau","Couvert","Neige / brume"][i]}</option>`).join("")}</select></label>${toggle("ghost","Fantôme personnel","Votre meilleure descente en transparence")}${toggle("sound","Ambiance sonore","Public, carres, piquets et vent")}</fieldset>
      <div class="asp-form-actions"><button class="asp-primary" type="submit">ENREGISTRER</button><p id="asp-save" role="status"></p></div></form></div>`;
      const form=content.querySelector<HTMLFormElement>("form")!;
      form.onsubmit=e=>{e.preventDefault();const data=new FormData(form);settings.assist=normalizeAssistLevel(data.get("assist"));
        settings.pace = normalizeGamePace(data.get("pace"));
        settings.steering = data.get("steering") === "mouse" ? "mouse" : "keys";
        settings.quality=data.get("quality") as Quality;settings.weather=data.get("weather") as Weather;for(const k of ["autoPerformance","sound","ghost","raceLine","edges","motionBlur"] as const)settings[k]=data.has(k);content.querySelector("#asp-save")!.textContent=writeSettings(settings)?"Préférences enregistrées.":"Stockage indisponible : les préférences ne seront pas conservées.";};
    } else if(view==="gear") {
      const d=gearDiscipline, card=courses.find(c=>c.id===d)!, r=SETUP_RANGES[d], fis=FIS_MINIMUM[d];
      const draft=gearDraft[d]??=settings.setups?.[d]?{...settings.setups[d]!}:defaultSetup(d);
      const row=(k:keyof SkiSetup,name:string,hint:string)=>`<label class="asp-set"><span>${name}<small>${hint}</small></span><output id="asp-out-${k}">${setupValue(k,draft[k])}</output><input type="range" name="${k}" aria-label="${name}" min="${r[k][0]}" max="${r[k][1]}" step="${r[k][2]}" value="${draft[k]}" aria-valuetext="${setupValue(k,draft[k])}"><i>${setupValue(k,r[k][0])}</i><i>${setupValue(k,r[k][1])}</i></label>`;
      content.innerHTML=`<div class="asp-page asp-workshop"><div class="asp-kicker">ATELIER COURSE</div><h1>Équipement</h1><p>Réglez les skis de chaque discipline dans les limites du règlement FIS. Chaque réglage agit sur la physique du skieur ; le banc d’essai mesure son effet.</p>
      <div class="asp-tabs" role="tablist" aria-label="Discipline">${courses.map(c=>`<button role="tab" aria-selected="${c.id===d}" data-gear="${c.id}" style="--accent:${c.color}"><b>${c.id}</b>${c.title}</button>`).join("")}</div>
      <div class="asp-shop" style="--accent:${card.color}">
        <section class="asp-spec" aria-label="Fiche technique"><small>RACE SERIES · ${d}</small><h2 id="asp-ski-name">${skiName(d,draft)}</h2><span class="asp-ski" aria-hidden="true"></span>
          <dl id="asp-spec-list">${specList(d,draft)}</dl>
          <h3>Banc d’essai · virage à fond</h3>
          <table class="asp-bench"><thead><tr><th scope="col">Vitesse</th><th scope="col">Série</th><th scope="col">Réglage</th></tr></thead><tbody id="asp-bench">${BENCH_KMH[d].map(k=>`<tr><th scope="row">${k} km/h</th><td>…</td><td>…</td></tr>`).join("")}</tbody></table>
          <p class="asp-note">Accélération latérale et rayon tenus sur neige plane, vitesse constante, mesurés sur la physique du jeu.</p></section>
        <form class="asp-sheet" id="asp-setup"><header><span>Fiche de réglages · ${card.title}</span><button type="button" class="asp-link" id="asp-stock">Revenir à la série</button></header>
          <fieldset><legend>Skis</legend>${row("length","Longueur",`Minimum FIS ${Math.round(fis.length*100)} cm`)}${row("radius","Rayon de cote",fis.radius?`Minimum FIS ${fis.radius} m`:"Pas de minimum FIS en slalom")}${row("flex","Rigidité en flexion","Plus dur : plus stable, moins vif")}</fieldset>
          <fieldset><legend>Affûtage</legend>${row("edgeAngle","Angle de carre","86° mord la glace, 88° relâche plus facilement")}</fieldset>
          <footer><button class="asp-primary" type="submit">ENREGISTRER LE RÉGLAGE</button>
          ${beforeImport[d] ? '<button type="button" class="asp-link" id="asp-undo-import">Annuler la copie</button>' : ""}
          <span role="status" id="asp-setup-status">${settings.setups?.[d]?"Réglage personnel actif.":"Ski de série."}</span></footer></form>
      </div>
      <h2 class="asp-subtitle">Combinaison</h2><div class="asp-swatches">${["#b71d38","#1688b0","#e2c95e","#e9f0ec"].map((color,i)=>`<button aria-label="${["Rouge","Bleue","Jaune","Blanche"][i]}" aria-pressed="${settings.suit===color}" data-suit="${color}" style="--suit:${color}"><i></i><span aria-hidden="true">${["Rouge","Bleue","Jaune","Blanche"][i]}</span></button>`).join("")}</div><p role="status" id="asp-save"></p></div>`;
      content.querySelectorAll<HTMLButtonElement>("[data-suit]").forEach(b=>b.onclick=()=>{settings.suit=b.dataset.suit!;const ok=writeSettings(settings);render();content.querySelector("#asp-save")!.textContent=ok?"Combinaison enregistrée.":"Impossible d’enregistrer la combinaison.";content.querySelector<HTMLButtonElement>('[data-suit="'+settings.suit+'"]')?.focus();});
      content.querySelectorAll<HTMLButtonElement>("[data-gear]").forEach(b=>b.onclick=()=>{gearDiscipline=b.dataset.gear as Discipline;render();content.querySelector<HTMLButtonElement>(`[data-gear="${gearDiscipline}"]`)?.focus();});
      const form=content.querySelector<HTMLFormElement>("#asp-setup")!, status=content.querySelector("#asp-setup-status")!;
      const active = settings.setups?.[d] ?? defaultSetup(d);
      if ((Object.keys(active) as (keyof SkiSetup)[]).some(k => draft[k] !== active[k])) {
        status.textContent = "Réglage modifié, non enregistré.";
        status.classList.add("pending");
      }
      content.querySelector("#asp-undo-import")?.addEventListener("click", () => {
        gearDraft[d] = beforeImport[d];
        delete beforeImport[d];
        render();
        content.querySelector<HTMLInputElement>('[name="length"]')?.focus();
      });
      const refresh=()=>{content.querySelector("#asp-ski-name")!.textContent=skiName(d,draft);content.querySelector("#asp-spec-list")!.innerHTML=specList(d,draft);scheduleBench(d,draft);};
      form.oninput=e=>{const input=e.target as HTMLInputElement, k=input.name as keyof SkiSetup;if(!(k in draft))return;draft[k]=+input.value;const text=setupValue(k,draft[k]);content.querySelector(`#asp-out-${k}`)!.textContent=text;input.setAttribute("aria-valuetext",text);status.textContent="Réglage modifié, non enregistré.";status.classList.add("pending");refresh();};
      function saveSki(setup: SkiSetup) {
        const setups = { ...settings.setups };
        if (isStockSetup(d, setup)) delete setups[d];
        else setups[d] = setup;
        if (!writeSettings({ ...settings, setups })) {
          status.classList.add("pending");
          status.textContent = "Stockage indisponible. Le réglage n’a pas été enregistré.";
          return false;
        }
        settings.setups = setups;
        delete beforeImport[d];
        return true;
      }
      content.querySelector<HTMLButtonElement>("#asp-stock")!.onclick = () => {
        const stock = defaultSetup(d);
        if (!saveSki(stock)) return;
        gearDraft[d] = stock;
        render();
        content.querySelector("#asp-setup-status")!.textContent = "Ski de série rétabli.";
        content.querySelector<HTMLButtonElement>("#asp-stock")!.focus();
      };
      form.onsubmit = e => {
        e.preventDefault();
        if (!saveSki(normalizeSetup(d, draft))) return;
        content.querySelector("#asp-undo-import")?.remove();
        status.classList.remove("pending");
        status.textContent = settings.setups?.[d]
          ? "Réglage enregistré pour la prochaine course." : "Ski de série enregistré.";
      };
      scheduleBench(d,draft,0);
    } else if(view==="records") {
      showRecords(content, courses, me.rankings, selected?.id, (id, setup) => {
        beforeImport[id] ??= gearDraft[id] ?? settings.setups?.[id] ?? defaultSetup(id);
        gearDraft[id] = setup;
        open("gear", id);
        content.querySelector<HTMLButtonElement>(`[data-gear="${id}"]`)?.focus();
      }, id => launch("record", id));
    } else {
      const group=(title:string,list:[string,string][])=>`<section><h2 class="asp-subtitle">${title}</h2><div class="asp-records asp-keymap">${list.map(([k,v])=>`<div><span>${v}</span><strong>${k.split(" / ").map(x=>`<kbd>${x}</kbd>`).join("")}</strong></div>`).join("")}</div></section>`;
      content.innerHTML=`<div class="asp-page"><div class="asp-kicker">GUIDE DE PILOTAGE</div><h1>Commandes</h1><div class="asp-keygroups">${group("En course",[["A / D","Changer de direction"],["W","Schuss"],["S","Freiner"],["S / PUIS A OU D","Slalom : ralentir en tournant"],["A OU D / PUIS S","Slalom : pivoter les skis"],["ESPACE","Impulsion"]])}${group("Caméra et aides",[["C","Changer de caméra"],["G","Afficher / masquer la trajectoire"],["R","Recommencer"],["ÉCHAP","Pause"]])}${group("Manette",[["STICK G / CROIX","Direction"],["RT / ↑","Schuss"],["LT / ↓","Freiner"],["A","Impulsion"],["Y","Caméra"],["START","Pause"],["BACK","Recommencer"]])}</div></div>`;
    }
  }
  root.querySelectorAll<HTMLButtonElement>("[data-view]").forEach(b=>b.onclick=()=>open(b.dataset.view!));
  // Console-style navigation: arrows choose an event, Enter starts, T trains, Escape goes back.
  document.addEventListener("keydown",e=>{
    const target=e.target as HTMLElement;
    if(e.key==="Escape"&&view!=="race"){open("race");root.querySelector<HTMLButtonElement>('[data-view="race"]')?.focus();return;}
    if(view!=="race" || target.closest("select,input,textarea")) return;
    const index=courses.findIndex(c=>c.id===selected?.id);
    if(e.key==="ArrowRight"||e.key==="ArrowLeft"){
      e.preventDefault();
      const step=e.key==="ArrowRight"?1:-1;
      select(courses[index<0?(step>0?0:courses.length-1):(index+step+courses.length)%courses.length]);
    } else if(/^[1-4]$/.test(e.key)) select(courses[Number(e.key)-1]);
    else if(e.key==="Enter"&&selected&&(!target.closest("button,a")||(target.closest<HTMLElement>("[data-course]")?.dataset.course===selected.id))){e.preventDefault();launch("race");}
    else if((e.key==="t"||e.key==="T")&&selected) launch("training");
  });
  render();
}
