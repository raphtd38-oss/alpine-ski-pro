import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface Accessor { bufferView: number; byteOffset?: number; count: number; type: string; componentType: number; normalized?: boolean }
interface Mesh { name: string; extras?: { targetNames?: string[] }; primitives: { attributes: Record<string,number> }[] }
interface Channel { target: { path: string } }

describe.each(["mobile", "full"])("equipped GLB %s", variant => {
  const file = readFileSync(`public/assets/racer/athlete-${variant}.glb`);
  const metadataLength = file.readUInt32LE(12);
  const doc = JSON.parse(file.toString("utf8",20,20 + metadataLength));
  const meshes: Mesh[] = doc.meshes;
  const face = meshes.find(mesh => mesh.name === "Visage de course")!;
  const attributes = face.primitives[0].attributes;
  function dataOffset(accessor: Accessor) {
    return 28 + metadataLength + (doc.bufferViews[accessor.bufferView].byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  }

  it("ships the game joints, reversible cuff hinges, skinned facial controls and torso correctives", () => {
    expect(doc.skins[0].joints).toHaveLength(25);
    const names = doc.nodes.map((node: {name: string}) => node.name);
    expect(names).toEqual(expect.arrayContaining(["Left cuff hinge", "Right cuff hinge", "Race bib overlay front"]));
    expect(face.extras?.targetNames).toEqual(["Jaw effort", "Blink"]);
    expect(meshes[0].extras?.targetNames).toHaveLength(11);
    expect(doc.accessors[attributes.COLOR_0]).toMatchObject({type:"VEC4", componentType:5121, normalized:true});
    const ids: Accessor = doc.accessors[attributes.JOINTS_0];
    const weights: Accessor = doc.accessors[attributes.WEIGHTS_0];
    const start = dataOffset(weights), joints = dataOffset(ids);
    let maxWeightError = 0, unusedIndices = 0;
    for (let vertex = 0; vertex < weights.count; vertex++) {
      let sum = 0;
      for (let axis = 0; axis < 4; axis++) {
        const i = 4 * vertex + axis;
        const w = file.readFloatLE(start + 4 * i);
        sum += w;
        if (w === 0 && file[joints+i] !== 0) unusedIndices++;
      }
      maxWeightError = Math.max(maxWeightError,Math.abs(sum-1));
    }
    expect(maxWeightError).toBeLessThan(1e-6);
    expect(unusedIndices).toBe(0);
  });

  it("contains densely sampled race actions with monotone times and no skeletal scaling", () => {
    expect(doc.animations).toHaveLength(21);
    for (const clip of doc.animations.slice(9)) {
      expect(clip.channels.some((channel: Channel) => channel.target.path === "weights")).toBe(true);
      expect(clip.channels.some((channel: Channel) => channel.target.path === "scale")).toBe(false);
      const timer: Accessor = doc.accessors[clip.samplers[0].input];
      expect(timer.count).toBeGreaterThanOrEqual(30);
      let previous = -1;
      for (let i = 0; i < timer.count; i++) {
        const t = file.readFloatLE(dataOffset(timer) + 4*i);
        expect(t).toBeGreaterThan(previous);
        previous = t;
      }
    }
  });
});
