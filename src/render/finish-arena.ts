import * as pc from "playcanvas";
import { courseCenterX, courseNetX, courseSite, terrainHeight } from "../game/course";
import { finishCompound, STAND, type FinishCompound, type StandBlock } from "../game/finish-compound";
import { formatTime } from "../game/race";
import type { Place } from "../game/rivals";
import type { Course, Quality } from "../game/types";
import { material, rng } from "./geometry";
import { WavingFlags, type Flag } from "./waving-flags";
import { MeshBatch, type Rect, type V3 } from "./mesh-batch";
import { appendPerson, LOOKS, peopleAtlas, peopleColumn, peopleMaterial, showPeopleColumn } from "./people-atlas";
import { cardMesh, type CardBatch } from "./conifer-cards";

/**
 * The finish area: gantry, padded fence, stands and public, giant screen,
 * team tents, race control, camera tower and flags. Scenery only; the timing
 * cells and the finish line stay in World.finishArena.
 *
 * Everything that shares a material is one mesh, so the whole area costs
 * about twenty draw calls. Invented event identity, no real sponsor.
 */
const NAVY = "#1b3a78", LIME = "#a9cb3c", ICE = "#8fc4e6";
export const SITE_TITLES: Record<string, string> = {
  cortina: "CORTINA D'AMPEZZO", planai: "SCHLADMING", adelboden: "ADELBODEN", wengen: "WENGEN",
};
export const EVENT_TITLES: Record<string, string> = { SG: "SUPER-G", GS: "GIANT SLALOM", SL: "SLALOM", DH: "DOWNHILL" };
/** Red card = look 5: the course workers' jacket. */
const WORKER = 5;
const PEOPLE_GROUPS = 3;
const PRINT = 2048;

const px = (x: number, y: number, w: number, h: number): Rect =>
  [(x + 3) / PRINT, (y + 3) / PRINT, (x + w - 3) / PRINT, (y + h - 3) / PRINT];
/** Regions of the printed-fabric sheet. */
const SHEET = {
  gantry: px(0, 0, 2048, 150), pads: px(0, 160, 2048, 170), skirt: px(0, 340, 2048, 170),
  teams: px(0, 520, 680, 100), mixed: px(684, 520, 680, 100), control: px(1368, 520, 680, 100),
  column: px(0, 630, 512, 560), backdrop: px(520, 630, 1100, 560), navy: px(1640, 640, 180, 180),
  window: px(1640, 830, 380, 200), white: px(1840, 640, 180, 180), red: px(1640, 1040, 380, 140),
};

export class FinishArena {
  readonly root = new pc.Entity("Finish arena");
  readonly materials: pc.StandardMaterial[] = [];
  readonly textures: pc.Texture[] = [];
  readonly compound: FinishCompound;
  readonly stats = { spectators: 0, workers: 0, drawCalls: 0 };
  private readonly random = rng(9120);
  private readonly origin: V3;
  private people: pc.StandardMaterial[] = [];
  private workers: pc.StandardMaterial | null = null;
  private flags: WavingFlags | null = null;
  private screen: { canvas: HTMLCanvasElement; texture: pc.Texture } | null = null;
  private screenKey = "";
  private screenAge = 9;
  private time = 0;

  constructor(private readonly app: pc.Application, parent: pc.Entity, private readonly course: Course,
    private readonly quality: Quality, human: pc.Asset | null) {
    parent.addChild(this.root);
    const c = this.compound = finishCompound(course);
    this.origin = [c.line.x, c.ground(0, 0), c.line.z];

    const metal = new MeshBatch(), print = new MeshBatch(), deck = new MeshBatch(), white = new MeshBatch(), dark = new MeshBatch();
    this.gantry(metal, print);
    this.fence(print);
    for (const block of [...c.sideStand, ...c.endStand]) this.stand(block, metal, print, deck, dark);
    this.giantScreen(metal, dark);
    this.tents(metal, print, white);
    this.raceControl(print, dark, metal);
    this.cameraTower(metal, print, deck, dark);
    this.leaderCorner(print, metal);

    const printed = this.mat("Finish printed fabric", "#ffffff", 0, .22);
    printed.diffuseMap = this.sheet();
    printed.cull = pc.CULLFACE_NONE; printed.twoSidedLighting = true; printed.update();
    const canopy = this.mat("Finish tent membrane", "#eef1f3", 0, .3);
    canopy.cull = pc.CULLFACE_NONE; canopy.twoSidedLighting = true;
    // Light comes through a white membrane.
    canopy.emissive.set(.10, .105, .115); canopy.update();
    metal.build(app, this.root, "Finish aluminium structures", this.mat("Finish aluminium", "#aeb7bd", .82, .62));
    deck.build(app, this.root, "Finish stand floors", this.mat("Finish stand plywood", "#5f5a52", 0, .18));
    print.build(app, this.root, "Finish printed fabric", printed);
    white.build(app, this.root, "Finish tents", canopy);
    dark.build(app, this.root, "Finish dark parts", this.mat("Finish dark housing", "#14181d", .1, .35));
    this.flagRow();
    this.crowd(human);
    this.stats.drawCalls = this.root.children.length;
  }

