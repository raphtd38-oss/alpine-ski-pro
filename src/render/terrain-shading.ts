import * as pc from "playcanvas";

/**
 * Per-pixel surface of the measured terrain: dolomite, snow ledges, wind-worn
 * powder, distant forest.
 *
 * The LiDAR nodes stand 5 m apart (50 m for the regional relief). Colours
 * stored on the nodes drew triangles: saw teeth along every cliff foot and
 * blurred stains on the far mountains. The nodes now only store what was
 * measured there, and the fragment shader draws the border and the texture:
 *
 *   vertex colour  R  sunlight reaching the node past the mountains (0..1)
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

export interface TerrainTextures { noise: pc.Texture; gradient: pc.Texture }
/** Noise: R broad relief, G ridged fractures, B fine grain, A clumps.
 * Gradient: RG slope of the broad relief, BA slope of the fractures. The
 * bump comes from this map, so it is filtered with distance like any texture. */
export function terrainTextures(device: pc.GraphicsDevice, size: number, anisotropy: number): TerrainTextures {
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
  const texture = (name: string, level: Uint8Array) => new pc.Texture(device, {
    name, width: size, height: size, format: pc.PIXELFORMAT_RGBA8,
    mipmaps: true, anisotropy, minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR,
    addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_REPEAT, levels: [level],
  });
  return { noise: texture("Terrain noise (procedural)", pixels), gradient: texture("Terrain slopes (procedural)", slopes) };
}

