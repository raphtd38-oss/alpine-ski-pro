import { normalizeGraphics, rates } from "./graphics";
import { normalizeControls } from "./bindings";
import type { Settings } from "../ui/ui";
import { normalizeAssistLevel } from "./assist-level";
import { isCircuit } from "./circuits";
import { normalizeGamePace } from "./game-pace";
import { isStockSetup, normalizeSetup } from "./ski-setup";
const KEY = "alpine-ski-pro:settings:v1";
/** 2: the race clock runs in real time by default (docs/VITESSE_REELLE.md). */
const VERSION = 2;
export function defaultSettings(): Settings {
  return {
    course: "SG",
    equipment: "SG",
    quality: "high",
    autoPerformance: true,
    weather: "clear",
    sound: true,
    ghost: true,
    raceLine: false,
    edges: true,
    motionBlur: true,
    assist: "simulation",
    pace: "race",
    steering: "keys",
    edge: "racer",
    // Cortina reference: competition crimson (still fully customizable).
    suit: "#b71d38",
  };
 }
export function readSettings(): Settings {
  const result=defaultSettings();
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!v || typeof v !== "object") return result;
    // Migrate older settings without activating the removed SL/GS/DH modes.
    result.course = "SG";
    result.equipment = "SG";
    if (["low", "medium", "high", "ultra"].includes(v.quality))
      result.quality = v.quality;
    if (["clear", "overcast", "snow"].includes(v.weather))
      result.weather = v.weather;
    for (const name of ["sound", "ghost", "raceLine", "edges", "autoPerformance", "motionBlur"] as const)
      if (typeof v[name] === "boolean") result[name] = v[name];
    result.graphics=normalizeGraphics(v.graphics);
    if(result.graphics?.preset==="minimum")result.quality="low";
    result.fpsLimit=rates.includes(v.fpsLimit)?v.fpsLimit:0;
    result.language = v.language === "en" ? "en" : "fr";
    result.controls = normalizeControls(v.controls);
    result.assist = normalizeAssistLevel(v.assist);
    // « Calme » was the default, written with every other preference: only the
    // paces a player picked himself are kept from the settings before.
    if (v.version >= VERSION || v.pace !== "calm") result.pace = normalizeGamePace(v.pace);
    if (v.steering === "mouse" || v.steering === "keys") result.steering = v.steering;
    if (v.edge === "player" || v.edge === "manual") result.edge = v.edge;
    if (typeof v.suit === "string" && /^#[0-9a-f]{6}$/i.test(v.suit))
      result.suit = v.suit;
    if (v.setups && typeof v.setups === "object") for (const d of ["SL", "GS", "SG", "DH"] as const) {
      if (!v.setups[d]) continue;
      const setup = normalizeSetup(d, v.setups[d]);
      if (!isStockSetup(d, setup)) (result.setups ??= {})[d] = setup;
    }
    for (const d of ["SL", "GS", "SG", "DH"] as const)
      if (isCircuit(v.circuits?.[d])) (result.circuits ??= {})[d] = v.circuits[d];
  } catch {
    /* Storage can be unavailable or contain an older malformed preference. */
  }
  return result;
}
export function writeSettings(value: Settings): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...value, version: VERSION }));
    return true;
  } catch {
    return false;
  }
}
