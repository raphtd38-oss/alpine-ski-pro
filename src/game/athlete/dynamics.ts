import { gradient, measuredTerrain, terrainHeight } from "../course";
import { AHEAD_STEP_S, BODY_LEVER, EFFORT, HIP_LEVER, LOOKS, MOST_LEAN, mostArc, OUTSIDE_SHARE, planBody, type BodyPlan, type SnowAhead } from "./body-path";
import { DISCIPLINE_PHYSICS, type PhysicsDiscipline } from "../discipline-physics";
import { turnLoss } from "../turn-loss";
import { START_TIP_AHEAD, waitsInGate } from "../start-gate";
import { angleDiff, clamp, type Controls, type Course, type SkierState } from "../types";
import { SOFT_SNOW_LOSS } from "../surface";
import { ATHLETE_MASS, GRAVITY, JOINT, RAD, STANCE_HALF, THIGH, SHANK, drive,
  kneeFromLength, kneeMomentArm, motor, type Motor, type AthleteSample } from "./anatomy";
import { type Boot, type Pose, type PoseState, legLength, poseState, updatePose } from "./posture";
import { type PoleArms, gateStance, plantInGate, polesPushing, pushArms, pushPosture, releasePoles, skiingShoulder } from "./start-push";
import { ANKLE_ABOVE_BASE, CAMBER, RUNNING_FRACTION, SKI_SYSTEM_MASS, STATIONS,
  sectionHeight, sectionRoll, skiWidth, type RaceEquipment } from "./ski";

type Track = Course<PhysicsDiscipline>;
export interface Contact {
  x:number; y:number; z:number; penetration:number; normal:number;
  fx:number; fy:number; fz:number;
  /** Sideslip velocity of the edge point across the runner (m/s). */
  vSide?:number; shear?:number; limit?:number; vLong?:number;
}
export interface Runner {
  y:number; vy:number; pitch:number; pitchRate:number; pitchReference:number; yaw:number; yawRate:number;
  bend:number; bendRate:number; twist:Motor; roll:Motor; neutralRoll:number; cuff:Motor;
  shoulder:Motor; elbow:Motor; pronation:Motor; pole:Motor; poleForce:number; anchor?:{x:number;y:number;z:number};
  /** Where the arm holds the tip of the pole at the start, from the moment it
   * comes down to strike until the hand lets go. */
  tip?:[number,number,number];
  knee:number; kneeTorque:number; axialForce:number; load:number;
  quadricepsMoment:number; hamstringMoment:number; tendonForce:number; tendonStretch:number;
  /** Push along the leg its muscles are giving (N, negative: they fold it), and
   * the moment (N·m) with which they tense against each other. */
  effort?:number; tone?:number;
  contacts:Contact[];
  /** Deepest recent compaction of the snow under this ski (m). */
  crush?:number;
  /** How far (m) the snow under the foot has given way for good. */
  dent?:number;
  /** Push up this leg asks for by itself, before absorption (N). */
  push?:number;
}
export interface Mechanics {
  pelvisY:number; vy:number; bank:Motor; trunk:Motor; counter:Motor; axial:Motor;
  /** Low-pass direction of travel the pelvis faces (fall line of the rhythm). */
  course:number;
  skis:[Runner,Runner]; extension:number; speedChange:number;
  fall?: { angle:number; rate:number; legReach:number };
  /** Seconds without snow contact, and the edge intention admitted (0 flat .. 1). */
  airTime?:number; edgeReady?:number; compression?:number;
  /** Vertical acceleration of the body (m/s²). */
  heave?:number;
  /** Where the body stands from the middle of the feet, on the ground plan (m),
   * and how fast it moves from it (m/s). */
  sway?:{x:number;z:number;vx:number;vz:number};
  /** Way (rad) he leans across: that of his travel, which a blow can turn faster than a body goes round. */
  way?:number;
  /** Where the racer takes his body over the coming moments (body-path.ts). */
  plan?:BodyPlan;
  /** Share of the arc of their edge the skis give, as he feels it. */
  gives?:number;
  /** Heights of the hips he aims for (balancedHeights), kept while they hold. */
  aims?:{between:number;turned:number;high:number[]};
  /** Smoothed gain of speed (m/s²). */
  gain?:number;
  /** Share (0 to 1) of the braking he does with his skis across his way, in a
   * turn; the rest is a plough. */
  skidding?:number;
  /** Skid angle (heading to travel) of the last sub-step and its filtered rate. */
  slip?:number; slipRate?:number;
  /** Angle (rad) the racer turns his skis further than he travels, to check his
   * speed; side of the turn on the edges, and time (s) since they changed. */
  attack?:number; turnedTo?:number; turning?:number; legsTurn?:number;
  /** Direction of travel of the last sub-step and its filtered rate. */
  travel?:number; travelRate?:number;
  /** Both arms while the racer pushes on his poles (start-push.ts). */
  arms?:PoleArms;
  /** Drawn posture solved from the forces (posture.ts). */
  pose?:PoseState;
}
export const TOTAL_MASS = ATHLETE_MASS + 2*SKI_SYSTEM_MASS;
export const BODY_SHARE=ATHLETE_MASS/TOTAL_MASS, SWAY_RATE=30;
/** Height over the snow (m) and time without its push (s) from which he flies,
 * and does not only skim over a bump. */
const ALOFT_M=.1, ALOFT_S=.06;
/** Share of what his edges can hold that leaning into a turn may push them away
 * with: past it the skis slipped the wrong way before each turn. */
const HOLD_SHARE=.9;
/** How fast (s) and how hard (rad/s²) the racer changes the rate of his lean. */
const LEAN_LAG=.04, LEAN_ACC=20;
/** Knee angles (rad) of a leg at its longest and at its shortest: his lean slows
 * down in time (s) not to take a leg there. */
const LONGEST=.15, SHORTEST=2.3, REACH_S=.1;
/** Fastest (rad/s) the body goes round the feet: twice a tight slalom turn. */
const LEAN_TURN=5;
const stanceSign = (index:number) => index === 0 ? -1 : 1;
const twistJoint = { ...JOINT.edge, min:-.13, max:.13, inertia:.065, stiffness:78, damping:3.3, maxTorque:13 };
// Edge/snow platform (see docs/STABILISATION_JALON1.md). The supporting reaction of
// a tilted edge is bounded by tan(edge angle + base friction angle), the
// classic friction-cone limit of an inclined platform; the plateau stands
// for snow fracture under the edge.
const BASE_FRICTION=.08;
/** Stiffness (N/m) of the packed snow that keeps a ski from bending past the
 * contact of its whole edge. */
const PACKED_SNOW=400000;
/** How far (m) it is pressed there before it gives way for good: under some four
 * times the racer's weight on one ski, more than any turn asks. */
const PACKED_YIELD=.008;
const PLATFORM_LIMIT=3.2;
/** Lateral friction of a base sliding slowly toward its low edge. */
const FREE_SIDE_FRICTION=.12;
/** Side-slip speed (m/s) over which the platform switches sides. */
const PLATFORM_SLIP=.1;
/** Side-slip speed (m/s) toward the low edge at which that edge catches. */
const EDGE_CATCH_SLIP=3;
/** Side-slip speed (m/s) at which an engaged edge reaches its full shear. */
const CARVING_SLIP=.1;
/** Compaction (m) past which groomed snow is crushed for good, and the further
 * depth at which none of it springs back. Skiing stays above it: 99.9 % of
 * the time the runners press 14 to 25 mm deep, crushed snow starts at 29. */
const CRUSH=[.02,.015] as const;
/** Speed (m/s) of a runner coming back up at which crushed snow no longer
 * pushes it, and how long (s) the snow under it counts as crushed. */
const CRUSH_RELEASE=.3, CRUSH_MEMORY=.1;
/** Most a contact of a runner gets from the snow (N): five of them to a ski,
 * some thirty-five times the weight of the skier on both. No landing of a run
 * comes near it; beyond, the 4 kg ski would answer faster than the solver's
 * step, and be shot back up. */
const SNOW_STRENGTH=3000;
/** Time constant (s) of the travel direction the pelvis faces. */
const COURSE_LAG:Record<PhysicsDiscipline,number>={SL:.8,GS:1.4,SG:2.5,DH:2.5};
/** Anticipation (s) of the skid-angle rate, and forward shift of the centre of
 * pressure (as a moment arm, m), with which he lines his skis up with his way:
 * with the pressure on the shovels the tails wash out and the skis rotate into
 * the turn; leaning back makes them line up again. */
const LINE_UP_DAMPING=.18, LINE_UP_FORE=.30;
/** Edge angle (rad) under which the skis count as flat for that, and what the
 * legs then add to turn them. */
const FLAT_EDGE=.8, FLAT_STEER=3;
/** Skid angle (rad) into the old turn from which the athlete, steering the
 * other way, gives all it has to line the skis up with the travel: the legs
 * rotate the flat skis, and the trunk lets its twist go instead of holding them
 * across. Without it the skis stayed flat and across the travel for
 * up to 1.4 s after a braked turn, and in the speed events up to half a second
 * after a plain one: the command did nothing (docs/CHANGEMENT_DE_CARRE.md,
 * docs/VIRAGES_SANS_FREIN.md). */
const LEFTOVER_ANGLE=.015;
/** Share of the damping between hips and skis he gives up meanwhile: it undid
 * what the legs turned, and the skis stayed across for up to half a second. */
const LEFTOVER_LOOSE=.8;
/** Share of the swing of the skis about the rhythm that the hips are meant to
 * follow: all of it in slalom, where the legs alone could not turn the skis fast
 * enough; hardly any in the speed events. */
const SWING_SHARE:Record<PhysicsDiscipline,number>={SL:1,GS:.55,SG:.12,DH:.12};
/** Least and most compression the athlete corrects the edges for, its lag (s),
 * and the moment ahead (one of the DIP_LOOKS) he reads it at. */
const COMPRESSION=[1,3] as const, COMPRESSION_LAG=.04, COMPRESSION_LOOK=5;
/** Skid angle (rad) of the old turn from which the athlete leans on the poles
 * to turn back, and the further angle to the full effort: a force of about
 * 130 N at 0.6 m from the body's axis (N·m), and its damping (N·m·s). */
const STRANDED_ANGLE=[.10,.12] as const, POLE_YAW_MOMENT=80, POLE_YAW_DAMPING=12;
/** Steer from which that reaction is complete. */
const LEFTOVER_STEER=.3;
/** Turning inertia of the pelvis and upper body (kg·m²), and the hip rotators
 * that bring it back over the skis (N·m/rad, N·m·s/rad). */
const PELVIS_INERTIA=5.5, HIP_STIFFNESS=200, HIP_DAMPING=29;
/** Steer below which the athlete ends his turn. */
const RELEASED_STEER=.3;
/** Braking in a turn he sets his skis this far (rad) across his way: the snow,
 * which pushes across the skis, then slows him down as it turns him. Steer from
 * which he does, and to which he still ploughs instead, and time (s) it takes. */
