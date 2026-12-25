import { readFileSync } from "node:fs";
import * as pc from "playcanvas";
import { beforeAll, describe, expect, it } from "vitest";
import { readGlb } from "../scripts/read_glb.mjs";
import { courseCenterX, courseEdgeDistance, courseNetX, terrainHeight } from "../src/game/course";
import { finishCompound, STAND } from "../src/game/finish-compound";
import type { Course, Discipline } from "../src/game/types";
import { LOOKS, lookOf } from "../src/render/forest/looks";
import { plantForest } from "../src/render/forest/plan";
import { CAST, packed, PUBLIC, STAFF, UNIFORM, vivid, WORKERS } from "../src/render/people/cast";
import { readMotions, type Move } from "../src/render/people/motion";
import { LEVELS, People, PEOPLE_RANGE, Person, type Place } from "../src/render/people/people";
import { finishPublic, pistePeople, type Standing } from "../src/render/people/places";
import { PEOPLE_BOX, PEOPLE_CHUNKS } from "../src/render/people/shader";
import { START_STAFF } from "../src/render/start-human-actors";
import { loadCourse } from "./drawn-run";
import { nullApp } from "./null-app";

type V3 = [number, number, number];
const { g, rows, size } = readGlb("public/assets/people/people.glb");
/** The performers of the file, at each distance: corners in metres, normals, bones and weights, triangles. */
const file = new Map<string, { v: V3[]; n: number[][]; bones: number[][]; weights: number[][]; f: number[] }>(g.nodes.map((node: { name: string; mesh: number; scale: V3; translation: V3 }) => {
  const { attributes: a, indices } = g.meshes[node.mesh].primitives[0];
  return [node.name, { v: rows(a.POSITION).map((p: number[]) => p.map((x, k) => x / 65535 * node.scale[k] + node.translation[k])), n: rows(a.NORMAL), bones: rows(a.JOINTS_0), weights: rows(a.WEIGHTS_0), f: rows(indices).flat() }];
}));
const bin = readFileSync("public/assets/people/people-motion.bin");
const motions = readMotions(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length) as ArrayBuffer);
const BONES = ["Pelvis", "Spine", "Spine1", "Spine2", "Neck", "Head", ...["L", "R"].flatMap(s => ["Clavicle", "UpperArm", "Forearm", "Hand", "Thigh", "Calf", "Foot", "Toe0"].map(n => `${s} ${n}`))];
const bone = (name: string) => BONES.indexOf(name);
const turnOf = (row: number, b: number) => motions.table.subarray((row * motions.bones + b) * 8, (row * motions.bones + b) * 8 + 4);
const jointOf = (row: number, b: number) => motions.table.subarray((row * motions.bones + b) * 8 + 4, (row * motions.bones + b) * 8 + 7);
const turned = (q: Float32Array, v: ArrayLike<number>) => { const p = new pc.Quat(q[0], q[1], q[2], q[3]).transformVector(new pc.Vec3(v[0], v[1], v[2]), new pc.Vec3()); return [p.x, p.y, p.z]; };
const less = (a: ArrayLike<number>, b: ArrayLike<number>) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const apart = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Every gesture of everybody: who, its name, its rows. */
const gestures = Object.entries(motions.people).flatMap(([who, p]) => Object.entries(p.moves).map(([name, move]) => ({ who, name, move, rest: p.rest })));
/** How much of the view around a point a skin covers: near 1 inside, near 0 outside, also when the skin is open at the shoulders. */
const around = (p: number[], at: number[][], skin: number[]) => {
  let sum = 0;
  for (let k = 0; k < skin.length; k += 3) {
    const [a, b, c] = [less(at[skin[k]], p), less(at[skin[k + 1]], p), less(at[skin[k + 2]], p)], [x, y, z] = [Math.hypot(...a), Math.hypot(...b), Math.hypot(...c)];
    const dot = (u: number[], v: number[]) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
    sum += 2 * Math.atan2(a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]), x * y * z + dot(a, b) * z + dot(b, c) * x + dot(c, a) * y);
  }
  return Math.abs(sum) / (4 * Math.PI);
};
const each = (move: Move) => Array.from({ length: move.rows + 1 }, (_, k) => move.first + k);
const middle = (list: number[]) => [...list].sort((a, b) => a - b)[list.length >> 1];

