import * as pc from "playcanvas";
import { ENVIRONMENT_PROFILES } from "./environment-profile";
import type { Course, Quality, Weather } from "../game/types";
import { courseCenterX, courseEdgeDistance, terrainHeight } from "../game/course";
import { NET_LANE } from "../game/soft-net";
import { activeVenetoTerrain } from "../game/veneto-terrain";
import { activeFarRelief } from "./far-relief";
import { beam, color, material, meshEntity, shape } from "./geometry";
import { cortinaLightingMode, cortinaSkyRGB, coveredSkyRGB, type CortinaLightMode } from "./cortina-sky-profile";

/**
 * Cortina sunset set dressing, all original procedural geometry.
 * No real floodlight plan or 3D survey has been published for this build.
 * Emissive lamp heads are always visible; only nearby non-shadow-casting
 * omni lights are enabled, keeping mobile GPUs from processing 15 lights.
 */
export const CORTINA_LIGHT_STATIONS = [
  78, 205, 338, 482, 622, 775, 927, 1065,
  1210, 1350, 1480, 1625, 1760, 1895, 2040,
] as const;

/** Half a pylon with its mats, and room for a racer's body (m). */
const PYLON_ROOM = 1.5;

/** How much longer than the 2 105 m of the stations the course is. */
const stationScale = (course: Course) => activeVenetoTerrain() ? course.length / 2105 : 1;

/** Where the light pylons stand: on either side in turn, out of the lane that the nets need to stop a racer. */
export function floodlightPlaces(course: Course) {
  const scale = stationScale(course);
  return CORTINA_LIGHT_STATIONS.map((station, i) => {
    const z = station * scale, side = i % 2 === 0 ? -1 : 1; let x = courseCenterX(z, course) + side * (course.width / 2 + 16 + (i % 3) * 1.6);
    for (let k = 0; k < 200 && courseEdgeDistance(x, z, course) < NET_LANE + PYLON_ROOM; k++) x += side * .2;
    return { x, z, side };
  });
}

/** Seamless direction-space noise: natural cloud shapes instead of sine stripes. */
function cloudNoise(x:number,z:number,seed:number):number {
  const ix=Math.floor(x),iz=Math.floor(z);
  const a=x-ix,b=z-iz,u=a*a*(3-2*a),v=b*b*(3-2*b);
  const hash=(i:number,j:number)=>{
    let h=Math.imul(i,374761393)+Math.imul(j,668265263)+Math.imul(seed,69069);
    h=Math.imul(h^(h>>>13),1274126177);
    return ((h^(h>>>16))>>>0)/4294967295;
  };
  return (hash(ix,iz)*(1-u)+hash(ix+1,iz)*u)*(1-v)+
    (hash(ix,iz+1)*(1-u)+hash(ix+1,iz+1)*u)*v;
}
const sat=(x:number)=>Math.max(0,Math.min(1,x));
function cloudField(x:number,z:number,seed:number):number {
  let total=0,amp=.53;
  for(let k=0;k<5;k++){
    total+=amp*cloudNoise(x,z,seed+k*31);
    x=x*2.03+13.17;z=z*2.03-7.11;amp*=.49;
  }
  return total;
}
/** Build a full panoramic texture once per course/quality change.
 * Two altitude layers are evaluated on a horizontal cloud plane, so clouds
 * flatten toward the horizon and wrap around the camera without a seam.
 * Lighting, shadows and fog stay in the actual 3D world.
 */
