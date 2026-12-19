import { Color, Vec3 } from "playcanvas";
import type { Course,Frame,SkierState } from "../game/types";
import { terrainHeight } from "../game/course";
import type { Renderer } from "./engine";
import { JOINT,RAD } from "../game/athlete/anatomy";
import { FIXED_DT } from "../game/physics";

/** Lift the observer on an uphill orbit until the sight line clears the snow. */
export function inspectionCamera(focus:Vec3,x:number,y:number,z:number,course:Course) {
  for(let i=1;i<=8;i++) {
    const t=i/8;
    const floor=terrainHeight(focus.x+(x-focus.x)*t,focus.z+(z-focus.z)*t,course);
    y=Math.max(y,focus.y+(floor+.055-focus.y)/t);
  }
  return new Vec3(x,y,z);
}

/** Opt-in inspection of the same actor and fixed-step race as the player sees. */
export class AthleteInspection {
  private readonly driver: HTMLInputElement;
  private readonly panel = document.createElement("details");
  private readonly yaw: HTMLInputElement;
  private readonly distance: HTMLInputElement;
  private readonly display: HTMLOutputElement;
  private readonly skeleton: HTMLInputElement;
  private readonly speed: HTMLSelectElement;
  private readonly pitch: HTMLInputElement;
  private readonly orbit: HTMLInputElement;
  private stepPending = false;
  private records: string[] = [];
  private recording = false;
  private lastRecordTime = -Infinity;
  private lastText = "";
  private readonly boneColor = new Color(.22, .93, 1);
  private readonly forceColor = new Color(1, .59, .05);
  private readonly centerColor = new Color(1, .17, .36);

  constructor() {
    this.panel.id = "athlete-inspection";
    this.panel.open = !window.matchMedia("(pointer: coarse)").matches;
    this.panel.innerHTML = `<summary>Analyse du skieur</summary>
      <div class="analysis-tools"><label><input type="checkbox" name="driver"> Pilote d’essai</label><label><input type="checkbox" name="orbit" checked> Caméra libre</label>
      <label><input type="checkbox" name="bones"> Squelette et appuis</label>
      <label>Tourner <input aria-label="Angle autour du skieur" name="yaw" type="range" min="-180" max="180" value="18"></label>
      <label>Hauteur <input aria-label="Élévation de la caméra" name="pitch" type="range" min="-12" max="78" value="8"></label>
      <label>Distance <input aria-label="Distance de la caméra" name="distance" type="range" min="0.7" max="7" step=".1" value="2.8"></label>
      <label>Cadrage <select name="focus"><option value="auto">Corps</option><option value="head">Casque</option><option value="feet">Chaussures et plaques</option></select></label>
      <label>Lecture <select name="speed"><option value="1">× 1</option><option value=".25">× ¼</option><option value="0">Arrêt</option></select></label>
      <button type="button" name="step">Un pas · 1/120 s</button><button type="button" name="record">Enregistrer CSV</button>
      <output></output></div>`;
    document.body.appendChild(this.panel);
    document.body.classList.add("athlete-review");
    const field = <T extends HTMLElement>(name: string) => this.panel.querySelector<T>('[name="' + name + '"]')!;
    this.driver = field("driver");
    this.yaw = field("yaw"); this.distance = field("distance"); this.pitch = field("pitch");
    this.orbit = field("orbit"); this.skeleton = field("bones"); this.speed = field("speed");
    this.display = this.panel.querySelector("output")!;
    field("step").onclick = () => { this.speed.value = "0"; this.stepPending = true; };
    const record = field<HTMLButtonElement>("record");
    record.onclick = () => {
      if (this.recording) {
        const csv = new Blob([this.records.join("\n") + "\n"], { type: "text/csv;charset=utf-8" });
        const link = document.createElement("a");
        link.href = URL.createObjectURL(csv);
        link.download = "cortina-biomecanique.csv";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      } else {
        this.records = ["temps_s,vitesse_kmh,genou_g_deg,genou_d_deg,collier_g_deg,collier_d_deg,appui_g_N,appui_d_N,erreur_os_m"];
        this.lastRecordTime = -Infinity;
      }
      this.recording = !this.recording;
      record.textContent = this.recording ? "Exporter CSV" : "Enregistrer CSV";
    };
  }

  get automatic() { return this.driver.checked; }

  seconds(realDt: number) {
    if (this.stepPending) {
      this.stepPending = false;
      return FIXED_DT;
    }
    return realDt * Number(this.speed.value);
  }

