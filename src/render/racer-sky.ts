import * as pc from "playcanvas";
import type { Racer } from "./racer/racer";

/* The light of the sky that the racer keeps from the snow (docs/OMBRES.md): soft and wide under his body, dark
 * along his skis. Behind clouds it is the only shadow there is. He is reduced to nine round limbs and two skis that
 * bend, for which the hidden part of the sky is known; the limbs are as thick as makes the whole match what Cycles
 * finds under the real model (scripts/racer/skytruth.py). */

/** From one bone to another, or along a third axis by the bone (height, from, to); thickness (m). */
type Limb = readonly [bone: string, to: string | readonly [height: number, from: number, to: number], thick: number];
const LIMBS: readonly Limb[] = [["pelvis", "neck", .087], ...["R", "L"].flatMap((s): Limb[] => [
  ["thigh" + s, "shin" + s, .074], ["shin" + s, "cuff" + s, .079], ["arm" + s, "fore" + s, .081], ["mount" + s, [.05, -.13, .19], .035]])];
const COUNT = LIMBS.length;
/** Beyond this he hides nothing worth it (m): from his pelvis, and from the end of a ski. */
const REACH = 2.4, ASIDE = .6;

const glsl = /* glsl */`
uniform vec4 racerSkyRound;                 /* pelvis; one over the square of the reach (1/m2) */
uniform vec4 racerSkyLimbs[${2 * COUNT}];   /* limbs: an end, thickness; way to the other end, length (m) */
uniform vec4 racerSkySkis[8];               /* skis: middle, reach as above; way to the shovel, half length; bend, how it widens; half width, thickness over width */
float racerSky(vec3 p, vec3 n) {
  float left = 1.0;
  vec3 off = p - racerSkyRound.xyz;
  float near = 1.0 - dot(off, off) * racerSkyRound.w;
  if (near > 0.0) for (int i = 0; i < ${COUNT}; i++) {
    vec4 one = racerSkyLimbs[2 * i], two = racerSkyLimbs[2 * i + 1];
    vec3 a = one.xyz - p;
    float down = clamp(-dot(a, two.xyz), 0.0, two.w), rest = two.w - down;
    vec3 d = a + down * two.xyz;
    float far = max(length(d), one.w), q = one.w / far;
    float tube = 0.5 * (down * inversesqrt(down * down + far * far) + rest * inversesqrt(rest * rest + far * far));
    left *= 1.0 - min(4.0 * near, 1.0) * mix(q * q, q, tube) * max(0.0, dot(d, n)) / far;
  }
  for (int i = 0; i < 8; i += 4) {
    vec3 d = racerSkySkis[i].xyz - p;
    near = 1.0 - dot(d, d) * racerSkySkis[i].w;
    if (near <= 0.0) continue;
    vec4 on = racerSkySkis[i + 1], bend = racerSkySkis[i + 2], wide = racerSkySkis[i + 3];
    float along = -dot(d, on.xyz), u = clamp(along / on.w, -1.0, 1.0);
    vec3 c = d + u * on.w * on.xyz + u * u * bend.xyz, up = normalize(n - dot(n, on.xyz) * on.xyz), side = cross(up, on.xyz), thick = wide.w * cross(on.xyz, wide.xyz);
    c -= dot(c, on.xyz) * on.xyz;
    float grown = 1.0 + bend.w * u * u;
    vec4 across = vec4(1.0, 1.0, -1.0, -1.0), over = vec4(1.0, -1.0, 1.0, -1.0);
    vec4 x = dot(c, side) + grown * dot(wide.xyz, side) * across + dot(thick, side) * over;
    vec4 y = max(dot(c, up) + grown * dot(wide.xyz, up) * across + dot(thick, up) * over, vec4(0.001));
    vec4 s = x * inversesqrt(x * x + y * y);
    float f = dot(c, c) + 0.000001, a = 0.98 * on.w - along, b = 0.98 * on.w + along;
    float share = clamp(0.5 * (a * inversesqrt(a * a + f) + b * inversesqrt(b * b + f)), 0.0, 1.0);
    left *= 1.0 - min(4.0 * near, 1.0) * share * 0.5 * (max(max(s.x, s.y), max(s.z, s.w)) - min(min(s.x, s.y), min(s.z, s.w)));
  }
  return left;
}
`;
const wgsl = /* wgsl */`
uniform racerSkyRound: vec4f;
uniform racerSkyLimbs: array<vec4f, ${2 * COUNT}>;
uniform racerSkySkis: array<vec4f, 8>;
fn racerSky(p: vec3f, n: vec3f) -> f32 {
  var left = 1.0;
  let off = p - uniform.racerSkyRound.xyz;
  let close = 1.0 - dot(off, off) * uniform.racerSkyRound.w;
  if (close > 0.0) {
    for (var i = 0; i < ${COUNT}; i++) {
      let one = uniform.racerSkyLimbs[2 * i];
      let two = uniform.racerSkyLimbs[2 * i + 1];
      let a = one.xyz - p;
      let down = clamp(-dot(a, two.xyz), 0.0, two.w);
      let rest = two.w - down;
      let d = a + down * two.xyz;
      let far = max(length(d), one.w);
      let q = one.w / far;
      let tube = 0.5 * (down * inverseSqrt(down * down + far * far) + rest * inverseSqrt(rest * rest + far * far));
      left *= 1.0 - min(4.0 * close, 1.0) * mix(q * q, q, tube) * max(0.0, dot(d, n)) / far;
    }
  }
  for (var i = 0; i < 8; i += 4) {
    let d = uniform.racerSkySkis[i].xyz - p;
    let near = 1.0 - dot(d, d) * uniform.racerSkySkis[i].w;
    if (near <= 0.0) { continue; }
    let on = uniform.racerSkySkis[i + 1];
    let bend = uniform.racerSkySkis[i + 2];
    let wide = uniform.racerSkySkis[i + 3];
    let along = -dot(d, on.xyz);
    let u = clamp(along / on.w, -1.0, 1.0);
    var c = d + u * on.w * on.xyz + u * u * bend.xyz;
    let up = normalize(n - dot(n, on.xyz) * on.xyz);
    let side = cross(up, on.xyz);
    let thick = wide.w * cross(on.xyz, wide.xyz);
    c -= dot(c, on.xyz) * on.xyz;
    let grown = 1.0 + bend.w * u * u;
    let across = vec4f(1.0, 1.0, -1.0, -1.0);
    let over = vec4f(1.0, -1.0, 1.0, -1.0);
    let x = dot(c, side) + grown * dot(wide.xyz, side) * across + dot(thick, side) * over;
    let y = max(dot(c, up) + grown * dot(wide.xyz, up) * across + dot(thick, up) * over, vec4f(0.001));
    let s = x * inverseSqrt(x * x + y * y);
    let f = dot(c, c) + 0.000001;
    let a = 0.98 * on.w - along;
    let b = 0.98 * on.w + along;
    let share = clamp(0.5 * (a * inverseSqrt(a * a + f) + b * inverseSqrt(b * b + f)), 0.0, 1.0);
    left *= 1.0 - min(4.0 * near, 1.0) * share * 0.5 * (max(max(s.x, s.y), max(s.z, s.w)) - min(min(s.x, s.y), min(s.z, s.w)));
  }
  return left;
}
`;
/** `racerSky(p, normal)`: part of the light of the sky that he leaves to a point of the snow. */
export const RACER_SKY = { glsl, wgsl };

