import * as pc from "playcanvas";
import type { Racer } from "./racer/racer";
import type { Quality } from "../game/types";
import { NOBODY, sendSky, skyOf } from "./racer-sky";

/* The shadow of the racer (docs/OMBRES.md). The shadow maps of the sun are spread over 180 m of piste: one of
 * their points is wider than a ski. He has a map of his own that goes with him, a point of which is 3 mm wide:
 * his skis touch the snow, his arm shades his chest. */

/** Points along a side of the map. */
const POINTS: Record<Quality, number> = { low: 512, medium: 1024, high: 1024, ultra: 2048 };
/** Room (m) left around the ends of the racer: a helmet, a thigh. */
const ROOM = .17;
/** The map grows and shrinks by steps (m), so that its points stay the same from one picture to the next. */
const GROWS = .15;
/** Half the width of the light over its distance: an edge gets blurred by this much of the way behind what throws it.
 * The sun is half a degree wide. Behind clouds, the light comes from a wide part of the sky: my own reckoning. */
const SUN = .00465, CLOUDS = .25;
/** Least blur of an edge (m): light spreads as much in the snow. */
const BLUR = .003;
/** Reads of the map in one point of the picture, spread evenly over a disc. */
const READS = Array.from({ length: 12 }, (_, i) => { const r = Math.sqrt((i + .5) / 12), a = i * 2.39996323; return [r * Math.cos(a), r * Math.sin(a)].map(v => v.toFixed(4)); });

const glsl = /* glsl */`
uniform highp sampler2DShadow racerShadeMap;
uniform mat4 racerShadeMatrix;   /* from the world to the map: place in it and depth, 0 to 1 */
uniform vec4 racerShadeWay;      /* way of the light of the sun; part of it that he takes */
uniform vec4 racerShadeBehind;   /* how far behind him along that way: x, y, z, and at the origin (m) */
uniform vec4 racerShadeGrain;    /* one over the width of the map (1/m); least blur (m); one over its depth (1/m); half the width of the light over its distance */
float racerSun(vec3 p, vec3 normal, vec3 way) {
  if (racerShadeWay.w == 0.0 || dot(way, racerShadeWay.xyz) < 0.999) return 1.0;
  float soft = racerShadeGrain.y + racerShadeGrain.w * max(0.0, dot(p, racerShadeBehind.xyz) + racerShadeBehind.w);
  float facing = dot(normal, way);
  vec3 at = (racerShadeMatrix * vec4(p + normal * (1.5 * min(soft, 0.02) * sqrt(max(0.0, 1.0 - facing * facing))), 1.0)).xyz;
  if (min(at.x, at.y) <= 0.0 || max(at.x, at.y) >= 1.0 || at.z <= 0.0) return 1.0;
  float z = min(at.z, 1.0) - 0.001 * racerShadeGrain.z, r = soft * racerShadeGrain.x, sum = 0.0;
${READS.map(([x, y]) => `  sum += textureLod(racerShadeMap, vec3(at.xy + r * vec2(${x}, ${y}), z), 0.0);`).join("\n")}
  return 1.0 - racerShadeWay.w * (1.0 - sum / ${READS.length}.0);
}
`;
const wgsl = /* wgsl */`
var racerShadeMap: texture_depth_2d;
var racerShadeMapSampler: sampler_comparison;
uniform racerShadeMatrix: mat4x4f;
uniform racerShadeWay: vec4f;
uniform racerShadeBehind: vec4f;
uniform racerShadeGrain: vec4f;
fn racerSun(p: vec3f, normal: vec3f, way: vec3f) -> f32 {
  if (uniform.racerShadeWay.w == 0.0 || dot(way, uniform.racerShadeWay.xyz) < 0.999) { return 1.0; }
  let soft = uniform.racerShadeGrain.y + uniform.racerShadeGrain.w * max(0.0, dot(p, uniform.racerShadeBehind.xyz) + uniform.racerShadeBehind.w);
  let facing = dot(normal, way);
  let at = (uniform.racerShadeMatrix * vec4f(p + normal * (1.5 * min(soft, 0.02) * sqrt(max(0.0, 1.0 - facing * facing))), 1.0)).xyz;
  if (min(at.x, at.y) <= 0.0 || max(at.x, at.y) >= 1.0 || at.z <= 0.0) { return 1.0; }
  let z = min(at.z, 1.0) - 0.001 * uniform.racerShadeGrain.z;
  let r = soft * uniform.racerShadeGrain.x;
  var sum = 0.0;
${READS.map(([x, y]) => `  sum += textureSampleCompareLevel(racerShadeMap, racerShadeMapSampler, at.xy + r * vec2f(${x}, ${y}), z);`).join("\n")}
  return 1.0 - uniform.racerShadeWay.w * (1.0 - sum / ${READS.length}.0);
}
`;
/** `racerSun(p, normal, way)`: part of a light that comes to a point past the racer, if that light is the sun.
 * `normal`: of a surface that is in the map itself, or zero. */
