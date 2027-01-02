import * as pc from "playcanvas";
import { courseSite } from "../game/course";
import { finishCompound, type FinishCompound } from "../game/finish-compound";
import { formatTime } from "../game/race";
import type { Place } from "../game/rivals";
import type { Course, Quality } from "../game/types";
import { FinishKit, within } from "./finish-kit";
import { BLANK, ICE, LIME, paintFinish, PRINTS, SHEET } from "./finish-prints";
import { CLOCK, raiseFinish } from "./finish-works";
import { material } from "./geometry";
import { drawMesh } from "./mesh-batch";
import { UNIFORM } from "./people/cast";
import type { People } from "./people/people";
import { finishPublic, finishStaff, pistePeople } from "./people/places";
import { canvasTexture, EVENT_TITLES, lettering, type Paint, printed, SITE_TITLES, write } from "./print";
import { finishRow, type SafetyMats, type Snow } from "./safety-mats";
import type { Stand } from "./start-objects";
import { WavingFlags } from "./waving-flags";

/**
 * The finish area (docs/ARRIVEE.md): the arch with its clock, the posts of the
 * line, stands on their scaffolding, the wall of light, tents, the timekeepers'
 * cabin, the cameras' tower and the stage of the best time. Their parts come
 * from scripts/finish; where they go, from finish-works.ts. Scenery only: the
 * timing itself is in finish-timing.ts. Invented event, no real sponsor.
 */
export class FinishArena {
  readonly root = new pc.Entity("Finish arena");
  readonly materials: pc.StandardMaterial[] = [];
  readonly textures: pc.Texture[] = [];
  readonly compound: FinishCompound;
  readonly stats = { spectators: 0, workers: 0, drawCalls: 0 };
  /** The objects of the workshop, for the platforms of the cameras along the piste. */
  kit: FinishKit | null = null;
  private flags: WavingFlags | null = null;
  private screen: { canvas: HTMLCanvasElement; texture: pc.Texture } | null = null;
  private clock: { canvas: HTMLCanvasElement; texture: pc.Texture; shown: string } | null = null;
  private screenKey = "";
  private screenAge = 9;

  constructor(private readonly app: pc.Application, parent: pc.Entity, private readonly course: Course,
    private readonly quality: Quality, people: People | null, mats: SafetyMats | null, file: pc.Asset | null, snow: Snow) {
    parent.addChild(this.root);
    const c = this.compound = finishCompound(course), shadows = quality !== "low";
    if (file) this.raise(file, snow, shadows);
    if (mats) mats.lay(this.root, "Finish safety mats", [finishRow(c)], (x, z) => c.ground(x - c.line.x, z - c.line.z), { castShadows: shadows });
    this.crowd(people);
    this.stats.drawCalls = this.root.children.length;
  }

