import * as pc from "playcanvas";
import { NET_STEP, BAY } from "../../game/soft-net";
import { MOUNTAIN_SUN } from "../mountain-shade";
import { RACER_SUN } from "../racer-shade";
import { THROWS_NONE } from "../cast-shadows";
import { NET_TALL } from "./cloth";

/* The netting (docs/FILETS_SOUPLES.md): square meshes of round twine, worked out at each point of the picture. The
 * twine is a tenth of the size of a point of the picture a few metres away: what counts then is how much of what is
 * behind the twine hides. Seen along the net its strands close up: that is why a net that is hardly there from the
 * front is a red wall down the course. The same sums give what it takes of the sun, on the snow. */

/** Twine, meshes, the ropes at both edges and the poles (m). Barry's and World Cup Supply's nets: meshes of 50 mm, poles of 35 mm. */
export const TWINE = .003, MESH = .05, ROPE = .009, POLE_WIDE = .035, BAY_LONG = BAY * NET_STEP;
/** How many times wider a strand can seem against the net, seen almost along it. */
const MOST = 14;
/** Colours of the netting and of the poles (linear light): polyethylene dyed red, and polycarbonate. */
const NET_RED = [.62, .035, .022], POLE_RED = [.56, .03, .028];
/** Light that comes through the twine from behind (share of what falls on it): it is dyed, not painted. */
const THROUGH = .16;
/** Colour of the snow (terrain-shading.ts), and the width of the sun over its distance. */
const SNOW = [.82, .85, .9], SUN = .0093;

const f = (v: number) => v.toFixed(5), list = (c: readonly number[]) => c.map(f).join(", ");
/* `at`: metres along the net and up it; `wide`: how many times wider than they are the strands that go up and those
 * that go along seem; `seen`: size of a point of the picture on the net. Out: shares hidden by the two and by the poles. */
