// The shade of the mountains on the ground of the race and on all that stands there (docs/MONTAGNES.md).
import * as pc from "playcanvas";
import { describe, expect, it } from "vitest";
import { activeCortinaSurroundings } from "../src/game/cortina-surroundings";
import type { Discipline } from "../src/game/types";
import { activeVenetoTerrain } from "../src/game/veneto-terrain";
import { measuredSun, type TerrainLightSurface } from "../src/render/measured-light";
import { installMountainShade, MOUNTAIN_SUN, MountainShade, setMountainShade } from "../src/render/mountain-shade";
import { dice, loadCourse } from "./drawn-run";
import { nullApp } from "./null-app";

const square = [[-100, -100], [100, -100], [100, 100], [-100, 100]] as const;

/** The shade of a measured course, over the ground that is drawn near its piste, and that ground with what stands around. */
async function shadeOf(id: Discipline) {
  const course = await loadCourse(id), t = activeVenetoTerrain()!, sun = measuredSun("daylight"), m = t.meta, w = m.nativeWindow!, around = activeCortinaSurroundings();
  const surface: TerrainLightSurface = around ? { contains: () => true, height: (x, z) => t.contains(x, z) ? t.height(x, z) : around.elevation(...t.unproject(x, z)) - m.startElevation } : t;
  return { course, t, sun, surface, shade: new MountainShade(surface, [[0, 1], [2, 1], [2, 3], [0, 3]].map(([i, j]) => t.project(m.east + 5 * w[i], m.north - 5 * w[j])), sun) };
}

describe("the shade of the mountains", () => {
  const sun = measuredSun("daylight");

  it("lies under the line that grazes the ridge, and leaves an open field in the sun", () => {
    const ridge = (high: number) => ({ contains: () => true, height: (x: number, z: number) => Math.abs(x * sun.x + z * sun.z - 200) < 6 ? high : 0 });
    const flat = new MountainShade(ridge(0), square, sun), tall = new MountainShade(ridge(220), square, sun);
    for (const [x, z] of [[0, 0], [60, -40], [-80, 80]]) {
      expect(flat.sunlight(x, 0, z)).toBe(1);
      const top = 220 - (200 - x * sun.x - z * sun.z) * sun.rise;
      expect(Math.abs(tall.top(x, z) - top)).toBeLessThan(6 * sun.rise + .1);
      expect(tall.sunlight(x, 0, z)).toBe(0);
      // A racer comes out of it head first.
      expect(tall.sunlight(x, top + 6, z)).toBe(1);
    }
    expect(tall.sunlight(5000, 0, 0)).toBe(1);
  });

  it("is that of the measured mountains: a walk of two metres towards the sun finds the same", async () => {
    const random = dice(5);
    for (const id of ["SL", "GS", "SG", "DH"] as const) {
      const { course, t, surface, shade, sun } = await shadeOf(id);
      let wrong = 0;
      for (let k = 0; k < 600; k++) {
        const z = random() * course.length, x = t.center(z) + (random() - .5) * 300, y = t.height(x, z) + .7;
        let hidden = -Infinity;
        for (let d = 2; d < 5000; d += d < 1200 ? 2 : 25) hidden = Math.max(hidden, surface.height(x + sun.x * d, z + sun.z * d) - d * sun.rise);
        if (Math.abs(shade.sunlight(x, y, z) - (y > hidden + .1 ? 1 : 0)) > .75) wrong++;
      }
      expect(wrong, id).toBeLessThan(6);
    }
  }, 60000);

  it("covers the schuss between the rocks of Cortina, and no other axis", async () => {
    for (const id of ["SL", "GS", "SG", "DH"] as const) {
      const { course, t, shade } = await shadeOf(id), lit = (z: number) => shade.sunlight(t.center(z), t.height(t.center(z), z) + .7, z), dark: number[] = [];
      for (let z = 2; z < course.length; z += 4) if (lit(z) < .5) dark.push(z);
      if (id === "SG") { expect(dark.length * 4).toBeGreaterThan(80); expect(Math.min(...dark)).toBeLessThan(20); expect(dark.length * 4).toBeLessThan(260); }
      else expect(dark.length * 4, id).toBeLessThan(.03 * course.length);
    }
  }, 60000);

  it("reaches the graphics card within a hand", async () => {
    const { t, shade, course } = await shadeOf("DH"), app = nullApp(), device = app.graphicsDevice, map = setMountainShade(device, shade, .6);
    const value = (name: string) => [...device.scope.resolve(name).value as number[]], way = value("mountainShadeWay"), frame = value("mountainShadeFrame"), plane = value("mountainShadePlane");
    const level = (map as unknown as { _levels: Uint16Array[] })._levels[0];
    const half = (n: number) => { const e = n >> 10 & 31, f = n & 1023; return (n & 0x8000 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + f / 1024) : f * 2 ** -24); };
    expect(way[2]).toBe(.6);
    let off = 0;
    for (let z = 5; z < course.length; z += 13) for (const x of [t.center(z) - 40, t.center(z), t.center(z) + 90]) {
      // The sum of the shader, with the four points around as the card reads them.
      const a = -(x * way[0] + z * way[1]), b = x * way[1] - z * way[0], v = (a - frame[0]) * frame[2] * map.height - .5, u = (b - frame[1]) * frame[3] * map.width - .5, i = Math.floor(u), j = Math.floor(v);
      const read = (p: number, q: number) => half(level[(j + q) * map.width + i + p]);
      const top = (1 - v + j) * ((1 - u + i) * read(0, 0) + (u - i) * read(1, 0)) + (v - j) * ((1 - u + i) * read(0, 1) + (u - i) * read(1, 1)) + plane[0] + a * plane[1] + b * plane[2];
      off = Math.max(off, Math.abs(top - shade.top(x, z)));
    }
    expect(off).toBeLessThan(.3);
    // Without a course, the sun is whole.
    setMountainShade(device, null);
    expect(value("mountainShadeWay")[2]).toBe(0);
    app.destroy();
  }, 60000);

  it("says the same to WebGL and to WebGPU, and takes the sun from every lit surface", () => {
    const words = (s: string) => new Set(s.replace(/\/\*[\s\S]*?\*\/|\w+Sampler\b/g, "").match(/-?\d+\.\d+|mountain\w+/g));
    expect(words(MOUNTAIN_SUN.wgsl)).toEqual(words(MOUNTAIN_SUN.glsl));
    const app = nullApp(), device = app.graphicsDevice;
    installMountainShade(device);
    for (const language of [pc.SHADERLANGUAGE_GLSL, pc.SHADERLANGUAGE_WGSL]) expect(pc.ShaderChunks.get(device, language).get("lightDiffuseLambertPS")).toContain("* mountainSun(vPositionW)");
    app.destroy();
  });
});
