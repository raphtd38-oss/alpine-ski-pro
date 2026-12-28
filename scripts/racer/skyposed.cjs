#!/usr/bin/env node
/**
 * The racer of the game as he stands at one moment of a race, with his bones and the snow round him, for skytruth.py:
 *   npm run dev                                                    (in another terminal)
 *   node scripts/racer/skyposed.cjs <SG|GS|SL|DH> <seconds> <out.json> [url]
 */
const { chromium } = require("playwright"), fs = require("fs");
const [discipline, seconds, out, base = "http://127.0.0.1:5173"] = process.argv.slice(2);

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined }), page = await browser.newPage({ viewport: { width: 480, height: 270 } });
  await page.goto(`${base}/?quality=low&renderer=webgl2&discipline=${discipline}&terrain=veneto`);
  await page.waitForFunction(() => !document.querySelector("#loading") && window.__ski, null, { timeout: 200000, polling: 500 });
  const posed = await page.evaluate(async seconds => {
    const { terrainHeight } = await import("/src/game/course.ts"), engine = await (await fetch("/src/render/engine.ts")).text(), pc = await import(engine.match(/from "([^"]*playcanvas\.js[^"]*)"/)[1]);
    window.__ski.start(false, true); window.__ski.auditDescent(1e9, Math.round(120 * (seconds + 2.6)));
    for (let i = 0; i < 6; i++) await new Promise(done => requestAnimationFrame(done));
    window.__ski.freezeSimulation(true);
    for (let i = 0; i < 3; i++) await new Promise(done => requestAnimationFrame(done));
    const course = window.__ski.getCourse(), state = window.__ski.getState(), skier = pc.app.root.findByName("Skier"), parts = [], bones = {};
    skier.forEach(node => { bones[node.name] ??= Array.from(node.getWorldTransform().data); });
    for (const render of skier.findComponents("render")) for (const part of render.entity.enabled ? render.meshInstances : []) {
      const at = [], faces = [], bone = [], weight = [], skin = part.skinInstance, point = new pc.Vec3(), moved = new pc.Vec3(), positions = [];
      part.mesh.getPositions(at); part.mesh.getIndices(faces);
      if (skin) { part.mesh.getVertexStream("BLENDINDICES", bone); part.mesh.getVertexStream("BLENDWEIGHT", weight); }
      const moves = skin?.bones.map((b, i) => b.getWorldTransform().clone().mul(skin.skin.inverseBindPose[i]));
      for (let v = 0; v < at.length / 3; v++) {
        point.set(at[3 * v], at[3 * v + 1], at[3 * v + 2]);
        const sum = [0, 0, 0]; let all = 0;
        for (let k = 0; k < (skin ? 4 : 1); k++) {
          const w = skin ? weight[4 * v + k] : 1; if (!w) continue;
          (skin ? moves[bone[4 * v + k]] : part.node.getWorldTransform()).transformPoint(point, moved); all += w;
          sum[0] += w * moved.x; sum[1] += w * moved.y; sum[2] += w * moved.z;
        }
        positions.push(...sum.map(x => +(x / all).toFixed(4)));
      }
      parts.push({ name: render.entity.name, positions, indices: Array.from(faces) });
    }
    const n = 181, w = 3.6, snow = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) snow.push(+terrainHeight(state.x + (i / (n - 1) - .5) * w, state.z + (j / (n - 1) - .5) * w, course).toFixed(4));
    return { at: [state.x, state.z], n, w, snow, parts, bones };
  }, +seconds);
  fs.writeFileSync(out, JSON.stringify(posed));
  console.log(out, posed.parts.map(p => `${p.name}: ${p.indices.length / 3}`).join(", "));
  await browser.close();
})();
