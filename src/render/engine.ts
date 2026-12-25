import { START_HOUSE_DIMENSIONS } from "./worldcup-start-compound";
import * as pc from "playcanvas";
import { ENVIRONMENT_PROFILES } from "./environment-profile";
import { loadAmmoPhysics, AmmoGateSensors } from "./ammo-physics";
import { Racer, RACER_URL, bibPlace } from "./racer/racer";
import { FOREST_URL } from "./forest/forest";
import { PLAYER_BIB } from "../game/bib";
import { World, configureWeather } from "./world";
import { installFarRelief, type FarRelief } from "./far-relief";
import { AlpineAssets } from "./alpine-assets";
import { SnowEffects } from "./effects";
import { terrainHeight, courseCenterX, courseNetX, courseSite } from "../game/course";
import { finishCompound, RUNOUT_HALF_M } from "../game/finish-compound";
import { activeVenetoTerrain } from "../game/veneto-terrain";
import type {
  Course,
  Equipment,
  Frame,
  Quality,
  SkierState,
  Weather,
} from "../game/types";
import { color } from "./geometry";
import { createCortinaEnvironment } from "./cortina-environment-light";
import { cortinaLightingMode, cortinaHorizonHex } from "./cortina-sky-profile";
import { facingSun, measuredSun, snowExposure } from "./measured-light";
import { AdaptiveQuality } from "../game/performance";
import { cameraShake, speedFov, SLALOM_FOV } from "../game/camera-rig";
import { trainingLineX } from "../game/guide";
import { planSuperGBroadcastShot, broadcastFlightFraming } from "./superg-broadcast-shot";
import { planStartBroadcast } from "./worldcup-start-broadcast";
import { fromStartFrame, hasStartHouse, toStartFrame } from "../game/start-gate";
import { HUMAN_START_ASSETS } from "./start-human-actors";
export const CAMERAS = ["Poursuite", "Rapprochée", "Subjective", "Télévision"];
/** Super-G chase on the schematic Cortina track. The racer holds a low,
 * compact tuck (helmet about 0.85 m above the boots), so the lens is closer
 * and longer than for the former upright rig: the racer fills about a quarter
 * of the screen height while the next gate stays in view. */
