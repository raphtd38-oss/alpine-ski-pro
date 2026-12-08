// V4 model candidate: new surface and equipment, preserving the original rig and motion clips.
import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {deflateSync} from "node:zlib";
import {gloveBodyFit,faceShape,faceColor,gloveGeometry,armSculpt,helmetShape,collarShape} from "./v4-detail.mjs";
const exp=Math.exp;
// All values in metres, bind-pose coordinates (forward -Z).
const gauss=(v,c,w)=>exp(-(((v-c)/w)**2));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const add=(a,b)=>a.map((v,i)=>v+b[i]);
const mul=(a,s)=>a.map(v=>v*s);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>mul(a,1/(Math.hypot(...a)||1));
function shape(p){
  const [x,y,z]=p, ax=Math.abs(x), side=Math.sign(x)||1;
  let out=[...p];
  // Explicit anatomical landmarks sampled from the donor's 25-joint bind pose.
  // Muscle belly taper vanishes near each joint, so knee/elbow skinning is preserved.
  const sections=[
    [[.134,.940,-.023],[.174,.570,-.214],.108,.14,.10], // quadriceps / hamstrings
    [[.174,.570,-.214],[.171,.251,-.092],.081,.095,.075], // calf
  ];
  for(const [a,b,r,width,amount] of sections){
    const q=[ax,y,z],ab=sub(b,a),t=dot(sub(q,a),ab)/dot(ab,ab);
    if(t<=0||t>=1)continue;
    const axis=add(a,mul(ab,t)),rad=sub(q,axis),len=Math.hypot(...rad);
    const envelope=Math.sin(Math.PI*t)**2*gauss(len,r,width);
    out=add(out,[side*rad[0]*amount*envelope,rad[1]*amount*envelope,rad[2]*amount*envelope]);
  }
  // Controlled taper of lower ribs/waist, fuller gluteal and upper-thorax profile.
  // The same spatial field is applied to the fitted bib; no detached suit layers.
  const torso=gauss(ax,0,.24);
  const waist=gauss(y,1.12,.11)*torso;
  const glute=gauss(y,.98,.12)*gauss(ax,.115,.115)*gauss(z,.07,.14);
  const chest=gauss(y,1.38,.13)*torso*gauss(z,-.18,.16);
  const deltoid=gauss(ax,.29,.085)*gauss(y,1.40,.085)*gauss(z,-.20,.15);
  out[0]*=1-.065*waist-.055*deltoid;
  out[2]+=.008*deltoid;
  out[2]+=.014*glute-.012*chest+.006*waist;
  // Shallow sewn-panel relief along the hips/thighs; fades before knee/boot.
  const seam=gauss(ax,.235,.011)*gauss(y,.82,.16)*gauss(z,-.04,.18);
  out[0]+=side*.0025*seam;
  return gloveBodyFit(armSculpt(out));
}
function generate(source,dest){
  const original=readFileSync(source), digest=createHash("sha256").update(original).digest("hex");
  const jsonLen=original.readUInt32LE(12);
  const doc=JSON.parse(original.toString("utf8",20,20+jsonLen));
  let bin=Buffer.from(original.subarray(28+jsonLen));
  function accessor(index){
    const a=doc.accessors[index];
    if(a.componentType!==5126||a.type!=="VEC3")throw Error("unsupported V2 vector accessor");
    if(a.sparse){
      const sp=a.sparse,ix=sp.indices,values=sp.values;
      if(a.bufferView!==undefined)throw Error("unexpected dense+sparse V2 morph");
      const io=(doc.bufferViews[ix.bufferView].byteOffset??0)+(ix.byteOffset??0);
      const vo=(doc.bufferViews[values.bufferView].byteOffset??0)+(values.byteOffset??0);
      const offsets=new Map();
      for(let j=0;j<sp.count;j++){
        const idx=ix.componentType===5123?bin.readUInt16LE(io+j*2):
          ix.componentType===5125?bin.readUInt32LE(io+j*4):bin.readUInt8(io+j);
        offsets.set(idx,vo+j*12);
      }
      return {a,read:i=>offsets.has(i)?[0,1,2].map(k=>bin.readFloatLE(offsets.get(i)+k*4)):[0,0,0],
        write:(i,p)=>{if(offsets.has(i))p.forEach((v,k)=>bin.writeFloatLE(v,offsets.get(i)+k*4));}};
    }
    const v=doc.bufferViews[a.bufferView];
    const start=(v.byteOffset??0)+(a.byteOffset??0),stride=v.byteStride??12;
    return {a,read:i=>[0,1,2].map(k=>bin.readFloatLE(start+i*stride+4*k)),
      write:(i,p)=>p.forEach((value,k)=>bin.writeFloatLE(value,start+i*stride+4*k))};
  }
  let changed=0, maximum=0;
  const done=new Set();
  for(const [index,mesh] of doc.meshes.entries()){
    const face=mesh.name==="Visage de course";
    const helmet=["Professional streamlined racing helmet","Helmet protective lower rim","Helmet racing stripe"].includes(mesh.name);
    const collar=mesh.name==="Col montant de la combinaison";
    if(index!==0 && mesh.name!=="Race bib overlay front" && !face && !helmet && !collar)continue;
    const deform=face?faceShape:helmet?helmetShape:collar?collarShape:shape;
    for(const primitive of mesh.primitives){
      const id=primitive.attributes.POSITION;
      if(done.has(id))continue;
      done.add(id);
      const pos=accessor(id), normal=accessor(primitive.attributes.NORMAL);
      const morphs=(primitive.targets??[]).filter(t=>t.POSITION!==undefined).map(t=>({p:accessor(t.POSITION),n:t.NORMAL===undefined?null:accessor(t.NORMAL)}));
      const deformNormal=(old,next,n)=>{
        const h=1e-4,columns=[0,1,2].map(k=>{const q=[...old];q[k]+=h;
          return deform(q).map((v,j)=>(v-next[j])/h);});
        const cof=[cross(columns[1],columns[2]),cross(columns[2],columns[0]),cross(columns[0],columns[1])];
        return unit([0,1,2].map(k=>cof.reduce((sum,c,j)=>sum+c[k]*n[j],0)));
      };
      const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
      for(let i=0;i<pos.a.count;i++){
        const old=pos.read(i),next=deform(old),n=normal.read(i);
        const delta=Math.hypot(...next.map((v,k)=>v-old[k]));
        if(delta>1e-6)changed++;maximum=Math.max(maximum,delta);
        // Transform tangents by a numerical Jacobian; cofactor normal stays
        // perpendicular to the resculpted surface even at UV seams.
        const nn=deformNormal(old,next,n);
        normal.write(i,nn);
        for(const m of morphs){
          const d=m.p.read(i),oldM=add(old,d),morphed=deform(oldM);
          m.p.write(i,sub(morphed,next));
          if(m.n){const target=deformNormal(oldM,morphed,unit(add(n,m.n.read(i))));
            m.n.write(i,sub(target,nn));}
          // Bounds on optional delta accessors must not remain stale.
          // Recomputed below after all sparse or dense deltas are transformed.
        }
        pos.write(i,next);
        next.forEach((v,k)=>{lo[k]=Math.min(lo[k],v);hi[k]=Math.max(hi[k],v);});
      }
      pos.a.min=lo;pos.a.max=hi;
      for(const morph of morphs)for(const m of [morph.p,morph.n].filter(Boolean)){
        const min=[0,0,0],max=[0,0,0];
        for(let i=0;i<m.a.count;i++)m.read(i).forEach((v,k)=>{min[k]=Math.min(min[k],v);max[k]=Math.max(max[k],v);});
        m.a.min=min;m.a.max=max;
      }
    }
  }
  if(changed<100||maximum>.04)throw Error("invalid V4 anatomical surface");
  // Preserve every existing texture and morph. Tune PBR against snow daylight:
  // rubber, polycarbonate, woven fabric and steel are deliberately distinct.
  const tune=(name,metal,rough)=>{const m=doc.materials.find(m=>m.name===name);if(!m)throw Error("missing "+name);
    m.pbrMetallicRoughness.metallicFactor=metal;m.pbrMetallicRoughness.roughnessFactor=rough;return m;};
  tune("One-piece anatomically joined PBR speed suit",0,.66).normalTexture.scale=.7;
  tune("Original ALPINE SKI PRO race bib",0,.76);
  tune("Carbon racing helmet original",.18,.23).normalTexture.scale=.45;
  tune("Reflective mirrored goggles",.82,.12);
  tune("Goggle frame dark rubber",0,.79);
  tune("Molded speed racing mittens",0,.72);
  tune("RELEASE LEVERS AND BOOT SHELL",.04,.34);
  tune("RACE STEEL EDGES AND SCREWS",.95,.25);
  tune("ASP ORIGINAL SUPER-G RACE TOPSHEET",.08,.22);
  tune("Visage • peau et lèvres",0,.64);
  // Real skinned hardware: a closed ribbon with rectangular webbing profile.
  // All points are in the same bind space as the helmet; rigid Head weights.
  // Append buffer views instead of editing existing rig, clips or inverse binds.
  const append=(data,target)=>{const start=(bin.length+3)&~3;
    bin=Buffer.concat([bin,Buffer.alloc(start-bin.length),data]);
    const index=doc.bufferViews.length;doc.bufferViews.push({buffer:0,byteOffset:start,byteLength:data.length,...(target?{target}:{})});return index;};
  // Replace the conspicuous coarse checker weave observed in the old engine
  // captures. Keep the garment's original vertex colours and sewn panel layout.
  // Original embedded RGB PNGs, generated offline with no dependencies.
  const crc32=bytes=>{let c=0xffffffff;
    for(const v of bytes){c^=v;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}
    return (c^0xffffffff)>>>0;};
  const chunkPNG=(type,data)=>{const label=Buffer.from(type),h=Buffer.alloc(8),tail=Buffer.alloc(4);
    h.writeUInt32BE(data.length);label.copy(h,4);tail.writeUInt32BE(crc32(Buffer.concat([label,data])));
    return Buffer.concat([h,data,tail]);};
  const mapSize=dest.includes("mobile")?512:1024;
  const png=(normal)=>{
    const rows=Buffer.alloc((mapSize*3+1)*mapSize),period=4;
    for(let y=0;y<mapSize;y++)for(let x=0;x<mapSize;x++){
      const u=x/mapSize,v=y/mapSize;
      const warp=Math.sin(2*Math.PI*x/period+.20*Math.sin(2*Math.PI*v*7));
      const weft=Math.sin(2*Math.PI*y/period+.20*Math.sin(2*Math.PI*u*9));
      const variation=Math.sin(2*Math.PI*(u*11+v*13))*Math.sin(2*Math.PI*(u*7-v*5));
      const i=y*(mapSize*3+1)+1+x*3;
      const rgb=normal?[128+8*warp,128+8*weft,254]:
        [235+2*warp*weft+2*variation,236+2*warp*weft+2*variation,238+2*warp*weft+2*variation];
      rgb.forEach((value,k)=>rows[i+k]=Math.round(value));
    }
    const header=Buffer.alloc(13);header.writeUInt32BE(mapSize,0);header.writeUInt32BE(mapSize,4);
    header[8]=8;header[9]=2;
    return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunkPNG("IHDR",header),
      chunkPNG("IDAT",deflateSync(rows,{level:9})),chunkPNG("IEND",Buffer.alloc(0))]);};
  // Reuse obsolete image slots when no other mesh material needs them.
  // Full donor also has White snow racing textile, used by zero primitives.
  const fabric=doc.materials.find(m=>m.name==="One-piece anatomically joined PBR speed suit");
  const usedMaterials=new Set(doc.meshes.flatMap(m=>m.primitives.map(p=>p.material)));
  const textureInfo=(value,index)=>{
    if(!value||typeof value!=="object")return false;
    return Object.entries(value).some(([k,v])=>
      (k.endsWith("Texture")&&v?.index===index)||textureInfo(v,index));
  };
  const countViewRefs=(value,index)=>{
    if(!value||typeof value!=="object")return 0;
    return Object.entries(value).reduce((n,[k,v])=>n+
      (k==="bufferView"&&v===index?1:0)+countViewRefs(v,index),0);
  };
  const canRepack=!(doc.extensionsUsed?.length)&&doc.buffers.length===1&&
    !doc.buffers[0].uri&&doc.bufferViews.every(v=>v.buffer===0&&!v.extensions);
  let replacedOriginalTextureBytes=0,replacedOriginalTextures=0;
  const textileTexture=(name,normal,oldIndex)=>{
    const data=png(normal),oldTexture=doc.textures[oldIndex];
    const oldImage=doc.images[oldTexture.source],oldView=oldImage?.bufferView;
    const shared=doc.materials.some((m,i)=>m!==fabric&&usedMaterials.has(i)&&textureInfo(m,oldIndex));
    const uniqueImage=doc.textures.filter(t=>t.source===oldTexture.source).length===1;
    if(canRepack&&!shared&&uniqueImage&&oldView!==undefined&&countViewRefs(doc,oldView)===1){
      replacedOriginalTextureBytes+=doc.bufferViews[oldView].byteLength;
      replacedOriginalTextures++;
      const appended=append(data);
      if(appended!==doc.bufferViews.length-1)throw Error("unexpected texture buffer allocation");
      doc.bufferViews[oldView]=doc.bufferViews.pop();
      doc.images[oldTexture.source]={name,mimeType:"image/png",bufferView:oldView};
      oldTexture.name=name;
      return oldIndex;
    }
    const imageIndex=doc.images.length;
    doc.images.push({name,mimeType:"image/png",bufferView:append(data)});
    doc.textures.push({name,source:imageIndex,...(oldTexture.sampler!==undefined?{sampler:oldTexture.sampler}:{})});
    return doc.textures.length-1;
  };
  const albedo=textileTexture("V4 fine low contrast woven stretch textile albedo",false,fabric.pbrMetallicRoughness.baseColorTexture.index);
  const normalMap=textileTexture("V4 fine low relief stretch textile normal",true,fabric.normalTexture.index);
  fabric.pbrMetallicRoughness.baseColorTexture={index:albedo};
  fabric.normalTexture={index:normalMap,scale:.42};
  const acc=(values,type,componentType,target,bounds=false)=>{
    const count=type==="VEC3"?3:type==="VEC4"?4:1;
    const size=componentType===5126?4:componentType===5123?2:1, b=Buffer.alloc(values.length*size);
    values.forEach((v,i)=>{if(componentType===5126)b.writeFloatLE(v,i*size);else if(size===2)b.writeUInt16LE(v,i*size);else b.writeUInt8(v,i);});
    const a={bufferView:append(b,target),componentType,count:values.length/count,type};
    if(bounds){a.min=Array(count).fill(Infinity);a.max=Array(count).fill(-Infinity);
      values.forEach((v,i)=>{const j=i%count;a.min[j]=Math.min(a.min[j],v);a.max[j]=Math.max(a.max[j],v);});}
    doc.accessors.push(a);return doc.accessors.length-1;};
  const material=(name,color,metallicFactor,roughnessFactor)=>{
    doc.materials.push({name,doubleSided:true,pbrMetallicRoughness:{baseColorFactor:color,metallicFactor,roughnessFactor}});
    return doc.materials.length-1;};
  // Detailed glove geometry follows the real donor hand, including the wrist
  // transition. The existing hand bones and all their transforms stay intact.
  const readVec4=(id,i)=>{
    const a=doc.accessors[id],v=doc.bufferViews[a.bufferView];
    const size={5121:1,5123:2,5126:4}[a.componentType];
    if(!size||a.type!=="VEC4")throw Error("unexpected hand weight format");
    const start=(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??size*4);
    return [0,1,2,3].map(k=>{const o=start+k*size;
      const x=size===4?bin.readFloatLE(o):size===2?bin.readUInt16LE(o):bin.readUInt8(o);
      return a.normalized&&size!==4?x/(size===2?65535:255):x;});
  };
  const skin=doc.skins[0],body=doc.meshes[0].primitives[0],bodyPos=accessor(body.attributes.POSITION);
  // A speed suit has flexible sewn-in protection, not floating knee shells.
  // Bake the reinforcement into the continuous donor surface, preserving
  // its exact skinning, corrective morphs, UVs and geometric continuity.
  const bodyNormal=accessor(body.attributes.NORMAL), kneeColors=[];
  const kneeCounts=[0,0], kneeNodes=[];
  const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
  for(let i=0;i<bodyPos.a.count;i++){
    const [x,y,z]=bodyPos.read(i),n=bodyNormal.read(i);
    const color=readVec4(body.attributes.COLOR_0,i);
    const radius=Math.hypot((Math.abs(x)-.174)/.075,(y-.565)/.096);
    const front=smooth(.15,.75,-n[2])*smooth(.20,.25,-z);
    const panel=(1-smooth(.70,1.08,radius))*front;
    const seam=gauss(radius,.88,.12)*front;
    const factor=1-.29*panel-.14*seam;
    if(panel>.5)kneeCounts[x<0?0:1]++;
    kneeColors.push(color[0]*factor,color[1]*factor,color[2]*factor,color[3]);
  }
  if(kneeCounts.some(n=>n<20))throw Error("V4 knee panel did not cover actual donor surface");
  body.attributes.COLOR_0=acc(kneeColors,"VEC4",5126,34962);
  for(const node of doc.nodes){
    if(node.mesh===undefined||!/^Left SG reinforced knee pad$|^Right SG reinforced knee pad$/.test(doc.meshes[node.mesh].name))continue;
    if(doc.animations.some(a=>a.channels.some(c=>doc.nodes[c.target.node]===node)))throw Error("animated knee shell cannot be retired");
    kneeNodes.push(node.name);
    // Keep node indices/name and old mesh data for reproducibility; no draw call.
    delete node.mesh;delete node.skin;
  }
  if(kneeNodes.length!==2)throw Error("missing legacy knee shells");
  const gloveMat=material("V4 fitted leather and impact-protection gloves",[1,1,1,1],0,.74);
  doc.materials[gloveMat].doubleSided=false;
  const gloveStats=[];
  for(const [side,name] of [[-1,"Left"],[1,"Right"]]){
    const hand=skin.joints.findIndex(n=>doc.nodes[n].name===name+"Hand");
    const forearm=skin.joints.findIndex(n=>doc.nodes[n].name===name+"ForeArm");
    const mesh=doc.meshes.find(m=>m.name===name+" protective glove physical overlay");
    if(hand<0||forearm<0||!mesh)throw Error("missing donor hand, forearm or glove "+name);
    const points=[];
    for(let i=0;i<bodyPos.a.count;i++){
      const p=bodyPos.read(i);
      if(p[2]>=-.48)continue;
      const joints=readVec4(body.attributes.JOINTS_0,i),weights=readVec4(body.attributes.WEIGHTS_0,i);
      if(joints.some((j,k)=>j===hand&&weights[k]>.65))points.push(p);
    }
    const g=gloveGeometry(side,points,dest.includes("mobile"));
    if(g.sampleCount<30||g.maxFitError>1e-6||!Number.isFinite(g.meshFitMinClearanceM)||g.meshFitMinClearanceM<-.0002)throw Error("unfitted glove "+name+" "+g.meshFitMinClearanceM);
    const joints=[],weights=[];
    // Match the donor sleeve/hand transition rather than rotating the cuff as
    // a rigid hand shell. The palm and grip remain entirely Hand-weighted.
    // Measured mobile donor: forearm fraction ~.04 at z=-.515, .12 at
    // -.495, .37 at -.465 and .54 at -.445 (both sides, bind metres).
    for(let i=0;i<g.pos.length/3;i++){
      const t=clamp((g.pos[3*i+2]+.535)/.105,0,1);
      const f=.76*t*t*(2-t);
      joints.push(hand,forearm,0,0);weights.push(1-f,f,0,0);
    }
    mesh.primitives=[{attributes:{POSITION:acc(g.pos,"VEC3",5126,34962,true),
      NORMAL:acc(g.normal,"VEC3",5126,34962),COLOR_0:acc(g.colors,"VEC4",5126,34962),
      JOINTS_0:acc(joints,"VEC4",5121,34962),WEIGHTS_0:acc(weights,"VEC4",5126,34962)},
      indices:acc(g.idx,"SCALAR",5123,34963),material:gloveMat}];
    gloveStats.push({side:name,vertices:g.pos.length/3,triangles:g.idx.length/3,
      donorSamples:g.sampleCount,analyticFitErrorM:g.maxFitError,meshFitMinClearanceM:g.meshFitMinClearanceM});
  }
  // Existing HM08 face topology, with independently shaded anatomical regions.
  // Leave the original skin and animation channel indices intact.
  const face=doc.meshes.find(m=>m.name==="Visage de course").primitives[0];
  const facePos=accessor(face.attributes.POSITION),faceColors=[];
  for(let i=0;i<facePos.a.count;i++)faceColors.push(...faceColor(facePos.read(i)),1);
  face.attributes.COLOR_0=acc(faceColors,"VEC4",5126,34962);
  const webbing=material("V4 woven helmet retention webbing",[.026,.032,.041,1],0,.87);
  const alloy=material("V4 anodized retention buckle",[.18,.21,.23,1],.72,.38);
  doc.materials[webbing].doubleSided=false;
  doc.materials[alloy].doubleSided=false;
  const head=doc.skins[0].joints.findIndex(n=>doc.nodes[n].name==="Head");
  if(head<0)throw Error("Head joint not found");
  const addRibbon=(name,points,width,depth,mat)=>{
    const p=[],n=[],j=[],w=[],ix=[];
    for(let i=0;i<points.length;i++){
      const tangent=unit(sub(points[Math.min(i+1,points.length-1)],points[Math.max(0,i-1)]));
      let u=unit(cross(tangent,[0,0,1]));if(Math.hypot(...u)<.1)u=unit(cross(tangent,[0,1,0]));
      const v=unit(cross(tangent,u));
      const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
      for(let k=0;k<4;k++){
        const next=corners[(k+1)%4],cur=corners[k],normal=unit(add(mul(u,cur[0]+next[0]),mul(v,cur[1]+next[1])));
        for(const c of [cur,next]){
          p.push(...add(points[i],add(mul(u,c[0]*width/2),mul(v,c[1]*depth/2))));
          n.push(...normal);j.push(head,0,0,0);w.push(1,0,0,0);
        }
        if(i){const a=(i-1)*8+k*2,b=i*8+k*2;// The ring is CCW along the tangent; wind side faces outward.
          ix.push(a,a+1,b,a+1,b+1,b);}
      }
    }
    // Seal both ends with independent flat-normal cap vertices.
    for(const i of [0,points.length-1]){
      const normal=unit(sub(points[i],points[i===0?1:i-1]));
      const start=p.length/3;
      for(const k of [0,2,4,6]){
        p.push(...p.slice((i*8+k)*3,(i*8+k)*3+3));n.push(...normal);
        j.push(head,0,0,0);w.push(1,0,0,0);
      }
      if(i===0)ix.push(start,start+2,start+1,start,start+3,start+2);
      else ix.push(start,start+1,start+2,start,start+2,start+3);
    }
    const primitive={attributes:{POSITION:acc(p,"VEC3",5126,34962,true),NORMAL:acc(n,"VEC3",5126,34962),
      JOINTS_0:acc(j,"VEC4",5121,34962),WEIGHTS_0:acc(w,"VEC4",5126,34962)},indices:acc(ix,"SCALAR",5123,34963),material:mat};
    const mesh=doc.meshes.length;doc.meshes.push({name,primitives:[primitive]});
    doc.scenes[0].nodes.push(doc.nodes.length);doc.nodes.push({name,mesh,skin:0});
  };
  // SG helmet is hard-shell ear protection with exposed chin, NOT a motorcycle
  // full-face chin bar. Webbing follows cheeks beneath the helmet.
  for(const s of [-1,1]){
    addRibbon("V4 helmet chin strap "+s,[helmetShape([s*.116,1.659,-.229]),[s*.087,1.637,-.269],
      [s*.057,1.613,-.308],[s*.033,1.596,-.338],[0,1.591,-.348]],.015,.0025,webbing);
  }
  addRibbon("V4 chin strap adjuster",[[.048,1.607,-.319],[.067,1.622,-.295]],.022,.005,alloy);
  // Repack each view byte-for-byte; view indices and local accessor offsets
  // (including sparse morphs, animations and inverse binds) remain unchanged.
  const uncompressedBinaryBytes=bin.length;
  if(canRepack&&replacedOriginalTextures>0){
    const chunks=[],offsets=[];let offset=0;
    for(const view of doc.bufferViews){
      const start=view.byteOffset??0,end=start+view.byteLength;
      if(start<0||end>bin.length)throw Error("V4 buffer view outside source binary");
      const padding=(4-offset%4)%4;
      if(padding)chunks.push(Buffer.alloc(padding));
      offset+=padding;offsets.push(offset);
      chunks.push(bin.subarray(start,end));offset+=view.byteLength;
    }
    if(offset>=bin.length)throw Error("V4 resource repack failed to reduce binary size");
    bin=Buffer.concat(chunks,offset);
    doc.bufferViews.forEach((v,i)=>{v.byteOffset=offsets[i];});
  }
  bin=Buffer.concat([bin,Buffer.alloc((4-bin.length%4)%4)]);
  doc.buffers[0].byteLength=bin.length;
  const resourceCompaction={replacedOriginalTextures,replacedOriginalTextureBytes,
    beforeBinaryBytes:uncompressedBinaryBytes,afterBinaryBytes:bin.length,
    savedBinaryBytes:uncompressedBinaryBytes-bin.length};
  doc.asset.extras={...doc.asset.extras,athleteVersion:4,sourceSHA256:digest,
    changedVertices:changed,maxSurfaceDisplacementM:maximum,sourceTopology:"original continuous donor; anatomy surface revision, not scan",
    bindForward:"-Z",units:"m",resourceCompaction,integratedKnees:{vertices:kneeCounts,retiredNodes:kneeNodes},helmetFit:"lower shell and rim taper, sloped collar",gloves:gloveStats,faceDetail:"HM08 landmark sculpt, neutral skin gradient and corrected expression normals",addedEquipment:["V4 helmet chin strap -1","V4 helmet chin strap 1","V4 chin strap adjuster"]};
  doc.asset.generator="Alpine Ski Pro V4 compatible athlete model / surface and equipment candidate";
  const contract={sourceSHA256:digest,units:"metres",coordinateSystem:"glTF +Y up, -Z forward; game yaw 180 degrees",
    joints:doc.skins[0].joints.map((id)=>({name:doc.nodes[id].name,translation:doc.nodes[id].translation??[0,0,0],rotation:doc.nodes[id].rotation??[0,0,0,1]})),
    sockets:{skis:["LeftFoot","RightFoot"],poles:["LeftHand","RightHand"],helmet:"Head",cuffs:["Left cuff hinge","Right cuff hinge"]},
    dimensions:{skiLengthM:2.12,simulationRadiusM:36},lod:dest.includes("mobile")?"mobile":"full",bodyBounds:[doc.accessors[doc.meshes[0].primitives[0].attributes.POSITION].min,doc.accessors[doc.meshes[0].primitives[0].attributes.POSITION].max]};
  writeFileSync(dest.replace(/\.glb$/,".rig.json"),JSON.stringify(contract,null,2));
  const text=Buffer.from(JSON.stringify(doc),"utf8"),pad=(4-text.length%4)%4;
  const json=Buffer.concat([text,Buffer.alloc(pad,32)]);
  const header=Buffer.alloc(20),chunk=Buffer.alloc(8);
  header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);
  header.writeUInt32LE(28+json.length+bin.length,8);
  header.writeUInt32LE(json.length,12);header.writeUInt32LE(0x4e4f534a,16);
  chunk.writeUInt32LE(bin.length,0);chunk.writeUInt32LE(0x004e4942,4);
  writeFileSync(dest,Buffer.concat([header,json,chunk,bin]));
  console.log("ATHLETE_V4",dest,changed,maximum,digest,JSON.stringify(resourceCompaction));
}
for(const lod of ["mobile","full"])generate("public/assets/racer/athlete-"+lod+".glb","public/assets/racer/athlete-v4-"+lod+".glb");
