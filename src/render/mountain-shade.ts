import * as pc from "playcanvas";
import type { TerrainLightSurface } from "./measured-light";
import { POLE_SUN } from "./pole-shade";
import { noRacer, RACER_SUN } from "./racer-shade";
import { RACER_SKY } from "./racer-sky";
import { THROWS_NONE } from "./cast-shadows";

/** Metres between two points of the map of the shade. */
const STEP = 5;
/** Height (m) over which the light comes back above the shade: the width of the sun, and that of a cell of the
 * survey. It starts a little under, or the snow that a low sun grazes would shade itself. */
const EDGE = [-1.1, 1.3] as const;

/** The shade of the mountains over the ground of the race: at each place, the altitude under which they hide
 * the sun. One map serves the snow and all that stands on it: a racer's head comes out into the sun before his skis. */
export class MountainShade {
  /** Points of the map: its rows go away from the sun, its columns across. */
  readonly rows: number;
  readonly columns: number;
  /** Altitude of the top of the shade at each point (m, that of the game). */
  readonly ceiling: Float32Array;
  /** First point: metres away from the sun and across, from the origin of the game. */
  readonly from: readonly [along: number, across: number];
  constructor(surface: TerrainLightSurface, corners: readonly (readonly [x: number, z: number])[], readonly sun: { x: number; z: number; rise: number }) {
    const { x: sx, z: sz, rise } = sun;
    const along = corners.map(([x, z]) => -x * sx - z * sz), across = corners.map(([x, z]) => x * sz - z * sx);
    const [a0, b0] = this.from = [Math.min(...along) - STEP, Math.min(...across) - STEP];
    this.rows = Math.ceil((Math.max(...along) - a0) / STEP) + 2;
    this.columns = Math.ceil((Math.max(...across) - b0) / STEP) + 2;
    this.ceiling = new Float32Array(this.rows * this.columns);
    // Towards the sun: the piste's own slopes first, then the mountains across the valley, in longer steps.
    const before: number[] = [];
    for (let d = STEP; d < 8000; d += d < 400 ? STEP : d < 1500 ? 20 : 100) before.push(d);
    before.reverse();
    const height = (a: number, b: number) => {
      const x = b * sz - a * sx, z = -b * sx - a * sz;
      return surface.contains(x, z) ? surface.height(x, z) : -Infinity;
    };
    for (let c = 0; c < this.columns; c++) {
      const b = b0 + STEP * c;
      // Highest line of the shade so far, brought to where the walk stands: it comes down as the sun's rays do.
      let top = -Infinity, at = -8000;
      for (const d of before) { top -= (-d - at) * rise; at = -d; top = Math.max(top, height(a0 - d, b)); }
      top += at * rise;
      for (let r = 0; r < this.rows; r++) {
        const ground = height(a0 + STEP * r, b);
        // Far under the snow, it does not matter how far.
        this.ceiling[r * this.columns + c] = Math.max(top, ground - 60, -9999);
        top = Math.max(top, ground) - STEP * rise;
      }
    }
  }
  /** Altitude of the top of the shade at a place; under all if it is out of the map. */
  top(x: number, z: number): number {
    const { sun, from, rows, columns, ceiling } = this;
    let v = (-x * sun.x - z * sun.z - from[0]) / STEP, u = (x * sun.z - z * sun.x - from[1]) / STEP;
    if (!(u >= 0 && v >= 0 && u <= columns - 1 && v <= rows - 1)) return -9999;
    const i = Math.min(columns - 2, Math.floor(u)), j = Math.min(rows - 2, Math.floor(v)), k = j * columns + i;
    u -= i; v -= j;
    return (1 - v) * ((1 - u) * ceiling[k] + u * ceiling[k + 1]) + v * ((1 - u) * ceiling[k + columns] + u * ceiling[k + columns + 1]);
  }
  /** Part of the sun that the mountains leave at a point: the sum that the shaders make. */
  sunlight(x: number, y: number, z: number): number {
    const t = Math.max(0, Math.min(1, (y - this.top(x, z) - EDGE[0]) / (EDGE[1] - EDGE[0])));
    return t * t * (3 - 2 * t);
  }
}

