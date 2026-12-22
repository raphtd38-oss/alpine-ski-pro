import * as pc from "playcanvas";
import type { Course, Quality } from "../game/types";
import { courseSite } from "../game/course";
import { material, rng } from "./geometry";
import { MeshBatch, type Rect, type V3 } from "./mesh-batch";
import { EVENT_TITLES, SITE_TITLES } from "./finish-arena";
import { NATION, WavingFlags, type Flag } from "./waving-flags";
import { appendPerson, LOOKS, peopleAtlas, peopleColumn, peopleMaterial, showPeopleColumn } from "./people-atlas";
import { cardMesh, type CardBatch } from "./conifer-cards";

/**
 * Shell and furniture of the start house, in the start frame (x across,
 * z down the piste, the racer waits at z = 3). A short, wide, flat-roofed
 * broadcast box: aluminium frame, printed fabric, translucent roof.
 *
 * Parts between a chase camera inside the house and the piste are separate
 * meshes; their names match CAMERA_OCCLUDER in worldcup-start-compound.ts.
 */
const NAVY = "#1b3a78", LIME = "#a9cb3c", ICE = "#8fc4e6";
const PRINT = 2048, DOOR = 1.13, EAVE = 3.2;
const px = (x: number, y: number, w: number, h: number): Rect =>
  [(x + 2) / PRINT, (y + 2) / PRINT, (x + w - 2) / PRINT, (y + h - 2) / PRINT];
const SWATCHES = ["#c3202c", "#e2662b", "#1f8f9c", "#e5b32c", "#eef1f3", "#171a1f", NAVY, "#8a6a45", LIME, "#5d666d"] as const;
const swatch = (k: number): Rect => px(1420 + k % 5 * 120, 1500 + Math.floor(k / 5) * 120, 110, 110);
const SHEET = {
  facade: [0, 0, 2048, 800], rear: px(0, 800, 2048, 600), outside: px(0, 1400, 704, 500), inside: px(704, 1400, 704, 500),
  start: px(1420, 1404, 600, 90), fence: px(0, 1906, 2048, 140),
} as const;
const HOME: Record<string, number> = { cortina: NATION.ITA, planai: NATION.AUT, adelboden: NATION.SUI, wengen: NATION.SUI };

export interface StartHouse {
  materials: pc.StandardMaterial[];
  textures: pc.Texture[];
  boards: { canvas: HTMLCanvasElement; texture: pc.Texture }[];
  update(dt: number): void;
}

