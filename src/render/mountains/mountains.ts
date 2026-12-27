import * as pc from "playcanvas";
import type { Quality, Weather } from "../../game/types";
import type { VenetoTerrain } from "../../game/veneto-terrain";
import { readRelief, readHouses, readTrees, type MountainsFile } from "./relief";
import { shadeMountains } from "./shader";

export const MOUNTAINS_URL = "mountains/";
/** Texels of the picture around the horizon: with 8192, one is a pixel of a screen of 1080 lines. */
const TURN: Record<Quality, number> = { low: 4096, medium: 4096, high: 8192, ultra: 8192 };
type Kind = "sun" | "clouds";
/** The picture that goes with the weather; in a snowfall nothing is seen that far. */
const kindOf = (weather: Weather): Kind | null => weather === "clear" ? "sun" : weather === "overcast" ? "clouds" : null;

/** The mountains around a measured course: the relief of the official surveys, up to 25 km, that wears a picture
 * painted by Blender from high over the start (docs/MONTAGNES.md). Only one site is loaded at a time. */
export class Mountains {
  private readonly pictures = new Map<Kind, Promise<Blob>>();
  private texture: pc.Texture | null = null;
  private shown = "";

  constructor(private readonly app: pc.AppBase, private readonly base: string, readonly terrain: VenetoTerrain,
    readonly file: MountainsFile, private readonly relief: Uint8Array) {
    const f = file, set = (name: string, value: number[]) => app.graphicsDevice.scope.resolve(name).setValue(new Float32Array(value));
    const [x, z] = terrain.project(f.painter[0], f.painter[1]), rad = Math.PI / 180;
    // Under -fold degrees, the rows of the picture are twice as high.
    const lowest = f.low < -f.fold ? (f.low - f.fold) / 2 : f.low;
    set("mountainsEye", [x, f.painter[2] - f.base, z]);
    set("mountainsView", [...terrain.meta.direction, f.high * rad, f.fold * rad]);
    set("mountainsScale", [1 / ((f.high - lowest) * rad), 1]);
    this.show(null, 1);
  }

  /** Reads the files of the site; null where there are none, or when they do not come: the race can do without. */
  static async load(app: pc.AppBase, terrain: VenetoTerrain, weather: Weather, quality: Quality, base = import.meta.env.BASE_URL + MOUNTAINS_URL) {
    const get = async (end: string) => { const r = await fetch(`${base}${terrain.site}${end}`); if (!r.ok) throw new Error(`${r.status} ${r.url}`); return r; };
    try {
      const [file, relief] = await Promise.all([get(".json").then(r => r.json() as Promise<MountainsFile>), get(".bin").then(r => r.arrayBuffer())]);
      const mountains = new Mountains(app, base, terrain, file, new Uint8Array(relief));
      await mountains.paint(weather, quality);
      return mountains;
    } catch (error) {
      console.warn("Mountains unavailable, the course is drawn alone:", error);
      return null;
    }
  }

  /** Hangs the picture of that weather. Done at once when it is already there. */
  async paint(weather: Weather, quality: Quality) {
    const kind = kindOf(weather), { width, height } = this.file, turn = Math.min(TURN[quality], this.app.graphicsDevice.maxTextureSize >= width ? width : 4096);
    const wanted = `${kind}:${turn}`;
    if (!kind || this.shown === wanted) return;
    this.shown = wanted;
    let blob = this.pictures.get(kind);
    if (!blob) this.pictures.set(kind, blob = fetch(`${this.base}${this.file.site}-${kind}.webp`).then(r => { if (!r.ok) throw new Error(`${r.status} ${r.url}`); return r.blob(); }));
    const whole: ImageBitmapOptions = { premultiplyAlpha: "none", colorSpaceConversion: "none" };
    const picture = await createImageBitmap(await blob, turn === width ? whole :
      { ...whole, resizeWidth: turn, resizeHeight: Math.round(height * turn / width), resizeQuality: "high" });
    // Another weather was chosen in the meantime.
    if (this.shown === wanted) this.show(picture, this.file[kind]);
  }

  private show(picture: ImageBitmap | null, white: number) {
    const device = this.app.graphicsDevice, scope = device.scope, scale = scope.resolve("mountainsScale").value as Float32Array;
    this.texture?.destroy();
    this.texture = new pc.Texture(device, { name: "Mountains painted by Blender", width: picture?.width ?? 1, height: picture?.height ?? 1, format: pc.PIXELFORMAT_SRGBA8,
      mipmaps: true, anisotropy: 8, minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR, addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_CLAMP_TO_EDGE,
      ...(picture ? {} : { levels: [new Uint8Array([140, 150, 170, 255])] }) });
    if (picture) this.texture.setSource(picture);
    scope.resolve("mountainsMap").setValue(this.texture);
    scope.resolve("mountainsScale").setValue(new Float32Array([scale[0], white]));
  }

  /** The trees that stand on them, for the game to draw. */
  trees(share: number) { return readTrees(this.file, this.relief, share); }

  /** The houses near the course, that the painting leaves out. */
  houses() { return readHouses(this.file, this.relief); }

  /** The relief, for the camera of the far layer. */
  build(parent: pc.Entity, layer: pc.Layer, quality: Quality) {
    const material = new pc.StandardMaterial();
    material.name = "Mountains painted by Blender";
    // The light of the race is in the picture.
    material.diffuse = new pc.Color(0, 0, 0);
    material.useLighting = false;
    material.useSkybox = false;
    shadeMountains(material, "far");
    material.update();
    const meshInstances = readRelief(this.file, this.relief, this.terrain, quality !== "low").map(({ places, corners }) => {
      const mesh = new pc.Mesh(this.app.graphicsDevice);
      mesh.setPositions(places);
      mesh.setIndices(corners);
      mesh.update(pc.PRIMITIVE_TRIANGLES);
      return new pc.MeshInstance(mesh, material);
    });
    const entity = new pc.Entity("Measured mountains");
    entity.addComponent("render", { meshInstances, layers: [layer.id], castShadows: false, receiveShadows: false });
    parent.addChild(entity);
    return { entity, material };
  }

  destroy() {
    this.shown = "";
    this.texture?.destroy();
    this.texture = null;
  }
}
