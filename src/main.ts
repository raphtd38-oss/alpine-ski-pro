import "@fontsource/barlow/latin-400.css";
import "@fontsource/barlow/latin-500.css";
import "@fontsource/barlow/latin-600.css";
import "@fontsource/barlow/latin-700.css";
import "@fontsource/barlow/latin-800.css";
import "@fontsource/barlow-condensed/latin-500.css";
import "@fontsource/barlow-condensed/latin-600.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "./ui/style.css";
import { COURSES, EQUIPMENT, terrainHeight, configureMeasuredCourse, configureVenetoCourse, courseCenterX, courseNetX, gradient, remainingOnSnow } from "./game/course";
import { equipmentWithSetup } from "./game/ski-setup";

import { hasStartHouse, startPose, startGateImpulseFraction, startGateAngle } from "./game/start-gate";
import { finishPoseReach } from "./game/finish-timing";
import { stepFinishRunout, finishStanding, finishReactionAmount, finishBoardLook, type FinishMood } from "./game/finish-runout";
import { sampleSnowSurface, snowHold } from "./game/surface";
import { snowLabel } from "./game/snow-model";
import {
  FIXED_DT,
  FixedClock,
  initialState,
  stepPhysics,
} from "./game/physics";
import { holdStart } from "./game/athlete/dynamics";
import { skiTelemetry, interpolateSkiTelemetry } from "./game/ski-telemetry";
import { Race, replayAt, formatTime, SPLIT_GATES } from "./game/race";
import { filmingPlaces } from "./game/tv-camera";
import { momentAt, replayPace, slowMoments, type Moment } from "./game/slow-motion";
import { racedCircuit, type Circuit } from "./game/circuits";
import { excerpt, officialGap, PODIUM, startList, type Field, type Place } from "./game/rivals";
import { passBy } from "./game/pass-by";
import { PoleSimulation } from "./game/poles";
import { gateWorld } from "./game/gate-frame";
import { Input } from "./game/input";
import { readSettings, writeSettings } from "./game/settings";
import { Progress, useMeasuredProgressNamespace, useVenetoProgressNamespace, VENETO_TODAY, useFinishTimingNamespace } from "./game/storage";
import { SkiAudio } from "./game/audio";
import { raceLineControls } from "./game/race-line-driver";
import { PilotAssist } from "./game/pilot-assist";
import { gamePace } from "./game/game-pace";
import { PlayerSteer } from "./game/player-steer";
import { SpeedBlur } from "./render/speed-blur";
import { normalizeAssistLevel, assistLabel } from "./game/assist-level";
import { AthleteInspection, inspectionCamera } from "./render/athlete-inspection";
import { RacerAudit } from "./render/racer/audit";
import { createRenderer } from "./render/engine";
import { LAYERID_SKYBOX, Vec3 } from "playcanvas";
import { LiveGap } from "./game/live-gap";
import { UI, type Settings } from "./ui/ui";
import type { Frame, Controls, CrashCause, Discipline } from "./game/types";
import { beginMajorCrash } from "./game/crash";
import { nearestPoint, netRows } from "./game/soft-net";
import { angleDiff, massSpeed } from "./game/types";