const lines = {
  glsl: /* glsl */`
float netLines(float x, float wide, float every, float seen) {
  float a = x - 0.5 * seen + 0.5 * wide, b = a + seen;
  return clamp((floor(b / every) * wide + min(mod(b, every), wide) - floor(a / every) * wide - min(mod(a, every), wide)) / seen, 0.0, 1.0);
}
vec3 netStrands(vec2 at, vec2 wide, vec2 seen) {
  float level = netLines(at.y, ${f(TWINE)} * wide.y, ${f(MESH)}, seen.y), rope = netLines(at.y, ${f(ROPE)} * wide.y, ${f(NET_TALL)}, seen.y);
  return vec3(netLines(at.x, ${f(TWINE)} * wide.x, ${f(MESH)}, seen.x), max(level, rope), netLines(at.x, ${f(POLE_WIDE)} * wide.x, ${f(BAY_LONG)}, seen.x));
}
`, wgsl: /* wgsl */`
fn netLines(x: f32, wide: f32, every: f32, seen: f32) -> f32 {
  let a = x - 0.5 * seen + 0.5 * wide;
  let b = a + seen;
  let ia = floor(a / every);
  let ib = floor(b / every);
  return clamp((ib * wide + min(b - ib * every, wide) - ia * wide - min(a - ia * every, wide)) / seen, 0.0, 1.0);
}
fn netStrands(at: vec2f, wide: vec2f, seen: vec2f) -> vec3f {
  let level = netLines(at.y, ${f(TWINE)} * wide.y, ${f(MESH)}, seen.y);
  let rope = netLines(at.y, ${f(ROPE)} * wide.y, ${f(NET_TALL)}, seen.y);
  return vec3f(netLines(at.x, ${f(TWINE)} * wide.x, ${f(MESH)}, seen.x), max(level, rope), netLines(at.x, ${f(POLE_WIDE)} * wide.x, ${f(BAY_LONG)}, seen.x));
}
`,
};
const netting = {
  opacity: { glsl: /* glsl */`${MOUNTAIN_SUN.glsl}${lines.glsl}
uniform float material_opacity;
uniform vec2 netStripes;   /* the poles are stripes of the netting from the first to the second (m), modelled nearer */
vec3 dNetEye = vec3(0.0, 0.0, 1.0), dNetPart = vec3(0.0), dNetAlong = vec3(1.0, 0.0, 0.0), dNetHigh = vec3(0.0, 1.0, 0.0);
void getOpacity() {
  vec2 at = vVertexColor.xy, ax = dFdx(at), ay = dFdy(at);
  vec3 px = dFdx(vPositionW), py = dFdy(vPositionW);
  float turn = ax.x * ay.y - ax.y * ay.x, way = turn < 0.0 ? -1.0 : 1.0;
  dNetAlong = normalize((px * ay.y - py * ax.y) * way + vec3(1e-9, 0.0, 0.0));
  dNetHigh = normalize((py * ax.x - px * ay.x) * way + vec3(0.0, 1e-9, 0.0));
  vec3 across = normalize(cross(dNetAlong, dNetHigh) + vec3(0.0, 0.0, 1e-9));
  dNetEye = normalize(view_position - vPositionW);
  float va = dot(dNetEye, dNetAlong), vh = dot(dNetEye, dNetHigh), vn = max(abs(dot(dNetEye, across)), 0.01);
  vec2 wide = min(sqrt(vec2(va * va, vh * vh) + vn * vn) / vn, vec2(${f(MOST)}));
  dNetPart = netStrands(at, wide, max(abs(ax) + abs(ay), vec2(1e-5)));
  dNetPart.z *= smoothstep(netStripes.x, netStripes.y, distance(view_position, vPositionW));
  dAlpha = material_opacity * (1.0 - (1.0 - dNetPart.x) * (1.0 - dNetPart.y) * (1.0 - dNetPart.z));
}
`, wgsl: /* wgsl */`${MOUNTAIN_SUN.wgsl}${lines.wgsl}
uniform material_opacity: f32;
uniform netStripes: vec2f;
var<private> dNetEye: vec3f = vec3f(0.0, 0.0, 1.0);
var<private> dNetPart: vec3f = vec3f(0.0);
var<private> dNetAlong: vec3f = vec3f(1.0, 0.0, 0.0);
var<private> dNetHigh: vec3f = vec3f(0.0, 1.0, 0.0);
fn getOpacity() {
  let at = vVertexColor.xy;
  let ax = dpdx(at);
  let ay = dpdy(at);
  let px = dpdx(vPositionW);
  let py = dpdy(vPositionW);
  let turn = ax.x * ay.y - ax.y * ay.x;
  let way = select(1.0, -1.0, turn < 0.0);
  dNetAlong = normalize((px * ay.y - py * ax.y) * way + vec3f(1e-9, 0.0, 0.0));
  dNetHigh = normalize((py * ax.x - px * ay.x) * way + vec3f(0.0, 1e-9, 0.0));
  let across = normalize(cross(dNetAlong, dNetHigh) + vec3f(0.0, 0.0, 1e-9));
  dNetEye = normalize(uniform.view_position - vPositionW);
  let va = dot(dNetEye, dNetAlong);
  let vh = dot(dNetEye, dNetHigh);
  let vn = max(abs(dot(dNetEye, across)), 0.01);
  let wide = min(sqrt(vec2f(va * va, vh * vh) + vn * vn) / vn, vec2f(${f(MOST)}));
  dNetPart = netStrands(at, wide, max(abs(ax) + abs(ay), vec2f(1e-5)));
  dNetPart.z = dNetPart.z * smoothstep(uniform.netStripes.x, uniform.netStripes.y, distance(uniform.view_position, vPositionW));
  dAlpha = uniform.material_opacity * (1.0 - (1.0 - dNetPart.x) * (1.0 - dNetPart.y) * (1.0 - dNetPart.z));
}
` },
  colour: { glsl: `void getAlbedo() { dAlbedo = mix(vec3(${list(NET_RED)}), vec3(${list(POLE_RED)}), dNetPart.z / max(dNetPart.x + dNetPart.y + dNetPart.z, 1e-4)); }\n`,
    wgsl: `fn getAlbedo() { dAlbedo = mix(vec3f(${list(NET_RED)}), vec3f(${list(POLE_RED)}), dNetPart.z / max(dNetPart.x + dNetPart.y + dNetPart.z, 1e-4)); }\n` },
  /* What a round strand of this axis sends to the eye of the light of the sun: more of its lit half the nearer the sun is to the back of the eye. */
  light: { glsl: /* glsl */`${RACER_SUN.glsl}
float netTwine(vec3 axis, vec3 eye, vec3 sun) {
  vec3 s = sun - axis * dot(sun, axis), v = eye - axis * dot(eye, axis);
  float full = length(s), c = clamp(dot(s, v) / max(full * length(v), 1e-4), -1.0, 1.0), front = ((3.14159 - acos(c)) * c + sqrt(1.0 - c * c)) * 0.25;
  return full * mix(front, 0.7854 - front, ${f(THROUGH)});
}
float getLightDiffuse(vec3 worldNormal, vec3 viewDir, vec3 lightDirNorm) {
  float all = dNetPart.x + dNetPart.y + dNetPart.z;
  return (netTwine(dNetHigh, dNetEye, -lightDirNorm) * (dNetPart.x + dNetPart.z) + netTwine(dNetAlong, dNetEye, -lightDirNorm) * dNetPart.y) / max(all, 1e-4)
    * mountainSun(vPositionW) * racerSun(vPositionW, vec3(0.0), lightDirNorm);
}
`, wgsl: /* wgsl */`${RACER_SUN.wgsl}
fn netTwine(axis: vec3f, eye: vec3f, sun: vec3f) -> f32 {
  let s = sun - axis * dot(sun, axis);
  let v = eye - axis * dot(eye, axis);
  let full = length(s);
  let c = clamp(dot(s, v) / max(full * length(v), 1e-4), -1.0, 1.0);
  let front = ((3.14159 - acos(c)) * c + sqrt(1.0 - c * c)) * 0.25;
  return full * mix(front, 0.7854 - front, ${f(THROUGH)});
}
fn getLightDiffuse(worldNormal: vec3f, viewDir: vec3f, lightDirNorm: vec3f) -> f32 {
  let all = dNetPart.x + dNetPart.y + dNetPart.z;
  return (netTwine(dNetHigh, dNetEye, -lightDirNorm) * (dNetPart.x + dNetPart.z) + netTwine(dNetAlong, dNetEye, -lightDirNorm) * dNetPart.y) / max(all, 1e-4)
    * mountainSun(vPositionW) * racerSun(vPositionW, vec3f(0.0), lightDirNorm);
}
` },
};
/* Snow without the sun, over the part of the snow that the net hides from it. The width of the sun blurs it, the more the higher the strand.
 * Where a tree, a mountain or the racer already hides the sun there is nothing left to take: the sun is counted, too faint to be seen, to know how much of it gets here. */
