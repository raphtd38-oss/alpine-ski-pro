/** Integer percentage of pilot assistance. Legacy named presets are migrated. */
export type AssistLevel = number;
const LEGACY: Record<string, number> = {simulation:0,expert:25,intermediate:60,beginner:90};
export function normalizeAssistLevel(value:unknown):AssistLevel {
  if(typeof value==="string"){
    if(Object.hasOwn(LEGACY,value))return LEGACY[value];
    if(!/^\d+(?:\.\d+)?$/.test(value))return 0;
    value=Number(value);
  }
  return typeof value==="number"&&Number.isFinite(value)?Math.max(0,Math.min(100,Math.round(value))):0;
}
export function assistStrength(level:AssistLevel):number {
  return normalizeAssistLevel(level)/100;
}
export function assistLabel(level:AssistLevel):string {
  const percent=normalizeAssistLevel(level);
  return percent===100?"100 % · Pilote automatique":percent===0?"0 % · Manuel":`${percent} %`;
}