export const BRAKE_ATTACK=.45;
const BRAKED_STEER=[.1,.3] as const, BRAKE_SET_S=.08;
/** Angle (rad) between the skis and the way of a racer who checks his speed, as
 * the turn starts and once it is loaded, and time (s) from one to the other.
 * Slalom racers were measured up to 15° early in the turn and under 4° after
 * the gate (Reid et al. 2020), giant slalom racers 2 to 4° after the gate
 * (Spörri et al. 2016). */
export const ATTACK_EARLY:Record<Course['id'],number>={SL:.35,GS:.30,SG:.26,DH:.26};
export const ATTACK_LATE=.2;
export const ATTACK_S:Record<Course['id'],number>={SL:.38,GS:.6,SG:.9,DH:1.2};
/** Slide angle (rad) toward the new edge where the athlete
 * starts to hold it back, and the further angle over which it stays flat. */
export const CATCH_SLIDE_ANGLE=[.06,.26] as const;
export const AIR_DENSITY = 1.05;
const edgeDrive=Object.fromEntries(Object.entries(DISCIPLINE_PHYSICS).map(([id,p])=>[id,{
  ...JOINT.edge,stiffness:JOINT.edge.stiffness*p.edgeResponse**2,
  damping:JOINT.edge.damping*p.edgeResponse,maxTorque:JOINT.edge.maxTorque*p.edgeResponse*p.edgeRate,
}])) as Record<PhysicsDiscipline,typeof JOINT.edge>;
/** Lateral acceleration (m/s²) of the arc the set edge carves at this speed:
 * the sidecut arc R_sc·cos(edge), bounded by the edge platform. */
export function carveLateral(speed:number,edge:number,sidecutRadius:number){
  const e=Math.min(1.45,Math.abs(edge));
  return Math.min(speed**2/(sidecutRadius*Math.cos(e)),.89*GRAVITY*Math.tan(e+Math.atan(BASE_FRICTION)));
}

function init(s:SkierState,c:Track):Mechanics {
  const ground = terrainHeight(s.x,s.z,c);
  const [gx,gz] = gradient(s.x,s.z,c);
  const vy = s.height>0 ? s.verticalSpeed : gx*s.vx+gz*s.vz;
  function ski(index:number): Runner {
    const d = stanceSign(index)*STANCE_HALF;
    const groundSide = terrainHeight(s.x+d*Math.cos(s.heading),s.z-d*Math.sin(s.heading),c);
    const along=gx*Math.sin(s.heading)+gz*Math.cos(s.heading);
    const neutralRoll=Math.atan(-(gx*Math.cos(s.heading)-gz*Math.sin(s.heading))/Math.hypot(1,along));
    return {y:groundSide+s.height+.002,vy, pitch:Math.atan(gx*Math.sin(s.heading)+gz*Math.cos(s.heading)),
      pitchRate:0, pitchReference:Math.atan(gx*Math.sin(s.heading)+gz*Math.cos(s.heading)), yaw:s.heading, yawRate:0, bend:.004,bendRate:0, twist:motor(),roll:motor(neutralRoll),neutralRoll,cuff:motor(),
      shoulder:motor(.53),elbow:motor(1.09),pronation:motor(.34),pole:motor(.98),poleForce:0,knee:1.16,kneeTorque:72,quadricepsMoment:72,hamstringMoment:0,tendonForce:0,tendonStretch:0,axialForce:0,load:0,
      contacts:STATIONS.map(()=>({x:0,y:0,z:0,penetration:0,normal:0,fx:0,fy:0,fz:0}))};
  }
  const m:Mechanics={pelvisY:ground+s.height+.84,vy,bank:motor(),trunk:motor(.40),counter:motor(),axial:motor(s.heading),course:s.heading,
    skis:[ski(0),ski(1)],extension:0,speedChange:0};
  if(waitsInGate(c.id,s))standInGate(m,s,c,0);
  return m;
}

/** The racer in the start gate, `toGo` seconds before the signal. Returns the
 * load on each of his poles (N). */
function standInGate(m:Mechanics,s:SkierState,c:Track,toGo:number) {
  const {trunk,knee,elbow,load}=gateStance(toGo);
  m.trunk.angle=trunk;
  for(const ski of m.skis){ski.knee=knee;ski.cuff.angle=.10;}
  const {dx,dyOffset,dz}=legOffsets(m,m.skis[0],-1,s.heading);
  m.pelvisY=.5*(m.skis[0].y+m.skis[1].y)-dyOffset+Math.sqrt(legLength(knee)**2-dx*dx-dz*dz);
  plantInGate(m,s,c,elbow,load);
  return load;
}
/** One tick of the wait in the gate, `toGo` seconds before the signal. The
 * racer does not move off: the physics of the run begins at the signal. */
export function holdStart(s:SkierState,c:Track,toGo:number,dt:number) {
  const m=s.mechanics??=init(s,c), load=2*standInGate(m,s,c,toGo), weight=TOTAL_MASS*GRAVITY;
  writeSample(s,m,updatePose(m.pose??=poseState(),{dt,lateral:0,loads:[(weight-load)/2,(weight-load)/2],steer:0,
    forward:0,up:weight,base:load*START_TIP_AHEAD/weight,cuffs:[m.skis[0].cuff.angle,m.skis[1].cuff.angle],
    edges:[0,0],knees:[m.skis[0].knee,m.skis[1].knee],trunk:m.trunk.angle,compact:compactness(m),boots:bootsOf(s,m,terrainHeight(s.x,s.z,c))}),
    terrainHeight(s.x,s.z,c));
}
const compactness=(m:Mechanics)=>clamp((m.trunk.angle-.39)/.70,0,1);
const bootsOf=(s:SkierState,m:Mechanics,ground:number)=>
  m.skis.map((k,i)=>({side:stanceSign(i),heave:k.y-ground,roll:k.roll.angle,pitch:k.pitch,yaw:angleDiff(k.yaw,s.heading)})) as [Boot,Boot];
/** What the renderer draws of this tick. */
function writeSample(s:SkierState,m:Mechanics,pose:Pose,ground:number) {
  s.athlete={hip:m.pelvisY-ground,bank:m.bank.angle,trunk:m.trunk.angle,counter:m.counter.angle,axial:angleDiff(m.axial.angle,s.heading),pose:{...pose},
    ...(m.arms&&{poling:true}),legs:m.skis.map(k=>({heave:k.y-ground,pitch:k.pitch,roll:k.roll.angle,bend:k.bend,twist:k.twist.angle,cuff:k.cuff.angle,
      shoulder:k.shoulder.angle,elbow:k.elbow.angle,pronation:k.pronation.angle,pole:k.pole.angle,
      ...(k.tip&&{tip:[...k.tip]})})) as AthleteSample["legs"]};
}

// Hip centres relative to the pelvis origin, and the ankle relative to the boot
// sole, in the leg chain of the forces. The drawn racer has his own skeleton
// (render/racer/skeleton.json), on the same skis.
function legOffsets(m:Mechanics, ski:Runner, side:number, heading:number,
  b=.71*m.bank.angle, shift=HIP_LEVER*Math.sin(m.bank.angle), roll=ski.roll.angle) {
  const rel=ski.yaw-heading;
  const compact=clamp((m.trunk.angle-.39)/.70,0,1);
  const ax=ANKLE_ABOVE_BASE*Math.sin(roll);
  const ay=ANKLE_ABOVE_BASE*Math.cos(roll);
  const az=-.048*Math.cos(ski.pitch)-ay*Math.sin(ski.pitch);
  const dx=shift+side*.1143*Math.cos(b)+.0095*Math.sin(b)
    -(side*STANCE_HALF+ax*Math.cos(rel)+az*Math.sin(rel));
  const dz=-.165-.12*compact+.0544-(-ax*Math.sin(rel)+az*Math.cos(rel));
  const dyOffset=-.01-side*.1143*Math.sin(b)+.0095*Math.cos(b)-(ay*Math.cos(ski.pitch)-.048*Math.sin(ski.pitch));
  return {dx,dz,dyOffset};
}

/** Project relative velocities onto the equipped knee's length interval.
 * The impulse on each boot is equal and opposite to that on the pelvis. */
function constrainLegs(m:Mechanics,heading:number,h:number,bank?:number,shift?:number) {
  for(let iteration=0;iteration<3;iteration++) for(const [i,ski] of m.skis.entries()){
    const {dx,dz,dyOffset}=legOffsets(m,ski,stanceSign(i),heading,bank,shift);
    const dy=m.pelvisY-ski.y+dyOffset;
    const heightAt=(angle:number)=>Math.sqrt(Math.max(0,THIGH**2+SHANK**2+2*THIGH*SHANK*Math.cos(angle)-dx*dx-dz*dz));
    const low=heightAt(JOINT.knee.max), high=heightAt(JOINT.knee.min);
    const relative=m.vy-ski.vy;
    const allowed=clamp(relative,(low-dy)/h,(high-dy)/h);
    const impulse=(allowed-relative)/(1/ATHLETE_MASS+1/SKI_SYSTEM_MASS);
    m.vy+=impulse/ATHLETE_MASS;
    ski.vy-=impulse/SKI_SYSTEM_MASS;
  }
}

/** Looks (s, and how many) at the snow ahead for its hollows and crests, and
 * speed (m/s) under which they press nothing. */
const DIP_AHEAD_S=.5, DIP_LOOKS=8, DIP_FROM_MS=4;
/** Knee angles (rad) the racer plans to keep his legs between: the outside one at
 * its longest, behind a crest, and the inside one at its shortest, on a bump. */
const LEG_LONG=.7, LEG_SHORT=2;
/** Vertical acceleration (m/s²) he gives his body: from legs that give way under
 * him to legs at their strongest. */
const LEAST_PUSH=-8, MOST_PUSH=45;
/** The jump key: he springs off his legs. He pushes his body up (m/s²) until it
 * rises this fast (m/s), his legs are almost straight (rad) or the time (s) is up. */
const SPRING=16, SPRING_UP=2.3, SPRING_KNEE=.5, SPRING_S=.35;
/** Knee angle (rad) he lands with, and time (s) his legs take to come to it. */
const FLIGHT_KNEE=.75, FLIGHT_SET_S=.05;
/** Time the leg muscles take to follow a command (s), and to answer in a landing
 * they were tensed for beforehand. */
const MUSCLE_LAG_S=.038, TENSED_LAG_S=.008;
/** Share of the force lost when the legs, folded to the stop, open again. */
const FLESH_LOSS=.85;

/** Time (s) the leg muscles take to follow a command now. */
const muscleLag=(m:Mechanics)=>MUSCLE_LAG_S+(TENSED_LAG_S-MUSCLE_LAG_S)*(1-(m.edgeReady??1));

/** Height (m) of the hips over the boots under which thigh and calf press on each other. */
const HIP_LOW=.34;
/** Bend of his knees (rad), straight on and leaning, and of his back once he
 * stands up behind the line. */
