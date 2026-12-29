import { translator } from "./ui/i18n";
import { graphicsMenu, readGraphics, desktopMenu, controlMenu } from "./ui/preferences";
import { demo, defaultEvent, available, retail } from "./edition";
import licenses from "../commercial/notices.json";
import { priceEUR, storeURL } from "../commercial/config.json";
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
import { defaultSettings, readSettings, writeSettings } from "./game/settings";
import { RECORD_KEYS } from "./game/storage";
import { ASSIST_LEVELS, normalizeAssistLevel, assistLabel } from "./game/assist-level";
import { CIRCUITS, isCircuit, racedCircuit, type Circuit } from "./game/circuits";
import type { Discipline, Weather } from "./game/types";
import { COURSE_CARDS } from "./ui/course-cards";
import { SETUP_RANGES, FIS_MINIMUM, defaultSetup, normalizeSetup, isStockSetup, equipmentWithSetup, type SkiSetup } from "./game/ski-setup";

const params = new URLSearchParams(location.search);
const courses = COURSE_CARDS.filter(c=>available(c.id));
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

function bestTime(id:Discipline){
  try{
    const save=JSON.parse(localStorage.getItem(RECORD_KEYS[id])??"null");
    const times=(Array.isArray(save?.records?.[id])?save.records[id]:[])
      .filter((r:{valid?:boolean;time?:number;course?:string})=>r?.valid===true&&r.course===id&&Number.isFinite(r.time)&&Number(r.time)>0)
      .map((r:{time:number})=>r.time);
    const open:Circuit=isCircuit(save?.circuits?.[id])?save.circuits[id]:0;
    return {best:times.length?Math.min(...times):undefined,count:times.length,name:typeof save?.name==="string"?save.name.slice(0,32):"",open};
  }catch{return {best:undefined,count:0,name:"",open:0 as Circuit};}
}
/** Cut to the hundredth, like the official times of the race (formatTime). */
const clock=(t:number)=>{const cs=Math.floor(t*100+1e-6);return Math.floor(cs/6000)+":"+String(Math.floor(cs/100)%60).padStart(2,"0")+"."+String(cs%100).padStart(2,"0");};
/** Career totals follow the skier between saves: keep the most advanced one. */
function profile(){
  let best={name:"Athlète",xp:0,completed:0};
  try{
    for(let i=0;i<localStorage.length;i++){
      const k=localStorage.key(i);
      if(!k?.startsWith("alpine-ski-pro:")) continue;
      const d=JSON.parse(localStorage.getItem(k)??"null");
      if(d&&Number.isFinite(d.xp)&&d.xp>=best.xp) best={name:typeof d.name==="string"&&d.name.trim()?d.name.slice(0,32):best.name,xp:Math.max(0,d.xp),completed:Number.isFinite(d.completed)?d.completed:0};
    }
  }catch{/* storage unavailable */}
  return {...best,level:Math.floor(best.xp/500)+1};
}