const SPEED_CHASE = { distanceM: 2.5, heightM: 1.35, lookDropM: -0.5, fovDeg: 38 };
export class Renderer {
  app: pc.Application;
  ammoEnabled = false;
  physics: AmmoGateSensors | null = null;
  camera: pc.Entity;
  sun: pc.Entity;
  farRelief!: FarRelief;
  world!: World;
  alpineAssets!: AlpineAssets;
  athlete!: Racer;
  ghost!: Racer;
  effects!: SnowEffects;
  asset!: pc.Asset;
  realCoachAsset: pc.Asset | null = null;
  assetSmithWaitingSkierAsset: pc.Asset | null = null;
  forestAsset: pc.Asset | null = null;
  readonly racerVariant = "MHR";
  course!: Course;
  cameraMode = 0;
  /** Calm game pace (src/game/game-pace.ts): the slalom chase keeps the
   * standard measured-course framing and lens, and the snow shake is halved. */
  calmCamera = false;
  cameraReady = false;
  skipStartFilm = false;
  private lastBroadcastShotId = -1;
  private lastTVStartShotId = -1;
  private finishShot = -1;
  private startTVEvent!: HTMLElement;
  private readonly startTVOverlay: HTMLDivElement;
  private readonly startTVSubject = document.createElement("strong");
  private readonly startTVClock = document.createElement("span");
  smoothedLook: pc.Vec3 | null = null;
  /** Camera world position before local chatter offset, to avoid shake drift. */
  cleanCameraPos: pc.Vec3 | null = null;
  private chaseAnchor: pc.Vec3 | null = null;
  quality: Quality = "high";
  weather: Weather = "clear";
  menu = true;
  orbit = 0;
  fps = 60;
  adaptiveQuality: AdaptiveQuality | null = null;
  adaptiveEnabled = true;
  maxRenderRatio = 1;
  renderScale = 1;
  baseShadowResolution = 2048;
  private readonly environmentAtlas: pc.Texture;
  /** The same for a covered sky, made the first time it is needed. */
  private coveredAtlas?: pc.Texture;
  constructor(
    public canvas: HTMLCanvasElement,
    device: pc.GraphicsDevice,
  ) {
    this.app = new pc.Application(canvas, { graphicsDevice: device });
    this.app.maxDeltaTime = 0.25;
    this.camera = new pc.Entity("Camera");
    this.sun = new pc.Entity("Sun");
    this.app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    this.app.setCanvasResolution(pc.RESOLUTION_AUTO);
    device.maxPixelRatio = Math.min(window.devicePixelRatio, 1.5);
    const lightingMode = cortinaLightingMode(window.location.search,!!activeVenetoTerrain());
    this.app.scene.ambientLight = color(
      lightingMode === "daylight" ? "#9eafbf" : "#65798f"
    );
    this.app.scene.exposure = activeVenetoTerrain() ? .92 : 1.05;
    this.environmentAtlas = createCortinaEnvironment(this.app, lightingMode);
    // Atmospheric perspective softens the distant procedural cliffs and
    // creates photographic depth without blurring nearby race gates.
    // The sky dome itself is un-fogged; track and meshes share one horizon.
    this.app.scene.fog.type = pc.FOG_LINEAR;
    this.app.scene.fog.color = color(cortinaHorizonHex(lightingMode));
    this.app.scene.fog.start = 880;
    this.app.scene.fog.end = 2250;
    this.camera.addComponent("camera", {
      clearColor: color(cortinaHorizonHex(lightingMode)),
      // The fixed 1,650 m sky dome is centred halfway down the 2.1 km
      // course. From the start its far side lies ~2.8 km away; clipping at
      // 2.4 km exposed the clear colour as a huge hard-edged disc.
      farClip: activeVenetoTerrain() ? 13000 : 3200,
      nearClip: 0.08,
      fov: 58,
    });
    this.camera.camera!.toneMapping = pc.TONEMAP_ACES;
    this.app.root.addChild(this.camera);
    this.startTVOverlay = document.createElement("div");
    this.startTVOverlay.id = "worldcup-tv-start-lowerthird";
    this.startTVOverlay.setAttribute("aria-hidden", "true");
    const eventLabel = document.createElement("span");
    eventLabel.className = "tv-event";
    this.startTVEvent = eventLabel;
    this.startTVClock.className = "tv-clock";
    this.startTVOverlay.append(eventLabel, this.startTVSubject, this.startTVClock);
    document.body.appendChild(this.startTVOverlay);
    this.sun.addComponent("light", {
      type: "directional",
      color: color(lightingMode === "daylight" ? "#fff2d8" : "#ffd5ad"),
      intensity: 1.7,
      castShadows: true,
      shadowDistance: 155,
      shadowResolution: 2048,
      shadowBias: 0.08,
      normalOffsetBias: 0.045,
      numCascades: 3,
    });
    // Directional light altitude ~16 degrees at dusk. Warm direct light,
    // cooler ambient fill and the depth fog are kept separate.
    const sun=measuredSun(lightingMode);
    this.sun.setEulerAngles(sun.pitch,sun.yaw,0);
    this.app.root.addChild(this.sun);
    // Nearest first: the depth test then rejects what they hide before its
    // shader runs. Grouped by material, a tree or a slope drawn early was
    // shaded in full and painted over (docs/COUT_IMAGE.md).
    this.app.scene.layers.getLayerById(pc.LAYERID_WORLD)!.opaqueSortMode = pc.SORTMODE_FRONT2BACK;
    this.farRelief = installFarRelief(this.app, this.camera, this.sun);
    window.addEventListener("resize", () => this.app.resizeCanvas());
    this.app.resizeCanvas();
  }
  async load(quality: Quality = "high") {
    this.asset = new pc.Asset("Original competition athlete", "container", {
      url: import.meta.env.BASE_URL + RACER_URL,
    });
    await new Promise<void>((resolve, reject) => {
      this.asset.ready(() => resolve());
      this.asset.once("error", reject);
      this.app.assets.add(this.asset);
      this.app.assets.load(this.asset);
    });
    this.alpineAssets = new AlpineAssets(this.app);
    await this.alpineAssets.load(!activeVenetoTerrain());
    // Stage performers are deliberately optional: a corrupt GLB or network
    // error must not prevent the racing simulator from loading.
    const loadStartActor = async (name: string, url: string): Promise<pc.Asset | null> => {
      const file = new pc.Asset(name,"container",{
        url: import.meta.env.BASE_URL + url,
      });
      return new Promise((resolve) => {
        file.ready(()=>resolve(file));
        file.once("error", (err:unknown)=>{
          console.warn("Start actor GLB unavailable, keep visual fallback:",name,err);
          resolve(null);
        });
        this.app.assets.add(file);
        this.app.assets.load(file);
      });
    };
    // The static AssetSmith statue has no joints and is intentionally hidden
    // in gameplay; do not waste 4 MB and GLB parse time on every iPhone start.
    // Keep an explicit opt-in for asset inspection / future rigging.
    const inspectAssetSmith = import.meta.env.DEV && new URLSearchParams(
      window.location.search).has("debug-assetsmith");
    [this.realCoachAsset,this.assetSmithWaitingSkierAsset,this.forestAsset] = await Promise.all([
      loadStartActor("Ethan 80-bone Rocketbox coach",HUMAN_START_ASSETS.coach),
      inspectAssetSmith
        ? loadStartActor("Owner AssetSmith static waiting skier",HUMAN_START_ASSETS.skier)
        : Promise.resolve<pc.Asset|null>(null),
      loadStartActor("Conifers of the Alps", FOREST_URL),
    ]);
  }
  /** How the piste faces the sun, on average between its gates (1: straight on). */
  private facing(c: Course) {
    const sun = measuredSun("daylight"), at = (x: number, z: number) => terrainHeight(x, z, c), step = 3;
    const each = c.gates.map(({ x, z }) => facingSun(sun, (at(x + step, z) - at(x - step, z)) / (2 * step), (at(x, z + step) - at(x, z - step)) / (2 * step)));
    return each.length ? each.reduce((a, b) => a + b) / each.length : .65;
  }
  build(c: Course, e: Equipment, quality: Quality, weather: Weather, adaptive = true) {
    this.physics?.destroy();
    this.physics = null;
    this.world?.destroy();
    this.athlete?.destroy();
    this.ghost?.destroy();
    this.effects?.destroy();
    this.quality = quality;
    // Per-pixel environment sampling is reserved for Medium and above.
    // Low retains photo-PBR maps, cool ambient fill and actual direct lights.
    const measuredCourse = !!activeVenetoTerrain();
    this.app.scene.envAtlas = quality === "low" ? null : weather === "clear" || !measuredCourse ? this.environmentAtlas :
      this.coveredAtlas ??= createCortinaEnvironment(this.app, cortinaLightingMode(window.location.search, true), true);
    this.weather = weather;
    this.course = c;
    const place = { cortina: "Cortina", planai: "Schladming", adelboden: "Adelboden", wengen: "Wengen" }[courseSite(c) ?? "cortina"];
    this.startTVEvent.textContent = `Direct · ${place} ${{ SG: "Super-G", GS: "Géant", SL: "Slalom", DH: "Descente" }[c.id]}`;
    const baseRatio = {
      low: 0.65,
      medium: 1,
      high: Math.min(1.5, window.devicePixelRatio),
      ultra: Math.min(2, window.devicePixelRatio),
    }[quality];
    const minRatio = Math.min(
      baseRatio,
      { low: 0.55, medium: 0.7, high: 0.8, ultra: 0.9 }[quality],
    );
    this.adaptiveEnabled = adaptive;
    this.maxRenderRatio = baseRatio;
    this.renderScale = 1;
    this.adaptiveQuality = new AdaptiveQuality(baseRatio, minRatio);
    this.app.graphicsDevice.maxPixelRatio = baseRatio;
    this.app.resizeCanvas();
    this.sun.light!.castShadows = quality !== "low";
    this.baseShadowResolution =
      quality === "ultra" ? 4096 : quality === "high" ? 2048 : 1024;
    this.sun.light!.shadowResolution = this.baseShadowResolution;
    this.sun.light!.shadowDistance = ENVIRONMENT_PROFILES[quality].shadowDistance;
    const measured=!!activeVenetoTerrain();
    const day = cortinaLightingMode(window.location.search,measured) === "daylight";
    this.sun.light!.intensity = weather === "clear"
      ? (measured ? (day ? 1.32 : 1.55) : (day ? 1.54 : 1.70)) : measured ? .35 : .8;
    this.sun.light!.shadowIntensity = weather === "clear" || !measured ? 1 : .6;
    if(measured) {
      // Behind the clouds the sun is hardly a direction: all the sky gives light.
      const covered=weather!=="clear";
      this.app.scene.ambientLight=color(covered?"#a9b2ba":day ? "#8298ae" : "#65798f");
      this.app.scene.skyboxIntensity=covered?1.6:day?.74:.85;
      // Sunlit snow must stay below white, or the relief of the piste disappears.
      this.app.scene.exposure=covered?.9:day?snowExposure(this.facing(c)):.92;
    }
    this.sun.light!.color = color(weather === "clear"
      ? (day ? "#fff3db" : "#ffd5ad") : "#dce4f5");
    this.world = new World(this.app, c, quality, this.alpineAssets,
      this.asset,
      this.realCoachAsset,this.assetSmithWaitingSkierAsset,weather,this.forestAsset);
    this.world.woods?.follow(this.camera);
    this.farRelief.setEnabled(this.world.farRelief);
    if (this.ammoEnabled) this.physics = new AmmoGateSensors(this.app, c);
    this.athlete = new Racer(this.app, this.asset, e, { bib: PLAYER_BIB, place: bibPlace(c) });
    this.ghost = new Racer(this.app, this.asset, e, { ghost: true });
    this.ghost.root.enabled = false;
    const sun = measuredSun(cortinaLightingMode(window.location.search, !!activeVenetoTerrain()));
    this.effects = new SnowEffects(this.app, c, quality, this.camera, new pc.Vec3(sun.x, sun.rise, sun.z).normalize(), weather, this.world.sunlight,
      eye => this.world.worldCupStart?.roof(eye));
    configureWeather(this.app, this.camera, weather);
    this.cameraReady = false;
    this.lastBroadcastShotId = -1;
    this.lastTVStartShotId = -1;
    this.startTVOverlay.classList.remove("active");
    this.smoothedLook = null;
    this.cleanCameraPos = null;
    this.chaseAnchor = null;
  }
  update(
    s: SkierState,
    f: Frame,
    dt: number,
    active: boolean,
    ghostFrame: Frame | null,
    /** Seconds of race gone since the last drawing: none while it is paused,
     * fewer in slow motion. */
    raced = dt,
    /** Is the racer on his way, live or in a replay? */
    underway = active,
  ) {
    this.fps += (1 / Math.max(0.001, dt) - this.fps) * Math.min(1, dt * 2);
    const update = this.adaptiveQuality?.sample(
      dt,
      this.adaptiveEnabled && !document.hidden && (active || this.menu),
    );
    if (update) {
      this.app.graphicsDevice.maxPixelRatio = update.ratio;
      this.renderScale = update.ratio / this.maxRenderRatio;
      this.sun.light!.shadowResolution = Math.max(
        512,
        Math.round(this.baseShadowResolution * update.shadowScale),
      );
      this.app.resizeCanvas();
    }
    dt = Math.min(0.1, dt);
    // His gestures take the time of the race: slower in slow motion, and none
    // while the game is paused.
    this.athlete.update(f, this.course, Math.min(.1, raced));
    this.world.updateCortinaLights(f.z);
    this.world.updateProps(this.camera.getPosition());
    this.physics?.sync(f, this.course);
    if (hasStartHouse(this.course.id)) {
      this.world.updateStartWands(f.startGateAngle ?? 0, dt);
      this.world.updateStartProduction(f.startPhase, f.t, dt);
    }
    // Keep the banner visible on the start line, hide it once accelerating
    // so it cannot obstruct the chase view; restore it for the next start.
    if (this.world.startArch)
      this.world.startArch.enabled = this.menu || f.z < 7;
    this.ghost.root.enabled = ghostFrame !== null;
    if (ghostFrame) this.ghost.update(ghostFrame, this.course, dt);
    this.effects.update(s, raced, underway, this.athlete);
    const y = terrainHeight(f.x, f.z, this.course) + f.height;
    const speed = Math.hypot(s.vx, s.vz);
    const forward = new pc.Vec3(
      // Keep chase view behind the actual running direction through sweeping
      // Cortina turns; the previous 0.6X skew made skis look misaligned.
      Math.sin(f.heading),
      0,
      Math.cos(f.heading),
    );
    const target = new pc.Vec3(f.x, y + 1, f.z);
    let eye: pc.Vec3, look: pc.Vec3;
    let broadcastFov = 42;
    let broadcastCut = false;
    const tvStart = !this.menu && !this.skipStartFilm && this.cameraMode !== 2 &&
      hasStartHouse(this.course.id) && f.fallen <= 0
      ? planStartBroadcast(f.startPhase, toStartFrame(this.course.id, f.x, f.z)[1]) : null;
    const previousStartShot = this.lastTVStartShotId;
    document.body.classList.toggle("tv-start-active", Boolean(tvStart));
    document.body.classList.toggle("tv-prestart", Boolean(tvStart && tvStart.name !== "launch"));
    document.body.classList.toggle("tv-presenting", Boolean(tvStart && (f.startPhase ?? 0) < -3));
    if (tvStart) {
      this.lastTVStartShotId = tvStart.id;
      broadcastCut = previousStartShot !== tvStart.id;
      this.startTVOverlay.classList.add("active");
      const countdown = f.startPhase !== undefined && f.startPhase < 0;
      const timerText = countdown
        ? "T − " + Math.max(0, Math.ceil(-f.startPhase!))
        : f.t > 0 ? "+" + f.t.toFixed(2).replace(".", ",") : "TOP";
      if (broadcastCut) this.startTVSubject.textContent = tvStart.caption;
      if (this.startTVClock.textContent !== timerText) this.startTVClock.textContent = timerText;
    } else {
      this.lastTVStartShotId = -1;
      if (previousStartShot >= 0 && previousStartShot !== 5) broadcastCut = true;
      this.startTVOverlay.classList.remove("active");
    }
    if (this.menu && activeVenetoTerrain() && hasStartHouse(this.course.id)) {
      // Establishing shot on the measured course: from the right-hand nets
      // below the start, down the Schuss towards Cortina and the Dolomites.
      this.orbit += dt * 0.02;
      const ez = 70 + Math.sin(this.orbit) * 12, lz = 520;
      const ex = courseCenterX(ez, this.course) + courseNetX(ez, 1, this.course) - 4;
      eye = new pc.Vec3(ex, terrainHeight(ex, ez, this.course) + 9, ez);
      const lx = courseCenterX(lz, this.course);
      look = new pc.Vec3(lx, terrainHeight(lx, lz, this.course) + 25, lz);
    } else if (this.menu) {
      this.orbit += dt * 0.025;
      eye = new pc.Vec3(
        18 + Math.sin(this.orbit) * 4,
        terrainHeight(0, 0, this.course) + 10,
        -19,
      );
      look = new pc.Vec3(-5, -9, 44);
    } else if (tvStart) {
      // Shots are authored in the start frame (house facing +z).
      const onSnow = (lateral: number, along: number, above: number) => {
        const [x, z] = fromStartFrame(this.course.id, lateral, along);
        return new pc.Vec3(x, terrainHeight(x, z, this.course) + above, z);
      };
      eye = onSnow(tvStart.cameraX, tvStart.cameraZ, tvStart.heightAboveSnowM);
      look = onSnow(tvStart.focusX, tvStart.focusZ, tvStart.focusAboveSnowM);
      broadcastFov = tvStart.fovDeg;
      // A portrait iPhone has less than half the horizontal framing of a
      // landscape TV camera. The previous 390px screenshot showed only the
      // navy side wall; widen this shot WITHOUT moving the player or physics.
      const portrait = window.innerHeight > window.innerWidth * 1.16;
      if (portrait) {
        if (tvStart.id === 0) {
          // Straight-on camera like the owner's reference wide shot.
          // Do not use the oblique broadcast angle on portrait viewports:
          // even an extreme zoom-out framed only the booth's right wall.
          // On portrait phones, an enormous 19.5 m camera distance
          // made the athlete a 20-pixel speck. Frame the START GATE,
          // not the entire tiny prefab cabin in an empty landscape.
          eye = onSnow(0, 8.55, 4.1);
          look = onSnow(0, 3.1, 1.65);
          broadcastFov = 61;
        } else {
          broadcastFov = Math.min(68, tvStart.fovDeg + 11);
        }
      }
    } else if (this.cameraMode === 2) {
      eye = target.clone().add(new pc.Vec3(0, 0.45, 0.2));
      look = eye
        .clone()
        .add(forward.mulScalar(15))
        .add(new pc.Vec3(0, -4, 0));
    } else if (this.cameraMode === 3) {
      // Recover Astra's original nine-shot TV camera. All positions are
      // artistic, not surveyed Cortina broadcast camera locations.
      const shot = broadcastFlightFraming(
        planSuperGBroadcastShot(f.z, speed),
        f.height, f.landingShock ?? 0,
      );
      broadcastCut = shot.id !== this.lastBroadcastShotId;
      this.lastBroadcastShotId = shot.id;
      broadcastFov = shot.fovDeg;
      const forwardX = Math.sin(f.heading);
      const forwardZ = Math.cos(f.heading);
      const rightX = Math.cos(f.heading);
      const rightZ = -Math.sin(f.heading);
      const cx = f.x + rightX * shot.side * shot.lateralM -
        forwardX * shot.trailingM;
      const cz = f.z + rightZ * shot.side * shot.lateralM -
        forwardZ * shot.trailingM;
      eye = new pc.Vec3(
        cx,
        terrainHeight(cx, cz, this.course) + shot.heightAboveGroundM,
        cz,
      );
      look = new pc.Vec3(
        f.x + forwardX * shot.focusAheadM,
        y + 0.9 + Math.max(0, f.height) * 0.15,
        f.z + forwardZ * shot.focusAheadM,
      );
    } else {
      const inStartHouse = hasStartHouse(this.course.id) && toStartFrame(this.course.id, f.x, f.z)[1] < 12;
      const speedChase = hasStartHouse(this.course.id) && this.cameraMode === 0;
      const measuredChase = speedChase && !!activeVenetoTerrain();
      // Slalom: closer and lower, so the poles rush past at the screen edge
      // while the next two gates stay readable above the skier.
      const slalomChase = this.course.id === "SL" && !this.calmCamera;
      // Leave space around the silhouette for the upcoming line and spray.
      const distance = inStartHouse ? 3.95 :
        measuredChase && slalomChase ? 3.55 + Math.min(speed, 25) * .03 :
        measuredChase ? 4.65 + Math.min(speed, 45) * .028 :
        speedChase ? SPEED_CHASE.distanceM + Math.min(speed, 45) * 0.012 :
        hasStartHouse(this.course.id) ? 2.85 :
        this.cameraMode === 1 ? 3.65 :
        8.6 + speed * 0.065;
      eye = target.clone().sub(forward.clone().mulScalar(distance));
      if (speedChase && !inStartHouse) {
        // Slight outward tracking shot exposes both steel edges and the spray
        // fan instead of hiding the downhill ski behind the racer.
        const bank = Math.max(-1, Math.min(1, f.edge));
        const offset=bank*(measuredChase ? .88 : .43);
        eye.x += Math.cos(f.heading) * offset;
        eye.z -= Math.sin(f.heading) * offset;
      }
      eye.y = y + (inStartHouse ? 2.35 :
        measuredChase ? (slalomChase ? 2.15 : 2.6) : speedChase ? SPEED_CHASE.heightM : this.cameraMode === 1 ? 2.2 : 5);
      const lookAhead = inStartHouse ? 1.05 :
        measuredChase ? 2.8 : speedChase ? 1.25 : this.cameraMode === 1 ? 1.35 : 6.5;
      look = target.clone().add(inStartHouse
        // Look down the start axis, through the doorway.
        ? new pc.Vec3(forward.x * lookAhead, -0.3, forward.z * lookAhead)
        : new pc.Vec3(
          s.vx * (speedChase ? 0.07 : 0.12),
          speedChase ? SPEED_CHASE.lookDropM : -0.3,
          lookAhead,
        ));
      if (speedChase && !inStartHouse) {
        // Lead the eyes toward the line visible beyond the tips of the skis.
        // The player can ski away from it without rotating the camera sideways.
        const horizon = Math.max(14, Math.min(35, speed * 1.1));
        const aheadZ = f.z + forward.z * horizon;
        const lineOffset = trainingLineX(this.course, aheadZ) - (f.x + forward.x * horizon);
        look.x = f.x + forward.x * lookAhead + Math.max(-0.55, Math.min(0.55, lineOffset * 0.06));
        look.z = f.z + forward.z * lookAhead;
        if(measuredChase) {
          const slopeY=terrainHeight(look.x,look.z,this.course)-terrainHeight(f.x,f.z,this.course);
          look.y += slopeY*.65;
        }
      }
    }
    // Dedicated side-on crash cinematography, automatically restored after
    // the racer gets back to their skis. Works even if first-person was active.
    const crashElapsed = f.gateCrashElapsed ?? -1;
    const crashCam = crashElapsed >= 0 && (Boolean(f.crashCause) || crashElapsed < 2.75) && !this.menu;
    if (crashCam) {
      const side = (f.gateCrashSide ?? 1) < 0 ? -1 : 1;
      const approach = Math.min(1, crashElapsed / 0.55);
      const lateral = side * (3.35 + 0.9 * approach);
      // Chase direction follows retained travel rather than the tumbling torso.
      const travelHeading = f.crashTravelHeading ?? (speed > 1.5 ? Math.atan2(s.vx,s.vz) : f.heading);
      const sideVecX = Math.cos(travelHeading);
      const sideVecZ = -Math.sin(travelHeading);
      eye = new pc.Vec3(
        f.x + sideVecX * lateral - Math.sin(travelHeading) * 3.1,
        terrainHeight(f.x, f.z, this.course) + 2.0,
        f.z + sideVecZ * lateral - Math.cos(travelHeading) * 3.1,
      );
      look = new pc.Vec3(f.x, y + 0.75, f.z + 0.4);
    }
    // A chase camera inside the start cabin looks through the piste-side
    // walls instead of at them; TV shots keep the cabin as authored.
    const startBox=this.world.worldCupStart;
    if(startBox){
      const [cx,cz]=toStartFrame(this.course.id,eye.x,eye.z),d=START_HOUSE_DIMENSIONS;
      startBox.setCameraInside(!this.menu && !tvStart && Math.abs(cx)<d.halfWidth+.2 && cz>d.backZ-.2 && cz<d.frontZ+.4);
    }
    const remaining=this.course.length-f.z;
    // Do not steal the player's steering view before timing. The side-on
    // shot is restricted to TV mode, post-finish coverage to all third-person modes.
    const tvFinish=!this.menu && !crashCam && this.cameraMode!==2 &&
      (remaining<=0 || (this.cameraMode===3 && remaining<24)) && remaining>-125;
    if(tvFinish){
      const shot=remaining>3?0:remaining> -7?1:speed>5?2:3;
      broadcastCut ||= shot!==this.finishShot;
      this.finishShot=shot;
      // The lens stands across from the grandstand, inside the padded fence,
      // so the crowd is behind the racer; the last shot faces him as he
      // reads the giant screen.
      const {line,standSide}=finishCompound(this.course);
      if(shot===3){
        const facing=f.heading+(f.finishLookYaw??0)*Math.PI/180*.7;
        eye=new pc.Vec3(f.x+Math.sin(facing)*4.9,y+1.9,f.z+Math.cos(facing)*4.9);
      } else {
        const reach=RUNOUT_HALF_M-3;
        const lateral=line.x+Math.max(-reach,Math.min(reach,f.x-line.x-standSide*(shot===0?13:shot===1?10:6)));
        eye=new pc.Vec3(lateral,y+(shot===0?4:2.4),f.z+(shot===0?14:shot===1?2.5:11));
      }
      look=new pc.Vec3(f.x,y+(shot===3?1.12:.85),f.z);
      broadcastFov=shot===0?53:shot===1?43:shot===2?40:39;
    } else this.finishShot=-1;
    eye.y = Math.max(eye.y, terrainHeight(eye.x, eye.z, this.course) + 0.7);
    // Smooth both camera position and focal target. A moving target without
    // focus damping looks jittery even when the skier's position is interpolated.
    // If a replay seeks or the training runner advances thousands of
    // deterministic physics ticks at once, the camera must cut to the racer
    // rather than smoothing across hundreds of metres for several seconds.
    // In normal 60Hz gameplay the position delta is only a few centimetres.
    const tracking = hasStartHouse(this.course.id) && !this.menu && !tvStart && !tvFinish && !crashCam && this.cameraMode < 2;
    const travel = tracking && this.chaseAnchor ? target.clone().sub(this.chaseAnchor) : null;
    const cutTracking = tracking && ((!travel && previousStartShot !== 5) || (travel !== null && travel.lengthSq() > 12 * 12));
    this.chaseAnchor = tracking ? target : null;
    const current = this.cleanCameraPos ?? this.camera.getPosition();
    const snap = !this.cameraReady ||
      cutTracking ||
      (broadcastCut && !crashCam) ||
      (crashCam && crashElapsed < 0.05) ||
      (this.cameraMode === 2 && !crashCam) ||
      (!this.menu && current.distance(eye) > 38);
    if (snap) {
      this.camera.setPosition(eye);
      this.smoothedLook = look.clone();
      this.cameraReady = true;
    } else {
      const chaseBlend = 1 - Math.exp(-dt * (this.menu ? 2 : 7));
      const focusBlend = 1 - Math.exp(-dt * (this.menu ? 2 : 9));
      // Damp changes of viewing angle in the athlete's moving frame. Filtering
      // world coordinates also delayed the camera by several metres at race speed.
      const from = current.clone();
      if (travel) {
        from.add(travel);
        this.smoothedLook?.add(travel);
      }
      this.camera.setPosition(from.clone().lerp(from, eye, chaseBlend));
      if (!this.smoothedLook) this.smoothedLook = look.clone();
      else this.smoothedLook.lerp(this.smoothedLook, look, focusBlend);
    }
    // The pre-interpolation eye clamp above is not enough on SG crests:
    // smoothing can carry the camera THROUGH a fast rising relief, exposing
    // the blue clear background below the piste (visible in V1.8 screenshots).
    // Reapply contact clearance after smoothing, before camera shake.
    if (hasStartHouse(this.course.id) && (this.cameraMode !== 2 || crashCam) && !this.menu) {
      const pos = this.camera.getPosition().clone();
      const floor = terrainHeight(pos.x, pos.z, this.course) + (tvStart ? .75 : 1.9);
      if (pos.y < floor) {
        pos.y = floor;
        this.camera.setPosition(pos);
      }
    }
    // Preserve the corrected, unshaken position for the next chase frame.
    this.cleanCameraPos = this.camera.getPosition().clone();
    this.camera.lookAt(this.smoothedLook!);
    if (!this.menu && active && !tvStart && !tvFinish) {
      // Live TV tripod and dolly shots stay stable: snow chatter belongs
      // to the skier chase cameras, not to fixed broadcast lenses.
      const jitter = cameraShake(s.chatter, s.pressure, speed, f.t, s.suspensionVelocity);
      const shake = this.calmCamera ? .5 : 1;
      this.camera.translateLocal(jitter.x * shake, jitter.y * shake, jitter.z * shake);
    }
    const liveSpeedChase = hasStartHouse(this.course.id) && this.cameraMode === 0 &&
      f.z >= 12 && !activeVenetoTerrain();
    const targetFov = this.menu ? 62 : this.cameraMode === 2
      ? (crashCam ? 56 : 76) :
      crashCam ? 54 : (tvStart || tvFinish || this.cameraMode === 3)
        ? broadcastFov : this.cameraMode === 0 && !liveSpeedChase && this.course.id === "SL" && !this.calmCamera
          ? speedFov(SLALOM_FOV.baseDeg, speed, SLALOM_FOV.gainDeg, SLALOM_FOV.scaleMs)
          : speedFov(this.cameraMode === 0 ? (liveSpeedChase ? SPEED_CHASE.fovDeg : 51) : 55, speed);
    const lens = this.camera.camera!;
    lens.fov = tvStart && broadcastCut ? targetFov :
      lens.fov + (targetFov - lens.fov) * (1 - Math.exp(-dt * 5));
    this.athlete.root.enabled = this.menu || this.cameraMode !== 2 || crashCam;
    // Optional CC0 scenery has camera-range LOD with hysteresis; the
    // original cheap batched alpine background remains continuously visible.
    this.alpineAssets.updateVisuals(dt, this.camera.getPosition(), this.quality);
  }
  changeCamera() {
    this.cameraMode = (this.cameraMode + 1) % CAMERAS.length;
    this.cameraReady = false;
    this.chaseAnchor = null;
    this.lastBroadcastShotId = -1;
    return CAMERAS[this.cameraMode];
  }
}
/** A browser may expose WebGPU without a usable adapter. Probe before binding the
 * canvas, and leave software adapters on the verified WebGL path. */
