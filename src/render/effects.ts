import * as pc from "playcanvas";
import type { Course, SkierState, Quality } from "../game/types";
import { terrainHeight } from "../game/course";
import { activeVenetoTerrain } from "../game/veneto-terrain";
import { bodySlideQuad, skiTrackQuad, snowSprayVelocity, snowPlumeIntensity, type TrackSample, type SkiContactPoints } from "../game/snow";
import { skiSnowMark, snowPlumeSource, crashSnowEnergy, bodySnowVelocity } from "../game/snow-contact";
import { sampleSnowSurface } from "../game/surface";
import { material, meshEntity, rng } from "./geometry";

interface Crystal {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  size: number;
}

export class SnowEffects {
  root = new pc.Entity("Snow effects");
  trail: pc.Entity;
  /** Thin pale shoulders of freshly displaced powder beside each edge groove. */
  ridges: pc.Entity;
  spray: pc.Entity;
  positions: number[];
  ridgePositions: number[];
  indices: number[];
  cursor = 0;
  lastSample: TrackSample | null = null;
  lastBodySample: TrackSample | null = null;
  bodyTrackSegments=0;
  particles: Crystal[] = [];
  random = rng(20261116);
  emissionTime = 0;
  sprayDrawTime = 0;
  mat: pc.StandardMaterial;
  ridgeMat: pc.StandardMaterial;
  sprayMat: pc.StandardMaterial;
  particleLimit: number;
  powderTexture: pc.Texture;
  private contact?: pc.Entity;
  private contactMat?: pc.StandardMaterial;
  private contactGrid: number[] = [];
  private contactPositions: number[] = [];
  measured: boolean;

