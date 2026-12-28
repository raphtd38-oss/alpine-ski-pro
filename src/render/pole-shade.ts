import * as pc from "playcanvas";

/* The shadows of the gate poles on the snow (docs/OMBRES.md). A pole is 3 cm across: the maps of the sun, whose
 * points are as wide or wider, lose it or tear it to pieces. So each point of the snow works out how much of the
 * sun the nearest poles hide from it: a straight line in front of a disc, spread over what one point of the
 * picture covers. It is as sharp as the sun allows, at any distance. */

/** Poles that can shade the snow at once, and points of each: straight, or bent when the racer strikes it. */
export const SHADING_POLES = 16;
const POINTS = 4;
/** Half the width of the sun over its distance, and least blur of an edge (m), as for the racer (racer-shade.ts). */
const SUN = .00465, BLUR = .003;
/** The farthest of those poles, beyond the racer and before him (m), and part of that distance over which its shadow fades. */
const AHEAD = 130, BEHIND = 45, FADES = .2;

const glsl = /* glsl */`
uniform vec4 poleShadeWay;                              /* way of the light of the sun; how many poles */
uniform vec4 poleShadeRound[${SHADING_POLES}];          /* ball that holds the shadow of a pole: its middle, its radius squared (m) */
uniform vec4 poleShadePoints[${SHADING_POLES * POINTS}]; /* points of the poles; radius (m), last: part of the light that they take */
float dPoleSun = 1.0;
void passPoles(vec3 p) {
  vec3 dx = dFdx(p), dy = dFdy(p), way = poleShadeWay.xyz;
  dPoleSun = 1.0;
  for (int i = 0; i < int(poleShadeWay.w); i++) {
    vec3 off = p - poleShadeRound[i].xyz;
    if (dot(off, off) > poleShadeRound[i].w) continue;
    float hidden = 0.0;
    for (int k = ${POINTS} * i; k < ${POINTS} * i + ${POINTS - 1}; k++) {
      vec3 start = poleShadePoints[k].xyz, piece = poleShadePoints[k + 1].xyz - start, r = p - start;
      float down = dot(piece, way), radius = poleShadePoints[k].w;
      vec3 seen = piece - down * way;
      float size = length(seen);
      if (size < 0.0001) continue;
      vec3 u = seen / size, v = cross(way, u);
      float along = dot(r, u), across = dot(r, v), behind = dot(r, way) - down * clamp(along / size, 0.0, 1.0);
      if (behind < radius) continue;
      float soft = max(${BLUR}, ${SUN} * behind), a = soft + 0.5 * (abs(dot(dx, u)) + abs(dot(dy, u))), b = soft + 0.5 * (abs(dot(dx, v)) + abs(dot(dy, v)));
      hidden += clamp((min(along + a, size) - max(along - a, 0.0)) / (2.0 * a), 0.0, 1.0) * clamp((min(across + b, radius) - max(across - b, -radius)) / (2.0 * b), 0.0, 1.0);
    }
    dPoleSun *= 1.0 - min(hidden, 1.0) * poleShadePoints[${POINTS} * i + ${POINTS - 1}].w;
  }
}
float poleSun(vec3 way) { return dot(way, poleShadeWay.xyz) < 0.999 ? 1.0 : dPoleSun; }
`;
const wgsl = /* wgsl */`
uniform poleShadeWay: vec4f;
uniform poleShadeRound: array<vec4f, ${SHADING_POLES}>;
uniform poleShadePoints: array<vec4f, ${SHADING_POLES * POINTS}>;
var<private> dPoleSun: f32 = 1.0;
fn passPoles(p: vec3f) {
  let dx = dpdx(p);
  let dy = dpdy(p);
  let way = uniform.poleShadeWay.xyz;
  dPoleSun = 1.0;
  for (var i = 0; i < i32(uniform.poleShadeWay.w); i++) {
    let off = p - uniform.poleShadeRound[i].xyz;
    if (dot(off, off) > uniform.poleShadeRound[i].w) { continue; }
    var hidden = 0.0;
    for (var k = ${POINTS} * i; k < ${POINTS} * i + ${POINTS - 1}; k++) {
      let start = uniform.poleShadePoints[k].xyz;
      let piece = uniform.poleShadePoints[k + 1].xyz - start;
      let r = p - start;
      let down = dot(piece, way);
      let radius = uniform.poleShadePoints[k].w;
      let seen = piece - down * way;
      let size = length(seen);
      if (size < 0.0001) { continue; }
      let u = seen / size;
      let v = cross(way, u);
      let along = dot(r, u);
      let across = dot(r, v);
      let behind = dot(r, way) - down * clamp(along / size, 0.0, 1.0);
      if (behind < radius) { continue; }
      let soft = max(${BLUR}, ${SUN} * behind);
      let a = soft + 0.5 * (abs(dot(dx, u)) + abs(dot(dy, u)));
      let b = soft + 0.5 * (abs(dot(dx, v)) + abs(dot(dy, v)));
      hidden += clamp((min(along + a, size) - max(along - a, 0.0)) / (2.0 * a), 0.0, 1.0) * clamp((min(across + b, radius) - max(across - b, -radius)) / (2.0 * b), 0.0, 1.0);
    }
    dPoleSun *= 1.0 - min(hidden, 1.0) * uniform.poleShadePoints[${POINTS} * i + ${POINTS - 1}].w;
  }
}
fn poleSun(way: vec3f) -> f32 { return select(dPoleSun, 1.0, dot(way, uniform.poleShadeWay.xyz) < 0.999); }
`;
/** `passPoles(p)` looks at a point of the snow, once, before the lights; then `poleSun(way)` is the part of a light
 * that comes to it past the gate poles, if that light is the sun. */