function panoramicSky(app:pc.Application,mode:CortinaLightMode,quality:Quality,weather:Weather) {
  const canvas=document.createElement("canvas");
  canvas.width=ENVIRONMENT_PROFILES[quality].skyWidth;
  canvas.height=canvas.width/2;
  const w=canvas.width,h=canvas.height,ctx=canvas.getContext("2d")!;
  const image=ctx.createImageData(w,h);
  const dirs=Array.from({length:w},(_,i)=>[Math.cos(i/w*2*Math.PI),Math.sin(i/w*2*Math.PI)]);
  for(let j=0;j<h;j++){
    // Explicit UV convention: V=0 at north/zenith; canvas is not flipped.
    const phi=Math.PI/2-j/(h-1)*Math.PI;
    const elevation=Math.sin(phi),horizontal=Math.cos(phi);
    const covered=weather!=="clear";
    const base=covered?coveredSkyRGB(elevation,weather):cortinaSkyRGB(elevation,mode);
    const horizon=sat((elevation-.025)/.16);
    const proj=horizontal/Math.max(.06,elevation);
    for(let i=0;i<w;i++){
      const [dx,dz]=dirs[i];
      let r=base[0],g=base[1],b=base[2];
      if(covered){
        // One ceiling of cloud: only broad, faint folds show under it.
        const fold=elevation>.025?(cloudField(dx*proj*.7+3.7,dz*proj*.7-8.1,47)-.5)*horizon*(weather==="snow"?.05:.17):0;
        r+=fold;g+=fold;b+=.9*fold;
      }else if(elevation>.025){
        const x=dx*proj*2.4+3.7,z=dz*proj*2.4-8.1;
        const f=cloudField(x,z,47);
        const shape=sat((f-.43)/.23);
        const opacity=shape*shape*(3-2*shape)*horizon*.96;
        const shade=sat(.62+1.6*(f-cloudField(x-.15,z+.13,47)));
        const high=sat((cloudField(dx*proj*1.1+15,dz*proj*1.8-4,83)-.56)/.17)*.28*horizon;
        const cloud=mode==="daylight"?[.72+.28*shade,.77+.23*shade,.83+.17*shade]:
          [.79+.19*shade,.52+.40*shade,.53+.34*shade];
        const a=sat(opacity+high*(1-opacity));
        r=r*(1-a)+cloud[0]*a;g=g*(1-a)+cloud[1]*a;b=b*(1-a)+cloud[2]*a;
      }
      const k=(j*w+i)*4;
      image.data[k]=Math.round(255*sat(r));
      image.data[k+1]=Math.round(255*sat(g));
      image.data[k+2]=Math.round(255*sat(b));
      image.data[k+3]=255;
    }
  }
  ctx.putImageData(image,0,0);
  const texture=new pc.Texture(app.graphicsDevice,{name:"Cortina layered alpine cloud panorama",mipmaps:true,flipY:false});
  texture.setSource(canvas);
  texture.addressU=pc.ADDRESS_REPEAT;
  texture.addressV=pc.ADDRESS_CLAMP_TO_EDGE;
  return texture;
}
function olympicSky(app:pc.Application,root:pc.Entity,course:Course,mode:CortinaLightMode,quality:Quality,weather:Weather) {
  const p:number[]=[],colors:number[]=[],idx:number[]=[],uv:number[]=[];
  const measured=!!activeVenetoTerrain();
  // With the measured regional relief, the dome lies beyond its 25 km reach
  // and is drawn by the far relief camera (see far-relief.ts).
  const far=measured?activeFarRelief():null;
  const latitude=48,longitude=96,radius=far?40000:measured?9500:1650;
  const cx=0,cy=-310,cz=course.length*.5;
  for(let j=0;j<=latitude;j++){
    const phi=-Math.PI/2+j/latitude*Math.PI;
    const v=Math.sin(phi),horizontal=Math.cos(phi),rgb=cortinaSkyRGB(v,mode);
    for(let i=0;i<=longitude;i++){
      const theta=i/longitude*Math.PI*2;
      p.push(cx+radius*horizontal*Math.cos(theta),cy+radius*v,cz+radius*horizontal*Math.sin(theta));
      colors.push(...rgb,1);
      uv.push(i/longitude,1-j/latitude);
    }
  }
  for(let j=0;j<latitude;j++)for(let i=0;i<longitude;i++){
    const a=j*(longitude+1)+i,b=a+longitude+1;
    idx.push(a,b,a+1,a+1,b,b+1);
  }
  const mat=material("Cortina procedural sunset sky","#000000");
  mat.useLighting=false;mat.useFog=false;mat.diffuseVertexColor=false;
  mat.emissive=new pc.Color(1,1,1);
  const texture=measured?panoramicSky(app,mode,quality,weather):null;
  mat.emissiveVertexColor=!texture;
  if(texture)mat.emissiveMap=texture;
  mat.cull=pc.CULLFACE_NONE;mat.depthWrite=false;mat.update();
  const sky=meshEntity(app.graphicsDevice,root,
    "Cortina sunset sky dome — original color gradient",p,idx,mat,colors,texture?uv:undefined);
  sky.render!.castShadows=false;
  far?.addSky(sky);
  return {mat,texture};
}