  private mat(name: string, hex: string, metal = 0, gloss = .3) {
    const m = material(name, hex, metal, gloss);
    this.materials.push(m);
    return m;
  }
  /** World position of a point of the layout. */
  private at(u: number, v: number, y: number): V3 { return [this.origin[0] + u, y, this.origin[2] + v]; }
  private ground(u: number, v: number) { return this.compound.ground(u, v); }

  /** Aluminium truss gantry with a fabric header, over the line. */
  private gantry(metal: MeshBatch, print: MeshBatch) {
    const half = this.compound.line.half + 1.45;
    let top = -Infinity;
    for (let k = -6; k <= 6; k++) top = Math.max(top, this.ground(k * half / 6, 0));
    const low = top + 4.7, high = low + 1.75;
    for (const side of [-1, 1]) {
      const u = side * half, foot = this.ground(u, 0) - .1;
      metal.truss(this.at(u, 0, foot), this.at(u, 0, high + .25), .62, .034, .017);
      // Round foam pad around the tower, taller than a skier.
      const pad = foot + 2.7;
      print.grid(20, 3, (a, t) => {
        const w = a * Math.PI * 2 * side, r = .62 * (t < .5 ? 1 : 1 - .12 * (t - .5));
        return this.at(u + Math.cos(w) * r, Math.sin(w) * r, foot + (pad - foot) * t);
      }, SHEET.column);
      for (const dz of [-3.6, 3.6]) metal.tube(this.at(u, 0, low), this.at(u + side * 1.6, dz, this.ground(u + side * 1.6, dz)), .02, 4);
    }
    metal.truss(this.at(-half, 0, high - .1), this.at(half, 0, high - .1), .62, .034, .017);
    // Printed header, slightly curved like stretched fabric, on both faces.
    for (const face of [-1, 1])
      print.grid(24, 4, (a, t) => {
        const u = (a - .5) * 2 * (half + .5) * face, belly = .05 * Math.sin(Math.PI * t);
        return this.at(u, face * (.46 + belly), low + (high - low) * t);
      }, SHEET.gantry);
    print.box(this.at(0, 0, low + .02), [2 * half + 1, .04, .92], 0, SHEET.navy);
  }

  /** Inflated safety cushions around the runout, one cell every two metres. */
  private fence(print: MeshBatch) {
    const [x0, , z0] = this.origin;
    print.cushions(this.compound.barrier(1).map(([u, v]) => [x0 + u, z0 + v] as const),
      (x, z) => this.ground(x - x0, z - z0), SHEET.pads);
  }

