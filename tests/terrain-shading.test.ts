import { describe, expect, it } from "vitest";
import { encodeCover, encodeEdge, GRADIENT_RANGE, packGradient, TERRAIN_CHUNKS, tileableNoise, packRock, ROCK_SLOPE, ROCK_TONE } from "../src/render/terrain-shading";
import { raceTrackPoints, trackStrength } from "../src/render/race-tracks";
import { daylightRadiance } from "../src/render/cortina-environment-light";
import { PROP_GROUPS } from "../src/render/prop-batches";
import { biarcLine } from "../src/game/racing-line";

describe("terrain shading", () => {
  it("packs rock, forest and net distance into the vertex colours", () => {
    // The shader reads bare = 2b - 1 and forest = 1 - 2b.
    for (const v of [0, .3, 1]) {
      expect(encodeCover(0, v) * 2 - 1).toBeCloseTo(v, 5);
      expect(1 - encodeCover(v, 0) * 2).toBeCloseTo(v, 5);
    }
    for (const edge of [-10, 0, 7.5, 15]) expect(encodeEdge(edge) * 25 - 10).toBeCloseTo(edge, 5);
    expect(encodeEdge(-400)).toBe(0);
    expect(encodeEdge(400)).toBe(1);
  });

  it("makes noise and slopes that repeat without a seam", () => {
    const size = 64, field = tileableNoise(size, 5, 4, 4);
    let inside = 0, seam = 0;
    for (let y = 0; y < size; y++) {
      seam = Math.max(seam, Math.abs(field[y * size] - field[y * size + size - 1]));
      for (let x = 1; x < size; x++) inside = Math.max(inside, Math.abs(field[y * size + x] - field[y * size + x - 1]));
    }
    expect(seam).toBeLessThanOrEqual(inside * 1.2);
    expect(Math.min(...field)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...field)).toBeLessThanOrEqual(1);
    // A sine wave: slope along x only, within the stored range.
    const wave = Float32Array.from({ length: size * size }, (_, k) => .5 + .5 * Math.sin(2 * Math.PI * (k % size) / size));
    const out = new Uint8Array(size * size * 4);
    packGradient(wave, size, out, 0);
    const slope = (out[0] / 127.5 - 1) * GRADIENT_RANGE;
    expect(slope).toBeGreaterThan(Math.PI * .85);
    expect(slope).toBeLessThan(Math.PI * 1.15);
    expect(Math.abs(out[1] - 127.5)).toBeLessThanOrEqual(1);
  });

  it("packs a photographed rock into slope, tone and open sky", () => {
    // Four pixels: flat dark, flat bright, leaning right, leaning up in a crack.
    const colour = new Uint8ClampedArray([60, 60, 60, 255, 180, 180, 180, 255, 120, 120, 120, 255, 120, 120, 120, 255]);
    const normal = new Uint8ClampedArray([128, 128, 255, 255, 128, 128, 255, 255, 218, 128, 218, 255, 128, 218, 218, 255]);
    const occlusion = new Uint8ClampedArray([255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255, 90, 0, 0, 255]);
    const map = packRock({ size: 2, colour, normal, occlusion });
    const slope = (k: number, axis: number) => (map[k * 4 + axis] / 127.5 - 1) * ROCK_SLOPE;
    const tone = [0, 1, 2, 3].map(k => map[k * 4 + 2] / 255 * ROCK_TONE);
    for (const k of [0, 1]) for (const axis of [0, 1]) expect(slope(k, axis)).toBeCloseTo(0, 1);
    // A normal that leans one way means a surface that rises the other way.
    expect(slope(2, 0)).toBeCloseTo(-1, 1);
    expect(slope(3, 1)).toBeCloseTo(-1, 1);
    // The stone keeps the brightness of its massif: the photograph averages to 1.
    expect(tone.reduce((a, b) => a + b) / 4).toBeCloseTo(1, 1);
    expect(tone[1]).toBeGreaterThan(tone[0] * 4);
    expect(map[3 * 4 + 3]).toBe(90);
  });

  it("keeps the WebGL2 and WebGPU versions in step", () => {
    // Same tuning in both languages: compare the set of numbers they use.
    const numbers = (source: string) => [...new Set((source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*/g, "")
      .match(/(?<![\w.])\d+\.\d+(e-?\d+)?/g) ?? []).map(Number))].filter(n => n !== 0 && n !== 1).sort((a, b) => a - b);
    for (const { glsl, wgsl } of Object.values(TERRAIN_CHUNKS)) expect(numbers(wgsl)).toEqual(numbers(glsl));
    // WGSL has no implicit derivatives in branches; WebGL2 has no texture2DLodEXT.
    const branches = TERRAIN_CHUNKS.albedo.wgsl.split("if (tWild > 0.0)")[1];
    expect(branches).not.toMatch(/textureSample(Bias)?\(/);
    expect(TERRAIN_CHUNKS.albedo.glsl).not.toContain("texture2DLodEXT");
  });
});

describe("shadow light", () => {
  it("is lit by the snow and the clouds, not only by the deep blue sky", () => {
    const [r, , b] = daylightRadiance(-.5);
    expect(b - r).toBeLessThan(.1);
    const zenith = daylightRadiance(1);
    expect(zenith[2]).toBeGreaterThan(zenith[0]); // the sky still cools the shadows
    for (let e = -1; e <= 1; e += .05) for (const v of daylightRadiance(e)) {
      expect(v).toBeGreaterThan(0); expect(v).toBeLessThanOrEqual(1);
    }
  });
});

describe("traces of the previous racers", () => {
  it("follow the racing line and are deeper in the turns", () => {
    expect(trackStrength(0, "SG")).toBeCloseTo(.28, 5);
    expect(trackStrength(1 / 40, "SG")).toBeCloseTo(1, 5);
    expect(trackStrength(-1 / 40, "SG")).toBe(trackStrength(1 / 40, "SG"));
    const line = biarcLine([{ x: 0, z: 0 }, { x: 8, z: 40 }, { x: -8, z: 80 }, { x: 0, z: 120 }]);
    const points = raceTrackPoints(line, "SG", 5, 110);
    expect(points.length).toBeGreaterThan(50);
    for (const p of points) {
      expect(p.z).toBeGreaterThanOrEqual(5); expect(p.z).toBeLessThanOrEqual(110);
      expect(line.samples.some(s => s.x === p.x && s.z === p.z)).toBe(true);
      expect(p.alpha).toBeGreaterThan(0); expect(p.alpha).toBeLessThanOrEqual(1);
    }
  });
});

describe("prop batches", () => {
  it("put each part in one group, drawn from as far as it can be recognised", () => {
    const names = PROP_GROUPS.flatMap(g => g.names);
    expect(new Set(names).size).toBe(names.length);
    for (const group of PROP_GROUPS) expect(group.rangeM).toBeGreaterThanOrEqual(400);
  });
});