const FAINT = .001;
const shade = {
  opacity: { glsl: /* glsl */`${MOUNTAIN_SUN.glsl}${lines.glsl}
uniform float material_opacity;
void getOpacity() {
  vec2 at = vVertexColor.xy, wide = vVertexColor.zw, seen = abs(dFdx(at)) + abs(dFdy(at));
  vec3 part = netStrands(at, wide, max(seen, at.y * ${f(SUN * 1.9)} * wide + 1e-5));
  dAlpha = material_opacity * (1.0 - (1.0 - part.x) * (1.0 - part.y) * (1.0 - part.z));
}
`, wgsl: /* wgsl */`${MOUNTAIN_SUN.wgsl}${lines.wgsl}
uniform material_opacity: f32;
fn getOpacity() {
  let at = vVertexColor.xy;
  let wide = vVertexColor.zw;
  let seen = abs(dpdx(at)) + abs(dpdy(at));
  let part = netStrands(at, wide, max(seen, at.y * ${f(SUN * 1.9)} * wide + 1e-5));
  dAlpha = uniform.material_opacity * (1.0 - (1.0 - part.x) * (1.0 - part.y) * (1.0 - part.z));
}
` },
  colour: { glsl: `void getAlbedo() { dAlbedo = vec3(${list(SNOW)}); }\n`, wgsl: `fn getAlbedo() { dAlbedo = vec3f(${list(SNOW)}); }\n` },
  light: { glsl: `${RACER_SUN.glsl}float getLightDiffuse(vec3 worldNormal, vec3 viewDir, vec3 lightDirNorm) { return ${f(FAINT)} * mountainSun(vPositionW) * racerSun(vPositionW, vec3(0.0), lightDirNorm); }\n`,
    wgsl: `${RACER_SUN.wgsl}fn getLightDiffuse(worldNormal: vec3f, viewDir: vec3f, lightDirNorm: vec3f) -> f32 { return ${f(FAINT)} * mountainSun(vPositionW) * racerSun(vPositionW, vec3f(0.0), lightDirNorm); }\n` },
  /* The sun is the last light that the engine counts, its shadows too. */
  alpha: { glsl: `gl_FragColor.a = litArgs_opacity * clamp(dAtten * ${f(1 / FAINT)}, 0.0, 1.0);\n`, wgsl: `output.color = vec4f(output.color.rgb, litArgs_opacity * clamp(dAtten * ${f(1 / FAINT)}, 0.0, 1.0));\n` },
};
export const NET_CHUNKS = { netting, shade };