  /** Point of a stand: s along its width, d backwards from the front, y. */
  private local(b: StandBlock, s: number, d: number, y: number): V3 {
    const fu = Math.sin(b.facing), fv = Math.cos(b.facing);
    return this.at(b.u - fu * d + fv * s, b.v - fv * d - fu * s, y);
  }
  private floor(b: StandBlock, s: number, d: number) {
    const p = this.local(b, s, d, 0);
    return this.ground(p[0] - this.origin[0], p[2] - this.origin[2]);
  }
  /** Tubular grandstand: scaffold, floors, benches, rails and printed skirt. */
  private stand(b: StandBlock, metal: MeshBatch, print: MeshBatch, deck: MeshBatch, dark: MeshBatch) {
    const { width, rows, rowDepth, rowRise } = STAND, w = width / 2, yaw = b.facing;
    for (let r = 0; r < rows; r++) {
      const d = (r + .5) * rowDepth, y = b.level + r * rowRise;
      deck.box(this.local(b, 0, d, y - .03), [width, .06, rowDepth], yaw);
      // Bench on the back half of the row, with its low backrest.
      for (const [from, to] of [[-w + .3, -.6], [.6, w - .3]]) {
        dark.box(this.local(b, (from + to) / 2, d + .16, y + .42), [to - from, .05, .32], yaw);
        dark.box(this.local(b, (from + to) / 2, d + .34, y + .60), [to - from, .26, .035], yaw);
      }
      if (r) dark.box(this.local(b, 0, r * rowDepth, y - rowRise / 2), [width, rowRise - .08, .02], yaw);
    }
    const back = rows * rowDepth, top = b.level + (rows - 1) * rowRise;
    // Rails: front, both sides, back.
    for (const s of [-w, w]) for (const h of [.55, 1.05])
      metal.tube(this.local(b, s, 0, b.level + h), this.local(b, s, back, top + h), .022, 5);
    for (const h of [.5, 1.1, 1.7]) metal.tube(this.local(b, -w, back, top + h), this.local(b, w, back, top + h), .022, 5);
    // Scaffold legs with diagonal bracing.
    const bays = 5, frames = 4;
    for (let f = 0; f < frames; f++) {
      const d = back * f / (frames - 1), deckY = b.level + Math.min(rows - 1, d / rowDepth) * rowRise;
      for (let k = 0; k <= bays; k++) {
        const s = -w + width * k / bays, foot = this.floor(b, s, d) - .05;
        metal.tube(this.local(b, s, d, foot), this.local(b, s, d, deckY + (f === frames - 1 ? 1.75 : k === 0 || k === bays ? 1.1 : 0)), .03, 5);
        if (k < bays && deckY - foot > .7) metal.tube(this.local(b, s, d, foot + .15),
          this.local(b, s + width / bays, d, deckY - .1), .018, 3);
        if (f && (k === 0 || k === bays) && deckY - foot > .7)
          metal.tube(this.local(b, s, d, foot + .15), this.local(b, s, d - back / (frames - 1), deckY - .5), .018, 3);
      }
    }
    // Printed skirt from the handrail to the snow, in front.
    print.grid(20, 2, (a, t) => {
      const s = (a - .5) * width, low = Math.min(b.level - .1, this.floor(b, s, 0) - .02);
      const y = t < .75 ? low + (b.level + .1 - low) * t / .75 : b.level + .1 + .95 * (t - .75) / .25;
      return this.local(b, s, t === 0 ? .02 : -.02, y);
    }, SHEET.skirt);
    // Closed sides under the floor, plain navy.
    for (const s of [-w, w])
      print.grid(8, 1, (a, t) => {
        const d = a * back, low = this.floor(b, s, d) - .02, high = b.level + Math.min(rows - 1, a * rows) * rowRise + .1;
        return this.local(b, s * 1.002, d, low + (Math.max(low, high) - low) * t);
      }, SHEET.navy);
  }

  /** LED wall on two truss towers. The picture is drawn by showRace. */
  private giantScreen(metal: MeshBatch, dark: MeshBatch) {
    const { screen, screenFacing: yaw } = this.compound, { width, height } = screen;
    const fu = Math.sin(yaw), fv = Math.cos(yaw), base = this.ground(screen.u, screen.v);
    const centre = base + 2.9 + height / 2;
    const place = (s: number, d: number, y: number) => this.at(screen.u + fv * s + fu * d, screen.v - fu * s + fv * d, y);
    dark.box(place(0, -.34, centre), [width + .34, height + .34, .4], yaw);
    // Raised bezel: the LED face sits 14 cm in front of its housing.
    for (const [s, y, bw, bh] of [[0, height / 2 + .1, width + .34, .14], [0, -height / 2 - .1, width + .34, .14], [width / 2 + .1, 0, .14, height + .3], [-width / 2 - .1, 0, .14, height + .3]])
      dark.box(place(s, -.08, centre + y), [bw, bh, .24], yaw);
    for (const s of [-width * .36, width * .36]) {
      const p = place(s, -.75, 0), foot = this.ground(p[0] - this.origin[0], p[2] - this.origin[2]) - .1;
      metal.truss(place(s, -.75, foot), place(s, -.75, centre + height / 2 + .5), .55, .034, .017);
      metal.tube(place(s, -.75, centre), place(s, -3.6, foot), .03, 5);
      dark.box(place(s, -2.4, foot + .45), [1.2, .9, 1.2], yaw);
    }
    const canvas = document.createElement("canvas");
    canvas.width = 1024; canvas.height = 576;
    const texture = new pc.Texture(this.app.graphicsDevice, { name: "Finish giant screen", mipmaps: true, anisotropy: 4,
      minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR });
    texture.setSource(canvas);
    this.textures.push(texture);
    const led = this.mat("Finish giant screen", "#050608", 0, .5);
    led.emissiveMap = texture; led.emissive.set(1.15, 1.15, 1.15); led.useFog = false; led.update();
    const face = new MeshBatch(), l = -width / 2, r = width / 2, lo = centre - height / 2, hi = centre + height / 2;
    face.quad(place(l, 0, lo), place(r, 0, lo), place(r, 0, hi), place(l, 0, hi));
    face.build(this.app, this.root, "Finish giant screen", led, false);
    this.screen = { canvas, texture };
    this.showRace({ missed: 0, rank: 0 });
  }

