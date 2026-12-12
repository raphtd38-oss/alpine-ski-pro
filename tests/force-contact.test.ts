import { describe, it, expect } from 'vitest';
import { COURSES, EQUIPMENT } from '../src/game/course';
import { initialState, stepPhysics, FIXED_DT, FixedClock, SKIER_MASS_KG } from '../src/game/physics';
import { replayAt } from '../src/game/race';
import type { Frame } from '../src/game/types';

const fixture = (edge=0,height=0): Frame => ({t:10,x:0,z:100,heading:.3,
  edge,height,tuck:.4,fallen:0,vx:8,vz:27,pressure:height?0:1.15,
  lateralAcceleration:height?0:Math.sign(edge)*17,load:edge>0?.86:.14,
  edgeLeft:edge*(edge<0?.89:1),edgeRight:edge*(edge>0?.89:1),
  skiYawLeft:.3,skiYawRight:.3,startPhase:12});

describe('120Hz force telemetry',()=>{
  const control={steer:.8,tuck:true,brake:false,jump:false};
  it('conserves the normal-force split and reports a = v²/R',()=>{
    const s={...initialState(),vz:27};
    for(let i=0;i<72;i++) stepPhysics(s,control,EQUIPMENT.SG,COURSES.SG,FIXED_DT);
    expect(s.normalForceLeft+s.normalForceRight).toBeCloseTo(SKIER_MASS_KG*s.normalAcceleration,6);
    expect(s.normalForceLeft).toBeGreaterThan(s.normalForceRight);
    expect(s.turnRadius).toBeCloseTo((s.vx*s.vx+s.vz*s.vz)/Math.abs(s.lateralAcceleration),0);
    expect(s.edgeLeft).toBeGreaterThan(s.edgeRight);
  });
  it('has no snow force or steering torque in flight; lands with damped absorption',()=>{
    const a={...initialState(),vz:25,height:1,verticalSpeed:0};const b={...a};
    stepPhysics(a,control,EQUIPMENT.SG,COURSES.SG,FIXED_DT);
    stepPhysics(b,{...control,steer:-.8},EQUIPMENT.SG,COURSES.SG,FIXED_DT);
    expect(a.normalForceLeft+a.normalForceRight).toBe(0);
    expect(a.lateralAcceleration).toBe(0);expect(a.heading).toBe(b.heading);
    expect(a.vx).toBe(b.vx);expect(a.vz).toBe(b.vz);
    for(let i=0;i<400 && a.normalForceLeft+a.normalForceRight===0;i++) stepPhysics(a,{...control,steer:0},EQUIPMENT.SG,COURSES.SG,FIXED_DT);
    expect(a.height).toBe(0);expect(a.landingShock).toBeGreaterThan(0);
    for(let i=0;i<12;i++) stepPhysics(a,{...control,steer:0},EQUIPMENT.SG,COURSES.SG,FIXED_DT);
    expect(a.suspension).toBeGreaterThan(0);
  });
  it('repeats steering, edge changes and a jump at 30/60/144 render Hz',()=>{
    const runs=[30,60,144].map(fps=>{
      const s={...initialState(),vz:24}, clock=new FixedClock();let tick=0;
      for(let frame=0;frame<fps*8;frame++) clock.advance(1/fps,dt=>{
        stepPhysics(s,{steer:Math.sin(tick/55)*.8,tuck:true,brake:false,
          jump:tick===250},EQUIPMENT.SG,COURSES.SG,dt);tick++;
      });
      return s;
    });
    for(const s of runs) for(const key of ['x','z','edgeLeft','edgeRight','suspension','height','load'] as const)
      expect(s[key]).toBeCloseTo(runs[0][key],8);
  });
  it('preserves optional two-ski channels in old and new replays',()=>{
    const a=fixture(.5), b={...fixture(-.5),t:11};
    const mid=replayAt([a,b],10.5)!;
    expect(mid.edgeLeft).toBeCloseTo((a.edgeLeft!+b.edgeLeft!)/2);
    expect(replayAt([{...a,edgeLeft:undefined},{...b,edgeLeft:undefined}],10.5)!.edgeLeft).toBeUndefined();
  });
});

