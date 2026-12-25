/** Who the performers of people.glb are (scripts/people/cast.py), and what they wear. */
export const PUBLIC = ["bell", "clap", "arms", "film", "fists", "flag", "elder", "wave", "girl", "boy"] as const;
export const WORKERS = ["judge", "worker", "photo", "operator"] as const;
export const STAFF = ["coach", "assistant", "starter", "physio"] as const;
export type Who = typeof PUBLIC[number] | typeof WORKERS[number] | typeof STAFF[number];
export const CAST: readonly Who[] = [...PUBLIC, ...WORKERS, ...STAFF];

/** How many of a hundred spectators each performer stands for. */
const SHARE: Record<typeof PUBLIC[number], number> = { bell: 13, clap: 13, arms: 12, film: 9, fists: 12, flag: 8, elder: 10, wave: 13, girl: 5, boy: 5 };
/** Jackets, trousers and hats that one sees at the side of a race. */
const JACKETS = ["#1c3a66", "#8f1f24", "#22262b", "#1f4b3a", "#b9861f", "#1f6473", "#5e2338", "#6d747c", "#c9c6bd", "#b4501e", "#3a78b4", "#4a3866", "#a8323a", "#2d3440", "#7f8f3a"];
const TROUSERS = ["#17191d", "#17191d", "#20242b", "#1d2738", "#3a3d42", "#4c4a45", "#8b877d"];
const HATS = ["#c22f2f", "#e6e2d8", "#1c2740", "#20232a", "#d0a030", "#2f6a4a", "#7b828a", "#b8582a", "#3f7fb8"];

/** A colour as the shader takes it: its light, squared root, 8 bits a channel in one number. */
export function packed(hex: string) {
  const n = parseInt(hex.slice(1), 16), part = (shift: number) => Math.round(Math.sqrt((((n >> shift) & 255) / 255) ** 2.2) * 255);
  return part(16) * 65536 + part(8) * 256 + part(0);
}

export interface Clothes { jacket: string; trousers: string; hat: string }
/** A colour that is neither white, grey nor black. */
export const vivid = (hex: string) => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return Math.max(...c) - Math.min(...c) > 40; };
/** `r`: numbers from 0 to 1. A flag takes the colours of the jacket and of the hat of its bearer: vivid ones. */
export const clothes = (r: () => number, who?: Who): Clothes => {
  const pick = (all: readonly string[], bright = false) => { const list = bright ? all.filter(vivid) : all; return list[Math.min(list.length - 1, Math.floor(r() * list.length))]; };
  return { jacket: pick(JACKETS, who === "flag"), trousers: pick(TROUSERS), hat: pick(HATS, who === "flag") };
};
/** One of the public, but none of `near`: two neighbours are not the same person. */
export function somebody(r: () => number, near: readonly string[] = []): Who {
  const free = PUBLIC.filter(who => !near.includes(who)), all = free.reduce((sum, who) => sum + SHARE[who], 0);
  let k = r() * all;
  for (const who of free) if ((k -= SHARE[who]) < 0) return who;
  return free[free.length - 1];
}
/** What the people who work on the piste and with the team wear: orange or
 * yellow for the course, a white bib for the jury, the red and navy blue of the
 * player's team. */
export const UNIFORM: Record<typeof WORKERS[number] | typeof STAFF[number], Clothes> = {
  judge: { jacket: "#23303f", trousers: "#17191d", hat: "#e2ad1c" }, worker: { jacket: "#39424c", trousers: "#1b1e23", hat: "#d8601c" },
  photo: { jacket: "#26292e", trousers: "#1f2329", hat: "#4c8fc0" }, operator: { jacket: "#1f2226", trousers: "#17191d", hat: "#5a636d" },
  coach: { jacket: "#a8242b", trousers: "#17191d", hat: "#12233f" }, assistant: { jacket: "#a8242b", trousers: "#17191d", hat: "#12233f" },
  starter: { jacket: "#3b424b", trousers: "#17191d", hat: "#dcdcd6" }, physio: { jacket: "#a8242b", trousers: "#20242b", hat: "#12233f" },
};