  private raise(file: pc.Asset, snow: Snow, shadows: boolean) {
    const sheet = printed(this.app, "Finish printed fabric", SHEET.width, SHEET.height, g => paintFinish(g, this.course), true);
    const kit = this.kit = new FinishKit(this.app, file, sheet, PRINTS, BLANK, snow), { clocks, flags } = raiseFinish(kit, this.course, this.compound, shadows);
    this.screen = this.canvas("Finish giant screen", 1024, 576);
    kit.build(this.root, this.lamps("Finish giant screen", this.screen.texture), shadows);
    this.clock = { ...this.canvas("Finish clock", 512, 96), shown: "" };
    this.clockFaces(clocks, this.lamps("Finish clock", this.clock.texture));
    this.flags = new WavingFlags(this.app, this.root, flags);
    this.materials.push(...kit.materials, this.flags.material);
    this.textures.push(sheet, this.flags.texture);
    this.showRace({ missed: 0, rank: 0 });
  }
  private canvas(name: string, width: number, height: number) {
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const texture = canvasTexture(this.app, name, canvas, true);
    this.textures.push(texture);
    return { canvas, texture };
  }
  /** A picture made of lamps: it needs no light. */
  private lamps(name: string, texture: pc.Texture) {
    const m = material(name, "#050608", 0, .5);
    m.emissiveMap = texture; m.emissive.set(1.15, 1.15, 1.15); m.useFog = false; m.update();
    this.materials.push(m);
    return m;
  }
  private clockFaces(clocks: readonly Stand[], lamps: pc.Material) {
    const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [], { wide: w, high: h } = CLOCK;
    for (const s of clocks) {
      const first = positions.length / 3;
      for (const [x, y, u, v] of [[-w, -h, 0, 1], [w, -h, 1, 1], [w, h, 1, 0], [-w, h, 0, 0]]) { positions.push(...within(s, x, y, -.008).at); normals.push(...s.z); uvs.push(u, v); }
      indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
    drawMesh(this.app, this.root, "Finish clock", { positions, normals, uvs, indices }, lamps, false);
  }

  /** Public in the stands and along the fence, those who work at the finish, judges and workers along the piste. */
  private crowd(people: People | null) {
    if (!people) return;
    for (const { who, place, manner, seed, gesture } of [...finishPublic(this.course, this.compound, this.quality), ...finishStaff(this.compound), ...pistePeople(this.course)]) {
      // Two people with the same gesture are not at the same moment of it.
      const person = people.add(who, place, manner, seed);
      if (gesture) person?.play(gesture, -20 * seed);
      this.stats[who in UNIFORM ? "workers" : "spectators"]++;
    }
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
    g.fillStyle = "#fff"; g.font = lettering(52, false); g.fillText(`${site}  ·  ${event}`, 30, 39);
    g.textAlign = "right"; g.fillStyle = "#ff5a4c"; g.font = lettering(44, false); g.fillText("● LIVE", w - 30, 39);
    // The result list, beside the skier who has just finished.
    race.places?.forEach((p, i) => {
      const x = w - 566, y = 96 + i * 57;
      bar(x, y, 536, 52, p.player ? LIME : "rgba(9,22,52,.9)");
      g.font = lettering(42, false); g.fillStyle = p.player ? "#091634" : "#fff";
      g.textAlign = "right"; g.fillText(String(p.rank), x + 54, y + 28); g.fillText(formatTime(p.time), x + 520, y + 28);
      g.textAlign = "left"; g.fillText(p.name.toUpperCase(), x + 72, y + 28, 270);
    });
    bar(0, h - 178, w, 178, "rgba(9,22,52,.93)"); bar(0, h - 184, w, 6, ICE);
    g.textAlign = "left"; g.fillStyle = "#fff"; g.font = lettering(62, false);
    g.fillText(`27  ${(race.name ?? "ALPINE SKI PRO").toUpperCase()}`, 30, h - 134, 470);
    g.font = lettering(46, false); g.fillStyle = "#b9d3ea";
    g.fillText(race.missed ? "DISQUALIFIED" : race.rank > 0 ? `RANK ${race.rank}` : race.speed ? `${race.speed} km/h` : "ON COURSE", 30, h - 56);
    g.textAlign = "right"; g.font = lettering(158, false); g.fillStyle = race.missed ? "#ff8f82" : race.rank === 1 ? "#c9ec63" : "#fff";
    g.fillText(race.clock ?? "0.00", w - 30, h - 86);
    texture.upload();
    this.showClock(race.clock ?? "0.00");
  }
  /** The running time under the arch, in lamps. */
  private showClock(time: string) {
    if (!this.clock || time === this.clock.shown) return;
    const { canvas, texture } = this.clock, g = canvas.getContext("2d")!, { width: w, height: h } = canvas;
    this.clock.shown = time;
    g.fillStyle = "#050607"; g.fillRect(0, 0, w, h);
    write(g, time, w - 26, h * .55, 104, "#ffc531", "right", w - 60, false);
    // The lamps, one by one.
    g.fillStyle = "rgba(4,5,6,.42)";
    for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 1, h);
    for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
    texture.upload();
  }

  /** `focusZ`: the skier. */
  update(dt: number, focusZ: number | undefined) {
    this.screenAge += dt;
    if (focusZ !== undefined && focusZ - this.compound.line.z > -600) this.flags?.update(dt);
  }
  /** From where the finish is seen in this frame. */
  sight(eye: pc.Vec3) { this.kit?.sight(Math.hypot(eye.x - this.compound.line.x, eye.z - this.compound.line.z)); }
}