describe("the people of the file (docs/PERSONNES.md)", () => {
  it("holds a budget of download and of triangles, at four distances", () => {
    expect(size).toBeLessThan(10.5e6);
    expect(bin.length).toBeLessThan(1e6);
    expect([...file.keys()].sort()).toEqual(CAST.flatMap(who => Array.from({ length: LEVELS }, (_, k) => `${who}_${k}`)).sort());
    for (const [name, m] of file) {
      const [who, level] = name.split("_"), staff = (STAFF as readonly string[]).includes(who);
      expect(m.f.length / 3, name).toBeLessThan([staff ? 19000 : 8000, 2800, 650, 300][+level]);
    }
  });

  it("is made of people: grown-ups, two children, their boots on the ground", () => {
    for (const who of CAST) {
      const y = file.get(`${who}_0`)!.v.map(v => v[1]), foot = Math.min(...y), child = who === "girl" || who === "boy";
      expect(motions.people[who].height, who).toBeGreaterThan(child ? 1.1 : 1.55);
      expect(motions.people[who].height, who).toBeLessThan(child ? 1.55 : 2);
      expect(Math.abs(foot), who).toBeLessThan(.06);
      const head = motions.people[who].head;
      expect(head[1], who).toBeGreaterThan(motions.people[who].height * .82);
      expect(Math.hypot(head[0], head[2]), who).toBeLessThan(.45);
    }
  });

  it("has each face turned like its normals, and each corner held by bones", () => {
    for (const [name, m] of file) {
      // Slivers in the folds may lean the other way: their area says what is seen.
      let wrong = 0, all = 0;
      for (let k = 0; k < m.f.length; k += 3) {
        const at = [m.f[k], m.f[k + 1], m.f[k + 2]], [a, b, c] = at.map(i => m.v[i]), e = less(b, a), h = less(c, a);
        const face = [e[1] * h[2] - e[2] * h[1], e[2] * h[0] - e[0] * h[2], e[0] * h[1] - e[1] * h[0]], area = Math.hypot(...face);
        all += area;
        if (at.reduce((s, i) => s + face[0] * m.n[i][0] + face[1] * m.n[i][1] + face[2] * m.n[i][2], 0) < 0) wrong += area;
      }
      expect(wrong / all, name).toBeLessThan([.01, .025, .08, .15][+name.split("_")[1]]);
      const most = [4, 3, 1, 1][+name.split("_")[1]];
      expect(m.weights.every(w => w.reduce((s, x) => s + x) === 255 && w.filter(x => x > 0).length <= most && w[0] > 0), name).toBe(true);
      expect(Math.max(...m.bones.flat()), name).toBeLessThan(motions.bones);
      const { size: box, low } = PEOPLE_BOX;
      expect(m.v.every(v => v.every((x, k) => x >= low[k] - 1e-6 && x <= low[k] + box + 1e-6)), name).toBe(true);
    }
  });
});

