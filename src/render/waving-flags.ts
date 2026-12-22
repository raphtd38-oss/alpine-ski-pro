import * as pc from "playcanvas";
import { material } from "./geometry";
import type { V3 } from "./mesh-batch";

/** Order of the flags in the shared texture. */
export const NATION = { ITA: 0, SUI: 1, AUT: 2, FRA: 3, GER: 4, NOR: 5, SWE: 6, FIN: 7, CZE: 8, JPN: 9, USA: 10, POL: 11 } as const;
/** `at` is the top of the pole, `yaw` the direction the wind blows. */
export interface Flag { at: V3; yaw: number; phase: number; nation: number; size?: number }
const COLUMNS = 9, ROWS = 5, POINTS = COLUMNS * ROWS, NATIONS = 12;

/** Cloth flags in the wind, all in one mesh. */
export class WavingFlags {
  readonly material: pc.StandardMaterial;
  readonly texture: pc.Texture;
  readonly entity = new pc.Entity("Nation flags");
  private readonly mesh: pc.Mesh;
  private normals: number[] = [];
  private time = 0;
  private age = 0;

  constructor(app: pc.Application, parent: pc.Entity, private readonly flags: readonly Flag[]) {
    this.texture = new pc.Texture(app.graphicsDevice, { name: "Ski nations flags", mipmaps: true, anisotropy: 4,
      minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR });
    this.texture.setSource(paint());
    this.material = material("Nation flag cloth", "#ffffff", 0, .15);
    this.material.diffuseMap = this.texture;
    this.material.cull = pc.CULLFACE_NONE; this.material.twoSidedLighting = true;
    this.material.update();
    const uv: number[] = [], index: number[] = [];
    flags.forEach((flag, k) => {
      const nation = flag.nation % NATIONS, cx = nation % 4 / 4, cy = Math.floor(nation / 4) / 3;
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLUMNS; x++)
        uv.push(cx + (x / (COLUMNS - 1) * .98 + .01) / 4, cy + (y / (ROWS - 1) * .98 + .01) / 3);
      for (let y = 0; y < ROWS - 1; y++) for (let x = 0; x < COLUMNS - 1; x++) {
        const a = k * POINTS + y * COLUMNS + x;
        index.push(a, a + COLUMNS, a + 1, a + 1, a + COLUMNS, a + COLUMNS + 1);
      }
    });
    this.mesh = new pc.Mesh(app.graphicsDevice);
    this.mesh.setPositions(this.shape()); this.mesh.setNormals(this.normals);
    this.mesh.setUvs(0, uv); this.mesh.setIndices(index);
    this.mesh.update(pc.PRIMITIVE_TRIANGLES);
    this.entity.addComponent("render", { meshInstances: [new pc.MeshInstance(this.mesh, this.material)] });
    this.entity.render!.castShadows = false;
    parent.addChild(this.entity);
  }
  /** A wave travelling from the pole, growing towards the free edge. */
  private shape() {
    const p: number[] = [], normals: number[] = [], time = this.time;
    for (const { at, yaw, phase, size = 1 } of this.flags) {
      const turn = yaw + .16 * Math.sin(time * .7 + phase), c = Math.cos(turn), s = Math.sin(turn), long = 1.55 * size;
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLUMNS; x++) {
        const t = x / (COLUMNS - 1), l = t * long, k = 4.6 / size;
        const a = l * k - time * 6.2 - phase + y * .35, off = .13 * size * t * Math.sin(a), slope = .13 * size * t * k * Math.cos(a);
        p.push(at[0] + c * l + s * off, at[1] - .08 - (y / (ROWS - 1) * 1.02 + .13 * t * t) * size, at[2] - s * l + c * off);
        const n = Math.hypot(1, slope);
        normals.push((s - c * slope) / n, 0, (c + s * slope) / n);
      }
    }
    this.normals = normals;
    return p;
  }
  /** Thirty steps per second at most. */
  update(dt: number) {
    this.time += dt; this.age += dt;
    if (this.age < .032 || !this.flags.length) return;
    this.age = 0;
    this.mesh.setPositions(this.shape()); this.mesh.setNormals(this.normals);
    this.mesh.update(pc.PRIMITIVE_TRIANGLES);
  }
}

/** Twelve ski nations on one canvas, 4 x 3. */
function paint() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024; canvas.height = 512;
  const g = canvas.getContext("2d")!, W = 256, H = 512 / 3;
  const rect = (c: string, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x * W, y * H, w * W + .5, h * H + .5); };
  const vertical = (...c: string[]) => c.forEach((hex, k) => rect(hex, k / c.length, 0, 1 / c.length, 1));
  const horizontal = (...c: string[]) => c.forEach((hex, k) => rect(hex, 0, k / c.length, 1, 1 / c.length));
  const cross = (field: string, outer: string, inner?: string) => {
    rect(field, 0, 0, 1, 1); rect(outer, .28, 0, .17, 1); rect(outer, 0, .38, 1, .24);
    if (inner) { rect(inner, .32, 0, .09, 1); rect(inner, 0, .44, 1, .12); }
  };
  const draw = [
    () => vertical("#1f8a4c", "#f4f4f0", "#c8303a"),
    () => { rect("#d1202c", 0, 0, 1, 1); rect("#fff", .43, .2, .14, .6); rect("#fff", .30, .39, .40, .22); },
    () => horizontal("#c8303a", "#f4f4f0", "#c8303a"),
    () => vertical("#21468b", "#f4f4f0", "#c8303a"),
    () => horizontal("#17181a", "#c8202c", "#efc02f"),
    () => cross("#b9222f", "#f4f4f0", "#12305e"),
    () => cross("#1f5c97", "#f2c528"),
    () => cross("#f4f4f0", "#1b4a8c"),
    () => { horizontal("#f4f4f0", "#c8202c"); g.fillStyle = "#1d3f74"; g.beginPath(); g.moveTo(0, 0); g.lineTo(W * .5, H / 2); g.lineTo(0, H); g.fill(); },
    () => { rect("#f4f4f0", 0, 0, 1, 1); g.fillStyle = "#bc1f33"; g.beginPath(); g.arc(W / 2, H / 2, H * .3, 0, 7); g.fill(); },
    () => {
      for (let k = 0; k < 13; k++) rect(k % 2 ? "#f4f4f0" : "#b3263c", 0, k / 13, 1, 1 / 13);
      rect("#2d3a68", 0, 0, .42, 7 / 13); g.fillStyle = "#f4f4f0";
      for (let y = 0; y < 5; y++) for (let x = 0; x < 6; x++) g.fillRect((x + .7) * W * .062, (y + .6) * H * .1, 5, 5);
    },
    () => horizontal("#f4f4f0", "#d02a40"),
  ];
  draw.forEach((paint, k) => {
    g.save(); g.translate(k % 4 * W, Math.floor(k / 4) * H); g.beginPath(); g.rect(0, 0, W, H); g.clip(); paint(); g.restore();
  });
  return canvas;
}
