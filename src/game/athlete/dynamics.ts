import { gradient, terrainHeight } from "../course";
import { DISCIPLINE_PHYSICS, type PhysicsDiscipline } from "../discipline-physics";
import { angleDiff, clamp, type Controls, type Course, type SkierState } from "../types";
import { ATHLETE_MASS, GRAVITY, JOINT, RAD, STANCE_HALF, THIGH, SHANK, drive,
  kneeFromLength, kneeMomentArm, motor, type Motor, type AthleteSample } from "./anatomy";
import { ANKLE_ABOVE_BASE, RUNNING_FRACTION, SKI_SYSTEM_MASS, STATIONS,
  sectionHeight, sectionRoll, skiWidth, type RaceEquipment } from "./ski";

type Track = Course<PhysicsDiscipline>;
export interface Contact {
  x:number; y:number; z:number; penetration:number; normal:number;
  fx:number; fy:number; fz:number;
}
interface Runner {
  y:number; vy:number; pitch:number; pitchRate:number; yaw:number; yawRate:number;
  bend:number; bendRate:number; twist:Motor; roll:Motor; cuff:Motor;
  shoulder:Motor; elbow:Motor; pronation:Motor;
  knee:number; kneeTorque:number; axialForce:number; load:number;
  contacts:Contact[];
}
export interface Mechanics {
  pelvisY:number; vy:number; bank:Motor; trunk:Motor; counter:Motor;
  skis:[Runner,Runner]; extension:number; speedChange:number;
}
const TOTAL_MASS = ATHLETE_MASS + 2*SKI_SYSTEM_MASS;
const stanceSign = (index:number) => index === 0 ? -1 : 1;
const twistJoint = { ...JOINT.edge, min:-.13, max:.13, inertia:.065, stiffness:78, damping:3.3, maxTorque:13 };
const airDensity = 1.05;

function init(s:SkierState,c:Track):Mechanics {
  const ground = terrainHeight(s.x,s.z,c);
  const [gx,gz] = gradient(s.x,s.z,c);
  const vy = s.height>0 ? s.verticalSpeed : gx*s.vx+gz*s.vz;
  function ski(index:number): Runner {
    const d = stanceSign(index)*STANCE_HALF;
    const groundSide = terrainHeight(s.x+d*Math.cos(s.heading),s.z-d*Math.sin(s.heading),c);
    return {y:groundSide+s.height+.002,vy, pitch:Math.atan(gx*Math.sin(s.heading)+gz*Math.cos(s.heading)),
      pitchRate:0, yaw:s.heading, yawRate:0, bend:.004,bendRate:0, twist:motor(),roll:motor(),cuff:motor(),
      shoulder:motor(.53),elbow:motor(1.09),pronation:motor(.34),knee:.95,kneeTorque:0,axialForce:0,load:0,
      contacts:STATIONS.map(()=>({x:0,y:0,z:0,penetration:0,normal:0,fx:0,fy:0,fz:0}))};
  }
  return {pelvisY:ground+s.height+.84,vy,bank:motor(),trunk:motor(.40),counter:motor(),
    skis:[ski(0),ski(1)],extension:0,speedChange:0};
}

function legForce(m:Mechanics, ski:Runner, side:number, tuck:number, dt:number) {
  // Coupled knee coordinate. Virtual work: F_axial * dL = -tau_knee * dtheta.
  // Distances are taken from the moving pelvis to each boot, in world metres.
  const lateral = .50*Math.sin(m.bank.angle) - side*(STANCE_HALF-.104);
  const dy = m.pelvisY - ski.y - ANKLE_ABOVE_BASE - side*.085*Math.sin(m.bank.angle);
  const foreAft = -.07-.12*tuck;
  const length = Math.max(.18,Math.hypot(lateral,dy,foreAft));
  const knee = kneeFromLength(length);
  const lever = kneeMomentArm(knee,length);
  const desired = clamp(.97 + .57*tuck + side*m.bank.angle*.74, JOINT.knee.min, JOINT.knee.max);
  const share = .5 - side*.27*Math.sin(m.bank.angle);
  const rate = -(m.vy-ski.vy)*dy/(length*lever);
  const command = ATHLETE_MASS*GRAVITY*share*lever + JOINT.knee.stiffness*(knee-desired)
    + (m.extension>0 ? 116*Math.sin(Math.PI*m.extension/.18) : 0);
  ski.kneeTorque += (clamp(command,-64,JOINT.knee.maxTorque)-ski.kneeTorque)*(1-Math.exp(-dt/.038));
  // Passive terminal stiffness and tensile retention permit a ski to unload in flight.
  const terminal = 9500*Math.min(0,THIGH+SHANK-.006-length) + 5800*Math.max(0,.35-length);
  const axial = clamp((ski.kneeTorque+JOINT.knee.damping*rate)/lever + terminal,-1800,3900);
  ski.axialForce = axial;
  ski.knee = knee;
  return axial*dy/length;
}

