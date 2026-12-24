import { describe, expect, it } from "vitest";
import { terrainHeight } from "../src/game/course";
import { coveredRadiance, daylightRadiance } from "../src/render/cortina-environment-light";
import { coveredSkyRGB, mistHex } from "../src/render/cortina-sky-profile";
import { facingSun, measuredSun, snowExposure } from "../src/render/measured-light";
import { loadCourse } from "./drawn-run";

/* The light on the snow, by day and under the clouds (docs/NEIGE_PROJETEE.md). */

const sun = measuredSun("daylight");
describe("the sun on the piste", () => {
  it("lights a slope by the way it faces", () => {
    const flat = facingSun(sun, 0, 0), size = Math.hypot(sun.x, sun.rise, sun.z);
    expect(flat).toBeCloseTo(sun.rise / size, 6);
    // Turned towards the sun a slope receives all of it, and turned away less than flat ground.
    const steep = 1 / sun.rise; expect(facingSun(sun, -sun.x * steep, -sun.z * steep)).toBeCloseTo(1, 6);
    expect(facingSun(sun, .3 * sun.x, .3 * sun.z)).toBeLessThan(flat); expect(facingSun(sun, 5 * sun.x, 5 * sun.z)).toBe(0);
  });
  it("is exposed so that the snow of every piste stays under white", async () => {
    for (const id of ["SL", "GS", "SG", "DH"] as const) {
      const course = await loadCourse(id), at = (x: number, z: number) => terrainHeight(x, z, course);
      const facings = course.gates.map(({ x, z }) => facingSun(sun, (at(x + 3, z) - at(x - 3, z)) / 6, (at(x, z + 3) - at(x, z - 3)) / 6)), mean = facings.reduce((a, b) => a + b) / facings.length, exposure = snowExposure(mean);
      expect(mean, id).toBeGreaterThan(.35); expect(mean, id).toBeLessThan(.85);
      // Light of the snow as measured on pictures: under 1, it keeps its relief.
      const light = facings.map(f => exposure * (.19 + .80 * f)); expect(light.reduce((a, b) => a + b) / light.length, id).toBeCloseTo(.70, 1);
      expect(Math.max(...light), id).toBeLessThan(.95); expect(Math.min(...light), id).toBeGreaterThan(.4);
    }
    // Never pushed further than a camera that is set before the race.
    expect(snowExposure(0)).toBe(1.25); expect(snowExposure(1)).toBe(.8); expect(snowExposure(.4)).toBeGreaterThan(snowExposure(.6));
  });
});

describe("a covered sky", () => {
  const blue = ([r, , b]: number[]) => b - r;
  it("is grey from side to side and meets the mist on the horizon", () => {
    for (const weather of ["overcast", "snow"] as const) {
      const mist = [1, 3, 5].map(k => parseInt(mistHex(weather).slice(k, k + 2), 16) / 255);
      coveredSkyRGB(0, weather).forEach((v, k) => expect(v).toBeCloseTo(mist[k], 6)); coveredSkyRGB(-.5, weather).forEach((v, k) => expect(v).toBeCloseTo(mist[k], 6));
      let last = 2;
      for (let h = 0; h <= 1; h += .1) { const rgb = coveredSkyRGB(h, weather), grey = rgb[1]; expect(blue(rgb)).toBeLessThan(.13); expect(grey).toBeLessThanOrEqual(last); expect(grey).toBeGreaterThan(.5); last = grey; }
      expect(coveredSkyRGB(Number.NaN, weather).every(Number.isFinite)).toBe(true);
    }
  });
  it("gives a light without colour, more from above than from the sides", () => {
    for (const h of [0, .3, .8, 1]) expect(blue(coveredRadiance(h))).toBeLessThan(.5 * blue(daylightRadiance(Math.max(.3, h))));
    expect(coveredRadiance(.8)[1]).toBeGreaterThan(coveredRadiance(0)[1]); expect(coveredRadiance(-1).every(v => v > .5 && v < 1)).toBe(true);
  });
});