describe("what they do, recorded from people", () => {
  it("gives each one the gestures of their part", () => {
    expect(motions.bones).toBe(BONES.length);
    for (const who of [...PUBLIC, ...WORKERS]) expect(Object.keys(motions.people[who].moves), who).toEqual(["calm", "cheer"]);
    for (const { who, clips } of START_STAFF) for (const name of Object.values(clips)) expect(motions.people[who].moves[name], `${who} ${name}`).toBeDefined();
    expect(motions.people.physio.moves.walk.stride).toBeGreaterThan(1);
  });

  it("plays in loops without a jump, the first image again at the end", () => {
    for (const { who, name, move } of gestures) {
      const label = `${who} ${name}`, last = move.first + move.rows;
      expect(move.rows, label).toBeGreaterThan(name === "wave" ? 6 : 14);
      expect(last, label).toBeLessThan(motions.rows);
      for (let b = 0; b < BONES.length; b++) {
        const [p, q] = [turnOf(move.first, b), turnOf(last, b)], dot = Math.abs(p.reduce((s, x, k) => s + x * q[k], 0)) / Math.hypot(...p) / Math.hypot(...q);
        expect(dot, `${label} ${BONES[b]}`).toBeGreaterThan(.99999);
        expect(apart(jointOf(move.first, b), jointOf(last, b)), `${label} ${BONES[b]}`).toBeLessThan(.0005);
      }
      // Between two images (a fifteenth of a second) nobody crosses the picture.
      const steps = each(move).slice(1).map(row => apart(jointOf(row, 0), jointOf(row - 1, 0)));
      expect(Math.max(...steps), label).toBeLessThan(.16);
    }
  });

  // The shader puts forearms, hands, shins and feet at the end of the limb, so
  // that they stay joined while one gesture gives way to another. That holds
  // only if the joints recorded are those of the limb.
  it("keeps the bones of a limb joined, whatever the image", () => {
    for (const { who, name, move, rest } of gestures) for (const s of ["L", "R"])
      for (const [a, b] of [["UpperArm", "Forearm"], ["Forearm", "Hand"], ["Thigh", "Calf"], ["Calf", "Foot"], ["Foot", "Toe0"]].map(pair => pair.map(n => bone(`${s} ${n}`)))) {
        const arm = less(jointOf(rest, b), jointOf(rest, a));
        for (const row of each(move)) {
          const end = turned(turnOf(row, a), arm), at = jointOf(row, a);
          expect(apart([at[0] + end[0], at[1] + end[1], at[2] + end[2]], jointOf(row, b)), `${who} ${name} ${BONES[b]}`).toBeLessThan(.02);
        }
      }
  });

  /** Lowest corner of somebody in one image. */
  const lowest = (who: string, row: number, rest: number) => {
    const m = file.get(`${who}_2`)!;
    let low = Infinity;
    for (let i = 0; i < m.v.length; i++) { const b = m.bones[i][0]; low = Math.min(low, turned(turnOf(row, b), less(m.v[i], jointOf(rest, b)))[1] + jointOf(row, b)[1]); }
    return low;
  };
  it("stands on the snow: nobody floats, nobody sinks", () => {
    for (const { who, name, move, rest } of gestures) {
      const low = each(move).map(row => lowest(who, row, rest));
      expect(Math.abs(middle(low)), `${who} ${name}`).toBeLessThan(.05);
      expect(Math.min(...low), `${who} ${name}`).toBeGreaterThan(-.09);
    }
  });

  it("keeps the hands out of the body, whatever the gesture", () => {
    for (const { who, name, move, rest } of gestures) for (const s of ["L", "R"]) {
      // The skin of all the rest of the body, against the corners of this glove.
      const m = file.get(`${who}_2`)!, held = m.bones.map(b => b[0]), own = [bone(`${s} Forearm`), bone(`${s} Hand`)], skin: number[] = [];
      for (let k = 0; k < m.f.length; k += 3) if ([0, 1, 2].every(i => !own.includes(held[m.f[k + i]]))) skin.push(m.f[k], m.f[k + 1], m.f[k + 2]);
      const glove = held.flatMap((b, i) => b === own[1] ? [i] : []);
      let most = 0, least = 1;
      for (const row of each(move).filter((_, k) => k % 3 === 0)) {
        const at = m.v.map((v, i) => {
          const out = [0, 0, 0], all = m.weights[i].reduce((sum, w) => sum + w, 0);
          m.bones[i].forEach((b, k) => { const w = m.weights[i][k] / all, p = turned(turnOf(row, b), less(v, jointOf(rest, b))), o = jointOf(row, b); if (w) for (const j of [0, 1, 2]) out[j] += w * (p[j] + o[j]); });
          return out;
        });
        most = Math.max(most, glove.filter(i => around(at[i], at, skin) > .5).length / glove.length);
        least = Math.min(least, around([...jointOf(row, bone("Spine"))], at, skin));
      }
      // The belly is inside for sure: the measure sees it.
      expect(least, `${who} ${name}: belly`).toBeGreaterThan(.55);
      // A hand may rest on the hip or hold a telephone; the camera operator's had 77 % of it in the camera.
      expect(most, `${who} ${name}: ${s} hand`).toBeLessThan(.2);
    }
  });

  const hands = (who: string, name: string) => each(motions.people[who].moves[name]).map(row => ({ left: jointOf(row, bone("L Hand")), right: jointOf(row, bone("R Hand")), neck: jointOf(row, bone("Neck")), belly: jointOf(row, bone("Spine")) }));
  it("cheers with the arms: raised, waved or clapped", () => {
    for (const who of ["arms", "fists", "wave", "boy"]) expect(Math.max(...hands(who, "cheer").map(h => Math.max(h.left[1], h.right[1]) - h.neck[1])), who).toBeGreaterThan(0);
    // The girl shakes both fists in front of her chest.
    const girl = hands("girl", "cheer").map(h => Math.min(h.left[1], h.right[1]) - h.neck[1]);
    expect(Math.max(...girl)).toBeGreaterThan(-.15);
    expect(Math.max(...girl) - Math.min(...girl)).toBeGreaterThan(.3);
    for (const who of ["clap", "elder"]) {
      const gap = hands(who, "cheer").map(h => apart(h.left, h.right));
      expect(Math.min(...gap), who).toBeLessThan(.24);
      expect(Math.max(...gap) - Math.min(...gap), who).toBeGreaterThan(.05);
    }
  });
  // Was asked of the postures written by hand (startStaffPose): an arm raised
  // before the start, while the starter goes on listening to the radio.
  it("lets the coach encourage and signal with a raised arm, the starter hold the radio to the ear", () => {
    for (const name of ["cheer", "wave"]) expect(Math.max(...hands("coach", name).map(h => Math.max(h.left[1], h.right[1]) - h.neck[1])), name).toBeGreaterThan(-.02);
    expect(Math.max(...hands("coach", "idle").map(h => Math.max(h.left[1], h.right[1]) - h.belly[1]))).toBeLessThan(.12);
    const held = each(motions.people.starter.moves.radio).map(row => Math.min(...["L Hand", "R Hand"].map(b => apart(jointOf(row, bone(b)), jointOf(row, bone("Head"))))));
    expect(Math.max(...held)).toBeLessThan(.32);
  });
});

