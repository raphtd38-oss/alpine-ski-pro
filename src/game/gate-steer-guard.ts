import { competitionPoleClearance } from "./race-spline";
import { gateLocal } from "./gate-frame";
import { clamp, type Gate, type SkierState } from "./types";

/** Inspector-only guard against committing to the next turn before the
 * current rotated gate plane is safely crossed. No state, force or scoring
 * overrides. Unlike the previous ballistic controller, this intervenes only
 * when the current velocity projects OUTSIDE a conservative opening and
 * the requested edge change points farther away from that opening. */
export function guardGateSteer(steer:number,gate:Gate|undefined,
  s:Pick<SkierState,"x"|"z"|"vx"|"vz"|"height"|"heading">,competitive=false):number {
  if(!gate || gate.heading===undefined || gate.vertical || s.height>.005) return steer;
  const p=gateLocal(gate,s);
  const ahead=gateLocal(gate,{x:s.x+s.vx,z:s.z+s.vz});
  const normalSpeed=ahead.z-p.z, lateralSpeed=ahead.x-p.x;
  if(p.z>=0 || normalSpeed<=1) return steer;
  const t=-p.z/normalSpeed;
  if(t>1.8 || Math.cos(s.heading-gate.heading)<.35) return steer;
  const predicted=p.x+lateralSpeed*t;
  // Single Pole Slalom (ICR 804.3): nothing to miss on the outside.
  const ts=gate.turnSide??(gate.id%2===0?1:-1);
  if(gate.singlePole && Math.sign(predicted)!==ts) return steer;
  const safeHalf=competitive?Math.max(0,gate.width/2-competitionPoleClearance(gate)):gate.width*.40;
  const excess=Math.abs(predicted)-safeHalf;
  if(excess<=0 || steer*Math.sign(predicted)<=0) return steer;
  // Do not demand impossible late lateral acceleration. Start unwinding
  // the wrong edge early, then give modest corrective input as risk rises.
  const risk=clamp(excess/(gate.width*.10),0,1);
  const urgency=clamp((1.8-t)/.8,0,1);
  const corrective=-Math.sign(predicted)*Math.min(.75,.35+.4*risk);
  return steer+(corrective-steer)*risk*urgency;
}