export function buildStartHouse(app: pc.Application, root: pc.Entity, course: Course, quality: Quality,
  size: { halfWidth: number; backZ: number; frontZ: number }, ground: (x: number, z: number) => number,
  human: pc.Asset | null): StartHouse {
  const materials: pc.StandardMaterial[] = [], textures: pc.Texture[] = [], boards: StartHouse["boards"] = [];
  const mat = (name: string, hex: string, metal = 0, gloss = .3) => {
    const m = material(name, hex, metal, gloss);
    materials.push(m);
    return m;
  };
  const { halfWidth: w, backZ: a, frontZ: b } = size, site = SITE_TITLES[courseSite(course) ?? ""] ?? "ALPINE SKI PRO";
  // The start platform is level; the frame stands plumb on its highest point.
  const floor = Math.max(...[-w, 0, w].flatMap(x => [a, 0, b].map(z => ground(x, z)))), eave = floor + EAVE;
  const at = (x: number, y: number, z: number): V3 => [x, floor + y, z];

  const sheet = texture(app, "Start house printed fabric", paintSheet(site, EVENT_TITLES[course.id]));
  textures.push(sheet);
  const print = mat("Start house printed fabric", "#ffffff", 0, .2);
  print.diffuseMap = sheet; print.cull = pc.CULLFACE_NONE; print.twoSidedLighting = true; print.update();
  // Indoors the same fabric also glows a little: daylight through the roof.
  const lining = mat("Start house inner lining", "#ffffff", 0, .1);
  lining.diffuseMap = sheet; lining.emissiveMap = sheet; lining.emissive.set(.20, .20, .21);
  lining.cull = pc.CULLFACE_NONE; lining.twoSidedLighting = true; lining.update();
  const metal = mat("Start house aluminium frame", "#aab3ba", .8, .6), dark = mat("Start house dark equipment", "#15191e", .1, .4);

  // --- Shell -------------------------------------------------------------
  const sides = new MeshBatch(), linings = new MeshBatch(), rear = new MeshBatch(), facade = new MeshBatch(), jambs = new MeshBatch();
  const cloth = (batch: MeshBatch, from: V3, to: V3, rect: Rect, flip = false) => {
    const g0 = ground(from[0], from[2]) - floor, g1 = ground(to[0], to[2]) - floor;
    const p = [at(from[0], g0, from[2]), at(to[0], g1, to[2]), at(to[0], EAVE, to[2]), at(from[0], EAVE, from[2])] as const;
    if (flip) batch.quad(p[1], p[0], p[3], p[2], rect); else batch.quad(p[0], p[1], p[2], p[3], rect);
  };
  for (const s of [-1, 1]) {
    cloth(sides, [s * w, 0, a], [s * w, 0, b], SHEET.outside, s > 0);
    cloth(linings, [s * (w - .05), 0, a], [s * (w - .05), 0, b], SHEET.inside, s < 0);
  }
  cloth(sides, [-w, 0, a], [w, 0, a], SHEET.outside, true);
  cloth(rear, [-w, 0, a + .05], [w, 0, a + .05], SHEET.rear);
  // Facade: one picture across the whole width, cut out at the doorway.
  const slice = (x0: number, x1: number, y0: number, y1: number): Rect => {
    const [, , fw, fh] = SHEET.facade, u = (x: number) => (x + w) / (2 * w) * fw / PRINT, v = (y: number) => (1 - y / EAVE) * fh / PRINT;
    return [u(x0), v(y1), u(x1), v(y0)];
  };
  const panel = (x0: number, x1: number, y0: number, y1: number, z: number) =>
    facade.quad(at(x0, y0, z), at(x1, y0, z), at(x1, y1, z), at(x0, y1, z), slice(x0, x1, y0, y1));
  const low = Math.min(0, ground(-w, b) - floor, ground(w, b) - floor);
  // Seen from the piste, -x is on the left.
  panel(-w, -DOOR, low, EAVE, b + .06); panel(DOOR, w, low, EAVE, b + .06);
  panel(-DOOR, DOOR, 2.86, EAVE, b + .06);
  for (const s of [-1, 1]) linings.quad(at(s * w, low, b), at(s * DOOR, low, b), at(s * DOOR, EAVE, b), at(s * w, EAVE, b), swatch(6));
  // Padded door posts and lintel.
  for (const s of [-1, 1]) jambs.tube(at(s * DOOR, -.05, b + .05), at(s * DOOR, 2.92, b + .05), .085, 12);
  jambs.tube(at(-DOOR, 2.9, b + .05), at(DOOR, 2.9, b + .05), .085, 12);

  // Roof: white membrane, snow on top, slim fascia and a front canopy.
  const roof = new MeshBatch(), snow = new MeshBatch(), fascia = new MeshBatch(), front = b + .62;
  roof.grid(8, 6, (u, v) => at(-w - .06 + u * (2 * w + .12), EAVE + .04 - .05 * Math.sin(u * Math.PI * 4) ** 2, a - .06 + v * (front - a + .06)), swatch(4));
  snow.grid(28, 16, (u, v) => {
    const edge = Math.min(u, 1 - u, v, 1 - v), x = -w - .05 + u * (2 * w + .1), z = a - .05 + v * (front - a);
    const lump = .035 * Math.sin(x * 1.9 + z) + .03 * Math.sin(z * 2.7 - x * .8);
    return at(x, EAVE + .06 + (.17 + lump) * Math.min(1, Math.pow(edge * 14, .5)), z);
  });
  fascia.box(at(0, EAVE + .02, front), [2 * w + .16, .15, .05], 0, swatch(6));
  fascia.box(at(0, EAVE + .115, front), [2 * w + .16, .035, .06], 0, swatch(8));
  for (const s of [-1, 1]) {
    fascia.box(at(s * (w + .06), EAVE + .02, (a + front) / 2), [.05, .15, front - a + .1], 0, swatch(6));
    fascia.box(at(s * (w + .06), EAVE + .115, (a + front) / 2), [.06, .035, front - a + .1], 0, swatch(8));
  }
  // START sign hung under the canopy, over the doorway.
  fascia.box(at(0, 3.06, b + .34), [1.96, .30, .05], 0, swatch(6));
  fascia.quad(at(-.94, 2.93, b + .37), at(.94, 2.93, b + .37), at(.94, 3.19, b + .37), at(-.94, 3.19, b + .37), SHEET.start);

  // --- Frame: outside corners are occluders, the rest stays in view ------
  const frame = new MeshBatch(), corners = new MeshBatch();
  const posts = [a, a + (b - a) / 2, b];
  for (const s of [-1, 1]) for (const z of posts)
    (z === a ? frame : corners).tube(at(s * (w - .09), -.05, z === a ? a + .12 : z - .04), at(s * (w - .09), EAVE - .02, z === a ? a + .12 : z - .04), .04, 8);
  for (const x of [-w / 3, w / 3]) frame.tube(at(x, -.05, a + .11), at(x, EAVE - .02, a + .11), .032, 8);
  frame.tube(at(-w + .1, EAVE - .12, a + .12), at(w - .1, EAVE - .12, a + .12), .035, 6);
  const beams = new MeshBatch();
  for (const z of [a + .75, a + 2.2, a + 3.65]) beams.truss(at(-w + .1, EAVE - .22, z), at(w - .1, EAVE - .22, z), .24, .02, .010);
  for (const s of [-1, 1]) beams.tube(at(s * (w - .1), EAVE - .1, a), at(s * (w - .1), EAVE - .1, b), .035, 6);

  // LED tubes under the beams and a soft fill, as in a lit marquee.
  const tubes = new MeshBatch(), glow = mat("Start house LED tubes", "#ffffff");
  glow.emissive.set(1.5, 1.5, 1.45); glow.update();
  for (const x of [-2.35, 2.35]) tubes.box(at(x, EAVE - .38, .55), [.07, .05, 2.5]);
  const light = (x: number, z: number, intensity: number) => {
    const e = new pc.Entity("Start house interior light");
    e.addComponent("light", { type: "omni", color: new pc.Color(1, .97, .92), intensity, range: 6.4, castShadows: false });
    e.setLocalPosition(x, floor + 2.62, z);
    root.addChild(e);
  };
  light(-1.9, .7, .72); light(1.9, .7, .72);

  // --- Furniture ---------------------------------------------------------
  const kit = new MeshBatch(), wood = new MeshBatch(), gear = new MeshBatch();
  // Timing desk with two screens, a laptop and a printer, left of the lane.
  const dx = -3.05, dz = 1.36;
  gear.box(at(dx, .98, dz), [1.25, .045, .66], 0, swatch(4));
  for (const x of [-.57, .57]) for (const z of [-.28, .28]) kit.tube(at(dx + x, 0, dz + z), at(dx + x, .96, dz + z), .02, 6);
  gear.quad(at(dx - .62, .25, dz - .31), at(dx + .62, .25, dz - .31), at(dx + .62, .96, dz - .31), at(dx - .62, .96, dz - .31), swatch(6));
  const lists = new MeshBatch();
  for (const [x, turn, wide] of [[-.30, .20, .60], [.36, -.22, .50]] as const) {
    const h = wide * .6, c = Math.cos(turn), s = Math.sin(turn), y = 1.16 + h / 2, z = dz - .10;
    kit.box(at(dx + x, y, z), [wide + .03, h + .03, .03], turn);
    kit.tube(at(dx + x, 1, z - .03), at(dx + x, y, z - .03), .018, 6);
    kit.box(at(dx + x, 1.01, z), [.24, .015, .17], turn);
    // The official reads them from the doorway side of the desk.
    const face = (u: number, v: number): V3 => at(dx + x + c * u * wide / 2 + s * .02, y + v * h / 2, z - s * u * wide / 2 + c * .02);
    lists.quad(face(-1, -1), face(1, -1), face(1, 1), face(-1, 1));
  }
  kit.box(at(dx + .02, 1.01, dz + .20), [.36, .02, .24]);
  gear.pad(at(dx - .46, 1.06, dz + .18), [.24, .13, .22], swatch(9));
  // Waxing bench of spare skis along the left wall, standing in their rack.
  const ski = (x: number, z: number, lean: number, colour: number) => {
    const long = 2.12;
    for (const side of [-1, 1]) gear.grid(3, 16, (u, v) => {
      const s = v * long, k = v * 2 - 1;
      const width = .068 + .034 * Math.pow(Math.abs(k), 2.4) - (v > .95 ? (v - .95) * 1.4 : 0);
      const curl = v > .9 ? Math.pow((v - .9) * 10, 2) * .055 : 0;
      return at(x + lean * s + side * (.012 + curl), .04 + s, z + (u - .5) * width);
    }, swatch(colour));
    kit.box(at(x + lean * 1.02 + .05, 1.0, z), [.07, .28, .05]);
    kit.box(at(x + lean * 1.02 - .05, 1.0, z), [.07, .28, .05]);
  };
  [0, 2, 3, 4, 1, 0].forEach((colour, k) => ski(-w + .62 - k % 2 * .02, a + .36 + k * .17, -.17, colour));
  for (const y of [.42, 1.62]) kit.tube(at(-w + .30 + (y < 1 ? .28 : .08), y, a + .22), at(-w + .30 + (y < 1 ? .28 : .08), y, a + 1.38), .022, 6);
  // Bench with the racers' bags along the right wall, jackets above it.
  const bx = w - .36;
  for (let k = 0; k < 3; k++) wood.box(at(bx - .13 + k * .13, .46, 1.15), [.115, .035, 2.5]);
  for (const z of [.1, 1.15, 2.2]) for (const x of [-.15, .15]) kit.tube(at(bx + x, 0, z), at(bx + x, .44, z), .018, 6);
  const bag = (z: number, colour: number, y: number, tall: number) => {
    gear.pad(at(bx, y + tall / 2, z), [.30, tall, .36], swatch(colour), 0, .5);
    gear.pad(at(bx - .13, y + tall * .34, z), [.11, tall * .44, .26], swatch(colour), 0, .5);
    kit.box(at(bx - .02, y + tall * .72, z), [.31, .025, .365]);
  };
  bag(.42, 0, .48, .50); bag(.98, 2, .48, .46); bag(1.95, 3, .48, .52); bag(1.5, 6, 0, .42);
  kit.tube(at(w - .12, 1.86, .1), at(w - .12, 1.86, 2.3), .018, 6);
  for (const [z, colour] of [[.35, 1], [.80, 6], [1.45, 0], [1.95, 5]] as const) {
    gear.pad(at(w - .20, 1.47, z), [.17, .78, .40], swatch(colour), 0, .55);
    for (const s of [-1, 1]) gear.pad(at(w - .21, 1.40, z + s * .20), [.12, .66, .13], swatch(colour), 0, .6);
  }
  // Extinguisher by the door.
  gear.tube(at(3.72, .06, 2.95), at(3.72, .48, 2.95), .07, 12);

  // --- Outside: boards, camera, cushions, flags --------------------------
  const cases = new MeshBatch();
  for (const [name, x, wide] of [["Live display left side of the start", -3.12, 1.0], ["Back-up official countdown panel", 2.62, .96]] as const) {
    const y = 1.85, z = b + .12;
    cases.box(at(x, y, z), [wide + .10, .60, .08]);
    const canvas = document.createElement("canvas");
    canvas.width = 1024; canvas.height = 256;
    const t = texture(app, name, canvas); textures.push(t);
    const m = mat(name + " compact LED", "#08090b", 0, .5);
    m.emissiveMap = t; m.emissive.set(1.1, 1.1, 1.1); m.update();
    const face = new MeshBatch();
    face.quad(at(x - wide / 2, y - .25, z + .05), at(x + wide / 2, y - .25, z + .05), at(x + wide / 2, y + .25, z + .05), at(x - wide / 2, y + .25, z + .05));
    face.build(app, root, name + " compact LED", m, false);
    boards.push({ canvas, texture: t });
  }
  // Remote camera on the roof: head, long lens with its hood, three legs.
  const cam = new MeshBatch(), cy = EAVE + .62, cx = .52, cz = b - .2;
  for (const [x, z] of [[-.34, -.24], [.34, -.24], [0, .38]]) cam.tube(at(cx, cy - .14, cz), at(cx + x, EAVE + .18, cz + z), .018, 6);
  cam.tube(at(cx, cy - .2, cz), at(cx, cy, cz), .06, 10);
  cam.pad(at(cx, cy + .12, cz - .05), [.24, .27, .46], [0, 0, 1, 1], 0, .2);
  cam.tube(at(cx, cy + .11, cz + .15), at(cx, cy + .05, cz + .55), .085, 14);
  cam.tube(at(cx, cy + .06, cz + .5), at(cx, cy + .03, cz + .68), .108, 14);

  // Padded fence from the corners of the house, opening down the ramp.
  const fence = new MeshBatch();
  for (const s of [-1, 1]) {
    const path: [number, number][] = [];
    for (let z = b + .2; z <= b + 17; z += .9) path.push([s * (w + .35 + Math.pow(Math.max(0, z - b - 2.5) / 15, 1.5) * 5.5), z]);
    fence.cushions(s < 0 ? path : path.reverse(), ground, SHEET.fence, .82);
  }
  const poles = new MeshBatch(), flags: Flag[] = [], home = HOME[courseSite(course) ?? "cortina"] ?? NATION.ITA;
  [[w + 1.5, b - 1.4, home], [-w - 1.5, b - 1.4, home], [w + 3.1, b - 2.1, NATION.NOR], [-w - 3.1, b - 2.1, NATION.FRA]].forEach(([x, z, nation], k) => {
    const y = ground(x, z);
    poles.tube([x, y - .1, z], [x, y + 5.4, z], .03, 8);
    flags.push({ at: [x, y + 5.35, z], yaw: -.5, phase: k * 1.9, nation, size: .9 });
  });

  // --- Meshes ------------------------------------------------------------
  const shadows = quality !== "low";
  sides.build(app, root, "Start house fabric sidewall", print, shadows);
  linings.build(app, root, "Start house inner sidewall", lining, false);
  facade.build(app, root, "Start house facade panel", print, shadows);
  jambs.build(app, root, "Start house doorway vertical jamb", dark, shadows);
  roof.build(app, root, "Start house flat navy roof membrane", membrane(mat), shadows);
  snow.build(app, root, "Start house roof snow (flat navy roof)", mat("Start house roof snow", "#e9eff3", 0, .1), false);
  fascia.build(app, root, "Start house roof fascia", print, false);
  corners.build(app, root, "Start house outer corner pipe", metal, false);
  beams.build(app, root, "Start house roof truss (flat navy roof)", metal, false);
  tubes.build(app, root, "Start house LED tubes (flat navy roof)", glow, false);
  cases.build(app, root, "Start house display protective case", dark, false);
  cam.build(app, root, "Roof-mounted television camera", dark, shadows);
  rear.build(app, root, "Start house rear media wall", lining, false);
  frame.build(app, root, "Start house rear frame", metal, false);
  kit.build(app, root, "Start house equipment", dark, shadows);
  gear.build(app, root, "Start house bags, skis and clothes", print, shadows);
  wood.build(app, root, "Start house bench", mat("Start house bench wood", "#8c6b48", 0, .25), shadows);
  fence.build(app, root, "Start ramp safety cushions", print, shadows);
  poles.build(app, root, "Start flag poles", metal, shadows);
  const results = mat("Start house results screens", "#050608", 0, .5), listing = texture(app, "Start list", paintResults(site, EVENT_TITLES[course.id]));
  textures.push(listing);
  results.emissiveMap = listing; results.emissive.set(1, 1, 1); results.update();
  lists.build(app, root, "Start house results screens", results, false);
  const wind = new WavingFlags(app, root, flags);
  materials.push(wind.material); textures.push(wind.texture);
  const people = bystanders(app, root, human, quality, ground, w, b);
  if (people) materials.push(people);

  let time = 0;
  return { materials, textures, boards, update(dt) {
    time += dt;
    wind.update(dt);
    if (people) showPeopleColumn(people, peopleColumn(time, false));
  } };
}