  /** Pagoda tents for the teams and the media, opposite the side stand. */
  private tents(metal: MeshBatch, print: MeshBatch, white: MeshBatch) {
    const side = -this.compound.standSide, last = this.compound.end - 14;
    const rows = [14, 21, 28, 35, 42].filter(v => v < last);
    rows.forEach((v, index) => {
      const u = side * (this.compound.lane(v, side) + 5.6), h = 2.6;
      let floor = -Infinity;
      for (const a of [-h, 0, h]) for (const b of [-h, 0, h]) floor = Math.max(floor, this.ground(u + a, v + b));
      floor += .08;
      const eave = floor + 2.45, apex = floor + 5.1;
      print.box(this.at(u, v, floor - .07), [2 * h, .14, 2 * h], 0, SHEET.navy);
      for (const a of [-h, h]) for (const b of [-h, h])
        metal.tube(this.at(u + a, v + b, this.ground(u + a, v + b) - .1), this.at(u + a, v + b, eave), .045, 6);
      // Four sagging sides rising to a point.
      for (let q = 0; q < 4; q++) {
        const c = Math.cos(q * Math.PI / 2), s = Math.sin(q * Math.PI / 2);
        white.grid(6, 8, (a, t) => {
          const r = h * 1.06 * (1 - t), x = (a - .5) * 2 * r, y = eave + (apex - eave) * Math.pow(t, 2.1);
          return this.at(u + x * c + r * s, v - x * s + r * c, y);
        });
        print.grid(1, 1, (a, t) => {
          const r = h * 1.065, x = (a - .5) * 2 * r;
          return this.at(u + x * c + r * s, v - x * s + r * c, eave - .42 + .45 * t);
        }, index % 2 ? SHEET.mixed : SHEET.teams);
      }
      // Back and one side wall; open towards the runout.
      white.quad(this.at(u + side * h, v - h, floor), this.at(u + side * h, v + h, floor),
        this.at(u + side * h, v + h, eave), this.at(u + side * h, v - h, eave));
      white.quad(this.at(u - h, v + h, floor), this.at(u + h, v + h, floor), this.at(u + h, v + h, eave), this.at(u - h, v + h, eave));
      print.box(this.at(u + side * .4, v, floor + .5), [.7, 1, 2.6], 0, SHEET.navy);
    });
  }

  /** Timing cabin with a window on the line. */
  private raceControl(print: MeshBatch, dark: MeshBatch, metal: MeshBatch) {
    const side = -this.compound.standSide, u = side * (this.compound.lane(0, side) + 4.6), v = 1.5;
    let floor = -Infinity;
    for (const a of [-1.3, 1.3]) for (const b of [-3, 0, 3]) floor = Math.max(floor, this.ground(u + a, v + b));
    floor += .3;
    print.box(this.at(u, v, floor + 1.35), [2.6, 2.7, 6.2], 0, SHEET.white);
    dark.box(this.at(u, v, floor + 2.78), [2.9, .14, 6.5]);
    dark.box(this.at(u, v, floor - .3), [2.4, .6, 6]);
    const face = u - side * 1.315, a = v - side * 2.7, b = v + side * 2.7;
    print.quad(this.at(face, a, floor + 1.05), this.at(face, b, floor + 1.05), this.at(face, b, floor + 2.15), this.at(face, a, floor + 2.15), SHEET.window);
    print.quad(this.at(face, a, floor + .15), this.at(face, b, floor + .15), this.at(face, b, floor + .9), this.at(face, a, floor + .9), SHEET.control);
    for (const [z, h] of [[-2.4, 2.4], [-1.9, 1.5]]) metal.tube(this.at(u, v + z, floor + 2.8), this.at(u, v + z, floor + 2.8 + h), .018, 4);
  }

