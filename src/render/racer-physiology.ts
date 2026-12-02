import type { Course, Frame } from "../game/types";
import { angleDiff, clamp } from "../game/types";
import { terrainHeight } from "../game/course";
import { SKIER_MASS_KG } from "../game/physics";

const weightN = SKIER_MASS_KG * 9.81;
const radians = Math.PI / 180;
const unit = (v: number) => clamp(v, 0, 1);

/** Effort and gaze are visual effectors. They never write to the ski state. */
export class RacerPhysiology {
  private lastTime: number | undefined;
  private phase = 0;
  private gaze = 0;
  private fatigue = 0;
  private quad = [0, 0];
  private posterior = [0, 0];

  reset() {
    this.lastTime = undefined;
    this.phase = this.gaze = this.fatigue = 0;
    this.quad = [0, 0];
    this.posterior = [0, 0];
  }

  sample(f: Frame, course: Course, kneeDeg: readonly number[]) {
    const time = (f.startPhase ?? 1) < 0 ? f.startPhase! : f.t;
    const elapsed = this.lastTime === undefined ? 0 : time - this.lastTime;
    const seek = this.lastTime === undefined || elapsed < 0 || elapsed > .5;
    const dt = seek ? 0 : elapsed;
    this.lastTime = time;
    const grounded = f.height <= .005;
    const total = grounded ? Math.max(0, f.pressure ?? 1) * weightN : 0;
    const leftShare = unit(f.load ?? .5);
    // The GLB left leg is at simulation +X, i.e. the right contact channel.
    const support = [
      grounded ? f.normalForceRight ?? total * (1 - leftShare) : 0,
      grounded ? f.normalForceLeft ?? total * leftShare : 0,
    ];
    const shock = unit(f.landingShock ?? 0);
    for (let i = 0; i < 2; i++) {
      const load = clamp(support[i] / weightN, 0, 2.5);
      const flex = Math.sin(clamp(kneeDeg[i], 0, 115) * radians);
      const extension = unit(.045 + load * (.26 + .49 * flex) + .17 * shock);
      const posterior = unit(.05 + load * (.20 + .20 * flex) + .12 * shock);
      const follow = (current: number, target: number) => seek ? target :
        current + (target - current) * -Math.expm1(-dt / (target > current ? .075 : .16));
      this.quad[i] = follow(this.quad[i], extension);
      this.posterior[i] = follow(this.posterior[i], posterior);
    }
    const speed = f.speed ?? Math.hypot(f.vx ?? 0, f.vz ?? 0);
    const strain = unit((this.quad[0] + this.quad[1]) * .60 + speed / 160);
    this.fatigue = seek ? 0 : unit(this.fatigue + dt *
      (strain * strain / 120 - (1 - strain) * this.fatigue / 45));
    const rate = .24 + .26 * strain + .13 * this.fatigue;
    this.phase = seek ? time * rate : this.phase + dt * rate;
    const breath = .5 - .5 * Math.cos(2 * Math.PI * this.phase);
    const target = course.gates.find(g => g.z > f.z + Math.max(5, speed * .35));
    const gazeTarget = !target || speed < 2 ? 0 : clamp(
      angleDiff(Math.atan2(target.x - f.x, target.z - f.z), f.heading) / radians, -23, 23);
    this.gaze = seek ? gazeTarget : this.gaze + (gazeTarget - this.gaze) * -Math.expm1(-dt * 5);
    const ahead = clamp(speed * .38, 2, 13);
    const dx = Math.sin(f.heading) * ahead, dz = Math.cos(f.heading) * ahead;
    const h0 = terrainHeight(f.x, f.z, course);
    const curvature = (terrainHeight(f.x + dx, f.z + dz, course) -
      2 * h0 + terrainHeight(f.x - dx, f.z - dz, course)) / (ahead * ahead);
    const blinkCycle = ((time % 9.35) + 9.35) % 9.35;
    const blink = Math.max(0, 1 - Math.abs(blinkCycle - 2.37) / .092,
      1 - Math.abs(blinkCycle - 6.83) / .080);
    return { quadriceps: [...this.quad], posterior: [...this.posterior], supportN: support,
      fatigue: this.fatigue, breath, jaw: unit(.14 * breath + .38 * strain + .20 * shock),
      blink, gazeDeg: this.gaze, prepareCompression: grounded ? unit(curvature * speed * speed / 12) : 0 };
  }
}
