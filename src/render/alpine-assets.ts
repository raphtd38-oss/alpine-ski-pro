import * as pc from "playcanvas";
import pack from "../../scripts/alpine-pack.json";
import type { RockPhoto } from "./terrain-shading";

/** Photographs of snow and rock (Poly Haven, CC0), read by the snow and rock
 * materials. They come with the repository: neither the build nor the game asks
 * another site for them (docs/ASSETS.md). A missing one never blocks a race. */
export class AlpineAssets {
  private textures = new Map<string, pc.Texture>();

  constructor(private readonly app: pc.Application) {}

  private async request(name: string, url: string): Promise<pc.Asset | null> {
    const asset = new pc.Asset(name, "texture", { url });
    return await new Promise((resolve) => {
      let finished = false;
      const done = (result: pc.Asset | null) => {
        if (finished) return;
        finished = true;
        if (!result) this.app.assets.remove(asset);
        resolve(result);
      };
      asset.ready(() => done(asset));
      asset.once("error", () => done(null));
      this.app.assets.add(asset);
      try { this.app.assets.load(asset); }
      catch { done(null); }
    });
  }

  async load() {
    await Promise.all(pack.textures.map(async (texture) => {
      const asset = await this.request("CC0 " + texture.key, import.meta.env.BASE_URL + "assets/alpine/" + texture.key + ".jpg");
      if (!asset?.resource) return;
      const map = asset.resource as pc.Texture;
      map.addressU = map.addressV = pc.ADDRESS_REPEAT;
      map.anisotropy = 8;
      this.textures.set(texture.key, map);
    }));
  }

  applySnowMaterial(material: pc.StandardMaterial): boolean {
    const albedo = this.textures.get("snow-diffuse");
    const normal = this.textures.get("snow-normal");
    const roughness = this.textures.get("snow-roughness");
    if (!albedo || !normal || !roughness) return false;
    material.diffuseMap = albedo;
    material.normalMap = normal;
    material.glossMap = roughness;
    material.glossMapChannel = "r";
    material.glossInvert = true; // Poly Haven image stores roughness, not gloss
    material.gloss = 1;
    material.bumpiness = 0.22;
    material.update();
    return true;
  }

  /** Shared photographed rock maps; ARM packs AO/Roughness/Metallic in RGB. */
  applyRockMaterial(material: pc.StandardMaterial): boolean {
    const albedo = this.textures.get("rock-diffuse");
    const normal = this.textures.get("rock-normal");
    const arm = this.textures.get("rock-arm");
    if (!albedo || !normal || !arm) return false;
    material.diffuse.set(1, 1, 1);
    material.diffuseMap = albedo;
    material.normalMap = normal;
    material.bumpiness = 0.65;
    material.aoMap = arm;
    material.aoMapUv = 0;
    material.aoMapChannel = "r";
    material.glossMap = arm;
    material.glossMapChannel = "g";
    material.glossInvert = true;
    material.gloss = 1;
    material.metalness = 0;
    material.update();
    return true;
  }

  /** Pixels of the photographed rock face, for the walls of the measured terrain. */
  rockPhoto(size: number): RockPhoto | null {
    const read = (key: string) => {
      const picture = this.textures.get(key)?.getSource() as CanvasImageSource | undefined;
      if (!picture) return null;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const context = canvas.getContext("2d", { willReadFrequently: true })!;
      context.drawImage(picture, 0, 0, size, size);
      return context.getImageData(0, 0, size, size).data;
    };
    const colour = read("rock-diffuse"), normal = read("rock-normal"), occlusion = read("rock-arm");
    return colour && normal && occlusion && { size, colour, normal, occlusion };
  }
}
