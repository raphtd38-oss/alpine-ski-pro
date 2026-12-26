import { activeVenetoTerrain, type MeasuredSite, type VenetoTerrain } from "../game/veneto-terrain";
import type { CortinaLightMode } from "./cortina-sky-profile";

export interface TerrainLightSurface {
  contains(x:number,z:number):boolean;
  height(x:number,z:number):number;
}
const clamp01=(n:number)=>Math.max(0,Math.min(1,n));
/** Where the sun stands on the map during the race, in degrees clockwise from the
 * north, 33 degrees high as in February or early March: the mountains around the
 * pistes are painted under that same sun (scripts/mountains/place.py). */
export const SUN_AZIMUTH:Record<MeasuredSite,number>={cortina:170,adelboden:145,planai:220,wengen:220};
/** The sun of the race over a measured course: a real one, never in the north. The
 * schematic course keeps one ahead on the right. */
export function measuredSun(mode:CortinaLightMode,terrain:VenetoTerrain|undefined=activeVenetoTerrain()) {
  const pitch=mode==="daylight"?57:74;
  const yaw=terrain?Math.atan2(...terrain.meta.direction)*180/Math.PI-SUN_AZIMUTH[terrain.site]:-54;
  const p=pitch*Math.PI/180,a=yaw*Math.PI/180;
  // PlayCanvas directional lights point along local -Y. This is the
  // opposite vector, from the ground towards the light source.
  return {pitch,yaw,x:Math.sin(a),z:Math.cos(a),
    rise:Math.cos(p)/Math.sin(p)};
}
/** Part of the sunlight that a slope receives (1 when it faces the sun): `gx` and
 * `gz` are its climb towards +X and +Z. */
export function facingSun(sun:ReturnType<typeof measuredSun>,gx:number,gz:number):number {
  return Math.max(0,(sun.rise-gx*sun.x-gz*sun.z)/Math.hypot(sun.x,sun.rise,sun.z)/Math.hypot(1,gx,gz));
}
/** Light of the snow at an exposure of 1, from the sky then from the sun: read on
 * 16 pictures of the four pistes, to .05 (docs/NEIGE_PROJETEE.md). */
const SKYLIGHT=.19, SUNLIGHT=.80;
/** Light at which sunlit snow is shown: just under white, its relief stays visible. */
const SNOW=.70;
/** Exposure for a piste of which the slopes face the sun by `facing` on average,
 * as a cameraman sets it before the race. */
export function snowExposure(facing:number):number {
  return Math.max(.8,Math.min(1.25,SNOW/(SKYLIGHT+SUNLIGHT*facing)));
}
/** Precomputed soft mountain shadows from the actual heightfield.
 * A fixed, logarithmically spaced horizon search runs only at mesh creation.
 * It remains independent of the physics surface and costs no extra draw calls.
 */
export function mountainSunVisibility(surface:TerrainLightSurface,x:number,y:number,z:number,
  sun:ReturnType<typeof measuredSun>):number {
  let horizon=-Infinity;
  // Beyond 1.25 km the search continues on the regional relief when the
  // surface provides it (Tofane and Pomagagnon walls across the valley).
  for(const d of [12,25,48,90,160,280,480,800,1250,2000,3200,5000,8000]){
    const xx=x+sun.x*d,zz=z+sun.z*d;
    if(!surface.contains(xx,zz))break;
    horizon=Math.max(horizon,(surface.height(xx,zz)-y-.35)/d);
  }
  const penumbra=.075;
  const t=clamp01((sun.rise-horizon+penumbra)/(2*penumbra));
  return t*t*(3-2*t);
}
/** Cool shadow retains readable snow; sunny limestone is warmer.
 * Apply only to the material colour, never to the terrain or grip.
 */
export function terrainLightTint(visibility:number):readonly [number,number,number] {
  const t=clamp01(visibility);
  return [.76+.24*t,.80+.20*t,.87+.13*t];
}