const numbers = { low: EDGE[0].toFixed(2), high: EDGE[1].toFixed(2) };
const functionGLSL = /* glsl */`
uniform sampler2D mountainShadeMap;   /* top of the shade of the mountains, above a plane */
uniform vec4 mountainShadeWay;        /* way to the sun on the ground, x and z; part of its light that they take */
uniform vec4 mountainShadeFrame;      /* border of the map, along and across; one over its lengths */
uniform vec4 mountainShadePlane;      /* that plane: altitude at the origin, climb along and across */
float mountainSun(vec3 p) {
  vec2 way = vec2(-dot(p.xz, mountainShadeWay.xy), p.x * mountainShadeWay.y - p.z * mountainShadeWay.x);
  vec2 at = (way - mountainShadeFrame.xy) * mountainShadeFrame.zw;
  if (mountainShadeWay.z == 0.0 || at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0) return 1.0;
  float top = texture2DLod(mountainShadeMap, at.yx, 0.0).r + mountainShadePlane.x + dot(way, mountainShadePlane.yz);
  return 1.0 - mountainShadeWay.z * (1.0 - smoothstep(${numbers.low}, ${numbers.high}, p.y - top));
}
`;
const functionWGSL = /* wgsl */`
var mountainShadeMap: texture_2d<f32>;
var mountainShadeMapSampler: sampler;
uniform mountainShadeWay: vec4f;
uniform mountainShadeFrame: vec4f;
uniform mountainShadePlane: vec4f;
fn mountainSun(p: vec3f) -> f32 {
  let way = vec2f(-dot(p.xz, uniform.mountainShadeWay.xy), p.x * uniform.mountainShadeWay.y - p.z * uniform.mountainShadeWay.x);
  let at = (way - uniform.mountainShadeFrame.xy) * uniform.mountainShadeFrame.zw;
  if (uniform.mountainShadeWay.z == 0.0 || at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0) { return 1.0; }
  let top = textureSampleLevel(mountainShadeMap, mountainShadeMapSampler, at.yx, 0.0).r + uniform.mountainShadePlane.x + dot(way, uniform.mountainShadePlane.yz);
  return 1.0 - uniform.mountainShadeWay.z * (1.0 - smoothstep(${numbers.low}, ${numbers.high}, p.y - top));
}
`;
/** `mountainSun(p)`: part of the sun that comes to a point of the world past the mountains. */
export const MOUNTAIN_SUN = { glsl: functionGLSL, wgsl: functionWGSL };

/* The light of the engine, with the shade of the mountains and that of the racer. */
const light = {
  glsl: /* glsl */`${RACER_SUN.glsl}
float getLightDiffuse(vec3 worldNormal, vec3 viewDir, vec3 lightDirNorm) {
  return max(dot(worldNormal, -lightDirNorm), 0.0) * mountainSun(vPositionW) * racerSun(vPositionW, dVertexNormalW, lightDirNorm);
}
`, wgsl: /* wgsl */`${RACER_SUN.wgsl}
fn getLightDiffuse(worldNormal: vec3f, viewDir: vec3f, lightDirNorm: vec3f) -> f32 {
  return max(dot(worldNormal, -lightDirNorm), 0.0) * mountainSun(vPositionW) * racerSun(vPositionW, dVertexNormalW, lightDirNorm);
}
`,
};
const languages = [[pc.SHADERLANGUAGE_GLSL, "glsl"], [pc.SHADERLANGUAGE_WGSL, "wgsl"]] as const;

/** Every lit surface of the game takes the shade of the mountains and that of the racer, but those that have a light of their own:
 * the snow (terrain-shading.ts) and the trees (forest/shader.ts). To be called before the first shader. */
export function installMountainShade(device: pc.GraphicsDevice) {
  for (const [language, key] of languages) pc.ShaderChunks.get(device, language).set("lightDiffuseLambertPS", MOUNTAIN_SUN[key] + light[key]);
  noRacer(device);
}

