import * as pc from "playcanvas";

/** Flat pictures gathered in one mesh: places, normals, texture places, colours, triangles. */
export interface CardBatch { p: number[]; n: number[]; uv: number[]; c: number[]; i: number[] }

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