function membrane(mat: (name: string, hex: string, metal?: number, gloss?: number) => pc.StandardMaterial) {
  const m = mat("Start house roof membrane", "#e6eaee", 0, .15);
  m.cull = pc.CULLFACE_NONE; m.twoSidedLighting = true;
  m.emissive.set(.34, .36, .40); m.update();
  return m;
}
function texture(app: pc.Application, name: string, canvas: HTMLCanvasElement) {
  const t = new pc.Texture(app.graphicsDevice, { name, mipmaps: true, anisotropy: 8, minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR });
  t.setSource(canvas);
  return t;
}
/** Team staff and public behind the cushions, too far from the lens for flat cards to show. */
function bystanders(app: pc.Application, root: pc.Entity, human: pc.Asset | null, quality: Quality,
  ground: (x: number, z: number) => number, w: number, b: number) {
  const atlas = peopleAtlas(app, human, quality);
  if (!atlas) return null;
  const r = rng(411), batch: CardBatch = { p: [], n: [], uv: [], c: [], i: [] };
  for (const s of [-1, 1]) for (let z = b + 3; z < b + 17; z += .8 + r() * 1.1) {
    const x = s * (w + 2.6 + Math.pow(Math.max(0, z - b - 2.5) / 15, 1.5) * 5.5 + r() * 1.6);
    appendPerson(batch, x, ground(x, z), z, Math.atan2(-s, -.35) + (r() - .5) * .5, r() < .3 ? 5 : Math.floor(r() * LOOKS.length),
      [.7 + r() * .35, .7 + r() * .35, .7 + r() * .35]);
  }
  const m = peopleMaterial(atlas, "People at the start"), e = new pc.Entity("People at the start");
  e.addComponent("render", { meshInstances: [new pc.MeshInstance(cardMesh(app.graphicsDevice, batch), m)] });
  e.render!.castShadows = false;
  root.addChild(e);
  return m;
}