  update(renderer: Renderer, f: Frame, state?:SkierState) {
    const athlete = renderer.athlete;
    const d = athlete.getCompetitionDiagnostics();
    if (!d || !athlete.joints.Head) return;
    const j = athlete.joints;
    const pelvis = j.Pelvis.getPosition();
    if (this.orbit.checked) {
      const distance = Number(this.distance.value);
      const yaw = f.heading + Number(this.yaw.value) * Math.PI / 180;
      const pitch = Number(this.pitch.value) * Math.PI / 180;
      const focus = this.panel.querySelector<HTMLSelectElement>('[name="focus"]')!.value;
      const target = focus === "feet" && j.LFoot && j.RFoot ? j.LFoot.getPosition().clone().lerp(j.LFoot.getPosition(), j.RFoot.getPosition(), .5)
        : pelvis.clone().lerp(pelvis, j.Head.getPosition(), focus === "head" || (focus === "auto" && distance < 1.5) ? .91 : .32);
      renderer.camera.setPosition(inspectionCamera(target,target.x + Math.sin(yaw) * Math.cos(pitch) * distance,
        target.y + Math.sin(pitch) * distance, target.z + Math.cos(yaw) * Math.cos(pitch) * distance,renderer.world.course));
      renderer.camera.lookAt(target);
      renderer.camera.camera!.fov = 39;
      athlete.root.enabled = true;
    }
    if (this.skeleton.checked) {
      for (const bone of Object.values(athlete.bones)) {
        if (bone.parent && bone !== j.Pelvis) renderer.app.drawLine(bone.getPosition(), bone.parent.getPosition(), this.boneColor, false);
      }
      const line=(a:Vec3,b:Vec3,color:Color)=>renderer.app.drawLine(a,b,color,false);
      for(const [i,ski] of (state?.mechanics?.skis??[]).entries()) {
        for(const p of ski.contacts) {
          const base=new Vec3(p.x,p.y,p.z);
          line(base.clone().add(new Vec3(-.025,0,0)),base.clone().add(new Vec3(.025,0,0)),this.centerColor);
          line(base,base.clone().add(new Vec3(p.fx,p.fy,p.fz).mulScalar(.001)),this.forceColor);
        }
        const side=i===0?"R":"L";
        for(const [key,limits,torque] of [[side+"Knee",JOINT.knee,ski.kneeTorque],
          [side+"Elbow",JOINT.elbow,ski.elbow.torque],[side+"Ankle",JOINT.cuff,ski.cuff.torque]] as const) {
          const joint=j[key],o=joint.getPosition(),q=joint.getRotation();
          const axis=q.transformVector(new Vec3(1,0,0));
          line(o,o.clone().add(axis.clone().mulScalar(.08)),this.boneColor);
          line(o,o.clone().add(axis.mulScalar(torque*.0012)),this.centerColor);
          let previous:Vec3|undefined;
          for(let k=0;k<=12;k++) {
            const a=limits.min+(limits.max-limits.min)*k/12;
            const p=q.transformVector(new Vec3(0,-.085*Math.cos(a),.085*Math.sin(a))).add(o);
            if(previous)line(previous,p,this.forceColor);
            previous=p;
          }
        }
      }
      // Segment-weighted body centre, displayed without equipment mass.
      const c = new Vec3();
      const add = (a: string, b: string, fraction: number, mass: number) => {
        if (j[a] && j[b]) c.add(new Vec3().lerp(j[a].getPosition(), j[b].getPosition(), fraction).mulScalar(mass));
      };
      add("Pelvis", "Neck", .50, .4346); add("Neck", "Head", .65, .0694);
      for (const side of ["L", "R"]) {
        add(side+"Hip",side+"Knee",.41,.1416); add(side+"Knee",side+"Ankle",.445,.0433);
        add(side+"Ankle",side+"Foot",.50,.0137); add(side+"UpperArm",side+"Elbow",.58,.0271);
        add(side+"Elbow",side+"Wrist",.46,.0162); add(side+"Wrist",side+"Wrist",0,.0061);
      }
      for (const axis of [new Vec3(.075,0,0),new Vec3(0,.075,0),new Vec3(0,0,.075)]) {
        renderer.app.drawLine(c.clone().sub(axis), c.clone().add(axis), this.centerColor, false);
      }
    }
    const knees = [d.leftKneeFlexionDeg, d.rightKneeFlexionDeg];
    const forces = [f.normalForceRight ?? 0, f.normalForceLeft ?? 0];
    const values = [f.t, (f.speed ?? Math.hypot(f.vx ?? 0, f.vz ?? 0))*3.6, ...knees, ...d.cuffFlexDeg, ...forces, d.segmentErrorM];
    if (this.recording && (f.t < this.lastRecordTime || f.t - this.lastRecordTime >= .025)) {
      this.records.push(values.map(v => v.toFixed(6)).join(","));
      this.lastRecordTime = f.t;
    }
    const n = (v: number) => v.toFixed(0);
    let text = `${values[1].toFixed(0)} km/h · ${f.t.toFixed(2)} s\nGenoux G/D ${knees.map(n).join(" / ")}° · Colliers ${d.cuffFlexDeg.map(n).join(" / ")}°\nAppuis ${forces.map(n).join(" / ")} N · Écart des os ${(d.segmentErrorM * 1000).toFixed(2)} mm`;
    if(state?.mechanics) {
      const m=state.mechanics,skis=[m.skis[1],m.skis[0]];
      const pair=(get:(ski:typeof skis[number])=>number,precision=0)=>skis.map(k=>get(k).toFixed(precision)).join(" / ");
      text+="\nCarres "+pair(k=>(k.roll.angle-k.neutralRoll)/RAD)+"° · Flex "+pair(k=>1000*k.bend,1)+" mm";
      text+="\nGenoux "+pair(k=>k.kneeTorque)+" N·m · Bâtons "+pair(k=>k.poleForce)+" N";
      text+="\nTendon rotulien "+pair(k=>k.tendonForce)+" N · Allongement "+pair(k=>1000*k.tendonStretch,1)+" mm";
      text+="\nAccél. tang. "+m.speedChange.toFixed(1)+" · lat. "+state.lateralAcceleration.toFixed(1)+" m/s²";
      text+="\nPénétration max. "+pair(k=>1000*Math.max(...k.contacts.map(c=>c.penetration)),1)+" mm";
      text+="\nCollision "+(state.crashCause??(state.poleImpact>0?"piquet":"aucune"))+" · Image "+renderer.app.stats.frame.ms.toFixed(1)+" ms";
    }
    if (text !== this.lastText) {
      this.display.value = text;
      this.lastText = text;
    }
  }
}
