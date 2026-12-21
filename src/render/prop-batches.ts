import * as pc from "playcanvas";

/**
 * One draw call per material and stretch of piste for the fixed props.
 *
 * Every net post, seat and spectator used to be its own object: about 2,000
 * draw calls per frame, 900 of them for the finish crowd, even when it was
 * 1.6 km away. The engine's batch manager merges them; the entities stay in
 * the scene graph, so names and positions can still be looked up.
 */
interface PropGroup {
  label: string;
  /** Largest batch, metres: smaller batches are culled better, larger ones save calls. */
  sizeM: number;
  /** Not drawn further than this from the camera, metres. */
  rangeM: number;
  dynamic?: boolean;
  names: readonly string[];
}

export const PROP_GROUPS: readonly PropGroup[] = [
  { label: "Piste posts", sizeM: 260, rangeM: 420, names: ["Net support"] },
  { label: "Floodlight towers", sizeM: 420, rangeM: 1600, names: [
    "Cortina floodlight pylon", "Floodlight lattice diagonal", "Floodlight lattice upper brace",
    "Floodlight LED lamp housing", "Floodlight orange safety protection"] },
  { label: "Finish compound", sizeM: 260, rangeM: 1100, names: [
    "Finish fence support", "Grandstand terrace", "Grandstand seat", "Grounded grandstand footing",
    "Canopy upright", "Flag mast", "Vertical race banner", "Screen support", "Finish timing hut",
    "Padded timing post", "Timing cell a", "Timing cell b", "Photocell lens"] },
  { label: "Finish crowd", sizeM: 120, rangeM: 700, names: [
    "Padded ski jacket", "Face", "Wool hat", "Winter trousers"] },
  // The arms wave: the batch follows its shoulder entities on the GPU.
  { label: "Finish crowd arms", sizeM: 120, rangeM: 450, dynamic: true, names: ["Sleeve", "Mitten"] },
];

export class PropBatches {
  private readonly groups: { id: number; rangeM: number }[] = [];
  private readonly nearest = new pc.Vec3();

  constructor(private readonly app: pc.Application, root: pc.Entity) {
    const groupOf = new Map<string, number>();
    for (const group of PROP_GROUPS) {
      const { id } = app.batcher.addGroup(group.label, !!group.dynamic, group.sizeM);
      this.groups.push({ id, rangeM: group.rangeM });
      for (const name of group.names) groupOf.set(name, id);
    }
    const visit = (entity: pc.Entity) => {
      const id = groupOf.get(entity.name);
      if (id !== undefined && entity.render) entity.render.batchGroupId = id;
      for (const child of entity.children) if (child instanceof pc.Entity) visit(child);
    };
    for (const child of root.children) if (child instanceof pc.Entity) {
      // The start house has its own cast and lighting; it is hidden as a whole.
      if (groupOf.has(child.name) || child.name === "Winter spectator") visit(child);
    }
  }

  /** The engine types mark getBatches as private; it is the only per-group list. */
  private batches(id: number): { meshInstance: pc.MeshInstance }[] {
    return (this.app.batcher as unknown as {
      getBatches(id: number): { meshInstance: pc.MeshInstance }[];
    }).getBatches(id);
  }

  /** Hide the batches too far away to be seen. */
  update(eye: pc.Vec3) {
    for (const { id, rangeM } of this.groups)
      for (const { meshInstance } of this.batches(id)) {
        const { center, halfExtents } = meshInstance.aabb;
        this.nearest.set(
          Math.max(0, Math.abs(eye.x - center.x) - halfExtents.x),
          Math.max(0, Math.abs(eye.y - center.y) - halfExtents.y),
          Math.max(0, Math.abs(eye.z - center.z) - halfExtents.z));
        meshInstance.visible = this.nearest.length() < rangeM;
      }
  }

  destroy() {
    for (const { id } of this.groups) this.app.batcher.removeGroup(id);
    this.groups.length = 0;
  }
}