interface FloodLamp {
  z: number;
  light: pc.Entity;
  baseIntensity: number;
}

/** Pure distance priority for capped dynamic spotlights (can be unit tested). */
export function selectFloodlightStations(
  skierZ: number, budget: number, radius = 165,
): number[] {
  const limit = Math.max(0, Math.floor(Number.isFinite(budget) ? budget : 0));
  return CORTINA_LIGHT_STATIONS
    .map((z, index) => ({ z, index, distance: Math.abs(z - skierZ) }))
    .filter(item => item.distance < radius)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit)
    .map(item => item.index);
}

/** Floodlights lit around a racer at `z`. By day they are off: next to the sun a
 * floodlight adds a few hundredths of the light. Left on, they doubled that of
 * the snow and washed its shadows out (docs/NEIGE_PROJETEE.md). */
export const litStations = (mode: CortinaLightMode, z: number, budget: number, radius = 165): number[] =>
  mode === "daylight" ? [] : selectFloodlightStations(z, budget, radius);

/** Returns registered materials and a fast position-dependent light update. */
export function createCortinaAtmosphere(
  app: pc.Application, root: pc.Entity, course: Course, quality: Quality, weather: Weather = "clear",
): {
  materials: pc.StandardMaterial[];
  textures: pc.Texture[];
  update: (skierZ: number) => void;
  getDiagnostics: () => {
    total: number; active: number; shadows: number;
    closestDistanceM: number; spotlights: boolean;
  };
} {
  const lightingMode = cortinaLightingMode(typeof window === "undefined" ? "" : window.location.search,!!activeVenetoTerrain());
  const sky = olympicSky(app, root, course, lightingMode, quality, weather);
  const steel = material("Floodlight steel lattice", "#6f757c", 0.48, 0.40);
  const joint = material("Floodlight electrical box", "#4a515b", 0.14, 0.27);
  // By day the glass of the lamps is only pale: nothing glows behind it.
  const lit = lightingMode !== "daylight", white = material("Floodlight illuminated LED front", lit ? "#fff4da" : "#b4bdc6", 0.02, lit ? 0.12 : 0.7);
  if (lit) {
    white.emissive = color("#ffead0");
    white.emissiveIntensity = 4.3;
    white.useFog = false;
  }
  white.update();
  const insulation = material("Floodlight protective orange padding", "#d95522", 0, 0.18);
  const lamps: FloodLamp[] = [];
  const panelP: number[] = [], panelI: number[] = [];

  const addPanel = (x: number, y: number, z: number) => {
    const n = panelP.length / 3;
    // Lamp heads face approaching racers; both faces are visible.
    panelP.push(x - 0.37, y - 0.22, z - 0.20,
      x + 0.37, y - 0.22, z - 0.20,
      x - 0.37, y + 0.22, z - 0.20,
      x + 0.37, y + 0.22, z - 0.20);
    panelI.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
  };

  for (const { x, z, side } of floodlightPlaces(course)) {
    const y = terrainHeight(x, z, course);
    const top = y + 18.5;
    const column = shape(root, "cylinder", "Cortina floodlight pylon",
      [x, y + 9.25, z], [0.31, 18.5, 0.31], steel);
    column.render!.castShadows = false;
    // Braces are structural silhouettes, not collision objects.
    for (const direction of [-1, 1]) {
      beam(root, new pc.Vec3(x + direction * 1.45, y + 1.4, z),
        new pc.Vec3(x, y + 7.3, z), 0.075, steel,
        "Floodlight lattice diagonal");
      beam(root, new pc.Vec3(x + direction * 0.85, y + 10.5, z),
        new pc.Vec3(x, top - 1.0, z), 0.055, steel,
        "Floodlight lattice upper brace");
    }
    shape(root, "box", "Floodlight LED lamp housing",
      [x, top, z], [5.4, 2.0, 0.36], joint).render!.castShadows = false;
    shape(root, "cylinder", "Floodlight orange safety protection",
      [x, y + 0.8, z], [0.46, 1.6, 0.46],
      insulation).render!.castShadows = false;
    for (let col = -2; col <= 2; col++)
      for (const row of [-0.5, 0.5])
        addPanel(x + col * 0.94, top + row * 0.76, z);
    // Physically lit surface and nearby PBR objects: spots point into the
    // course, not horizontally and not down the entity's -Z axis. In
    // PlayCanvas, spots shine along local -Y, hence setFromDirections.
    const source = new pc.Vec3(x - side * 1.5, top - 0.25, z - 0.8);
    const targetZ = Math.min(course.length, z + 8);
    const targetX = courseCenterX(targetZ, course) - side * 4;
    const target = new pc.Vec3(
      targetX, terrainHeight(targetX, targetZ, course) + 1, targetZ);
    const light = new pc.Entity("Cortina PBR spotlight aimed at ski corridor");
    light.setLocalPosition(source);
    light.setLocalRotation(new pc.Quat().setFromDirections(
      new pc.Vec3(0, -1, 0), target.sub(source).normalize(),
    ));
    const baseIntensity = quality === "low" ? 3.6 :
      quality === "medium" ? 5.3 : 7.2;
    light.addComponent("light", {
      type: "spot", color: color("#fff1d9"),
      intensity: baseIntensity, range: 135,
      innerConeAngle: 24, outerConeAngle: 47,
      castShadows: false,
      shadowResolution: quality === "ultra" ? 512 : 256,
      shadowBias: 0.22, normalOffsetBias: 0.06,
    });
    light.enabled = false;
    root.addChild(light);
    lamps.push({ z, light, baseIntensity });
  }
  white.cull = pc.CULLFACE_NONE;
  white.update();
  meshEntity(app.graphicsDevice, root,
    "Cortina illuminated LED panels — single batched mesh",
    panelP, panelI, white).render!.castShadows = false;

  let lastSector = -1; const scale = stationScale(course);
  const budget = quality === "ultra" ? 4 :
    quality === "high" ? 3 : quality === "medium" ? 2 : 1;
  const update = (skierZ: number) => {
    // Update every ~8 m, not every 120-Hz physics tick.
    const sector = Math.round(skierZ / 8);
    if (sector === lastSector) return;
    lastSector = sector;
    const nearestIds = litStations(lightingMode,skierZ/scale,budget,165/scale);
    const nearest = new Set(nearestIds);
    // Gradual switch-on: intensities rise as the run descends into dusk.
    // Sunset remains artistic (not a simulated astronomical clock).
    const dusk = Math.max(0, Math.min(1, (skierZ - 80) / 900));
    lamps.forEach((item, index) => {
      const active = nearest.has(index);
      item.light.enabled = active;
      if (!active) return;
      const light = item.light.light!;
      light.intensity = item.baseIntensity * (0.68 + dusk * 0.32);
      // Shadow budget: one 256/512 px shadow map for the nearest lamp only,
      // preserving the player's responsive 60 Hz physics and mobile FPS.
      light.castShadows = (quality === "high" || quality === "ultra") &&
        index === nearestIds[0];
    });
  };
  update(0);
  const getDiagnostics = () => {
    const active = lamps.filter(item => item.light.enabled);
    return {
      total: lamps.length,
      active: active.length,
      shadows: active.filter(item => Boolean(item.light.light?.castShadows)).length,
      closestDistanceM: active.length
        ? Math.min(...active.map(item => Math.abs(item.z - lastSector * 8)))
        : -1,
      spotlights: lamps.every(item => item.light.light?.type === "spot"),
    };
  };
  return { materials: [sky.mat, steel, joint, white, insulation],
    textures: sky.texture ? [sky.texture] : [],
    update, getDiagnostics };
}