const UPRIGHT_KNEES=[.4,.75] as const, UPRIGHT_TRUNK=.14;
/** Bend (rad) he aims for in the outside knee between two turns, in the middle
 * of one, and in both in his tuck. Alhammoud et al. (2020) measured 87/78/82/85°
 * at the change of edges and 51/48/53/52° at the longest (SL/GS/SG/DH). In a
 * tuck the thighs lie almost along the snow: each degree they stand up costs
 * more air than one of the back (Elfmark et al. 2021). */
const KNEES:Record<PhysicsDiscipline,readonly [number,number,number]>={SL:[1,1.1,1.24],GS:[.85,.83,1.09],SG:[1.2,.95,1.66],DH:[1.3,.95,1.74]};
/** Edge angle of the skis for a lean of one: they are tilted more than the body. */
const EDGE_OVER_LEAN=1.15;
/** Height (m) of the hips over the skis with this lean and this knee (rad): the
 * outside one, or the inside one. `tilt`: how far (rad) the perpendicular of the
 * snow leans to the side he leans to; the outside foot then stands higher. */
function hipsAt(m:Mechanics,lean:number,knee:number,outside:boolean,tilt=0) {
  const {dx,dz,dyOffset}=legOffsets(m,LEVEL_SKI,outside?-1:1,0,.71*lean,HIP_LEVER*Math.sin(lean),EDGE_OVER_LEAN*lean);
  return Math.sqrt(Math.max(.01,legLength(knee)**2-dx*dx-dz*dz))-dyOffset+(outside?1:-1)*STANCE_HALF*Math.tan(tilt);
}
/** Time (s) he takes to feel how much of their arc his skis give. */
const GIVES_S=.25;
/** Moments on each side of one over which he reads how the snow curves, and
 * moments between two looks at its slope. */
const CURVE_LOOKS=4, SLOPE_LOOKS=4;
/** How closely (1/s) his hips follow the snow itself: a bump that comes slower
 * than this lifts him, his legs take up a quicker one. */
const EASE=5.2;
/** Weight of the snow so many moments before and after one in the height he
 * keeps over it: the least-effort way (sum of squared accelerations) over a
 * ground he has seen and sees coming. */
const EASED=(()=>{
  const a=EASE/Math.SQRT2*AHEAD_STEP_S, w=Array.from({length:17},(_,k)=>Math.exp(-a*k)*(Math.cos(a*k)+Math.sin(a*k))), sum=2*w.reduce((x,y)=>x+y,0)-w[0];
  return w.map(v=>v/sum);
})();
/** The snow on his way, on the arcs he expects of his skis. */
function snowAhead(s:SkierState,c:Track,arcs:readonly number[],speed:number,course:number,turning:number):SnowAhead {
  const run=speed*AHEAD_STEP_S, all:number[]=[], tilt:number[]=[], base=terrainHeight(s.x,s.z,c), BACK=EASED.length-1;
  for(let k=1,way=course,x=s.x,z=s.z;k<=BACK;k++) {
    way-=turning*AHEAD_STEP_S; x-=run*Math.sin(way); z-=run*Math.cos(way);
    all.unshift(terrainHeight(x,z,c)-base);
  }
  let gx=0,gz=0;
  for(let k=0,way=course,x=s.x,z=s.z;k<=LOOKS+CURVE_LOOKS;k++) {
    if(k) { way+=arcs[Math.min(k-1,arcs.length-1)]/Math.max(3,speed)*AHEAD_STEP_S; x+=run*Math.sin(way); z+=run*Math.cos(way); }
    all.push(terrainHeight(x,z,c)-base);
    if(k>LOOKS) continue;
    if(k%SLOPE_LOOKS===0) [gx,gz]=gradient(x,z,c);
    tilt.push(-Math.atan(gx*Math.cos(way)-gz*Math.sin(way)));
  }
  const span=(CURVE_LOOKS*AHEAD_STEP_S)**2, last=all.length-1, end=all[last]-all[last-1], at=(k:number)=>k<=last ? all[k] : all[last]+end*(k-last);
  return {high:all.slice(BACK,BACK+LOOKS+1),lifts:tilt.map((_,k)=>(all[BACK+k-CURVE_LOOKS]+all[BACK+k+CURVE_LOOKS]-2*all[BACK+k])/span),tilt,
    eased:tilt.map((_,k)=>EASED.reduce((sum,w,j)=>sum+w*(j ? at(BACK+k-j)+at(BACK+k+j) : at(BACK+k)),0))};
}
/** Length of a leg, and height of its hip over the boot (m), with this lean. */
function legSpan(m:Mechanics,i:number,heading:number,lean:number) {
  const leg=m.skis[i], {dx,dz,dyOffset}=legOffsets(m,leg,stanceSign(i),heading,.71*lean,HIP_LEVER*Math.sin(lean)), dy=m.pelvisY-leg.y+dyOffset;
  return [Math.hypot(dx,dy,dz),dy];
}
/** Edge angle (rad) of the skis, the loaded one counting most. */
const edgeOf=(m:Mechanics)=>{
  const load=m.skis[0].load+m.skis[1].load;
  return load>1 ? m.skis.reduce((sum,k)=>sum+(k.roll.angle-k.neutralRoll)*k.load,0)/load : 0;
};
/** Slants of the body (side distance over height) between two entries below. */
const SLANT_STEP=.1, SLANTS=25;
/** Slant from which the outside leg is as long as in the middle of a turn. */
const LONG_SLANT:Record<PhysicsDiscipline,number>={SL:1.1,GS:1.1,SG:.9,DH:.65};
/** Height (m) of the hips over the skis for each slant of the body: the one
 * where, balanced on this slant, his outside knee has the bend he aims for. */
function balancedHeights(m:Mechanics,between:number,turned:number,long:number) {
  const kept=m.aims;
  if(kept && Math.abs(kept.between-between)<.002 && kept.turned===turned) return kept.high;
  const high=Array.from({length:SLANTS},(_,i)=>{
    const slant=i*SLANT_STEP, k=clamp(slant/long,0,1), knee=clamp(between+(turned-between)*k*k*(3-2*k),JOINT.knee.min,JOINT.knee.max);
    let low=.2, top=1;
    for(let n=0;n<14;n++) { const h=.5*(low+top); if(hipsAt(m,Math.asin(Math.min(Math.sin(MOST_LEAN),slant*h/HIP_LEVER)),knee,true)>h) low=h; else top=h; }
    return .5*(low+top);
  });
  m.aims={between,turned,high};
  return high;
}
/** Share of his edge the racer dares at this speed (m/s). */
const edgeAuthority=(v:number)=>.20+.80*clamp((v-1)/6,0,1);
/** Radius of the arc the skis follow over that of their sidecut at the same edge
 * angle. In giant slalom Spörri et al. (2016) measured 1.2 to 1.5 on 30 to 40 m
 * skis; no measure was found for the speed events. */
export const ARC_WIDTH:Record<PhysicsDiscipline,number>={SL:1,GS:1.5,SG:1.9,DH:1.8};
/** Slow, a skier does not wait for the sidecut to turn him: his legs turn the
 * skis, which skid. Side acceleration (m/s²) and least radius (m) of such a
 * turn, how far the skis then point inside the way they go (rad), how quickly
 * the legs give or leave it (s), and the steer that calls for them: a gentle
 * turn stays carved, and costs no speed. */
const SKID_TURN=7, SKID_LEAST_M=3.5, SKID_ACROSS=.15, SKID_S=.12, SKID_STEER=[.3,.7] as const;
/** How firmly the hips keep the two skis parallel: N·m per rad, per rad/s, at most. */
const HOLD_K=900, HOLD_C=60, HOLD_MOST=160;
/** Skis flat on level snow. */
const LEVEL_SKI={yaw:0,pitch:0,roll:{angle:0}} as unknown as Runner;
/** Share of the support each leg takes: the outside one most of it. */
const shareOf=(angle:number,side:number,braking:number)=>.5-side*(OUTSIDE_SHARE-.24*braking)*Math.sin(angle);

function legForce(m:Mechanics, ski:Runner, side:number, support:number, heading:number, dt:number,share:number) {
  // Coupled knee coordinate. Virtual work: F_axial * dL = -tau_knee * dtheta.
  const {dx:lateral,dz:foreAft,dyOffset}=legOffsets(m,ski,side,heading);
  const dy=m.pelvisY-ski.y+dyOffset;
  const length = Math.max(.18,Math.hypot(lateral,dy,foreAft));
  const knee = kneeFromLength(length);
  const lever = kneeMomentArm(knee,length), upright=Math.max(.2,dy/length);
  const relativeSpeed = (m.vy-ski.vy)*dy/length;
  const reducedMass = 1/(1/SKI_SYSTEM_MASS + 1/ATHLETE_MASS);
  const deepFlexion = clamp((knee-1.10)/.85,0,1);
  const damping = JOINT.knee.damping*(1+2*deepFlexion)/(lever*lever);
  // Off the snow there is no weight left to hold: he brings his knees to the
  // bend he lands with, instead of stretching his legs to the stop.
  const air=clamp((m.airTime??0)/FLIGHT_SET_S,0,1);
  const lengtheningRate=Math.max(0,-relativeSpeed)/lever;
  const eccentricGain=1+.45*lengtheningRate/(3+lengtheningRate);
  const viscous = damping*relativeSpeed/(1+dt*damping/reducedMass);
  const push=(1-air)*(share*support/upright+viscous)*lever/eccentricGain+air*JOINT.knee.stiffness*(knee-FLIGHT_KNEE);
  const requested=clamp(push,-64,JOINT.knee.maxTorque);
  // Antagonist groups share a co-contraction demand on loaded, unstable
  // snow. Internal tendon tension can rise without net extension torque.
  const tonic=Math.min(14,ski.load*.018);
  // He sees the snow come up under a jump and tenses his legs beforehand.
  const activation=1-Math.exp(-dt/muscleLag(m));
  // The lag is on the push he wants, not on the moment: he knows his own leg,
  // and as the knee bends the same push takes more and more moment. Left to the
  // lag, each leg gave way as it folded and overshot as it stretched, and a long
  // turn went up and down without end.
  const effort=ski.effort=(ski.effort??requested/lever)+(requested/lever-(ski.effort??requested/lever))*activation;
  const tone=ski.tone=(ski.tone??tonic)+(tonic-(ski.tone??tonic))*activation;
  ski.quadricepsMoment=Math.min(JOINT.knee.maxTorque,Math.max(0,effort*lever))+tone;
  ski.hamstringMoment=Math.min(64,Math.max(0,-effort*lever))+tone;
  const patellarArm=.036+.012*Math.sin(knee);
  // Extensor force rises with lengthening velocity on compression. The
  // bounded multiplier is a calibration parameter for the whole muscle group.
  ski.tendonForce=ski.quadricepsMoment*eccentricGain/patellarArm;
  ski.tendonStretch=ski.tendonForce/900_000;
  ski.kneeTorque=ski.tendonForce*patellarArm-ski.hamstringMoment;
  // Passive terminal stiffness and tensile retention permit a ski to unload in flight.
  // Folded to the stop, thighs against the chest: flesh gives back little of
  // what crushed it.
  const spring=1-FLESH_LOSS*clamp((m.vy-ski.vy)/.5,0,1);
  const terminal = 19500*Math.min(0,THIGH+SHANK-.012-length) + 11000*spring*Math.max(0,.39-length);
  const axial = clamp(ski.kneeTorque/lever - viscous + terminal,-1800,3900);
  ski.axialForce = axial;
  ski.knee = knee;
  return axial*dy/length + 24000*spring*Math.max(0,HIP_LOW*Math.cos(m.bank.angle)-dy);
}

