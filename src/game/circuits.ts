/** The three circuits, 26 racers each (`rivals.ts`). Half of the racers of one
 * are found in the next, and a podium in one opens the next. */
export const CIRCUITS = [
  { name: "Régional", from: 26 },
  { name: "National", from: 13 },
  { name: "International", from: 0 },
] as const;
export type Circuit = 0 | 1 | 2;
export const isCircuit = (value: unknown): value is Circuit => value === 0 || value === 1 || value === 2;
/** The circuit raced: the highest one open, unless the skier chose one below. */
export const racedCircuit = (open: Circuit = 0, chosen: Circuit = open) => Math.min(open, chosen) as Circuit;
