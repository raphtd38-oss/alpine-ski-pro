/** Shared slalom geometry for the gate judge and the two-run competition. */
export type Run = 1 | 2;
export type Point = { x: number; z: number };
export type Figure = "open" | "hairpin" | "vertical" | "delayed";
export type SlGate = {
  id: number; color: "red" | "blue"; figure: Figure; group: number;
  turning: Point; outside: Point; width: number; changesDirection: boolean;
};
