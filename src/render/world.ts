import { raceSpline } from "../game/race-spline";
import { gateWorld } from "../game/gate-frame";
import { appendAlpineTree, appendSnowSpruce, appendNaturalConifer } from "./alpine-tree-geometry";
import { addCortinaBackcountry } from "./cortina-backcountry";
import * as pc from "playcanvas";
import { formatTime } from "../game/race";
import { AlpineAssets } from "./alpine-assets";
import { terrainHeight, courseCenterX } from "../game/course";
import { activeVenetoTerrain } from "../game/veneto-terrain";
import { trainingLineX } from "../game/guide";
import { sampleSnowSurface } from "../game/surface";
import { snowTexel } from "./snow-texture";
import { ENVIRONMENT_PROFILES, winterSurface, forestEcology, limestoneTint, rockExposure, forestBatchDistance, forestHighDetail } from "./environment-profile";
import { graniteTexel } from "./studio-rock-texel";
import { gatePoleCanvas, gateBannerCanvas } from "./gate-textures";
import { gateFlagFlutter } from "../game/gates-visual";
import type { PoleState } from "../game/poles";
import { FlexiblePoleMesh } from "./flexible-pole";
import { RealisticSuperGGate } from "./realistic-gates";
import { SUPER_G_ROLLERS, superGSector } from "../game/superg";
import { WorldCupStartCompound } from "./worldcup-start-compound";
import { ALPINE_START_GATE } from "../game/start-gate";
import { addCortinaScenery } from "./cortina-scenery";
import { createCortinaAtmosphere } from "./cortina-atmosphere";
import { addCortinaCinematicDetails } from "./cortina-cinematic-detail";
import { addCortinaReferenceLandmarks } from "./cortina-reference-landmarks";
import { addCortinaSnowShoulders } from "./cortina-snow-banks";
import { createCortinaLightAccents } from "./cortina-light-accents";
import type { Course, Quality, Weather } from "../game/types";
import { material, meshEntity, shape, beam, rng, color } from "./geometry";
import { cortinaLightingMode, cortinaHorizonHex } from "./cortina-sky-profile";
import { measuredSun, mountainSunVisibility, terrainLightTint } from "./measured-light";
export class World {
  root = new pc.Entity("Alpine world");
  gateEntities: pc.Entity[] = [];
  realGateRigs: RealisticSuperGGate[] = [];
  /** Order follows PoleSimulation: 2 raced shafts and 2 partners per gate. */
  flexPoleMeshes: FlexiblePoleMesh[] = [];
  partnerPoleMeshes: FlexiblePoleMesh[] = [];
  startArch: pc.Entity | null = null;
  startWands: pc.Entity[] = [];
  startBooth: pc.Entity | null = null;
  worldCupStart: WorldCupStartCompound | null = null;
  trainingGuide: pc.Entity | null = null;
  resources: pc.Texture[] = [];
  materials: pc.StandardMaterial[] = [];
  timingSign: { canvas: HTMLCanvasElement; texture: pc.Texture } | null = null;
  timingLabel = "";
  snow: pc.StandardMaterial;
  red: pc.StandardMaterial;
  blue: pc.StandardMaterial;
  dark: pc.StandardMaterial;
  redPole: pc.StandardMaterial;
  bluePole: pc.StandardMaterial;
  redFlag: pc.StandardMaterial;
  blueFlag: pc.StandardMaterial;
  gateVisualTime = 0;
  private cortinaLightUpdate: ((z: number) => void) | null = null;
  private cortinaLightDiagnostics: (() => {
    total: number; active: number; shadows: number;
    closestDistanceM: number; spotlights: boolean;
  }) | null = null;
  private forestBatches: { coarse:pc.Entity; fine:pc.Entity; bounds:[number,number,number,number] }[]=[];
  private forestLastZ=Infinity;
  blueBorderDye = false;
  constructor(
    public app: pc.Application,
    public course: Course,
    public quality: Quality,
    public alpineAssets: AlpineAssets | null = null,
    public waitingRacerAsset: pc.Asset | null = null,
    public startCoachAsset: pc.Asset | null = null,
    public startStaticSkierAsset: pc.Asset | null = null,
  ) {
    app.root.addChild(this.root);
    this.snow = this.mat("Crystalline snow", "#e8f1f5", 0.03, 0.32);
    this.snow.diffuseVertexColor = true;
    this.snow.update();
    this.red = this.mat("Race vermilion", "#f65135");
    this.blue = this.mat("Race cobalt", "#1679d8");
    this.dark = this.mat("Graphite", "#152b3a", 0.3, 0.35);
    this.redPole = this.gateMaterial("red", false);
    this.bluePole = this.gateMaterial("blue", false);
    this.redFlag = this.gateMaterial("red", true);
    this.blueFlag = this.gateMaterial("blue", true);
    const photoSnow = this.alpineAssets?.applySnowMaterial(this.snow);
    const photoAlbedo = this.snow.diffuseMap, photoNormal = this.snow.normalMap;
    this.snowTexture();
    if (photoSnow && this.quality !== "low") {
      // A prepared race lane has fine combed ridges, not the coarse rubble
      // appearance of using the photographed snow albedo alone at this scale.
      this.snow.diffuseDetailMap = photoAlbedo;
      this.snow.diffuseDetailMode = pc.DETAILMODE_OVERLAY;
      this.snow.diffuseDetailMapTiling.set(.65, .65);
      this.snow.normalDetailMap = photoNormal;
      this.snow.normalDetailMapBumpiness = activeVenetoTerrain() ? .32 : .18;
      this.snow.normalDetailMapTiling.set(1.5, 1.5);
      this.snow.update();
    }
    // Low keeps the groomed PBR maps and direct lights, but avoids the extra
    // detail/IBL samples on snow, which covers most pixels during a race.
    this.snow.useSkybox = this.quality !== "low";
    this.snow.update();
    this.terrain();
    if(activeVenetoTerrain()) {
      // No synthetic cliffs, floating ridge groups, or schematic landmarks.
      // Keep race objects on the real surface until surveyed placements exist.
      this.buildTrainingGuide();
      this.forest();
      const atmosphere=createCortinaAtmosphere(this.app,this.root,this.course,this.quality);
      this.materials.push(...atmosphere.materials);
    this.resources.push(...atmosphere.textures);
      this.cortinaLightUpdate=atmosphere.update;
      this.cortinaLightDiagnostics=atmosphere.getDiagnostics;
      this.gates();
      this.superGBlueDye();
      this.fences();
      this.finishArena();
      this.alpineAssets?.populate(this.root,this.course,this.quality);
      return;
    }
    const shoulderSnow = addCortinaSnowShoulders(
      this.app, this.root, this.course, this.quality,
    );
    this.alpineAssets?.applySnowMaterial(shoulderSnow);
    shoulderSnow.useSkybox = this.quality !== "low";
    shoulderSnow.update();
    this.materials.push(shoulderSnow);
    addCortinaBackcountry(this.app, this.root, this.course, this.quality, shoulderSnow);
    // The active Super-G is Cortina Olympia delle Tofane, not Glacier Express.
    // Snow, blue-dye and pole collision meshes keep their own unchanged code.
    const nearCortina = addCortinaScenery(
      this.app, this.root, this.course, this.quality,
    );
    this.materials.push(...nearCortina);
    // The Schuss walls must carry actual PBR albedo, normal and roughness,
    // even in Low. Flat untextured polygons overwhelmed the old screenshots.
    const schussLimestone = nearCortina.find(m =>
      m.name === "Cortina pale stratified dolomite");
    if (schussLimestone && !this.alpineAssets?.applyRockMaterial(schussLimestone))
      this.studioRockPbr(schussLimestone);
    this.buildTrainingGuide();
    // Legacy smooth high mountains made giant flat polygon walls that obscured
    // the Schuss in screenshots. The new fractured ridge groups below replace
    // them, with a natural multi-summit skyline and no extra draw call here.
    this.forest();
    // Three-dimensional Tofane peaks, dark conifers, realistic red A-nets and grooming.
    const cinematic = addCortinaCinematicDetails(
      this.app, this.root, this.course, this.quality,
    );
    this.materials.push(...cinematic.materials);
    this.resources.push(...cinematic.textures);
    // 2026 photo references: Schuss limestone, spruce, leafless larch, talus.
    // Visual-only: terrain physics, 34 gates and timed race are unchanged.
    this.materials.push(...addCortinaReferenceLandmarks(
      this.app, this.root, this.course, this.quality,
    ));
    for (const m of this.materials) {
      if (m.name === "Tofane continuous fractured limestone ridges" ||
          m.name === "Cortina 2026 limestone fracture faces")
        this.alpineAssets?.applyRockMaterial(m);
    }
    // Original warm sunset, 15 LED floodlight towers and nearby light pools.
    const atmosphere = createCortinaAtmosphere(
      this.app, this.root, this.course, this.quality,
    );
    this.materials.push(...atmosphere.materials);
    this.resources.push(...atmosphere.textures);
    this.cortinaLightUpdate = atmosphere.update;
    this.cortinaLightDiagnostics = atmosphere.getDiagnostics;
    const highlights = createCortinaLightAccents(
      this.app, this.root, this.course, this.quality,
    );
    this.materials.push(...highlights.materials);
    this.resources.push(...highlights.textures);
    // Cortina replaces the old Glacier Express rock scenery (no duplicates).
    this.gates();
    if (this.course.id === "SG") {
      this.superGMarkers();
      this.superGBlueDye();
    }
    this.fences();
    this.buildings();
    this.finishArena();
    // The Cortina Duca d\'Aosta lift is generated outside the piste by addCortinaScenery().
    this.alpineAssets?.populate(this.root, this.course, this.quality);
  }
  mat(name: string, hex: string, metal = 0, gloss = 0.25) {
    const m = material(name, hex, metal, gloss);
    this.materials.push(m);
    return m;
  }
  gateMaterial(tone: "red" | "blue", flag: boolean) {
    const source = flag ? gateBannerCanvas(tone) : gatePoleCanvas(tone);
    const tex = new pc.Texture(this.app.graphicsDevice, {
      name: `Original ${tone} ${flag ? "race textile" : "slalom fibreglass"}`,
      mipmaps: true,
    });
    tex.setSource(source);
    tex.anisotropy = 4;
    this.resources.push(tex);
    const m = this.mat(`Competition ${tone} ${flag ? "cloth flag" : "pole"}`,
      "#ffffff", flag ? 0.0 : 0.08, flag ? 0.18 : 0.48);
    m.diffuseMap = tex;
    m.cull = pc.CULLFACE_NONE;
    m.update();
    return m;
  }
  snowTexture() {
    // CPU-generated PBR maps are created once at level load, not every frame.
    // They provide soft grooming ridges, micro-normal sparkle and varying
    // roughness with no external assets or extra draw calls.
    const size = ENVIRONMENT_PROFILES[this.quality].snowSize;
    const albedo = document.createElement("canvas");
    const normal = document.createElement("canvas");
    const rough = document.createElement("canvas");
    for (const canvas of [albedo, normal, rough])
      canvas.width = canvas.height = size;
    const ac = albedo.getContext("2d")!;
    const nc = normal.getContext("2d")!;
    const rc = rough.getContext("2d")!;
    const ai = ac.createImageData(size, size);
    const ni = nc.createImageData(size, size);
    const ri = rc.createImageData(size, size);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const texel = snowTexel(x * 512 / size, y * 512 / size);
        const [r, g, b] = texel.diffuse;
        const [nx, ny, nz] = texel.normal;
        ai.data.set([r, g, b, 255], i);
        ni.data.set([nx, ny, nz, 255], i);
        ri.data.set([texel.roughness, texel.roughness, texel.roughness, 255], i);
      }
    ac.putImageData(ai, 0, 0);
    nc.putImageData(ni, 0, 0);
    rc.putImageData(ri, 0, 0);
    const tex = (canvas: HTMLCanvasElement, name: string) => {
      const texture = new pc.Texture(this.app.graphicsDevice, {
        name,
        mipmaps: true,
      });
      texture.setSource(canvas);
      texture.addressU = texture.addressV = pc.ADDRESS_REPEAT;
      texture.anisotropy = ENVIRONMENT_PROFILES[this.quality].anisotropy;
      this.resources.push(texture);
      return texture;
    };
    this.snow.diffuseMap = tex(albedo, "Soft groomed snow albedo");
    this.snow.normalMap = tex(normal, "Fine grain snow normals");
    this.snow.glossMap = tex(rough, "Compacted snow PBR roughness");
    this.snow.glossMapChannel = "r";
    this.snow.glossInvert = true;
    this.snow.gloss = 1;
    this.snow.bumpiness = activeVenetoTerrain() ? 0.52 : 0.32;
    this.snow.update();
  }
  terrain() {
    const measured=activeVenetoTerrain();
    if(measured) {
      // Same native triangles, distinct snow and exposed limestone materials.
      // Vertex colours MUST be present when diffuseVertexColor is enabled.
      const rock=this.mat("Veneto exposed limestone PBR","#b9aa97",0,.18);
      rock.diffuseVertexColor=true;
      if(!this.alpineAssets?.applyRockMaterial(rock)) this.studioRockPbr(rock);
      rock.update();
      const powder=this.mat("Veneto windblown powder PBR","#f1f5f7",0,.14);
      powder.diffuseVertexColor=true;
      this.alpineAssets?.applySnowMaterial(powder);
      powder.bumpiness=.24;
      powder.useSkybox=this.quality!=="low";
      powder.update();
      const ice=this.mat("Veneto polished race ice PBR","#dcebf5",0,.76);
      ice.diffuseVertexColor=true;
      ice.normalMap=this.snow.normalMap;
      ice.bumpiness=.085;
      ice.useSkybox=this.quality!=="low";
      ice.update();
      // Preserve native 5 m geometry and refine distant mountains on high quality.
      const farStep={low:9,medium:6,high:5,ultra:4}[this.quality];
      const sun=measuredSun(cortinaLightingMode(window.location.search,true));
      // Cache shared edge vertices so adjacent chunks use identical shadows.
      const shadowCache=new Map<string,readonly [number,number,number]>();
      for(const chunk of measured.chunks(64,farStep)) {
        const colors:number[]=[], rockColors:number[]=[], snowIndices:number[]=[],rockIndices:number[]=[];
        const exposure:number[]=[], surfaceNormals:number[]=[], edges:number[]=[], iceField:number[]=[];
        const powderIndices:number[]=[],iceIndices:number[]=[];
        for(let i=0;i<chunk.positions.length;i+=3) {
          const [x,y,z]=chunk.positions.slice(i,i+3);
          const edge=Math.abs(x-measured.center(z))-this.course.width/2;
          const dx=(measured.height(x+5,z)-measured.height(x-5,z))/10;
          const dz=(measured.height(x,z+5)-measured.height(x,z-5))/10;
          const slope=Math.hypot(dx,dz);
          const length=Math.hypot(dx,1,dz);
          // Continuous heightfield normals across materials and chunk edges.
          surfaceNormals.push(-dx/length,1/length,-dz/length);
          const broad=.5+.5*Math.sin(x*.027+z*.018)*Math.cos(x*.019-z*.031);
          const n=.5+.5*Math.sin(x*.17+z*.09)*Math.cos(x*.07-z*.13);
          const off=Math.max(0,Math.min(1,edge/24));
          const icy=sampleSnowSurface(x,z,this.course).ice*(1-off);
          edges.push(edge); iceField.push(icy);
          const shade=.98-off*(.09+.13*broad)+n*.045;
          // Natural green-grey distant woodland tint; the racing lane and
          // its immediate shoulder remain groomed white snow.
          const elevation=y+measured.meta.startElevation;
          const treeBand=Math.max(0,Math.min(1,(2250-elevation)/260));
          const stand=.5+.24*Math.sin(x*.021+z*.017)+.26*Math.cos(x*.013-z*.025);
          const woodland=Math.max(0,Math.min(1,(edge-100)/120))*treeBand*
            Math.max(0,Math.min(1,(.94-slope)/.36))*
            Math.max(0,Math.min(1,(stand-.18)*1.55));
          const snowR=shade-icy*.085-off*.025,snowG=shade-icy*.035,snowB=Math.min(1,shade+.012);
          const shadowKey=x.toFixed(3)+":"+z.toFixed(3);
          let tint=shadowCache.get(shadowKey);
          if(!tint){
            tint=terrainLightTint(mountainSunVisibility(measured,x,y,z,sun));
            shadowCache.set(shadowKey,tint);
          }
          const snow=[snowR*(1-woodland)+.28*woodland,
            snowG*(1-woodland)+.35*woodland,snowB*(1-woodland)+.30*woodland];
          const stone=limestoneTint(x,y,z,broad,n);
          const bare=rockExposure(edge,slope,y,n);
          // Both material batches share a soft snow/stone colour transition.
          // Keep the piste pristine; reduce visible triangular colour islands.
          for(let channel=0;channel<3;channel++){
            colors.push((snow[channel]*(1-bare*.30)+stone[channel]*bare*.30)*tint[channel]);
            rockColors.push((snow[channel]*(1-bare)+stone[channel]*bare)*tint[channel]);
          }
          colors.push(1); rockColors.push(1);
          exposure.push(bare>.5?1:0);
        }
        for(let i=0;i<chunk.indices.length;i+=3) {
          const a=chunk.indices[i],b=chunk.indices[i+1],c=chunk.indices[i+2];
          const kind=winterSurface((edges[a]+edges[b]+edges[c])/3,(iceField[a]+iceField[b]+iceField[c])/3,exposure[a]+exposure[b]+exposure[c]);
          const target=kind==="rock"?rockIndices:kind==="ice"&&chunk.native&&(this.quality==="high"||this.quality==="ultra")?iceIndices:kind==="powder"?powderIndices:snowIndices;
          target.push(a,b,c);
        }
        for(const [name,indices,mat,col] of [
          [chunk.native?"Veneto native LiDAR terrain":"Veneto distant snow mountains",snowIndices,this.snow,colors],
          [chunk.native?"Veneto measured limestone":"Veneto distant limestone",rockIndices,rock,rockColors],
          [chunk.native?"Veneto native powder":"Veneto distant snow mountains",powderIndices,powder,colors],
          ["Veneto race ice",iceIndices,ice,colors],
        ] as const) {
          if(!indices.length) continue;
          // Compact material submeshes to avoid degenerate normals/tangents
          // from unused vertices, retaining shared surface normals.
          const remap=new Map<number,number>();
          const p:number[]=[], normals:number[]=[], uv:number[]=[], rgba:number[]=[], triangles:number[]=[];
          for(const old of indices) {
            let v=remap.get(old);
            if(v===undefined) {
              v=p.length/3; remap.set(old,v);
              p.push(chunk.positions[old*3],chunk.positions[old*3+1],chunk.positions[old*3+2]);
              normals.push(surfaceNormals[old*3],surfaceNormals[old*3+1],surfaceNormals[old*3+2]);
              // Tilt rock UVs with elevation to reduce stretched vertical cliffs.
              const yy=chunk.positions[old*3+1];
              if(mat===rock) uv.push(chunk.uvs[old*2]*.55+yy*.16,chunk.uvs[old*2+1]*.55+yy*.21);
              else uv.push(chunk.uvs[old*2],chunk.uvs[old*2+1]);
              rgba.push(col[old*4],col[old*4+1],col[old*4+2],col[old*4+3]);
            }
            triangles.push(v);
          }
          const mesh=new pc.Mesh(this.app.graphicsDevice);
          mesh.setPositions(p); mesh.setNormals(normals); mesh.setUvs(0,uv);
          mesh.setColors(rgba); mesh.setIndices(triangles);
          mesh.setVertexStream(pc.SEMANTIC_TANGENT,pc.calculateTangents(p,normals,uv,triangles),4);
          mesh.update(pc.PRIMITIVE_TRIANGLES);
          const entity=new pc.Entity(name);
          entity.addComponent("render",{meshInstances:[new pc.MeshInstance(mesh,mat)]});
          this.root.addChild(entity);
          entity.render!.receiveShadows=true;
          entity.render!.castShadows=false;
        }
      }
      return;
    }
    const p: number[] = [],
      ind: number[] = [],
      col: number[] = [],
      uv: number[] = [];
    const nx = 104,
      nz = Math.ceil((this.course.length + 240) / 5),
      width = 440;
    for (let j = 0; j <= nz; j++) {
      const z = -100 + (j * (this.course.length + 240)) / nz;
      for (let i = 0; i <= nx; i++) {
        const x = courseCenterX(z, this.course) + (i / nx - 0.5) * width;
        const h = terrainHeight(x, z, this.course);
        p.push(x, h, z);
        uv.push(x / 2, z / 3);
        // Edge weathering must follow the actual winding race corridor.
        // The older shading field remained at x=0 while the Super-G swung
        // almost 25m to each side, making groomed/powder borders misalign.
        const localX = x - courseCenterX(z, this.course);
        const edge = Math.min(
          1,
          Math.max(0, (Math.abs(localX) - this.course.width / 2) / 20),
        );
        // More exposed blue ice above the tree line and cooler hardpack in
        // the rocky canyon, without changing friction or course geometry.
        const region = this.course.id === "SG" ? superGSector(z) : "spruce";
        const glacierTint = region === "glacier" ? 0.038 : 0;
        const canyonTint = region === "canyon" ? 0.016 : 0;
        const n =
          Math.sin(x * 1.2 + z * 0.38) * Math.sin(z * 0.63 + x * 0.2) * 0.018;
        // Broad, subtle blue-grey compressed patches match the grip field.
        const icy = sampleSnowSurface(x, z, this.course).ice;
        col.push(
          1 - edge * 0.11 + n - icy * 0.075 - glacierTint - canyonTint,
          1 - edge * 0.075 + n - icy * 0.036 - canyonTint * 0.55,
          1 - edge * 0.04 + n - icy * 0.012 + glacierTint * 0.25,
          1,
        );
      }
    }
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i,
          b = a + nx + 1;
        ind.push(a, b, a + 1, a + 1, b, b + 1);
      }
    const pisteMesh = meshEntity(
      this.app.graphicsDevice,
      this.root,
      "Continuous piste terrain",
      p,
      ind,
      this.snow,
      col,
      uv,
    );
    // Boots, body and course objects must anchor visibly into the piste.
    // Shadows are sampled by the continuous terrain, with no second
    // collision surface or geometry duplicate.
    pisteMesh.render!.receiveShadows = true;
    // Fine piste strips follow the exact ground surface and make corduroy readable at close range.
  }
  buildTrainingGuide() {
    // Optional dotted racing-line preview: like the supplied CarveMania
    // comparison video, this indicates the OPEN path BETWEEN flag pairs.
    // Never feeds into steering, physics, or scoring (visual aid only).
    const positions: number[] = [];
    const indices: number[] = [];
    for (let z = 3; z < this.course.length; z += 3.5) {
      const z1 = Math.min(this.course.length, z + 1.70);
      const x0 = trainingLineX(this.course, z);
      const x1 = trainingLineX(this.course, z1);
      const y0 = terrainHeight(x0, z, this.course) + 0.036;
      const y1 = terrainHeight(x1, z1, this.course) + 0.036;
      const width = 0.11;
      const n = positions.length / 3;
      positions.push(
        x0 - width, y0, z, x0 + width, y0, z,
        x1 - width, y1, z1, x1 + width, y1, z1,
      );
      indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
    }
    const mat = this.mat("Optional dotted race trajectory", "#4595d8", 0.03, 0.28);
    mat.opacity = 0.48;
    mat.blendType = pc.BLEND_NORMAL;
    mat.depthWrite = false;
    mat.cull = pc.CULLFACE_NONE;
    mat.update();
    this.trainingGuide = meshEntity(
      this.app.graphicsDevice, this.root,
      "Optional race line: passes between open red and blue flag pairs",
      positions, indices, mat,
    );
    this.trainingGuide.render!.castShadows = false;
    this.trainingGuide.enabled = false;
  }
  mountains() {
    const mat = this.mat("Snow and granite massif", "#eef3f6");
    mat.diffuseVertexColor = true;
    mat.update();
    const random = rng(722);
    const granite = this.mat("Exposed granite cliffs", "#48565e", 0.05, 0.2);
    for (let side = -1; side <= 1; side += 2) {
      const p: number[] = [],
        idx: number[] = [],
        cols: number[] = [];
      const rockIndices: number[] = [];
      const n = 72,
        m = 64;
      for (let j = 0; j <= m; j++)
        for (let i = 0; i <= n; i++) {
          const z = -500 + (j * (this.course.length + 1300)) / m,
            x = courseCenterX(z, this.course) + side * (120 + i * 19);
          const base = terrainHeight(courseCenterX(z, this.course) +
            side * 120, z, this.course);
          const envelope = Math.sin(Math.min(1, i / n) * Math.PI) * 265;
          const ridges =
            Math.abs(Math.sin(z * 0.0048 + x * 0.009)) +
            Math.abs(Math.sin(z * 0.011 - x * 0.006)) * 0.36;
          const noise =
            ((random() - 0.5) * 45 +
              Math.sin(x * 0.087 + z * 0.041) * 15 +
              Math.sin(z * 0.109 - x * 0.07) * 8) *
            Math.sin((i / n) * Math.PI);
          const y = base + envelope * ridges + noise;
          p.push(x, y, z);
          const rock = Math.max(
            0,
            Math.sin(x * 0.04 + z * 0.013) * Math.sin(z * 0.023 + x * 0.03),
          );
          const shade = 0.98 - rock * 0.48;
          cols.push(shade * 0.96, shade, Math.min(1, shade * 1.04), 1);
        }
      for (let j = 0; j < m; j++)
        for (let i = 0; i < n; i++) {
          const a = j * (n + 1) + i,
            b = a + n + 1;
          const slopeX = Math.abs(p[(a + 1) * 3 + 1] - p[a * 3 + 1]) / 19;
          const slopeZ =
            Math.abs(p[b * 3 + 1] - p[a * 3 + 1]) /
            ((this.course.length + 1300) / m);
          const target =
            i > 5 && (slopeX > 1.05 || slopeZ > 0.9) ? rockIndices : idx;
          if (side > 0) target.push(a, b, a + 1, a + 1, b, b + 1);
          else target.push(a, a + 1, b, a + 1, b + 1, b);
        }
      meshEntity(
        this.app.graphicsDevice,
        this.root,
        "Alpine massif",
        p,
        idx,
        mat,
        cols,
      );
      if (rockIndices.length)
        meshEntity(
          this.app.graphicsDevice,
          this.root,
          "Rock outcrops",
          p,
          rockIndices,
          granite,
        );
    }
  }
  forest() {
    const measured=activeVenetoTerrain();
    if(measured) {
      // Grounded, irregular stands: dense lower forests, a thinning tree line
      // and exposed upper slopes. Use native triangles for every trunk base.
      const random=rng(406),mat=this.mat("Snow-laden spruce","#ffffff");
      mat.diffuseVertexColor=true;mat.update();
      const nearDetail=ENVIRONMENT_PROFILES[this.quality].treeDetail;
      const spacing={low:10,medium:8,high:7,ultra:6.5}[this.quality];
      const farSpacing={low:32,medium:26,high:22,ultra:18}[this.quality];
      const reach=ENVIRONMENT_PROFILES[this.quality].forestReach;
      for(let station=-60;station<this.course.length+100;station+=120){
        for(const side of [-1,1]) for(const band of [0,1]) {
          const coarse={p:[] as number[],i:[] as number[],colors:[] as number[]};
          const fine={p:[] as number[],i:[] as number[],colors:[] as number[]};
          const bounds:[number,number,number,number]=[Infinity,Infinity,-Infinity,-Infinity];
          const nearLimit=this.course.width/2+130;
          for(let offset=band===0?this.course.width/2+7:nearLimit;offset<(band===0?nearLimit:reach);){
            const near=offset<this.course.width/2+130;
            const step=near?spacing:farSpacing;
            for(let zz=station;zz<station+120;zz+=step){
              const z=zz+(random()-.5)*step*.8;
              const x=courseCenterX(z,this.course)+side*(offset+(random()-.5)*step*.8);
              if(z< -60||z>this.course.length+100||!measured.contains(x,z))continue;
              if(Math.abs(x-courseCenterX(z,this.course))<this.course.width/2+4)continue;
              // Clear the race start/finish compounds, and avoid far LOD
              // floating trees by restricting to the native raster window.
              if((z<30||z>this.course.length-55)&&Math.abs(x-courseCenterX(z,this.course))<90)continue;
              const y=measured.height(x,z);
              const [east,north]=measured.unproject(x,z);
              const m=measured.meta;
              const u=(east-m.east)/5,v=(m.north-north)/5;
              if(m.nativeWindow&&(u<m.nativeWindow[0]+1||u>m.nativeWindow[2]-1||v<m.nativeWindow[1]+1||v>m.nativeWindow[3]-1))continue;
              const slope=Math.hypot((measured.height(x+3,z)-measured.height(x-3,z))/6,
                (measured.height(x,z+3)-measured.height(x,z-3))/6);
              if(slope>.92)continue;
              const elevation=y+m.startElevation;
              const patch=.52+.26*Math.sin(x*.038+z*.017)+.22*Math.cos(x*.023-z*.031);
              const eco=forestEcology(elevation,slope,patch);
              if(random()>eco.density)continue;
              const species=random();
              const larch=species<eco.larch, pine=!larch&&species<eco.larch+eco.pine;
              const height=(7+random()*12)*(.62+.38*eco.treeline)*(pine?.72:1);
              const seed=Math.floor(random()*4294967296);
              // Independent geometry seeds keep placements stable when detail changes.
              appendSnowSpruce(coarse,x,y-.20,z,height,rng(seed),1,larch,pine);
              if(band===0&&this.quality!=="low"){
                appendNaturalConifer(fine,x,y-.20,z,height,rng(seed),Math.max(3,nearDetail),larch,pine);
                bounds[0]=Math.min(bounds[0],x-5);bounds[1]=Math.min(bounds[1],z-5);
                bounds[2]=Math.max(bounds[2],x+5);bounds[3]=Math.max(bounds[3],z+5);
              }
            }
            offset+=step;
          }
          if(coarse.i.length){
            const tree=meshEntity(this.app.graphicsDevice,this.root,
              "Batched spruce forest",coarse.p,coarse.i,mat,coarse.colors);
            tree.render!.castShadows=false;
            if(fine.i.length){
              const nearTree=meshEntity(this.app.graphicsDevice,this.root,
                "Foreground natural conifers",fine.p,fine.i,mat,fine.colors);
              nearTree.enabled=false;
              nearTree.render!.castShadows=this.quality==="high"||this.quality==="ultra";
              this.forestBatches.push({coarse:tree,fine:nearTree,bounds});
            }
          }
        }
      }
      this.updateForestLod(0);
      return;
    }
    const random = rng(406);
    const p: number[] = [],
      idx: number[] = [],
      cols: number[] = [];
    const mat = this.mat("Snow-laden spruce", "#ffffff");
    mat.diffuseVertexColor = true;
    mat.update();
    const count = (activeVenetoTerrain()?{low:420,medium:720,high:1100,ultra:1800}:{low:130,medium:250,high:380,ultra:600})[this.quality];
    for (let t = 0; t < count; t++) {
      const z = -50 + random() * (this.course.length + 140);
      const measured=activeVenetoTerrain();
      const section = this.course.id === "SG" ? superGSector(measured?z*2105/this.course.length:z) : "spruce";
      // Evergreen woodland, exposed glacier, then steeper mixed forest.
      // The tree mesh stays fully batched and changes NO draw calls.
      const density = section === "glacier" ? 0.18 :
        section === "canyon" ? 0.58 : section === "finish" ? 0.38 : 1;
      if (random() > density) continue;
      const x = courseCenterX(z, this.course) +
        (t % 2 ? 1 : -1) * (this.course.width / 2 +
          (this.alpineAssets?.has("fir") ? 39 : 6) + random() * (measured?180:75));
      if(measured && (!measured.contains(x,z) || Math.hypot(
        (measured.height(x+3,z)-measured.height(x-3,z))/6,
        (measured.height(x,z+3)-measured.height(x,z-3))/6)>1.05)) continue;
      const y = terrainHeight(x, z, this.course);
      const h = (section === "glacier" ? 3 : 4) +
        random() * (section === "canyon" ? 12 : 8);
      appendAlpineTree({p, i: idx, colors: cols}, x, y, z, h, random,
        this.quality === "low" ? 2 : 4, t % 9 === 0);
    }
    const e = meshEntity(
      this.app.graphicsDevice,
      this.root,
      "Batched spruce forest",
      p,
      idx,
      mat,
      cols,
    );
    e.render!.castShadows = this.quality !== "low";
  }

  /** Area-specific, fully batched rock geometry. Unlike repetitive cones,
   * every sector has separate density, silhouettes, exposed granite and
   * frost colour, with the glacier intentionally almost treeless. */
  /** The Studio Kit granite/slate recipe is applied only to newly
   * generated near-piste rock faces. Shared texture triplet, one batched
   * material and real UV/tangents; no new draw call per individual boulder. */
  studioRockPbr(material: pc.StandardMaterial) {
    const size = this.quality === "low" ? 128 : 256;
    const canvases = Array.from({length:3}, () => {
      const c = document.createElement("canvas");
      c.width = c.height = size;
      return c;
    });
    const pixels = canvases.map(c => c.getContext("2d")!.createImageData(size,size));
    for(let y=0;y<size;y++)
      for(let x=0;x<size;x++) {
        const t=graniteTexel(x,y), i=(y*size+x)*4;
        const vectors=[t.diffuse,t.normal,
          [t.roughness,t.roughness,t.roughness]] as const;
        for(let k=0;k<3;k++) {
          const data=pixels[k].data;
          data[i]=vectors[k][0];data[i+1]=vectors[k][1];
          data[i+2]=vectors[k][2];data[i+3]=255;
        }
      }
    canvases.forEach((canvas,i)=>
      canvas.getContext("2d")!.putImageData(pixels[i],0,0));
    const tex=(c: HTMLCanvasElement,name:string)=>{
      const t=new pc.Texture(this.app.graphicsDevice,{name,mipmaps:true});
      t.setSource(c);
      t.addressU=t.addressV=pc.ADDRESS_REPEAT;
      t.anisotropy=4;
      this.resources.push(t);
      return t;
    };
    material.diffuseMap=tex(canvases[0],"Studio Kit original granite albedo");
    material.normalMap=tex(canvases[1],"Studio Kit original granite normal");
    material.glossMap=tex(canvases[2],"Studio Kit original granite roughness");
    material.glossMapChannel="r";
    material.glossInvert=true;
    material.gloss=1;
    material.bumpiness=.34;
    material.update();
  }

  superGScenery() {
    const random = rng(17122026);
    const vertices: number[] = [], indices: number[] = [],
      colors: number[] = [], uv: number[] = [];
    const count = {
      low: 88, medium: 155, high: 260, ultra: 370,
    }[this.quality];
    const addRock = (x: number, z: number, radius: number, altitude: number,
      tint: number) => {
      const n = vertices.length / 3;
      const y = terrainHeight(x, z, this.course);
      const sides = 7;
      vertices.push(x, y + altitude, z);
      colors.push(tint * 0.78, tint * 0.86, tint * 0.91, 1);
      uv.push(.5,.5);
      const rotation = random() * Math.PI * 2;
      for (let k = 0; k < sides; k++) {
        const a = k * Math.PI * 2 / sides;
        const rough = 0.7 + random() * 0.6;
        vertices.push(x + Math.cos(a) * radius * rough,
          y + (random() - 0.35) * radius * 0.4,
          z + Math.sin(a) * radius * rough);
        const shade = tint * (0.5 + random() * 0.37);
        colors.push(shade * 0.79, shade * 0.86, shade * 0.91, 1);
        uv.push(.5 + .47 * Math.cos(a + rotation),
          .5 + .47 * Math.sin(a + rotation));
      }
      for(let k=0;k<sides;k++)
        indices.push(n, n + 1 + k, n + 1 + ((k + 1) % sides));
    };
    for (let i = 0; i < count; i++) {
      const z = 90 + random() * (this.course.length - 140);
      const sector = superGSector(z);
      const side = i % 2 ? 1 : -1;
      const shoulder = this.course.width / 2;
      const distance = shoulder + 8 + random() *
        (sector === "glacier" ? 66 : 48);
      const x = courseCenterX(z, this.course) + side * distance;
      const radius = (sector === "glacier" ? 3.8 :
        sector === "canyon" ? 3 : 1.8) * (0.6 + random() * 1.1);
      const height = radius * (sector === "glacier" ? 2.3 : 1.3);
      addRock(x, z, radius, height,
        sector === "glacier" ? 0.79 : sector === "canyon" ? 0.63 : 0.76);
    }
    const granite = this.mat("Batched rock faces and glacier moraine", "#ffffff");
    granite.diffuseVertexColor = true;
    this.studioRockPbr(granite);
    const mesh = meshEntity(this.app.graphicsDevice, this.root,
      "Terrain sector granite and moraine", vertices, indices, granite, colors, uv);
    mesh.render!.castShadows = this.quality !== "low";
    const signs: { z: number; text: string; tone: string }[] = [
      { z: 400, text: "DUCA D AOSTA", tone: "#245b49" },
      { z: 850, text: "GRAN CURVONE", tone: "#477a99" },
      { z: 1260, text: "SCARPADON", tone: "#465968" },
      { z: 1725, text: "PALE DI RUMERLO", tone: "#b52937" },
    ];
    for (const signInfo of signs) {
      const z = signInfo.z;
      const x = courseCenterX(z, this.course) +
        this.course.width / 2 + 3.6;
      const base = terrainHeight(x, z, this.course);
      const panel = this.sign(signInfo.text, 5.3, 0.7, signInfo.tone);
      shape(this.root, "box", "Super-G sector sign",
        [x, base + 2.3, z], [5.3, 0.76, 0.16], panel.m);
      shape(this.root, "cylinder", "Sector sign support",
        [x, base + 1.0, z], [0.075, 2.0, 0.075], this.dark);
    }
  }

  /** Thin shaped fabric between the pair of speed-gate poles.
   * Mild crown sag and the central crease reproduce the supplied reference.
   * The gate hinge and deterministic impact handling stay unchanged. */
  fabricFlag(parent: pc.Entity, side: number, textile: pc.StandardMaterial) {
    const p: number[] = [], uv: number[] = [], idx: number[] = [];
    const nx = 16, ny = 8, width = 1.03, height = 0.63;
    for (let y = 0; y <= ny; y++)
      for (let x = 0; x <= nx; x++) {
        const u = x / nx, v = y / ny;
        const sag = 0.037 * Math.sin(Math.PI * u) * (0.65 + 0.35 * v);
        const centreCrease = 0.027 * Math.exp(-Math.pow((u - 0.5) * 9, 2)) *
          Math.sin(v * Math.PI);
        const billow = 0.039 * Math.sin(Math.PI * u) *
          Math.sin(v * Math.PI) +
          0.012 * Math.sin(u * Math.PI * 4 + v * Math.PI);
        p.push(side * width * u,
          1.13 + height * v - sag, -0.08 + billow + centreCrease);
        uv.push(u, 1 - v);
      }
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const a = y * (nx + 1) + x, b = a + nx + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    const flag = meshEntity(this.app.graphicsDevice, parent,
      "Gate textile flag", p, idx, textile, undefined, uv);
    flag.render!.castShadows = false;
    return flag;
  }

  /** The V2 physically deformable gate rig, while preserving legacyGates() for rollback. */
  gates() {
    for (const gate of this.course.gates) {
      const red = gate.id % 2 === 0;
      const rig = new RealisticSuperGGate(
        this.app.graphicsDevice, this.root, this.course, gate,
        red ? this.redPole : this.bluePole,
        red ? this.redFlag : this.blueFlag,
        this.dark, this.quality,
      );
      this.realGateRigs.push(rig);
      this.gateEntities.push(rig.entity);
    }
    if (this.course.id === "SG") this.superGStartBooth();
    this.arch(this.course.length, "ARRIVÉE", true);
  }

  /** Kept unchanged for fallback/testing; not called in the new version. */
  legacyGates() {
    const clips = this.mat("Speed gate metal fasteners", "#9aaab5", 0.55, 0.48);
    for (const g of this.course.gates) {
      const parent = new pc.Entity(`Gate ${g.id + 1}`);
      this.root.addChild(parent);
      const m = g.id % 2 === 0 ? this.redPole : this.bluePole;
      const textile = g.id % 2 === 0 ? this.redFlag : this.blueFlag;
      for (const side of [-1, 1]) {
        const x = g.x + (side * g.width) / 2,
          h = terrainHeight(x, g.z, this.course);
        const pivot = new pc.Entity("Pole hinge");
        pivot.setLocalPosition(x, h, g.z);
        parent.addChild(pivot);
        // Supplied flexible-pole pack: real 12-20 ring bending mesh.
        // Existing collision position, gate position and 120 Hz physics stay.
        const shaft = new FlexiblePoleMesh(
          this.app.graphicsDevice, pivot, m, this.quality !== "low",
        );
        this.flexPoleMeshes.push(shaft);
        const boot = shape(pivot, "cylinder", "Rubber flex joint",
          [0, 0.095, 0], [0.085, 0.19, 0.085], this.dark);
        boot.render!.castShadows = false;
        const tip = new pc.Entity("Pole elastic upper section");
        tip.setLocalPosition(0, 1.98, 0);
        pivot.addChild(tip);
        const tipCap = shape(tip, "sphere", "Fibreglass protective end cap",
          [0, 0, 0], [0.046, 0.048, 0.046], m);
        tipCap.render!.castShadows = false;
        // SL retains its real-world flexible bare poles. GS/SG/DH get short
        // textured fabric panels tethered to their spring hinges; the cloth
        // moves with a hit rather than remaining frozen in world space.
        {
          // A speed-race gate is two separate pole pairs (4 poles total).
          // Each 0.75 x 0.50 m textile panel spans its own pair, outside
          // the ski crossing corridor; FIS-style, not FIS-homologated.
          const partner = new pc.Entity("Second pole of flag pair");
          partner.setLocalPosition(side * 1.03, 0, -0.08);
          pivot.addChild(partner);
          const partnerShaft = new FlexiblePoleMesh(
            this.app.graphicsDevice, partner, m, this.quality !== "low",
          );
          this.partnerPoleMeshes.push(partnerShaft);
          // Two small straps per shaft; one flag still spans each pole pair.
          for (const offset of [0, side * 1.03])
            for (const y of [1.17, 1.69]) {
              const strap = shape(pivot, "box", "Fabric pole strap",
                [offset, y, -0.077], [0.082, 0.08, 0.076], clips);
              strap.render!.castShadows = false;
            }
          this.fabricFlag(pivot, side, textile);
        }
      }
      this.gateEntities.push(parent);
    }
    if (this.course.id === "SG") this.superGStartBooth();

    this.arch(this.course.length, "ARRIVÉE", true);
  }

  /**
   * Original TV World Cup start compound replaces the old tiny cabin.
   * Waiting racers, officials, two live timing boards and ENG camera
   * tripods render here; ski physics and the single wand remain unchanged.
   */
  superGStartBooth() {
    const production = new WorldCupStartCompound(
      this.app, this.root, this.course, this.quality,
      this.waitingRacerAsset,this.startCoachAsset,this.startStaticSkierAsset,
    );
    this.worldCupStart = production;
    this.startBooth = production.root;
    this.startWands.push(production.wand);
    this.materials.push(...production.materials);
    this.resources.push(...production.textures);
  }
  updateStartProduction(startPhase: number | undefined, raceTime: number,
    dt: number) {
    this.worldCupStart?.update(startPhase, raceTime, dt);
  }
  getStartProductionStats() {
    return this.worldCupStart?.stats ?? null;
  }

  /** The mechanical single wand opens on shin contact and stays open until
   * the next launch. The trigger time is resolved independently at 120 Hz. */
  updateStartWands(gateAngle = 0, dt = 1/60) {
    const hinge=this.startWands[0];
    if(!hinge) return;
    const target=Math.max(0,Math.min(ALPINE_START_GATE.maximumAngle,gateAngle));
    const previous=hinge.getLocalEulerAngles().y;
    // Fast opening when pushed, slower positioning when a new run is reset.
    const response=target>previous?35:8;
    const blend=1-Math.exp(-Math.max(0,Math.min(dt,.1))*response);
    hinge.setLocalEulerAngles(0,previous+(target-previous)*blend,0);
  }

  /** Blue terrain marks on the approach to the five speed crests.
   * One batched geometry, no expensive per-frame decal updates. */

  /** World Cup-inspired blue-dye lane: BOTH curving side markers and short
   * crossing bars at compressions/crests. Painted on the real sampled terrain.
   * A single batched mesh, rather than hundreds of draw calls. */
  /** FIS-inspired original blue marking: chalk-like sprayed lines placed
   * inside the piste, beside gates and transversally before jump lips.
   * All triangles are combined into one mesh / one dye material. */
  superGBlueDye() {
    this.blueBorderDye = true;
    const p: number[] = [], indices: number[] = [], uv: number[] = [];
    const addStroke = (
      ax: number, az: number, bx: number, bz: number, width: number,
    ) => {
      const dx = bx - ax, dz = bz - az;
      const distance = Math.max(0.001, Math.hypot(dx, dz));
      const nx = (dz / distance) * width / 2;
      const nz = (-dx / distance) * width / 2;
      const corners: [number, number][] = [
        [ax + nx, az + nz], [ax - nx, az - nz],
        [bx + nx, bz + nz], [bx - nx, bz - nz],
      ];
      const n = p.length / 3;
      for (const [x, z] of corners)
        p.push(x, terrainHeight(x, z, this.course) + (activeVenetoTerrain()?0.022:0.064), z);
      // Physical dye weave: 0.95m repeat, leaving fine atomized edges.
      uv.push(0, az / 0.95, 1, az / 0.95,
        0, az / 0.95 + distance / 0.95,
        1, az / 0.95 + distance / 0.95);
      indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
    };
    // Continuous joined ribbon follows the actual gate-centre trajectory.
    // Every cross section shares vertices with its neighbours, no gaps.
    if(activeVenetoTerrain()) {
      const steps=Math.ceil(this.course.length/.18);
      let distance=0,previousX=0,previousZ=0;
      for(let i=0;i<=steps;i++){
        const z=this.course.length*i/steps;
        const line=raceSpline(this.course.gates,this.course.length,z);
        const length=Math.hypot(1,line.slope);
        const half=.19+.035*Math.sin(z*.43)+.018*Math.sin(z*1.17);
        if(i)distance+=Math.hypot(line.x-previousX,z-previousZ);
        previousX=line.x;previousZ=z;
        for(const side of [-1,1]){
          const x=line.x+side*half/length,zz=z-side*half*line.slope/length;
          p.push(x,terrainHeight(x,zz,this.course)+.025,zz);
          uv.push(side<0?0:1,distance/.95);
        }
        if(i<steps){const a=i*2;indices.push(a,a+2,a+1,a+1,a+2,a+3);}
      }
    }
    // Two blue outlines follow the *curving* piste, with organic width
    // variations instead of mathematically-perfect fluorescent ribbons.
    const dyeStep=activeVenetoTerrain()?0.35:2.3;
    for (let z = 0; z < this.course.length; z += dyeStep) {
      const next = Math.min(this.course.length, z + dyeStep);
      for (const side of [-1, 1]) {
        const offset = side * (this.course.width / 2 - 2.0);
        const wobble = (value: number) =>
          0.065 * Math.sin(value * 0.31 + side * 1.2) +
          0.045 * Math.sin(value * 0.89 + side * 2.3);
        const width = 0.24 +
          0.07 * (1 + Math.sin(z * 0.29 + side)) / 2;
        addStroke(
          courseCenterX(z, this.course) + offset + wobble(z), z,
          courseCenterX(next, this.course) + offset + wobble(next), next,
          width,
        );
      }
    }
    // Blue transverse terrain-awareness strips before crest / compression
    // and immediately around the takeoff, never on an unrelated straight.
    for (const roller of activeVenetoTerrain()?[]:SUPER_G_ROLLERS) {
      for (const shift of [-24, -10, 8, 23]) {
        const z = roller.z + shift, cx = courseCenterX(z, this.course);
        for (let i = 0; i < 24; i++) {
          const x0 = cx - 17 + i * (34 / 24);
          addStroke(x0, z, x0 + 34 / 24, z,
            0.19 + 0.04 * Math.sin(i * 2.3));
        }
      }
    }
    // Parallel local guides on the outside of each gate, leading the
    // skier's eyes into a medium/long racing turn.
    for (const gate of activeVenetoTerrain()?[]:this.course.gates) {
      for (const side of [-1, 1]) {
        const a=gateWorld(gate,side*(gate.width/2+1.73),-5.5);
        const b=gateWorld(gate,side*(gate.width/2+1.57),3.5);
        addStroke(a.x,a.z,b.x,b.z,.28);
      }
    }
    const source = document.createElement("canvas");
    source.width = source.height = 128;
    const ctx = source.getContext("2d")!;
    const img = ctx.createImageData(128, 128);
    const random = rng(20261119);
    for (let y = 0; y < 128; y++)
      for (let x = 0; x < 128; x++) {
        const a = (y * 128 + x) * 4;
        const edge = Math.min(1, Math.max(0, (Math.min(x, 127-x)-2-4*Math.sin(y*.19)-3*Math.cos(y*.43)) / 30));
        const speckle = random();
        const intensity = 0.78 + speckle * 0.22;
        img.data[a] = Math.round(30 * intensity);
        img.data[a + 1] = Math.round(108 * intensity);
        img.data[a + 2] = Math.round(183 * intensity);
        img.data[a + 3] = Math.round(
          (speckle < 0.065 ? 0.18 : 0.58 + speckle * 0.42) *
          (edge * edge) * 218,
        );
      }
    ctx.putImageData(img, 0, 0);
    const texture = new pc.Texture(this.app.graphicsDevice, {
      name: "Original powder sprayed FIS-style blue dye", mipmaps: true,
    });
    texture.setSource(source);
    texture.addressU = texture.addressV = pc.ADDRESS_REPEAT;
    texture.anisotropy = 8;
    this.resources.push(texture);
    const material = this.mat("Atomized blue piste marking", "#ffffff", 0, 0.30);
    material.diffuseMap = texture;
    material.opacityMap = texture;
    material.opacityMapChannel = "a";
    material.blendType = pc.BLEND_NORMAL;
    material.depthWrite = false;
    material.cull = pc.CULLFACE_NONE;
    material.opacity = activeVenetoTerrain()?0.76:0.91;
    material.update();
    const mesh = meshEntity(this.app.graphicsDevice, this.root,
      "FIS inspired sprayed blue piste edges gate approaches and jump lines",
      p, indices, material, undefined, uv);
    mesh.render!.castShadows = false;
  }

  superGMarkers() {
    const p: number[] = [], indices: number[] = [];
    for (const bump of SUPER_G_ROLLERS) {
      const z = bump.z - 14;
      for (let i = 0; i < 32; i++) {
        const x0 = courseCenterX(z, this.course) + (i / 32 - 0.5) * 27;
        const x1 = courseCenterX(z, this.course) + ((i + 1) / 32 - 0.5) * 27;
        const y0 = terrainHeight(x0, z, this.course) + 0.044;
        const y1 = terrainHeight(x1, z, this.course) + 0.044;
        const n = p.length / 3;
        p.push(x0, y0, z, x1, y1, z,
          x1, terrainHeight(x1, z + 0.21, this.course) + 0.044, z + 0.21,
          x0, terrainHeight(x0, z + 0.21, this.course) + 0.044, z + 0.21);
        indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
      }
      const x = courseCenterX(z, this.course) - this.course.width / 2 - 3;
      const y = terrainHeight(x, z, this.course) + 1.2;
      const sign = this.sign(bump.name.toUpperCase(), 4.4, 0.7, "#205a83");
      shape(this.root, "box", "Super-G crest sector marker",
        [x, y, z - 3], [4.4, 0.7, 0.12], sign.m);
    }
    const dye = this.mat("Alpine super-G blue crest dye", "#287eb8", 0, 0.4);
    const strips = meshEntity(this.app.graphicsDevice, this.root,
      "Blue dye approach lines to Super-G jumps", p, indices, dye);
    strips.render!.castShadows = false;
  }

  sign(text: string, width: number, height: number, bg: string) {
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 192;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 84px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(text, 512, 128);
    const t = new pc.Texture(this.app.graphicsDevice, { mipmaps: true });
    t.setSource(c);
    this.resources.push(t);
    const m = this.mat(text, "#ffffff");
    m.diffuseMap = t;
    m.emissiveMap = t;
    m.emissive.set(0.16, 0.16, 0.16);
    m.update();
    return { m, width, height, canvas: c, texture: t };
  }
  arch(z: number, label: string, finish: boolean) {
    // Group the arch to hide the start banner after departure: it otherwise
    // crosses the entire chase-camera viewport for several seconds.
    const archRoot = new pc.Entity(finish ? "Finish arch" : "Start arch");
    this.root.addChild(archRoot);
    if (!finish) this.startArch = archRoot;
    const w = finish ? (activeVenetoTerrain()?30:17) : 7,
      h = activeVenetoTerrain()&&finish?Math.max(...Array.from({length:13},(_,i)=>terrainHeight(-w/2+i*w/12,z,this.course))):terrainHeight(0, z, this.course);
    for (const x of [-w / 2, w / 2])
      shape(
        archRoot,
        "box",
        "Arch tower",
        [x, (h + 4.2 + terrainHeight(x, z, this.course) - .16) / 2, z],
        [finish ? 1.2 : 0.35, h + 4.36 - terrainHeight(x, z, this.course), finish ? 1.1 : 0.5],
        finish ? this.red : this.dark,
      );
    const sign = this.sign(
      finish ? "CORTINA   /   ARRIVÉE" : `ALPINE  /  ${label}`,
      w,
      1,
      finish ? "#d82728" : "#152b3a",
    );
    shape(
      archRoot,
      "box",
      label,
      [0, h + 3.85, z],
      [w, finish ? 1.3 : 1, finish ? 1 : 0.32],
      sign.m,
    );
    if (finish) {
      for (let i = 0; i < 20; i++) {
        const x = -w / 2 + (i * w) / 20;
        shape(
          archRoot,
          "box",
          "Finish checker",
          [x + w / 40, terrainHeight(x + w / 40, z, this.course) + 0.028, z],
          [w / 20, 0.02, 1.1],
          i % 2 ? this.snow : this.dark,
        );
      }
    }
  }
  fences() {
    const measured=activeVenetoTerrain();
    const mat = this.mat("Safety mesh", measured ? "#ec5428" : "#f47242");
    mat.opacity = measured ? 0.83 : 0.57;
    mat.blendType = pc.BLEND_NORMAL;
    mat.cull = pc.CULLFACE_NONE;
    mat.update();
    // Real mesh strands rather than an opaque wall: batched quads, no per-strand draw calls.
    const p: number[] = [],
      idx: number[] = [];
    const quad = (a: number[], b: number[], thick: number) => {
      const n = p.length / 3;
      p.push(
        a[0],
        a[1],
        a[2],
        a[0],
        a[1] + thick,
        a[2],
        b[0],
        b[1] + thick,
        b[2],
        b[0],
        b[1],
        b[2],
      );
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    };
    const segment=measured?2:6;
    for (const side of [-1, 1]) {
      for (let z = 0; z < this.course.length + 30; z += segment) {
        const x = courseCenterX(z, this.course) +
          side * this.course.width / 2;
        const nextX = courseCenterX(z + segment, this.course) +
          side * this.course.width / 2;
        const a = terrainHeight(x, z, this.course);
        const b = terrainHeight(nextX, z + segment, this.course);
        for (let y = 0.25; y <= 1.25; y += measured ? .125 : .25)
          quad([x, a + y, z], [nextX, b + y, z + segment], measured ? .045 : .025);
        // Flexible safety net strands trace the serpentine piste, not x=const.
        for (let dz = 0; dz < segment; dz += measured ? 0.5 : 0.75) {
          const xx = courseCenterX(z + dz, this.course) +
            side * this.course.width / 2;
          const y = terrainHeight(xx, z + dz, this.course);
          const n = p.length / 3;
          p.push(xx, y + 0.2, z + dz,
            xx, y + 1.3, z + dz,
            xx, y + 1.3, z + dz + (measured ? 0.045 : 0.02),
            xx, y + 0.2, z + dz + (measured ? 0.045 : 0.02));
          idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
        }
        if (z % 24 === 0)
          shape(this.root, "cylinder", "Net support",
            [x, a + 0.7, z], [0.06, 1.6, 0.06], this.red);
      }
    }
    const e = meshEntity(
      this.app.graphicsDevice,
      this.root,
      "Safety net strands",
      p,
      idx,
      mat,
    );
    e.render!.castShadows = false;
  }
  buildings() {
    const timber = this.mat("Larch timber", "#5a3a2b");
    const glass = this.mat("Glacier glass", "#497887", 0.65, 0.8);
    for (const z of [0, this.course.length + 25]) {
      if (this.alpineAssets?.has("chalet")) break;
      const x = -this.course.width / 2 - 15,
        h = terrainHeight(x, z, this.course);
      shape(
        this.root,
        "box",
        "Alpine chalet",
        [x, h + 2, z],
        [9, 4, 6],
        timber,
      );
      for (const side of [-1, 1]) {
        const roof = shape(
          this.root,
          "box",
          "Snow covered pitched roof",
          [x + side * 2.7, h + 5, z],
          [6.1, 0.3, 7.5],
          this.snow,
        );
        roof.setEulerAngles(0, 0, side * -24);
      }
      for (let i = -1; i <= 1; i++)
        shape(
          this.root,
          "box",
          "Chalet window",
          [x + i * 2.5, h + 2.5, z - 3.02],
          [1.5, 1.35, 0.05],
          glass,
        );
    }
    const board = this.sign(
      "ALPINE SKI PRO  /  FIND YOUR LINE",
      8,
      1.2,
      "#ee5c3a",
    );
    for (const z of [50, 160, 300, this.course.length - 30]) {
      const x = courseCenterX(z, this.course) + this.course.width / 2 + 1.5,
        h = terrainHeight(x, z, this.course);
      const e = shape(
        this.root,
        "box",
        "Trackside sponsor",
        [x, h + 0.8, z],
        [0.12, 1.3, 9],
        board.m,
      );
      e.render!.castShadows = false;
    }
    // Small original spectator silhouettes are peripheral scenery, not the player model.
    for (let i = 0; i < 18; i++) {
      const z = this.course.length - 14 + i * 1.8,
        x = (i % 2 ? -1 : 1) * (this.course.width / 2 + 2),
        h = terrainHeight(x, z, this.course);
      const jacket = i % 3 === 0 ? this.red : this.dark;
      shape(
        this.root,
        "capsule",
        "Spectator coat",
        [x, h + 0.95, z],
        [0.45, 0.95, 0.4],
        jacket,
      );
      shape(
        this.root,
        "sphere",
        "Spectator hat",
        [x, h + 1.58, z],
        [0.28, 0.3, 0.28],
        jacket,
      );
    }
  }
  finishArena() {
    const z = this.course.length,
      c = this.course;
    const steel = this.mat("Arena aluminium", "#596e7a", 0.65, 0.5),
      seats = this.mat("Arena seat red", "#bd2833"),
      screen = this.mat("Timing display", "#071b27", 0.15, 0.2);
    for (const side of [-1, 1]) {
      const x = side * (c.width / 2 + 8);
      for (let tier = 0; tier < 4; tier++) {
        const xx = x + side * tier * 1.2;
        for (let segment = -1; segment <= 1; segment++) {
          const zz = z + segment * 6.4;
          const yy = terrainHeight(xx, zz, c) + tier * .65 + .35;
          shape(this.root, "box", "Grandstand terrace", [xx, yy, zz],
            [1.4, .28, 6.4], steel);
          for (const dz of [-2.7, 2.7]) {
            const ground = terrainHeight(xx, zz + dz, c) - .12;
            const height = Math.max(.18, yy - ground);
            shape(this.root, "box", "Grounded grandstand footing",
              [xx, ground + height / 2, zz + dz], [.22, height, .22], steel);
          }
        }
        for (let row = 0; row < 12; row++) {
          const zz = z - 9 + row * 1.55,
            xx = x + side * tier * 1.2,
            yy = terrainHeight(xx, z + Math.max(-1, Math.min(1, Math.round((zz-z)/6.4))) * 6.4, c) + tier * 0.65 + 0.9;
          shape(
            this.root,
            "box",
            "Grandstand seat",
            [xx, yy - 0.25, zz],
            [0.6, 0.12, 0.58],
            seats,
          );
          if ((row + tier) % 3 !== 0) {
            const coat = (row + tier) % 2 ? this.dark : this.red;
            shape(
              this.root,
              "capsule",
              "Supporter",
              [xx, yy + 0.3, zz],
              [0.36, 0.72, 0.38],
              coat,
            );
            shape(
              this.root,
              "sphere",
              "Supporter winter hat",
              [xx, yy + 0.86, zz],
              [0.25, 0.27, 0.25],
              coat,
            );
          }
        }
      }
      const banner = this.mat("Deep red finish fencing fabric", "#b72739", 0, .28);
      // Bend the finish fencing away from the beam so there is genuine
      // runout space. Each panel follows its own piece of sloped terrain.
      const railP: number[] = [], railI: number[] = [];
      const laneEdge = (zz: number) => side * ((activeVenetoTerrain()?15:8.5) +
        Math.min(activeVenetoTerrain()?24:18, Math.abs(zz - z) * (zz < z ? .43 : .65)));
      for (let zz = z - 38; zz < z + 94; zz += 4) {
        const x0 = laneEdge(zz), x1 = laneEdge(zz + 4);
        const y0 = terrainHeight(x0, zz, c), y1 = terrainHeight(x1, zz + 4, c);
        const n = railP.length / 3;
        railP.push(x0, y0 - .06, zz, x1, y1 - .06, zz + 4,
          x0, y0 + 1.22, zz, x1, y1 + 1.22, zz + 4);
        railI.push(n, n+1, n+2, n+1, n+3, n+2);
        shape(this.root, "cylinder", "Finish fence support",
          [x0, y0 + .57, zz], [.085, 1.32, .085], steel);
      }
      banner.cull = pc.CULLFACE_NONE;
      banner.update();
      meshEntity(this.app.graphicsDevice, this.root,
        "Ground-following Rumerlo finish fencing", railP, railI, banner);
      for (const zz of [z - 25, z + 25]) {
        const xx = side * (c.width / 2 + 4),
          h = terrainHeight(xx, zz, c);
        shape(
          this.root,
          "cylinder",
          "Flag mast",
          [xx, h + 4, zz],
          [0.08, 8, 0.08],
          steel,
        );
        shape(
          this.root,
          "box",
          "Vertical race banner",
          [xx + side * 0.5, h + 5, zz],
          [1.2, 3.2, 0.04],
          this.red,
        );
      }
    }
    const bx = -c.width / 2 - 7,
      bz = z + 35,
      by = terrainHeight(bx, bz, c);
    const backdrop = this.sign("ALPINE SKI PRO   /   LEADER", 8, 3, "#cf292d");
    shape(
      this.root,
      "box",
      "Leader backdrop",
      [bx, by + 2, bz],
      [8, 3.5, 0.3],
      backdrop.m,
    );
    shape(
      this.root,
      "box",
      "Leader podium",
      [bx, by + 0.25, bz - 2],
      [5, 0.5, 3],
      this.dark,
    );
    shape(
      this.root,
      "box",
      "Red leader chair seat",
      [bx, by + 1, bz - 2],
      [1, 0.25, 1],
      this.red,
    );
    shape(
      this.root,
      "box",
      "Red leader chair back",
      [bx, by + 1.65, bz - 1.6],
      [1, 1.2, 0.2],
      this.red,
    );
    const tx = c.width / 2 + 7,
      tz = z + 18,
      ty = terrainHeight(tx, tz, c);
    shape(
      this.root,
      "box",
      "Timing screen frame",
      [tx, ty + 4, tz],
      [6, 3, 0.4],
      screen,
    );
    const label = this.sign("FINISH   /   ALPINE SKI PRO", 5.7, 2.6, "#102e3e");
    this.timingSign = label;
    shape(
      this.root,
      "box",
      "Timing board",
      [tx, ty + 4, tz - 0.22],
      [5.7, 2.6, 0.04],
      label.m,
    );
    for (const dx of [-2, 2])
      shape(
        this.root,
        "cylinder",
        "Screen support",
        [tx + dx, ty + 1.5, tz],
        [0.18, 3, 0.18],
        steel,
      );
    for (const x of [-31, 31]) {
      const zz = z + 51,
        h = terrainHeight(x, zz, c);
      shape(
        this.root,
        "box",
        "Finish timing hut",
        [x, h + 1.5, zz],
        [3, 3, 3],
        this.dark,
      );
      const roof = shape(
        this.root,
        "cone",
        "Race tent canopy",
        [x, h + 3.7, zz],
        [5, 1.6, 5],
        this.red,
      );
      roof.setEulerAngles(0, 45, 0);
    }
    // Ground-level crossed flags identify the exact timing beam.
    for (const x of activeVenetoTerrain()?[-14.85,14.85]:[-8.35, 8.35])
      shape(
        this.root,
        "box",
        "Timing photocell",
        [x, terrainHeight(x, z, c) + 0.18, z],
        [0.22, 0.22, 0.22],
        this.dark,
      );
    if (this.course.id === "SG") {
      const emitter = this.mat("Finish photocell indicator glass",
        "#65cbe9", 0.12, 0.86);
      const beamMat = this.mat("Subtle optical finish timing beam",
        "#66d9f6", 0, 0.62);
      beamMat.emissive.set(0.05, 0.17, 0.23);
      beamMat.opacity = 0.16;
      beamMat.blendType = pc.BLEND_NORMAL;
      beamMat.depthWrite = false;
      beamMat.update();
      // Secondary redundant beam housings, both at knee-level, with a
      // nearly invisible light indication across the finish corridor.
      for (const side of [-1, 1])
        for (const dz of [0, 0.32]) {
          const x = side * (activeVenetoTerrain()?14.65:8.15);
          const y = terrainHeight(x, z + dz, c);
          shape(this.root, "box", "SG twin photoelectric finish sensor",
            [x, y + 0.38, z + dz],
            [0.24, 0.19, 0.25], emitter);
        }
      const positions: number[] = [], indices: number[] = [];
      for (let i = 0; i < 24; i++) {
        const half=activeVenetoTerrain()?14.65:8.15;
        const x = -half + i * (2*half / 24), next = x + 2*half / 24;
        const y0 = terrainHeight(x, z, c) + 0.38;
        const y1 = terrainHeight(next, z, c) + 0.38;
        const offset = positions.length / 3;
        positions.push(x,y0,z, next,y1,z, next,y1+.016,z, x,y0+.016,z);
        indices.push(offset,offset+1,offset+2,offset,offset+2,offset+3);
      }
      meshEntity(this.app.graphicsDevice, this.root, "Low finish beam marker",
        positions, indices, beamMat).render!.castShadows = false;
    }
  }

  lift() {
    const x = -this.course.width / 2 - 30;
    const steel = this.mat("Lift steel", "#4b626c", 0.7, 0.5);
    let previous: pc.Vec3 | undefined;
    for (let z = -50; z < this.course.length + 90; z += 130) {
      const h = terrainHeight(x, z, this.course);
      shape(
        this.root,
        "cylinder",
        "Lift pylon",
        [x, h + 6, z],
        [0.45, 12, 0.45],
        steel,
      );
      shape(
        this.root,
        "box",
        "Lift cross arm",
        [x, h + 12, z],
        [5, 0.3, 0.45],
        steel,
      );
      const top = new pc.Vec3(x + 2, h + 12, z);
      if (previous) {
        beam(this.root, previous, top, 0.035, steel, "Lift cable");
        const c = previous.clone().lerp(previous, top, 0.5);
        beam(this.root, c, c.clone().add(new pc.Vec3(0, -2, 0)), 0.06, steel);
        shape(
          this.root,
          "box",
          "Chairlift seat",
          [c.x, c.y - 2, c.z],
          [2, 0.18, 0.7],
          this.dark,
        );
      }
      previous = top;
    }
  }
  updateTiming(time: number, missed: number) {
    if (!this.timingSign) return;
    const text = formatTime(time) + (missed ? "  DSQ" : "");
    if (text === this.timingLabel) return;
    this.timingLabel = text;
    const { canvas, texture } = this.timingSign,
      ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#102634";
    ctx.fillRect(0, 0, 1024, 192);
    ctx.textAlign = "center";
    ctx.fillStyle = "#f37955";
    ctx.font = "24px sans-serif";
    ctx.fillText("ALPINE SKI PRO  /  LIVE TIMING", 512, 38);
    ctx.font = "bold 108px monospace";
    ctx.fillStyle = missed ? "#ff9e89" : "#e5fff5";
    ctx.fillText(text, 512, 151);
    texture.upload();
  }

  /** Animate only nearby V2 flags, while gate scoring remains in Race. */
  updateGates(status: string[], poles: PoleState[], dt = 1 / 60, focusZ?: number) {
    this.gateVisualTime += Math.min(0.05, Math.max(0, dt));
    this.realGateRigs.forEach((rig, i) => {
      rig.update(poles[i * 2], poles[i * 2 + 1], dt, this.gateVisualTime, focusZ);
      if (status[i] === "passed") this.gateEntities[i]?.tags.add("passed");
    });
  }

  /** Original renderer retained as inactive fallback. */
  legacyUpdateGates(status: string[], poles: PoleState[], dt = 1 / 60) {
    this.gateVisualTime += Math.min(0.05, Math.max(0, dt));
    this.gateEntities.forEach((g, i) => {
      const hinges = g.children.filter((p) => p.name === "Pole hinge");
      hinges.forEach((hinge, j) => {
        const p = poles[i * 2 + j];
        if (p) {
          // Mesh deforms over its full length; the pole pair/flag assembly
          // receives only a subtle hinge response to avoid rigid rotation.
          hinge.setLocalEulerAngles(
            (p.angleX * 180 / Math.PI) * 0.10,
            0,
            (p.angleZ * 180 / Math.PI) * 0.10,
          );
          const elasticShaft = this.flexPoleMeshes[i * 2 + j];
          const capPoint = elasticShaft?.bend(
            p.angleX * 0.84, p.angleZ * 0.84, p.tipAmp, p.tipPhase,
          );
          this.partnerPoleMeshes[i * 2 + j]?.bend(
            p.angleX * 0.34, p.angleZ * 0.34,
            p.tipAmp * 0.42, p.tipPhase + 0.35,
          );
          const cap = hinge.children.find(
            (e) => e.name === "Pole elastic upper section",
          );
          if (cap && capPoint) cap.setLocalPosition(...capPoint);
          // Tip is placed on the curved shaft end above.
          const cloth = hinge.children.find((e) => e.name === "Gate textile flag");
          if (cloth)
            cloth.setLocalEulerAngles(
              0,
              gateFlagFlutter(this.gateVisualTime + i * 0.37,
                p.angleX, p.omegaX),
              0,
            );
        }
      });
      if (status[i] === "passed") g.tags.add("passed");
    });
  }
  private updateForestLod(z:number) {
    if(Math.abs(z-this.forestLastZ)<8)return;
    this.forestLastZ=z;
    const x=courseCenterX(z,this.course);
    for(const batch of this.forestBatches){
      const distance=forestBatchDistance(x,z,batch.bounds);
      const detail=forestHighDetail(batch.fine.enabled,distance,this.quality);
      batch.fine.enabled=detail;
      batch.coarse.enabled=!detail;
    }
  }
  updateCortinaLights(skierZ: number) {
    this.updateForestLod(skierZ);
    this.cortinaLightUpdate?.(skierZ);
  }
  getCortinaLightDiagnostics() {
    return this.cortinaLightDiagnostics?.() ?? null;
  }
  destroy() {
    this.cortinaLightUpdate = null;
    this.cortinaLightDiagnostics = null;
    this.forestBatches.length=0;
    this.realGateRigs.forEach((rig) => rig.destroy());
    this.root.destroy();
    this.resources.forEach((t) => t.destroy());
    this.materials.forEach((m) => m.destroy());
  }
}
export function configureWeather(
  app: pc.Application,
  camera: pc.Entity,
  weather: Weather,
) {
  const clear = weather === "clear";
  const lightingMode = cortinaLightingMode(
    typeof window === "undefined" ? "" : window.location.search,!!activeVenetoTerrain()
  );
  const sky = clear ? cortinaHorizonHex(lightingMode) :
    weather === "snow" ? "#bcccd6" : "#a8bbc9";
  camera.camera!.clearColor = color(sky);
  app.scene.fog.type = pc.FOG_LINEAR;
  app.scene.fog.color = color(sky);
  const measured=!!activeVenetoTerrain();
  app.scene.fog.start = clear ? (measured ? 1250 : 360) : 35;
  app.scene.fog.end = clear ? (measured ? 7800 : 2400) : weather === "snow" ? 260 : 600;
}
