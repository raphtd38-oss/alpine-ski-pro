// Reads a binary glTF without an engine, for the checks of the racer's file
// (check_skier.mjs, tests/racer-model.test.ts).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

/** The description of the file, its size and a reader of its accessors: a row
 * of numbers for each element. */
export function readGlb(path) {
  const bytes = readFileSync(path);
  assert.equal(bytes.toString("ascii", 0, 4), "glTF");
  assert.equal(bytes.readUInt32LE(4), 2);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  const end = 20 + bytes.readUInt32LE(12), g = JSON.parse(bytes.toString("utf8", 20, end)), binary = bytes.subarray(end + 8);
  assert.equal(bytes.readUInt32LE(end + 4), 0x004e4942);
  assert.equal(bytes.readUInt32LE(end), binary.length);
  const rows = id => {
    const a = g.accessors[id], view = g.bufferViews[a.bufferView], Type = TYPES[a.componentType], n = SIZE[a.type], unit = Type.BYTES_PER_ELEMENT;
    const stride = view.byteStride ?? n * unit, at = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    assert.ok(stride % 4 === 0 || a.type === "SCALAR", "attributes start on 4 bytes");
    assert.ok((a.byteOffset ?? 0) + stride * (a.count - 1) + n * unit <= view.byteLength && at + stride * (a.count - 1) + n * unit <= binary.length);
    const raw = new Type(binary.buffer.slice(binary.byteOffset + at, binary.byteOffset + at + stride * (a.count - 1) + n * unit)), step = stride / unit;
    return Array.from({ length: a.count }, (_, i) => Array.from(raw.subarray(i * step, i * step + n)));
  };
  return { g, rows, size: bytes.length };
}
