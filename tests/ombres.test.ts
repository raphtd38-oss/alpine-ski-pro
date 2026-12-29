import * as pc from "playcanvas";
import { describe, expect, it } from "vitest";
import { EQUIPMENT } from "../src/game/course";
import { sectionHeight, type RaceEquipment } from "../src/game/athlete/ski";
import { installCastShadows, THROWS_NONE } from "../src/render/cast-shadows";
import { POLE_SUN, SHADING_POLES, shadeOfPoles, type Shaft } from "../src/render/pole-shade";
import { RaceSki } from "../src/render/race-ski";
import { behindHim, RACER_SUN, squareAround } from "../src/render/racer-shade";
import { NOBODY, RACER_SKY, skyOf } from "../src/render/racer-sky";
import { nullApp } from "./null-app";
import { dice } from "./drawn-run";

/* The shadows on the snow (docs/OMBRES.md). What they look like in the game: tests/browser/ombres.spec.ts. */

type V3 = readonly [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: V3): V3 => { const n = Math.hypot(...v); return [v[0] / n, v[1] / n, v[2] / n]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

describe("shadows", () => {
  it("say the same to WebGL and to WebGPU", () => {
    const words = (s: string) => new Set(s.replace(/\/\*[\s\S]*?\*\/|\w+Sampler\b/g, "").match(/-?\d+\.\d+|(racer|pole)[A-Z]\w+/g));
    for (const { glsl, wgsl } of [RACER_SUN, RACER_SKY, POLE_SUN]) { expect(words(glsl).size).toBeGreaterThan(5); expect(words(wgsl)).toEqual(words(glsl)); }
  });

  it("of the engine start one point of their map away, whatever the forest is long", () => {
    const app = nullApp(), device = app.graphicsDevice, text = (language: string) => pc.ShaderChunks.get(device, language).get("lightFunctionShadowPS")!;
    installCastShadows(device);
    for (const language of [pc.SHADERLANGUAGE_GLSL, pc.SHADERLANGUAGE_WGSL]) {
      const once = text(language);
      // A share of the depth of the map was 25 cm of snow without a shadow under the skis.
      expect(once).not.toContain("saturate(positionInShadowSpace.z) - 0.0001"); expect(once).toContain("- away"); expect(once).toContain(`#ifndef ${THROWS_NONE}`);
      installCastShadows(device); expect(text(language)).toBe(once);
    }
    // A new version of the engine must not bring the gap back without a word.
    pc.ShaderChunks.get(device, pc.SHADERLANGUAGE_GLSL).set("lightFunctionShadowPS", "void main() {}");
    expect(() => installCastShadows(device)).toThrow(/has changed/);
    app.destroy();
  });

  it("the map of the racer holds all that it is given, and its points stay the same as long as they can", () => {
    const chance = dice(5), way = unit([.3, -.55, .7]), right = unit(cross(way, [0, 1, 0])), up = cross(right, way);
    const parts = Array.from({ length: 12 }, () => [1.9 * (chance() - .5), chance(), 1.9 * (chance() - .5), 6 * chance()]);
    let last = 0, changed = 0;
    for (let i = 0; i < 400; i++) {
      // He turns, rises and crouches as he goes.
      const c = Math.cos(i / 90), s = Math.sin(i / 90), points = parts.map(([x, y, z, beat]) => [40 + c * x + s * z, 900 - i + y * (1.3 + .5 * Math.sin(i / 30 + beat)), -300 + c * z - s * x + i] as V3);
      const { middle, half } = squareAround(points, right, up, way, last);
      for (const p of points) for (const axis of [right, up]) expect(Math.abs(dot(p, axis) - dot(middle, axis))).toBeLessThan(half - .1);
      for (const p of points) expect(dot(middle, way) - dot(p, way)).toBeGreaterThan(.1);
      expect(half).toBeLessThan(2.2); if (half !== last) changed++; last = half;
    }
    expect(changed).toBeLessThan(25);
  });

  it("an edge gets blurred by what lies between it and the racer", () => {
    const way = unit([.4, -.6, .5]), feet: V3 = [3, 100, 8], head: V3 = [3.2, 101.3, 8.1], behind = behindHim(feet, head, way), far = (p: V3) => dot(p, behind as unknown as V3) + behind[3];
    // Along the light behind his feet, his waist and his head.
    for (const share of [0, .5, 1]) for (const d of [0, .4, 2.5]) expect(far([0, 1, 2].map(k => feet[k] + share * (head[k] - feet[k]) + d * way[k]) as unknown as V3)).toBeCloseTo(d, 6);
    // He dives towards the sun: from his middle.
    expect(Number.isFinite(behindHim(feet, [feet[0] - way[0], feet[1] - way[1], feet[2] - way[2]], way)[3])).toBe(true);
  });

  it("the nearest poles shade the snow, and none of them comes up at once", () => {
    const way = unit([.5, -.545, .67]), slope = (_x: number, z: number) => -.3 * z;
    const field: Shaft[] = Array.from({ length: 60 }, (_, i) => { const x = i % 2 ? 3 : -3, z = 9 * i, y = slope(x, z); return { points: [[x, y, z], [x, y + 1.8, z]] as V3[], radius: .015 }; });
    let before = new Map<number, number>();
    for (let z = 0; z < 60; z += .5) {
      const { count, round, points } = shadeOfPoles(field, [0, slope(0, z), z], [0, 1], way, slope), now = new Map<number, number>();
      expect(count).toBeLessThanOrEqual(SHADING_POLES);
      let past = 0;
      for (let i = 0; i < count; i++) {
        const foot = Array.from(points.slice(16 * i, 16 * i + 3)) as unknown as V3, tip = Array.from(points.slice(16 * i + 12, 16 * i + 15)) as unknown as V3, middle = Array.from(round.slice(4 * i, 4 * i + 3)) as unknown as V3;
        expect(points[16 * i + 3]).toBeCloseTo(.015, 6); expect(tip[1] - foot[1]).toBeCloseTo(1.8, 3);
        // The ball holds the pole and its shadow, down to the snow.
        let t = 0; while (tip[1] + t * way[1] > slope(0, tip[2] + t * way[2]) && t < 12) t += .02;
        for (const end of [foot, tip, [0, 1, 2].map(k => tip[k] + t * way[k]) as unknown as V3]) expect(Math.hypot(...end.map((v, k) => v - middle[k]))).toBeLessThan(Math.sqrt(round[4 * i + 3]));
        const share = Math.hypot(foot[0], foot[2] - z) / (foot[2] < z ? 45 : 130); expect(share).toBeGreaterThanOrEqual(past - 1e-6); past = share;
        now.set(Math.round(foot[2]), points[16 * i + 15]);
      }
      for (const [k, v] of now) if (z) expect(Math.abs(v - (before.get(k) ?? 0))).toBeLessThan(.15);
      for (const [k, v] of before) if (!now.has(k)) expect(v).toBeLessThan(.15);
      before = now;
    }
  });

  it("the ski that keeps the sky from the snow bends like the one that is drawn", () => {
    const app = nullApp(), mount = new pc.Entity(), material = new pc.StandardMaterial(); app.root.addChild(mount); mount.setPosition(12, 340, -80); mount.setEulerAngles(20, 70, 35);
    for (const id of ["SL", "GS", "SG", "DH"] as const) for (const bend of [-.01, 0, .03, .07]) {
      const e = EQUIPMENT[id] as RaceEquipment, ski = new RaceSki(app, mount, material, e); ski.deform(bend, .02);
      const { middle, half, bend: curve, wide, thick } = ski.shape(), inverse = mount.getWorldTransform().clone().invert(), high = (u: number) => sectionHeight(u * e.length / 2, e.length, bend);
      for (const u of [-.94, -.6, -.3, 0, .3, .6, .88]) {
        const p = inverse.transformPoint(new pc.Vec3(...[0, 1, 2].map(k => middle[k] + u * half[k] + u * u * curve[k]) as [number, number, number]));
        expect(Math.abs(p.z - u * e.length / 2)).toBeLessThan(.01); expect(Math.abs(p.y - thick - high(u))).toBeLessThan(.012);
      }
      expect(2 * Math.hypot(...wide)).toBeGreaterThan(.055); expect(2 * Math.hypot(...wide)).toBeLessThan(.075);
      ski.destroy();
    }
    app.destroy();
  });

  it("nobody on the piste, nothing hides the sky", () => {
    // The shader leaves at once when a point is out of reach of the pelvis and of both skis.
    expect(NOBODY.round[3]).toBeGreaterThan(1e6); expect([NOBODY.skis[3], NOBODY.skis[19]].every(v => v > 1e6)).toBe(true);
    expect(typeof skyOf).toBe("function");
  });
});