/** One reduced multibody step. The two foot centres share the transverse stance
 * constraint. Contact, heave, pitch, bending, torsion, roll and yaw are per ski.
 * Terrain samples are refreshed every outer tick and transported within it. */
export function stepAthlete(s:SkierState,input:Controls,e:RaceEquipment,c:Track,dt:number,
  grip:number,ice:number,depth:number,discipline:PhysicsDiscipline) {
  const m = s.mechanics ??= init(s,c);
  const profile = DISCIPLINE_PHYSICS[discipline];
  const [gx,gz] = gradient(s.x,s.z,c);

  const startX=s.x,startZ=s.z,oldSpeed=Math.hypot(s.vx,s.vz);
  const sidecut=e.radius*ARC_WIDTH[discipline], asked=Math.abs(clamp(input.steer,-1,1)), skidded=Math.max(SKID_LEAST_M,oldSpeed**2/SKID_TURN)/Math.max(.05,asked);
  const legs=m.legsTurn=(m.legsTurn??0)+(clamp((asked-SKID_STEER[0])/(SKID_STEER[1]-SKID_STEER[0]),0,1)*clamp(1-skidded/(sidecut*Math.cos(edgeOf(m))),0,.95)-(m.legsTurn??0))*(1-Math.exp(-dt/SKID_S)), arcRadius=sidecut*(1-legs);
  const oldAir=s.height>0 || (s.normalForceLeft+s.normalForceRight===0), previousVy=m.vy;
  // Slow, the racer pushes on his poles instead of tucking.
  const plant=!input.brake && polesPushing(m,oldSpeed,!!input.push,input.tuck);
  const tuck = input.tuck && !input.brake && !plant ? 1 : 0;
  const steer = clamp(input.steer,-1,1);
  const measured=measuredTerrain(c);
  function groundPlane(x:number,z:number,triangle=measured?.triangleId(x,z)) {
    const [gx,gz]=gradient(x,z,c);
    const invN=1/Math.hypot(gx,1,gz);
    return {x,z,triangle,h:terrainHeight(x,z,c),gx,gz,nx:-gx*invN,ny:invN,nz:-gz*invN};
  }
  const terrainAt = m.skis.map((ski,i) => {
    const side=stanceSign(i)*STANCE_HALF;
    const x0=s.x+side*Math.cos(s.heading), z0=s.z-side*Math.sin(s.heading);
    if(ski.load>10 || s.height<.008) {
      const [dx,dz]=gradient(x0,z0,c);
      const along=dx*Math.sin(ski.yaw)+dz*Math.cos(ski.yaw);
      ski.neutralRoll=Math.atan(-(dx*Math.cos(ski.yaw)-dz*Math.sin(ski.yaw))/Math.hypot(1,along));
    }
    return STATIONS.map(u=>{
      const z=u*.5*e.length*RUNNING_FRACTION;
      const roll=sectionRoll(z,e.length,ski.roll.angle,ski.twist.angle);
      const ox=.5*skiWidth(z,e)*Math.tanh((roll-ski.neutralRoll)*18),y=sectionHeight(z,e.length,ski.bend);
      const across=ox*Math.cos(roll)+y*Math.sin(roll),up=y*Math.cos(roll)-ox*Math.sin(roll);
      const forward=z*Math.cos(ski.pitch)-up*Math.sin(ski.pitch);
      const x=x0+Math.sin(ski.yaw)*forward+across*Math.cos(ski.yaw);
      const zz=z0+Math.cos(ski.yaw)*forward-across*Math.sin(ski.yaw);
      return groundPlane(x,zz);
    });
  });
  // Snow the racer is about to ride, along his present arc.
  const ahead:number[]=[];
  if(oldSpeed>DIP_FROM_MS) {
    const course=Math.atan2(s.vx,s.vz), turn=clamp(m.travelRate??0,-1.5,1.5);
    for(let k=1;k<=DIP_LOOKS;k++) {
      const t=DIP_AHEAD_S*k/DIP_LOOKS, along=course+turn*t/2, d=oldSpeed*t;
      ahead.push(terrainHeight(s.x+d*Math.sin(along),s.z+d*Math.cos(along),c));
    }
  }
  // Compression: how much harder (above 1) or softer the snow is about to
  // press the skis than on an even slope, from the slope the racer is about to
  // ride and the vertical speed his body has now. The same edge then turns that
  // much tighter, two to three times at the foot of a wall: the skis dived into
  // the turn. The athlete sees it coming and eases the edges, or sets them more
  // over a crest, so that a command keeps giving the turn it gives elsewhere.
  const lookS=DIP_AHEAD_S/DIP_LOOKS, rise=ahead.length ? (ahead[COMPRESSION_LOOK]-ahead[COMPRESSION_LOOK-2])/(2*lookS) : 0;
  // Tipping into a turn lowers the hips too, and presses nothing: that part of
  // the reading is left out, never turned into its opposite.
  const read=rise-m.vy, tipping=-(m.pelvisY-(m.skis[0].y+m.skis[1].y)*.5)*Math.tan(m.bank.angle)*m.bank.speed;
  const felt=read*tipping<0 ? Math.sign(read)*Math.max(0,Math.abs(read)-Math.abs(tipping)) : read;
  const pressed=oldAir || !ahead.length ? 1 : clamp(1+felt/(lookS*COMPRESSION_LOOK*GRAVITY),COMPRESSION[0],COMPRESSION[1]);
  m.compression=(m.compression??1)+(pressed-(m.compression??1))*(1-Math.exp(-dt/COMPRESSION_LAG));
  if (input.jump && !s.jumpHeld && !oldAir && oldSpeed>3 && m.extension<=0) m.extension=SPRING_S;
  s.jumpHeld=input.jump;
  // Where he takes his body over the coming moments (body-path.ts): the turns he
  // expects of his skis, the snow on their way, and the height each lean calls for.
  const authority=edgeAuthority(oldSpeed);
  // With no line in mind, he expects the turn of the edge he asks for, less what
  // he feels the skis hold back of it.
  const setEdge=edgeOf(m), geometric=carveLateral(oldSpeed,Math.abs(setEdge),arcRadius);
  if(geometric>3 && setEdge*steer>0 && Math.abs(setEdge)>.7*Math.abs(steer)*authority*profile.maxEdgeRad)
    m.gives=(m.gives??1)+(clamp(Math.sign(setEdge)*oldSpeed*(m.travelRate??0)/geometric,.5,1.1)-(m.gives??1))*(1-Math.exp(-dt/GIVES_S));
  // Once he flies, there is no turn to lean into before he lands.
  const flies=oldAir && (s.height>ALOFT_M || (m.airTime??0)>ALOFT_S);
  const arcs=flies ? new Array<number>(LOOKS+1).fill(0)
    : input.ahead??new Array<number>(LOOKS+1).fill(Math.sign(steer)*(m.gives??1)*carveLateral(oldSpeed,Math.abs(steer)*authority*profile.maxEdgeRad,arcRadius));
  const travelNow=oldSpeed>2 ? Math.atan2(s.vx,s.vz) : s.heading;
  const snow=snowAhead(s,c,arcs,oldSpeed,travelNow,oldSpeed>2 ? clamp(m.travelRate??0,-3,3) : 0);
  // He sets no more edge than the turn his body can lean against: with more, the
  // skis went off under him and threw him out of the turn.
  const against=mostArc(GRAVITY,Math.sign(steer)*(snow.tilt[0]??0)), edgeMost=Math.max(MOST_LEAN,Math.acos(clamp((m.gives??1)*oldSpeed**2/(arcRadius*against),0,1)));
  m.gain=(m.gain??0)+(m.speedChange-(m.gain??0))*(1-Math.exp(-dt/.1));
  // Speeding up down the slope, he weighs less on his skis.
  const settle=clamp((gx*Math.sin(travelNow)+gz*Math.cos(travelNow))*m.gain,-4,4), weight=GRAVITY+settle;
  const straightBraking=input.brake ? 1-(m.skidding??0) : 0, feetShare=m.skis.map((_,i)=>shareOf(m.bank.angle,stanceSign(i),straightBraking));
  const stand=clamp(input.stand??0,0,1), upright=(racing:number,standing:number)=>racing+(standing-racing)*stand;
  const turned=upright(KNEES[discipline][1],UPRIGHT_KNEES[1]), fold=upright(KNEES[discipline][tuck ? 2 : 0]+(plant?pushPosture(m)[1]:0),UPRIGHT_KNEES[0]), lag=muscleLag(m), late=(m.heave??0)-settle;
  const above=m.pelvisY-feetShare[0]*m.skis[0].y-feetShare[1]*m.skis[1].y, rising=m.vy-feetShare[0]*m.skis[0].vy-feetShare[1]*m.skis[1].vy;
  const aims=balancedHeights(m,fold,turned,LONG_SLANT[discipline]);
  const plan=m.plan=planBody(m.plan,arcs,BODY_LEVER*Math.sin(m.bank.angle),above+rising*lag+.5*late*lag*lag,rising+late*lag+snow.high[1]/AHEAD_STEP_S,
    snow,(slant,tilt)=>{
      // The same posture as on level snow, turned with it.
      const lean=Math.atan(slant), over=lean-tilt, at=Math.min(Math.tan(Math.min(1.4,Math.abs(over)))/SLANT_STEP,aims.length-1.001), i=Math.floor(at);
      return (aims[i]+(aims[i+1]-aims[i])*(at-i))*Math.cos(lean)/Math.cos(Math.min(1.4,Math.abs(over)));
    },
    (d,tilt)=>{ const lean=Math.asin(Math.min(1,d/BODY_LEVER)); return [hipsAt(m,lean,LEG_SHORT,false,tilt),hipsAt(m,lean,LEG_LONG,true,tilt)]; },weight,EFFORT[discipline]);
  const steps=Math.max(1,Math.ceil(dt*360-1e-8)), h=dt/steps;
  let sideForce=0, slip=0, maxShock=0, impactSpeed=0, snowForward=0, snowUp=0, poles={forward:0,up:0,moment:0};
  for(let n=0;n<steps;n++) {
    // The trunk supplies balance and modifies drag through its actual flexion.
    // The athlete inclines into the arc the edge being set will carve; the
    // snow force follows within the edge change instead of gating it.
    const beside=BODY_LEVER*Math.sin(m.bank.angle), next=clamp(beside+AHEAD_STEP_S*BODY_LEVER*Math.cos(m.bank.angle)*m.bank.speed,-.95*BODY_LEVER,.95*BODY_LEVER);
    const leanRate=(plan.q[1]-plan.p[1]*next)/Math.sqrt(BODY_LEVER**2-next*next);
    m.bank.speed+=clamp((leanRate-m.bank.speed)*(1-Math.exp(-h/LEAN_LAG)),-LEAN_ACC*h,LEAN_ACC*h);
    // The foot outside the turn stays within the leg's reach: he leans as fast as his hips come down.
    if(m.bank.angle*m.bank.speed>0) {
      const to=Math.sign(m.bank.speed), i=to>0 ? 0 : 1, leg=m.skis[i], E=.01;
      const [now,dy]=legSpan(m,i,s.heading,m.bank.angle), grows=(legSpan(m,i,s.heading,m.bank.angle+to*E)[0]-now)/E;
      if(grows>.05) m.bank.speed=to*Math.min(Math.abs(m.bank.speed),Math.max(0,((legLength(LONGEST)-now)/REACH_S-dy/now*(m.vy-leg.vy))/grows));
    }
    // And he comes out of a lean as fast as his hips rise: the skis cannot run in
    // under him faster than his legs fold.
    else if(m.bank.angle*m.bank.speed<0) for(const i of [0,1]) {
      const to=Math.sign(m.bank.speed), leg=m.skis[i], E=.01;
      const [now,dy]=legSpan(m,i,s.heading,m.bank.angle), grows=(legSpan(m,i,s.heading,m.bank.angle+to*E)[0]-now)/E;
      if(grows<-.05) m.bank.speed=to*Math.min(Math.abs(m.bank.speed),Math.max(0,((now-legLength(SHORTEST))/REACH_S+dy/now*(m.vy-leg.vy))/-grows));
    }
    m.bank.angle+=h*m.bank.speed;
    const wayNow=oldSpeed>2 ? Math.atan2(s.vx,s.vz) : s.heading, wayWas=m.way??wayNow, way=m.way=wayWas+clamp(angleDiff(wayNow,wayWas),-LEAN_TURN*h,LEAN_TURN*h);
    const out=BODY_LEVER*Math.sin(m.bank.angle), outRate=BODY_LEVER*Math.cos(m.bank.angle)*m.bank.speed, wayRate=oldSpeed>2 ? clamp(m.travelRate??0,-4,4) : 0;
    const sway=m.sway??={x:out*Math.cos(way),z:-out*Math.sin(way),vx:0,vz:0}, swayX=sway.vx, swayZ=sway.vz, soft=1+2*SWAY_RATE*h+SWAY_RATE*SWAY_RATE*h*h;
    const aimX=out*Math.cos(way), aimZ=-out*Math.sin(way), aimVx=outRate*Math.cos(way)-out*wayRate*Math.sin(way), aimVz=-outRate*Math.sin(way)-out*wayRate*Math.cos(way);
    sway.vx=(sway.vx+h*(SWAY_RATE*SWAY_RATE*(aimX-sway.x)+(2*SWAY_RATE+SWAY_RATE*SWAY_RATE*h)*aimVx))/soft;
    sway.vz=(sway.vz+h*(SWAY_RATE*SWAY_RATE*(aimZ-sway.z)+(2*SWAY_RATE+SWAY_RATE*SWAY_RATE*h)*aimVz))/soft;
    sway.x+=h*sway.vx; sway.z+=h*sway.vz;
    const [pushTrunk]=pushPosture(m);
    drive(m.trunk,JOINT.trunk,plant?pushTrunk:upright(.39+.70*tuck-.16*Math.abs(m.bank.angle),UPRIGHT_TRUNK),
      clamp(-m.speedChange*.37,-8,8),h);
    drive(m.counter,JOINT.counter,-.48*m.bank.angle,clamp(-s.yawRate*2,-8,8),h);
    let fx=0,fz=0,bodySupport=0,stanceYawMoment=0;
    sideForce=0; slip=0; snowForward=0; snowUp=0;
    if(plant) {
      poles=pushArms(m,s,c,profile.startPush,oldSpeed,h);
      fx+=poles.forward*Math.sin(s.heading);fz+=poles.forward*Math.cos(s.heading);bodySupport+=poles.up;
    } else releasePoles(m);
    const separation=angleDiff(m.skis[0].yaw,m.skis[1].yaw);
    const relativeRate=m.skis[0].yawRate-m.skis[1].yawRate;
    // Equal/opposite hip internal-rotation torques. The upper body carries
    // the reaction. The shorter events allow a larger pelvic dissociation.
    const short=discipline==="SL"?1:discipline==="GS"?.55:.12;
    const grounded=m.skis[0].load+m.skis[1].load>15;
    // Airborne for more than a bump, the athlete flattens the skis and sets
    // the edges again over about 0.1 s after landing (DH jump technique),
    // instead of touching down on a carving edge.
    m.airTime=grounded?0:(m.airTime??0)+h;
    const readyGoal=m.airTime>ALOFT_S?0:1, ready=m.edgeReady??1;
    const edgeReady=ready+(readyGoal-ready)*(1-Math.exp(-h/(readyGoal<ready?.08:.06)));
    m.edgeReady=edgeReady;
    // The pelvis keeps facing the mean direction of the rhythm while the skis
    // swing beneath it (counter-rotation). Tying the target to the steering
    // command made it reverse at every edge change and saturate the 36° stop,
    // whose impulse then yawed the skis out of the new turn.
    const travel=Math.atan2(s.vx,s.vz);
    const facing=angleDiff(travel,m.course);
    if(oldSpeed>2) m.course+=facing*(1-Math.exp(-h/COURSE_LAG[discipline]));
    const share=SWING_SHARE[discipline];
    const swing=share*angleDiff(s.heading,m.course), goal=grounded ? clamp(swing,-.52,.52) : 0;
    const skew=angleDiff(s.heading,m.axial.angle);
    // How fast the hips turn against the skis, beyond what keeps them facing the
    // rhythm: damped whole, they were dragged along by each turn, and stood at
    // their stop, across the way, when the next one asked for them.
    const skisTurn=(m.skis[0].yawRate+m.skis[1].yawRate)*.5;
    const rate=skisTurn-m.axial.speed-(grounded && Math.abs(swing)<.52 ? share*(skisTurn-facing/COURSE_LAG[discipline]) : 0);
    // The skid is the one of the loaded ski: a light inside ski can splay
    // apart without the athlete's pivot reading it as a skid.
    const loadShare=(m.skis[0].load+20)/(m.skis[0].load+m.skis[1].load+40);
    const headingSlip=angleDiff(s.heading,travel);
    const slipAngle=angleDiff(m.skis[1].yaw+loadShare*angleDiff(m.skis[0].yaw,m.skis[1].yaw),travel);
    // A skid still pointing into the old turn while the athlete steers the
    // other way: 0 (none) .. 1.
    const leftover=grounded ? clamp(-Math.sign(steer)*slipAngle/LEFTOVER_ANGLE,0,1)*Math.min(1,Math.abs(steer)/LEFTOVER_STEER) : 0;
    // Soft snow is cut deeper for the same side force.
    const groove=turnLoss(e.length,e.radius)*(1+depth);
    // Too fast for what comes, he turns his skis a little further than he
    // travels: wide open as the turn starts, almost closed once it is loaded.
    const onEdge=edgeOf(m), turnedTo=Math.sign(onEdge);
    m.turning=turnedTo===m.turnedTo ? (m.turning??0)+h : 0; m.turnedTo=turnedTo;
    const opened=1-clamp(m.turning/ATTACK_S[discipline],0,1);
    const set=grounded ? clamp((Math.abs(onEdge)-.12)/.3,0,1) : 0;
    const skidding=m.skidding=(m.skidding??0)+((input.brake ? set*clamp((Math.abs(steer)-BRAKED_STEER[0])/(BRAKED_STEER[1]-BRAKED_STEER[0]),0,1) : 0)-(m.skidding??0))*(1-Math.exp(-h/BRAKE_SET_S));
    const checking=clamp(input.check??0,0,1)*set*(ATTACK_LATE+(ATTACK_EARLY[discipline]-ATTACK_LATE)*opened*opened*(3-2*opened));
    const attack=m.attack=(m.attack??0)+(turnedTo*Math.max(checking,skidding*(input.across??BRAKE_ATTACK),SKID_ACROSS*set*Math.min(1,2*legs))-(m.attack??0))*(1-Math.exp(-h/.05)), tilt=Math.sin(Math.abs(attack)), bite=Math.cos(attack);
    m.travelRate=(m.travelRate??0)+(angleDiff(travel,m.travel??travel)/h-(m.travelRate??0))*(1-Math.exp(-h/.03));
    m.travel=travel;
    const edgeNow=Math.max(...m.skis.map(k=>Math.abs(k.roll.angle-k.neutralRoll)));
    const flatness=1-clamp(edgeNow/FLAT_EDGE,0,1);
    const skidGoal=steer*.28;
    const slipRate=m.slipRate=(m.slipRate??0)+(angleDiff(slipAngle,m.slip??slipAngle)/h-(m.slipRate??0))*(1-Math.exp(-h/.03));
    m.slip=slipAngle;
    // Fore/aft steering of a skid left from the old turn at an edge change: the
    // skis line up with the travel before the new edge can be set.
    const skidSteer=clamp((skidGoal-slipAngle-LINE_UP_DAMPING*slipRate)/.2,-1,1)*Math.tanh(slipAngle/.05);
    const steeringMoment=grounded && oldSpeed>2 ? (short+(1-short)*leftover)*120*(1+FLAT_STEER*flatness*leftover)*(skidGoal-(headingSlip+leftover*(slipAngle-headingSlip))) : 0;
    // In flight the hip rotators turn the skis back toward the direction of
    // travel; the pelvis takes the reaction, so total angular momentum holds.
    const skiRate=(m.skis[0].yawRate+m.skis[1].yawRate)*.5;
    const flightAlign=-(160*angleDiff(s.heading,travel)+25*skiRate);
    // The pelvis lags behind the skis in the turn and catches up at its end.
    // Loosely damped, it swung past them: once the command was let go it
    // dragged the light skis 10 to 20° further into the old turn. The athlete
    // who lets go of the turn stops that swing (critical damping).
    const settling=HIP_DAMPING+(2*Math.sqrt(HIP_STIFFNESS*PELVIS_INERTIA)-HIP_DAMPING)*(1-Math.min(1,Math.abs(steer)/RELEASED_STEER));
    const yawDemand=clamp(!grounded?flightAlign:HIP_STIFFNESS*(1-leftover)*(goal-skew)-settling*rate*(1-LEFTOVER_LOOSE*leftover)+steeringMoment,-95,95);
    m.axial.torque+=(yawDemand-m.axial.torque)*(1-Math.exp(-h/.035));
    m.axial.speed-=h*m.axial.torque/PELVIS_INERTIA;
    // Skis left across the travel, flat, with the hips already at their stop:
    // the hip muscles only turn the pelvis and the skis against each other, so
    // nothing lines them up again. The athlete leans on the poles for that.
    const stranded=leftover*clamp((Math.abs(slipAngle)-STRANDED_ANGLE[0])/STRANDED_ANGLE[1],0,1);
    m.axial.speed-=h*stranded*(Math.sign(slipAngle)*POLE_YAW_MOMENT+POLE_YAW_DAMPING*m.axial.speed)/PELVIS_INERTIA;

    const straightBrake=input.brake ? 1-skidding : 0;
    if(m.extension>0 && (!grounded || rising>SPRING_UP || Math.min(m.skis[0].knee,m.skis[1].knee)<SPRING_KNEE)) m.extension=0;
    const wanted=clamp(settle+(m.extension>0 ? Math.max(plan.wanted,SPRING) : plan.wanted),LEAST_PUSH,MOST_PUSH);
    const transfer=input.transfer??0;
    const changing=grounded && !oldAir && !input.brake && !input.jump && !plant && m.extension<=0
      && transfer*steer>0 && transfer*m.bank.speed>0;
    const effort=changing ? Math.min(1,2*Math.abs(transfer)) : 0;
    // Slalom cross-under. As his skis sweep under him, let the knees
    // fold instead of extending hard enough to launch him off the snow.
    // Blend in from 1 to 2.5 rad/s of roll, fading to zero as he comes
    // upright. Retain the usual support for long speed-event turns.
    const retract=discipline==="SL" && changing ? effort
      * clamp((Math.abs(m.bank.speed)-1)/1.5,0,1)
      * clamp(-Math.sign(transfer)*m.bank.angle/.25,0,1) : 0;
    const held=ATHLETE_MASS*Math.max(0,GRAVITY+wanted-retract*(wanted-LEAST_PUSH));
    // Near upright, move effort between the knees one muscle lag ahead.
    // Redistribute at most .43 * .14 ≈ 6% of the requested support.
    // Joint limits and contact still determine both actual ski loads.
    const lead=changing ? clamp(m.bank.speed*muscleLag(m),-.14,.14)
      * effort*Math.max(0,1-Math.abs(m.bank.angle)/.5) : 0;
    const supportAngle=m.bank.angle+lead;
    for(const [i,ski] of m.skis.entries()) {
      const side=stanceSign(i);
      const axial=legForce(m,ski,side,held,s.heading,h,shareOf(supportAngle,side,straightBrake));
      bodySupport+=axial;
      const speedAuthority=edgeAuthority(oldSpeed);
      const edgeGoal=edgeReady*clamp(steer*speedAuthority*profile.maxEdgeRad,-edgeMost,edgeMost)
        *(1-straightBrake*(discipline==='SL' || discipline==='GS' ? .05 : .18))*(side*steer>0?.90:1);
      const easedEdge=Math.atan(Math.tan(edgeGoal)/m.compression!);
      // A trained athlete does not tip onto the edge the skis are still
      // sliding toward (the old turn's skid): that edge would catch. The new
      // edge is set as the sideslip toward it dies out.
      let towardEdge=0;
      for(const c of ski.contacts) towardEdge+=(c.vSide??0)*Math.sign(edgeGoal)/ski.contacts.length;
      // The catch depends on the angle of the slide, not on its speed. At
      // 25 m/s a 1.5 m/s sideslip is a 3.4° carving slip, not a catch, yet
      // the 0.3-1.5 m/s band kept the new edge flat for up to 0.8 s after a
      // turn: the player's command did nothing (docs/JOUABILITE_V1.md for
      // the speed events, docs/CHANGEMENT_DE_CARRE.md for SL and GS).
      const slide=towardEdge/Math.max(3,oldSpeed);
      const [catchStart,catchSpan]=CATCH_SLIDE_ANGLE;
      // Even held flat, the inside ski follows the lean of its leg a little.
      const catchGuard=1-(1-clamp(1-(slide-catchStart)/catchSpan,0,1))*(1-straightBrake);
      drive(ski.roll,edgeDrive[discipline],ski.neutralRoll+catchGuard*easedEdge, -(ski.roll.angle-ski.neutralRoll)*ski.load*.003,h,profile.edgeBrake,ski.neutralRoll);
      drive(ski.cuff,JOINT.cuff,.013+.000048*ski.axialForce+.035*tuck,0,h);
      if(!plant) {
        drive(ski.shoulder,skiingShoulder(ski.shoulder.angle),.57+.30*tuck-side*.24*m.bank.angle,clamp(-m.speedChange*.032,-1,1),h);
        drive(ski.elbow,JOINT.elbow,1.05+.43*tuck+side*.20*m.bank.angle,clamp(-s.poleImpact*.4,-.4,0),h);
        drive(ski.pole,JOINT.pole,1.00+.34*tuck,0,h);
      }
      drive(ski.pronation,JOINT.forearm,.40+.20*tuck-side*.18*m.bank.angle,0,h);
      const sx=Math.sin(ski.yaw),sz=Math.cos(ski.yaw);
      const across=s.vx*sz-s.vz*sx;
      const centerX=s.x+side*STANCE_HALF*Math.cos(s.heading);
      const centerZ=s.z-side*STANCE_HALF*Math.sin(s.heading);
      const cs=Math.cos(ski.pitch), sn=Math.sin(ski.pitch);
      let support=0,vertical=0, pitchMoment=0,bendForce=0,edgeTorque=0,yawDamping=0,bendDamping=0,pitchDamping=0,riseDamping=0;
      const crushed=clamp(((ski.crush??0)-CRUSH[0])/CRUSH[1],0,1);
      let deepest=0;
      // Elastic hip coupling transmits equal/opposite yaw moments between the feet.
      // Medial axial hip moment under braking. Both feet receive equal
      // and opposite moments; transferring support changes the resultant turn.
      const wedge=.045*straightBrake;
      const axialShare=(ski.load+40)/(m.skis[0].load+m.skis[1].load+80);
      let yawMoment=axialShare*m.axial.torque+side*(straightBrake*(22*(separation-2*wedge)+5.9*relativeRate)+(1-straightBrake)*clamp(HOLD_K*separation+HOLD_C*relativeRate,-HOLD_MOST,HOLD_MOST));
      for(const [j,u] of STATIONS.entries()) {
        const along=u*.5*e.length*RUNNING_FRACTION;
        const roll=sectionRoll(along,e.length,ski.roll.angle,ski.twist.angle);
        const width=skiWidth(along,e);
        const edgeAngle=roll-ski.neutralRoll;
        const engagement=Math.tanh(edgeAngle*18),offset=width*.5*engagement;
        const height=sectionHeight(along,e.length,ski.bend),sr=Math.sin(roll),cr=Math.cos(roll);
        // Same roll, pitch and yaw sequence as the ski mesh and boot mount.
        const lateral=offset*cr+height*sr,up=height*cr-offset*sr;
        const fore=along*cs-up*sn;
        const px=centerX+sx*fore+sz*lateral, pz=centerZ+sz*fore-sx*lateral;
        const py=ski.y+along*sn+up*cs;
        let anchor=terrainAt[i][j];
        if(measured) {
          const triangle=measured.triangleId(px,pz);
          if(triangle!==anchor.triangle)anchor=terrainAt[i][j]=groundPlane(px,pz,triangle);
        }
        const surface=anchor.h+anchor.gx*(px-anchor.x)+anchor.gz*(pz-anchor.z);
        const {nx,ny,nz}=anchor;
        const penetration=Math.max(0,(surface-py)*ny);
        const rx=px-centerX, rz=pz-centerZ;
        const rollRate=ski.roll.speed+ski.twist.speed*Math.min(1,Math.abs(2*along/e.length));
        const riseRate=u*u*ski.bendRate;
        const upRate=cr*riseRate-lateral*rollRate;
        const acrossRate=sr*riseRate+up*rollRate;
        const foreRate=-(py-ski.y)*ski.pitchRate-upRate*sn;
        const pointVx=s.vx+rz*ski.yawRate+sx*foreRate+sz*acrossRate;
        const pointVz=s.vz-rx*ski.yawRate+sz*foreRate-sx*acrossRate;
        const pointVy=ski.vy+fore*ski.pitchRate+upRate*cs;
        const approach=-(nx*pointVx+ny*pointVy+nz*pointVz);
        if (penetration>0) impactSpeed=Math.max(impactSpeed,approach);
        // Compaction reaches a stiffer prepared layer below the loose surface.
        // Rates and the compaction depth are snow-model calibration parameters.
        const compacted=Math.max(0,penetration-(.009+.035*depth));
        deepest=Math.max(deepest,compacted);
        // Snow compacts for good (hypoplastic, Mössner et al. 2014): crushed
        // by a hard landing, it holds the runner up but does not throw it
        // back. The spring alone returned the skier at 80 to 90 % of the
        // speed of the landing.
        const release=approach<0 ? 1-crushed*Math.min(1,-approach/CRUSH_RELEASE) : 1;
        // Past what it can bear it gives way: a skier thrown on it with his
        // legs at their stop sinks in, he is not shot back up.
        const normal=penetration>0 ? clamp(((23500-8500*depth)*penetration
          +2_100_000*compacted*compacted)*release+(96+2100*compacted)*approach,0,SNOW_STRENGTH) : 0;
        // Orthonormal tangent basis on this triangle. Both friction components
        // oppose the actual 3D point velocity, including pitch and yaw.
        const rollSlope=2*Math.sign(along)*ski.twist.angle/e.length;
        // An engaged edge follows the sidecut arc (bent into contact), so a
        // carved turn has R = R_sidecut·cos(edge) (Howe; Jentschura & Fahrbach
        // 2004). Weighting it by sin(edge) gave radii 1.6-6.7 times too large.
        const edgeSlope=engagement*along/Math.sqrt(arcRadius**2-along**2);
        const bendSlope=4*u*(ski.bend-CAMBER)/(e.length*RUNNING_FRACTION);
        const acrossSlope=edgeSlope*cr+bendSlope*sr+up*rollSlope;
        const upSlope=bendSlope*cr-edgeSlope*sr-lateral*rollSlope;
        const forwardSlope=cs-upSlope*sn;
        const tx=forwardSlope*sx+acrossSlope*sz,tz=forwardSlope*sz-acrossSlope*sx;
        const ty=anchor.gx*tx+anchor.gz*tz;
        const invT=1/Math.hypot(tx,ty,tz);
        const lx=(ny*tz-nz*ty)*invT, ly=(nz*tx-nx*tz)*invT, lz=(nx*ty-ny*tx)*invT;
        const vSide=lx*pointVx+ly*pointVy+lz*pointVz;
        const vLong=(tx*pointVx+ty*pointVy+tz*pointVz)*invT;
        // Edge platform: the snow pushes on the base only toward the side the
        // ski is tilted to (the turn centre), within tan(edge + friction
        // angle). A slow slide the other way, toward the low edge, meets base
        // friction only: the inner ski no longer brakes the turn. Ice lowers
        // that friction, not the platform cut by a sharp edge.
        const capacity=grip*e.grip*Math.min(PLATFORM_LIMIT,
          Math.tan(Math.min(1.45,Math.abs(edgeAngle)+Math.atan(BASE_FRICTION*(1-.32*ice)))))*(1-SOFT_SNOW_LOSS*depth);
        const freeSide=FREE_SIDE_FRICTION*grip*e.grip;
        const platform=.5*(1-Math.tanh(vSide*engagement/PLATFORM_SLIP));
        // A runner sliding fast toward its low edge does not glide on base
        // friction: the leading edge catches and the full platform returns.
        const caught=Math.tanh((vSide/EDGE_CATCH_SLIP)**2);
        const limit=freeSide+(capacity-freeSide)*Math.max(platform,caught);
        const slipScale=CARVING_SLIP+.35*depth;
        const shear=-normal*limit*Math.tanh(vSide/slipScale);
        // Implicit damping of the shear on the yaw and bending coordinates.
        // The bending velocity moves the edge sideways (sin roll); integrated
        // explicitly at 360 Hz this coupling oscillated at the solver step.
        // The slope taken is force over slip: the tangent fades on a sliding
        // edge, and the tip of the ski then flipped at each step between full
        // grip and none (4 % of the turning time of a giant slalom, the side
        // force swinging by 0.6 g).
        const shearRate=Math.abs(vSide)>1e-4 ? -shear/vSide : normal*limit/slipScale;
        yawDamping+=shearRate*along*along;
        bendDamping+=shearRate*u**4*sr*sr;
        // On a side slope the snow slides the ski up and down as well: the
        // same shear holds its height and its pitch, that are light. Left out,
        // the two flipped at each step (1.4 % of the turning time of a giant
        // slalom, by half a g).
        const pitchArm=fore*ly-(py-ski.y)*(sx*lx+sz*lz);
        pitchDamping+=shearRate*bite*pitchArm*pitchArm;
        riseDamping+=shearRate*bite*ly*ly;
        // Both legs meter a braking demand; the lightly loaded runner can
        // supply only a force proportional to its actual contact pressure.
        const brakeShare=Math.min(.92,.265*(m.skis[0].load+m.skis[1].load)/Math.max(1,ski.load));
        const friction=(.018+.025*depth+brakeShare*straightBrake)*normal;
        const longitudinal=-Math.tanh(vLong/.4)*friction;
        // The groove cut by a carving edge pushes back along the ski: a turn
        // costs speed, the more so as it is loaded and as the ski is curved
        // (turn-loss.ts). The athlete balances it over both feet, so it slows
        // the whole system without turning the skis out of the arc.
        const cut=-Math.tanh(vLong/.4)*(groove*Math.abs(shear)+tilt*Math.max(0,shear*Math.sign(attack)))*invT;
        fx+=tx*cut; fz+=tz*cut;
        const turning=shear*bite;
        const contactFx=nx*normal+lx*turning+tx*invT*longitudinal;
        const contactFy=ny*normal+ly*turning+ty*invT*longitudinal;
        const contactFz=nz*normal+lz*turning+tz*invT*longitudinal;
        fx+=contactFx; fz+=contactFz; vertical+=contactFy;
        sideForce+=turning; support+=normal;
        // Bookkeeping for the drawn posture only (sagittal snow reaction).
        snowForward+=contactFx*Math.sin(s.heading)+contactFz*Math.cos(s.heading); snowUp+=contactFy;
        pitchMoment+=fore*contactFy-(py-ski.y)*(sx*contactFx+sz*contactFz);
        // Project r × F onto the local snow normal. On a crossfall the
        // supporting normal does not steer a resting ski around this axis.
        const ry=py-ski.y;
        yawMoment+=nx*(ry*contactFz-rz*contactFy)+ny*(rz*contactFx-rx*contactFz)
          +nz*(rx*contactFy-ry*contactFx);
        const bx=centerX-s.x,bz=centerZ-s.z,by=anchor.gx*bx+anchor.gz*bz;
        stanceYawMoment+=nx*(by*contactFz-bz*contactFy)+ny*(bz*contactFx-bx*contactFz)
          +nz*(bx*contactFy-by*contactFx);
        bendForce+=u*u*(sr*(sz*contactFx-sx*contactFz)+cr*(cs*contactFy-sn*(sx*contactFx+sz*contactFz)));
        edgeTorque-=normal*Math.sin(edgeAngle)*width*.28*Math.abs(u);
        Object.assign(ski.contacts[j],{x:px,y:surface,z:pz,normal,penetration,fx:contactFx,fy:contactFy,fz:contactFz,vSide,shear,limit,vLong});
      }
      ski.load=support;
      ski.crush=Math.max(deepest,(ski.crush??0)*Math.exp(-h/CRUSH_MEMORY));
      slip+=support*Math.abs(across);
      drive(ski.twist,twistJoint,0,edgeTorque,h);
      // First symmetric Ritz bending mode and pitch about the mounted boot.
      const bendK=6000*e.stiffness;
      // Semi-implicit in the contact damping (bendForce already holds it at
      // the current rate, so it is added back before the implicit divide).
      // Once its whole edge touches the snow, the packed snow under the foot
      // carries the ski: it bends little more, however hard it is pressed. The
      // arc then stays the one of its sidecut and edge angle.
      const half=.5*e.length*RUNNING_FRACTION, touching=CAMBER+half*half*Math.tan(Math.min(1.4,Math.abs(ski.roll.angle-ski.neutralRoll)))/(2*sidecut);
      const over=ski.bend-touching-(ski.dent??0), packed=over>0 ? PACKED_SNOW : 0;
      ski.dent=((ski.dent??0)+Math.max(0,over-PACKED_YIELD))*Math.exp(-h/CRUSH_MEMORY);
      ski.bendRate=(ski.bendRate+h*(bendForce+bendDamping*ski.bendRate-bendK*ski.bend-packed*over)/1.2)
        /(1+h*(105+bendDamping+h*packed)/1.2);
      ski.bend+=h*ski.bendRate;
      const pitchI=SKI_SYSTEM_MASS*e.length**2/12;
      // In flight the boot/leg connection damps pitch relative to the terrain at takeoff.
      if (support > 15) ski.pitchReference=Math.atan(gx*sx+gz*sz);
      const pitchError=angleDiff(ski.pitchReference,ski.pitch);
      // Fore/aft balance moves the centre of pressure toward the heel under
      // sideslip. The loaded tail then produces a restoring yaw moment through
      // its actual shear, even when the runner is nearly across the velocity.
      const tailBias=(1-leftover)*(.026+.18*Math.tanh(Math.abs(across)/1.8))-leftover*LINE_UP_FORE*skidSteer;
      const cuffMoment=clamp(support*tailBias,-88,88);
      const bootMoment=clamp(cuffMoment+115*pitchError+540*(pitchError-clamp(pitchError,-.20,.20)),-290,290);
      ski.pitchRate=(ski.pitchRate+h*(pitchMoment+pitchDamping*ski.pitchRate+bootMoment)/pitchI)/(1+h*(13+pitchDamping)/pitchI);
      ski.pitch+=h*ski.pitchRate;
      const yawI=pitchI+1.25;
      ski.yawRate=(ski.yawRate+h*(yawMoment+yawDamping*ski.yawRate)/yawI)/(1+h*(.65+yawDamping/yawI));

      ski.vy=(ski.vy+h*(vertical-axial+riseDamping*ski.vy-SKI_SYSTEM_MASS*GRAVITY)/SKI_SYSTEM_MASS)/(1+h*riseDamping/SKI_SYSTEM_MASS);

      if(oldAir && support>0) maxShock=Math.max(maxShock,Math.max(0,gx*s.vx+gz*s.vz-previousVy)/10);
    }
    // Virtual work of the stance constraint: the linkage transmits the eccentric
    // contact moment to the pelvis, which reacts through both hip rotators.
    m.axial.speed+=h*stanceYawMoment/PELVIS_INERTIA;
    const footI=SKI_SYSTEM_MASS*e.length**2/12+1.25;
    // The boots cannot spin through one another when the inner ski unloads.
    // Two equal/opposite angular impulses enforce passive bilateral hip travel.
    const divergence=input.brake?.47-.15*skidding:.32;
    const relativeYawRate=m.skis[0].yawRate-m.skis[1].yawRate;
    const bounded=clamp(relativeYawRate,(-divergence-separation)/h,(divergence-separation)/h);
    const adjustment=.5*(bounded-relativeYawRate);
    m.skis[0].yawRate+=adjustment;m.skis[1].yawRate-=adjustment;
    const relRate=(m.skis[0].yawRate+m.skis[1].yawRate)*.5-m.axial.speed;
    const stop=36*RAD;
    const permitted=clamp(relRate,(-stop-skew)/h,(stop-skew)/h);
    const angularImpulse=(permitted-relRate)/(1/(2*footI)+1/PELVIS_INERTIA);
    m.axial.speed-=angularImpulse/PELVIS_INERTIA;
    m.axial.angle+=h*m.axial.speed;
    for(const ski of m.skis){
      ski.yawRate+=angularImpulse/(2*footI);
      ski.yaw+=h*ski.yawRate;
    }
    const compact=clamp((m.trunk.angle-.39)/.70,0,1);
    const cda=profile.dragUprightM2+(profile.dragTuckM2-profile.dragUprightM2)*compact;
    const speed=Math.hypot(s.vx,s.vz);
    const drag=.5*AIR_DENSITY*cda*speed;
    // Moving his body to one side pushes his skis to the other, as far as their
    // edges hold there: an edged ski does not slide out from under him, nor in.
    const cosWay=Math.cos(way), sinWay=Math.sin(way), weight=m.skis[0].load+m.skis[1].load, edged=edgeOf(m);
    const hold=(edge:number)=>HOLD_SHARE*grip*e.grip*weight/TOTAL_MASS*Math.min(PLATFORM_LIMIT,Math.tan(clamp(edge,0,1.4)+Math.atan(BASE_FRICTION)));
    const pushX=-BODY_SHARE*(sway.vx-swayX)/h, pushZ=-BODY_SHARE*(sway.vz-swayZ)/h, out0=pushX*cosWay-pushZ*sinWay, along0=pushX*sinWay+pushZ*cosWay;
    const carved=oldSpeed*.5*(m.skis[0].yawRate+m.skis[1].yawRate), kept=weight>1 ? clamp(out0,Math.min(0,carved-hold(edged)),Math.max(0,carved+hold(-edged))) : out0;
    // What they hold comes from the snow, which gives him no speed: after a blow
    // his body does not yet lean across the way his skis go.
    const lent=(kept-out0)*(s.vx*cosWay-s.vz*sinWay)/Math.max(1,s.vx**2+s.vz**2), back=lent>1e-9 ? lent : 0;
    const swungX=kept*cosWay+along0*sinWay-back*s.vx, swungZ=-kept*sinWay+along0*cosWay-back*s.vz;
    s.vx+=(fx-drag*(s.vx+sway.vx))*h/TOTAL_MASS+h*swungX;
    s.vz+=(fz-drag*(s.vz+sway.vz))*h/TOTAL_MASS+h*swungZ;
    s.x+=s.vx*h; s.z+=s.vz*h;
    m.heave=bodySupport/ATHLETE_MASS-GRAVITY;
    m.vy+=m.heave*h;
    // Predictive unilateral joint limits. Apply equal and opposite impulses
    // before integration, conserving vertical momentum of athlete and ski.
    constrainLegs(m,s.heading,h);
    m.pelvisY+=m.vy*h;
    for(const ski of m.skis) ski.y+=ski.vy*h;
    m.extension=Math.max(0,m.extension-h);
    s.heading=m.skis[1].yaw+.5*angleDiff(m.skis[0].yaw,m.skis[1].yaw);
  }
  s.overVx=BODY_SHARE*(m.sway?.vx??0); s.overVz=BODY_SHARE*(m.sway?.vz??0);
  const [left,right]=m.skis;
  const force=left.load+right.load;
  const ground=terrainHeight(s.x,s.z,c);
  s.normalForceLeft=left.load;s.normalForceRight=right.load;
  s.pressure=force/(TOTAL_MASS*GRAVITY);s.normalAcceleration=force/TOTAL_MASS;
  s.load=force>.1 ? left.load/force : .5;
  s.edgeLeft=left.roll.angle-left.neutralRoll;s.edgeRight=right.roll.angle-right.neutralRoll;
  s.edge=s.edgeLeft*s.load+s.edgeRight*(1-s.load);
  s.skiYawLeft=left.yaw+(m.attack??0);s.skiYawRight=right.yaw+(m.attack??0);s.yawRate=.5*(left.yawRate+right.yawRate);
  s.lateralAcceleration=sideForce/TOTAL_MASS;
  s.slip=force>.1 ? slip/force+Math.hypot(s.vx,s.vz)*Math.sin(Math.abs(m.attack??0)) : 0;
  s.skid+= ((force>.1 ? clamp(s.slip/3+(input.brake ? .46 : 0),0,1) : 0)-s.skid)*(1-Math.exp(-7*dt));
  // Tactile amplitude depends on load, edge and the bending-mode velocity.
  const hardness=Math.max(ice,Math.sqrt(Math.max(0,1-grip)));
  const vibration=Math.abs(left.bendRate)+Math.abs(right.bendRate);
  s.chatter=clamp(hardness*(1-depth)*Math.abs(s.edge)*Math.min(1.3,s.pressure+4*vibration+s.skid),0,1);
  s.turnRadius=Math.abs(s.lateralAcceleration)>.01 ? (s.vx**2+s.vz**2)/Math.abs(s.lateralAcceleration) : 1e6;
  s.flex=(left.bend*s.load+right.bend*(1-s.load))/.03;
  const priorHeight=s.height;
  s.height=0;
  if(force===0){
    let clearance=Infinity;
    for(const [i,ski] of m.skis.entries())for(const u of STATIONS){
      const along=u*.5*e.length*RUNNING_FRACTION;
      const r=sectionRoll(along,e.length,ski.roll.angle,ski.twist.angle);
      const ox=.5*skiWidth(along,e)*Math.tanh(18*(r-ski.neutralRoll)),y=sectionHeight(along,e.length,ski.bend);
      const lateral=ox*Math.cos(r)+y*Math.sin(r),up=y*Math.cos(r)-ox*Math.sin(r);
      const forward=along*Math.cos(ski.pitch)-up*Math.sin(ski.pitch),side=stanceSign(i)*STANCE_HALF;
      const x=s.x+side*Math.cos(s.heading)+Math.sin(ski.yaw)*forward+Math.cos(ski.yaw)*lateral;
      const z=s.z-side*Math.sin(s.heading)+Math.cos(ski.yaw)*forward-Math.sin(ski.yaw)*lateral;
      clearance=Math.min(clearance,ski.y+along*Math.sin(ski.pitch)+up*Math.cos(ski.pitch)-terrainHeight(x,z,c));
    }
    s.height=Math.max(0,clearance);
  }
  // A flight is a takeoff once the clearance first exceeds 2 cm. The skis
  // leave the snow with almost no clearance, so the first airborne tick
  // (the only one without oldAir) never reached the threshold.
  if(s.height>.02 && priorHeight<=.02) s.lastTakeoffZ=s.z;
  s.verticalSpeed=m.vy;
  if(oldAir && force>0) maxShock=Math.max(maxShock,impactSpeed/10);
  s.landingShock=Math.max(0,s.landingShock-3.4*dt,clamp(maxShock,0,1));
  s.poleImpact=Math.max(0,s.poleImpact-dt*4.5);
  s.fallen=Math.max(0,s.fallen-dt);
  const oldSuspension=s.suspension;
  s.suspension=.84-(m.pelvisY-(left.y+right.y)*.5);
  s.suspensionVelocity=(s.suspension-oldSuspension)/dt;
  m.speedChange=(Math.hypot(s.vx,s.vz)-oldSpeed)/dt;
  s.distance+=Math.hypot(s.x-startX,s.z-startZ);
  // The posture is drawn from these forces; it does not act back on them.
  const boots=bootsOf(s,m,ground), up=snowUp+poles.up;
  writeSample(s,m,updatePose(m.pose??=poseState(),{dt,discipline:plant?undefined:discipline,lateral:sideForce,loads:[left.load,right.load],steer,
    forward:snowForward+poles.forward,up,base:poles.moment/Math.max(1,up),cuffs:[left.cuff.angle,right.cuff.angle],
    edges:[s.edgeLeft,s.edgeRight],
    knees:[left.knee,right.knee],trunk:m.trunk.angle,compact:compactness(m),boots,ground,
    mass:m.sway&&[m.sway.x*Math.cos(s.heading)-m.sway.z*Math.sin(s.heading),(m.pelvisY-.5*(left.y+right.y))*BODY_LEVER/HIP_LEVER]}),ground);
  return {maxShock,impactSpeed};
}

