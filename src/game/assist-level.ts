/** Shared preference metadata; does not load the 3D engine or race planner. */
export const ASSIST_LEVELS = [
  {id:"simulation",label:"Simulation — 0 %",strength:0},
  {id:"light",label:"Légère — 5 %",strength:.05},
  {id:"expert",label:"Expert — 25 %",strength:.25},
  {id:"half",label:"Partagée — 50 %",strength:.50},
  {id:"intermediate",label:"Intermédiaire — 60 %",strength:.60},
  {id:"advanced",label:"Renforcée — 75 %",strength:.75},
  {id:"beginner",label:"Débutant — 90 %",strength:.90},
  {id:"automatic",label:"Pilote automatique — 100 %",strength:1},
] as const;
export type AssistLevel = typeof ASSIST_LEVELS[number]["id"];
export function normalizeAssistLevel(value:unknown):AssistLevel {
  return ASSIST_LEVELS.find(l=>l.id===value)?.id ?? "simulation";
}
export function assistStrength(level:AssistLevel):number {
  return ASSIST_LEVELS.find(l=>l.id===level)?.strength ?? 0;
}
export function assistLabel(level:AssistLevel):string {
  return ASSIST_LEVELS.find(l=>l.id===level)?.label ?? ASSIST_LEVELS[0].label;
}
