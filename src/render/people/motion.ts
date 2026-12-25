/** One recorded gesture, in the table of motions: a loop whose last row is the first again. */
export interface Move { first: number; rows: number; /** Metres that a walk covers in one loop. */ stride: number }
/** `head`: the middle of the head in the posture they are modelled in; `rest`: the row that holds the joints of that posture. */
export interface Performer { height: number; head: [number, number, number]; rest: number; moves: Record<string, Move> }
/** What the performers do: for each image and bone, its turn from the posture
 * that the person is modelled in, and the place of its joint. */
export interface Motions { fps: number; bones: number; rows: number; people: Record<string, Performer>; table: Float32Array }

interface Head { fps: number; bones: number; rows: number; people: Record<string, { height: number; head: [number, number, number]; rest: number; moves: Record<string, [number, number, number?]> }> }
/** Numbers for one bone; the places are within `REACH` metres. */
const WIDE = 8, UNIT = 32767, REACH = 4;

/** Reads people-motion.bin (scripts/people/pack.py): a line of JSON, then the turns and the places as 16-bit numbers. */
export function readMotions(file: ArrayBuffer): Motions {
  const length = new DataView(file).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, length))) as Head;
  const raw = new Int16Array(file, 4 + length, head.rows * head.bones * WIDE), table = new Float32Array(raw.length);
  // Two texels a bone: its turn (a quaternion), then its place in metres.
  for (let i = 0; i < raw.length; i++) table[i] = raw[i] / UNIT * (i % WIDE < 4 ? 1 : REACH);
  const people: Record<string, Performer> = {};
  for (const [name, { height, head: middle, rest, moves }] of Object.entries(head.people))
    people[name] = { height, head: middle, rest, moves: Object.fromEntries(Object.entries(moves).map(([k, [first, rows, stride = 0]]) => [k, { first, rows, stride }])) };
  return { fps: head.fps, bones: head.bones, rows: head.rows, people, table };
}