/* ---------- shader ---------- */
const albedoGLSL = /* glsl */`
uniform vec3 material_diffuse;
uniform sampler2D terrainNoiseMap;
uniform sampler2D terrainGradientMap;
uniform float terrainScale;   // 1 on the LiDAR, smaller on the 50 m relief
#ifdef STD_DIFFUSEDETAIL_TEXTURE
  #include "detailModesPS"
#endif

float tRock = 0.0;            // bare rock share of the pixel
float tWild = 0.0;            // 0 groomed piste, 1 natural snow
float tIce = 0.0;
vec3 tSlope = vec3(0.0);      // world gradient of the fine relief (m per m)

vec4 terrainNoise(vec2 p) { return texture2D(terrainNoiseMap, p); }
vec4 terrainSlope(vec2 p) { return (texture2D(terrainGradientMap, p) * 2.0 - 1.0) * 48.0; }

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

void getAlbedo() {
  vec4 node = vVertexColor;
  vec3 p = vPositionW * terrainScale;
  float edge = node.g * 25.0 - 10.0;
  float bare = saturate(node.b * 2.0 - 1.0);
  float forest = saturate(1.0 - node.b * 2.0);
  tIce = node.a;

  vec4 broad = terrainNoise(p.xz * 0.0113);
  vec4 mid = terrainNoise(p.xz * 0.071 + 0.31);
  tWild = smoothstep(-0.5, 5.5, edge + (mid.r - 0.5) * 5.0);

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
  dAlbedo *= mix(vec3(1.0), vec3(0.86, 0.93, 0.99), tIce);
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
    /* Real beds buckle and faults shift them: no ruler-straight grid. */
    vec4 fold = texture2DLod(terrainNoiseMap, p.xz * 0.0052 + 0.6, 5.0);
    p += (fold.rag - 0.5) * vec3(24.0, 10.0, 24.0);
    const vec2 BEDS = vec2(0.0062, 0.052);
    const vec2 FACES = vec2(0.021, 0.0125);
    float strata = wallNoise(p, w, BEDS).r;
    vec4 rough = wallNoise(p, w, FACES);
    float grain = wallNoise(p, w, vec2(0.12, 0.17)).b;
    float close = wallNoise(p, w, vec2(0.61, 0.83)).a;
    /* Snow stays on the ledges and in the gullies. */
    float mask = bare + (strata - 0.5) * 0.62 + (rough.a - 0.5) * 0.45 + (grain - 0.5) * 0.16;
    tRock = smoothstep(0.43, 0.57, mask);
    if (tRock > 0.0) {
      /* Dolomia Principale: level grey beds, ochre stains, dark water streaks. */
      float stain = wallNoise(p, w, vec2(0.0045, 0.0032)).a;
      float streak = wallNoise(p, w, vec2(0.034, 0.0028)).r;
      vec3 stone = mix(vec3(0.40, 0.385, 0.365), vec3(0.52, 0.40, 0.27), smoothstep(0.52, 0.80, stain) * 0.75);
      stone *= 0.66 + 0.62 * strata;
      stone *= mix(1.0, 0.50, smoothstep(0.58, 0.82, streak));
      stone *= 1.0 - 0.55 * smoothstep(0.74, 0.97, rough.g);
      stone *= (0.80 + 0.40 * grain) * (0.82 + 0.36 * close);
      dAlbedo = mix(dAlbedo, stone, tRock);
      vec3 relief = wallSlope(p, w, BEDS, vec2(1.05, 0.0)) + wallSlope(p, w, FACES, vec2(0.8, -1.3))
        + wallSlope(p, w, vec2(0.19, 0.27), vec2(0.10, -0.06));
      tSlope = mix(tSlope, relief, tRock);
      tWild = max(tWild, tRock);
    }
  }
  /* Mountain shadow: only the blue sky lights the ground. */
  dAlbedo *= mix(mix(vec3(0.68, 0.75, 0.87), vec3(0.84, 0.79, 0.72), tRock), vec3(1.0), node.r);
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
uniform terrainScale: f32;
var terrainNoiseMap: texture_2d<f32>;
var terrainNoiseMapSampler: sampler;
var terrainGradientMap: texture_2d<f32>;
var terrainGradientMapSampler: sampler;
#ifdef STD_DIFFUSEDETAIL_TEXTURE
  #include "detailModesPS"
#endif

var<private> tRock: f32 = 0.0;
var<private> tWild: f32 = 0.0;
var<private> tIce: f32 = 0.0;
var<private> tSlope: vec3f = vec3f(0.0);
var<private> tDx: vec3f;
var<private> tDy: vec3f;

fn groundNoise(p: vec2f, scale: f32, offset: f32) -> vec4f {
  return textureSampleGrad(terrainNoiseMap, terrainNoiseMapSampler, p * scale + offset, tDx.xz * scale, tDy.xz * scale);
}
fn groundSlope(p: vec2f, scale: f32, offset: f32) -> vec4f {
  return (textureSampleGrad(terrainGradientMap, terrainGradientMapSampler, p * scale + offset, tDx.xz * scale, tDy.xz * scale) * 2.0 - 1.0) * 48.0;
}
fn wallX(p: vec3f, scale: vec2f) -> vec2f { return vec2f(p.z * scale.x, -p.y * scale.y); }
fn wallZ(p: vec3f, scale: vec2f) -> vec2f { return vec2f(p.x * scale.x, -p.y * scale.y); }
fn wallNoise(p: vec3f, w: vec2f, scale: vec2f) -> vec4f {
  return textureSampleGrad(terrainNoiseMap, terrainNoiseMapSampler, wallX(p, scale), wallX(tDx, scale), wallX(tDy, scale)) * w.x
    + textureSampleGrad(terrainNoiseMap, terrainNoiseMapSampler, wallZ(p, scale) + vec2f(0.37, 0.0), wallZ(tDx, scale), wallZ(tDy, scale)) * w.y;
}
fn wallSlope(p: vec3f, w: vec2f, scale: vec2f, amount: vec2f) -> vec3f {
  let a = (textureSampleGrad(terrainGradientMap, terrainGradientMapSampler, wallX(p, scale), wallX(tDx, scale), wallX(tDy, scale)) * 2.0 - 1.0) * 48.0 * w.x;
  let b = (textureSampleGrad(terrainGradientMap, terrainGradientMapSampler, wallZ(p, scale) + vec2f(0.37, 0.0), wallZ(tDx, scale), wallZ(tDy, scale)) * 2.0 - 1.0) * 48.0 * w.y;
  let sa = (a.xy * amount.x + a.zw * amount.y) * scale;
  let sb = (b.xy * amount.x + b.zw * amount.y) * scale;
  return vec3f(sb.x, -sa.y - sb.y, sa.x);
}

fn getAlbedo() {
  let node: vec4f = vVertexColor;
  var p: vec3f = vPositionW * uniform.terrainScale;
  tDx = dpdx(p);
  tDy = dpdy(p);
  let edge = node.g * 25.0 - 10.0;
  let bare = saturate(node.b * 2.0 - 1.0);
  let forest = saturate(1.0 - node.b * 2.0);
  tIce = node.a;

  let broad = groundNoise(p.xz, 0.0113, 0.0);
  let mid = groundNoise(p.xz, 0.071, 0.31);
  tWild = smoothstep(-0.5, 5.5, edge + (mid.r - 0.5) * 5.0);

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
  dAlbedo = dAlbedo * mix(vec3f(1.0), vec3f(0.86, 0.93, 0.99), tIce);
  if (tWild > 0.0) {
    let drift = groundSlope(p.xz, 0.0113, 0.0).xy * 0.0113 * 0.55 + groundSlope(p.xz, 0.071, 0.31).xy * 0.071 * 0.10;
    tSlope = vec3f(drift.x, 0.0, drift.y) * tWild;
  }

  if (forest > 0.004) {
    let f = 1.0 / uniform.terrainScale;
    let stand = groundNoise(p.xz, 0.0031 * f, 0.0);
    let crowns = groundNoise(p.xz, 0.0135 * f, 0.17).a;
    let cover = smoothstep(0.40, 0.60, forest * 0.80 + (stand.r - 0.5) * 0.75 + (crowns - 0.5) * 0.55);
    let spruce = mix(vec3f(0.010, 0.019, 0.015), vec3f(0.075, 0.100, 0.100), smoothstep(0.30, 0.75, crowns * 0.55 + stand.a * 0.45));
    dAlbedo = mix(dAlbedo, spruce, cover * 0.95);
    let canopy = groundSlope(p.xz, 0.0031 * f, 0.0).xy * 0.0031 * 7.0 + groundSlope(p.xz, 0.0135 * f, 0.17).zw * 0.0135 * 1.8;
    tSlope = mix(tSlope, vec3f(canopy.x, 0.0, canopy.y), cover);
  }

  if (bare > 0.004) {
    var w: vec2f = dVertexNormalW.xz * dVertexNormalW.xz;
    w = w / (w.x + w.y + 1e-5);
    let fold = textureSampleLevel(terrainNoiseMap, terrainNoiseMapSampler, p.xz * 0.0052 + 0.6, 5.0);
    p = p + (fold.rag - 0.5) * vec3f(24.0, 10.0, 24.0);
    let BEDS = vec2f(0.0062, 0.052);
    let FACES = vec2f(0.021, 0.0125);
    let strata = wallNoise(p, w, BEDS).r;
    let rough = wallNoise(p, w, FACES);
    let grain = wallNoise(p, w, vec2f(0.12, 0.17)).b;
    let close = wallNoise(p, w, vec2f(0.61, 0.83)).a;
    let mask = bare + (strata - 0.5) * 0.62 + (rough.a - 0.5) * 0.45 + (grain - 0.5) * 0.16;
    tRock = smoothstep(0.43, 0.57, mask);
    if (tRock > 0.0) {
      let stain = wallNoise(p, w, vec2f(0.0045, 0.0032)).a;
      let streak = wallNoise(p, w, vec2f(0.034, 0.0028)).r;
      var stone: vec3f = mix(vec3f(0.40, 0.385, 0.365), vec3f(0.52, 0.40, 0.27), smoothstep(0.52, 0.80, stain) * 0.75);
      stone = stone * (0.66 + 0.62 * strata);
      stone = stone * mix(1.0, 0.50, smoothstep(0.58, 0.82, streak));
      stone = stone * (1.0 - 0.55 * smoothstep(0.74, 0.97, rough.g));
      stone = stone * (0.80 + 0.40 * grain) * (0.82 + 0.36 * close);
      dAlbedo = mix(dAlbedo, stone, tRock);
      let relief = wallSlope(p, w, BEDS, vec2f(1.05, 0.0)) + wallSlope(p, w, FACES, vec2f(0.8, -1.3))
        + wallSlope(p, w, vec2f(0.19, 0.27), vec2f(0.10, -0.06));
      tSlope = mix(tSlope, relief, tRock);
      tWild = max(tWild, tRock);
    }
  }
  dAlbedo = dAlbedo * mix(mix(vec3f(0.68, 0.75, 0.87), vec3f(0.84, 0.79, 0.72), tRock), vec3f(1.0), node.r);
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

/** Both versions of each chunk; the unit tests check that they stay in step. */
export const TERRAIN_CHUNKS = {
  albedo: { glsl: albedoGLSL, wgsl: albedoWGSL },
  normal: { glsl: normalGLSL, wgsl: normalWGSL },
  gloss: { glsl: glossGLSL, wgsl: glossWGSL },
};

/** Shades `material` as measured terrain, on WebGL2 (GLSL) and WebGPU (WGSL). */
export function applyTerrainShading(material: pc.StandardMaterial, { noise, gradient }: TerrainTextures, scale = 1) {
  const languages = [
    [pc.SHADERLANGUAGE_GLSL, albedoGLSL, normalGLSL, glossGLSL],
    [pc.SHADERLANGUAGE_WGSL, albedoWGSL, normalWGSL, glossWGSL],
  ] as const;
  for (const [language, albedo, normal, gloss] of languages) {
    const chunks = material.getShaderChunks(language);
    const stock = pc.ShaderChunks.get(noise.device, language).get("glossPS")!;
    chunks.set("diffusePS", albedo);
    chunks.set("normalMapPS", normal);
    chunks.set("glossPS", stock.replace("getGlossiness()", "terrainStockGlossiness()") + gloss);
  }
  material.shaderChunksVersion = "2.24";
  material.diffuseVertexColor = true;
  material.setParameter("terrainNoiseMap", noise);
  material.setParameter("terrainGradientMap", gradient);
  material.setParameter("terrainScale", scale);
  material.update();
}