  /** Scaffold tower with a broadcast camera on the line of the finish. */
  private cameraTower(metal: MeshBatch, print: MeshBatch, deck: MeshBatch, dark: MeshBatch) {
    const side = this.compound.standSide, u = side * (this.compound.lane(-7, side) + 3), v = -7, h = 1.1;
    let floor = -Infinity;
    for (const a of [-h, h]) for (const b of [-h, h]) floor = Math.max(floor, this.ground(u + a, v + b));
    const top = floor + 3.6;
    for (const a of [-h, h]) for (const b of [-h, h])
      metal.tube(this.at(u + a, v + b, this.ground(u + a, v + b) - .1), this.at(u + a, v + b, top + 1.1), .03, 6);
    for (let q = 0; q < 4; q++) {
      const c = [[-h, -h], [h, -h], [h, h], [-h, h]], [a0, b0] = c[q], [a1, b1] = c[(q + 1) % 4];
      for (const [y0, y1] of [[floor + .2, floor + 1.8], [floor + 1.8, top - .1]])
        metal.tube(this.at(u + a0, v + b0, y0), this.at(u + a1, v + b1, y1), .018, 4);
      print.grid(1, 1, (a, t) => this.at(u + a0 + (a1 - a0) * a, v + b0 + (b1 - b0) * a, top + .08 + .95 * t), SHEET.navy);
    }
    deck.box(this.at(u, v, top), [2 * h, .08, 2 * h]);
    // Studio camera on its pedestal, turned up the hill.
    metal.tube(this.at(u - side * .35, v - .3, top), this.at(u - side * .35, v - .3, top + 1.2), .06, 8);
    dark.box(this.at(u - side * .35, v - .35, top + 1.42), [.34, .42, .75], side * .5);
    dark.box(this.at(u - side * .6, v - .92, top + 1.42), [.24, .24, .5], side * .5);
  }

  /** Interview backdrop and the leader's chair, inside the closed end. */
  private leaderCorner(print: MeshBatch, metal: MeshBatch) {
    const side = this.compound.standSide, u = side * 16.5, v = this.compound.end - 5.6, yaw = Math.PI - side * .35;
    const fu = Math.sin(yaw), fv = Math.cos(yaw), floor = Math.max(...[-3, 0, 3].map(s => this.ground(u + fv * s, v - fu * s))) + .16;
    const place = (s: number, d: number, y: number) => this.at(u + fv * s + fu * d, v - fu * s + fv * d, floor + y);
    print.box(place(0, .6, -.45), [6.4, .9, 3], yaw, SHEET.navy);
    print.quad(place(-3, -.8, .05), place(3, -.8, .05), place(3, -.8, 2.65), place(-3, -.8, 2.65), SHEET.backdrop);
    print.quad(place(3, -.84, .05), place(-3, -.84, .05), place(-3, -.84, 2.65), place(3, -.84, 2.65), SHEET.navy);
    for (const s of [-3, 3]) metal.tube(place(s, -.82, -.4), place(s, -.82, 2.72), .035, 6);
    metal.tube(place(-3, -.82, 2.7), place(3, -.82, 2.7), .035, 6);
    // Moulded armchair.
    print.pad(place(1.4, .5, .42), [.8, .2, .78], SHEET.red, yaw);
    print.pad(place(1.4, .14, .86), [.8, .85, .18], SHEET.red, yaw, .38, .12);
    for (const s of [.98, 1.82]) print.pad(place(s, .46, .55), [.14, .34, .74], SHEET.red, yaw);
  }

  /** Flags of ski nations behind the end stand. */
  private flagRow() {
    const flags: Flag[] = [], top = (STAND.rows - 1) * STAND.rowRise + 1.75, back = STAND.rows * STAND.rowDepth;
    const poles = new MeshBatch();
    for (const block of [...this.compound.endStand, ...this.compound.sideStand])
      for (const s of [-.36, .02, .4]) {
        if (flags.length >= 18) break;
        const foot = this.local(block, s * STAND.width, back + .05, block.level + top - 1.4);
        const head: V3 = [foot[0], foot[1] + 4.6, foot[2]];
        poles.tube(foot, head, .026, 6);
        flags.push({ at: head, yaw: .55, phase: flags.length * 1.7, nation: flags.length });
      }
    poles.build(this.app, this.root, "Finish flag poles", this.mat("Finish flag pole", "#d9dde0", .3, .5));
    this.flags = new WavingFlags(this.app, this.root, flags);
    this.materials.push(this.flags.material);
    this.textures.push(this.flags.texture);
  }

