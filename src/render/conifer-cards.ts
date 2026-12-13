import * as pc from "playcanvas";

/**
 * Winter conifers of the Ampezzo forest as crossed, alpha-tested cards.
 *
 * One atlas holds four original, procedurally painted species variants:
 * Norway spruce (Picea abies) with light and heavy snow, Swiss stone pine
 * (Pinus cembra) and a leafless European larch (Larix decidua) as seen in
 * February. Each tree is three vertical cards at 60 degrees; normals bend
 * away from the trunk so the crown is lit as a volume, not as flat planes.
 * This replaces the stacked-cone geometry, whose regular discs read as toy
 * trees at race distance.
 */
export type ConiferKind = "spruce" | "snowySpruce" | "pine" | "larch";
const VARIANTS: ConiferKind[] = ["spruce", "snowySpruce", "pine", "larch"];
const CELL_W = 256, CELL_H = 512;

function mulberry(seed: number) {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/** Paint one variant into its atlas cell (x0..x0+256, full height). */
function paintVariant(ctx: CanvasRenderingContext2D, x0: number, kind: ConiferKind, seed: number) {
  const random = mulberry(seed);
  const cx = x0 + CELL_W / 2, ground = CELL_H - 4;
  const larch = kind === "larch", pine = kind === "pine";
  const crownBase = ground - CELL_H * (pine ? .30 : larch ? .14 : .07);
  const top = 6;
  const halfWidth = CELL_W * (pine ? .40 : larch ? .36 : .40);
  const snow = kind === "snowySpruce" ? .85 : kind === "spruce" ? .45 : pine ? .55 : .25;
  const envelope = (y: number) => {
    const t = Math.max(0, Math.min(1, (crownBase - y) / (crownBase - top)));
    return pine ? halfWidth * Math.pow(Math.sin(Math.PI * Math.min(1, .25 + t * .8)), .7) * (1 - t * .35)
      : halfWidth * Math.pow(1 - t, larch ? .85 : .95);
  };
  // Trunk, tapering, slightly lit on the left.
  const trunkW = larch ? 9 : pine ? 10 : 8;
  const bark = ctx.createLinearGradient(cx - trunkW, 0, cx + trunkW, 0);
  bark.addColorStop(0, larch ? "#6d5a4a" : "#5b4434");
  bark.addColorStop(.5, larch ? "#4b3d33" : "#3d2c22");
  bark.addColorStop(1, "#2a1f19");
  ctx.fillStyle = bark;
  ctx.beginPath();
  ctx.moveTo(cx - trunkW / 2, ground); ctx.lineTo(cx + trunkW / 2, ground);
  ctx.lineTo(cx + 1, top + 20); ctx.lineTo(cx - 1, top + 20); ctx.closePath(); ctx.fill();

  if (larch) {
    // Bare larch: ascending main branches, fine drooping twigs, knobbly short shoots.
    ctx.lineCap = "round";
    for (let y = crownBase; y > top + 10; y -= 7 + random() * 6) {
      const w = envelope(y);
      for (const side of [-1, 1]) {
        if (random() < .15) continue;
        const len = w * (.55 + random() * .45);
        const tipX = cx + side * len, tipY = y - len * (.18 + random() * .2);
        ctx.strokeStyle = `rgba(${78 + random() * 25},${64 + random() * 18},${54 + random() * 14},.95)`;
        ctx.lineWidth = 2.2 * (1 - (crownBase - y) / CELL_H) + .8;
        ctx.beginPath(); ctx.moveTo(cx, y);
        ctx.quadraticCurveTo(cx + side * len * .5, y - len * .05, tipX, tipY); ctx.stroke();
        // Pendulous twigs.
        for (let k = 0; k < 9; k++) {
          const f = .2 + k / 10, px = cx + side * len * f, py = y - len * .1 * f;
          ctx.strokeStyle = `rgba(${96 + random() * 30},${82 + random() * 20},${70 + random() * 16},.75)`;
          ctx.lineWidth = .9;
          ctx.beginPath(); ctx.moveTo(px, py);
          ctx.quadraticCurveTo(px + side * 6, py + 5, px + side * (4 + random() * 6), py + 10 + random() * 12);
          ctx.stroke();
        }
        if (random() < snow) {
          ctx.strokeStyle = "rgba(238,243,248,.9)"; ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.moveTo(cx + side * len * .2, y - 1.5);
          ctx.quadraticCurveTo(cx + side * len * .55, y - len * .07 - 1.5, cx + side * len * .8, y - len * .15 - 1.5);
          ctx.stroke();
        }
      }
    }
    return;
  }

  // Evergreen crown: dark interior volume first, then layered boughs.
  const green = (light: number, a = 1) => {
    const base = pine ? [26, 44, 30] : [17, 36, 26];
    const l = .7 + light * .6 + (random() - .5) * .18;
    return `rgba(${Math.round(base[0] * l)},${Math.round(base[1] * l)},${Math.round(base[2] * l)},${a})`;
  };
  ctx.beginPath();
  for (let y = crownBase; y >= top; y -= 4) ctx.lineTo(cx - envelope(y) * .78, y);
  for (let y = top; y <= crownBase; y += 4) ctx.lineTo(cx + envelope(y) * .78, y);
  ctx.closePath();
  ctx.fillStyle = green(.05, .96);
  ctx.fill();
  const layers: number[] = [];
  for (let y = crownBase; y > top + 4; y -= (pine ? 9 : 6.5) + random() * 4) layers.push(y);
  ctx.lineCap = "round";
  for (const y of layers) {
    const w = envelope(y), t = (crownBase - y) / (crownBase - top);
    for (const side of [-1, 1]) {
      for (let b = 0; b < (pine ? 2 : 3); b++) {
        if (random() < .12) continue;
        const len = w * (.6 + random() * .45) * (b === 0 ? 1 : .7);
        const droop = len * (pine ? .05 : .22 + .12 * (1 - t));
        const sx = cx + side * (b * 4), sy = y + (random() - .5) * 4;
        const ex = cx + side * len, ey = sy + droop - (pine ? len * .12 : len * .06);
        const mx = cx + side * len * .55, my = sy + droop * .2;
        // Pendulous needle curtains hanging from the bough (spruce) or tufts (pine).
        const strands = Math.max(4, Math.round(len / 3.2));
        for (let k = 0; k < strands; k++) {
          const f = .15 + .85 * k / strands;
          const px = sx + (ex - sx) * f, py = sy + (ey - sy) * f * f + droop * .3 * f;
          const hang = (pine ? 5 : 9 + 10 * (1 - t)) * (.6 + random() * .7) * (1 - f * .35);
          ctx.strokeStyle = green(.25 + .55 * (1 - f) * random(), .92);
          ctx.lineWidth = pine ? 3.4 : 2.4;
          ctx.beginPath(); ctx.moveTo(px, py - 2);
          ctx.lineTo(px + side * (random() * 2), py + hang); ctx.stroke();
        }
        // Bough upper surface, lit.
        ctx.strokeStyle = green(.75, 1);
        ctx.lineWidth = pine ? 4.5 : 3.2;
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(mx, my, ex, ey); ctx.stroke();
        // Snow resting on the bough: white cap, blue-grey shading underneath.
        if (random() < snow) {
          const from = .12 + random() * .2, to = Math.min(1, from + .45 + random() * .4);
          const along = (f: number): [number, number] => {
            const u = 1 - f;
            return [u * u * sx + 2 * u * f * mx + f * f * ex, u * u * sy + 2 * u * f * my + f * f * ey];
          };
          ctx.strokeStyle = "rgba(150,170,190,.85)";
          ctx.lineWidth = pine ? 6 : 4.6;
          ctx.beginPath();
          for (let f = from; f <= to; f += .05) { const [px, py] = along(f); ctx.lineTo(px, py - 1); }
          ctx.stroke();
          ctx.strokeStyle = "rgba(244,247,250,.97)";
          ctx.lineWidth = pine ? 4.2 : 3.2;
          ctx.beginPath();
          for (let f = from; f <= to; f += .05) { const [px, py] = along(f); ctx.lineTo(px, py - 3); }
          ctx.stroke();
        }
      }
    }
  }
  // Leader shoot.
  ctx.strokeStyle = green(.6, 1); ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(cx, top + 26); ctx.lineTo(cx, top); ctx.stroke();
  if (snow > .5) {
    ctx.fillStyle = "rgba(244,247,250,.95)";
    ctx.beginPath(); ctx.ellipse(cx, top + 10, 3.5, 6, 0, 0, Math.PI * 2); ctx.fill();
  }
}

export function coniferAtlas(device: pc.GraphicsDevice) {
  const canvas = document.createElement("canvas");
  canvas.width = CELL_W * VARIANTS.length; canvas.height = CELL_H;
  const ctx = canvas.getContext("2d")!;
  VARIANTS.forEach((kind, k) => paintVariant(ctx, k * CELL_W, kind, 9173 + k * 131));
  const texture = new pc.Texture(device, {
    name: "Painted Ampezzo conifer atlas", width: canvas.width, height: canvas.height,
    mipmaps: true, minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR,
    addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE,
  });
  texture.setSource(canvas);
  return texture;
}

export function coniferMaterial(atlas: pc.Texture) {
  const m = new pc.StandardMaterial();
  m.name = "Painted winter conifers";
  m.diffuseMap = atlas;
  m.diffuseVertexColor = true;
  m.opacityMap = atlas;
  m.opacityMapChannel = "a";
  m.alphaTest = .5;
  m.alphaToCoverage = true;
  m.cull = pc.CULLFACE_NONE;
  m.twoSidedLighting = false;
  m.useMetalness = true; m.metalness = 0; m.gloss = .18;
  m.update();
  return m;
}

export interface CardBatch { p: number[]; n: number[]; uv: number[]; c: number[]; i: number[] }
export const emptyCardBatch = (): CardBatch => ({ p: [], n: [], uv: [], c: [], i: [] });

/** Three crossed cards for one tree. `height` in metres, crown width from species. */
export function appendConiferCards(batch: CardBatch, x: number, y: number, z: number,
  height: number, kind: ConiferKind, random: () => number) {
  const variant = VARIANTS.indexOf(kind);
  const width = height * (kind === "pine" ? .62 : kind === "larch" ? .55 : .5);
  const u0 = variant / VARIANTS.length + .5 / (CELL_W * VARIANTS.length);
  const u1 = (variant + 1) / VARIANTS.length - .5 / (CELL_W * VARIANTS.length);
  const rotation = random() * Math.PI;
  const tint = .86 + random() * .24, warm = (random() - .5) * .06;
  const sink = .35; // trunk foot below the snow surface on slopes
  for (let k = 0; k < 3; k++) {
    const a = rotation + k * Math.PI / 3, dx = Math.cos(a), dz = Math.sin(a);
    const base = batch.p.length / 3;
    for (const [s, v] of [[-1, 0], [1, 0], [-1, 1], [1, 1]] as const) {
      batch.p.push(x + dx * s * width / 2, y - sink + v * (height + sink), z + dz * s * width / 2);
      // Normals lean outward from the trunk: a rounded crown under the sun.
      const nx = dx * s * .8, ny = .55 + v * .25, nz = dz * s * .8, l = Math.hypot(nx, ny, nz);
      batch.n.push(nx / l, ny / l, nz / l);
      // Canvas textures are not flipped: V = 0 is the top row (tree tip).
      batch.uv.push(s < 0 ? u0 : u1, v === 0 ? 1 : 0);
      batch.c.push(tint * (1 + warm), tint, tint * (1 - warm), 1);
    }
    batch.i.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  }
}

export function cardMesh(device: pc.GraphicsDevice, batch: CardBatch) {
  const mesh = new pc.Mesh(device);
  mesh.setPositions(batch.p);
  mesh.setNormals(batch.n);
  mesh.setUvs(0, batch.uv);
  mesh.setColors(batch.c);
  mesh.setIndices(batch.i);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  return mesh;
}
