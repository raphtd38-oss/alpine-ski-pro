import { gateWorld, gateLocal } from "./gate-frame";
import { gatePoles } from "./gate-geometry";
import type { Course, SkierState } from "./types";
import { clamp } from "./types";
import { detectBannerContact } from "./banner-contact";
import { beginMajorCrash, secondaryImpact, contactLevel, poleApproachSpeed, type ContactLevel } from "./crash";
import { STANCE_HALF } from "./athlete/anatomy";

/**
 * AlpIne Ski Pro — portes de Super-G souples (simulation 120 Hz).
 *
 * Chaque porte possède deux panneaux indépendants. Chaque panneau est tenu
 * par un piquet intérieur (celui qui peut être frappé) ET un piquet extérieur.
 * Ces deux piquets sont couplés par la toile, mais jamais soudés ensemble.
 *
 * Un passage correct est jugé dans Race et NON par cette simulation.
 * Les contacts ne sont donc jamais des murs invisibles.
 */
export interface PoleState {
  x: number;
  z: number;
  gate: number;
  side: number;
  heading?: number;
  angleX: number;
  angleZ: number;
  omegaX: number;
  omegaZ: number;
  /** Flexion transmise au deuxième piquet à travers le fanion. */
  partnerAngleX: number;
  partnerAngleZ: number;
  partnerOmegaX: number;
  partnerOmegaZ: number;
  contact: boolean;
  partnerContact: boolean;
  impacts: number;
  tipAmp: number;
  tipPhase: number;
  recoilArmed: boolean;
  recoilStrength: number;
  /** Hauteur approximative du contact pour moduler la courbure (m). */
  impactHeight: number;
  /** Énergie transmise à la toile (0..1), amortie après le choc. */
  clothEnergy: number;
  /** Animated ground sweep of the impacted inner and outer shafts, 0..1. */
  flatten: number;
  partnerFlatten: number;
  flattenHold: number;
}

export type ImpactKind = "none" | "shin" | "arm";

export const tipVibration = (p: Pick<PoleState, "tipAmp" | "tipPhase">) =>
  p.tipAmp * Math.sin(p.tipPhase);

const MAX_BEND = 1.40;
const SKIER_MASS = 82;
const INNER_INERTIA = 0.42;
const OUTER_INERTIA = 0.48;
const INNER_STIFFNESS = 19;
const INNER_DAMPING = 3.25;
const OUTER_STIFFNESS = 24;
const OUTER_DAMPING = 4.15;
const CLOTH_COUPLING = 7.0;
/** Height above the snow at which the legs meet a straddled pole (m). */
const LEG_CONTACT_HEIGHT = 0.5;
/** Fabric of one panel (kg). Estimate. */
const PANEL_MASS = 0.3;
/** Feet clear of a pole only up to this height above the snow (m). */
const STRADDLE_MAX_HEIGHT = 1.6;

/**
 * Plan position of a pole in the racer's frame: u across the stance (+ to the
 * right boot), w along the heading (+ ahead of the boots).
 */
function stanceFrame(s: Pick<SkierState, "x" | "z" | "heading">, x: number, z: number) {
  const dx = x - s.x, dz = z - s.z, c = Math.cos(s.heading), n = Math.sin(s.heading);
  return { u: dx * c - dz * n, w: dx * n + dz * c };
}

/**
 * Straddle ("enfourchement"): the pole passes between the two boots, from
 * ahead of them to behind them, during the step. The FIS rules judge a gate
 * passed only when both feet and both ski tips cross the gate line, so a
 * straddled pole is a missed gate. Returns where across the stance it passed.
 */
export function straddledPole(previous: Pick<SkierState, "x" | "z" | "heading" | "height">,
  current: Pick<SkierState, "x" | "z" | "heading" | "height">, x: number, z: number): number | null {
  if (Math.max(previous.height, current.height) > STRADDLE_MAX_HEIGHT) return null;
  const a = stanceFrame(previous, x, z), b = stanceFrame(current, x, z);
  if (!(a.w > 0 && b.w <= 0)) return null;
  const f = a.w / (a.w - b.w), u = a.u + (b.u - a.u) * f;
  return Math.abs(u) < STANCE_HALF ? u : null;
}
const CLOTH_RELATIVE_DAMPING = 0.70;

