import * as pc from "playcanvas";
import type { Quality } from "../game/types";
import { addRealSkiWinterUniform } from "./winter-rig-outfit";
import type { CardBatch } from "./conifer-cards";

/**
 * Animated people for the stands and the side of the piste.
 *
 * The rigged human of the start house (Microsoft Rocketbox, MIT) is dressed
 * in several winter outfits, posed with its own motion capture and drawn
 * once into an atlas. Each spectator is then one card: hundreds of people
 * cost a few draw calls, and moving along the atlas columns plays the clip.
 * Good from about 8 m away; the staff in the start house stay in 3D.
 */
interface Look { jacket: string; trousers: string; hat: string; scale: number; yaw: number; flag?: readonly [string, string, string] }
export const LOOKS: readonly Look[] = [
  { jacket: "#1f3f63", trousers: "#1b1f26", hat: "#b9322f", scale: 1.0, yaw: 0, flag: ["#1f8a4c", "#f2f2ee", "#c8303a"] },
  { jacket: "#a92f2b", trousers: "#22262c", hat: "#e8e4da", scale: .93, yaw: 18 },
  { jacket: "#d8d3c6", trousers: "#2b3440", hat: "#2c3e57", scale: .91, yaw: -14 },
  { jacket: "#2f5a45", trousers: "#20242a", hat: "#d9a63a", scale: 1.02, yaw: 10, flag: ["#c8303a", "#f2f2ee", "#c8303a"] },
  { jacket: "#33373d", trousers: "#15181c", hat: "#5b6470", scale: 1.04, yaw: -22 },
  { jacket: "#c98a2b", trousers: "#2a3a55", hat: "#1f2a38", scale: .95, yaw: 24 },
  { jacket: "#6b3f63", trousers: "#1d2026", hat: "#c9c3d6", scale: .90, yaw: -6 },
  { jacket: "#2e7c93", trousers: "#e3e1da", hat: "#22303c", scale: .97, yaw: 14 },
];
/** Atlas columns: a slow idle, then one loop of the cheer. */
export const IDLE_FRAMES = 4, CHEER_FRAMES = 8, COLUMNS = IDLE_FRAMES + CHEER_FRAMES;
/** Metres covered by one cell. The feet stand FOOT_M above its lower edge. */
export const CELL_WIDTH_M = 1.25, CELL_HEIGHT_M = 2.5, FOOT_M = .08;

export interface PeopleAtlas { texture: pc.Texture; destroy(): void }

/** Column for a time, in seconds. `offset` keeps neighbours out of step. */
export function peopleColumn(time: number, cheering: boolean, offset = 0) {
  const t = Math.max(0, time) + offset;
  return cheering
    ? IDLE_FRAMES + Math.floor(t * 7) % CHEER_FRAMES
    // Idle goes back and forth: 0 1 2 3 2 1
    : [0, 1, 2, 3, 2, 1][Math.floor(t * 1.6) % 6];
}

const recolour = (material: pc.StandardMaterial, hex: string, owned: pc.StandardMaterial[]) => {
  const m = material.clone();
  m.diffuseMap = null; m.emissiveMap = null; m.normalMap = null; m.opacityMap = null;
  m.glossMap = null; m.specularMap = null; m.metalnessMap = null; m.aoMap = null;
  m.diffuse.fromString(hex); m.specular.set(0, 0, 0); m.useSkybox = false;
  m.useMetalness = false; m.gloss = 0; m.cull = pc.CULLFACE_NONE;
  m.update();
  owned.push(m);
  return m;
};