describe("how they are drawn", () => {
  it("says the same to WebGL and to WebGPU", () => {
    const words = (s: string) => new Set(s.match(/\d+\.\d+|(?:people|vPeople|instance_)\w+/g)!.filter(w => !/Sampler$|^people(Mod|Place)$/.test(w)));
    for (const { glsl, wgsl } of Object.values(PEOPLE_CHUNKS)) expect(words(wgsl)).toEqual(words(glsl));
  });

  it("dyes the clothes: a colour comes back as it was, within what the eye sees", () => {
    for (const hex of ["#1b4b8c", "#e2ad1c", "#17191d", "#ffffff", "#000000"]) {
      const c = packed(hex), n = parseInt(hex.slice(1), 16);
      expect(Number.isInteger(c) && c < 2 ** 24).toBe(true);
      [[c >> 16, n >> 16], [(c >> 8) & 255, (n >> 8) & 255], [c & 255, n & 255]].forEach(([kept, asked]) => {
        expect(Math.abs((kept / 255) ** (2 / 2.2) - asked / 255)).toBeLessThan(.012);
      });
    }
  });

  const place = (x: number, z: number, yaw = 0): Place => ({ x, y: 0, z, yaw });
  it("goes from one gesture to the next without a jump", () => {
    const { moves } = motions.people.coach, p = new Person("coach", moves, place(0, 0), {}, .3, motions.fps);
    const now = () => ({ first: p.data[4], second: p.data[7], share: p.data[10] });
    expect(now()).toMatchObject({ first: moves.idle.first, share: 0 });
    expect(p.play("cheer", 2)).toBe(true);
    expect(p.play("cheer", 2.1)).toBe(false);
    let before = 0;
    for (let t = 2; t < 2.42; t += 1 / 60) { expect(p.update(t)).toBe(true); const { first, second, share } = now(); expect([first, second]).toEqual([moves.idle.first, moves.cheer.first]); expect(share).toBeGreaterThanOrEqual(before); expect(share - before).toBeLessThan(.08); before = share; }
    p.update(2.43);
    expect(now()).toMatchObject({ first: moves.cheer.first, share: 0 });
    expect(p.update(2.5)).toBe(false);
    // The gesture starts at its first image, when it is asked for.
    expect((2 * motions.fps + p.data[6] + moves.cheer.rows * 9) % moves.cheer.rows).toBeCloseTo(0, 3);
  });

  /** People on a screen that shows nothing. */
  function draw(folk: readonly Standing[], quality: "low" | "high") {
    const app = nullApp(), meshes = new Map<string, pc.Mesh>();
    for (const [name, m] of file) { const mesh = new pc.Mesh(app.graphicsDevice); mesh.setPositions(m.v.flat()); mesh.setIndices(m.f); mesh.update(); meshes.set(name, mesh); }
    const sheet = () => { const m = new pc.StandardMaterial(); m.aoMap = new pc.Texture(app.graphicsDevice, { width: 1, height: 1 }); return m; };
    const people = new People(app, quality, { meshes, public: sheet(), staff: sheet(), motions });
    for (const { who, place, manner, seed } of folk) people.add(who, place, manner, seed);
    people.build();
    const drawn = () => people.root.render!.meshInstances.filter(m => m.visible).flatMap(m => {
      const d = new Float32Array((m.instancingData as unknown as { vertexBuffer: { storage: ArrayBuffer } }).vertexBuffer.storage), box = m.aabb;
      return Array.from({ length: m.instancingCount }, (_, k) => ({ x: d[k * 16], y: d[k * 16 + 1], z: d[k * 16 + 2], mesh: [...meshes].find(([, mesh]) => mesh === m.mesh)![0], inside: box.containsPoint(new pc.Vec3(d[k * 16], d[k * 16 + 1] + 1, d[k * 16 + 2])) }));
    });
    return { app, people, drawn };
  }
  it("draws everybody in the picture once, in as much detail as their distance asks", () => {
    const folk = CAST.flatMap((who, i) => Array.from({ length: 12 }, (_, k): Standing => ({ who, place: place(-30 + i * 3.3, 3 + k * k * 3), manner: { clothes: { jacket: "#1c3a66", trousers: "#17191d", hat: "#c22f2f" } }, seed: k / 12 })));
    for (const quality of ["low", "high"] as const) {
      const { app, people, drawn } = draw(folk, quality), [full, light, small, all] = PEOPLE_RANGE[quality], eye = new pc.Vec3(0, 1.7, 0);
      people.select(eye, new pc.Vec3(0, 0, 1), .8);
      const seen = drawn(), key = (p: { x: number; z: number }) => `${p.x.toFixed(2)} ${p.z.toFixed(2)}`;
      expect(new Set(seen.map(key)).size).toBe(seen.length);
      expect(seen.every(p => p.inside)).toBe(true);
      const at = new Map(seen.map(p => [key(p), p.mesh]));
      for (const { who, place: { x, z } } of folk) {
        const away = Math.hypot(x, z, .7), wide = Math.abs(Math.atan2(x, z)), mesh = at.get(key({ x: Math.fround(x), z }));
        if (away > all) expect(mesh, `${who} ${x} ${z}`).toBeUndefined();
        else if (wide < .75) expect(mesh, `${who} ${x} ${z}`).toBe(`${who}_${away < Math.max(full, who in UNIFORM && !(WORKERS as readonly string[]).includes(who) ? 9 : 0) ? 0 : away < light ? 1 : away < small ? 2 : 3}`);
      }
      // Turned round, nobody is left but those whose shadow may fall in the picture.
      people.select(eye, new pc.Vec3(0, 0, -1), .8);
      expect(drawn().every(p => p.z < 9)).toBe(true);
      people.destroy(); app.destroy();
    }
  });

  const ids: Discipline[] = ["SL", "GS", "SG", "DH"], around = new Map<Discipline, { course: Course; finish: Standing[]; piste: Standing[] }>();
  /** What is asked of the ground, read while each course is the one in use. */
  const ground = new Map<Discipline, Record<string, number>>();
  beforeAll(async () => {
    for (const id of ids) {
      const course = await loadCourse(id), compound = finishCompound(course), finish = finishPublic(course, compound, "high"), piste = pistePeople(course);
      const trees = plantForest(course, "high", piste.map(p => p.place)), height = (p: Place, dx: number, dz: number) => terrainHeight(p.x + dx, p.z + dz, course);
      const net = piste.map(({ place: p }) => { const off = p.x - courseCenterX(p.z, course); return Math.abs(off) - courseNetX(p.z, Math.sign(off), course); });
      const low = finish.filter(({ place: p }) => p.y < height(p, 0, 0) + .3), snow = [...low, ...piste];
      ground.set(id, {
        onPiste: piste.filter(({ place: p }) => courseEdgeDistance(p.x, p.z, course) < .5).length, nearestNet: Math.min(...net), farthestNet: Math.max(...net),
        onFinish: low.filter(({ place: p }) => { const u = p.x - compound.line.x; return Math.abs(u) < compound.lane(p.z - compound.line.z, Math.sign(u)) + .6; }).length,
        steepest: Math.max(...piste.map(({ place: p }) => Math.hypot(height(p, .4, 0) - height(p, -.4, 0), height(p, 0, .4) - height(p, 0, -.4)) / .8)),
        // Boots 14 cm around the middle of the feet: the lowest point of the snow under them.
        highest: Math.max(...snow.map(({ place: p }) => p.y - Math.min(...[0, 1, 2, 3, 4, 5, 6, 7].map(k => height(p, .13 * Math.cos(k * Math.PI / 4), .13 * Math.sin(k * Math.PI / 4)))))),
        deepest: Math.max(...snow.map(({ place: p }) => height(p, 0, 0) - p.y)),
        // Metres between somebody and the longest branches of a tree.
        branches: Math.min(...piste.map(({ place: p }) => trees.reduce((d, t) => {
          const look = LOOKS[lookOf(t.kind, t.seed).look];
          return Math.min(d, Math.hypot(t.x - p.x, t.z - p.z) - look.radius * t.height / look.height);
        }, 99))),
        cleared: plantForest(course, "high").length - trees.length,
      });
      around.set(id, { course, finish, piste });
    }
  }, 120000);

  it("puts nobody on the piste, in a net, in a tree nor on a cliff", () => {
    for (const id of ids) {
      const at = ground.get(id)!;
      expect(at.onPiste, id).toBe(0);
      expect(at.onFinish, id).toBe(0);
      expect(at.nearestNet, id).toBeGreaterThan(.8);
      expect(at.farthestNet, id).toBeLessThan(3);
      expect(at.steepest, id).toBeLessThan(.76);
      expect(at.branches, id).toBeGreaterThan(.49);
      // A few trees at most make room for them.
      expect(at.cleared, id).toBeLessThan(60);
      for (const { place: p } of around.get(id)!.piste) expect(Math.abs(p.z - Math.round(p.z / 24) * 24), `${id}: behind a post of the nets`).toBeGreaterThan(.69);
    }
  });
  it("digs their boots into the slope, no heel in the air", () => {
    for (const id of ids) {
      expect(ground.get(id)!.highest, id).toBeLessThan(.02);
      expect(ground.get(id)!.deepest, id).toBeLessThan(.11);
    }
  });
  it("waves no white nor grey flag: it has the colours of the jacket and hat of its bearer", () => {
    for (const id of ids) {
      const { finish, piste } = around.get(id)!, all = [...finish, ...piste], flags = all.filter(p => p.who === "flag");
      expect(flags.length, id).toBeGreaterThan(30);
      for (const { manner } of flags) expect(vivid(manner.clothes!.jacket) && vivid(manner.clothes!.hat), `${id}: ${manner.clothes!.jacket} ${manner.clothes!.hat}`).toBe(true);
      expect(all.filter(p => p.who !== "flag" && p.manner.clothes && !vivid(p.manner.clothes.jacket)).length, id).toBeGreaterThan(100);
    }
  });
  it("leaves room between people, and never puts the same one side by side", () => {
    for (const id of ids) {
      const { course, finish, piste } = around.get(id)!, all = [...finish, ...piste];
      expect(finish.length, id).toBeGreaterThan(700);
      expect(piste.filter(p => p.who === "judge").length, id).toBeGreaterThan(course.gates.length * .42);
      for (let i = 1; i < finish.length; i++) if (apart(Object.values(finish[i].place), Object.values(finish[i - 1].place)) < .8) expect(finish[i].who, id).not.toBe(finish[i - 1].who);
      let closest = 9;
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
        const a = all[i].place, b = all[j].place;
        if (Math.abs(a.y - b.y) < STAND.rowRise * .8) closest = Math.min(closest, Math.hypot(a.x - b.x, a.z - b.z));
      }
      expect(closest, id).toBeGreaterThan(.42);
    }
  });
  it("stays within the triangles of a picture, from the slope as in front of the stands", () => {
    const { course, finish, piste } = around.get("SG")!, { app, people } = draw([...finish, ...piste], "high"), c = finishCompound(course);
    let most = 0;
    for (const [z, back] of [[course.length - 160, 0], [course.length - 60, 0], [course.length + 5, 0], [course.length + 20, 1]]) {
      people.select(new pc.Vec3(c.line.x, terrainHeight(c.line.x, z, course) + 2, z), new pc.Vec3(back ? c.standSide : 0, 0, back ? .2 : 1), .8);
      most = Math.max(most, people.detail.triangles);
    }
    expect(most).toBeGreaterThan(20000);
    expect(most).toBeLessThan(900000);
    people.destroy(); app.destroy();
  });
});