  constructor(
    public app: pc.Application,
    public c: Course,
    public quality: Quality,
  ) {
    app.root.addChild(this.root);
    this.measured = Boolean(activeVenetoTerrain());
    if (c.site === "cortina") {
      // One feathered patch for both runners. The close chase lens also needs
      // contact shading on devices where cascaded shadows are switched off.
      const indices: number[] = [], colors: number[] = [];
      const mat = this.contactMat = material("Ski contact on snow","#19314a");
      mat.opacityVertexColor = true;
      mat.opacityVertexColorChannel = "a";
      mat.blendType = pc.BLEND_NORMAL;
      mat.depthWrite = false;
      mat.depthBias = -2;
      mat.slopeDepthBias = -2;
      mat.cull = pc.CULLFACE_NONE;
      mat.update();
      for (let i=0; i<=8; i++) for (let j=0; j<=12; j++) {
        const x = (j-6)*.096, z = (i-4)*.26;
        const underBoot = Math.exp(-(((Math.abs(x)-.192)/.105)**2+(z/.59)**2));
        const ambient = Math.exp(-((x/.38)**2+(z/.55)**2));
        const alpha = i>0 && j>0 && i<8 && j<12 ? .31*underBoot+.19*ambient : 0;
        this.contactGrid.push(x,z);
        this.contactPositions.push(x,0,z);
        colors.push(1,1,1,alpha);
        const k=i*13+j;
        if (i<8 && j<12) indices.push(k,k+13,k+1,k+1,k+13,k+14);
      }
      this.contact = meshEntity(app.graphicsDevice,this.root,"Contact under the ski bases",
        this.contactPositions,indices,mat,colors);
      this.contact.render!.castShadows = false;
      this.contact.enabled = false;
    }
    this.mat = material("Carved ski grooves", "#9bb4c1");
    this.mat.opacity = this.measured ? 0.48 : 0.43;
    this.mat.blendType = pc.BLEND_NORMAL;
    this.mat.depthWrite = false;
    this.mat.cull = pc.CULLFACE_NONE;
    this.mat.update();

    const count = { low: 260, medium: 500, high: 900, ultra: 1400 }[quality];
    this.particleLimit = (this.measured ? {low:40,medium:110,high:220,ultra:320} : {low:18,medium:65,high:115,ultra:180})[quality];
    this.positions = Array(count * 12).fill(0);
    this.ridgePositions = Array(count * 12).fill(0);
    // Unused ribbon cells stay well below the mountainside; they never flash
    // at the start when the geometry buffer is still empty.
    for (let i = 1; i < this.positions.length; i += 3) {
      this.positions[i] = -1000;
      this.ridgePositions[i] = -1000;
    }
    this.indices = [];
    const upNormals: number[] = [];
    for (let i = 0; i < count; i++) {
      const n = i * 4;
      this.indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
      for (let v = 0; v < 4; v++) upNormals.push(0, 1, 0);
    }
    this.trail = meshEntity(
      app.graphicsDevice,
      this.root,
      "Persistent slope-following ski tracks",
      this.positions,
      this.indices,
      this.mat,
    );
    this.trail.render!.castShadows = false;
    const trailMesh = this.trail.render!.meshInstances[0].mesh!;
    trailMesh.setNormals(upNormals);
    trailMesh.update();

    this.ridgeMat = material("Raised fresh snow along ski edges", "#ecf5f7");
    this.ridgeMat.opacity = this.measured ? .62 : .53;
    this.ridgeMat.blendType = pc.BLEND_NORMAL;
    this.ridgeMat.depthWrite = false;
    this.ridgeMat.cull = pc.CULLFACE_NONE;
    this.ridgeMat.update();
    this.ridges = meshEntity(
      app.graphicsDevice, this.root,
      "Dual outside ski edge snow ridges",
      this.ridgePositions, this.indices, this.ridgeMat,
    );
    this.ridges.render!.castShadows = false;
    const ridgeMesh = this.ridges.render!.meshInstances[0].mesh!;
    ridgeMesh.setNormals(upNormals);
    ridgeMesh.update();

    this.sprayMat = material("Carving powder crystals", "#f0f7fa");
    this.sprayMat.emissive.set(0.035, 0.045, 0.055);
    this.sprayMat.cull = pc.CULLFACE_NONE;
    this.sprayMat.opacity = 0.86;
    this.sprayMat.blendType = pc.BLEND_NORMAL;
    this.sprayMat.depthWrite = false;
    if (c.site === "cortina") {
      // The billboard normals follow the lens. Sunlight on those normals
      // turned the spray into blue discs whenever the camera faced the sun.
      this.sprayMat.useLighting = false;
      this.sprayMat.emissive.set(1.16,1.19,1.22);
      this.sprayMat.opacity = .54;
      this.sprayMat.opacityVertexColor = true;
      this.sprayMat.opacityVertexColorChannel = "a";
    }
    // A soft granular opacity mask replaces visible square particle cards.
    const powder = document.createElement("canvas");
    powder.width = powder.height = 64;
    const ctx = powder.getContext("2d")!;
    const pixels = ctx.createImageData(64,64);
    const noise = rng(919);
    for(let y=0;y<64;y++) for(let x=0;x<64;x++) {
      const r=Math.hypot((x-31.5)/31.5,(y-31.5)/31.5);
      const envelope=Math.pow(Math.max(0,1-r*r),2.1);
      const density=Math.round(255*envelope*(.57+.43*noise()));
      const i=(y*64+x)*4;
      pixels.data.set([density,density,density,255],i);
    }
    ctx.putImageData(pixels,0,0);
    this.powderTexture=new pc.Texture(app.graphicsDevice,{name:"Soft granular powder opacity",mipmaps:true});
    this.powderTexture.setSource(powder);
    this.powderTexture.addressU=this.powderTexture.addressV=pc.ADDRESS_CLAMP_TO_EDGE;
    this.sprayMat.opacityMap=this.powderTexture;
    this.sprayMat.opacityMapChannel="r";
    this.sprayMat.update();
    this.spray = meshEntity(
      app.graphicsDevice,
      this.root,
      "Speed-relative carving spray",
      [0, -1000, 0, 0, -1000, 0, 0, -1000, 0],
      [0, 1, 2],
      this.sprayMat, undefined, [0,0,1,0,0,1],
    );
    this.spray.render!.castShadows = false;
    this.spray.enabled = false;
  }

