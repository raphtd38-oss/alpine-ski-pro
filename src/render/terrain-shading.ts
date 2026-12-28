import * as pc from "playcanvas";
import { MOUNTAIN_SUN, skyPastRacer } from "./mountain-shade";
import { POLE_SUN } from "./pole-shade";
import { RACER_SUN } from "./racer-shade";
import { THROWS_NONE } from "./cast-shadows";
import { shadeMountains } from "./mountains/shader";

/**
 * Per-pixel surface of the measured terrain: dolomite, snow ledges, wind-worn
 * powder, distant forest.
 *
 * The LiDAR nodes stand 5 m apart (50 m for the regional relief). Colours
 * stored on the nodes drew triangles: saw teeth along every cliff foot and
 * blurred stains on the far mountains. The nodes now only store what was
 * measured there, and the fragment shader draws the border and the texture:
 *
 *   vertex colour  R  sunlight reaching the node past the mountains (0..1): by day, where the map of their
 *                     shade does not reach (mountain-shade.ts)
 *                  G  distance outside the nets, 0 = 10 m inside, 1 = 15 m outside
 *                  B  cover: 0 closed forest, .5 snow, 1 bare rock
 *                  A  polished ice (0..1)
 *
 * Two small tileable maps (noise and its slopes) feed every layer. The shader reads heights of
 * the terrain, never writes them: physics and collision are unchanged.
 */
export const encodeEdge = (edgeM: number) => Math.max(0, Math.min(1, (edgeM + 10) / 25));
/** Forest and bare rock exclude each other; the rock wins. */
export const encodeCover = (forest: number, bare: number) =>
  Math.max(0, Math.min(1, bare > .02 ? .5 + .5 * bare : .5 - .5 * forest));