  /** Public in the stands and along the fence, workers along the piste. */
  private crowd(human: pc.Asset | null) {
    const atlas = peopleAtlas(this.app, human, this.quality);
    if (!atlas) return;
    const batches: CardBatch[] = Array.from({ length: PEOPLE_GROUPS }, () => ({ p: [], n: [], uv: [], c: [], i: [] }));
    const r = this.random, c = this.compound;
    const add = (p: V3, yaw: number) => {
      const look = r() < .97 ? Math.floor(r() * LOOKS.length) : 0;
      appendPerson(batches[Math.floor(r() * PEOPLE_GROUPS)], p[0], p[1], p[2], yaw + (r() - .5) * .5, look, [.62 + r() * .42, .62 + r() * .42, .62 + r() * .42]);
      this.stats.spectators++;
    };
    const share = this.quality === "low" ? .55 : .86;
    for (const block of [...c.sideStand, ...c.endStand])
      for (let row = 0; row < STAND.rows; row++)
        for (let s = -STAND.width / 2 + .45; s < STAND.width / 2 - .3; s += .56) {
          // The middle aisle stays free, and seats fill from the front.
          if (Math.abs(s) < .55 || r() > share - row * .018) continue;
          add(this.local(block, s + (r() - .5) * .16, (row + .42) * STAND.rowDepth + (r() - .5) * .1, block.level + row * STAND.rowRise), block.facing);
        }
    // Standing public behind the cushions, on both sides of the line.
    for (const side of [-1, 1]) for (const rank of [0, 1])
      for (let v = -34; v < (side === c.standSide ? 4 : 11); v += .62) {
        if (r() > .62 - rank * .2 || (side === c.standSide ? Math.abs(v + 7) < 2.4 : Math.abs(v - 1.5) < 4.4)) continue;
        const u = side * (c.lane(v, side) + 1.05 + rank * .72 + r() * .2);
        add(this.at(u, v, this.ground(u, v)), Math.atan2(-side, -.75));
      }
    batches.forEach((batch, k) => {
      if (!batch.i.length) return;
      const m = peopleMaterial(atlas, "Finish public " + k);
      this.materials.push(m); this.people.push(m);
      this.cards("Finish public " + k, batch, m);
    });
    this.pisteWorkers(atlas);
  }
  private cards(name: string, batch: CardBatch, m: pc.Material) {
    const e = new pc.Entity(name);
    e.addComponent("render", { meshInstances: [new pc.MeshInstance(cardMesh(this.app.graphicsDevice, batch), m)] });
    e.render!.castShadows = false;
    this.root.addChild(e);
  }
  /** Gate judges in pairs behind the nets, and public on the last slope. */
  private pisteWorkers(atlas: NonNullable<ReturnType<typeof peopleAtlas>>) {
    const m = this.workers = peopleMaterial(atlas, "Course workers"), r = this.random, length = this.course.length;
    this.materials.push(m);
    const chunks = new Map<number, CardBatch>();
    const stand = (z: number, side: number, out: number, look: number) => {
      const x = courseCenterX(z, this.course) + side * (courseNetX(z, side, this.course) + out);
      const key = Math.floor(z / 140), batch = chunks.get(key) ?? { p: [], n: [], uv: [], c: [], i: [] };
      chunks.set(key, batch);
      // Facing up the hill and into the piste, as the racer arrives.
      appendPerson(batch, x, terrainHeight(x, z, this.course), z, Math.atan2(-side * .8, -1) + (r() - .5) * .4, look, look === WORKER ? [1, 1, 1] : [.62 + r() * .42, .62 + r() * .42, .62 + r() * .42]);
    };
    this.course.gates.forEach((gate, i) => {
      if (i % 2) return;
      const side = Math.sign(gate.x - courseCenterX(gate.z, this.course)) || 1;
      stand(gate.z + 3, side, 1.3, WORKER); stand(gate.z + 4.1, side, 1.9, WORKER);
      this.stats.workers += 2;
    });
    for (let z = Math.max(60, length - 420); z < length - 48; z += 9 + r() * 14) {
      const side = r() < .5 ? -1 : 1, group = 2 + Math.floor(r() * 7);
      for (let k = 0; k < group; k++) { stand(z + k * .62, side, 1.1 + r() * 1.6, Math.floor(r() * LOOKS.length)); this.stats.spectators++; }
    }
    for (const [key, batch] of chunks) this.cards("People along the piste " + key, batch, m);
  }