export const POLE_SUN = { glsl, wgsl };

type V3 = readonly [number, number, number];
/** A pole in the world: points of its axis from the snow to its tip, two or four of them. */
export interface Shaft { points: readonly V3[]; radius: number }

/** What the shader reads for these poles, the nearest first. `racer`: his place; `on`: way that the camera looks, on the ground; `way`: that of the light. */
export function shadeOfPoles(shafts: readonly Shaft[], racer: V3, on: readonly [number, number], way: V3, snow: (x: number, z: number) => number) {
  const near = shafts.map(shaft => {
    const [x, , z] = shaft.points[0], dx = x - racer[0], dz = z - racer[2], far = Math.hypot(dx, dz);
    return { shaft, share: far / (dx * on[0] + dz * on[1] < 0 ? BEHIND : AHEAD) };
  }).filter(p => p.share < 1).sort((a, b) => a.share - b.share);
  // The last of them fade away, so that none comes up at once.
  const limit = near[SHADING_POLES]?.share ?? 1, taken = near.slice(0, SHADING_POLES);
  const round = new Float32Array(4 * SHADING_POLES), points = new Float32Array(4 * POINTS * SHADING_POLES);
  taken.forEach(({ shaft: { points: at, radius }, share }, i) => {
    const all = at.length === POINTS ? at : Array.from({ length: POINTS }, (_, k) => [0, 1, 2].map(c => at[0][c] + (at[1][c] - at[0][c]) * k / (POINTS - 1)) as unknown as V3);
    all.forEach((p, k) => points.set([...p, k < POINTS - 1 ? radius : Math.min(1, (1 - share / limit) / FADES)], 4 * (POINTS * i + k)));
    // From its foot to where the light that passes its tip meets the snow.
    const foot = all[0], tip = all[POINTS - 1]; let far = 0;
    for (let n = 0; n < 8; n++) far = Math.min(15, Math.max(0, far + (tip[1] + far * way[1] - snow(tip[0] + far * way[0], tip[2] + far * way[2])) / Math.max(.1, -way[1])));
    const ends = [...all, tip.map((v, c) => v + far * way[c])], middle = [0, 1, 2].map(c => (Math.min(...ends.map(p => p[c])) + Math.max(...ends.map(p => p[c]))) / 2);
    round.set([...middle, (Math.max(...ends.map(p => Math.hypot(...p.map((v, c) => v - middle[c])))) * 1.05 + .3) ** 2], 4 * i);
  });
  return { count: taken.length, round, points };
}

/** Tells the snow where the poles stand. */
export class PoleShade {
  constructor(private readonly device: pc.GraphicsDevice) { this.send([0, -1, 0], 0, new Float32Array(4 * SHADING_POLES), new Float32Array(4 * POINTS * SHADING_POLES)); }
  follow(shafts: readonly Shaft[], racer: V3, on: readonly [number, number], way: V3, snow: (x: number, z: number) => number) {
    const { count, round, points } = shadeOfPoles(shafts, racer, on, way, snow);
    this.send(way, count, round, points);
  }
  clear() { this.device.scope.resolve("poleShadeWay").setValue([0, -1, 0, 0]); }
  private send(way: V3, count: number, round: Float32Array, points: Float32Array) {
    const set = (name: string, value: unknown) => this.device.scope.resolve(name).setValue(value);
    set("poleShadeWay", [...way, count]); set("poleShadeRound[0]", round); set("poleShadePoints[0]", points);
  }
}