/** One reduced multibody step. The two foot centres share the transverse stance
 * constraint. Contact, heave, pitch, bending, torsion, roll and yaw are per ski.
 * Terrain samples are refreshed every outer tick and transported within it. */
export function stepAthlete(s:SkierState,input:Controls,e:RaceEquipment,c:Track,dt:number,
  grip:number,ice:number,depth:number,discipline:PhysicsDiscipline) {
  const m = s.mechanics ??= init(s,c);
  const profile = DISCIPLINE_PHYSICS[discipline];
  const [gx,gz] = gradient(s.x,s.z,c);
  const downNormal = 1/Math.hypot(1,gx,gz);
  const startX=s.x,startZ=s.z,oldSpeed=Math.hypot(s.vx,s.vz);
  const oldAir=s.height>0, previousVy=m.vy;
  const tuck = input.tuck && !input.brake ? 1 : 0;
  const steer = clamp(input.steer,-1,1);
  const terrainAt = m.skis.map((ski,i) => {
    const side=stanceSign(i)*STANCE_HALF;
    const x0=s.x+side*Math.cos(s.heading), z0=s.z-side*Math.sin(s.heading);
    return STATIONS.map(u=>{
      const z=u*.5*e.length*RUNNING_FRACTION;
      const sign=Math.tanh(ski.roll.angle*18);
      const ox=.5*skiWidth(z,e)*sign;
      const x=x0+Math.sin(ski.yaw)*z*Math.cos(ski.pitch)+ox*Math.cos(ski.yaw);
      const zz=z0+Math.cos(ski.yaw)*z*Math.cos(ski.pitch)-ox*Math.sin(ski.yaw);
      return {x,z:zz,h:terrainHeight(x,zz,c)};
    });
  });
  if (input.jump && !s.jumpHeld && !oldAir && oldSpeed>3 && m.extension<=0) m.extension=.18;
  s.jumpHeld=input.jump;
  const steps=Math.max(1,Math.ceil(dt*360-1e-8)), h=dt/steps;
  let sideForce=0, slip=0, maxShock=0;
  for(let n=0;n<steps;n++) {
    // The trunk supplies balance and modifies drag through its actual flexion.
    const desiredBank = steer*Math.min(.78,.08+oldSpeed*oldSpeed/540)*(.60+.40*e.stability);
    drive(m.bank,JOINT.bank,desiredBank,clamp(-s.lateralAcceleration*.85,-17,17),h);
    drive(m.trunk,JOINT.trunk,.39+.70*tuck-.16*Math.abs(m.bank.angle),
      clamp(-m.speedChange*.37,-8,8),h);
    drive(m.counter,JOINT.counter,-.48*m.bank.angle,clamp(-s.yawRate*2,-8,8),h);
    let fx=0,fz=0,bodySupport=0;
    sideForce=0; slip=0;
    const separation=angleDiff(m.skis[0].yaw,m.skis[1].yaw);
    const relativeRate=m.skis[0].yawRate-m.skis[1].yawRate;
    for(const [i,ski] of m.skis.entries()) {
      const side=stanceSign(i);
      const axial=legForce(m,ski,side,tuck,h);
      bodySupport+=axial;
      const edgeGoal=steer*profile.maxEdgeRad*(input.brake?.55:1)*(side*steer>0?.90:1);
      drive(ski.roll,JOINT.edge,edgeGoal, -ski.roll.angle*ski.load*.003,h);
      drive(ski.cuff,JOINT.cuff,.013+.000048*ski.axialForce+.035*tuck,0,h);
      drive(ski.shoulder,JOINT.shoulder,.57+.30*tuck-side*.24*m.bank.angle,
        clamp(-m.speedChange*.032,-1,1),h);
      drive(ski.elbow,JOINT.elbow,1.05+.43*tuck+side*.20*m.bank.angle,
        clamp(-s.poleImpact*.4,-.4,0),h);
      drive(ski.pronation,JOINT.forearm,.40+.20*tuck-side*.18*m.bank.angle,0,h);
      const sx=Math.sin(ski.yaw),sz=Math.cos(ski.yaw);
      const forward=s.vx*sx+s.vz*sz, across=s.vx*sz-s.vz*sx;
      const centerX=s.x+side*STANCE_HALF*Math.cos(s.heading);
      const centerZ=s.z-side*STANCE_HALF*Math.sin(s.heading);
      const cs=Math.cos(ski.pitch), sn=Math.sin(ski.pitch);
      let support=0,vertical=0, pitchMoment=0,bendForce=0,edgeTorque=0;
      // Elastic hip coupling transmits equal/opposite yaw moments between the feet.
      let yawMoment=side*(11*separation+3.1*relativeRate);
      for(const [j,u] of STATIONS.entries()) {
        const along=u*.5*e.length*RUNNING_FRACTION;
        const roll=sectionRoll(along,e.length,ski.roll.angle,ski.twist.angle);
        const width=skiWidth(along,e);
        const offset=width*.5*Math.tanh(roll*18);
        const px=centerX+sx*along*cs+sz*offset*Math.cos(roll);
        const pz=centerZ+sz*along*cs-sx*offset*Math.cos(roll);
        const py=ski.y+along*sn+sectionHeight(along,e.length,ski.bend)-offset*Math.sin(roll);
        const anchor=terrainAt[i][j];
        const surface=anchor.h+gx*(px-anchor.x)+gz*(pz-anchor.z);
        const penetration=Math.max(0,(surface-py)*downNormal);
        const pointVy=ski.vy+along*cs*ski.pitchRate+u*u*ski.bendRate;
        const approach=(gx*s.vx+gz*s.vz-pointVy)*downNormal;
        const normal=penetration>0 ? Math.max(0,(23500-8500*depth)*penetration+96*approach) : 0;
        // A rolled, curved edge has different local tangents fore and aft.
        // Shear opposing local slip creates a real yaw moment about the mount.
        const curvature=Math.tan(roll)/e.radius * (1+Math.min(.30,10*Math.max(0,ski.bend)));
        const tangent=along*curvature;
        const vSide=across + along*ski.yawRate - forward*tangent;
        const capacity=grip*e.grip*(.55+1.6*Math.abs(Math.sin(roll)))*(1-.32*ice)*(1-.36*depth);
        const shear=-normal*capacity*Math.tanh(vSide/(.47+.35*depth));
        const friction=(.018+.025*depth+.53*Number(input.brake))*normal;
        const longitudinal=-Math.tanh(forward/.4)*friction-shear*tangent;
        const contactFx=-gx*downNormal*normal+sz*shear+sx*longitudinal;
        const contactFz=-gz*downNormal*normal-sx*shear+sz*longitudinal;
        const contactFy=downNormal*normal+gx*(sz*shear+sx*longitudinal)+gz*(-sx*shear+sz*longitudinal);
        fx+=contactFx; fz+=contactFz; vertical+=contactFy;
        sideForce+=shear; support+=normal;
        pitchMoment+=along*cs*contactFy-(py-ski.y)*(sx*contactFx+sz*contactFz);
        yawMoment+=along*cs*shear-offset*longitudinal;
        bendForce+=u*u*normal;
        edgeTorque-=normal*Math.sin(roll)*width*.28*Math.abs(u);
        Object.assign(ski.contacts[j],{x:px,y:surface,z:pz,normal,penetration,fx:contactFx,fy:contactFy,fz:contactFz});
      }
      ski.load=support;
      slip+=support*Math.abs(across);
      drive(ski.twist,twistJoint,0,edgeTorque,h);
      // First symmetric Ritz bending mode and pitch about the mounted boot.
      const bendK=18500*e.stiffness;
      ski.bendRate=(ski.bendRate+h*(bendForce-bendK*ski.bend)/1.2)/(1+h*105/1.2);
      ski.bend+=h*ski.bendRate;
      const pitchI=SKI_SYSTEM_MASS*e.length**2/12;
      // In flight the boot/leg connection damps pitch relative to the terrain at takeoff.
      ski.pitchRate=(ski.pitchRate+h*pitchMoment/pitchI)/(1+h*4.5/pitchI);
      ski.pitch+=h*ski.pitchRate;
      ski.yawRate=(ski.yawRate+h*yawMoment/(pitchI+1.25))/(1+h*.65);
      ski.yaw+=h*ski.yawRate;
      ski.vy+=(vertical-axial-SKI_SYSTEM_MASS*GRAVITY)*h/SKI_SYSTEM_MASS;
      ski.y+=ski.vy*h;
      if(oldAir && support>0) maxShock=Math.max(maxShock,Math.max(0,gx*s.vx+gz*s.vz-previousVy)/10);
    }
    const compact=clamp((m.trunk.angle-.39)/.70,0,1);
    const cda=profile.dragUprightM2+(profile.dragTuckM2-profile.dragUprightM2)*compact;
    const speed=Math.hypot(s.vx,s.vz);
    const drag=.5*airDensity*cda*speed;
    s.vx+=(fx-drag*s.vx)*h/TOTAL_MASS;
    s.vz+=(fz-drag*s.vz)*h/TOTAL_MASS;
    s.x+=s.vx*h; s.z+=s.vz*h;
    m.vy+=(bodySupport/ATHLETE_MASS-GRAVITY)*h;
    m.pelvisY+=m.vy*h;
    m.extension=Math.max(0,m.extension-h);
    s.heading=m.skis[1].yaw+.5*angleDiff(m.skis[0].yaw,m.skis[1].yaw);
  }
  const [left,right]=m.skis;
  const force=left.load+right.load;
  const ground=terrainHeight(s.x,s.z,c);
  s.normalForceLeft=left.load;s.normalForceRight=right.load;
  s.pressure=force/(TOTAL_MASS*GRAVITY);s.normalAcceleration=force/TOTAL_MASS;
  s.load=force>.1 ? left.load/force : .5;
  s.edgeLeft=left.roll.angle;s.edgeRight=right.roll.angle;
  s.edge=s.edgeLeft*s.load+s.edgeRight*(1-s.load);
  s.skiYawLeft=left.yaw;s.skiYawRight=right.yaw;s.yawRate=.5*(left.yawRate+right.yawRate);
  s.lateralAcceleration=sideForce/TOTAL_MASS;
  s.slip=force>.1 ? slip/force : 0;
  s.skid+= ((force>.1 ? clamp(s.slip/3+(input.brake?.46:0),0,1) : 0)-s.skid)*(1-Math.exp(-7*dt));
  s.chatter=clamp(s.skid*Math.abs(s.edge)*ice,0,1);
  s.turnRadius=Math.abs(s.lateralAcceleration)>.01 ? (s.vx**2+s.vz**2)/Math.abs(s.lateralAcceleration) : 1e6;
  s.flex=(left.bend*s.load+right.bend*(1-s.load))/.03;
  s.height=force>0 ? 0 : Math.max(0,Math.min(...m.skis.flatMap(ski=>ski.contacts.map((p,j)=>
    ski.y+STATIONS[j]*.5*e.length*RUNNING_FRACTION*Math.sin(ski.pitch)+sectionHeight(STATIONS[j]*.5*e.length*RUNNING_FRACTION,e.length,ski.bend)-p.y))));
  if(s.height>.02 && !oldAir) s.lastTakeoffZ=s.z;
  s.verticalSpeed=m.vy;
  s.landingShock=Math.max(0,s.landingShock-3.4*dt,clamp(maxShock,0,1));
  s.poleImpact=Math.max(0,s.poleImpact-dt*4.5);
  s.fallen=Math.max(0,s.fallen-dt);
  const oldSuspension=s.suspension;
  s.suspension=.84-(m.pelvisY-(left.y+right.y)*.5);
  s.suspensionVelocity=(s.suspension-oldSuspension)/dt;
  m.speedChange=(Math.hypot(s.vx,s.vz)-oldSpeed)/dt;
  s.distance+=Math.hypot(s.x-startX,s.z-startZ);
  s.athlete={hip:m.pelvisY-ground,bank:m.bank.angle,trunk:m.trunk.angle,counter:m.counter.angle,
    legs:m.skis.map(k=>({heave:k.y-ground,pitch:k.pitch,bend:k.bend,twist:k.twist.angle,cuff:k.cuff.angle,
      shoulder:k.shoulder.angle,elbow:k.elbow.angle,pronation:k.pronation.angle})) as AthleteSample["legs"]};
  return {maxShock, speed:oldSpeed};
}