/** The racer keeps a part of the light of the sky from this surface, which lies on the ground. */
export function skyPastRacer(device: pc.GraphicsDevice, material: pc.StandardMaterial, language: string) {
  const stock = pc.ShaderChunks.get(device, language).get("ambientPS")!, end = stock.lastIndexOf("}");
  material.getShaderChunks(language).set("ambientPS", `${RACER_SKY[language === pc.SHADERLANGUAGE_GLSL ? "glsl" : "wgsl"]}${stock.slice(0, end)}  dDiffuseLight *= racerSky(vPositionW, dVertexNormalW);\n}\n`);
}

/** For a relief of the snow that is painted on it, not modelled: without the sun to show it, only `left` of it stays. The gate poles shade it as they do the snow. */
export function fadeInShade(device: pc.GraphicsDevice, material: pc.StandardMaterial, left: number) {
  for (const [language, key] of languages) {
    const chunks = material.getShaderChunks(language), stock = pc.ShaderChunks.get(device, language).get("opacityPS")!, end = stock.lastIndexOf("}");
    chunks.set("opacityPS", `${MOUNTAIN_SUN[key]}${POLE_SUN[key]}${stock.slice(0, end)}  dAlpha = dAlpha * mix(${left.toFixed(2)}, 1.0, mountainSun(vPositionW));\n  passPoles(vPositionW);\n}\n`);
    chunks.set("lightDiffuseLambertPS", light[key].replace("lightDirNorm);\n}", "lightDirNorm) * poleSun(lightDirNorm);\n}"));
    skyPastRacer(device, material, language);
  }
  material.shaderChunksVersion = "2.24";
  material.setDefine(THROWS_NONE, "");
  material.update();
}

/** Puts the shade of a course in place, or none. `strength`: part of the light of the sun that it takes. Returns the map, to be destroyed with the course. */
export function setMountainShade(device: pc.GraphicsDevice, shade: MountainShade | null, strength = 1): pc.Texture {
  const { rows, columns, ceiling } = shade ?? { rows: 1, columns: 1, ceiling: new Float32Array(1) }, n = ceiling.length;
  // Half numbers keep a quarter of a metre up to 500 m from zero: the map holds what is left above the mean slope.
  const mean = [0, 0, 0], rise = [0, 0], spread = [0, 0], data = new Uint16Array(n);
  for (let k = 0; k < n; k++) { mean[0] += ceiling[k] / n; mean[1] += Math.floor(k / columns) / n; mean[2] += k % columns / n; }
  for (let k = 0; k < n; k++) for (const [w, d] of [Math.floor(k / columns) - mean[1], k % columns - mean[2]].entries()) { rise[w] += d * (ceiling[k] - mean[0]); spread[w] += d * d; }
  const [along, across] = rise.map((r, w) => spread[w] ? r / spread[w] : 0);
  for (let k = 0; k < n; k++)
    data[k] = pc.FloatPacking.float2Half(ceiling[k] - mean[0] - along * (Math.floor(k / columns) - mean[1]) - across * (k % columns - mean[2]));
  const map = new pc.Texture(device, { name: "Top of the shade of the mountains", width: columns, height: rows, format: pc.PIXELFORMAT_R16F, mipmaps: false,
    minFilter: pc.FILTER_LINEAR, magFilter: pc.FILTER_LINEAR, addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE, levels: [data] });
  const [a, b] = shade ? shade.from : [0, 0], set = (name: string, value: number[] | pc.Texture) => device.scope.resolve(name).setValue(value);
  set("mountainShadeMap", map);
  set("mountainShadeWay", [shade?.sun.x ?? 0, shade?.sun.z ?? 1, shade ? strength : 0, 0]);
  set("mountainShadeFrame", [a - STEP / 2, b - STEP / 2, 1 / (STEP * rows), 1 / (STEP * columns)]);
  set("mountainShadePlane", [mean[0] - along * (a / STEP + mean[1]) - across * (b / STEP + mean[2]), along / STEP, across / STEP, 0]);
  return map;
}