  /** Text of the giant screen. `picture` is the current game image, if shown. */
  /** `live`: the frame just drawn. High and ultra film the race, seven pictures
   * a second, and the clock waits for the next picture instead of blanking it.
   * Otherwise only the texts change, twenty times a second at most. */
  showRace(race: { missed: number; rank: number; speed?: number; name?: string; clock?: string; places?: readonly Place[] }, live?: HTMLCanvasElement) {
    if (!this.screen) return;
    const { canvas, texture } = this.screen, key = JSON.stringify(race);
    const picture = this.quality === "low" || this.quality === "medium" ? undefined : live;
    if (picture ? this.screenAge < .14 : this.screenAge < .05 || key === this.screenKey) return;
    this.screenKey = key; this.screenAge = 0;
    const g = canvas.getContext("2d")!, w = canvas.width, h = canvas.height;
    const site = SITE_TITLES[courseSite(this.course) ?? ""] ?? "ALPINE SKI PRO", event = EVENT_TITLES[this.course.id];
    const back = g.createLinearGradient(0, 0, w, h);
    back.addColorStop(0, "#0d2148"); back.addColorStop(1, "#071127");
    g.fillStyle = back; g.fillRect(0, 0, w, h);
    if (picture) try {
      // Framed on the skier, a little below the middle of the game's picture, and
      // closer when the result list takes the right of the screen.
      const fw = race.places ? w - 582 : w, fh = h - 264;
      const scale = Math.max(fw / picture.width, fh / picture.height) * (race.places ? 1.35 : 1), cw = fw / scale, ch = fh / scale;
      const top = Math.max(0, Math.min(picture.height - ch, picture.height * .6 - ch / 2));
      g.drawImage(picture, (picture.width - cw) / 2, top, cw, ch, 0, 80, fw, fh);
    } catch { /* keep the plain background */ }
    else { g.fillStyle = LIME; g.beginPath(); g.moveTo(w * .80, 0); g.lineTo(w * .85, 0); g.lineTo(w * .62, h); g.lineTo(w * .57, h); g.fill(); }
    const bar = (x: number, y: number, bw: number, bh: number, fill: string) => { g.fillStyle = fill; g.fillRect(x, y, bw, bh); };
    g.textBaseline = "middle"; g.textAlign = "left";
    bar(0, 0, w, 74, "rgba(9,22,52,.93)"); bar(0, 74, w, 6, LIME);
    g.fillStyle = "#fff"; g.font = "bold 40px Arial, sans-serif"; g.fillText(`${site}  ·  ${event}`, 30, 39);
    g.textAlign = "right"; g.fillStyle = "#ff5a4c"; g.font = "bold 34px Arial, sans-serif"; g.fillText("● LIVE", w - 30, 39);
    // The result list, beside the skier who has just finished.
    race.places?.forEach((p, i) => {
      const x = w - 566, y = 96 + i * 57;
      bar(x, y, 536, 52, p.player ? LIME : "rgba(9,22,52,.9)");
      g.font = "bold 32px Arial, sans-serif"; g.fillStyle = p.player ? "#091634" : "#fff";
      g.textAlign = "right"; g.fillText(String(p.rank), x + 54, y + 28); g.fillText(formatTime(p.time), x + 520, y + 28);
      g.textAlign = "left"; g.fillText(p.name.toUpperCase(), x + 72, y + 28, 270);
    });
    bar(0, h - 178, w, 178, "rgba(9,22,52,.93)"); bar(0, h - 184, w, 6, ICE);
    g.textAlign = "left"; g.fillStyle = "#fff"; g.font = "bold 46px Arial, sans-serif";
    g.fillText(`27  ${(race.name ?? "ALPINE SKI PRO").toUpperCase()}`, 30, h - 134, 470);
    g.font = "32px Arial, sans-serif"; g.fillStyle = "#b9d3ea";
    g.fillText(race.missed ? "DISQUALIFIED" : race.rank > 0 ? `RANK ${race.rank}` : race.speed ? `${race.speed} km/h` : "ON COURSE", 30, h - 56);
    g.textAlign = "right"; g.font = "bold 118px Arial, sans-serif"; g.fillStyle = race.missed ? "#ff8f82" : race.rank === 1 ? "#c9ec63" : "#fff";
    g.fillText(race.clock ?? "0.00", w - 30, h - 86);
    texture.upload();
  }