const baked = new WeakMap<pc.Application, { atlas: PeopleAtlas; key: string }>();
/** The atlas is drawn once per page and kept across courses. */
export function peopleAtlas(app: pc.Application, human: pc.Asset | null, quality: Quality): PeopleAtlas | null {
  const key = quality === "low" || quality === "medium" ? "small" : "large", known = baked.get(app);
  if (known?.key === key) return known.atlas;
  const atlas = bakePeopleAtlas(app, human, quality);
  if (!atlas) return null;
  known?.atlas.destroy();
  baked.set(app, { atlas, key });
  return atlas;
}
/** Draws the atlas in the next rendered frame. Null without the human model. */
export function bakePeopleAtlas(app: pc.Application, human: pc.Asset | null, quality: Quality): PeopleAtlas | null {
  const resource = human?.resource as pc.ContainerResource | undefined;
  const track = (name: string) => resource?.animations?.find(a => a.resource?.name === name)?.resource as pc.AnimTrack | undefined;
  const idle = track("Idle"), cheer = track("Cheer"), wave = track("Wave") ?? cheer;
  if (!resource || !idle || !cheer || !wave) return null;

  const cell = quality === "low" || quality === "medium" ? 64 : 112;
  const texture = new pc.Texture(app.graphicsDevice, {
    name: "People atlas (drawn from the staff model)", width: cell * COLUMNS, height: cell * 2 * LOOKS.length,
    format: pc.PIXELFORMAT_RGBA8, mipmaps: true, anisotropy: 4,
    minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR,
    addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_CLAMP_TO_EDGE,
  });
  const target = new pc.RenderTarget({ name: "People atlas", colorBuffer: texture, depth: true, samples: 4, origin: pc.RENDERTARGET_ORIGIN_TOP });
  const layer = new pc.Layer({ name: "People atlas" });
  app.scene.layers.push(layer);
  const studio = new pc.Entity("People atlas studio"), owned: pc.StandardMaterial[] = [];
  // Far below the mountain: nothing else is there, whatever the layers.
  studio.setPosition(0, -9000, 0);
  app.root.addChild(studio);

  LOOKS.forEach((look, row) => {
    for (let column = 0; column < COLUMNS; column++) {
      const person = new pc.Entity("Atlas person");
      studio.addChild(person);
      const rig = resource.instantiateRenderEntity();
      person.addChild(rig);
      person.syncHierarchy();
      for (const part of ["Outfit_formal", "Outfit_original", "Skin_formal", "Skin_original", "Top_shirt", "Top_tee", "Skin_shirt", "Skin_tee", "Trousers", "Shoes"]) {
        const entity = rig.findByName(part) as pc.Entity | null;
        if (!entity) continue;
        entity.enabled = part === "Top_tee" || part === "Skin_tee" || part === "Trousers" || part === "Shoes";
        const hex = part === "Trousers" ? look.trousers : part === "Shoes" ? "#17191d" : look.jacket;
        if (entity.enabled) for (const render of entity.findComponents("render") as pc.RenderComponent[])
          for (const mesh of render.meshInstances) mesh.material = recolour(mesh.material as pc.StandardMaterial, hex, owned);
      }
      const winter = addRealSkiWinterUniform(app, rig, "coach", row);
      for (const m of winter.materials) {
        if (/ski jacket/.test(m.name)) m.diffuse.fromString(look.jacket);
        else if (/ribbed knit cap/.test(m.name)) m.diffuse.fromString(look.hat);
        else if (/zipper/.test(m.name)) m.diffuse.set(.12, .13, .15);
        m.useMetalness = false; m.specular.set(0, 0, 0); m.gloss = 0; m.useSkybox = false;
        m.update(); owned.push(m);
      }
      // Pose after dressing: the outfit follows the bones.
      rig.addComponent("anim", { activate: true });
      const cheering = column >= IDLE_FRAMES, clip = !cheering ? idle : row % 3 === 2 ? wave : cheer;
      rig.anim!.assignAnimation("Clip", clip);
      const motion = rig.anim!.baseLayer!;
      motion.play("Clip"); motion.pause();
      motion.activeStateCurrentTime = cheering
        ? clip.duration * (column - IDLE_FRAMES + row * .37) / CHEER_FRAMES % clip.duration
        : clip.duration * (column / 7 + row * .11) % clip.duration;
      // Clips move the hips: keep the person in the middle of the cell.
      const hips = rig.findByName("mixamorig:Hips");
      if (hips) { const p = hips.getLocalPosition(); hips.setLocalPosition(0, p.y, 0); }
      // A small tricolour on a stick, held in the raised hand.
      const hand = look.flag && cheering ? rig.findByName("mixamorig:RightHand") as pc.Entity | null : null;
      if (hand) {
        person.syncHierarchy();
        const at = person.getWorldTransform().clone().invert().transformPoint(hand.getPosition());
        const sway = .10 * Math.sin(column * 1.57 + row);
        const prop = (hex: string, x: number, y: number, w: number, h: number) => {
          const m = new pc.StandardMaterial();
          m.diffuse.fromString(hex); m.useSkybox = false; m.gloss = 0; m.specular.set(0, 0, 0); m.update(); owned.push(m);
          const e = new pc.Entity("Hand flag");
          e.addComponent("render", { type: "box", material: m });
          e.setLocalPosition(at.x + x + sway * (y > .3 ? 1 : .4), at.y + y, at.z + .06);
          e.setLocalScale(w, h, .012);
          person.addChild(e);
        };
        prop("#cfc6b0", 0, .2, .014, .56);
        look.flag!.forEach((hex, k) => prop(hex, .055 + k * .1, .38, .1, .2));
      }
      person.setLocalPosition((column + .5) * CELL_WIDTH_M, -(row + 1) * CELL_HEIGHT_M + FOOT_M, 0);
      person.setLocalEulerAngles(0, look.yaw, 0);
      person.setLocalScale(look.scale * (row % 2 ? .97 : 1.05), look.scale, look.scale);
      for (const render of person.findComponents("render") as pc.RenderComponent[]) {
        render.layers = [layer.id]; render.castShadows = false; render.receiveShadows = false;
        for (const mesh of render.meshInstances) mesh.cull = false;
      }
    }
  });
  // Soft, even light: the scene lights the cards again.
  for (const [pitch, yaw, intensity] of [[35, 25, 1.25], [20, -70, .7], [-20, 160, .35]] as const) {
    const light = new pc.Entity("Atlas light");
    light.addComponent("light", { type: "directional", intensity, layers: [layer.id], castShadows: false });
    light.setLocalEulerAngles(90 - pitch, yaw, 0);
    studio.addChild(light);
  }
  const width = COLUMNS * CELL_WIDTH_M, height = LOOKS.length * CELL_HEIGHT_M;
  const camera = new pc.Entity("Atlas camera");
  camera.addComponent("camera", {
    projection: pc.PROJECTION_ORTHOGRAPHIC, orthoHeight: height / 2, aspectRatio: width / height,
    aspectRatioMode: pc.ASPECT_MANUAL, nearClip: .1, farClip: 40, priority: -10,
    clearColor: new pc.Color(.33, .34, .36, 0), renderTarget: target, layers: [layer.id],
  });
  camera.camera!.toneMapping = pc.TONEMAP_NONE;
  camera.camera!.gammaCorrection = pc.GAMMA_SRGB;
  camera.setLocalPosition(width / 2, -height / 2, 12);
  studio.addChild(camera);

  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    app.off("postrender", finish);
    studio.destroy();
    app.scene.layers.remove(layer);
    target.destroy();
    for (const m of owned) m.destroy();
  };
  app.once("postrender", finish);
  return { texture, destroy() { finish(); texture.destroy(); } };
}

