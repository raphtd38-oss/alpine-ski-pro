// Checks the racer's 3D file (docs/SKIEUR.md) without an engine: a sound GLB,
// the skeleton the game moves, a skin that hangs on it, and equipment that
// neither lets the head show nor sinks into the suit.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const bytes = readFileSync("public/assets/racer/racer.glb"), rig = JSON.parse(readFileSync("src/render/racer/skeleton.json", "utf8"));
assert.equal(bytes.toString("ascii", 0, 4), "glTF");
assert.equal(bytes.readUInt32LE(4), 2);
assert.equal(bytes.readUInt32LE(8), bytes.length);
assert.ok(bytes.length < 6_600_000, "file over its budget");
const end = 20 + bytes.readUInt32LE(12), g = JSON.parse(bytes.toString("utf8", 20, end)), binary = bytes.subarray(end + 8);
assert.equal(bytes.readUInt32LE(end + 4), 0x004e4942);
assert.equal(bytes.readUInt32LE(end), binary.length);
assert.equal(g.animations?.length ?? 0, 0, "no recorded movement: the posture is solved");
assert.equal(g.skins.length, 1);
assert.deepEqual([...g.extensionsRequired].sort(), ["EXT_texture_webp", "KHR_mesh_quantization"]);

const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
/** Rows of an accessor. */
function rows(id) {
  const a = g.accessors[id], view = g.bufferViews[a.bufferView], Type = TYPES[a.componentType], n = SIZE[a.type], unit = Type.BYTES_PER_ELEMENT;
  const stride = view.byteStride ?? n * unit, at = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  assert.ok(stride % 4 === 0 || g.accessors[id].type === "SCALAR", "attributes start on 4 bytes");
  assert.ok((a.byteOffset ?? 0) + stride * (a.count - 1) + n * unit <= view.byteLength && at + stride * (a.count - 1) + n * unit <= binary.length);
  const raw = new Type(binary.buffer.slice(binary.byteOffset + at, binary.byteOffset + at + stride * (a.count - 1) + n * unit)), step = stride / unit;
  return Array.from({ length: a.count }, (_, i) => Array.from(raw.subarray(i * step, i * step + n)));
}

// The skeleton: every bone hangs from the root, at the place the solver uses.
const [root] = g.scenes[g.scene].nodes, skin = g.skins[0], bone = i => g.nodes[skin.joints[i]];
assert.deepEqual(g.nodes[root].children, g.nodes.map((_, i) => i).filter(i => i !== root));
for (const key of ["translation", "rotation", "scale", "matrix"]) assert.equal(g.nodes[root][key], undefined);
assert.deepEqual(skin.joints.map(j => g.nodes[j].name), rig.bones);
const left = { ...rig.left, thigh0: rig.left.thigh, hip: rig.left.thigh, knee: rig.left.shin, arm0: rig.left.arm, shoulder: rig.left.arm, elbow: rig.left.fore, fore1: rig.left.fore, cuff: rig.left.foot, mount: rig.mount.at, pole: rig.pole.at };
for (const name of rig.bones) {
  const side = name.at(-1), [x, y, z] = rig.trunk[name] ?? left[name.slice(0, -1)], place = [side === "R" && !rig.trunk[name] ? -x : x, y, z], node = g.nodes.find(n => n.name === name);
  assert.ok(Math.hypot(...node.translation.map((v, k) => v - place[k])) < 5e-5, name + " is not where the solver has it");
  assert.ok(node.scale === undefined && node.children === undefined, name);
}
const bind = rows(skin.inverseBindMatrices);
assert.equal(bind.length, rig.bones.length);
bind.forEach((m, i) => {
  // Column-major: the matrix takes the bone's own place back to the origin.
  const [x, y, z] = bone(i).translation;
  for (let k = 0; k < 3; k++) assert.ok(Math.abs(m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]) < 1e-5, bone(i).name);
});

