import { finishGeometry, beamY } from "../game/finish-timing";
import { courseDye, dyeMesh, blueDyeAlpha, finishDye } from "./fis-blue-dye";
import { appendAlpineTree, appendSnowSpruce, appendNaturalConifer } from "./alpine-tree-geometry";
import { addCortinaBackcountry } from "./cortina-backcountry";
import * as pc from "playcanvas";
import { formatTime } from "../game/race";
import { AlpineAssets } from "./alpine-assets";
import { terrainHeight, courseCenterX, courseEdgeDistance, courseHalfWidth, courseNetX } from "../game/course";
import { activeCortinaSurroundings } from "../game/cortina-surroundings";
import { buildCortinaRelief, reliefBareness } from "./cortina-relief";
import { activeFarRelief } from "./far-relief";
import { appendConiferBoughs, appendConiferCards, cardMesh, coniferAtlas, coniferMaterial, emptyCardBatch, type CardBatch } from "./conifer-cards";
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
import { ALPINE_START_GATE, hasStartHouse } from "../game/start-gate";
import { addCortinaScenery } from "./cortina-scenery";
import { createCortinaAtmosphere } from "./cortina-atmosphere";
import { addCortinaCinematicDetails } from "./cortina-cinematic-detail";
import { addCortinaReferenceLandmarks } from "./cortina-reference-landmarks";
import { addCortinaSnowShoulders } from "./cortina-snow-banks";
import { createCortinaLightAccents } from "./cortina-light-accents";
import type { Course, Quality, Weather } from "../game/types";
import { measuredRacingLine } from "../game/race-spline";
import { paintRaceTracks, raceTrackPoints, TRACK_REPEAT_M } from "./race-tracks";
import { PropBatches } from "./prop-batches";
import { applyTerrainShading, encodeCover, encodeEdge, terrainTextures, type TerrainTextures } from "./terrain-shading";
import { material, meshEntity, shape, beam, rng, color } from "./geometry";
import { cortinaLightingMode, cortinaHorizonHex } from "./cortina-sky-profile";
import { measuredSun, mountainSunVisibility, terrainLightTint } from "./measured-light";
export class World {
  root = new pc.Entity("Alpine world");
  gateEntities: pc.Entity[] = [];
  realGateRigs: RealisticSuperGGate[] = [];
  private gatePoleSource?: PoleState[];
  private gatePoleSides = new Map<number, { left?: PoleState; right?: PoleState }>();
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
  private finishCrowd: { arm: pc.Entity; phase: number }[] = [];
  snow: pc.StandardMaterial;
  red: pc.StandardMaterial;
  blue: pc.StandardMaterial;
  dark: pc.StandardMaterial;
  redPole: pc.StandardMaterial;
  bluePole: pc.StandardMaterial;
  redFlag: pc.StandardMaterial;
  blueFlag: pc.StandardMaterial;
  gateVisualTime = 0;
  private propBatches: PropBatches | null = null;
  /** Shared by the LiDAR terrain and the regional relief. */
  private terrainMaps: TerrainTextures | null = null;
  private cortinaLightUpdate: ((z: number) => void) | null = null;
  private cortinaLightDiagnostics: (() => {
    total: number; active: number; shadows: number;
    closestDistanceM: number; spotlights: boolean;
  }) | null = null;
  /** Real boughs of the trees beside the piste, drawn only near the racer. */
  private nearBoughs: { fine:pc.Entity; bounds:[number,number,number,number] }[]=[];
  private forestLastZ=Infinity;
  blueBorderDye = false;
  /** True when the measured regional relief is drawn by the far camera. */
  farRelief = false;
  /** Trees placed from the measured land cover (Veneto world). */
  forestTreeCount = 0;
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
      // Measured Dolomites beyond the LiDAR, drawn by the far relief camera.
      const env=activeCortinaSurroundings(), far=activeFarRelief();
      if(env&&far) {
        const relief=buildCortinaRelief(this.app,this.root,far.layer,activeVenetoTerrain()!,env,this.quality,
          measuredSun(cortinaLightingMode(window.location.search,true)),this.terrainMaps!);
        this.materials.push(relief.material);
        this.farRelief=true;
      }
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
      this.raceTracks();
      this.superGBlueDye();
      this.fences();
      this.finishArena();
      this.alpineAssets?.populate(this.root,this.course,this.quality);
      this.propBatches = new PropBatches(this.app, this.root);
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
    this.propBatches = new PropBatches(this.app, this.root);
  }
  /** Per-frame visibility of the merged props, from the camera. */
  updateProps(eye: pc.Vec3) { this.propBatches?.update(eye); }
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
      // One per-pixel surface for all terrain materials: the border between
      // piste, powder, forest and rock no longer follows the 5 m triangles.
      const maps=this.terrainMaps=terrainTextures(this.app.graphicsDevice,this.quality==="low"?256:512,
        ENVIRONMENT_PROFILES[this.quality].anisotropy);
      this.resources.push(maps.noise,maps.gradient);
      const ice=this.mat("Veneto polished race ice PBR","#dcebf5",0,.76);
      ice.diffuseVertexColor=true;
      ice.normalMap=this.snow.normalMap;
      ice.bumpiness=.085;
      ice.useSkybox=this.quality!=="low";
      ice.update();
      for(const m of [this.snow,powder,ice,rock]) applyTerrainShading(m,maps);
      // Preserve native 5 m geometry and refine distant mountains on high quality.
      const farStep={low:9,medium:6,high:5,ultra:4}[this.quality];
      const sun=measuredSun(cortinaLightingMode(window.location.search,true));
      const env=activeCortinaSurroundings();
      const m=measured.meta;
      // With the regional relief, the LiDAR strips end on whole 50 m cells.
      const extent:[number,number]|undefined=env?[10*(env.meta.lidarInner[2]-env.meta.lidarInner[0]),
        10*(env.meta.lidarInner[3]-env.meta.lidarInner[1])]:undefined;
      // Mountain shadows continue on the regional relief beyond the LiDAR.
      const lightSurface=env?{
        contains:(x:number,z:number)=>{
          const [e,n]=measured.unproject(x,z),r=env.meta;
          return e>=r.east&&n<=r.north&&e<=r.east+r.spacing*(r.columns-1)&&n>=r.north-r.spacing*(r.rows-1);
        },
        height:(x:number,z:number)=>measured.contains(x,z)?measured.height(x,z):
          env.elevation(...measured.unproject(x,z))-m.startElevation,
      }:measured;
      const reach=ENVIRONMENT_PROFILES[this.quality].forestReach;
      const native=m.nativeWindow??[0,0,m.columns-1,m.rows-1];
      // Cache shared edge vertices so adjacent chunks use identical shadows.
      const shadowCache=new Map<string,number>();
      for(const chunk of measured.chunks(64,farStep,extent)) {
        const colors:number[]=[], snowIndices:number[]=[],rockIndices:number[]=[];
        const exposure:number[]=[], surfaceNormals:number[]=[], edges:number[]=[], iceField:number[]=[];
        const powderIndices:number[]=[],iceIndices:number[]=[];
        for(let i=0;i<chunk.positions.length;i+=3) {
          const [x,y,z]=chunk.positions.slice(i,i+3);
          // Perpendicular distance outside the measured nets (negative inside).
          const edge=courseEdgeDistance(x,z,this.course);
          // Gradient at the chunk's own sampling: decimated strips must not
          // alternate snow and rock between vertices (comb artefacts).
          const h=chunk.native?5:5*farStep;
          const grad=(px:number,pz:number)=>Math.hypot(
            (measured.height(px+h,pz)-measured.height(px-h,pz))/(2*h),
            (measured.height(px,pz+h)-measured.height(px,pz-h))/(2*h));
          const dx=(measured.height(x+h,z)-measured.height(x-h,z))/(2*h);
          const dz=(measured.height(x,z+h)-measured.height(x,z-h))/(2*h);
          // Decimated strips: slope low-passed over two cells, so a wall top
          // fades over ~50 m instead of drawing one-cell saw teeth.
          const slope=chunk.native?Math.hypot(dx,dz):(2*Math.hypot(dx,dz)+grad(x+h,z)+grad(x-h,z)+
            grad(x,z+h)+grad(x,z-h))/6;
          const length=Math.hypot(dx,1,dz);
          // Continuous heightfield normals across materials and chunk edges.
          surfaceNormals.push(-dx/length,1/length,-dz/length);
          const off=Math.max(0,Math.min(1,edge/24));
          const icy=sampleSnowSurface(x,z,this.course).ice*(1-off);
          edges.push(edge); iceField.push(icy);
          const shadowKey=x.toFixed(3)+":"+z.toFixed(3);
          let sunlight=shadowCache.get(shadowKey);
          if(sunlight===undefined){
            sunlight=mountainSunVisibility(lightSurface,x,y,z,sun);
            shadowCache.set(shadowKey,sunlight);
          }
          // Off the piste: the same measured cover as the regional relief
          // (WorldCover forest and bare ground, slope-driven walls), so both
          // surfaces meet without a seam. Where spruce cards stand (native
          // window, forest reach) the ground stays snowy.
          const [east,north]=measured.unproject(x,z);
          const u=(east-m.east)/5,v=(m.north-north)/5;
          const treesHere=u>native[0]&&u<native[2]&&v>native[1]&&v<native[3]&&
            Math.abs(x-measured.center(z))<reach-30;
          const forest=env?env.forest(east,north):0, rock=env?env.rockFraction(east,north):0;
          // Gentle ground beside the nets is still prepared snow; a rock wall
          // (steeper than 45 deg, where the measured nets now stop) shows
          // its own colour right past the net.
          const wall=Math.max(0,Math.min(1,(slope-.8)/.4));
          const bare=reliefBareness(slope,rock)*Math.max(0,Math.min(1,(edge-6*(1-wall))/(10-8*wall)));
          const crowns=forest*(treesHere?.18:1)*Math.max(0,Math.min(1,(edge-4)/10));
          colors.push(sunlight,encodeEdge(edge),encodeCover(crowns,bare),icy);
          // Textured limestone only on true walls (> ~51 deg): its edge then
          // follows the cliff tops and feet, as on the real Tofane faces.
          exposure.push(bare>.9&&slope>1.25?1:0);
        }
        for(let i=0;i<chunk.indices.length;i+=3) {
          const a=chunk.indices[i],b=chunk.indices[i+1],c=chunk.indices[i+2];
          // The shader draws the border of the rock inside the triangles; the split
          // only keeps separate materials for polished ice, powder and rock.
          const votes=exposure[a]+exposure[b]+exposure[c];
          const kind=winterSurface((edges[a]+edges[b]+edges[c])/3,(iceField[a]+iceField[b]+iceField[c])/3,votes===3?votes:0,2);
          const target=kind==="rock"?rockIndices:kind==="ice"&&chunk.native&&(this.quality==="high"||this.quality==="ultra")?iceIndices:kind==="powder"?powderIndices:snowIndices;
          target.push(a,b,c);
        }
        for(const [name,indices,mat,col] of [
          [chunk.native?"Veneto native LiDAR terrain":"Veneto distant snow mountains",snowIndices,this.snow,colors],
          [chunk.native?"Veneto measured limestone":"Veneto distant limestone",rockIndices,rock,colors],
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
    const mat = this.mat("Optional dotted race trajectory", "#6e9fc3", 0, 0.18);
    mat.opacity = 0.32;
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
      // Measured forest: ESA WorldCover 10 m tree cover decides where trees
      // stand (no invented stands); species and size follow altitude bands.
      // Trees stand on the exact 5 m surface (native window), outside the nets.
      const env=activeCortinaSurroundings();
      const atlas=coniferAtlas(this.app.graphicsDevice);
      this.resources.push(atlas);
      const mat=coniferMaterial(atlas);
      this.materials.push(mat);
      const random=rng(406);
      const spacing={low:11,medium:9,high:7.5,ultra:6.5}[this.quality];
      const reach=ENVIRONMENT_PROFILES[this.quality].forestReach;
      const m=measured.meta,nw=m.nativeWindow??[0,0,m.columns-1,m.rows-1];
      // Trees within BOUGH_BAND metres of the nets get real boughs, shown
      // only around the camera (updateForestLod); the others are cards.
      const tile=240,tiles=new Map<string,CardBatch>();
      const BOUGH_BAND=42,nearTile=80,nearTiles=new Map<string,{cards:CardBatch;boughs:CardBatch;bounds:[number,number,number,number]}>();
      const boughs=this.quality!=="low";
      let count=0;
      for(let zz=-200;zz<this.course.length+260;zz+=spacing)
        for(let off=-reach;off<=reach;off+=spacing){
          const z=zz+(random()-.5)*spacing*.9;
          const x=measured.center(z)+off+(random()-.5)*spacing*.9;
          const roll=random(),pick=random(),grow=random(),seed=random();
          if(!measured.contains(x,z)||courseEdgeDistance(x,z,this.course)<3)continue;
          // Clear the start and finish compounds.
          if((z<30||z>this.course.length-55)&&Math.abs(x-measured.center(z))<90)continue;
          const [east,north]=measured.unproject(x,z);
          const u=(east-m.east)/5,v=(m.north-north)/5;
          if(u<nw[0]+1||u>nw[2]-1||v<nw[1]+1||v>nw[3]-1)continue;
          const y=measured.height(x,z);
          const slope=Math.hypot((measured.height(x+3,z)-measured.height(x-3,z))/6,
            (measured.height(x,z+3)-measured.height(x,z-3))/6);
          if(slope>.95)continue;
          const elevation=y+m.startElevation;
          const eco=forestEcology(elevation,slope,.6);
          const cover=env?env.forest(east,north):eco.density;
          if(roll>=cover*.94)continue;
          const kind=pick<eco.larch?"larch":pick<eco.larch+eco.pine?"pine":pick<.62?"spruce":"snowySpruce";
          // Norway spruce in the Ampezzo forests: 18-32 m, shorter near the tree line.
          const height=(kind==="pine"?9:kind==="larch"?14:16)*(1+grow*.75)*(.55+.45*eco.treeline);
          const treeSeed=Math.floor(seed*4294967296);
          count++;
          if(boughs&&courseEdgeDistance(x,z,this.course)<BOUGH_BAND){
            const key=Math.floor(x/nearTile)+":"+Math.floor(z/nearTile);
            let near=nearTiles.get(key);
            if(!near)nearTiles.set(key,near={cards:emptyCardBatch(),boughs:emptyCardBatch(),bounds:[x,z,x,z]});
            near.bounds=[Math.min(near.bounds[0],x),Math.min(near.bounds[1],z),Math.max(near.bounds[2],x),Math.max(near.bounds[3],z)];
            appendConiferCards(near.cards,x,y,z,height,kind,rng(treeSeed));
            appendConiferBoughs(near.boughs,x,y,z,height,kind,rng(treeSeed+1));
            continue;
          }
          const key=Math.floor(x/tile)+":"+Math.floor(z/tile);
          let batch=tiles.get(key);
          if(!batch){batch=emptyCardBatch();tiles.set(key,batch);}
          appendConiferCards(batch,x,y,z,height,kind,rng(treeSeed));
        }
      const stand=(name:string,batch:CardBatch)=>{
        const entity=new pc.Entity(name);
        entity.addComponent("render",{meshInstances:[new pc.MeshInstance(cardMesh(this.app.graphicsDevice,batch),mat)]});
        entity.render!.castShadows=this.quality!=="low";
        entity.render!.receiveShadows=true;
        this.root.addChild(entity);
        return entity;
      };
      for(const batch of tiles.values()) stand("Batched spruce forest",batch);
      for(const {cards,boughs:branches,bounds} of nearTiles.values()){
        stand("Piste-side forest",cards);
        if(!branches.i.length)continue;
        const fine=stand("Piste-side boughs",branches);
        fine.enabled=false;
        this.nearBoughs.push({fine,bounds});
      }
      this.forestTreeCount=count;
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
      // FIS: downhill gates are all red; the other disciplines alternate.
      const red = this.course.id === "DH" || gate.id % 2 === 0;
      const rig = new RealisticSuperGGate(
        this.app.graphicsDevice, this.root, this.course, gate,
        red ? this.redPole : this.bluePole,
        red ? this.redFlag : this.blueFlag,
        this.dark, this.quality,
      );
      this.realGateRigs.push(rig);
      this.gateEntities.push(rig.entity);
    }
    if (hasStartHouse(this.course.id)) this.superGStartBooth();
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
    if (hasStartHouse(this.course.id)) this.superGStartBooth();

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
    const ground=(x:number,z:number)=>terrainHeight(x,z,this.course);
    // The finish line is painted with the same mesh and pigment (ICR 615.2).
    const strokes=[...courseDye(this.course,ground,(x,z)=>courseEdgeDistance(x,z,this.course)),
      finishDye(finishGeometry(this.course))];
    // Draped on the same triangles as the physics and the terrain mesh.
    const measured=activeVenetoTerrain();
    const {positions:p,indices,uvs:uv,colors:rgba}=dyeMesh(strokes,ground,
      measured?measured.creaseFields():[]);
    if(!indices.length)return;
    const source=document.createElement("canvas");
    source.width=128;source.height=256;
    const ctx=source.getContext("2d")!,img=ctx.createImageData(128,256);
    const random=rng(20261119);
    for(let y=0;y<256;y++)for(let x=0;x<128;x++){
      const i=(y*128+x)*4,g=random();
      img.data[i]=Math.round(25+18*g);
      img.data[i+1]=Math.round(87+32*g);
      img.data[i+2]=Math.round(145+38*g);
      img.data[i+3]=Math.round(230*blueDyeAlpha(x/127,y/255,g));
    }
    ctx.putImageData(img,0,0);
    const texture=new pc.Texture(this.app.graphicsDevice,{
      name:"Original powder sprayed FIS-style blue dye",mipmaps:true,
    });
    texture.setSource(source);
    texture.addressU=pc.ADDRESS_CLAMP_TO_EDGE;texture.addressV=pc.ADDRESS_REPEAT;
    texture.anisotropy=ENVIRONMENT_PROFILES[this.quality].anisotropy;
    this.resources.push(texture);
    const mat=this.mat("Atomized blue piste marking","#ffffff",0,.12);
    mat.diffuseMap=texture;
    mat.opacityMap=texture;mat.opacityMapChannel="a";
    mat.opacityVertexColor=true;mat.opacityVertexColorChannel="a";
    mat.blendType=pc.BLEND_NORMAL;mat.depthWrite=false;mat.cull=pc.CULLFACE_NONE;
    // Coplanar with the snow: a depth offset instead of a visible gap.
    mat.depthBias=-2;mat.slopeDepthBias=-2;
    mat.opacity=.86;mat.update();
    const mesh=meshEntity(this.app.graphicsDevice,this.root,
      "FIS inspired sprayed blue piste edges gate approaches and jump lines",p,indices,mat,rgba,uv);
    mesh.render!.castShadows=false;
    mesh.render!.receiveShadows=true;
  }

  /** Traces left by the previous racers on the racing line (race-tracks.ts). */
  raceTracks() {
    const measured=activeVenetoTerrain();
    if(!measured||this.quality==="low")return;
    const points=raceTrackPoints(measuredRacingLine(this.course.gates,this.course.length),this.course.id,2,this.course.length+4);
    const {positions,indices,uvs,colors}=dyeMesh([{points}],(x,z)=>terrainHeight(x,z,this.course),
      measured.creaseFields(),.006,TRACK_REPEAT_M);
    if(!indices.length)return;
    const source=document.createElement("canvas");
    source.width=512;source.height=512;
    paintRaceTracks(source.getContext("2d")!,512,512,rng(27));
    const texture=new pc.Texture(this.app.graphicsDevice,{name:"Ski traces of the previous racers",mipmaps:true,
      addressU:pc.ADDRESS_CLAMP_TO_EDGE,addressV:pc.ADDRESS_REPEAT,anisotropy:ENVIRONMENT_PROFILES[this.quality].anisotropy});
    texture.setSource(source);
    this.resources.push(texture);
    const mat=this.mat("Race line ski traces","#ffffff",0,.45);
    mat.diffuseMap=texture;
    mat.opacityMap=texture;mat.opacityMapChannel="a";
    mat.opacityVertexColor=true;mat.opacityVertexColorChannel="a";
    mat.blendType=pc.BLEND_NORMAL;mat.depthWrite=false;mat.cull=pc.CULLFACE_NONE;
    mat.depthBias=-1;mat.slopeDepthBias=-1;
    mat.update();
    const mesh=meshEntity(this.app.graphicsDevice,this.root,"Race line ski traces",positions,indices,mat,colors,uvs);
    mesh.render!.castShadows=false;
    mesh.render!.receiveShadows=true;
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
    // The nets stand where the physics and the course setter put them
    // (courseNetX: the measured corridor, perpendicular to the axis).
    const netX = (z: number, side: number) => courseCenterX(z, this.course) + side * courseNetX(z, side, this.course);
    for (const side of [-1, 1]) {
      for (let z = 0; z < this.course.length + 30; z += segment) {
        const x = netX(z, side);
        const nextX = netX(z + segment, side);
        const a = terrainHeight(x, z, this.course);
        const b = terrainHeight(nextX, z + segment, this.course);
        for (let y = 0.25; y <= 1.25; y += measured ? .125 : .25)
          quad([x, a + y, z], [nextX, b + y, z + segment], measured ? .045 : .025);
        // Flexible safety net strands trace the serpentine piste, not x=const.
        for (let dz = 0; dz < segment; dz += measured ? 0.5 : 0.75) {
          const xx = netX(z + dz, side);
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
    const finish = finishGeometry(c);
    const steel = this.mat("Arena aluminium", "#596e7a", 0.65, 0.5),
      seats = this.mat("Arena seat red", "#bd2833"),
      screen = this.mat("Timing display", "#071b27", 0.15, 0.2);
    const coats = ["#294458","#bb403a","#e2ad33","#467764","#dedfe5"].map((hex,i)=>this.mat("Winter jacket "+i,hex));
    const skin = this.mat("Spectator face","#c99e81");
    // The finish line is part of the blue dye mesh (superGBlueDye,
    // finishDye). Only a course without that mesh (schematic GS, SL or DH)
    // still gets this flat strip.
    if(!this.blueBorderDye){
      const dye=this.mat("Continuous finish dye","#156ec2",0,.45);
      const stripP:number[]=[],stripI:number[]=[];
      for(let i=0;i<64;i++){
        const a=finish.x-finish.half+i*finish.half/32,b=a+finish.half/32,n=stripP.length/3;
        for(const x of [a,b]) for(const zz of [z-.23,z+.23]) stripP.push(x,terrainHeight(x,zz,c)+.045,zz);
        stripI.push(n,n+1,n+2,n+2,n+1,n+3);
      }
      dye.cull=pc.CULLFACE_NONE;dye.update();
      meshEntity(this.app.graphicsDevice,this.root,"Continuous blue finish line",stripP,stripI,dye).render!.castShadows=false;
    }
    for (const side of [-1, 1]) {
      const x = finish.x + side * (finish.half + 13);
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
            const coat = coats[(row*7+tier*3+(side>0?1:0))%coats.length];
            const person=new pc.Entity("Winter spectator");
            person.setLocalPosition(xx,yy-.2,zz);
            person.setLocalEulerAngles(0,-side*90,0);
            this.root.addChild(person);
            shape(person,"capsule","Padded ski jacket",[0,.65,0],[.40,.64,.31],coat);
            shape(person,"sphere","Face",[0,1.05,0],[.23,.25,.23],skin);
            shape(person,"sphere","Wool hat",[0,1.16,0],[.26,.17,.26],this.dark);
            for(const sign of [-1,1]){
              shape(person,"capsule","Winter trousers",[sign*.12,.18,0],[.19,.47,.21],this.dark);
              const arm=new pc.Entity("Jacket shoulder");
              arm.setLocalPosition(sign*.23,.81,0); person.addChild(arm);
              shape(arm,"capsule","Sleeve",[0,-.17,0],[.13,.37,.15],coat);
              shape(arm,"sphere","Mitten",[0,-.38,0],[.13,.15,.13],this.dark);
              this.finishCrowd.push({arm,phase:row*.73+tier*.45+sign});
            }
          }
        }
      }
      const banner = this.mat("Deep red finish fencing fabric", "#b72739", 0, .28);
      // Bend the finish fencing away from the beam so there is genuine
      // runout space. Each panel follows its own piece of sloped terrain.
      const railP: number[] = [], railI: number[] = [];
      const laneEdge = (zz: number) => finish.x + side * (finish.half + .65 + Math.min(12, Math.abs(zz-z)*.26));
      for (let zz = z - 38; zz < z + 118; zz += 4) {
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
    // Separate A and B housings in the same vertical finish plane.
    const glass=this.mat("Photocell lens","#75b5cf",.25,.25);
    for(const side of [-1,1]){
      const x=finish.x+side*finish.half, y=terrainHeight(x,z,c);
      const postHeight=Math.max(.76,beamY(c,x,"b")-y+.23);
      shape(this.root,"box","Padded timing post",[x,y+postHeight/2,z],[.35,postHeight,.35],this.red);
      for(const channel of ["a","b"] as const){
        shape(this.root,"box","Timing cell "+channel,[x,beamY(c,x,channel),z],[.20,.095,.16],this.dark);
        shape(this.root,"box","Photocell lens",[x-side*.11,beamY(c,x,channel),z],[.025,.055,.07],glass);
      }
    }
    for(const [side,label,offset] of [[-1,"MIXED ZONE / MEDIA",65],[1,"COACHES / TEAM",65],[1,"RACE CONTROL",83]] as const){
      const x=finish.x+side*(finish.half+17),zz=z+offset,y=terrainHeight(x,zz,c);
      const panel=this.sign(label,5,1,"#16384e");
      shape(this.root,"box",label+" compound",[x,y+.9,zz],[6,1.8,4],steel);
      shape(this.root,"box",label+" sign",[x,y+2,zz-2.03],[5,.9,.09],panel.m);
      shape(this.root,"box",label+" canopy",[x,y+2.7,zz],[6.5,.20,4.5],this.dark);
      for(const dx of [-2.7,2.7]) shape(this.root,"cylinder","Canopy upright",[x+dx,y+1.4,zz-1.8],[.13,2.8,.13],steel);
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
  updateTiming(time: number, missed: number, rank=0) {
    if (!this.timingSign) return;
    const text = formatTime(time) + (missed ? "  DSQ" : "");
    const title=rank>0 ? `ALPINE SKI PRO / CLASSEMENT LOCAL · P${rank}` : "ALPINE SKI PRO  /  LIVE TIMING";
    const key=text+"|"+title;
    if (key === this.timingLabel) return;
    this.timingLabel = key;
    const { canvas, texture } = this.timingSign,
      ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#102634";
    ctx.fillRect(0, 0, 1024, 192);
    ctx.textAlign = "center";
    ctx.fillStyle = "#f37955";
    ctx.font = "24px sans-serif";
    ctx.fillText(title, 512, 38);
    ctx.font = "bold 108px monospace";
    ctx.fillStyle = missed ? "#ff9e89" : "#e5fff5";
    ctx.fillText(text, 512, 151);
    texture.upload();
  }

  /** Animate only nearby V2 flags, while gate scoring remains in Race. */
  updateGates(status: string[], poles: PoleState[], dt = 1 / 60, focusZ?: number) {
    this.gateVisualTime += Math.min(0.05, Math.max(0, dt));
    if(focusZ!==undefined && Math.abs(focusZ-this.course.length)<150){
      const cheering=focusZ>=this.course.length;
      for(const {arm,phase} of this.finishCrowd) arm.setLocalEulerAngles((cheering?-75:-18)+Math.sin(this.gateVisualTime*(cheering?5:1.6)+phase)*(cheering?35:7),0,12*Math.sin(phase));
    }
    // Poles by gate and side: a Single Pole Slalom gate (ICR 804) has only
    // its turning pole, so the list is not two poles per gate.
    if (this.gatePoleSource !== poles) {
      this.gatePoleSource = poles;
      this.gatePoleSides = new Map();
      for (const p of poles) {
        const e = this.gatePoleSides.get(p.gate) ?? {};
        if (p.side < 0) e.left = p; else e.right = p;
        this.gatePoleSides.set(p.gate, e);
      }
    }
    this.realGateRigs.forEach((rig, i) => {
      const sides = this.gatePoleSides.get(this.course.gates[i]?.id ?? -1);
      rig.update(sides?.left, sides?.right, dt, this.gateVisualTime, focusZ);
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
    for(const {fine,bounds} of this.nearBoughs)
      fine.enabled=forestHighDetail(fine.enabled,forestBatchDistance(x,z,bounds),this.quality);
  }
  updateCortinaLights(skierZ: number) {
    this.updateForestLod(skierZ);
    this.cortinaLightUpdate?.(skierZ);
  }
  getCortinaLightDiagnostics() {
    return this.cortinaLightDiagnostics?.() ?? null;
  }
  destroy() {
    this.propBatches?.destroy();
    this.propBatches = null;
    this.cortinaLightUpdate = null;
    this.cortinaLightDiagnostics = null;
    this.nearBoughs.length=0;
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
  app.scene.fog.color = color(sky);
  const measured=!!activeVenetoTerrain();
  if (clear && measured) {
    // Clear alpine winter air: exponential aerial perspective, ~7 % at 3 km,
    // ~23 % at 10 km and ~48 % at 25 km (Antelao, Civetta), so the measured
    // Dolomites stay legible like on a race broadcast.
    app.scene.fog.type = pc.FOG_EXP;
    app.scene.fog.density = 2.6e-5;
    return;
  }
  app.scene.fog.type = pc.FOG_LINEAR;
  app.scene.fog.start = clear ? (measured ? 1250 : 360) : 35;
  app.scene.fog.end = clear ? (measured ? 7800 : 2400) : weather === "snow" ? 260 : 600;
}