type V3 = readonly [number, number, number];
/** How many times wider the strands up and along the net seem from a way (to the eye or to the sun): `along` and `up` need not be of length one. */
export function wideFor(way: V3, along: V3, up: V3): [number, number] {
  const unit = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const w = unit(way), a = unit(along), u = unit(up), n = unit([a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0]]), vn = Math.max(.01, Math.abs(dot(w, n)));
  return [dot(w, a), dot(w, u)].map(v => Math.min(MOST, Math.hypot(v, vn) / vn)) as [number, number];
}

/** Makes a plain material that of the netting, or that of its shade on the snow. Each vertex carries as its colour the
 * metres along the net and up it, and for the shade how many times wider its strands are for the sun. */
export function weave(material: pc.StandardMaterial, kind: keyof typeof NET_CHUNKS) {
  const parts = NET_CHUNKS[kind], languages = [[pc.SHADERLANGUAGE_GLSL, "glsl"], [pc.SHADERLANGUAGE_WGSL, "wgsl"]] as const;
  for (const [language, key] of languages) {
    const chunks = material.getShaderChunks(language);
    chunks.set("opacityPS", parts.opacity[key]); chunks.set("diffusePS", parts.colour[key]); chunks.set("lightDiffuseLambertPS", parts.light[key]);
    if ("alpha" in parts) chunks.set("outputAlphaPS", parts.alpha[key]);
  }
  material.shaderChunksVersion = pc.version.split(".").slice(0, 2).join(".");
  material.opacityVertexColor = true; material.opacityVertexColorChannel = "a";
  // Dull: neither the twine nor the snow in its shade throws the sun back like a mirror.
  material.useMetalness = false; material.specular.set(0, 0, 0); material.gloss = 0;
  material.blendType = pc.BLEND_NORMAL; material.depthWrite = false; material.cull = pc.CULLFACE_NONE;
  if (kind === "shade") { material.depthBias = -1; material.slopeDepthBias = -1; material.setDefine(THROWS_NONE, ""); }
  material.update();
}