export const RACER_SUN = { glsl, wgsl };

type V3 = readonly [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const array = (v: pc.Vec3): V3 => [v.x, v.y, v.z];

/** The square of light that holds these points, seen along `way`: its middle, just behind them all, and half its width (m). */
export function squareAround(points: readonly V3[], right: V3, up: V3, way: V3, last = 0) {
  const ends = [right, up, way].map(axis => { const along = points.map(p => dot(p, axis)); return [Math.min(...along), Math.max(...along)]; });
  const [r, u] = ends.map(([a, b]) => (a + b) / 2), w = ends[2][1] + ROOM, need = Math.max(ends[0][1] - ends[0][0], ends[1][1] - ends[1][0]) / 2 + ROOM;
  const half = need <= last && need > last - 2 * GROWS ? last : GROWS * Math.ceil(need / GROWS);
  return { middle: [0, 1, 2].map(k => r * right[k] + u * up[k] + w * way[k]) as unknown as V3, half };
}
/** How far (m) a point lies behind the racer along the light, seen as a sheet from his feet to his head that faces
 * it: x, y and z of that point count for so much, and so much more. */
export function behindHim(feet: V3, head: V3, way: V3): readonly [number, number, number, number] {
  const tall: V3 = [head[0] - feet[0], head[1] - feet[1], head[2] - feet[2]], across = cross(tall, way), wide = Math.hypot(...across), size = Math.hypot(...tall);
  // His head towards the sun: he is as deep as he is tall, and his middle stands for him.
  const flat = wide < .35 * size, n = flat ? way : cross(across, tall), through = dot(n, way), from: V3 = flat ? [feet[0] + tall[0] / 2, feet[1] + tall[1] / 2, feet[2] + tall[2] / 2] : feet;
  return [n[0] / through, n[1] / through, n[2] / through, -dot(from, n) / through];
}

const send = (device: pc.GraphicsDevice, values: Record<string, unknown>) => { for (const [name, value] of Object.entries(values)) device.scope.resolve(name).setValue(value); };
/** What the surfaces read before there is a racer: he keeps nothing from them. */
export function noRacer(device: pc.GraphicsDevice) {
  const racerShadeMap = new pc.Texture(device, { name: "No shadow of the racer", width: 1, height: 1, format: pc.PIXELFORMAT_DEPTH, mipmaps: false, compareOnRead: true, compareFunc: pc.FUNC_LESS,
    minFilter: pc.FILTER_LINEAR, magFilter: pc.FILTER_LINEAR, addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE });
  send(device, { racerShadeMap, racerShadeMatrix: pc.Mat4.IDENTITY.data, racerShadeWay: [0, 0, 0, 0], racerShadeBehind: [0, 0, 0, 0], racerShadeGrain: [1, BLUR, 1, 0] });
  sendSky(device, NOBODY);
}

/** Draws the racer, seen from the sun, in a map that all lit surfaces read. */
export class RacerShade {
  private readonly layer = new pc.Layer({ name: "Shadow of the racer" });
  private readonly light = new pc.Entity("Shadow of the racer");
  /** Read while there is none (`noRacer`). */
  private readonly none: pc.Texture;
  private readonly box = new pc.BoundingBox();
  private worn: { copy: pc.MeshInstance; ski: number }[] = [];
  /** His bones as his shadow has them, by those that he is drawn with, and how many times they moved. */
  private readonly skins = new Map<pc.SkinInstance, { skin: pc.SkinInstance; node: pc.GraphNode }>();
  private moves = 0;
  private half = 0;
  private wide = SUN;
  private behind: readonly number[] = [0, 0, 0, 0];

  constructor(private readonly app: pc.AppBase, private readonly camera: pc.Entity, private readonly sun: pc.Entity) {
    app.scene.layers.push(this.layer);
    camera.camera!.layers = [...camera.camera!.layers, this.layer.id];
    this.light.addComponent("light", { type: "directional", layers: [this.layer.id], castShadows: true, shadowType: pc.SHADOW_PCF3_32F, shadowResolution: POINTS.high, numCascades: 1,
      shadowBias: .04, normalOffsetBias: 0 });
    sun.addChild(this.light);
    this.none = app.graphicsDevice.scope.resolve("racerShadeMap").getValue() as pc.Texture;
    // The map and its matrix are ready when the camera of the race starts to draw.
    app.scene.on("prerender", (seen: pc.CameraComponent) => { if (seen === camera.camera) this.send(this.worn.length ? sun.light!.shadowIntensity : 0); });
  }
  /** Takes the shadow of this racer over from the maps of the sun. `covered`: the sky is. */
  wear(racer: Racer, quality: Quality, covered: boolean) {
    this.clear(); this.wide = covered ? CLOUDS : SUN;
    this.light.light!.shadowResolution = POINTS[quality];
    for (const { part, ski } of racer.parts()) {
      const copy = new pc.MeshInstance(part.mesh!, part.material!, part.node);
      copy.skinInstance = part.skinInstance && this.whole(part, racer); copy.castShadows = true; copy.cull = false;
      this.worn.push({ copy, ski });
    }
    racer.throwShadow(false);
    this.layer.addShadowCasters(this.worn.map(w => w.copy));
    this.half = 0;
  }
  /** The same bones, but he keeps the head that the camera in his helmet takes from him. */
  private whole({ skinInstance, node }: pc.MeshInstance, racer: Racer) {
    const drawn = skinInstance!, known = this.skins.get(drawn); if (known) return known.skin;
    const skin = new pc.SkinInstance((drawn as unknown as { skin: pc.Skin }).skin);
    skin.rootBone = drawn.rootBone; skin.bones = drawn.bones.map(bone => bone === racer.bones.head ? racer.crown : bone);
    this.skins.set(drawn, { skin, node });
    return skin;
  }
  clear() {
    this.layer.removeShadowCasters(this.worn.map(w => w.copy));
    for (const { copy } of this.worn) { copy.skinInstance = null; copy.destroy(); }
    for (const { skin } of this.skins.values()) skin.destroy();
    this.worn = []; this.skins.clear(); sendSky(this.app.graphicsDevice, NOBODY);
  }
  follow(racer: Racer) {
    const { right, up, forward } = this.light, axes = [array(right), array(forward), [-up.x, -up.y, -up.z] as V3] as const;
    const far = racer.farSkis();
    racer.throwShadow(far);
    for (const { copy, ski } of this.worn) copy.visible = ski < 0 || !far[ski];
    // The engine only moves the bones of what a camera draws.
    this.moves++; for (const { skin, node } of this.skins.values()) skin.updateMatrixPalette(node, this.moves);
    const { points, feet, head } = racer.ends(far);
    const { middle, half } = squareAround(points, ...axes, this.half); this.half = half;
    // The engine fits its square to a box that lies along the axes of the world, and draws nothing behind it.
    const [r, u, w] = axes.map(a => Math.abs(a[0]) + Math.abs(a[1]) + Math.abs(a[2])), size = half / Math.max(r, u);
    this.box.center.set(...middle.map((v, k) => v - w * size * axes[2][k]) as [number, number, number]); this.box.halfExtents.set(size, size, size);
    this.light.light!.shadowBounds = this.box;
    this.behind = behindHim(feet, head, axes[2]);
    sendSky(this.app.graphicsDevice, skyOf(racer));
  }
  private send(strength: number) {
    const light = this.light.light!.light as unknown as { getRenderData(camera: null, face: number): { shadowBuffer: pc.Texture | null; shadowMatrix: pc.Mat4; shadowCamera: { _farClip: number } } };
    const drawn = light.getRenderData(null, 0), map = strength ? drawn.shadowBuffer : null, way = this.light.up;
    send(this.app.graphicsDevice, { racerShadeMap: map ?? this.none, racerShadeMatrix: drawn.shadowMatrix.data, racerShadeWay: [-way.x, -way.y, -way.z, map ? strength : 0], racerShadeBehind: this.behind,
      racerShadeGrain: [.5 / (this.half || 1), Math.max(BLUR, 2.4 * this.half / this.light.light!.shadowResolution), 1 / (drawn.shadowCamera._farClip || 1), this.wide] });
  }
}
