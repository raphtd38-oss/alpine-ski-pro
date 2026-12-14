// Robustness of the Super-G driven descent (docs/TRACAGE_COUPE_DU_MONDE.md,
// « Robustesse du pilote »): the three styles of the browser test
// (tests/browser/veneto-lidar.spec.ts) from many start offsets. The run is
// chaotic: a start offset of a millimetre can change a gate. Same loop as
// the game's fixed step (main.ts): physics at 120 Hz, start gate, poles,
// banners and judge, the test driver through the four player inputs.
// Run: node scripts/sg-robustness.mjs [offsets m, comma-separated] [styles]
import { createServer } from "vite";
import { readFileSync } from "fs";

globalThis.fetch = async url => {
  const bytes = readFileSync("public/terrain/" + String(url).split("/").pop());
  return { ok: true, json: async () => JSON.parse(bytes.toString()),
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
};
const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
const load = p => server.ssrLoadModule(p);
const { COURSES, EQUIPMENT, configureVenetoCourse } = await load("/src/game/course.ts");
const { initialState, FIXED_DT, stepPhysics } = await load("/src/game/physics.ts");
const { Race } = await load("/src/game/race.ts");
const { PoleSimulation } = await load("/src/game/poles.ts");
const { raceLineControls } = await load("/src/game/race-line-driver.ts");
const { sampleSnowSurface } = await load("/src/game/surface.ts");
const { startGateImpulseFraction, startPose } = await load("/src/game/start-gate.ts");
await configureVenetoCourse(new URL("http://localhost/terrain/"));

function descent(style, px) {
  const course = COURSES.SG, race = new Race(course, "SG"), poles = new PoleSimulation(course);
  const s = Object.assign(initialState(), startPose("SG"));
  s.x += px;
  race.start(true);
  while (race.phase === "countdown") race.tickCountdown(FIXED_DT);
  let first = "";
  for (let tick = 0; tick < 24000 && race.phase === "racing"; tick++) {
    const prev = { ...s };
    const control = raceLineControls(s, course, race.nextGate);
    const v = Math.hypot(s.vx, s.vz);
    if (style === "cautious" && v > 22) { control.tuck = false; control.brake = true; }
    if (style === "fast" && v < 27 && !control.brake && Math.abs(control.steer) < .5) control.tuck = true;
    const snow = sampleSnowSurface(s.x, s.z, course, "clear");
    stepPhysics(s, { ...control, push: control.push || race.launchTime < 2.6 }, EQUIPMENT.SG, course, FIXED_DT, snow.grip, snow.ice, snow.depth);
    race.launchTime += FIXED_DT;
    const f = startGateImpulseFraction("SG", prev.z, s.z, prev.x, s.x);
    if (f !== null) race.openStartGate(f, FIXED_DT);
    poles.update(prev, s, FIXED_DT);
    if (poles.lastBannerCrash) race.registerBannerCrash(poles.lastBannerGate);
    const before = race.nextGate;
    race.update(prev, s, FIXED_DT, control.tuck);
    if (!first && race.nextGate > before && race.gateStatus[before] === "missed") first = `porte ${before + 1} manquée (z ${s.z.toFixed(0)})`;
    if (!first && s.crashCause) first = `chute ${s.crashCause} (z ${s.z.toFixed(0)})`;
  }
  const passed = race.gateStatus.filter(g => g === "passed").length;
  return { ok: passed === course.gates.length && !!race.result?.valid, time: race.result?.time ?? NaN, first };
}

const offsets = (process.argv[2] ?? "0,1e-9,1e-6,1e-4,1e-3,3e-3,0.01,0.02,0.03,0.05,0.07,0.1,0.15,0.2,-0.01,-0.03,-0.05,-0.1,-0.15,-0.2").split(",").map(Number);
const styles = (process.argv[3] ?? "reference,cautious,fast").split(",");
let clean = 0, n = 0;
for (const style of styles) {
  const rows = offsets.map(px => descent(style, px));
  clean += rows.filter(r => r.ok).length; n += rows.length;
  const times = rows.filter(r => r.ok).map(r => r.time);
  console.log(`${style}: ${rows.filter(r => r.ok).length}/${rows.length} propres, ${times.length ? Math.min(...times).toFixed(1) + "–" + Math.max(...times).toFixed(1) + " s" : "-"}`);
  rows.forEach((r, i) => { if (!r.ok) console.log(`  décalage ${offsets[i]} m : ${r.first || "non terminée"}`); });
}
console.log(`TOTAL ${clean}/${n}`);
await server.close();