async function boot(discipline: Discipline = "SG") {
  const terrainMode=new URLSearchParams(location.search).get("terrain");
  const terrainBase=new URL("terrain/",new URL(import.meta.env.BASE_URL,document.baseURI));
  // Slalom, giant slalom and downhill exist only on their measured sites.
  if(discipline !== "SG") {
    await configureMeasuredCourse(terrainBase,discipline);
    useMeasuredProgressNamespace(discipline);
  }
  else if(terrainMode==="veneto" || (import.meta.env.PROD && terrainMode!=="profile")) {
    await configureVenetoCourse(terrainBase);
    useVenetoProgressNamespace(VENETO_TODAY);
  }
  useFinishTimingNamespace();
  let inspecting = false;
  let wasPlanting = false;
  const settings = readSettings();
  settings.course = settings.equipment = discipline;
  // The workshop setup of this discipline (stock ski when none).
  const raceEquipment = () => equipmentWithSetup(EQUIPMENT[settings.equipment], settings.setups?.[settings.equipment]);
  const requestedQuality = new URLSearchParams(location.search).get("quality");
  if (
    requestedQuality &&
    ["low", "medium", "high", "ultra"].includes(requestedQuality)
  )
    settings.quality = requestedQuality as Settings["quality"];
  const progress = new Progress(),
    ui = new UI(document.querySelector("#app")!, settings, progress),
    input = new Input(),
    audio = new SkiAudio();
  // Hints show the letters printed on the player's keys (ZQSD on AZERTY).
  ui.setKeyboardLayout(input.layout);
  input.mouseSteering = settings.steering === "mouse";
  input.onLayout = (layout) => ui.setKeyboardLayout(layout);
  void (navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } })
    .keyboard?.getLayoutMap?.().then((map) => {
      const printed = map.get("KeyA");
      if (printed) { input.layout = printed.toLowerCase() === "q" ? "azerty" : "qwerty"; ui.setKeyboardLayout(input.layout); }
    }).catch(() => {});
  const renderer = await createRenderer(document.querySelector("#game")!, settings.quality, settings.weather);
  const speedBlur = new SpeedBlur(document.querySelector("#game")!);
  renderer.build(
    COURSES[settings.course],
    raceEquipment(),
    settings.quality,
    settings.weather,
    settings.autoPerformance,
  );
  renderer.athlete.paint(settings.suit);
  audio.setEnabled(settings.sound);
  let state = initialState(),
    previous = { ...state },
    race = new Race(COURSES[settings.course], settings.equipment),
    paused = false,
    playing = false,
    replaying = false,
    replayTime = 0,
    /** Seconds of the run in a second of the replay; 0: as on television, slower at the great moments. */
    replaySpeed = 0,
    resultShown = false,
    celebrationTime = 0,
    celebrationPending = false,
    finishStoppedFor = 0,
    finishStartReach = 0,
    finishRank = 0,
    finishMood: FinishMood = "training",
    best = false,
    hudTimer = 0,
    lastCountdown = 4;
  let poles = new PoleSimulation(COURSES[settings.course]);
  const clock = new FixedClock();
  const pilotAssist = new PilotAssist();
  const playerSteer = new PlayerSteer();
  let runAssist = normalizeAssistLevel(settings.assist);
  let lastFrames: Frame[] = [];
  /** What follows the line: he brakes, then looks at the board. The replay goes on with it; the records do not keep it. */
  let runout: Frame[] = [], runoutFrom = 0;
  /** What the replay shows slowly. */
  let moments: Moment[] = [];
  let lastResult: ReturnType<typeof Object.assign> | null = null;
  const snapshot = (time: number): Frame => ({
    ...skiTelemetry(state),
    t: time,
    x: state.x,
    z: state.z,
    heading: state.heading,
    vx: state.vx,
    vz: state.vz,
    edge: state.edge,
    flex: state.flex,
    load: state.load,
    slip: state.slip,
    lateralAcceleration: state.lateralAcceleration,
    chatter: state.chatter,
    poleImpact: state.poleImpact,
    poleImpactSide: state.poleImpactSide,
    crashCause: state.crashCause,
    crashTravelHeading: state.crashTravelHeading,
    crashSecondaryImpacts:state.crashSecondaryImpacts,
    crashSecondaryShock:state.crashSecondaryShock,
    gateCrashElapsed: state.gateCrashElapsed,
    gateCrashSide: state.gateCrashSide,
    gateCrashSeverity: state.gateCrashSeverity,
    landingShock: state.landingShock,

    startPhase: hasStartHouse(race.course.id)
      ? race.phase === "countdown" ? -Math.max(0.001, race.countdown) :
        race.phase === "ready" ? -11 : race.launchTime : undefined,
    startGateAngle: startGateAngle(race.course.id, state.z, state.x),
    finishReach: !state.crashCause && hasStartHouse(race.course.id)
      ? race.phase === "racing"
        ? finishPoseReach(state,race.course)
        : race.phase === "finished"
          ? finishStartReach * Math.max(0, 1 - celebrationTime * 2.3) : 0
      : 0,
    finishMood: race.phase==="finished" ? finishMood : undefined,
    finishReaction: race.phase==="finished" ? finishReactionAmount(finishStoppedFor) : undefined,
    finishLookYaw: race.phase==="finished" ? finishBoardLook(state,race.course) : undefined,
    skid: state.skid,
    pressure: state.pressure,
    height: state.height,
    tuck: input.sample().tuck ? 1 : 0,
    fallen: state.fallen,
  });
  const build = () => {
    renderer.build(
      COURSES[settings.course],
      raceEquipment(),
      settings.quality,
      settings.weather,
      settings.autoPerformance,
    );
    renderer.athlete.paint(settings.suit);
    ui.updateCourse();
    audio.setEnabled(settings.sound);
  };
  const liveGap = new LiveGap();
  /** Personal-best splits as they stood at the start: a record set by this
   * run must not become its own reference at the finish or in its replay. */
  let referenceSplits: number[] | undefined;
  /** The racers to beat in this run: none in training, nor on a course they
   * did not race (docs/ADVERSAIRES.md). */
  let field: Field | undefined;
  /** Gate the rank shown was taken at, lines of the giant screen at the
   * finish, and the circuit the run opened. */
  let rankedGate = -1, board: Place[] | undefined, opened: Circuit | undefined;
  function start(training = false, skipFilm = false) {
    wasPlanting = false;
    liveGap.reset(progress.data.ghosts[settings.course]?.frames ?? []);
    referenceSplits = progress.data.records[settings.course]?.[0]?.splits;
    pilotAssist.reset();
    playerSteer.reset();
    runAssist = normalizeAssistLevel(settings.assist);
    state = initialState();
    if (hasStartHouse(settings.course)) Object.assign(state, startPose(settings.course));
    previous = { ...state };
    race = new Race(COURSES[settings.course], settings.equipment, training);
    race.start(skipFilm);
    field = training ? undefined : startList(race.course,
      racedCircuit(progress.data.circuits[settings.course], settings.circuits?.[settings.course]), settings.weather);
    rankedGate = -1;
    board = opened = undefined;
    renderer.skipStartFilm = skipFilm;
    poles = new PoleSimulation(race.course);
    playing = true;
    replaying = false;
    paused = false;
    resultShown = false;
    celebrationTime = 0;
    celebrationPending = false;
    finishStoppedFor = 0;
    finishStartReach = 0;
    finishRank = 0;
    finishMood = "training";
    lastCountdown = 4;
    clock.reset();
    renderer.menu = false;
    renderer.cameraReady = false;
    renderer.effects.reset();
    renderer.athlete.resetCompetitionPose();
    if (renderer.world.trainingGuide)
      renderer.world.trainingGuide.enabled = training || settings.raceLine;
    ui.setReplayUI(false);
    ui.setRace(true);
    ui.text("race-message", "");
    ui.text("pilot-assist-label", runAssist==="simulation"?"":"IA · "+assistLabel(runAssist));
    ui.text(
      "split",
      training
        ? "Entraînement · sans classement"
        : field
          ? `À BATTRE  ${field.leader.name}  ${formatTime(field.leader.time)}`
          : hasStartHouse(race.course.id)
          ? race.course.name
          : "Passez entre les portes",
    );
    void audio
      .start()
      .catch(() => ui.toast("Le son est indisponible dans ce navigateur."));
  }
  ui.start = start;
  ui.changeCamera = () => {
    if (playing) ui.toast(renderer.changeCamera());
  };
  ui.restart = () => start(race.training);
  ui.restartQuick = () => start(race.training, true);
  const setRaceLine = (enabled: boolean) => {
    if (!renderer.world.trainingGuide) return;
    renderer.world.trainingGuide.enabled = enabled;
    if (!race.training) {
      settings.raceLine = enabled;
      writeSettings(settings);
    }
  };
  ui.pause = () => {
    if (!playing || paused) return;
    paused = true;
    input.clear();
    audio.update(0, 0, 0, false);
    const guide = renderer.world.trainingGuide;
    ui.paused(guide && !replaying ? { enabled: guide.enabled, change: setRaceLine } : undefined);
  };
  ui.resume = () => {
    paused = false;
    clock.reset();
  };
  ui.home = () => {
    playing = false;
    paused = false;
    replaying = false;
    celebrationTime = 0;
    celebrationPending = false;
    finishStoppedFor = 0;
    finishStartReach = 0;
    finishRank = 0;
    finishMood = "training";
    renderer.menu = true;
    wasPlanting = false;
    state = initialState();
    previous = { ...state };
    clock.reset();
    renderer.effects.reset();
    if (renderer.world.trainingGuide) renderer.world.trainingGuide.enabled = false;
    ui.setReplayUI(false);
    ui.setRace(false);
    ui.text("race-message", "");
  };
  ui.replay = () => {
    if (!lastFrames.length) return;
    if (runout.length) { lastFrames = [...lastFrames, ...runout]; runout = []; }
    moments = slowMoments(lastFrames, race.course.length, filmingPlaces(race.course).map(p => p.from));
    replaying = true;
    renderer.effects.reset();
    replayTime = 0;
    replaySpeed = 0;
    paused = false;
    playing = true;
    renderer.menu = false;
    renderer.cameraMode = 3;
    renderer.cameraReady = false;
    if (renderer.world.trainingGuide) renderer.world.trainingGuide.enabled = false;
    rankedGate = -1;
    ui.setRace(true);
    ui.setReplayUI(true);
    ui.text("countdown", "");
    ui.toast("Replay · C : caméra · Échap : pause · R : nouvelle course");
  };
  ui.onReplaySpeed = (speed) => {
    if (replaying && [0, 0.25, 0.5, 1, 2].includes(speed)) replaySpeed = speed;
  };
  ui.onReplaySeek = (fraction) => {
    if (!replaying || !lastFrames.length) return;
    replayTime = Math.max(0, Math.min(1, fraction)) *
      lastFrames[lastFrames.length - 1].t;
    // The snow and the tracks of another moment of the run are not there yet, and no camera goes there by itself.
    renderer.effects.reset();
    renderer.cameraReady = false;
  };
  ui.settingsChanged = () => {
    input.mouseSteering = settings.steering === "mouse";
    if (!writeSettings(settings))
      ui.toast("Préférences conservées pour cette session uniquement.");
    build();
    if (playing) start(race.training);
  };
  input.onAction = (key) => {
    // R is the retry key: straight back into the gate, without the
    // 10-second TV prestart (still played from the menus).
    if (key === "KeyR" && playing) ui.restartQuick();
    if (key === "KeyC") ui.changeCamera();
    if (key === "KeyG" && playing && !paused && !replaying && renderer.world.trainingGuide) {
      setRaceLine(!renderer.world.trainingGuide.enabled);
      ui.toast(renderer.world.trainingGuide.enabled
        ? "Trajectoire affichée · passe entre les deux fanions"
        : "Trajectoire masquée");
    }
    if (key === "Escape" && !playing && !ui.modal.hidden) {
      ui.close();
      return;
    }
    if (key === "Escape" && playing) {
      if (paused) {
        ui.close();
        ui.resume();
      } else if (!race.result || replaying) ui.pause();
    }
    if (key === "Enter" && !playing && ui.modal.hidden) start();
  };
  document.addEventListener(
    "pointerdown",
    () => {
      void audio.start().catch(() => {});
    },
    { once: true },
  );
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (playing && (!race.result || replaying)) ui.pause();
      void audio.ctx?.suspend();
    } else if (audio.ctx) void audio.ctx.resume();
  });
  window.addEventListener("blur", () => {
    if (playing && !race.result) ui.pause();
  });
  function fixed(dt: number, control: Controls) {
    if (race.phase === "countdown") {
      race.tickCountdown(dt);
      previous = { ...state };
      if (hasStartHouse(race.course.id)) {
        holdStart(state, race.course, race.countdown, dt);
        // His poles are in the snow already: only the next pushes strike it.
        wasPlanting = true;
      }
      const count = Math.ceil(race.countdown);
      if (count !== lastCountdown) {
        // The first seven seconds are TV prestart ambience, not a sequence
        // of nine beeps. Only 3–2–1–GO uses the actual starter sounds.
        if (count <= 3 && count >= 0)
          audio.tone(count === 0 ? 880 : 440, count === 0 ? .27 : .11);
        lastCountdown = count;
      }
      return;
    }
    // The cell ends timing, not the skier's motion. Use the same fixed-step
    // surface solver to brake in the clear runout while the finish pose eases.
    // No race/timer/record updates happen here.
    if (race.phase === "finished" && celebrationPending) {
      previous = { ...state };
      const snow = sampleSnowSurface(state.x, state.z, race.course, settings.weather);
      celebrationTime += dt;
      const stopped = stepFinishRunout(state,race.course,raceEquipment(),dt,celebrationTime,snow.grip,snow.ice,snow.depth);
      finishStoppedFor = stopped ? finishStoppedFor + dt : 0;
      return;
    }
    if (race.phase !== "racing") return;
    const snow = sampleSnowSurface(state.x, state.z, race.course, settings.weather);
    state.snowHold = snowHold(settings.weather);
    if (anatomy?.automatic || autoDriver) control = raceLineControls(state, race.course, race.nextGate);
    else control = pilotAssist.apply(control,state,race.course,race.nextGate,dt,runAssist,snow.grip);
    previous = { ...state };
    stepPhysics(
      state,
      { ...control, push:control.push||race.launchTime<2.6 },
      raceEquipment(),
      race.course,
      dt,
      snow.grip,
      snow.ice,
      snow.depth,
    );
    if (hasStartHouse(race.course.id)) {
      race.launchTime += dt;
      const planted=state.mechanics?.skis.some(s=>s.poleForce>15) ?? false;
      if(planted && !wasPlanting) audio.polePlant();
      wasPlanting=planted;
      race.startGateDegrees = startGateAngle(race.course.id, state.z, state.x);
      const fraction = startGateImpulseFraction(race.course.id,
        previous.z, state.z, previous.x, state.x);
      if (fraction !== null && !race.startGateOpened) {
        race.openStartGate(fraction, dt);
        audio.startGateClick();
      }
    }
    poles.update(previous, state, dt);
    if (poles.lastBannerCrash) {
      race.registerBannerCrash(poles.lastBannerGate);
      ui.toast("CHUTE ! Contact trop profond avec la banderole");
      audio.tone(150, 0.25);
    }
    if (poles.lastStraddleGate >= 0) {
      race.registerStraddle(poles.lastStraddleGate);
      if (!state.crashCause) ui.toast("Enfourchement · porte manquée");
    }
    if (!previous.crashCause && state.crashCause && !poles.lastBannerCrash) {
      ui.toast("CHUTE · Manche abandonnée"); audio.tone(150,.25);
    }
    if (state.landingShock > previous.landingShock + .08) audio.landing(state.landingShock);
    const oldGate = race.nextGate;
    race.update(previous, state, dt, control.tuck);
    if (race.nextGate !== oldGate) {
      const passed = race.gateStatus[race.nextGate - 1] === "passed", swish = passBy(race.course.gates[race.nextGate - 1], state.x, state.z, state.vx, state.vz);
      if (swish) audio.gatePasses(swish);
      if (!passed) audio.tone(180, 0.08);
      if (!passed)
        ui.toast(
          `Porte ${race.nextGate} manquée${race.training ? "" : " · disqualification · R pour repartir"}`,
        );
    }
  }
  // The giant screen films the frame that has just been drawn. Before the next one, the browser
  // has already emptied the canvas: taken there, the live picture was black.
  renderer.app.on("frameend", () => {
    if (state.z > race.course.length - 260)
      renderer.world.updateTiming({
        time: replaying ? Math.min(replayTime, race.competitionTime) : race.competitionTime,
        missed: race.missed + (race.result && !race.result.valid && !race.missed ? 1 : 0),
        rank: replaying ? 0 : finishRank,
        speedKmh: massSpeed(state) * 3.6,
        name: progress.data.name || "Athlète",
        places: replaying ? undefined : board,
      }, renderer.app.graphicsDevice.canvas as HTMLCanvasElement);
  });
  const display = () => {
    ui.text("time", formatTime(replaying ? Math.min(replayTime, race.competitionTime) : race.competitionTime));
    ui.text("speed", String(Math.round(massSpeed(state) * 3.6)));
    const surface = sampleSnowSurface(state.x, state.z, race.course, settings.weather);
    ui.text("surface-label", snowLabel(surface));
    ui.text("fps-meter", `${Math.round(renderer.fps)} FPS · RENDU ${Math.round(renderer.renderScale * 100)}%`);
    let nextGate = race.nextGate;
    let passedGates = nextGate - race.missed;
    if (replaying) {
      nextGate = 0;
      passedGates = 0;
      while (nextGate < race.course.gates.length && race.course.gates[nextGate].z <= state.z) {
        if (race.gateStatus[nextGate] === "passed") passedGates++;
        nextGate++;
      }
    }
    const upcoming = race.course.gates[nextGate];
    ui.text("next-gate", upcoming
      ? `PORTE ${String(nextGate + 1).padStart(2, "0")} · ${Math.round(Math.hypot(upcoming.x - state.x, upcoming.z - state.z))} m`
      : "ARRIVÉE · DERNIÈRE LIGNE DROITE");
    ui.text(
      "gates",
      `${passedGates} / ${race.course.gates.length}`,
    );
    ui.setStatus(
      replaying
        ? "REPLAY"
        : state.crashCause ? "ABANDON · CHUTE"
        : race.missed
          ? race.training
            ? "ENTRAÎNEMENT"
            : "DISQUALIFIÉ"
          : state.fallen > 0
            ? "DÉSÉQUILIBRE"
            : "EN PISTE",
    );
    const left = remainingOnSnow(state.z, race.course);
    ui.text("remaining", String(Math.round(left)));
    ui.text(
      "edge-label",
      settings.edges
        ? `CARRES ${Math.round((Math.abs(state.edge) * 180) / Math.PI)}°`
        : "",
    );
    ui.text(
      "countdown",
      race.phase === "countdown"
        ? String(Math.ceil(race.countdown))
        : !replaying && !state.crashCause && state.z < 10 && race.time < 0.8 && race.phase === "racing"
          ? "GO"
          : "",
    );
    const splitCount = replaying ? race.splits.filter(t => t <= replayTime).length : race.splits.length;
    if (splitCount) {
      const index = splitCount - 1, time = race.splits[index], own = referenceSplits?.[index];
      const chase = race.missed ? undefined : field?.chase(SPLIT_GATES * splitCount - 1, time);
      ui.setSplit(index, time, chase?.lead ?? (own === undefined ? undefined : officialGap(time, own)), chase);
    } else if (replaying) {
      ui.text("split", "REPLAY");
      ui.resetSplit();
    }
    // Among the racers to beat, the rank changes at every gate.
    const gate = (replaying ? race.gateTimes.filter(t => t !== undefined && t <= replayTime).length : race.nextGate) - 1;
    if (field && gate !== rankedGate) {
      rankedGate = gate;
      const time = race.gateTimes[gate];
      ui.setChase(race.missed || time === undefined ? undefined : field.chase(gate, time));
    }
    ui.setGauges(1 - left / remainingOnSnow(0, race.course), massSpeed(state) * 3.6);
    // The blurred border costs a compositor pass: off on the low preset.
    speedBlur.update(massSpeed(state),
      settings.motionBlur !== false && !renderer.calmCamera && settings.quality !== "low" && playing && !paused && !replaying && race.phase === "racing" && !state.crashCause);
    ui.setLiveGap(
      !replaying && race.phase === "racing" && !state.crashCause ? liveGap.gap(state.z, race.time) : undefined,
    );
  };
  const showResults = () => ui.results(race.result!, best, race.training, runAssist, field, opened);
  const anatomy = new URLSearchParams(location.search).has("anatomie") ? new AthleteInspection() : null;
  const lessMotion = matchMedia("(prefers-reduced-motion: reduce)");
  /** DEV: the race-line driver steers instead of the player (anatomical audit). */
  let autoDriver = false;
  renderer.app.on("update", (realDt: number) => {
    if (import.meta.env.DEV && inspecting) return;
    // Game pace (docs/RYTHME_CALME.md): fewer race seconds per real second,
    // same physics. The anatomical inspection keeps its own clock.
    const pace = gamePace(settings.pace);
    // A player who asked his system for less motion gets the calm picture too.
    renderer.calmCamera = pace.calmCamera || lessMotion.matches;
    const raceDt = anatomy && playing && !paused ? anatomy.seconds(realDt) : realDt * pace.timeScale;
    const dt = Math.min(raceDt, 0.1), pressed = input.sample(), analog = input.analogSteer;
    let alpha = 1;
    let frame = snapshot(race.time);
    const replayRate = replaySpeed || replayPace(moments, replayTime);
    if (playing && !paused) {
      if (replaying) {
        replayTime += dt * replayRate;
        const f = replayAt(lastFrames, replayTime);
        if (f) {
          frame = f;
          const prevZ = state.z, prevX = state.x;
          const elapsed = Math.max(0.001, dt * replayRate);
          state = {
            ...state,
            ...Object.fromEntries(Object.entries(skiTelemetry(f)).filter(([, v]) => v !== undefined)),
            x: f.x,
            z: f.z,
            heading: f.heading,
            edge: f.edge,
            flex: f.flex ?? 0,
            load: f.load ?? 0.5,
            slip: f.slip ?? 0,
            lateralAcceleration: f.lateralAcceleration ?? 0,
            chatter: f.chatter ?? 0,
            poleImpact: f.poleImpact ?? 0,
            poleImpactSide: f.poleImpactSide ?? 0,
            crashCause: f.crashCause,
            crashTravelHeading: f.crashTravelHeading,
            crashSecondaryImpacts:f.crashSecondaryImpacts,
            crashSecondaryShock:f.crashSecondaryShock,
            gateCrashElapsed: f.gateCrashElapsed ?? -1,
            gateCrashSide: f.gateCrashSide ?? 0,
            gateCrashSeverity: f.gateCrashSeverity ?? 0,
            landingShock: f.landingShock ?? 0,
            skid: f.skid ?? 0,
            pressure: f.pressure ?? 1,
            height: f.height,
            fallen: f.fallen,
            vz: f.vz ?? Math.max(0, Math.min(70, (f.z - prevZ) / elapsed)),
            vx: f.vx ?? Math.max(-40, Math.min(40, (f.x - prevX) / elapsed)),
          };
          ui.updateReplayTime(replayTime, lastFrames[lastFrames.length - 1].t, replaySpeed ? undefined : momentAt(moments, replayTime)?.why);
        }
        if (replayTime >= lastFrames[lastFrames.length - 1].t) {
          replaying = false;
          playing = false;
          ui.setReplayUI(false);
          showResults();
        }
      } else {
        alpha = clock.advance(raceDt, (d) => fixed(d,
          playerSteer.apply(pressed, analog, settings.edge ?? "racer", state, race.course, race.nextGate, d, discipline)));
        frame = snapshot(race.time);
        if (race.phase === "racing" || celebrationPending) {
          // Draw the state between the last two 120 Hz steps: position,
          // heading, edges and the athlete's pose, so 60-144 Hz displays
          // show even motion instead of steps repeated or skipped.
          if (!state.crashCause && previous.athlete && state.athlete)
            Object.assign(frame, interpolateSkiTelemetry({ ...skiTelemetry(previous) } as Frame, frame, alpha));
          frame.x = previous.x + (state.x - previous.x) * alpha;
          frame.z = previous.z + (state.z - previous.z) * alpha;
          frame.heading = previous.heading + angleDiff(state.heading, previous.heading) * alpha;
          frame.edge = previous.edge + (state.edge - previous.edge) * alpha;
        }
      }
    }
    // After a fall the result shows while the body still slides behind it; the
    // replay keeps the frames recorded until it opens.
    if (race.result && !resultShown && !replaying) {
      resultShown = true;
      lastFrames = race.frames;
      runout = [];
      lastResult = race.result;
      const { time, valid } = race.result!, counts = !race.training && !anatomy && runAssist === "simulation";
      const standing=finishStanding(race.result!,progress.data.records[settings.course]??[],!counts,field);
      finishRank=standing.rank;
      finishMood=standing.mood;
      if (field && valid) {
        const place = field.finish(time);
        rankedGate = race.nextGate - 1;
        ui.finished(place);
        board = excerpt(field.standing(time, progress.data.name || "Athlète"), 5);
        if (counts && place.rank <= PODIUM) opened = progress.promote(settings.course, field.circuit);
        if (opened !== undefined && settings.circuits?.[settings.course] !== undefined) {
          // The next run is on the circuit just opened.
          delete settings.circuits[settings.course];
          writeSettings(settings);
        }
      }
      finishStartReach=finishPoseReach(state,race.course);
      best = !anatomy && !race.training && runAssist==="simulation" && progress.record(race.result!, race.frames);
      audio.tone(race.result?.retirement ? 150 : 1100, 0.5);
      if (hasStartHouse(race.course.id) && !race.result?.retirement) {
        // Hold the photofinish reach and low hand briefly after crossing.
        celebrationPending = true;
        celebrationTime = 0;
        // The last picture of the run is up to a thirtieth of a second old.
        const end = lastFrames[lastFrames.length - 1];
        runoutFrom = end.t + Math.hypot(state.x - end.x, state.z - end.z) / Math.max(1, massSpeed(state));
      } else showResults();
    }
    if (celebrationPending && !paused && !replaying) {
      frame.finishReach = finishStartReach * Math.max(0,1-celebrationTime*2.3);
      frame.tuck *= Math.max(0,1-celebrationTime*1.6);
      frame.finishMood=finishMood;
      frame.finishReaction=finishReactionAmount(finishStoppedFor);
      frame.finishLookYaw=finishBoardLook(state,race.course);
      const t = runoutFrom + celebrationTime;
      if (t > (runout[runout.length - 1]?.t ?? lastFrames[lastFrames.length - 1].t) + 1 / 31) runout.push({ ...frame, t });
      // A low-speed hold and reaction replace the former arbitrary six-second
      // cut, long enough to read the gesture. The 12s fail-safe keeps a pathological terrain from trapping UI.
      if ((celebrationTime>=3.5 && finishStoppedFor>=2.8) || celebrationTime>=12) {
        celebrationPending=false;
        showResults();
      }
    }
    const ghost =
      playing && !replaying && settings.ghost && race.phase === "racing"
        ? replayAt(
            progress.data.ghosts[settings.course]?.frames ?? [],
            race.time,
          )
        : null;
    const raced = paused ? 0 : !playing ? realDt : replaying ? dt * replayRate : raceDt;
    renderer.update(
      state,
      frame,
      realDt,
      playing && !paused && !replaying && (race.phase === "racing" || celebrationPending),
      ghost,
      raced,
      playing && !paused && (replaying || race.phase === "racing" || celebrationPending),
    );
    // The poles fall under the racer who is drawn, in a race as in its replay.
    const { struck, back } = renderer.world.updateGates(race.gateStatus, realDt, state.z, raced, renderer.athlete.striking);
    renderer.world.updateNets(raced, playing ? frame : undefined, playing ? renderer.athlete.striking : undefined, renderer.camera);
    for (const hit of struck) audio.impact(hit.speed, hit.part.endsWith("L") ? 1 : -1, true, /^(thigh|shank|cuff|foot)/.test(hit.part) ? "shin" : hit.part.startsWith("guard") ? "guard" : "arm");
    for (const pole of back) audio.rebound(pole.side, pole.strength);
    if (playing) anatomy?.update(renderer, frame,replaying?undefined:state);
    audio.update(
      massSpeed(state),
      state.edge,
      state.slip,
      playing && !paused && (replaying || race.phase === "racing" || celebrationPending),
      sampleSnowSurface(state.x, state.z, race.course, settings.weather).grip,
      {
        chatter: state.chatter, skid: state.skid, pressure: state.pressure, tuck: frame.athlete?.pose?.compact,
        depth: sampleSnowSurface(state.x, state.z, race.course, settings.weather).depth,
      },
    );
    audio.startAmbience(playing && !paused && !replaying && race.phase === "countdown" && hasStartHouse(race.course.id));
    audio.menu(!playing);
    audio.crowd(
      playing && !paused ? 1 - Math.abs(race.course.length - state.z) / 100 : 0,
    );
    hudTimer += dt;
    if (hudTimer > 0.05) {
      display();
      hudTimer = 0;
    }
  });
  ui.text(
    "renderer-info",
    `${renderer.app.graphicsDevice.deviceType.toUpperCase()} / PLAYCANVAS / ${renderer.ammoEnabled ? "AMMO.JS" : "PHYSIQUE CLASSIQUE"}`,
  );
  document.querySelector("#loading")!.remove();
  renderer.app.start();
  const launchMode = new URLSearchParams(location.search).get("launch");
  if (launchMode === "race" || launchMode === "training") {
    const clean = new URL(location.href);
    clean.searchParams.delete("launch");
    history.replaceState(null, "", clean);
    start(launchMode === "training");
  }
  if (new URLSearchParams(location.search).has("graphics-recovery"))
    ui.toast("Rendu WebGL 2 activé après un problème WebGPU.");
  // Explicitly development-only observability. Never included in the production bundle.
  if (import.meta.env.DEV) {
    // Controlled pose fixtures for visual QA; never exported in production.
    let inspection: Frame | null = null;
    let sceneryInspection = false;
    type ModelShot = { yaw:number; distance:number; lift:number; target:"body"|"head"|"boots"|"glove" };
    let modelShot: ModelShot | null = null;
    // Freeze settled photographic poses independently of render frequency.
    let modelShotSteps = 0;
    // Free landscape camera for map QA (position and target in game metres).
    let landscape: { x:number; y:number; z:number; tx:number; ty:number; tz:number; fov:number } | null = null;
    renderer.app.on("update", () => {
      if (landscape) {
        renderer.camera.setPosition(landscape.x, landscape.y, landscape.z);
        renderer.camera.lookAt(landscape.tx, landscape.ty, landscape.tz);
        renderer.camera.camera!.fov = landscape.fov;
        return;
      }
      if (!inspection || (modelShot && modelShotSteps >= 2)) return;
      if (modelShot) modelShotSteps++;
      renderer.athlete.update(inspection, race.course, 0.1);
      const y = terrainHeight(inspection.x, inspection.z, race.course);
      renderer.camera.setPosition(inspection.x + 3.4, y + inspection.height + 2.0, inspection.z - 4.2);
      renderer.camera.lookAt(inspection.x, y + inspection.height + 0.7, inspection.z);
      if (sceneryInspection) {
        const z=inspection.z,x=inspection.x,heading=inspection.heading;
        const fx=Math.sin(heading),fz=Math.cos(heading);
        const cx=x-fx*6+fz*.9,cz=z-fz*6-fx*.9;
        // Recreate a close race camera, including true airborne height.
        renderer.camera.setPosition(cx,Math.max(terrainHeight(cx,cz,race.course)+2.4,
          y+Math.max(0,inspection.height)+2.2),cz);
        renderer.camera.lookAt(x+fx*4,y+Math.max(0,inspection.height)+.65,z+fz*4);
        document.getElementById("worldcup-tv-start-lowerthird")?.classList.remove("active");
        renderer.world.updateCortinaLights(z);
        renderer.world.updateGates(race.gateStatus, 0, z, 0);
        renderer.world.updateNets(0, undefined, undefined, renderer.camera);
      }
      renderer.camera.camera!.fov = sceneryInspection ? 58 : 35;
      renderer.athlete.root.enabled = true;
      anatomy?.update(renderer, inspection);
      if (modelShot) {
        const j=renderer.athlete.joints;
        const pelvis=j.Pelvis.getPosition(), head=j.Head.getPosition();
        const feet=j.LFoot.getPosition().clone().lerp(j.LFoot.getPosition(),j.RFoot.getPosition(),.5);
        const focus=modelShot.target==="head"?head.clone():modelShot.target==="boots"?feet.clone().add(new Vec3(0,.10,0)):
          modelShot.target==="glove"?j.LWrist.getPosition().clone():feet.clone().lerp(feet,head,.5);
        const yaw=inspection.heading+modelShot.yaw*Math.PI/180;
        renderer.camera.setPosition(inspectionCamera(focus,focus.x+Math.sin(yaw)*modelShot.distance,
          focus.y+modelShot.lift,focus.z+Math.cos(yaw)*modelShot.distance,race.course));
        renderer.camera.lookAt(focus);
        renderer.camera.camera!.fov=35;
      }
    });
    Object.assign(window, {
      __ski: {
        getControls: () => input.sample(),
        /** DEV ONLY: PlayCanvas application, for scripts/measure-render-cost.cjs. */
        getApp: () => renderer.app,
        /** DEV ONLY: world-space contact diagnostics for animation regression.
         * Production builds never expose these graph/bone references.
         */
        getRaceFrames: () => race.frames,
        inspectPose: (frame: Frame | null) => { modelShot = null; inspection = frame; inspecting = !!frame; sceneryInspection = false; paused = true; },
        inspectAthleteModel: (frame: Frame, shot: ModelShot) => {
          renderer.athlete.resetCompetitionPose();
          modelShotSteps=0;
          modelShot=shot; inspection=frame; inspecting=true; sceneryInspection=false; paused=true;
        },
        readInspectionCanvas: () => new Promise<string>(resolve => {
          renderer.app.once("postrender",()=>resolve((renderer.app.graphicsDevice.canvas as HTMLCanvasElement).toDataURL("image/jpeg",.88)));
        }),
        athleteModelDetails: () => ({
          anatomicalControls: Object.keys(renderer.athlete.bones).length,
          lod: renderer.racerVariant,
          rig: Object.keys(renderer.athlete.joints),
          pose: renderer.athlete.getCompetitionDiagnostics(),
          inspectionSteps: modelShotSteps,
          skiContacts: renderer.athlete.getSkiContacts(),
          equipment: renderer.athlete.equipmentCounts
        }),
        inspectScenery: (frame: Frame | null) => {
          modelShot = null;
          inspection = frame;
          inspecting = sceneryInspection = !!frame;
          paused = !!frame;
          clock.reset();
          renderer.cameraReady = false;
        },
        /** DEV ONLY: hold the camera at a landscape viewpoint (null releases it). */
        viewLandscape: (view: typeof landscape) => {
          landscape = view; paused = !!view; renderer.cameraReady = false;
          if (view) { inspection = null; modelShot = null; }
        },
        getSceneryMaterials: () => ({
          venetoSnow: !!renderer.world.root.findByName("Veneto native LiDAR terrain"),
          venetoDistant: !!renderer.world.root.findByName("Measured mountains"),
          venetoRock: !!renderer.world.root.findByName("Veneto measured limestone") || !!renderer.world.root.findByName("Veneto distant limestone"),
          forest: !!renderer.world.woods?.trees.length,
          sunset: !!renderer.world.root.findByName("Cortina sunset sky dome — original color gradient"),
          environmentAtlas: renderer.app.scene.envAtlas?.name ?? null,
          backcountry: !!renderer.world.root.findByName(
            "Continuous backcountry beneath the distant Tofane rock ridges"),
          skyboxVisible: renderer.app.scene.layers.getLayerById(LAYERID_SKYBOX)?.enabled ?? false,
          rock: renderer.world.materials.filter(m =>
            ["Cortina pale stratified dolomite", "Tofane continuous fractured limestone ridges",
             "Cortina 2026 limestone fracture faces", "Veneto exposed limestone PBR"].includes(m.name)).map(m => {
              // Measured walls read tone and relief from one packed photograph (packRock).
              const wall = (m.getParameter("terrainRockMap") as { data?: { name?: string } } | undefined)?.data?.name;
              const photo = wall?.includes("photograph") ? wall : undefined;
              return {
                name: m.name, diffuse: m.diffuseMap?.name ?? photo, normal: m.normalMap?.name ?? photo,
                ao: m.aoMap?.name, roughness: m.glossMap?.name, roughnessInverted: m.glossInvert,
              };
            }),
          snow: {diffuse: renderer.world.snow.diffuseMap?.name,
            detail: renderer.world.snow.diffuseDetailMap?.name,
            normal: renderer.world.snow.normalMap?.name,
            normalDetail: renderer.world.snow.normalDetailMap?.name},
        }),
        // Development-only, actual 3D projection diagnostics for TV shots.
        // A green unit test is NOT proof that the subject is on screen.
        getStartStageDiagnostics: () => {
          const cast=renderer.world.worldCupStart?.root;
          const cam=renderer.camera;
          const reserveName="Waiting athlete number 41";
          const reserve=cast?.findByName(reserveName);
          const waitingSkis=(renderer.world.worldCupStart?.waitingSkiClearances()??[])
            .map(({position,clearance})=>({position:position.toArray(),
              screen:cam.camera!.worldToScreen(position).toArray(),clearance}));
          const subject=(name:string)=>{
            const entity=cast?.findByName(name);
            if(!entity)return null;
            const headWorld=entity.findByName("head")?.getPosition().clone()??null;
            return {name,visible:entity.enabled,world:entity.getPosition().toArray(),
              actualHead:headWorld?.toArray()??null,
              actualHeadScreen:headWorld?cam.camera!.worldToScreen(headWorld).toArray():null};
          };
          const worker=(who:string)=>{
            const found=renderer.world.worldCupStart?.worker(who);
            return found?{name:who,visible:found.visible,gesture:found.gesture,world:found.place.toArray(),
              actualHead:found.head.toArray(),actualHeadScreen:cam.camera!.worldToScreen(found.head).toArray()}:null;
          };
          return {
            camera:cam.getPosition().toArray(),
            look:renderer.smoothedLook?.toArray()??null,
            canvas:[renderer.canvas.clientWidth,renderer.canvas.clientHeight],
            leadCoach:worker("coach"),
            secondCoach:worker("assistant"),
            referee:worker("starter"),
            physio:worker("physio"),
            nextRacer:subject(reserveName),waitingSkis,
            waitingPelvisY:reserve?.findByName("pelvis")?.getPosition().y,
          };
        },
        /** Everybody around the piste: who, where, what they do, and how many are drawn at each distance. */
        getPeople: () => {
          const people = renderer.world.people;
          return people && { ...people.detail, folk: people.folk.map(p => ({ who: p.who, x: p.x, y: p.y, z: p.z, yaw: p.data[3], shown: p.shown, gesture: p.gesture, head: people.headOf(p).toArray() })) };
        },
        getAthletePose: () => renderer.athlete.getCompetitionDiagnostics(),
        profilePhysics: (ticks = 12000) => {
          const probe = { ...initialState(), vz: 27 };
          const began = performance.now();
          for (let i = 0; i < Math.min(120000, Math.max(1, ticks)); i++)
            stepPhysics(probe, { steer: Math.sin(i / 180) * .7, tuck: true, brake: false, jump: false },
              EQUIPMENT.SG, COURSES.SG, FIXED_DT);
          const elapsedMs = performance.now() - began;
          return { ticks, elapsedMs, msPerStep: elapsedMs / ticks };
        },
        getRenderMetrics: () => ({
          frameMs: renderer.app.stats.frame.ms,
          drawCalls: renderer.app.stats.drawCalls.total,
          primitives: renderer.app.stats.primitiveCount,
          gpuAllocatedBytes: ["tex", "vb", "ib", "ub", "sb"].reduce((sum, key) =>
            sum + renderer.app.stats.vram[key as "tex" | "vb" | "ib" | "ub" | "sb"], 0),
          renderScale: renderer.renderScale,
          lights: renderer.world.getCortinaLightDiagnostics(),
          flakes: renderer.effects.spray.cloud.count,
          renderer: renderer.app.graphicsDevice.deviceType,
        }),
        getState: () => ({
          ...state,
          phase: race.phase,
          countdown: race.countdown,
          skipStartFilm: renderer.skipStartFilm,
          time: race.time,
          competitionTime: race.competitionTime,
          lastContactLevel: poles.lastContactLevel,
          gate: race.nextGate,
          missed: race.missed,
          paused,
          course: race.course.id,
          fps: renderer.fps,
          cortinaSpotlights: renderer.world.getCortinaLightDiagnostics(),
          visibleGateCount: renderer.world.gateEntities.filter(gate => gate.enabled).length,
          guideActive: Boolean(renderer.world.trainingGuide?.enabled),
          startArchVisible: Boolean(renderer.world.startArch?.enabled),
          startHouse: Boolean(renderer.world.startBooth),
          worldCupStart: renderer.world.getStartProductionStats(),
          timingWands: renderer.world.startWands.length,
          startGateOpened: race.startGateOpened,
          startGateImpulseTime: race.startGateImpulseTime,
          startGateDegrees: race.startGateDegrees,
          startLaunchTime: race.launchTime,
          timingWandAngle: renderer.world.startWands[0]?.getLocalEulerAngles().y ?? 0,
          pairedGatePoles: renderer.world.realGateRigs.reduce((count, rig) => count + rig.outerPoles, 0),
          celebrationTime,
          finishBeamTime: race.finishBeamTime,
          finishBeamTriggeredBy: race.finishBeamTriggeredBy,
          finishReach: finishPoseReach(state,race.course),
          finishRank, finishMood, finishStoppedFor,
          blueBorderDye: Boolean(renderer.world.blueBorderDye),
          sprayedBlueDye: renderer.world.resources.some(
            (tex) => tex.name === "Original powder sprayed FIS-style blue dye",
          ),
          gateFlagCount: renderer.world.gateEntities.reduce(
            (count, gate) => count + gate.children.reduce(
              (flags, pivot) => flags + pivot.children.filter(
                (child) => child.name === "Gate textile flag",
              ).length, 0,
            ), 0,
          ),
          flexiblePoleTips: renderer.world.gateEntities.reduce(
            (count, gate) => count + gate.children.filter(
              (pivot) => pivot.children.some(
                (child) => child.name === "Flexible pole joint",
              ),
            ).length, 0,
          ),
          texturedGatePoles: renderer.world.gateEntities.reduce(
            (count, gate) => count + gate.children.reduce(
              (poles, pivot) => poles + pivot.children.filter(
                (child) => child.name === "Flexible slalom pole",
              ).length, 0,
            ), 0,
          ),
          athleteBones: Object.keys(renderer.athlete.bones).length,
          athleteVariant: renderer.racerVariant,
          athleteHasAttachedSkis: renderer.athlete.getSkiContacts() !== undefined,
          cameraTerrainClearance: (() => {
            const p = renderer.camera.getPosition();
            return p.y - terrainHeight(p.x, p.z, race.course);
          })(),
          athleteTexturedSurfaces: renderer.athlete.rig.findComponents("render").reduce(
            (n,c) => n + (c as import("playcanvas").RenderComponent)
              .meshInstances.filter(mi =>
                Boolean((mi.material as import("playcanvas").StandardMaterial).diffuseMap),
              ).length, 0,
          ),
          athleteSurfaces: renderer.athlete.rig.findComponents("render").reduce(
            (n, c) => n + (c as import("playcanvas").RenderComponent).meshInstances.length, 0,
          ),
          replaying,
          replaySpeed,
          replayTime,
          renderer: renderer.app.graphicsDevice.deviceType,
        }),
        start,
        step: (n: number, control: Controls) => {
          for (let i = 0; i < n; i++) fixed(FIXED_DT, control);
        },
        // DEV only: frame-perfect photographic inspection without advancing wall-clock physics.
        freezeSimulation: (frozen: boolean) => { paused = frozen; clock.reset(); },
        // DEV fixture sets initial conditions only; the fixed-step solver creates every impact.
        prepareAthleteTrial: (z:number,speed:number,clearance=0) => {
          const c=race.course,x=courseCenterX(z,c);
          const heading=Math.atan2(courseCenterX(z+1,c)-courseCenterX(z-1,c),2);
          const vx=Math.sin(heading)*speed,vz=Math.cos(heading)*speed;
          const [gx,gz]=gradient(x,z,c);
          state={...initialState(),x,z,vx,vz,heading,height:clearance,verticalSpeed:gx*vx+gz*vz};
          previous={...state}; poles=new PoleSimulation(c);
          race.phase="racing";race.startGateOpened=true;race.launchTime=3;
          race.nextGate=c.gates.findIndex(g=>g.z>=z);
          if(race.nextGate<0)race.nextGate=c.gates.length;
          inspection=null;modelShot=null;inspecting=false;paused=true;clock.reset();
        },
        prepareCollisionScenario: (depth: number, speed=24) => {
          const gate=race.course.gates[0];
          if (!gate) throw new Error("Missing gate");
          const pos=gateWorld(gate,gate.width/2+depth*1.03,-1.7);
          const h=gate.heading??0;
          state={...initialState(),...pos,vx:Math.sin(h)*speed,vz:Math.cos(h)*speed,heading:h};
          previous={...state}; poles=new PoleSimulation(race.course);
          race.phase="racing"; race.startGateOpened=true; race.launchTime=2;
        },
        prepareCrashScenario: (cause: Exclude<CrashCause,"banner">) => {
          // No direct call to beginMajorCrash, no precomputed fall/pose or result.
          const c=race.course;
          const z=20, x=courseCenterX(z,c);
          state={...initialState(),x,z,vz:25};
          if(cause==="pole"){
            const g=c.gates[0],h=g.heading??0,speed=32;
            const p=gateWorld(g,g.width/2,-1.7);
            state={...state,...p,vx:Math.sin(h)*speed,vz:Math.cos(h)*speed,heading:h};
          }else if(cause==="edge"){
            Object.assign(state,{vx:18,vz:24,balance:0,skid:1});
          }else if(cause==="landing"){
            const [gx,gz]=gradient(x,z,c);
            Object.assign(state,{height:.30,verticalSpeed:gx*state.vx+gz*state.vz-12.5,balance:.15,skid:.95});
          }else if(cause==="boundary"){
            // At the safety net, wherever it stands on this course.
            Object.assign(state,{x:x+courseNetX(z,1,c)-.72,vx:30,vz:25});
          }
          previous={...state}; poles=new PoleSimulation(c);
          race.phase="racing"; race.startGateOpened=true; race.launchTime=2;
        },
        getCourse: () => race.course,
        getResult: () => lastResult,
        /** DEV ONLY: run the started race to its end with the race-line
         * driver, drawing the athlete every `stride` ticks and measuring the
         * drawn posture (joint ranges, clearances; see racer/audit.ts).
         * `forcePosture: false` draws the mechanical pelvis instead (before
         * milestone 4), for comparison. */
        auditDescent: (stride = 6, limit = 40000, forcePosture = true) => {
          const audit = new RacerAudit();
          autoDriver = true;
          try {
            for (let tick = 0; tick < limit && (race.phase === "countdown" || race.phase === "racing"); tick++) {
              const racing = race.phase === "racing";
              fixed(FIXED_DT, { steer: 0, tuck: false, brake: false, jump: false, push: false });
              if (racing && race.phase === "racing" && tick % stride === 0 && !state.crashCause) {
                const frame = snapshot(race.time);
                if (!forcePosture && frame.athlete) frame.athlete = { ...frame.athlete, pose: undefined };
                renderer.athlete.update(frame, race.course, FIXED_DT);
                renderer.athlete.audit(audit, race.course, state.z);
              }
            }
          } finally { autoDriver = false; }
          return { ...audit.report(), phase: race.phase, result: race.result, course: race.course.id };
        },
        /** DEV ONLY: the wait in the gate and the pushes, up to `after`
         * seconds past the signal, drawn 60 times a second. `tips`: how far
         * (m) each planted tip is drawn from its hole. */
        auditStart: (after = 3) => {
          const audit = new RacerAudit(), tips: { t: number; pole: number; gap: number }[] = [];
          autoDriver = true;
          try {
            for (let tick = 0; race.phase === "countdown" || race.phase === "racing" && race.launchTime < after; tick++) {
              fixed(FIXED_DT, { steer: 0, tuck: false, brake: false, jump: false, push: false });
              if (tick % 2) continue;
              renderer.athlete.update(snapshot(race.time), race.course, 2 * FIXED_DT);
              renderer.athlete.audit(audit, race.course, state.z);
              const drawn = renderer.athlete.poleTips(), t = race.phase === "countdown" ? -race.countdown : race.launchTime;
              state.mechanics?.skis.forEach(({ anchor, tip }, pole) => { if (anchor && tip) tips.push({ t, pole, gap: Math.hypot(...tip.map((v, i) => v - drawn[pole][i])) }); });
            }
          } finally { autoDriver = false; }
          return { ...audit.report(), tips, phase: race.phase, course: race.course.id };
        },
        /** DEV ONLY: a fall begins here and now, for pictures of falls. */
        fallHere: (cause: CrashCause, side: -1 | 1, severity: number) => { beginMajorCrash(state, cause, side, severity); },
        /** DEV ONLY: goes on for `n` drawings of 1/60 s, without the clock. */
        drawOn: (n: number) => {
          for (let k = 0; k < n; k++) {
            for (let i = 0; i < 2; i++) fixed(FIXED_DT, { steer: 0, tuck: false, brake: false, jump: false });
            const frame = snapshot(race.time); renderer.athlete.update(frame, race.course, 2 * FIXED_DT);
            renderer.world.updateNets(2 * FIXED_DT, frame, renderer.athlete.striking, renderer.camera);
          }
        },
        /** DEV ONLY: the racer 4 m before the net of this side, on his way into it at `speed` m/s, `angle` degrees
         * from the line of the net, on his skis or already down. */
        runIntoNet: (z: number, side: -1 | 1, speed: number, angle: number, down = true) => {
          const c = race.course, row = netRows(c)[side < 0 ? 0 : 1], i = Math.max(4, nearestPoint(row, courseCenterX(z, c) + side * courseNetX(z, side, c), z));
          const dx = row.x[i + 4] - row.x[i - 4], dz = row.z[i + 4] - row.z[i - 4], l = Math.hypot(dx, dz), a = angle * Math.PI / 180, along = [dx / l, dz / l], out = [side * dz / l, -side * dx / l];
          const way = [0, 1].map(k => along[k] * Math.cos(a) + out[k] * Math.sin(a)), back = 4 / Math.sin(a), x = row.x[i] - way[0] * back, at = row.z[i] - way[1] * back;
          state = { ...initialState(), x, z: at, vx: way[0] * speed, vz: way[1] * speed, heading: Math.atan2(way[0], way[1]) };
          previous = { ...state }; race.phase = "racing"; race.startGateOpened = true; race.launchTime = 2;
          renderer.athlete.update(snapshot(race.time), c, 0);
          if (down) beginMajorCrash(state, "edge", side, .8);
        },
        /** DEV ONLY: run a crash fixture with the real solver and audit the
         * drawn rig every `stride` ticks, through the fall and the slide.
         * With `glide` (s), the athlete skis that long before the edge slips.
         * `jump` is the longest way (m) a joint goes from one drawing to the
         * next, seen from the pelvis, once the fall has begun. */
        auditCrash: (cause: Exclude<CrashCause,"banner">|"banner", ticks = 120 * 10, stride = 3, glide = 0) => {
          const hooks = (window as unknown as { __ski: Record<string, (...a: unknown[]) => unknown> }).__ski;
          if (cause === "banner") hooks.prepareCollisionScenario(.60); else hooks.prepareCrashScenario(cause);
          const audit = new RacerAudit(), track: { t: number; x: number; z: number; v: number; height: number }[] = [];
          const joints = ["head", ...["shin", "cuff", "fore", "hand"].flatMap(j => [j + "L", j + "R"])];
          const jump = { m: 0, joint: "", t: 0 };
          // As in a run, the athlete is on his skis in the drawing before.
          renderer.athlete.update(snapshot(race.time), race.course, 0);
          let before = renderer.athlete.dump(race.course), crashAt = -1;
          if (glide > 0) {
            // Along the piste: straight down, he runs into the nets of Wengen.
            const x = courseCenterX(20, race.course), heading = Math.atan2(courseCenterX(40, race.course) - x, 20);
            state = { ...initialState(), x, z: 20, heading, vx: 15 * Math.sin(heading), vz: 15 * Math.cos(heading) };
          }
          for (let tick = 0; tick < ticks && race.phase === "racing"; tick++) {
            const slipped = tick - Math.round(glide / FIXED_DT);
            if (glide > 0 && slipped >= 0 && slipped < 60 && !state.crashCause) {
              // Thrown sideways off his skis, then never back in balance.
              const push = slipped ? 0 : 18;
              Object.assign(state, { vx: state.vx + push * Math.cos(state.heading), vz: state.vz - push * Math.sin(state.heading), balance: 0, skid: 1 });
            }
            fixed(FIXED_DT, { steer: 0, tuck: false, brake: false, jump: false });
            if (state.crashCause && crashAt < 0) crashAt = tick;
            if (tick % stride === 0) {
              renderer.athlete.update(snapshot(race.time), race.course, FIXED_DT * stride);
              renderer.athlete.audit(audit, race.course, state.z);
              const rig = renderer.athlete.dump(race.course);
              if (state.crashCause) for (const j of joints) {
                const m = Math.hypot(...[0, 1, 2].map(k => rig[j][k] - rig.pelvis[k] - before[j][k] + before.pelvis[k]));
                if (m > jump.m) Object.assign(jump, { m, joint: j, t: tick * FIXED_DT });
              }
              before = rig;
              track.push({ t: tick * FIXED_DT, x: state.x, z: state.z, v: Math.hypot(state.vx, state.vz), height: state.height });
            }
          }
          return { ...audit.report(), cause: state.crashCause, crashAt: crashAt * FIXED_DT, phase: race.phase, course: race.course.id, track, jump };
        },
        /** DEV ONLY: once stopped after the line, play the gesture of a mood
         * for `seconds` and audit the drawn rig ten times a second. */
        auditFinish: (mood: FinishMood, seconds = 8) => {
          finishMood = mood;
          const audit = new RacerAudit(), rest = snapshot(race.time);
          renderer.athlete.update({ ...rest, finishReaction: 0 }, race.course, 0);
          for (let k = 0; k < seconds * 10; k++) {
            renderer.athlete.update({ ...rest, finishReaction: finishReactionAmount(k / 10) }, race.course, .1);
            renderer.athlete.audit(audit, race.course, state.z);
          }
          return { ...audit.report(), stoppedFor: finishStoppedFor };
        },
        /** DEV ONLY: joint positions of the drawn rig in the skier frame
         * (x right of the heading, y up from the snow under the skier, z ahead). */
        dumpRig: () => renderer.athlete.dump(race.course),
        /** DEV ONLY: step the real solver and draw the athlete at every tick;
         * how each drawn shin sits in its boot (left, right). */
        traceBootFit: (ticks: number, control: Controls) => {
          const out: { edge: number; height: number; landingShock: number; segmentErrorM: number;
            ankleM: number[]; shinInCuff: { pivotM: number; acrossM: number; alongM: number }[] }[] = [];
          for (let i = 0; i < ticks; i++) {
            fixed(FIXED_DT, control);
            renderer.athlete.update(snapshot(race.time), race.course, FIXED_DT);
            const d = renderer.athlete.getCompetitionDiagnostics()!;
            out.push({ edge: state.edge, height: state.height, landingShock: state.landingShock, segmentErrorM: d.segmentErrorM,
              ankleM: [d.leftAnkleTargetErrorM, d.rightAnkleTargetErrorM], shinInCuff: d.shinInCuff });
          }
          return out;
        },
      },
    });
  }
}
const requestedDiscipline = new URLSearchParams(location.search).get("discipline");
const launch = boot(requestedDiscipline === "SL" || requestedDiscipline === "GS" || requestedDiscipline === "DH"
  ? requestedDiscipline : "SG");
launch.catch((error) => {
  console.error(error);
  const loading = document.querySelector("#loading")!;
  loading.innerHTML =
    '<div class="error-panel"><h1>La montagne attend.</h1><p>Le moteur 3D n’a pas pu démarrer. Vérifiez que l’accélération graphique est activée et utilisez un navigateur récent compatible WebGL 2 ou WebGPU.</p><button class="primary" id="retry">Réessayer</button><p id="error-detail"></p></div>';
  document.querySelector("#error-detail")!.textContent = String(error);
  document
    .querySelector("#retry")!
    .addEventListener("click", () => location.reload());
});