  /** `eye` is the game camera; `focusZ` the skier. */
  update(dt: number, focusZ: number | undefined, eye?: pc.Vec3) {
    this.time += dt; this.screenAge += dt;
    const distance = focusZ === undefined ? 1e9 : focusZ - this.compound.line.z;
    if (this.workers) showPeopleColumn(this.workers, peopleColumn(this.time, false));
    if (distance < -600) return;
    // The public gets up for the last hundred metres and the runout.
    const excited = distance > -130;
    this.people.forEach((m, k) => showPeopleColumn(m, peopleColumn(this.time, excited && (k < 2 || distance > 0), k * 1.37)));
    if (!eye || Math.abs(eye.z - this.compound.line.z) < 420) this.flags?.update(dt);
  }
  private texture(name: string, canvas: HTMLCanvasElement) {
    const t = new pc.Texture(this.app.graphicsDevice, { name, mipmaps: true, anisotropy: 8, minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR });
    t.setSource(canvas);
    this.textures.push(t);
    return t;
  }
  private sheet() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = PRINT;
    const g = canvas.getContext("2d")!, site = SITE_TITLES[courseSite(this.course) ?? ""] ?? "ALPINE SKI PRO";
    const area = (x: number, y: number, w: number, h: number, paint: () => void) => {
      g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); paint(); g.restore();
    };
    const fill = (c: string, w: number, h: number) => { g.fillStyle = c; g.fillRect(0, 0, w, h); };
    const slash = (x: number, w: number, h: number, c: string) => {
      g.fillStyle = c; g.beginPath(); g.moveTo(x + h * .5, 0); g.lineTo(x + h * .5 + w, 0); g.lineTo(x + w, h); g.lineTo(x, h); g.fill();
    };
    const text = (s: string, x: number, y: number, size: number, c: string, align: CanvasTextAlign = "center") => {
      g.font = `bold ${size}px Arial, sans-serif`; g.textAlign = align; g.textBaseline = "middle"; g.fillStyle = c; g.fillText(s, x, y);
    };
    g.fillStyle = NAVY; g.fillRect(0, 0, PRINT, PRINT);
    area(0, 0, 2048, 150, () => {
      fill(NAVY, 2048, 150);
      for (const x of [560, 1330]) { slash(x, 46, 150, LIME); slash(x + 62, 16, 150, ICE); }
      text("FINISH", 1024, 80, 128, "#ffffff"); text(site, 285, 80, 46, "#ffffff"); text("ALPINE SKI PRO", 1745, 80, 52, "#ffffff");
    });
    // Fence cushions: the top of the area is their back, the lower half their face.
    area(0, 160, 2048, 170, () => {
      fill("#2c64ad", 2048, 170); g.fillStyle = "#245493"; g.fillRect(0, 0, 2048, 84);
      for (const [x, s] of [[256, "ALPINE SKI PRO"], [768, site], [1280, "ALPINE SKI PRO"], [1792, EVENT_TITLES[this.course.id]]] as const)
        text(s, x, 128, 46, "#ffffff");
      g.fillStyle = LIME; for (const x of [512, 1024, 1536]) g.fillRect(x - 5, 92, 10, 78);
      // Seams between the cells.
      g.fillStyle = "rgba(5,14,35,.5)"; for (let k = 0; k < 16; k++) g.fillRect(k * 128 - 2, 0, 4, 170);
    });
    area(0, 340, 2048, 170, () => {
      fill(NAVY, 2048, 170); slash(420, 60, 170, LIME); slash(500, 18, 170, ICE); slash(1500, 60, 170, LIME); slash(1480, 14, 170, ICE);
      text(site, 1010, 60, 76, "#ffffff"); text(EVENT_TITLES[this.course.id], 210, 60, 52, "#ffffff"); text("ALPINE SKI PRO", 1800, 60, 46, "#ffffff");
      g.fillStyle = "rgba(4,10,26,.35)"; g.fillRect(0, 128, 2048, 42);
    });
    for (const [x, s] of [[0, "TEAMS"], [684, "MEDIA"], [1368, "TIMING  ·  RACE CONTROL"]] as const)
      area(x, 520, 680, 100, () => { fill(NAVY, 680, 100); g.fillStyle = LIME; g.fillRect(0, 88, 680, 12); text(s, 340, 46, 50, "#ffffff"); });
    area(0, 630, 512, 560, () => {
      fill(NAVY, 512, 560); for (const x of [-150, 106, 362]) { slash(x, 70, 560, LIME); slash(x + 88, 20, 560, ICE); }
    });
    area(520, 630, 1100, 560, () => {
      fill("#f1f4f6", 1100, 560);
      for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
        const left = 110 + x * 220, line = 56 + y * 112;
        if ((x + y) % 2) text("ALPINE", left, line - 12, 34, NAVY), text("SKI PRO", left, line + 20, 26, "#4a7fb0");
        else { g.fillStyle = NAVY; g.fillRect(left - 92, line - 38, 184, 76); text(site.split(" ")[0], left, line, 34, "#ffffff"); }
      }
    });
    area(1640, 640, 180, 180, () => fill(NAVY, 180, 180));
    area(1840, 640, 180, 180, () => fill("#e4e8ea", 180, 180));
    area(1640, 830, 380, 200, () => {
      const glass = g.createLinearGradient(0, 0, 0, 200);
      glass.addColorStop(0, "#5d7f97"); glass.addColorStop(.45, "#1d2f3d"); glass.addColorStop(1, "#111b24");
      g.fillStyle = glass; g.fillRect(0, 0, 380, 200);
      g.fillStyle = "#cfd6d9"; for (const x of [0, 124, 250, 372]) g.fillRect(x, 0, 8, 200); g.fillRect(0, 0, 380, 8); g.fillRect(0, 192, 380, 8);
    });
    area(1640, 1040, 380, 140, () => fill("#c3202c", 380, 140));
    return this.texture("Finish printed fabric", canvas);
  }
}
