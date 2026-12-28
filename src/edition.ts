import type { Discipline } from "./game/types";
export const demo = import.meta.env.MODE === "demo";
export const retail = demo || import.meta.env.MODE === "full";
export const available = (id: Discipline) => !demo || id === "SL";
export const defaultEvent = demo ? "SL" : "SG";