  update(s: SkierState, dt: number, active: boolean, cameraPosition: pc.Vec3, feet?: SkiContactPoints) {
    dt = Math.min(0.1, Math.max(0, dt));
    const speed = Math.hypot(s.vx, s.vz);
    const grounded = s.height <= 0.005;
    if (this.contact && feet) {
      this.contact.enabled = grounded && !s.crashCause;
      if (this.contact.enabled) {
        const x = (feet.left.x+feet.right.x)/2, z = (feet.left.z+feet.right.z)/2;
        const angle = Math.atan2(feet.left.z-feet.right.z,feet.right.x-feet.left.x);
        const co = Math.cos(angle), si = Math.sin(angle), p = this.contactPositions;
        for (let i=0,k=0; i<this.contactGrid.length; i+=2,k+=3) {
          const u = this.contactGrid[i], v = this.contactGrid[i+1];
          p[k] = x+co*u+si*v;
          p[k+2] = z-si*u+co*v;
          p[k+1] = terrainHeight(p[k],p[k+2],this.c)+.003;
        }
        const mesh = this.contact.render!.meshInstances[0].mesh!;
        mesh.setPositions(p);
        mesh.update();
      }
    }
    if (!active || !grounded || s.crashCause) {
      // Do not connect tracks across a jump or a restart.
      this.lastSample = null;
    } else if (
      speed > 1 &&
      (!this.lastSample ||
        Math.hypot(s.x - this.lastSample.x, s.z - this.lastSample.z) > 0.34)
    ) {
      const current: TrackSample = { x: s.x, z: s.z, heading: s.heading, feet };
      if (this.lastSample) {
        const ground = (x: number, z: number) => terrainHeight(x, z, this.c);
        for (const skiSide of [-1, 1] as const) {
          const skiOffset = skiSide * 0.18;
          const contact = skiSnowMark(s, skiSide);
          const cut = skiTrackQuad(this.lastSample, current, skiOffset,
            contact.halfWidthM, ground);
          const ridge = skiTrackQuad(this.lastSample, current,
            skiOffset + contact.ridgeOffsetM,
            contact.ridgeHalfWidthM, ground);
          const offset = this.cursor * 12;
          for (let k = 0; k < 12; k++) {
            this.positions[offset + k] = cut[k];
            this.ridgePositions[offset + k] =
              k % 3 === 1 ? ridge[k] + contact.ridgeHeightM : ridge[k];
          }
          this.cursor = (this.cursor + 1) % (this.positions.length / 12);
        }
        const grooveMesh = this.trail.render!.meshInstances[0].mesh!;
        grooveMesh.setPositions(this.positions);
        grooveMesh.update();
        const ridgeMesh = this.ridges.render!.meshInstances[0].mesh!;
        ridgeMesh.setPositions(this.ridgePositions);
        ridgeMesh.update();
      }
      this.lastSample = current;
    }

    // Do not join the last ski mark to the first body trace, or leave tracks
    // while airborne or stationary. Reuse bounded ribbon buffers.
    if(!active||!grounded||!s.crashCause||speed<.7){this.lastBodySample=null;}
    else{
      const current:TrackSample={x:s.x,z:s.z,heading:s.heading};
      const prev=this.lastBodySample;
      if(!prev)this.lastBodySample=current;
      else{
        const distance=Math.hypot(current.x-prev.x,current.z-prev.z);
        if(distance>5){this.lastBodySample=current;}
        else if(distance>.28){
          const width=.19+.12*Math.min(1,s.gateCrashElapsed/.6);
          const cut=bodySlideQuad(prev,current,width,(x,z)=>terrainHeight(x,z,this.c));
          if(cut.length===12){
            const offset=this.cursor*12;
            for(let k=0;k<12;k++){this.positions[offset+k]=cut[k];this.ridgePositions[offset+k]=k%3===1?-1000:cut[k];}
            this.cursor=(this.cursor+1)%(this.positions.length/12);
            const groove=this.trail.render!.meshInstances[0].mesh!;groove.setPositions(this.positions);groove.update();
            const ridge=this.ridges.render!.meshInstances[0].mesh!;ridge.setPositions(this.ridgePositions);ridge.update();
            this.bodyTrackSegments++;
          }
          this.lastBodySample=current;
        }
      }
    }

    const crashEnergy = s.crashCause ? crashSnowEnergy(s.gateCrashElapsed,speed,s.gateCrashSeverity,s.crashSecondaryShock) : crashSnowEnergy(s.gateCrashElapsed);
    const snow = sampleSnowSurface(s.x, s.z, this.c);
    const plumeIntensity = Math.max(
      (s.crashCause ? 0 : snowPlumeIntensity(s, speed)) *
        (0.82 + 0.34 * snow.depth + 0.14 * snow.ice),
      crashEnergy * 1.55,
    );
    const emitting =
      active && grounded && this.particleLimit > 0 && plumeIntensity > 0.22;
    if (emitting) {
      // Emit by elapsed time, not by frames, so 30/60/144 Hz remain comparable.
      this.emissionTime = Math.min(this.emissionTime + dt, 0.1);
      const tick = 1 / 40;
      while (this.emissionTime >= tick) {
        this.emissionTime -= tick;
        const n = Math.min(
          this.quality === "low" ? (this.measured?6:4) : (this.measured?16:11),
          Math.ceil(plumeIntensity * (this.measured?2.8:1.75) + plumeIntensity*snow.depth*.45),
        );
        for (let i = 0; i < n && this.particles.length < this.particleLimit; i++) {
          const random = this.random();
          const source = snowPlumeSource(s, i, speed, random);
          const v = snowSprayVelocity(s, this.random());
          // The loaded OUTSIDE ski creates the long trailing fan; the
          // unweighted inside ski contributes only a fine drifting spray.
          const energy = 0.48 + source.strength * 0.70;
          v.x *= energy;
          v.z *= energy;
          v.y = (v.y * 0.43 + source.liftMps) *
            (0.62 + source.strength * .46) +
            s.landingShock * (0.7 + this.random() * 1.6);
          if(s.crashCause){
            // Direction follows translation, not the tumbling torso.
            Object.assign(v,bodySnowVelocity(s.vx,s.vz,this.random(),this.random(),crashEnergy));
          } else if (crashEnergy > 0) {
            // A body/ski slide throws a much lower, wider fan of crystals.
            v.x += (this.random() - .5) * 6.4 * crashEnergy;
            v.z += (this.random() - .5) * 3.8 * crashEnergy;
            v.y += crashEnergy * 0.85;
          }
          const lateral = source.xOffsetM + (this.random() - .5) * .09;
          const contact = s.crashCause ? undefined : feet?.[source.skiSide < 0 ? "left" : "right"];
          const spread = s.crashCause ? (this.random()-.5)*.8 : contact ? lateral - source.skiSide * .18 : lateral;
          const x = (contact?.x ?? s.x) + Math.cos(s.heading) * spread;
          const z = (contact?.z ?? s.z) - Math.sin(s.heading) * spread;
          this.particles.push({
            x, y: terrainHeight(x, z, this.c) + .05,
            z,
            vx: v.x,
            vy: v.y,
            vz: v.z,
            life: (.27 + this.random() * .55 +
              s.landingShock * .16 + crashEnergy * .10) *
              (0.65 + source.strength * .36),
            size: source.radiusM * (.72 + this.random() * .72) *
              (crashEnergy > 0 ? 1.35 : 1),
          });
        }
      }
    } else {
      this.emissionTime = 0;
    }

    // Simulate every frame, but upload dynamic mesh buffers at at most 30 Hz.
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const crystal = this.particles[i];
      crystal.life -= dt;
      if (crystal.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      crystal.x += crystal.vx * dt;
      crystal.y += crystal.vy * dt;
      crystal.z += crystal.vz * dt;
      crystal.vy -= 7 * dt;
      // Powder lands on the actual slope instead of sinking through it.
      if (crystal.y <= terrainHeight(crystal.x, crystal.z, this.c) + 0.025)
        crystal.life = 0;
    }

    if (!this.particles.length) {
      this.spray.enabled = false;
      this.sprayDrawTime = 0;
      return;
    }
    this.sprayDrawTime += dt;
    if (this.sprayDrawTime < 1 / 30) return;
    this.sprayDrawTime = 0;

    const p: number[] = [];
    const idx: number[] = [];
    const normals: number[] = [];
    const uv: number[] = [];
    const colors: number[] | undefined = this.c.site === "cortina" ? [] : undefined;
    for (const a of this.particles) {
      if (a.life <= 0) continue;
      const k = p.length / 3;
      const radius = Math.min(this.measured ? .16 : .09, a.size +
        Math.max(0, a.life) * (a.size * .58));
      // Two triangles form a view-facing translucent snowflake. The previous
      // fixed world-space triangles disappeared edge-on when the camera moved.
      const dx = cameraPosition.x - a.x;
      const dy = cameraPosition.y - a.y;
      const dz = cameraPosition.z - a.z;
      const d = Math.max(1e-6, Math.hypot(dx, dy, dz));
      const nx = dx / d, ny = dy / d, nz = dz / d;
      const h = Math.max(1e-5, Math.hypot(nx, nz));
      const rx = nz / h, rz = -nx / h;
      const ux = -ny * nx / h, uy = h, uz = -ny * nz / h;
      // Dissipate in front of the chase lens and at the end of the flight.
      const alpha = colors ? Math.min(1,a.life/.2)*Math.min(1,Math.max(0,(d-1.6)/2.3)) : 1;
      if (alpha <= 0) continue;
      const size = radius * (colors ? 1.15 : this.measured ? 2.4 : 1.7);
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        p.push(a.x + rx * size * sx + ux * size * sy,
          a.y + uy * size * sy,
          a.z + rz * size * sx + uz * size * sy);
        normals.push(nx, ny, nz);
        uv.push((sx+1)/2,(sy+1)/2);
        colors?.push(1,1,1,alpha);
      }
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    if (p.length === 0) {
      this.spray.enabled = false;
      return;
    }
    const spray = this.spray.render!.meshInstances[0];
    const mesh = spray.mesh!;
    mesh.setPositions(p);
    mesh.setNormals(normals);
    mesh.setUvs(0,uv);
    if (colors) mesh.setColors(colors);
    mesh.setIndices(idx);
    mesh.update();
    // Refresh shader inputs after replacing the initial triangle buffer.
    spray.mesh = mesh;
    this.spray.enabled = true;
  }

  reset() {
    this.positions.fill(0);
    this.ridgePositions.fill(0);
    for (let i = 1; i < this.positions.length; i += 3) {
      this.positions[i] = -1000;
      this.ridgePositions[i] = -1000;
    }
    this.cursor = 0;
    this.lastSample = null;
    this.lastBodySample=null;this.bodyTrackSegments=0;
    this.particles = [];
    this.emissionTime = 0;
    this.sprayDrawTime = 0;
    this.random = rng(20261116);
    this.spray.enabled = false;
    const mesh = this.trail.render!.meshInstances[0].mesh!;
    mesh.setPositions(this.positions);
    mesh.update();
    const ridge = this.ridges.render!.meshInstances[0].mesh!;
    ridge.setPositions(this.ridgePositions);
    ridge.update();
  }

  destroy() {
    this.root.destroy();
    this.mat.destroy();
    this.ridgeMat.destroy();
    this.sprayMat.destroy();
    this.powderTexture.destroy();
    this.contactMat?.destroy();
  }
}
