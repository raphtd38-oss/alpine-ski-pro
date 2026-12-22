import * as pc from "playcanvas";

/**
 * Winter conifers of the Ampezzo forest as crossed, alpha-tested cards.
 *
 * One atlas holds four original, procedurally painted species variants:
 * Norway spruce (Picea abies) with light and heavy snow, Swiss stone pine
 * (Pinus cembra) and a leafless European larch (Larix decidua) as seen in
 * February, plus two single boughs. Far trees are three vertical cards at
 * 60 degrees; normals bend away from the trunk so the crown is lit as a
 * volume, not as flat planes. Trees beside the piste also carry whorls of
 * drooping boughs (appendConiferBoughs), so they keep their depth when the
 * racer passes a few metres away.
 */
export type ConiferKind = "spruce" | "snowySpruce" | "pine" | "larch";
const VARIANTS: ConiferKind[] = ["spruce", "snowySpruce", "pine", "larch"];
const CELL_W = 256, CELL_H = 512;
/** Boughs seen from above: little snow, then loaded. */
const BOUGHS = 2, CELLS = VARIANTS.length + BOUGHS;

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

  // Evergreen crown: a narrow dark core, then separate drooping tiers from the
  // top down. Tiers differ in length and leave gaps, as on a real spruce.
  const green = (light: number, a = 1) => {
    const base = pine ? [40, 60, 40] : [30, 50, 37];
    const l = .55 + light * .75 + (random() - .5) * .2;
    return `rgba(${Math.round(base[0] * l)},${Math.round(base[1] * l)},${Math.round(base[2] * l)},${a})`;
  };
  ctx.fillStyle = green(.0);
  ctx.beginPath();
  for (let y = crownBase; y >= top; y -= 7) ctx.lineTo(cx - envelope(y) * (.34 + random() * .22), y);
  for (let y = top; y <= crownBase; y += 7) ctx.lineTo(cx + envelope(y) * (.34 + random() * .22), y);
  ctx.closePath(); ctx.fill();
  ctx.lineCap = "round";
  const tiers: number[] = [];
  for (let y = top + 9; y < crownBase;) { tiers.push(y); y += (pine ? 15 : 9) + 11 * (y - top) / (crownBase - top) + random() * 5; }
  for (const y of tiers) {
    const t = (y - top) / (crownBase - top); // 0 at the tip, 1 at the lowest boughs
    for (const side of random() < .5 ? [-1, 1] : [1, -1]) {
      const reach = envelope(y) * (.72 + random() * .42);
      for (let b = 0; b < (reach > 34 ? 3 : 2); b++) {
        const len = Math.max(5, reach * (1 - b * .27)), sy = y + b * 5 + (random() - .5) * 5;
        const droop = len * (pine ? .02 : .16 + .26 * t);
        const ex = cx + side * len, ey = sy + droop, mx = cx + side * len * .5, my = sy - len * .04;
        const along = (f: number): [number, number] => {
          const u = 1 - f;
          return [u * u * cx + 2 * u * f * mx + f * f * ex, u * u * sy + 2 * u * f * my + f * f * ey];
        };
        // Twigs hang from the bough (spruce) or stand in tufts (pine).
        for (let f = .1; f <= 1; f += 2.3 / len) {
          const [px, py] = along(f);
          const hang = (pine ? 6 : 7 + 9 * t) * (.45 + random() * .9) * (1.15 - f * .6);
          ctx.strokeStyle = green(.12 + .75 * f * random());
          ctx.lineWidth = pine ? 2.6 : 1.7;
          ctx.beginPath(); ctx.moveTo(px, py - 1); ctx.lineTo(px + side * (1 + random() * 3.5), py + hang); ctx.stroke();
        }
        ctx.strokeStyle = green(.95); ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(cx, sy); ctx.quadraticCurveTo(mx, my, ex, ey); ctx.stroke();
        if (random() < snow) {
          // Cushions of snow, thick in the middle, blue-grey underneath.
          let f = .18 + random() * .22;
          while (f < .97) {
            const size = (1.6 + random() * 2.6) * (snow > .7 ? 1.35 : 1) * (.7 + .5 * t), [px, py] = along(f);
            ctx.fillStyle = "rgba(138,160,184,.95)";
            ctx.beginPath(); ctx.ellipse(px, py - size * .15, size * 1.7, size * .8, side * droop / len, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = "rgba(240,245,250,1)";
            ctx.beginPath(); ctx.ellipse(px, py - size * .6, size * 1.6, size * .7, side * droop / len, 0, Math.PI * 2); ctx.fill();
            f += (size * (1.2 + random() * 1.8)) / len + (random() < .25 ? .18 : 0);
          }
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

/** Fill the colour (not the alpha) of empty texels with a mean foliage tone. */
function bleedFoliage(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const image = ctx.getImageData(0, 0, width, height), d = image.data;
  for (let k = 0; k < d.length; k += 4) if (d[k + 3] < 8) { d[k] = 62; d[k + 1] = 76; d[k + 2] = 70; d[k + 3] = 1; }
  ctx.putImageData(image, 0, 0);
}

/** One flat bough: root at the bottom of the cell, tip at the top. */
function paintBough(ctx: CanvasRenderingContext2D, x0: number, snow: number, seed: number) {
  const random = mulberry(seed), cx = x0 + CELL_W / 2, root = CELL_H - 2, tip = 14;
  ctx.lineCap = "round";
  const needles = (x: number, y: number, dx: number, dy: number, length: number, light: number) => {
    const n = Math.max(3, length / 3.4);
    for (let k = 0; k < n; k++) for (const side of [-1, 1]) {
      const f = k / n, l = (.55 + light * .7) * (.75 + random() * .5), size = 10 * (1 - f * .45);
      ctx.strokeStyle = `rgb(${Math.round(33 * l)},${Math.round(56 * l)},${Math.round(40 * l)})`;
      ctx.lineWidth = 2.1;
      ctx.beginPath(); ctx.moveTo(x + dx * length * f, y + dy * length * f);
      ctx.lineTo(x + dx * length * f + (dx * .75 - dy * side * .7) * size, y + dy * length * f + (dy * .75 + dx * side * .7) * size);
      ctx.stroke();
    }
  };
  for (let y = root - 26; y > tip + 8; y -= 15 + random() * 7) for (const side of [-1, 1]) {
    const t = (root - y) / (root - tip), length = CELL_W * .5 * Math.pow(Math.sin(Math.PI * Math.min(.97, .16 + t * .82)), .8) * (.7 + random() * .3);
    const a = (.62 + random() * .16), dx = side * Math.sin(a), dy = -Math.cos(a);
    needles(cx, y, dx, dy, length, .35 + .5 * random());
    for (let f = .3; f < .85; f += .27) // secondary twigs
      needles(cx + dx * length * f, y + dy * length * f, dx * .45, -.89, length * .34 * (1 - f * .5), .3 + .6 * random());
    if (random() < snow) for (let f = .12 + random() * .15; f < .92; f += .10 + random() * .10) {
      const size = 5 + random() * 8, px = cx + dx * length * f, py = y + dy * length * f;
      ctx.fillStyle = "rgba(150,170,192,.9)";
      ctx.beginPath(); ctx.ellipse(px, py + 2.5, size, size * .62, a * side, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(241,245,250,1)";
      ctx.beginPath(); ctx.ellipse(px, py, size * .92, size * .55, a * side, 0, Math.PI * 2); ctx.fill();
    }
  }
  needles(cx, root, 0, -1, root - tip, .5);
  ctx.strokeStyle = "#4a382c"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(cx, root); ctx.lineTo(cx, tip + 120); ctx.stroke();
}

export function coniferAtlas(device: pc.GraphicsDevice) {
  const canvas = document.createElement("canvas");
  canvas.width = CELL_W * CELLS; canvas.height = CELL_H;
  const ctx = canvas.getContext("2d")!;
  VARIANTS.forEach((kind, k) => paintVariant(ctx, k * CELL_W, kind, 9173 + k * 131));
  [.35, .8].forEach((snow, k) => paintBough(ctx, (VARIANTS.length + k) * CELL_W, snow, 5501 + k * 97));
  // Foliage keeps its own colour on the transparent texels: no black fringe.
  bleedFoliage(ctx, canvas.width, canvas.height);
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

const cellU = (cell: number) => [(cell + .5 / CELL_W) / CELLS, (cell + 1 - .5 / CELL_W) / CELLS] as const;

/** Card width over height. Subalpine spruce crowns are narrow: about 0.29 of
 * the height once painted (the crown fills 80 % of the card). */
const CARD_ASPECT: Record<ConiferKind, number> = { spruce: .36, snowySpruce: .37, pine: .56, larch: .46 };

/** Three crossed cards for one tree. `height` in metres, crown width from species. */
export function appendConiferCards(batch: CardBatch, x: number, y: number, z: number,
  height: number, kind: ConiferKind, random: () => number) {
  const width = height * CARD_ASPECT[kind];
  const [u0, u1] = cellU(VARIANTS.indexOf(kind));
  const rotation = random() * Math.PI;
  const tint = .84 + random() * .28, warm = (random() - .5) * .08;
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

/** Whorls of drooping boughs around the trunk of a tree beside the piste. */
export function appendConiferBoughs(batch: CardBatch, x: number, y: number, z: number,
  height: number, kind: ConiferKind, random: () => number) {
  if (kind === "larch") return; // leafless: the painted twigs are the tree
  const pine = kind === "pine", radius = height * CARD_ASPECT[kind] * .43;
  const whorls = Math.round(Math.max(9, Math.min(17, height * .72)));
  const tint = .84 + random() * .28, warm = (random() - .5) * .08;
  let turn = random() * 6.28;
  for (let w = 0; w < whorls; w++) {
    const f = (pine ? .34 : .07) + (pine ? .60 : .88) * w / (whorls - 1); // height share of the whorl
    const crown = pine ? Math.pow(Math.sin(Math.PI * Math.min(1, .25 + (f - .3) * 1.1)), .6) : Math.pow(1 - f, .85) + .03;
    const count = f > .85 ? 4 : 5;
    turn += 2.4;
    for (let b = 0; b < count; b++) {
      const a = turn + b * 6.2832 / count + (random() - .5) * .5, dx = Math.cos(a), dz = Math.sin(a);
      const length = radius * crown * (.85 + random() * .4), half = Math.max(.16, length * .36);
      const root = y + height * f + (random() - .5) * height * .03;
      const droop = length * (pine ? -.12 : .18 + .42 * (1 - f)), roll = (random() - .5) * .9;
      const [u0, u1] = cellU(VARIANTS.length + (random() < (kind === "snowySpruce" ? .85 : .3) ? 1 : 0));
      const start = batch.p.length / 3;
      // Two segments: the bough leaves the trunk level, then hangs.
      for (const [t, drop, width] of [[0, 0, .7], [.55, .30, 1], [1, 1, .75]] as const)
        for (const s of [-1, 1]) {
          const side = s * half * width;
          batch.p.push(x + dx * length * t - dz * side, root - droop * drop + side * roll, z + dz * length * t + dx * side);
          const nx = dx * .55, nz = dz * .55, l = Math.hypot(nx, .84, nz);
          batch.n.push(nx / l, .84 / l, nz / l);
          batch.uv.push(s < 0 ? u0 : u1, 1 - t);
          const shade = tint * (.55 + .5 * t); // the heart of the crown stays dark
          batch.c.push(shade * (1 + warm), shade, shade * (1 - warm), 1);
        }
      for (const k of [0, 2]) batch.i.push(start + k, start + k + 1, start + k + 2, start + k + 2, start + k + 1, start + k + 3);
    }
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