type Paint = CanvasRenderingContext2D;
const text = (g: Paint, s: string, x: number, y: number, size: number, colour: string, align: CanvasTextAlign = "center", width?: number) => {
  g.font = `bold ${size}px Arial, sans-serif`; g.textAlign = align; g.textBaseline = "middle"; g.fillStyle = colour;
  if (width) g.fillText(s, x, y, width); else g.fillText(s, x, y);
};
/** Ridge lines of an invented dolomite skyline. */
function skyline(g: Paint, w: number, base: number, height: number, colour: string, seed: number) {
  const r = rng(seed);
  g.fillStyle = colour; g.beginPath(); g.moveTo(0, base + height * 2);
  let y = base - height * .3;
  for (let x = 0; x <= w; x += 16 + r() * 34) {
    y = Math.max(base - height, Math.min(base, y + (r() - .5) * height * .62));
    g.lineTo(x, y); if (r() < .28) g.lineTo(x + 9, y + height * .22);
  }
  g.lineTo(w, base); g.lineTo(w, base + height * 2); g.fill();
}
function paintSheet(site: string, event: string) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = PRINT;
  const g = canvas.getContext("2d")!;
  const area = (x: number, y: number, w: number, h: number, paint: () => void) => {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); paint(); g.restore();
  };
  const fall = (h: number, w: number, top: string, bottom: string) => {
    const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, top); f.addColorStop(1, bottom); g.fillStyle = f; g.fillRect(0, 0, w, h);
  };
  const slash = (x: number, w: number, h: number, c: string, lean = .5) => {
    g.fillStyle = c; g.beginPath(); g.moveTo(x + h * lean, 0); g.lineTo(x + h * lean + w, 0); g.lineTo(x + w, h); g.lineTo(x, h); g.fill();
  };
  // Seams and eyelets of the stretched panels.
  const seams = (w: number, h: number, every: number) => {
    g.fillStyle = "rgba(4,10,28,.28)"; for (let x = every; x < w - 20; x += every) g.fillRect(x - 1.5, 0, 3, h);
    g.fillStyle = "rgba(255,255,255,.35)"; for (let x = 30; x < w; x += 64) { g.beginPath(); g.arc(x, h - 12, 3.2, 0, 7); g.arc(x, 10, 3.2, 0, 7); g.fill(); }
  };
  g.fillStyle = NAVY; g.fillRect(0, 0, PRINT, PRINT);
  area(0, 0, 2048, 800, () => {
    fall(800, 2048, "#1a3262", "#4c7fb2");
    skyline(g, 2048, 560, 250, "#5f97cf", 3); skyline(g, 2048, 640, 190, "#8fbce0", 8); skyline(g, 2048, 735, 120, "#dfeaf2", 5);
    g.fillStyle = "#eef4f8"; g.fillRect(0, 745, 2048, 60);
    slash(330, 92, 800, LIME, .42); slash(440, 26, 800, ICE, .42);
    slash(1190, 92, 800, LIME, .42); slash(1300, 26, 800, ICE, .42);
    const [first, ...rest] = site.split(" ");
    text(g, first, 40, 105, 104, "#ffffff", "left", 440); if (rest.length) text(g, rest.join(" "), 40, 195, 62, "#ffffff", "left", 380);
    text(g, event, 2010, 105, 104, "#ffffff", "right", 330); text(g, "ALPINE SKI PRO", 2010, 195, 50, "#ffffff", "right", 330);
    seams(2048, 800, 341);
  });
  area(0, 800, 2048, 600, () => {
    fall(600, 2048, "#2b5485", "#1a3459");
    // Step-and-repeat interview wall with one large mark.
    for (let y = 0; y < 5; y++) for (let x = 0; x < 9; x++) {
      const cx = 114 + x * 228 + y % 2 * 114, cy = 62 + y * 119;
      if (cx > 600 && cx < 1450 && y > 0 && y < 4) continue;
      if ((x + y) % 2) text(g, "ALPINE SKI PRO", cx, cy, 24, "rgba(255,255,255,.72)");
      else { g.fillStyle = "rgba(255,255,255,.88)"; g.fillRect(cx - 78, cy - 24, 156, 48); text(g, site.split(" ")[0], cx, cy + 1, 27, "#1d4482", "center", 140); }
    }
    g.save(); g.beginPath(); g.rect(640, 130, 770, 330); g.clip(); g.fillStyle = "#12305f"; g.fillRect(640, 130, 770, 330);
    g.translate(640, 0); skyline(g, 770, 300, 130, "#3d78b8", 21); skyline(g, 770, 330, 80, "#dbe7f0", 12); g.restore();
    g.fillStyle = "#12305f"; g.fillRect(640, 330, 770, 130); g.fillStyle = LIME; g.fillRect(640, 326, 770, 7);
    text(g, "ALPINE SKI PRO", 1025, 378, 72, "#ffffff"); text(g, `${site}  ·  ${event}`, 1025, 432, 30, "#cfe0ee");
    seams(2048, 600, 512);
  });
  area(0, 1400, 704, 500, () => {
    fall(500, 704, "#1a3262", "#386697");
    skyline(g, 704, 400, 150, "#4f88c3", 31); skyline(g, 704, 470, 90, "#dfeaf2", 17);
    slash(420, 46, 500, LIME, .42); slash(474, 14, 500, ICE, .42);
    text(g, "ALPINE SKI PRO", 30, 70, 44, "#ffffff", "left"); text(g, site, 30, 122, 28, "#cfe0ee", "left");
    seams(704, 500, 234);
  });
  area(704, 1400, 704, 500, () => {
    fall(500, 704, "#30598b", "#1c375e");
    // Clear PVC window: snow and sky seen through haze.
    for (const x of [70, 392]) {
      const f = g.createLinearGradient(0, 110, 0, 290); f.addColorStop(0, "#a9cfe9"); f.addColorStop(.55, "#e9f1f6"); f.addColorStop(1, "#dfe8ee");
      g.fillStyle = f; g.fillRect(x, 110, 242, 180);
      g.strokeStyle = "#e8edf1"; g.lineWidth = 8; g.strokeRect(x, 110, 242, 180);
      g.fillStyle = "rgba(255,255,255,.35)"; g.beginPath(); g.moveTo(x + 40, 114); g.lineTo(x + 92, 114); g.lineTo(x + 32, 286); g.lineTo(x + 4, 286); g.fill();
    }
    g.fillStyle = LIME; g.fillRect(0, 345, 704, 7);
    seams(704, 500, 352);
  });
  area(1420, 1404, 600, 90, () => { g.fillStyle = NAVY; g.fillRect(0, 0, 600, 90); g.fillStyle = LIME; g.fillRect(0, 80, 600, 10); text(g, "START", 300, 42, 78, "#ffffff"); });
  SWATCHES.forEach((c, k) => area(1420 + k % 5 * 120, 1500 + Math.floor(k / 5) * 120, 110, 110, () => { g.fillStyle = c; g.fillRect(0, 0, 110, 110); }));
  area(0, 1906, 2048, 142, () => {
    g.fillStyle = "#2c64ad"; g.fillRect(0, 0, 2048, 142); g.fillStyle = "#245493"; g.fillRect(0, 0, 2048, 70);
    [[256, "ALPINE SKI PRO"], [768, site], [1280, event], [1792, "ALPINE SKI PRO"]].forEach(([x, s]) => text(g, String(s), Number(x), 107, 40, "#ffffff"));
    g.fillStyle = LIME; for (const x of [512, 1024, 1536]) g.fillRect(x - 5, 76, 10, 66);
    g.fillStyle = "rgba(5,14,35,.5)"; for (let k = 0; k < 16; k++) g.fillRect(k * 128 - 2, 0, 4, 142);
  });
  return canvas;
}
/** Start list on the desk screens. Bib numbers and countries only: no invented times. */
function paintResults(site: string, event: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 640; canvas.height = 384;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#0b1a36"; g.fillRect(0, 0, 640, 384);
  g.fillStyle = "#1d4482"; g.fillRect(0, 0, 640, 54);
  text(g, `START LIST  ·  ${event}`, 18, 28, 26, "#ffffff", "left"); text(g, site, 622, 28, 20, "#cfe0ee", "right");
  [[27, "ON COURSE NEXT"], [41, "IN THE START HOUSE"], [12, "WARMING UP"], [33, "WARMING UP"], [5, "WARMING UP"]].forEach(([bib, state], k) => {
    const y = 88 + k * 60;
    g.fillStyle = k ? "rgba(255,255,255,.07)" : LIME; g.fillRect(14, y - 24, 612, 50);
    text(g, String(bib), 60, y + 1, 30, k ? "#ffffff" : "#12264d"); text(g, String(state), 130, y + 1, 22, k ? "#cfe0ee" : "#12264d", "left");
  });
  return canvas;
}