/** What the shader reads for the racer as he is drawn. */
export function skyOf(racer: Pick<Racer, "bones" | "skiShapes">) {
  const at = (bone: string, x = 0, y = 0, z = 0) => racer.bones[bone].getWorldTransform().transformPoint(new pc.Vec3(x, y, z));
  const limbs = new Float32Array(8 * COUNT), skis = new Float32Array(32), pelvis = at("pelvis");
  LIMBS.forEach(([bone, to, thick], i) => {
    const [from, end] = typeof to === "string" ? [at(bone), at(to)] : [at(bone, 0, to[0], to[1]), at(bone, 0, to[0], to[2])], way = end.sub(from), size = way.length();
    way.mulScalar(1 / size); limbs.set([from.x, from.y, from.z, thick, way.x, way.y, way.z, size], 8 * i);
  });
  racer.skiShapes().forEach(({ middle, half, bend, grows, wide, thick }, i) => {
    const size = Math.hypot(...half), broad = Math.hypot(...wide);
    skis.set([...middle, 1 / (size + ASIDE) ** 2, ...half.map(v => v / size), size, ...bend, grows, ...wide, thick / broad], 16 * i);
  });
  return { round: [pelvis.x, pelvis.y, pelvis.z, 1 / REACH ** 2], limbs, skis };
}
/** Nobody: too far for every point. */
export const NOBODY = { round: [0, 0, 0, 1e9], limbs: new Float32Array(8 * COUNT).fill(1), skis: new Float32Array(32).map((_, i) => i % 16 === 3 ? 1e9 : 1) };
export function sendSky(device: pc.GraphicsDevice, { round, limbs, skis }: { round: readonly number[]; limbs: Float32Array; skis: Float32Array }) {
  const set = (name: string, value: unknown) => device.scope.resolve(name).setValue(value);
  set("racerSkyRound", round); set("racerSkyLimbs[0]", limbs); set("racerSkySkis[0]", skis);
}