function integrateAxis(
  angle: number,
  omega: number,
  partnerAngle: number,
  partnerOmega: number,
  dt: number,
): [number, number, number, number] {
  // Deux ressorts/amortisseurs couplés (semi-implicit Euler stable à 120 Hz).
  // La toile transmet progressivement l'impulsion au piquet extérieur.
  const difference = angle - partnerAngle;
  const relativeVelocity = omega - partnerOmega;
  const coupling = CLOTH_COUPLING * difference +
    CLOTH_RELATIVE_DAMPING * relativeVelocity;
  const innerAccel =
    (-INNER_STIFFNESS * angle - INNER_DAMPING * omega - coupling) /
    INNER_INERTIA;
  const outerAccel =
    (-OUTER_STIFFNESS * partnerAngle - OUTER_DAMPING * partnerOmega +
      coupling) /
    OUTER_INERTIA;

  omega += innerAccel * dt;
  partnerOmega += outerAccel * dt;
  angle += omega * dt;
  partnerAngle += partnerOmega * dt;

  angle = clamp(angle, -MAX_BEND, MAX_BEND);
  partnerAngle = clamp(partnerAngle, -MAX_BEND * 0.65, MAX_BEND * 0.65);
  if (Math.abs(angle) >= MAX_BEND) omega *= 0.23;
  if (Math.abs(partnerAngle) >= MAX_BEND * 0.65) partnerOmega *= 0.35;
  return [angle, omega, partnerAngle, partnerOmega];
}

export class PoleSimulation {
  poles: PoleState[] = [];
  lastImpacts = 0;
  lastImpactKind: ImpactKind = "none";
  lastImpactStrength = 0;
  lastRebounds = 0;
  lastReboundSide = 0;
  lastReboundStrength = 0;
  readonly length = 2;
  lastBannerHit = false;
  lastBannerCrash = false;
  lastBannerSide = 0;
  lastBannerGate = -1;
  lastBannerPenetration = 0;
  lastContactLevel: ContactLevel | null = null;
  /** Gate whose inner pole passed between the boots during the last step. */
  lastStraddleGate = -1;
  lastStraddleSide = 0;
  private readonly gatesById: Map<number,Course["gates"][number]>;
  private readonly touchedBanners = new Set<string>();
  readonly mass = 0.38;
  readonly spring = INNER_STIFFNESS;
  readonly damping = INNER_DAMPING;

  constructor(private readonly course: Course) {
    this.gatesById=new Map(course.gates.map(g=>[g.id,g]));
    for (const gate of course.gates) {
      // Inner poles of the opening, from the shared gate geometry; the second
      // pole of a speed panel moves with its partner (partnerAngle*).
      for (const pole of gatePoles(gate).filter(p => p.panel === "inner")) {
        const side = pole.side;
        this.poles.push({
          x: pole.x, z: pole.z,
          heading:gate.heading,
          gate: gate.id,
          side,
          angleX: 0,
          angleZ: 0,
          omegaX: 0,
          omegaZ: 0,
          partnerAngleX: 0,
          partnerAngleZ: 0,
          partnerOmegaX: 0,
          partnerOmegaZ: 0,
          contact: false,
          partnerContact: false,
          impacts: 0,
          tipAmp: 0,
          tipPhase: 0,
          recoilArmed: false,
          recoilStrength: 0,
          impactHeight: 1.25,
          clothEnergy: 0,
          flatten: 0,
          partnerFlatten: 0,
          flattenHold: 0,
        });
      }
    }
  }