// The skin: whole triangles, whole weights, no bone without anything on it.
const used = new Set(), meshes = {};
let triangles = 0, vertices = 0;
for (const n of g.nodes.filter(n => n.mesh !== undefined)) for (const p of g.meshes[n.mesh].primitives) {
  assert.equal(n.skin, 0, n.name);
  const at = rows(p.attributes.POSITION), ids = rows(p.indices).map(r => r[0]), joints = rows(p.attributes.JOINTS_0), weights = rows(p.attributes.WEIGHTS_0);
  assert.ok(at.flat().every(Number.isFinite) && ids.every(i => i < at.length) && ids.length % 3 === 0, n.name);
  assert.ok(joints.length === at.length && weights.length === at.length && rows(p.attributes.NORMAL).length === at.length, n.name);
  const main = weights.map((w, i) => {
    assert.equal(w.reduce((s, v) => s + v, 0), 255, "weights of " + n.name);
    w.forEach((v, k) => { assert.ok(joints[i][k] < rig.bones.length); if (v) used.add(joints[i][k]); });
    return bone(joints[i][w.indexOf(Math.max(...w))]).name;
  });
  triangles += ids.length / 3; vertices += at.length;
  meshes[n.name] = { at, ids, main };
}
assert.deepEqual(Object.keys(meshes), ["suit", "bib", "gear", "shaft-bent", "shaft-straight", "slalom", "lens"]);
assert.deepEqual(rig.bones.filter((_, i) => !used.has(i)), [], "bones that move nothing");
assert.ok(triangles <= 90_000 && vertices <= 65_000, "geometry over its budget");
assert.deepEqual(g.materials.map(m => m.name), ["suit", "gear", "bib", "lens", "suit other", "gear other", "ski", "ski other"]);
assert.ok(g.images.every(i => i.mimeType === "image/webp"));

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const faces = (m, keep) => { const out = []; for (let i = 0; i < m.ids.length; i += 3) { const t = [m.at[m.ids[i]], m.at[m.ids[i + 1]], m.at[m.ids[i + 2]]]; if (t.some(keep)) out.push(t); } return out; };

// From above the chin, the head is closed whatever the direction it is seen
// from: helmet, goggles or face, never the neck of the suit nor a hole.
const centre = [0, 1.64, .06], round = ["gear", "suit", "lens"].map(k => [k, faces(meshes[k], v => v[1] > 1.4)]);
function first(from, way) {
  let best = Infinity, seen;
  for (const [k, list] of round) for (const [a, b, c] of list) {
    const e = sub(b, a), f = sub(c, a), p = cross(way, f), det = dot(e, p);
    if (Math.abs(det) < 1e-12) continue;
    const t = sub(from, a), u = dot(t, p) / det, q = cross(t, e), v = dot(way, q) / det, far = dot(f, q) / det;
    if (u >= 0 && v >= 0 && u + v <= 1 && far > 0 && far < best) { best = far; seen = k; }
  }
  return seen;
}
let views = 0;
for (let up = -30; up <= 80; up += 10) for (let turn = -180; turn < 180; turn += 15, views++) {
  const a = up * Math.PI / 180, b = turn * Math.PI / 180, out = [Math.sin(b) * Math.cos(a), Math.sin(a), Math.cos(b) * Math.cos(a)];
  const seen = first(centre.map((v, k) => v + .6 * out[k]), out.map(v => -v));
  assert.ok(seen === "gear" || seen === "lens", `head seen from ${turn} / ${up} degrees: ${seen ?? "hole"}`);
}

// The shin guards of slalom lie on the suit: 3 mm into a fold at the most.
function closest(p, a, b, c) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap), on = (s, t) => [a[0] + ab[0] * s + ac[0] * t, a[1] + ab[1] * s + ac[1] * t, a[2] + ab[2] * s + ac[2] * t];
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp); if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return on(d1 / (d1 - d3), 0);
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp); if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return on(0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); return b.map((v, k) => v + (c[k] - v) * w); }
  const den = 1 / (va + vb + vc); return on(vb * den, vc * den);
}
const guards = {};
for (const side of ["L", "R"]) {
  const s = side === "L" ? 1 : -1, leg = faces(meshes.suit, v => v[0] * s > 0 && v[1] < .75), plate = meshes.slalom.at.filter((v, i) => meshes.slalom.main[i] === "shin" + side);
  assert.ok(plate.length > 1000);
  let least = Infinity;
  for (const q of plate) {
    let near = Infinity, room = 0;
    for (const [a, b, c] of leg) {
      if (Math.abs(a[1] - q[1]) > .06) continue;
      const d = sub(q, closest(q, a, b, c)), far = Math.hypot(...d);
      if (far < near) { near = far; room = far * (Math.sign(dot(d, cross(sub(b, a), sub(c, a)))) || 1); }
    }
    least = Math.min(least, room);
  }
  guards[side] = +(1000 * least).toFixed(1);
  assert.ok(least > -.003, `shin guard ${side} sinks ${guards[side]} mm into the suit`);
}
console.log(JSON.stringify({ bytes: bytes.length, bones: rig.bones.length, triangles, vertices, materials: g.materials.length, images: g.images.length, clips: 0, headViews: views, shinGuardMm: guards }));