async function usableWebGpu(): Promise<boolean> {
  type ProbeDevice = {
    createBuffer: (options: {
      size: number;
      usage: number;
      mappedAtCreation: boolean;
    }) => {
      getMappedRange: () => ArrayBuffer;
      unmap: () => void;
      destroy: () => void;
    };
    destroy: () => void;
  };
  type Adapter = {
    isFallbackAdapter?: boolean;
    info?: { isFallbackAdapter?: boolean; description?: string };
    requestDevice: () => Promise<ProbeDevice>;
  };
  const gpu = (
    navigator as Navigator & {
      gpu?: {
        requestAdapter: (options: {
          powerPreference: string;
        }) => Promise<Adapter | null>;
      };
    }
  ).gpu;
  if (!gpu) return false;
  let probe: ProbeDevice | undefined;
  try {
    const adapter = await gpu.requestAdapter({
      powerPreference: "high-performance",
    });
    if (
      !adapter ||
      adapter.isFallbackAdapter ||
      adapter.info?.isFallbackAdapter ||
      /swiftshader|llvmpipe|software/i.test(adapter.info?.description ?? "")
    )
      return false;
    probe = await adapter.requestDevice();
    const buffer = probe.createBuffer({
      size: 1048576,
      usage: 8,
      mappedAtCreation: true,
    });
    new Uint8Array(buffer.getMappedRange())[0] = 1;
    buffer.unmap();
    buffer.destroy();
    return true;
  } catch {
    return false;
  } finally {
    probe?.destroy();
  }
}
export async function createRenderer(canvas: HTMLCanvasElement, quality: Quality = "high") {
  const params = new URLSearchParams(location.search),
    antialias = params.get("quality") !== "low";
  const useWebGpu =
    params.get("renderer") !== "webgl2" && (await usableWebGpu());
  let device: pc.GraphicsDevice;
  try {
    device = await pc.createGraphicsDevice(canvas, {
      deviceTypes: useWebGpu
        ? [pc.DEVICETYPE_WEBGPU, pc.DEVICETYPE_WEBGL2]
        : [pc.DEVICETYPE_WEBGL2],
      antialias,
      alpha: false,
      powerPreference: "high-performance",
    });
  } catch {
    const replacement = canvas.cloneNode(false) as HTMLCanvasElement;
    canvas.replaceWith(replacement);
    canvas = replacement;
    device = await pc.createGraphicsDevice(canvas, {
      deviceTypes: [pc.DEVICETYPE_WEBGL2],
      antialias,
      alpha: false,
    });
  }
  // Ammo must initialize before the PlayCanvas Application is constructed.
  const ammoEnabled = await loadAmmoPhysics();
  const r = new Renderer(canvas, device);
  r.ammoEnabled = ammoEnabled;
  await r.load(quality);
  if (device.isWebGPU) {
    let recovering = false;
    const recover = () => {
      if (recovering) return;
      recovering = true;
      const url = new URL(location.href);
      url.searchParams.set("renderer", "webgl2");
      url.searchParams.set("graphics-recovery", "1");
      location.replace(url.toString());
    };
    window.addEventListener("error", (event) => {
      if (
        /GPUDevice|GPUQueue|GPUCommandEncoder|createBuffer failed|copyExternalImageToTexture/.test(
          event.message,
        )
      )
        recover();
    });
    device.on("devicelost", recover);
  }
  return r;
}