  update(previous: SkierState, current: SkierState, dt: number): void {
    this.lastImpacts = 0;
    this.lastImpactKind = "none";
    this.lastImpactStrength = 0;
    this.lastRebounds = 0;
    this.lastReboundSide = 0;
    this.lastReboundStrength = 0;
    this.lastBannerHit = false;
    this.lastBannerCrash = false;
    this.lastBannerSide = 0;
    this.lastBannerGate = -1;
    this.lastBannerPenetration = 0;
    this.lastContactLevel = null;
    this.lastStraddleGate = -1;
    this.lastStraddleSide = 0;

    const step = clamp(dt, 0, 1 / 60);
    const travelX = current.x - previous.x;
    const travelZ = current.z - previous.z;
    const travelSq = travelX * travelX + travelZ * travelZ;
    const speed = Math.hypot(current.vx, current.vz);

    // Speed-gate textile is a collision surface, not a transparent visual.
    // Hit is evaluated at its plane with continuous (swept) crossing.
    // A shallow impact bends the shafts; critical depth is a gameplay parameter.
    const isAlreadyFalling = Boolean(current.crashCause);
    if ((!isAlreadyFalling || (current.gateCrashElapsed>.15 && !current.crashBarrier)) && speed > 1.5) {
      for (const gate of this.course.gates) {
        if (gate.z < Math.min(previous.z, current.z) - gate.width/2-2 ||
            gate.z > Math.max(previous.z, current.z) + gate.width/2+2) continue;
        const banner = detectBannerContact(previous, current, gate);
        if (!banner) continue;
        const key = `${banner.gateId}:${banner.side}`;
        const firstTouch = !this.touchedBanners.has(key);
        if (!firstTouch && (!banner.crash || isAlreadyFalling)) continue;
        this.touchedBanners.add(key);
        const p = this.poles.find((pole) =>
          pole.gate === banner.gateId && pole.side === banner.side);
        if (!p) continue;
        this.lastBannerHit = true;
        this.lastBannerSide = banner.side;
        this.lastBannerGate = banner.gateId;
        this.lastBannerPenetration = banner.penetration;
        this.lastContactLevel = banner.level;
        p.flattenHold = Math.max(p.flattenHold, banner.level === "light" ? .48 : .57);
        p.clothEnergy = Math.max(p.clothEnergy,banner.level==="light"?.55:1);
        p.tipAmp = Math.max(p.tipAmp, 0.17);
        p.impactHeight = 1.34;
        p.recoilArmed = true;
        p.recoilStrength = Math.max(p.recoilStrength, banner.level==="light"?.45:.8);
        // The inner pole flexes downhill. The cloth gives a delayed tug
        // on its partner. Flatten animation makes the tip touch the snow.
        p.omegaX += Math.max(2.4, Math.min(8.4, speed * 0.25));
        p.partnerOmegaX += 0.65;
        current.poleImpact = Math.max(current.poleImpact, banner.level==="light"?.36:.84);
        current.poleImpactSide = banner.side;
        if (banner.level === "medium" && firstTouch) {
          current.vx *= .94; current.vz *= .94;
          current.balance = Math.max(0,current.balance - .12*banner.penetration);
          current.skid = Math.max(current.skid,.22);
        }

        if (banner.crash) {
          if(isAlreadyFalling){
            secondaryImpact(current,banner.side,Math.max(banner.penetration*.6,banner.normalSpeed/35));
          }else{
            this.lastBannerCrash = true;
            beginMajorCrash(current, "banner", banner.side,
              Math.max(banner.penetration, banner.normalSpeed / 40));
          }
          // Resolve against the entry face, remove most normal momentum,
          // retain tangential inertia. Subsequent motion is a body slide.
          const entry=gateLocal(gate,previous).z <= -.04 ? -1 : 1;
          const local=gateLocal(gate,banner);
          const stop=gateWorld(gate,local.x,-.04 + entry*.20);
          current.crashBarrier={gate,side:banner.side,entry};
          const v=gateLocal(gate,{x:gate.x+current.vx,z:gate.z+current.vz});
          // Redirect a bounded fraction of the incoming energy along the
          // fabric, towards the nearest free edge. A direct hit must not
          // stop the athlete before the body can clear the panel.
          const escapeSide=banner.side*(banner.penetration<.5?-1:1);
          const escape=Math.min(speed*.48,Math.max(1.5,Math.min(9,Math.abs(v.z)*.28)));
          const tangent=escapeSide*Math.min(speed*.60,escape+Math.max(0,escapeSide*v.x)*.55);
          const impulse=gateWorld(gate,tangent,entry*Math.min(.5,Math.abs(v.z)*.04));
          current.x=stop.x;current.z=stop.z;
          const retention=isAlreadyFalling?.65:1;
          current.vx=(impulse.x-gate.x)*retention;
          current.vz=(impulse.z-gate.z)*retention;
          break;
        }
      }
    }

    for (const p of this.poles) {
      // Test sur le segment balayé par le skieur, pas seulement la frame finale.
      // Cela évite de manquer les impacts à grande vitesse.
      const fraction = travelSq < 1e-10
        ? 0
        : clamp(
            ((p.x - previous.x) * travelX +
              (p.z - previous.z) * travelZ) / travelSq,
            0,
            1,
          );
      const nearestX = previous.x + fraction * travelX;
      const nearestZ = previous.z + fraction * travelZ;
      const distance = Math.hypot(p.x - nearestX, p.z - nearestZ);
      const height = previous.height +
        fraction * (current.height - previous.height);
      // Model the racer's shoulders/arms and pole-guards, not just the
      // ski centre point. The former 0.50m threshold barely ever triggered
      // a visible touch in real play, so gates stayed perfectly straight.
      // The middle of a 7.6m gate remains completely collision-free.
      const contact = distance < 0.86 && height < 1.85;
      const slalom = this.gatesById.get(p.gate)?.gateKind === "slalom";
      const normal = poleApproachSpeed(current.vx,current.vz,p.x-previous.x,p.z-previous.z);
      const kind: ImpactKind = distance < .26 && height < .8 ? "shin" : "arm";
      const level = contactLevel(speed,normal,1-distance/.86,kind,"pole",slalom);

      if (
        contact && !p.contact && !current.crashCause && speed > 1.5 &&
        Math.hypot(p.angleX, p.angleZ) < 1.15
      ) {
        if (!this.lastContactLevel || this.lastContactLevel==="light") this.lastContactLevel=level;
        // Soft contact still sends a clearly visible bending wave along the
        // entire fiberglass rod; direct shin impacts remain the strongest.
        const grazing = clamp(1 - distance / 1.26, 0.30, 1);
        const strikeScale = kind === "shin" ? 1 : 0.87;
        const impulse = clamp(speed * 0.28 * grazing * strikeScale, 0, 5.4);
        const vx = current.vx / speed;
        const vz = current.vz / speed;

        // Les angles sont des degrés de liberté du piquet, PAS une rotation
        // rigide du fanion. Le mesh calcule une courbe le long de la tige.
        p.omegaX += ((Math.sin(p.heading??0)*vx+Math.cos(p.heading??0)*vz) * impulse * 1.08) / INNER_INERTIA;
        p.omegaZ -= ((Math.cos(p.heading??0)*vx-Math.sin(p.heading??0)*vz) * impulse * 1.08) / INNER_INERTIA;
        p.impactHeight = kind === "shin" ? 0.63 : 1.34;
        const strength = clamp(impulse / 5.4, 0, 1);
        p.clothEnergy = Math.max(p.clothEnergy, 0.20 + 0.80 * strength);
        p.tipAmp = Math.max(p.tipAmp, strength * 0.19);
        p.recoilArmed = true;
        p.recoilStrength = strength;
        p.impacts++;
        this.lastImpacts++;

        // Légère réaction du skieur, sans le bloquer ni annuler la porte.
        const braking = impulse * (kind === "shin" ? 2.4 : 1.15);
        current.vx -= (vx * braking) / SKIER_MASS;
        current.vz = Math.max(0, current.vz - (vz * braking) / SKIER_MASS);
        current.balance = clamp(
          current.balance - strength * (kind === "shin" ? 0.018 : 0.008),
          0, 1,
        );
        current.poleImpact = Math.max(current.poleImpact, strength);
        current.poleImpactSide = p.side;

        if (strength >= this.lastImpactStrength) {
          this.lastImpactKind = kind;
          this.lastImpactStrength = strength;
        }
      }
      // A brush of the body, an arm or a shin on the right side of the pole
      // only bends it (above). A fall needs the pole between the boots: in
      // a panel gate the leg on the wrong side is then inside the fabric,
      // which cannot slide over a leg as it slides under a shoulder, and the
      // pole folds into the stance. A slalom pole only folds between the
      // legs: the gate is missed (FIS rules), the racer goes on.
      const across = !current.crashCause && speed > 1.5 ? straddledPole(previous, current, p.x, p.z) : null;
      if (across !== null) {
        this.lastStraddleGate = p.gate; this.lastStraddleSide = p.side;
        // Momentum given to the pole(s) and panel struck at leg height.
        const effective = (INNER_INERTIA + (slalom ? 0 : OUTER_INERTIA)) / LEG_CONTACT_HEIGHT ** 2 + (slalom ? 0 : PANEL_MASS);
        const loss = effective / (SKIER_MASS + effective);
        const ux = current.vx / speed, uz = current.vz / speed;
        p.omegaX += (Math.sin(p.heading ?? 0) * ux + Math.cos(p.heading ?? 0) * uz) * speed / LEG_CONTACT_HEIGHT;
        p.omegaZ -= (Math.cos(p.heading ?? 0) * ux - Math.sin(p.heading ?? 0) * uz) * speed / LEG_CONTACT_HEIGHT;
        p.flattenHold = Math.max(p.flattenHold, .57); p.clothEnergy = 1; p.tipAmp = Math.max(p.tipAmp, .19);
        p.impactHeight = LEG_CONTACT_HEIGHT; p.recoilArmed = true; p.recoilStrength = 1; p.impacts++;
        current.vx *= 1 - loss; current.vz *= 1 - loss;
        current.poleImpact = 1; current.poleImpactSide = p.side;
        this.lastImpacts = Math.max(1, this.lastImpacts); this.lastImpactKind = "shin"; this.lastImpactStrength = 1;
        if (!slalom) {
          beginMajorCrash(current, "pole", across < 0 ? -1 : 1, Math.max(.5, speed / 38));
          this.lastContactLevel = "violent";
        } else if (!this.lastContactLevel || this.lastContactLevel === "light") this.lastContactLevel = "medium";
      }
      // A sliding body can hit an untouched post without restarting its fall.
      if(isAlreadyFalling && !current.crashBarrier && contact && !p.contact && distance<.48 && height<.85 && speed>2){
        const impulse=clamp(speed*.18,0,3.8);
        p.omegaX+=Math.cos(p.heading??0)*current.vz/speed*impulse/INNER_INERTIA;
        p.omegaZ-=Math.cos(p.heading??0)*current.vx/speed*impulse/INNER_INERTIA;
        p.clothEnergy=Math.max(p.clothEnergy,.5);p.tipAmp=Math.max(p.tipAmp,.12);
        p.impactHeight=.45;p.recoilArmed=true;p.recoilStrength=.55;p.impacts++;
        current.vx*=.78;current.vz*=.78;
        secondaryImpact(current,p.side,speed/24);
        this.lastImpacts++;this.lastImpactKind="shin";this.lastImpactStrength=.55;
      }
      p.contact = contact;

      // Le piquet extérieur peut lui aussi être directement touché, par
      // exemple si le joueur skie hors du corridor. On ne le rend pas rigide.
      const cos=Math.cos(p.heading??0),sin=Math.sin(p.heading??0);
      const outerX = p.x + cos*p.side*1.03-sin*.08;
      const outerZ = p.z - sin*p.side*1.03-cos*.08;
      const outerFraction = travelSq < 1e-10
        ? 0
        : clamp(
            ((outerX - previous.x) * travelX +
              (outerZ - previous.z) * travelZ) / travelSq,
            0,
            1,
          );
      const outerNearestX = previous.x + outerFraction * travelX;
      const outerNearestZ = previous.z + outerFraction * travelZ;
      const outerDistance = Math.hypot(
        outerX - outerNearestX, outerZ - outerNearestZ,
      );
      const outerHeight = previous.height +
        outerFraction * (current.height - previous.height);
      const outerContact = !slalom && outerDistance < 0.80 && outerHeight < 1.85;
      if (
        outerContact && !p.partnerContact && !current.crashCause && speed > 1.5 &&
        Math.hypot(p.partnerAngleX, p.partnerAngleZ) < 0.95
      ) {
        const impulse = clamp(speed * 0.20 *
          clamp(1 - outerDistance / 1.20, 0.30, 1), 0, 4.0);
        const vx = current.vx / speed;
        const vz = current.vz / speed;
        p.partnerOmegaX += (sin*vx+cos*vz)*impulse/OUTER_INERTIA;
        p.partnerOmegaZ -= (cos*vx-sin*vz)*impulse/OUTER_INERTIA;
        p.impactHeight = 1.22;
        const strength = clamp(impulse / 4.0, 0, 1);
        p.clothEnergy = Math.max(p.clothEnergy, 0.16 + 0.84 * strength);
        p.tipAmp = Math.max(p.tipAmp, 0.12 * strength);
        p.recoilArmed = true;
        p.recoilStrength = Math.max(p.recoilStrength, strength);
        current.poleImpact = Math.max(current.poleImpact, strength);
        current.poleImpactSide = p.side;
        current.vx -= vx * impulse / SKIER_MASS;
        current.vz = Math.max(0, current.vz - vz * impulse / SKIER_MASS);
        this.lastImpacts++;
        p.impacts++;
        if (strength >= this.lastImpactStrength) {
          this.lastImpactKind = "arm";
          this.lastImpactStrength = strength;
        }
      }
      const outerNormal=poleApproachSpeed(current.vx,current.vz,outerX-previous.x,outerZ-previous.z);
      if(outerContact && !current.crashCause && outerHeight<.8 && Math.hypot(p.partnerAngleX,p.partnerAngleZ)<.95 &&
        contactLevel(speed,outerNormal,1-outerDistance/.80,"shin","pole")==="violent"){
        beginMajorCrash(current,"pole",p.side,Math.max(.5,outerNormal/38));
        current.vx+=p.side*1.3;current.vz*=.72;
        this.lastContactLevel="violent";this.lastImpactKind="shin";this.lastImpactStrength=1;
        this.lastImpacts=Math.max(1,this.lastImpacts);p.impactHeight=.63;
      }
      p.partnerContact = outerContact;

      const innerX = integrateAxis(
        p.angleX, p.omegaX, p.partnerAngleX, p.partnerOmegaX, step,
      );
      p.angleX = innerX[0];
      p.omegaX = innerX[1];
      p.partnerAngleX = innerX[2];
      p.partnerOmegaX = innerX[3];

      const innerZ = integrateAxis(
        p.angleZ, p.omegaZ, p.partnerAngleZ, p.partnerOmegaZ, step,
      );
      p.angleZ = innerZ[0];
      p.omegaZ = innerZ[1];
      p.partnerAngleZ = innerZ[2];
      p.partnerOmegaZ = innerZ[3];

      // Plafond vectoriel pour éviter une tige physiquement impossible.
      const tilt = Math.hypot(p.angleX, p.angleZ);
      if (tilt > MAX_BEND) {
        p.angleX *= MAX_BEND / tilt;
        p.angleZ *= MAX_BEND / tilt;
        p.omegaX *= 0.35;
        p.omegaZ *= 0.35;
      }

      p.tipAmp *= Math.exp(-6.8 * step);
      if (p.tipAmp < 0.00001) p.tipAmp = 0;
      p.tipPhase = (p.tipPhase + 2 * Math.PI * 16 * step) % (2 * Math.PI);
      p.clothEnergy *= Math.exp(-3.7 * step);
      if (p.clothEnergy < 0.0001) p.clothEnergy = 0;

      // The flexible flag strikes snow on a brush: inner shaft folds first,
      // outer shaft follows the cloth tension with a short physical delay.
      p.flattenHold = Math.max(0, p.flattenHold - step);
      const foldTarget = p.flattenHold > 0 ? 1 : 0;
      const foldRate = foldTarget ? 28 : 3.7;
      p.flatten += (foldTarget - p.flatten) *
        (1 - Math.exp(-foldRate * step));
      const partnerTarget = p.flatten * 0.94;
      p.partnerFlatten += (partnerTarget - p.partnerFlatten) *
        (1 - Math.exp(-(p.flattenHold > 0 ? 11 : 4.5) * step));

      if (
        p.recoilArmed &&
        tilt < 0.095 &&
        p.angleX * p.omegaX + p.angleZ * p.omegaZ < 0
      ) {
        p.recoilArmed = false;
        if (p.recoilStrength > 0.13) {
          this.lastRebounds++;
          if (p.recoilStrength >= this.lastReboundStrength) {
            this.lastReboundSide = p.side;
            this.lastReboundStrength = p.recoilStrength;
          }
        }
      }
    }
  }
}