function lobby() {
  const root = document.querySelector<HTMLElement>("#app")!;
  const settings = readSettings();
  const t=translator(settings.language);
  document.documentElement.lang=settings.language??"fr";
  let selected: CourseCard | undefined = demo ? courses[0] : undefined;
  let view = "race";
  let gearDiscipline: Discipline = defaultEvent;
  const gearDraft: Partial<Record<Discipline, SkiSetup>> = {};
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
  const me = profile();
  root.classList.add("asp-lobby");
  document.querySelector<HTMLElement>("#game")!.hidden=true;
  document.querySelector("#loading")?.remove();
  const views:[string,string,string][]=[["race","Jouer","Course et entraînement"],["gear","Équipement","Skis et combinaison"],["records","Records","Vos meilleurs temps"],["settings","Paramètres","Graphismes et aides"],["help","Commandes","Clavier et manette"],["credits","Crédits","Sources et licences"]];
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
      <div class="asp-profile" title="Profil local"><span class="asp-level"><small>NIV</small>${me.level}</span><span class="asp-who"><b>${esc(me.name)}</b><small>${me.xp} XP · ${me.completed} course(s)</small><i style="--xp:${((me.xp%500)/500).toFixed(3)}"></i></span></div>
    </header>
    <div class="asp-body">
      <nav class="asp-nav" aria-label="Menu principal">${views.map(([id,name,sub],i)=>`<button data-view="${id}" aria-label="${t(name)}" aria-pressed="${id===view}"><span class="asp-nav-n" aria-hidden="true">0${i+1}</span><span class="asp-nav-t" aria-hidden="true">${t(name)}<small>${t(sub)}</small></span></button>`).join("")}${window.desktop?`<button id="asp-quit"><span class="asp-nav-n">×</span><span class="asp-nav-t">${t("Quitter")}</span></button>`:""}</nav>
      <main class="asp-main" id="asp-content"></main>
    </div>
    <footer class="asp-footer"><span class="asp-keys" id="asp-keys"></span><span>SIMULATION ALPINE · ${demo?"DÉMO · SL":"4 DISCIPLINES"} · PROGRESSION LOCALE</span></footer>
  </div>`;
  const content = root.querySelector<HTMLElement>("#asp-content")!;
  const quit=root.querySelector<HTMLButtonElement>("#asp-quit");
  if(quit)quit.onclick=()=>void window.desktop?.quit();
  let controls:AbortController|undefined;
  const keys = root.querySelector<HTMLElement>("#asp-keys")!;
  /** The racers to beat load apart: the lobby opens without their times. */
  const rivals=()=>import("./game/rivals");
  const circuitOf=(id:Discipline)=>racedCircuit(bestTime(id).open,settings.circuits?.[id]);
  const circuitChoice=(id:Discipline)=>{
    const {open}=bestTime(id), raced=circuitOf(id);
    return open?`<select id="asp-circuit" aria-label="Circuit">${CIRCUITS.slice(0,open+1).map((c,i)=>`<option value="${i}" ${i===raced?"selected":""}>${c.name}</option>`).join("")}</select>`:CIRCUITS[raced].name;
  };
  /** Best of the racers to beat, in the event selected. */
  function showTarget() {
    if(!selected) return;
    const {id}=selected, circuit=circuitOf(id);
    void rivals().then(({Field})=>{
      const target=content.querySelector("#asp-target");
      if(!target||selected?.id!==id||circuitOf(id)!==circuit) return;
      const {leader}=new Field(id,circuit,settings.weather);
      target.textContent=`${leader.name} ${clock(leader.time)}`;
    });
  }
  function launch(mode:"race"|"training") {
    if(!selected) return;
    const url=new URL(location.href);
    url.searchParams.set("discipline",selected.id);
    url.searchParams.set("launch",mode);
    location.assign(url.toString());
  }
  function open(next:string) {
    if(next==="gear"&&selected&&view!=="gear") gearDiscipline=selected.id;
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
    controls?.abort();
    keys.innerHTML=view==="race"
      ? "<kbd>←</kbd><kbd>→</kbd> Choisir &nbsp; <kbd>Entrée</kbd> Course &nbsp; <kbd>T</kbd> Entraînement"
      : "<kbd>Échap</kbd> Retour";
    if(view==="race") {
      content.innerHTML=`<section class="asp-event">
      <div class="asp-heading"><div><div class="asp-kicker">${t("CIRCUIT ALPIN · SAISON 2026")}</div><h2>${demo?"Schladming · Planai":t("Choisissez votre discipline")}</h2></div><span>${demo?"DÉMO":"4 ÉPREUVES"}</span></div>
      <div class="asp-cards ${demo?"asp-demo":""}">${courses.map(c=>{const r=bestTime(c.id);return `<button class="asp-card" data-course="${c.id}" aria-pressed="${selected?.id===c.id}" style="--accent:${c.color}"><span class="asp-card-code" aria-hidden="true">${c.id}</span><span class="asp-card-top"><span>${c.country} · ${c.place}</span><span class="asp-card-tag">${c.tag}</span></span><span class="asp-card-gate">${gate(c.id)}</span><span class="asp-card-name">${c.title}</span><span class="asp-card-place">${c.piste}</span><span class="asp-card-stats"><span><b>${c.length}</b>longueur</span><span><b>${c.drop}</b>dénivelé</span><span><b>${c.ski}</b>ski</span></span><span class="asp-card-best">RECORD <b>${r.best===undefined?"—":clock(r.best)}</b></span></button>`;}).join("")}
      ${demo?`<aside class="asp-upgrade"><div class="asp-kicker">ÉDITION COMPLÈTE</div><h3>${t("Quatre pistes, quatre disciplines")}</h3>
        <p>Du slalom de Schladming à la descente de Wengen. Découvrez aussi le géant d’Adelboden et le Super-G de Cortina, avec leurs réglages de skis et leurs records.</p>
        <button type="button" class="asp-secondary" id="asp-store" ${storeURL?"":"disabled"}>${t(storeURL?"Boutique":"Boutique à venir")} · ${num(priceEUR,2)} €</button></aside>`:""}</div>
      <section class="asp-selection ${selected?"":"empty"}" aria-live="polite" style="--accent:${selected?.color??"#ff6a45"}"><div class="asp-sel-info"><small>${selected ? selected.country+" · "+selected.place : "AUCUNE ÉPREUVE SÉLECTIONNÉE"}</small><h3>${selected ? selected.title+" · "+selected.piste : "Sélectionnez une épreuve"}</h3><p>${selected?.desc ?? "Choisissez une carte, puis prenez le départ d’une course chronométrée ou d’un entraînement."}</p></div>${selected?`<dl class="asp-sel-facts"><div><dt>Météo</dt><dd>${["Grand beau","Couvert","Neige / brume"][["clear","overcast","snow"].indexOf(settings.weather)]??"—"}</dd></div><div><dt>Circuit</dt><dd>${circuitChoice(selected.id)}</dd></div><div><dt>À battre</dt><dd id="asp-target">…</dd></div><div><dt>Assistance</dt><dd>${assistLabel(normalizeAssistLevel(settings.assist))}</dd></div><div><dt>Ski</dt><dd>${settings.setups?.[selected.id]?`${Math.round(settings.setups[selected.id]!.length*100)} cm · R ${num(settings.setups[selected.id]!.radius,1)} m · réglé`:`${selected.ski} · R ${selected.radius}`}</dd></div></dl>`:""}<div class="asp-actions"><button class="asp-primary" id="asp-race" ${selected?"":"disabled"}>${t("COURSE CHRONOMÉTRÉE")} <span aria-hidden="true">→</span></button><button class="asp-secondary" id="asp-training" ${selected?"":"disabled"}>${t("ENTRAÎNEMENT")}</button></div></section></section>`;
      content.querySelectorAll<HTMLButtonElement>("[data-course]").forEach(b=>b.onclick=()=>select(courses.find(c=>c.id===b.dataset.course)));
      const store=content.querySelector<HTMLButtonElement>("#asp-store");
      if(store && /^https:\/\/[a-z0-9-]+\.itch\.io\//i.test(storeURL)) store.onclick=()=>{
        if(window.desktop) window.desktop.store();
        else window.open(storeURL, "_blank", "noopener,noreferrer");
      };
      const circuit=content.querySelector<HTMLSelectElement>("#asp-circuit");
      if(circuit) circuit.onchange=()=>{(settings.circuits??={})[selected!.id]=Number(circuit.value) as Circuit;writeSettings(settings);showTarget();};
      showTarget();
      content.querySelector<HTMLButtonElement>("#asp-race")!.onclick=()=>launch("race");
      content.querySelector<HTMLButtonElement>("#asp-training")!.onclick=()=>launch("training");
    } else if(view==="settings") {
      const toggle=(k:"autoPerformance"|"sound"|"ghost"|"raceLine"|"edges"|"motionBlur",name:string,hint:string)=>`<label class="asp-toggle"><span>${name}<small>${hint}</small></span><input type="checkbox" name="${k}" ${settings[k]!==false?"checked":""}></label>`;
      content.innerHTML=`<div class="asp-page"><div class="asp-kicker">CONFIGURATION</div><h1>${t("Paramètres")}</h1><p>Réglez le rendu et les aides avant le chargement de la piste.</p><form id="asp-settings" class="asp-form">
      <fieldset><legend>${t("Aides et pilotage")}</legend><label>${t("Assistance au pilotage")}<select name="assist">${ASSIST_LEVELS.map(l=>`<option value="${l.id}" ${l.id===normalizeAssistLevel(settings.assist)?"selected":""}>${l.label}</option>`).join("")}</select><small>Pour jouer sans aide, choisissez 0 % et la prise de carre manuelle dans Commandes. Chronos assistés hors records.</small></label>${toggle("raceLine","Trajectoire assistée","Ligne pointillée en course (touche G)")}${toggle("edges",t("Télémétrie des carres"),t("Angle de carre, FPS et répartition des appuis à l’entraînement"))}</fieldset>
      <fieldset><legend>${t("Graphismes")}</legend>${graphicsMenu(settings)}${toggle("autoPerformance","Fluidité automatique","Résolution et ombres ajustées si nécessaire")}${toggle("motionBlur","Flou de vitesse","Bordure de l’écran seulement, centre toujours net")}</fieldset>
      <fieldset><legend>${t("Course et audio")}</legend><label>${t("Météo")}<select name="weather">${["clear","overcast","snow"].map((q,i)=>`<option value="${q}" ${settings.weather===q?"selected":""}>${["Grand beau","Couvert","Neige / brume"][i]}</option>`).join("")}</select></label>${toggle("ghost","Fantôme personnel","Votre meilleure descente en transparence")}${toggle("sound","Ambiance sonore",retail?"Carres, piquets et vent":"Public, carres, piquets et vent")}
      <label>${t("Langue des menus")}<select name="lang"><option value="fr">Français</option><option value="en" ${settings.language==="en"?"selected":""}>English · beta</option></select></label></fieldset>
      <div class="asp-form-actions"><button class="asp-primary" type="submit">${t("Enregistrer").toUpperCase()}</button><button type="button" class="asp-secondary" id="asp-reset">${t("Réinitialiser")}</button><p id="asp-save" role="status"></p></div></form><div id="asp-display"></div></div>`;
      const form=content.querySelector<HTMLFormElement>("form")!;
      void desktopMenu(content.querySelector("#asp-display")!,settings);
      const quality=form.querySelector<HTMLSelectElement>("[name=quality]")!;
      quality.onchange=()=>{form.querySelector<HTMLElement>("#asp-custom")!.hidden=quality.value!=="custom"};
      form.querySelector<HTMLButtonElement>("#asp-reset")!.onclick=()=>{
        const {suit,setups,circuits,controls,steering,edge,language}=settings;
        const ok=writeSettings({...defaultSettings(),suit,setups,circuits,controls,steering,edge,language});
        if(ok){Object.assign(settings,readSettings());render()}
        content.querySelector("#asp-save")!.textContent=t(ok?"Préférences enregistrées.":"Stockage indisponible");
      };
      form.onsubmit=e=>{e.preventDefault();const data=new FormData(form);settings.assist=normalizeAssistLevel(data.get("assist"));readGraphics(settings,data);settings.language=data.get("lang")==="en"?"en":"fr";settings.weather=data.get("weather") as Weather;for(const k of ["autoPerformance","sound","ghost","raceLine","edges","motionBlur"] as const)settings[k]=data.has(k);const ok=writeSettings(settings);
        content.querySelector("#asp-save")!.textContent=t(ok?"Préférences enregistrées.":"Stockage indisponible");
        if(ok&&settings.language!==document.documentElement.lang)location.reload();};
    } else if(view==="gear") {
      const d=gearDiscipline, card=courses.find(c=>c.id===d)!, r=SETUP_RANGES[d], fis=FIS_MINIMUM[d];
      const draft=gearDraft[d]??=settings.setups?.[d]?{...settings.setups[d]!}:defaultSetup(d);
      const row=(k:keyof SkiSetup,name:string,hint:string)=>`<label class="asp-set"><span>${name}<small>${hint}</small></span><output id="asp-out-${k}">${setupValue(k,draft[k])}</output><input type="range" name="${k}" aria-label="${name}" min="${r[k][0]}" max="${r[k][1]}" step="${r[k][2]}" value="${draft[k]}" aria-valuetext="${setupValue(k,draft[k])}"><i>${setupValue(k,r[k][0])}</i><i>${setupValue(k,r[k][1])}</i></label>`;
      content.innerHTML=`<div class="asp-page asp-workshop"><div class="asp-kicker">ATELIER COURSE</div><h1>Équipement</h1><p>Réglez les skis de chaque discipline ${retail?"dans les limites de la simulation.":"dans les limites du règlement FIS."} Chaque réglage agit sur la physique du skieur ; le banc d’essai mesure son effet.</p>
      <div class="asp-tabs" role="tablist" aria-label="Discipline">${courses.map(c=>`<button role="tab" aria-selected="${c.id===d}" data-gear="${c.id}" style="--accent:${c.color}"><b>${c.id}</b>${c.title}</button>`).join("")}</div>
      <div class="asp-shop" style="--accent:${card.color}">
        <section class="asp-spec" aria-label="Fiche technique"><small>RACE SERIES · ${d}</small><h2 id="asp-ski-name">${skiName(d,draft)}</h2><span class="asp-ski" aria-hidden="true"></span>
          <dl id="asp-spec-list">${specList(d,draft)}</dl>
          <h3>Banc d’essai · virage à fond</h3>
          <table class="asp-bench"><thead><tr><th scope="col">Vitesse</th><th scope="col">Série</th><th scope="col">Réglage</th></tr></thead><tbody id="asp-bench">${BENCH_KMH[d].map(k=>`<tr><th scope="row">${k} km/h</th><td>…</td><td>…</td></tr>`).join("")}</tbody></table>
          <p class="asp-note">Accélération latérale et rayon tenus sur neige plane, vitesse constante, mesurés sur la physique du jeu.</p></section>
        <form class="asp-sheet" id="asp-setup"><header><span>Fiche de réglages · ${card.title}</span><button type="button" class="asp-link" id="asp-stock">Revenir à la série</button></header>
          <fieldset><legend>Skis</legend>${row("length","Longueur",`Minimum${retail?"":" FIS"} ${Math.round(fis.length*100)} cm`)}${row("radius","Rayon de cote",fis.radius?`Minimum${retail?"":" FIS"} ${fis.radius} m`:retail?"Rayon libre en slalom":"Pas de minimum FIS en slalom")}${row("flex","Rigidité en flexion","Plus dur : plus stable, moins vif")}</fieldset>
          <fieldset><legend>Affûtage</legend>${row("edgeAngle","Angle de carre","86° mord la glace, 88° relâche plus facilement")}</fieldset>
          <footer><button class="asp-primary" type="submit">ENREGISTRER LE RÉGLAGE</button><span role="status" id="asp-setup-status">${settings.setups?.[d]?"Réglage personnel actif.":"Ski de série."}</span></footer></form>
      </div>
      <h2 class="asp-subtitle">Combinaison</h2><div class="asp-swatches">${["#b71d38","#1688b0","#e2c95e","#e9f0ec"].map((color,i)=>`<button aria-label="${["Rouge","Bleue","Jaune","Blanche"][i]}" aria-pressed="${settings.suit===color}" data-suit="${color}" style="--suit:${color}"><i></i><span aria-hidden="true">${["Rouge","Bleue","Jaune","Blanche"][i]}</span></button>`).join("")}</div><p role="status" id="asp-save"></p></div>`;
      content.querySelectorAll<HTMLButtonElement>("[data-suit]").forEach(b=>b.onclick=()=>{settings.suit=b.dataset.suit!;const ok=writeSettings(settings);render();content.querySelector("#asp-save")!.textContent=ok?"Combinaison enregistrée.":"Impossible d’enregistrer la combinaison.";content.querySelector<HTMLButtonElement>('[data-suit="'+settings.suit+'"]')?.focus();});
      content.querySelectorAll<HTMLButtonElement>("[data-gear]").forEach(b=>b.onclick=()=>{gearDiscipline=b.dataset.gear as Discipline;render();content.querySelector<HTMLButtonElement>(`[data-gear="${gearDiscipline}"]`)?.focus();});
      const form=content.querySelector<HTMLFormElement>("#asp-setup")!, status=content.querySelector("#asp-setup-status")!;
      const refresh=()=>{content.querySelector("#asp-ski-name")!.textContent=skiName(d,draft);content.querySelector("#asp-spec-list")!.innerHTML=specList(d,draft);scheduleBench(d,draft);};
      form.oninput=e=>{const input=e.target as HTMLInputElement, k=input.name as keyof SkiSetup;if(!(k in draft))return;draft[k]=+input.value;const text=setupValue(k,draft[k]);content.querySelector(`#asp-out-${k}`)!.textContent=text;input.setAttribute("aria-valuetext",text);status.textContent="Réglage modifié, non enregistré.";status.classList.add("pending");refresh();};
      content.querySelector<HTMLButtonElement>("#asp-stock")!.onclick=()=>{gearDraft[d]=defaultSetup(d);delete settings.setups?.[d];const ok=writeSettings(settings);render();content.querySelector("#asp-setup-status")!.textContent=ok?"Ski de série rétabli.":"Impossible d’enregistrer.";};
      form.onsubmit=e=>{e.preventDefault();status.classList.remove("pending");const setup=normalizeSetup(d,draft);if(isStockSetup(d,setup))delete settings.setups?.[d];else (settings.setups??={})[d]=setup;status.textContent=writeSettings(settings)?(settings.setups?.[d]?"Réglage enregistré : il s’applique à la prochaine course.":"Ski de série enregistré."):"Stockage indisponible : le réglage ne sera pas conservé.";};
      scheduleBench(d,draft,0);
    } else if(view==="records") {
      const rows=courses.map(c=>{const r=bestTime(c.id);return `<div style="--accent:${c.color}"><span class="asp-rec-code">${c.id}</span><span>${c.title} · ${c.place}<small>${esc(r.name)}${r.name?" · ":""}${r.count} chrono(s) conservé(s)</small><small data-rank="${c.id}">Circuit ${CIRCUITS[r.open].name}</small></span><strong>${r.best===undefined?"—":clock(r.best)}</strong></div>`;}).join("");
      content.innerHTML=`<div class="asp-page"><div class="asp-kicker">CHRONOMÉTRAGE</div><h1>${t("Vos records")}</h1><p>Meilleurs temps validés dans ce navigateur, pour les tracés mesurés actuels, et rang parmi les 26 adversaires inventés du circuit. Pas de classement en ligne.</p><div class="asp-records">${rows}</div></div>`;
      void rivals().then(({Field,ordinal})=>content.querySelectorAll<HTMLElement>("[data-rank]").forEach(el=>{
        const id=el.dataset.rank as Discipline, {best,open}=bestTime(id);
        if(best!==undefined) el.textContent+=` · ${ordinal(new Field(id,open).finish(best).rank)}`;
      }));
    } else if(view==="credits"){
      content.innerHTML=`<article class="asp-page asp-credits"><div class="asp-kicker">ALPINE SKI PRO</div><h1>${t("Crédits")}</h1>
        <p>${t("Simulation locale · sauvegarde sur cet appareil")}</p>
        <h2 class="asp-subtitle">3D &amp; INTERFACE</h2>
        <p>PlayCanvas · Barlow &amp; Barlow Condensed · Microsoft Rocketbox · Meta MHR (adapté) · Blender Studio · Poly Haven (Rob Tuytel, Dario Barresi, Rico Cilliers)</p>
        <h2 class="asp-subtitle">TERRAIN</h2>
        <p>© OpenStreetMap contributors · Overture Maps Foundation (ODbL 1.0) · geoland.at · BEV · ESA WorldCover · Copernicus · Mapterhorn · © swisstopo · Regione del Veneto</p>
        <h2 class="asp-subtitle">${t("Sources et licences")}</h2>
        ${retail?`<p>Simulation indépendante · Épreuves et concurrents fictifs</p><p>Données ouvertes · www.openstreetmap.org/copyright<br>resources/app/game/open-data</p>`:'<p>ElevenLabs · musique et sons générés</p>'}
        <div id="asp-notices"></div></article>`;
      const notices=content.querySelector("#asp-notices")!;
      for(const path of ["terrain/NOTICE.txt","mountains/NOTICE.txt",...(retail?licenses.map(n=>"licenses/"+n+".txt"):[])]){
        const row=document.createElement("details");
        row.innerHTML=`<summary>${path}</summary><pre></pre>`;
        notices.append(row);
        row.ontoggle=async()=>{if(row.open)row.querySelector("pre")!.textContent=await fetch("./"+path).then(r=>r.text()).catch(()=>"—")};
      }
    } else {
      const group=(title:string,list:[string,string][])=>`<section><h2 class="asp-subtitle">${title}</h2><div class="asp-records asp-keymap">${list.map(([k,v])=>`<div><span>${v}</span><strong>${k.split(" / ").map(x=>`<kbd>${x}</kbd>`).join("")}</strong></div>`).join("")}</div></section>`;
      content.innerHTML=`<div class="asp-page"><div class="asp-kicker">GUIDE DE PILOTAGE</div><h1>${t("Commandes")}</h1><div id="asp-bindings"></div><h2 class="asp-subtitle">Repères par défaut</h2><div class="asp-keygroups">${group("En course",[["A / D","Changer de direction"],["W","Schuss"],["S","Freiner"],["S / PUIS A OU D","Slalom : ralentir en tournant"],["A OU D / PUIS S","Slalom : pivoter les skis"],["ESPACE","Impulsion"]])}${group("Caméra et aides",[["C","Changer de caméra"],["G","Afficher / masquer la trajectoire"],["R","Recommencer"],["ÉCHAP","Pause"]])}${group("Manette",[["STICK G / CROIX","Direction"],["RT / ↑","Schuss"],["LT / ↓","Freiner"],["A / ✕","Impulsion"],["Y / △","Caméra"],["START","Pause"],["BACK","Recommencer"]])}</div></div>`;
      controls=new AbortController();
      controlMenu(content.querySelector("#asp-bindings")!,settings,controls);
    }
  }
  root.querySelectorAll<HTMLButtonElement>("[data-view]").forEach(b=>b.onclick=()=>open(b.dataset.view!));
  // Console-style navigation: arrows choose an event, Enter starts, T trains, Escape goes back.
  document.addEventListener("keydown",e=>{
    const target=e.target as HTMLElement;
    if(target.closest("select,input,textarea")) return;
    if(e.key==="Escape"&&view!=="race"){open("race");root.querySelector<HTMLButtonElement>('[data-view="race"]')?.focus();return;}
    if(view!=="race") return;
    const index=courses.findIndex(c=>c.id===selected?.id);
    if(e.key==="ArrowRight"||e.key==="ArrowLeft"){
      e.preventDefault();
      const step=e.key==="ArrowRight"?1:-1;
      select(courses[index<0?(step>0?0:courses.length-1):(index+step+courses.length)%courses.length]);
    } else if(/^[1-4]$/.test(e.key)&&courses[Number(e.key)-1]) select(courses[Number(e.key)-1]);
    else if(e.key==="Enter"&&selected&&(!target.closest("button,a")||(target.closest<HTMLElement>("[data-course]")?.dataset.course===selected.id))){e.preventDefault();launch("race");}
    else if((e.key==="t"||e.key==="T")&&selected) launch("training");
  });
  render();
}

// Last, once everything the lobby uses is defined: a record shown there called
// `clock` before its definition, and the page stopped with no event to choose.
// Explicit deep links and developer inspection routes keep their original behavior.
if (validDiscipline(params.get("discipline")) || (!demo && ["terrain","anatomie","quality"].some(k=>params.has(k)))) {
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
