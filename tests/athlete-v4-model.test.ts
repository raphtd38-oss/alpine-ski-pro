import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {describe,it,expect} from "vitest";
const parse=(b:Buffer)=>JSON.parse(b.toString("utf8",20,20+b.readUInt32LE(12)));
describe.each(["mobile","full"])("V4 athlete model %s",lod=>{
  const root="public/assets/racer/athlete-";
  const source=readFileSync(root+lod+".glb"),candidate=readFileSync(root+"v4-"+lod+".glb");
  const a=parse(source),b=parse(candidate);
  const rig=JSON.parse(readFileSync(root+"v4-"+lod+".rig.json","utf8"));
  it("preserves old skeleton, animations, attachment transforms and source provenance",()=>{
    expect(b.asset.extras.athleteVersion).toBe(4);
    expect(b.asset.extras.sourceSHA256).toBe(createHash("sha256").update(source).digest("hex"));
    expect(b.skins).toEqual(a.skins);
    expect(b.nodes.slice(0,a.nodes.length)).toEqual(a.nodes);
    expect(b.animations).toEqual(a.animations);
    expect(rig.joints).toHaveLength(25);
    expect(b.meshes[0].extras).toEqual(a.meshes[0].extras);
  });
  it("actually modifies vertices and creates skinned helmet hardware",()=>{
    expect(b.asset.extras.changedVertices).toBeGreaterThan(100);
    expect(b.asset.extras.maxSurfaceDisplacementM).toBeGreaterThan(.005);
    expect(b.asset.extras.maxSurfaceDisplacementM).toBeLessThan(.04);
    const pos=b.meshes[0].primitives[0].attributes.POSITION;
    const bytes=(buf:Buffer,doc:any)=>{
      const ac=doc.accessors[pos],view=doc.bufferViews[ac.bufferView];
      const start=28+buf.readUInt32LE(12)+(view.byteOffset??0)+(ac.byteOffset??0);
      return buf.subarray(start,start+view.byteLength);
    };
    expect(bytes(source,a).equals(bytes(candidate,b))).toBe(false);
    for(const name of ["V4 helmet chin strap -1","V4 helmet chin strap 1","V4 chin strap adjuster"]){
      const node=b.nodes.find((n:any)=>n.name===name);
      expect(node.skin).toBe(0);
      const p=b.meshes[node.mesh].primitives[0];
      expect(b.accessors[p.attributes.POSITION].count).toBeGreaterThan(8);
      expect(b.accessors[p.attributes.WEIGHTS_0].count).toBe(b.accessors[p.attributes.POSITION].count);
    }
    const suit=b.materials.find((m:any)=>m.name==="One-piece anatomically joined PBR speed suit");
    for(const i of [suit.pbrMetallicRoughness.baseColorTexture.index,suit.normalTexture.index]){
      const image=b.images[b.textures[i].source];
      expect(image.name).toMatch(/^V4 fine/);
      expect(image.mimeType).toBe("image/png");
      expect(b.bufferViews[image.bufferView].byteLength).toBeGreaterThan(100);
    }
    expect(candidate.readUInt32LE(8)).toBe(candidate.length);
  });
});