/** One person: a card facing `yaw` (radians, 0 = towards +z). */
export function appendPerson(batch: CardBatch, x: number, y: number, z: number, yaw: number, look: number,
  tint: readonly [number, number, number] = [1, 1, 1]) {
  const ax = Math.cos(yaw), az = -Math.sin(yaw), base = batch.p.length / 3, half = CELL_WIDTH_M / 2;
  const nx = Math.sin(yaw), nz = Math.cos(yaw), row = ((look % LOOKS.length) + LOOKS.length) % LOOKS.length;
  for (const [s, t] of [[-1, 0], [1, 0], [-1, 1], [1, 1]] as const) {
    batch.p.push(x + ax * s * half, y - FOOT_M + t * CELL_HEIGHT_M, z + az * s * half);
    // Lit mostly from the sky: a flat card would go black against the sun.
    const l = Math.hypot(.32, .92, .16);
    batch.n.push((nx * .32 + ax * s * .16) / l, .92 / l, (nz * .32 + az * s * .16) / l);
    batch.uv.push(s < 0 ? 0 : 1 / COLUMNS, (row + 1 - t) / LOOKS.length);
    batch.c.push(...tint, 1);
  }
  batch.i.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
}

/** Card material. Each group of people has its own, to play its own frame. */
export function peopleMaterial(atlas: PeopleAtlas, name: string) {
  const m = new pc.StandardMaterial();
  m.name = name;
  m.diffuseMap = atlas.texture;
  m.opacityMap = atlas.texture; m.opacityMapChannel = "a"; m.alphaTest = .4;
  m.diffuseVertexColor = true;
  m.useMetalness = false; m.specular.set(0, 0, 0); m.gloss = 0;
  m.cull = pc.CULLFACE_NONE;
  m.update();
  return m;
}
export function showPeopleColumn(m: pc.StandardMaterial, column: number) {
  if (m.diffuseMapOffset.x === column / COLUMNS) return;
  m.diffuseMapOffset = new pc.Vec2(column / COLUMNS, 0);
  m.opacityMapOffset = m.diffuseMapOffset;
  m.update();
}