/* ---------- tileable noise ---------- */
function lattice(seed: number, cells: number) {
  const v = new Float32Array(cells * cells);
  let s = seed | 0;
  for (let k = 0; k < v.length; k++) {
    s = s + 0x6D2B79F5 | 0;
    let t = Math.imul(s ^ s >>> 15, 1 | s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    v[k] = ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  return v;
}
/** Periodic value noise summed over octaves, normalised to 0..1. */
export function tileableNoise(size: number, seed: number, baseCells: number, octaves: number,
  ridged = false, gain = .5) {
  const out = new Float32Array(size * size);
  let amplitude = 1;
  for (let o = 0, cells = baseCells; o < octaves && cells <= size; o++, cells *= 2, amplitude *= gain) {
    const v = lattice(seed + o * 7919, cells);
    const at = new Int32Array(size), next = new Int32Array(size), mix = new Float32Array(size);
    for (let x = 0; x < size; x++) {
      const f = x * cells / size, i = Math.floor(f), t = f - i;
      at[x] = i; next[x] = (i + 1) % cells; mix[x] = t * t * t * (t * (t * 6 - 15) + 10);
    }
    for (let y = 0; y < size; y++) {
      const r0 = at[y] * cells, r1 = next[y] * cells, ty = mix[y];
      for (let x = 0; x < size; x++) {
        const tx = mix[x], a = at[x], b = next[x];
        const top = v[r0 + a] + (v[r0 + b] - v[r0 + a]) * tx;
        const low = v[r1 + a] + (v[r1 + b] - v[r1 + a]) * tx;
        const n = top + (low - top) * ty;
        out[y * size + x] += amplitude * (ridged ? 1 - Math.abs(2 * n - 1) : n);
      }
    }
  }
  let min = Infinity, max = -Infinity;
  for (const n of out) { if (n < min) min = n; if (n > max) max = n; }
  for (let k = 0; k < out.length; k++) out[k] = (out[k] - min) / (max - min || 1);
  return out;
}

/** Slope range stored by the gradient map, in noise units per texture width. */
export const GRADIENT_RANGE = 48;
/** Slopes (du, dv) of a periodic field, packed around 127.5 for an 8-bit map. */
export function packGradient(field: Float32Array, size: number, out: Uint8Array, channel: number) {
  const pack = (slope: number) => Math.round(Math.max(0, Math.min(255, 127.5 + 127.5 * slope / GRADIENT_RANGE)));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const at = (dx: number, dy: number) => field[(y + dy + size) % size * size + (x + dx + size) % size];
    const k = (y * size + x) * 4 + channel;
    out[k] = pack((at(1, 0) - at(-1, 0)) * size / 2);
    out[k + 1] = pack((at(0, 1) - at(0, -1)) * size / 2);
  }
}

/** Pixels of the three photographed maps of one rock face (RGBA, same size). */
export interface RockPhoto { size: number; colour: Uint8ClampedArray; normal: Uint8ClampedArray; occlusion: Uint8ClampedArray }
/** Range of the packed photograph: slope (height over width), tone over its mean. */
export const ROCK_SLOPE = 2, ROCK_TONE = 2.5;
/** One map for the walls. RG: slope of the relief, right and up. B: brightness
 * over the mean, so that the stone keeps the colour of its massif. A: open sky,
 * dark in the cracks. Unlike a normal map, every channel averages correctly. */
export function packRock({ size, colour, normal, occlusion }: RockPhoto) {
  const linear = Float32Array.from({ length: 256 }, (_, v) => (v / 255) ** 2.2);
  const tone = new Float32Array(size * size), out = new Uint8Array(size * size * 4);
  let mean = 0;
  for (let k = 0; k < tone.length; k++) {
    tone[k] = .2126 * linear[colour[k * 4]] + .7152 * linear[colour[k * 4 + 1]] + .0722 * linear[colour[k * 4 + 2]];
    mean += tone[k] / tone.length;
  }
  const byte = (v: number) => Math.round(255 * Math.max(0, Math.min(1, v)));
  for (let k = 0; k < tone.length; k++) {
    const z = Math.max(.2, normal[k * 4 + 2] / 127.5 - 1);
    for (const c of [0, 1]) out[k * 4 + c] = byte(.5 - (normal[k * 4 + c] / 127.5 - 1) / z / ROCK_SLOPE / 2);
    out[k * 4 + 2] = byte(tone[k] / (mean || 1) / ROCK_TONE);
    out[k * 4 + 3] = occlusion[k * 4];
  }
  return out;
}

export interface TerrainTextures {
  /** Two layers in one texture: hardware gives a surface sixteen textures, and the snow reads them all. */
  relief: pc.Texture; rock: pc.Texture;
  /** Share of ochre walls, 0..1: the Dolomites have them, the other massifs hardly. */
  ochre: number;
}
/** First layer of the relief: R broad relief, G ridged fractures, B fine grain, A clumps.
 * Second: RG slope of the broad relief, BA slope of the fractures. The
 * bump comes from this map, so it is filtered with distance like any texture. */
export function terrainTextures(device: pc.GraphicsDevice, size: number, anisotropy: number, photo?: RockPhoto | null, ochre = 1): TerrainTextures {
  const layers = [
    tileableNoise(size, 11, 4, 6),
    tileableNoise(size, 23, 6, 5, true, .55),
    tileableNoise(size, 37, 32, 4, false, .7),
    tileableNoise(size, 53, 12, 4, false, .6),
  ];
  const pixels = new Uint8Array(size * size * 4), slopes = new Uint8Array(size * size * 4);
  layers.forEach((layer, c) => { for (let k = 0; k < layer.length; k++) pixels[k * 4 + c] = Math.round(layer[k] * 255); });
  packGradient(layers[0], size, slopes, 0);
  packGradient(layers[1], size, slopes, 2);
  const texture = (name: string, level: Uint8Array | Uint8Array[], size: number) => new pc.Texture(device, {
    name, width: size, height: size, format: pc.PIXELFORMAT_RGBA8, ...(Array.isArray(level) && { arrayLength: level.length }),
    mipmaps: true, anisotropy, minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR,
    addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_REPEAT, levels: [level] as Uint8Array[],
  });
  return { ochre, relief: texture("Terrain noise and its slopes (procedural)", [pixels, slopes], size),
    // Without the photograph: flat, of average brightness, no crack.
    rock: photo ? texture("Terrain rock (photograph)", packRock(photo), photo.size)
      : texture("Terrain rock (plain)", new Uint8Array([128, 128, 255 / ROCK_TONE, 255]), 1) };
}

/* ---------- shader ---------- */
/** Metres before the edge of this ground over which it turns into the painted mountains. */
export const PAINTED_EDGE = 120;

const albedoGLSL = /* glsl */`
uniform vec3 material_diffuse;
uniform mediump sampler2DArray terrainReliefMap;  // the noise, then its slopes
uniform sampler2D terrainRockMap;
uniform sampler2D terrainShadeMap;  // seen from above: sun between the trees, sky between their crowns
uniform float terrainOchre;
uniform vec4 terrainWindow;   // edges of this ground: west, south, east, north, metres from the start
uniform vec4 terrainWay;      // way of the course (east, north); 1 where the edge of this ground turns
                              // into the painted mountains; sunlight that the shade of a mountain takes
uniform float terrainReach;   // metres from the eye where the shadow maps end
#ifdef STD_DIFFUSEDETAIL_TEXTURE
  #include "detailModesPS"
#endif

float tRock = 0.0;            // bare rock share of the pixel
float tWild = 0.0;            // 0 groomed piste, 1 natural snow
float tIce = 0.0;
float tPainted = 0.0;         // 1 where the picture of the mountains has taken over
float tSun = 1.0;             // sunlight that the mountains and the distant trees let through
vec3 tSlope = vec3(0.0);      // world gradient of the fine relief (m per m)
float tBedLod;                // finest level read in the stretched noises
vec2 tPhoto;                  // tone and open sky of the last wallPhoto

vec4 terrainNoise(vec2 p) { return texture(terrainReliefMap, vec3(p, 0.0)); }
vec4 terrainSlope(vec2 p) { return (texture(terrainReliefMap, vec3(p, 1.0)) * 2.0 - 1.0) * 48.0; }

/* Side projections for the walls: bedding stays level, fractures upright. */
vec2 wallX(vec3 p, vec2 scale) { return vec2(p.z * scale.x, -p.y * scale.y); }
vec2 wallZ(vec3 p, vec2 scale) { return vec2(p.x * scale.x + 0.37, -p.y * scale.y); }
vec4 wallNoise(vec3 p, vec2 w, vec2 scale) {
  return terrainNoise(wallX(p, scale)) * w.x + terrainNoise(wallZ(p, scale)) * w.y;
}
/* World gradient of (R * amount.x + G * amount.y) on the two projections. */
vec3 wallSlope(vec3 p, vec2 w, vec2 scale, vec2 amount) {
  vec4 a = terrainSlope(wallX(p, scale)) * w.x, b = terrainSlope(wallZ(p, scale)) * w.y;
  vec2 sa = (a.xy * amount.x + a.zw * amount.y) * scale;
  vec2 sb = (b.xy * amount.x + b.zw * amount.y) * scale;
  return vec3(sb.x, -sa.y - sb.y, sa.x);
}
/* The same two for beds and streaks, stretched 8 to 12 times: their finest
 * octaves would draw brushed hair, the photograph gives that detail. */
float bedNoise(vec3 p, vec2 w, vec2 scale) {
  return textureLod(terrainReliefMap, vec3(wallX(p, scale), 0.0), tBedLod).r * w.x + textureLod(terrainReliefMap, vec3(wallZ(p, scale), 0.0), tBedLod).r * w.y;
}
vec3 bedSlope(vec3 p, vec2 w, vec2 scale) {
  vec2 a = (textureLod(terrainReliefMap, vec3(wallX(p, scale), 1.0), tBedLod).xy * 2.0 - 1.0) * 48.0 * w.x * scale;
  vec2 b = (textureLod(terrainReliefMap, vec3(wallZ(p, scale), 1.0), tBedLod).xy * 2.0 - 1.0) * 48.0 * w.y * scale;
  return vec3(b.x, -a.y - b.y, a.x);
}
/* Photographed rock, upright: slope of its relief, tone and open sky in tPhoto. */
vec3 wallPhoto(vec3 p, vec2 w, float size) {
  vec2 scale = vec2(size);
  vec4 a = texture2D(terrainRockMap, wallX(p, scale)) * w.x, b = texture2D(terrainRockMap, wallZ(p, scale)) * w.y;
  tPhoto = (a.zw + b.zw) * vec2(2.5, 1.0);
  vec2 sa = (a.xy * 2.0 - w.x) * 2.0, sb = (b.xy * 2.0 - w.y) * 2.0;
  return vec3(sb.x, sa.y + sb.y, sa.x);
}

${MOUNTAIN_SUN.glsl}${POLE_SUN.glsl}
void getAlbedo() {
  vec4 node = vVertexColor;
  vec3 p = vPositionW;
  float edge = node.g * 25.0 - 10.0;
  float bare = saturate(node.b * 2.0 - 1.0);
  float forest = saturate(1.0 - node.b * 2.0);

  vec4 broad = terrainNoise(p.xz * 0.0113);
  vec4 mid = terrainNoise(p.xz * 0.071 + 0.31);
  tWild = smoothstep(-0.5, 5.5, edge + (mid.r - 0.5) * 5.0);
  tIce = smoothstep(0.36, 0.84, node.a + (mid.a - 0.5) * 0.4); // ragged patches

  /* Snow: machine-groomed inside the nets, wind-packed outside. */
  dAlbedo = material_diffuse.rgb;
  #ifdef STD_DIFFUSE_TEXTURE
    vec3 albedoTexture = {STD_DIFFUSE_TEXTURE_DECODE}(texture2DBias({STD_DIFFUSE_TEXTURE_NAME}, {STD_DIFFUSE_TEXTURE_UV}, {STD_TEXTURE_BIAS})).{STD_DIFFUSE_TEXTURE_CHANNEL};
    #ifdef STD_DIFFUSEDETAIL_TEXTURE
      vec3 albedoDetail = {STD_DIFFUSEDETAIL_TEXTURE_DECODE}(texture2DBias({STD_DIFFUSEDETAIL_TEXTURE_NAME}, {STD_DIFFUSEDETAIL_TEXTURE_UV}, {STD_TEXTURE_BIAS})).{STD_DIFFUSEDETAIL_TEXTURE_CHANNEL};
      albedoTexture = detailMode_{STD_DIFFUSEDETAIL_DETAILMODE}(albedoTexture, albedoDetail);
    #endif
    dAlbedo *= mix(albedoTexture, vec3(0.84, 0.87, 0.91), tWild);
  #else
    dAlbedo *= vec3(0.84, 0.87, 0.91);
  #endif
  /* Broad scraped and wind-blown patches; polished ice is darker and bluer. */
  float wear = broad.r * 0.6 + mid.a * 0.4;
  dAlbedo *= mix(vec3(0.955, 0.965, 0.985), vec3(1.01), smoothstep(0.25, 0.75, wear));
  dAlbedo *= mix(vec3(1.0), vec3(0.75, 0.87, 0.95), tIce);
  if (tWild > 0.0) {
    vec2 drift = terrainSlope(p.xz * 0.0113).xy * 0.0113 * 0.55 + terrainSlope(p.xz * 0.071 + 0.31).xy * 0.071 * 0.10;
    tSlope = vec3(drift.x, 0.0, drift.y) * tWild;
  }

  /* Forest seen from afar: crowns with snow between them. */
  if (forest > 0.004) {
    vec2 q = vPositionW.xz;
    vec4 stand = terrainNoise(q * 0.0031);
    float crowns = terrainNoise(q * 0.0135 + 0.17).a;
    float cover = smoothstep(0.40, 0.60, forest * 0.80 + (stand.r - 0.5) * 0.75 + (crowns - 0.5) * 0.55);
    vec3 spruce = mix(vec3(0.010, 0.019, 0.015), vec3(0.075, 0.100, 0.100), smoothstep(0.30, 0.75, crowns * 0.55 + stand.a * 0.45));
    dAlbedo = mix(dAlbedo, spruce, cover * 0.95);
    /* The canopy is lumpy: stands and clearings catch the low sun. */
    vec2 canopy = terrainSlope(q * 0.0031).xy * 0.0031 * 7.0 + terrainSlope(q * 0.0135 + 0.17).zw * 0.0135 * 1.8;
    tSlope = mix(tSlope, vec3(canopy.x, 0.0, canopy.y), cover);
  }

  if (bare > 0.004) {
    vec2 w = dVertexNormalW.xz * dVertexNormalW.xz;
    w /= w.x + w.y + 1e-5;
    /* Real beds buckle and faults shift them: no ruler-straight grid. The
     * grain keeps the true position: where the fold cancels the position's own
     * slope, it drew the grain out into long straw-like streaks. */
    vec3 q = p;
    vec4 fold = textureLod(terrainReliefMap, vec3(p.xz * 0.0052 + 0.6, 0.0), 5.0);
    p += (fold.rag - 0.5) * vec3(24.0, 10.0, 24.0);
    const vec2 BEDS = vec2(0.0062, 0.052);
    const vec2 FACES = vec2(0.021, 0.0125);
    tBedLod = max(3.0, log2(max(length(dFdx(q)), length(dFdy(q))) * 26.6 + 0.001));
    float strata = bedNoise(p, w, BEDS);
    vec4 rough = wallNoise(p, w, FACES);
    float grain = wallNoise(q, w, vec2(0.12, 0.17)).b;
    /* Snow stays on the ledges and in the gullies. */
    float mask = bare + (strata - 0.5) * 0.62 + (rough.a - 0.5) * 0.45 + (grain - 0.5) * 0.16;
    tRock = smoothstep(0.43, 0.57, mask);
    if (tRock > 0.0) {
      /* Dolomia Principale: level grey beds, ochre stains, dark water streaks. */
      float stain = wallNoise(p, w, vec2(0.0045, 0.0032)).a;
      float streak = bedNoise(p, w, vec2(0.034, 0.0028));
      vec3 stone = mix(vec3(0.25, 0.242, 0.23), vec3(0.37, 0.27, 0.17), smoothstep(0.52, 0.80, stain) * 0.75 * terrainOchre);
      stone *= 0.66 + 0.62 * strata;
      stone *= mix(1.0, 0.50, smoothstep(0.58, 0.82, streak));
      stone *= 1.0 - 0.55 * smoothstep(0.74, 0.97, rough.g);
      /* Cracks and flakes: the same photograph at two sizes, 12 and 53 m wide.
       * A sharp border between the two projections avoids a double image. */
      vec2 s = w * w * w;
      s /= s.x + s.y;
      vec3 relief = bedSlope(p, w, BEDS) * 1.05 + wallSlope(p, w, FACES, vec2(0.8, -1.3));
      relief += wallPhoto(q, s, 0.085) * 0.9;
      vec2 near = tPhoto;
      relief += wallPhoto(q, s, 0.019) * 0.7;
      vec2 far = tPhoto;
      stone *= (0.80 + 0.40 * grain) * mix(1.0, near.x, 0.85) * mix(1.0, far.x, 0.65) * near.y * far.y;
      dAlbedo = mix(dAlbedo, stone, tRock);
      tSlope = mix(tSlope, relief, tRock);
      tWild = max(tWild, tRock);
    }
  }
  /* Shade of a mountain: only the blue sky lights the ground. Further than the shadow maps, that of the trees too. */
  vec2 map = vec2(vPositionW.z * terrainWay.x - vPositionW.x * terrainWay.y, vPositionW.x * terrainWay.x + vPositionW.z * terrainWay.y);
  vec2 trees = texture2D(terrainShadeMap, vec2(map.x - terrainWindow.x, terrainWindow.w - map.y) / (terrainWindow.zw - terrainWindow.xy)).rg;
  tSun = min(mountainSun(vPositionW), mix(1.0, node.r * mix(1.0, trees.x, smoothstep(0.7, 1.0, length(vPositionW - view_position) / terrainReach)), terrainWay.w));
  passPoles(vPositionW);
  if (terrainWay.w == 0.0) dAlbedo *= mix(mix(vec3(0.68, 0.75, 0.87), vec3(0.84, 0.79, 0.72), tRock), vec3(1.0), node.r);
  dAlbedo *= mix(0.45, 1.0, trees.y);
  vec4 edges = vec4(map - terrainWindow.xy, terrainWindow.zw - map);
  tPainted = terrainWay.z * (1.0 - smoothstep(0.0, ${PAINTED_EDGE.toFixed(1)}, min(min(edges.x, edges.y), min(edges.z, edges.w))));
  dAlbedo *= 1.0 - tPainted;
}
`;

const normalGLSL = /* glsl */`
#ifdef STD_NORMAL_TEXTURE
  uniform float material_bumpiness;
#endif
#ifdef STD_NORMALDETAIL_TEXTURE
  uniform float material_normalDetailMapBumpiness;
  vec3 blendNormals(vec3 n1, vec3 n2) {
    n1 += vec3(0, 0, 1);
    n2 *= vec3(-1, -1, 1);
    return n1 * dot(n1, n2) / n1.z - n2;
  }
#endif
void getNormal() {
  #ifdef STD_NORMAL_TEXTURE
    vec3 normalMap = {STD_NORMAL_TEXTURE_DECODE}(texture2DBias({STD_NORMAL_TEXTURE_NAME}, {STD_NORMAL_TEXTURE_UV}, {STD_TEXTURE_BIAS}));
    normalMap = mix(vec3(0.0, 0.0, 1.0), normalMap, material_bumpiness * (1.0 - 0.85 * tWild) * (1.0 - 0.7 * tIce));
    #ifdef STD_NORMALDETAIL_TEXTURE
      vec3 normalDetailMap = {STD_NORMALDETAIL_TEXTURE_DECODE}(texture2DBias({STD_NORMALDETAIL_TEXTURE_NAME}, {STD_NORMALDETAIL_TEXTURE_UV}, {STD_TEXTURE_BIAS}));
      normalDetailMap = mix(vec3(0.0, 0.0, 1.0), normalDetailMap, material_normalDetailMapBumpiness * (1.0 - tRock));
      normalMap = blendNormals(normalMap, normalDetailMap);
    #endif
    dNormalW = normalize(dTBN * normalMap);
  #else
    dNormalW = dVertexNormalW;
  #endif
  /* Bump without tangents: tilt against the surface part of the gradient. */
  dNormalW = normalize(dNormalW - (tSlope - dNormalW * dot(tSlope, dNormalW)));
}
`;

/* WGSL twins of the three chunks for the WebGPU renderer. WGSL forbids
 * implicit derivatives inside branches, so the maps are sampled with the
 * explicit derivatives of the world position (tDx, tDy). Keep both in step. */
const albedoWGSL = /* wgsl */`
uniform material_diffuse: vec3f;
uniform terrainOchre: f32;
uniform terrainWindow: vec4f;
uniform terrainWay: vec4f;
uniform terrainReach: f32;
var terrainReliefMap: texture_2d_array<f32>;
var terrainReliefMapSampler: sampler;
var terrainRockMap: texture_2d<f32>;
var terrainRockMapSampler: sampler;
var terrainShadeMap: texture_2d<f32>;
var terrainShadeMapSampler: sampler;
#ifdef STD_DIFFUSEDETAIL_TEXTURE
  #include "detailModesPS"
#endif

var<private> tRock: f32 = 0.0;
var<private> tWild: f32 = 0.0;
var<private> tIce: f32 = 0.0;
var<private> tPainted: f32 = 0.0;
var<private> tSun: f32 = 1.0;
var<private> tSlope: vec3f = vec3f(0.0);
var<private> tBedLod: f32;
var<private> tPhoto: vec2f;
var<private> tDx: vec3f;
var<private> tDy: vec3f;

fn groundNoise(p: vec2f, scale: f32, offset: f32) -> vec4f {
  return textureSampleGrad(terrainReliefMap, terrainReliefMapSampler, p * scale + offset, 0, tDx.xz * scale, tDy.xz * scale);
}
fn groundSlope(p: vec2f, scale: f32, offset: f32) -> vec4f {
  return (textureSampleGrad(terrainReliefMap, terrainReliefMapSampler, p * scale + offset, 1, tDx.xz * scale, tDy.xz * scale) * 2.0 - 1.0) * 48.0;
}
fn wallX(p: vec3f, scale: vec2f) -> vec2f { return vec2f(p.z * scale.x, -p.y * scale.y); }
fn wallZ(p: vec3f, scale: vec2f) -> vec2f { return vec2f(p.x * scale.x, -p.y * scale.y); }
fn wallNoise(p: vec3f, w: vec2f, scale: vec2f) -> vec4f {
  return textureSampleGrad(terrainReliefMap, terrainReliefMapSampler, wallX(p, scale), 0, wallX(tDx, scale), wallX(tDy, scale)) * w.x
    + textureSampleGrad(terrainReliefMap, terrainReliefMapSampler, wallZ(p, scale) + vec2f(0.37, 0.0), 0, wallZ(tDx, scale), wallZ(tDy, scale)) * w.y;
}
fn wallSlope(p: vec3f, w: vec2f, scale: vec2f, amount: vec2f) -> vec3f {
  let a = (textureSampleGrad(terrainReliefMap, terrainReliefMapSampler, wallX(p, scale), 1, wallX(tDx, scale), wallX(tDy, scale)) * 2.0 - 1.0) * 48.0 * w.x;
  let b = (textureSampleGrad(terrainReliefMap, terrainReliefMapSampler, wallZ(p, scale) + vec2f(0.37, 0.0), 1, wallZ(tDx, scale), wallZ(tDy, scale)) * 2.0 - 1.0) * 48.0 * w.y;
  let sa = (a.xy * amount.x + a.zw * amount.y) * scale;
  let sb = (b.xy * amount.x + b.zw * amount.y) * scale;
  return vec3f(sb.x, -sa.y - sb.y, sa.x);
}
fn bedNoise(p: vec3f, w: vec2f, scale: vec2f) -> f32 {
  return textureSampleLevel(terrainReliefMap, terrainReliefMapSampler, wallX(p, scale), 0, tBedLod).r * w.x
    + textureSampleLevel(terrainReliefMap, terrainReliefMapSampler, wallZ(p, scale) + vec2f(0.37, 0.0), 0, tBedLod).r * w.y;
}
fn bedSlope(p: vec3f, w: vec2f, scale: vec2f) -> vec3f {
  let a = (textureSampleLevel(terrainReliefMap, terrainReliefMapSampler, wallX(p, scale), 1, tBedLod).xy * 2.0 - 1.0) * 48.0 * w.x * scale;
  let b = (textureSampleLevel(terrainReliefMap, terrainReliefMapSampler, wallZ(p, scale) + vec2f(0.37, 0.0), 1, tBedLod).xy * 2.0 - 1.0) * 48.0 * w.y * scale;
  return vec3f(b.x, -a.y - b.y, a.x);
}
fn wallPhoto(p: vec3f, w: vec2f, size: f32) -> vec3f {
  let scale = vec2f(size);
  let a = textureSampleGrad(terrainRockMap, terrainRockMapSampler, wallX(p, scale), wallX(tDx, scale), wallX(tDy, scale)) * w.x;
  let b = textureSampleGrad(terrainRockMap, terrainRockMapSampler, wallZ(p, scale) + vec2f(0.37, 0.0), wallZ(tDx, scale), wallZ(tDy, scale)) * w.y;
  tPhoto = (a.zw + b.zw) * vec2f(2.5, 1.0);
  let sa = (a.xy * 2.0 - w.x) * 2.0;
  let sb = (b.xy * 2.0 - w.y) * 2.0;
  return vec3f(sb.x, sa.y + sb.y, sa.x);
}

${MOUNTAIN_SUN.wgsl}${POLE_SUN.wgsl}
/* East and north of the start, from the game's axes. */
fn onMap(p: vec3f) -> vec2f {
  return vec2f(p.z * uniform.terrainWay.x - p.x * uniform.terrainWay.y, p.x * uniform.terrainWay.x + p.z * uniform.terrainWay.y);
}
fn getAlbedo() {
  let node: vec4f = vVertexColor;
  var p: vec3f = vPositionW;
  tDx = dpdx(p);
  tDy = dpdy(p);
  let edge = node.g * 25.0 - 10.0;
  let bare = saturate(node.b * 2.0 - 1.0);
  let forest = saturate(1.0 - node.b * 2.0);

  let broad = groundNoise(p.xz, 0.0113, 0.0);
  let mid = groundNoise(p.xz, 0.071, 0.31);
  tWild = smoothstep(-0.5, 5.5, edge + (mid.r - 0.5) * 5.0);
  tIce = smoothstep(0.36, 0.84, node.a + (mid.a - 0.5) * 0.4);

  dAlbedo = uniform.material_diffuse.rgb;
  #ifdef STD_DIFFUSE_TEXTURE
    var albedoTexture: vec3f = {STD_DIFFUSE_TEXTURE_DECODE}(textureSampleBias({STD_DIFFUSE_TEXTURE_NAME}, {STD_DIFFUSE_TEXTURE_NAME}Sampler, {STD_DIFFUSE_TEXTURE_UV}, {STD_TEXTURE_BIAS})).{STD_DIFFUSE_TEXTURE_CHANNEL};
    #ifdef STD_DIFFUSEDETAIL_TEXTURE
      var albedoDetail: vec3f = {STD_DIFFUSEDETAIL_TEXTURE_DECODE}(textureSampleBias({STD_DIFFUSEDETAIL_TEXTURE_NAME}, {STD_DIFFUSEDETAIL_TEXTURE_NAME}Sampler, {STD_DIFFUSEDETAIL_TEXTURE_UV}, {STD_TEXTURE_BIAS})).{STD_DIFFUSEDETAIL_TEXTURE_CHANNEL};
      albedoTexture = detailMode_{STD_DIFFUSEDETAIL_DETAILMODE}(albedoTexture, albedoDetail);
    #endif
    dAlbedo = dAlbedo * mix(albedoTexture, vec3f(0.84, 0.87, 0.91), tWild);
  #else
    dAlbedo = dAlbedo * vec3f(0.84, 0.87, 0.91);
  #endif
  let wear = broad.r * 0.6 + mid.a * 0.4;
  dAlbedo = dAlbedo * mix(vec3f(0.955, 0.965, 0.985), vec3f(1.01), smoothstep(0.25, 0.75, wear));
  dAlbedo = dAlbedo * mix(vec3f(1.0), vec3f(0.75, 0.87, 0.95), tIce);
  if (tWild > 0.0) {
    let drift = groundSlope(p.xz, 0.0113, 0.0).xy * 0.0113 * 0.55 + groundSlope(p.xz, 0.071, 0.31).xy * 0.071 * 0.10;
    tSlope = vec3f(drift.x, 0.0, drift.y) * tWild;
  }

  if (forest > 0.004) {
    let stand = groundNoise(p.xz, 0.0031, 0.0);
    let crowns = groundNoise(p.xz, 0.0135, 0.17).a;
    let cover = smoothstep(0.40, 0.60, forest * 0.80 + (stand.r - 0.5) * 0.75 + (crowns - 0.5) * 0.55);
    let spruce = mix(vec3f(0.010, 0.019, 0.015), vec3f(0.075, 0.100, 0.100), smoothstep(0.30, 0.75, crowns * 0.55 + stand.a * 0.45));
    dAlbedo = mix(dAlbedo, spruce, cover * 0.95);
    let canopy = groundSlope(p.xz, 0.0031, 0.0).xy * 0.0031 * 7.0 + groundSlope(p.xz, 0.0135, 0.17).zw * 0.0135 * 1.8;
    tSlope = mix(tSlope, vec3f(canopy.x, 0.0, canopy.y), cover);
  }

  if (bare > 0.004) {
    var w: vec2f = dVertexNormalW.xz * dVertexNormalW.xz;
    w = w / (w.x + w.y + 1e-5);
    let q = p;
    let fold = textureSampleLevel(terrainReliefMap, terrainReliefMapSampler, p.xz * 0.0052 + 0.6, 0, 5.0);
    p = p + (fold.rag - 0.5) * vec3f(24.0, 10.0, 24.0);
    let BEDS = vec2f(0.0062, 0.052);
    let FACES = vec2f(0.021, 0.0125);
    tBedLod = max(3.0, log2(max(length(tDx), length(tDy)) * 26.6 + 0.001));
    let strata = bedNoise(p, w, BEDS);
    let rough = wallNoise(p, w, FACES);
    let grain = wallNoise(q, w, vec2f(0.12, 0.17)).b;
    let mask = bare + (strata - 0.5) * 0.62 + (rough.a - 0.5) * 0.45 + (grain - 0.5) * 0.16;
    tRock = smoothstep(0.43, 0.57, mask);
    if (tRock > 0.0) {
      let stain = wallNoise(p, w, vec2f(0.0045, 0.0032)).a;
      let streak = bedNoise(p, w, vec2f(0.034, 0.0028));
      var stone: vec3f = mix(vec3f(0.25, 0.242, 0.23), vec3f(0.37, 0.27, 0.17), smoothstep(0.52, 0.80, stain) * 0.75 * uniform.terrainOchre);
      stone = stone * (0.66 + 0.62 * strata);
      stone = stone * mix(1.0, 0.50, smoothstep(0.58, 0.82, streak));
      stone = stone * (1.0 - 0.55 * smoothstep(0.74, 0.97, rough.g));
      var s: vec2f = w * w * w;
      s = s / (s.x + s.y);
      var relief = bedSlope(p, w, BEDS) * 1.05 + wallSlope(p, w, FACES, vec2f(0.8, -1.3));
      relief = relief + wallPhoto(q, s, 0.085) * 0.9;
      let near = tPhoto;
      relief = relief + wallPhoto(q, s, 0.019) * 0.7;
      let far = tPhoto;
      stone = stone * (0.80 + 0.40 * grain) * mix(1.0, near.x, 0.85) * mix(1.0, far.x, 0.65) * near.y * far.y;
      dAlbedo = mix(dAlbedo, stone, tRock);
      tSlope = mix(tSlope, relief, tRock);
      tWild = max(tWild, tRock);
    }
  }
  let map = onMap(vPositionW);
  let span = vec2f(1.0, -1.0) / (uniform.terrainWindow.zw - uniform.terrainWindow.xy);
  let trees = textureSampleGrad(terrainShadeMap, terrainShadeMapSampler,
    (map - uniform.terrainWindow.xw) * span, onMap(tDx) * span, onMap(tDy) * span).rg;
  tSun = min(mountainSun(vPositionW), mix(1.0, node.r * mix(1.0, trees.x, smoothstep(0.7, 1.0, length(vPositionW - uniform.view_position) / uniform.terrainReach)), uniform.terrainWay.w));
  passPoles(vPositionW);
  if (uniform.terrainWay.w == 0.0) { dAlbedo = dAlbedo * mix(mix(vec3f(0.68, 0.75, 0.87), vec3f(0.84, 0.79, 0.72), tRock), vec3f(1.0), node.r); }
  dAlbedo = dAlbedo * mix(0.45, 1.0, trees.y);
  let edges = vec4f(map - uniform.terrainWindow.xy, uniform.terrainWindow.zw - map);
  tPainted = uniform.terrainWay.z * (1.0 - smoothstep(0.0, ${PAINTED_EDGE.toFixed(1)}, min(min(edges.x, edges.y), min(edges.z, edges.w))));
  dAlbedo = dAlbedo * (1.0 - tPainted);
}
`;

const normalWGSL = /* wgsl */`
#ifdef STD_NORMAL_TEXTURE
  uniform material_bumpiness: f32;
#endif
#ifdef STD_NORMALDETAIL_TEXTURE
  uniform material_normalDetailMapBumpiness: f32;
  fn blendNormals(inN1: vec3f, inN2: vec3f) -> vec3f {
    let n1: vec3f = inN1 + vec3f(0.0, 0.0, 1.0);
    let n2: vec3f = inN2 * vec3f(-1.0, -1.0, 1.0);
    return n1 * dot(n1, n2) / n1.z - n2;
  }
#endif
fn getNormal() {
  #ifdef STD_NORMAL_TEXTURE
    var normalMap: vec3f = {STD_NORMAL_TEXTURE_DECODE}(textureSampleBias({STD_NORMAL_TEXTURE_NAME}, {STD_NORMAL_TEXTURE_NAME}Sampler, {STD_NORMAL_TEXTURE_UV}, {STD_TEXTURE_BIAS}));
    normalMap = mix(vec3f(0.0, 0.0, 1.0), normalMap, uniform.material_bumpiness * (1.0 - 0.85 * tWild) * (1.0 - 0.7 * tIce));
    #ifdef STD_NORMALDETAIL_TEXTURE
      var normalDetailMap: vec3f = {STD_NORMALDETAIL_TEXTURE_DECODE}(textureSampleBias({STD_NORMALDETAIL_TEXTURE_NAME}, {STD_NORMALDETAIL_TEXTURE_NAME}Sampler, {STD_NORMALDETAIL_TEXTURE_UV}, {STD_TEXTURE_BIAS}));
      normalDetailMap = mix(vec3f(0.0, 0.0, 1.0), normalDetailMap, uniform.material_normalDetailMapBumpiness * (1.0 - tRock));
      normalMap = blendNormals(normalMap, normalDetailMap);
    #endif
    dNormalW = normalize(dTBN * normalMap);
  #else
    dNormalW = dVertexNormalW;
  #endif
  dNormalW = normalize(dNormalW - (tSlope - dNormalW * dot(tSlope, dNormalW)));
}
`;

/** Appended to the stock gloss chunk: rock is matt, race ice is polished. */
const glossGLSL = /* glsl */`
void getGlossiness() {
  terrainStockGlossiness();
  dGlossiness = mix(dGlossiness, 0.22, tWild);
  dGlossiness = mix(dGlossiness, 0.70, tIce * (1.0 - tWild));
  dGlossiness = mix(dGlossiness, 0.12, tRock);
}
`;

const glossWGSL = /* wgsl */`
fn getGlossiness() {
  terrainStockGlossiness();
  dGlossiness = mix(dGlossiness, 0.22, tWild);
  dGlossiness = mix(dGlossiness, 0.70, tIce * (1.0 - tWild));
  dGlossiness = mix(dGlossiness, 0.12, tRock);
}
`;

/** The sun, where the shade of a mountain, of distant trees, of the racer or of a gate pole lets it through. */
const sunGLSL = /* glsl */`${RACER_SUN.glsl}
float getLightDiffuse(vec3 worldNormal, vec3 viewDir, vec3 lightDirNorm) {
  return max(dot(worldNormal, -lightDirNorm), 0.0) * tSun * racerSun(vPositionW, vec3(0.0), lightDirNorm) * poleSun(lightDirNorm);
}
`;

const sunWGSL = /* wgsl */`${RACER_SUN.wgsl}
fn getLightDiffuse(worldNormal: vec3f, viewDir: vec3f, lightDirNorm: vec3f) -> f32 {
  return max(dot(worldNormal, -lightDirNorm), 0.0) * tSun * racerSun(vPositionW, vec3f(0.0), lightDirNorm) * poleSun(lightDirNorm);
}
`;

/** Both versions of each chunk; the unit tests check that they stay in step. */
export const TERRAIN_CHUNKS = {
  sun: { glsl: sunGLSL, wgsl: sunWGSL },
  albedo: { glsl: albedoGLSL, wgsl: albedoWGSL },
  normal: { glsl: normalGLSL, wgsl: normalWGSL },
  gloss: { glsl: glossGLSL, wgsl: glossWGSL },
};

/** Where the ground lies that the camera of the race draws, and what shades it. */
export interface Ground {
  /** Its edges: west, south, east, north, in metres from the start. */
  window: readonly [number, number, number, number];
  /** Way of the course: east, north. */
  way: readonly [number, number];
  /** Shadows of its trees and sky between their crowns, seen from above (forest/shade.ts). */
  shade: pc.Texture;
  /** Metres from the eye where the shadow maps end. */
  reach: number;
  /** Sunlight that the shade of a mountain takes, 0..1; 0: it only tints the snow, the floodlights reach it. */
  dark: number;
  /** Its edge turns into the painted mountains. */
  painted: boolean;
}

/** Shades `material` as measured terrain, on WebGL2 (GLSL) and WebGPU (WGSL). */
export function applyTerrainShading(material: pc.StandardMaterial, { relief, rock, ochre }: TerrainTextures, ground: Ground) {
  const languages = [
    [pc.SHADERLANGUAGE_GLSL, albedoGLSL, normalGLSL, glossGLSL, sunGLSL],
    [pc.SHADERLANGUAGE_WGSL, albedoWGSL, normalWGSL, glossWGSL, sunWGSL],
  ] as const;
  for (const [language, albedo, normal, gloss, sun] of languages) {
    const chunks = material.getShaderChunks(language);
    const stock = pc.ShaderChunks.get(relief.device, language).get("glossPS")!;
    chunks.set("diffusePS", albedo);
    chunks.set("normalMapPS", normal);
    chunks.set("glossPS", stock.replace("getGlossiness()", "terrainStockGlossiness()") + gloss);
    chunks.set("lightDiffuseLambertPS", sun);
    skyPastRacer(relief.device, material, language);
  }
  if (ground.painted) shadeMountains(material, "near");
  material.shaderChunksVersion = "2.24";
  material.setDefine(THROWS_NONE, "");
  material.diffuseVertexColor = true;
  material.setParameter("terrainReliefMap", relief);
  material.setParameter("terrainRockMap", rock);
  material.setParameter("terrainShadeMap", ground.shade);
  material.setParameter("terrainWindow", [...ground.window]);
  material.setParameter("terrainWay", [...ground.way, ground.painted ? 1 : 0, ground.dark]);
  material.setParameter("terrainReach", Math.max(1, ground.reach));
  material.setParameter("terrainOchre", ochre);
  material.update();
}