/** Reduced side fall. Gravity accelerates the planted-leg pendulum until the
 * hip/shoulder envelope contacts the snow. Limbs retain inertia and the boot
 * stays attached. Horizontal slide and secondary collision impulses live in physics.ts. */
export function stepFallenAthlete(s:SkierState,c:Track,dt:number) {
  const m=s.mechanics??=init(s,c);
  m.pose=undefined;
  const initialBank=m.bank.angle;
  const fall=m.fall??={angle:initialBank,rate:s.gateCrashSide*(1.6+2.1*s.gateCrashSeverity),
    legReach:clamp((m.pelvisY-(m.skis[0].y+m.skis[1].y)*.5-.14)/Math.cos(initialBank),.46,.75)};
  const ground=terrainHeight(s.x,s.z,c);
  const [gx,gz]=gradient(s.x,s.z,c);
  const cross=gx*Math.cos(s.heading)-gz*Math.sin(s.heading);
  const limit=s.gateCrashSide*1.43-Math.atan(cross);
  const into=s.gateCrashSide*Math.max(0,s.gateCrashSide*(fall.angle-limit));
  const contact=s.height<=.01;
  const torque=contact ? GRAVITY/fall.legReach*Math.sin(fall.angle+Math.atan(cross))-210*into : 0;
  fall.rate=(fall.rate+dt*torque)/(1+dt*(into!==0?24:.62));
  fall.angle+=dt*fall.rate;
  const mid=fall.legReach*Math.sin(fall.angle);
  const pelvisTarget=ground+s.height+.14+fall.legReach*Math.cos(fall.angle);
  const targetRate=gx*s.vx+gz*s.vz+(s.height>0?s.verticalSpeed:0)-mid*fall.rate;
  const hipFloor=terrainHeight(s.x+mid*Math.cos(s.heading),s.z-mid*Math.sin(s.heading),c)+.105;
  const hipContact=contact?1300*Math.max(0,hipFloor-m.pelvisY):0;
  m.vy=(m.vy+dt*(115*(pelvisTarget-m.pelvisY)+18*targetRate+hipContact-GRAVITY))/(1+18*dt);
  for(const [i,ski] of m.skis.entries()){
    const side=stanceSign(i),offset=side*STANCE_HALF;
    const x=s.x+offset*Math.cos(s.heading),z=s.z-offset*Math.sin(s.heading);
    const [dx,dz]=gradient(x,z,c);
    const target=terrainHeight(x,z,c)+s.height;
    const terrainVy=dx*s.vx+dz*s.vz+(s.height>0?s.verticalSpeed:0);
    const support=contact ? 700*Math.max(0,target-ski.y)+22*Math.max(0,terrainVy-ski.vy) : 0;
    const legReaction=80*(target-ski.y)+10*(terrainVy-ski.vy);
    ski.vy+=(support+legReaction-GRAVITY)*dt;
    const slope=Math.atan(dx*Math.sin(ski.yaw)+dz*Math.cos(ski.yaw));
    ski.pitchRate=(ski.pitchRate+dt*80*angleDiff(slope,ski.pitch))/(1+dt*15);
    ski.pitch+=ski.pitchRate*dt;
    const hipMoment=6*angleDiff(s.heading,ski.yaw);
    ski.yawRate=(ski.yawRate+dt*hipMoment)/(1+dt*(contact?2.3:.7));ski.yaw+=dt*ski.yawRate;
    drive(ski.roll,JOINT.edge,clamp(fall.angle*.42,-.75,.75),0,dt);
    drive(ski.shoulder,JOINT.shoulder,.49+side*.30*Math.sin(fall.angle),0,dt);
    drive(ski.elbow,JOINT.elbow,1.10-side*.19*Math.sin(fall.angle),0,dt);
    ski.load=0;ski.poleForce=0;
    for(const p of ski.contacts){p.normal=p.fx=p.fy=p.fz=p.penetration=0;}
  }
  constrainLegs(m,s.heading,dt,fall.angle,mid);
  m.pelvisY+=m.vy*dt;
  const limbs=m.skis.map(ski=>{
    ski.y+=ski.vy*dt;
    return {heave:ski.y-ground,pitch:ski.pitch,roll:ski.roll.angle,bend:ski.bend,twist:ski.twist.angle,cuff:ski.cuff.angle,
      shoulder:ski.shoulder.angle,elbow:ski.elbow.angle,pronation:ski.pronation.angle,pole:ski.pole.angle};
  }) as AthleteSample["legs"];
  s.skiYawLeft=m.skis[0].yaw;s.skiYawRight=m.skis[1].yaw;
  s.edgeLeft=m.skis[0].roll.angle;s.edgeRight=m.skis[1].roll.angle;
  s.athlete={hip:m.pelvisY-ground,bank:fall.angle,trunk:m.trunk.angle,counter:m.counter.angle,fallShift:mid,legs:limbs};
}
