import * as pc from "playcanvas";

/**
 * Second camera for the measured Dolomites beyond the 5 m LiDAR rectangle.
 *
 * The regional relief reaches 25 km from the course. Drawing it with the race
 * camera (near plane 8 cm) would leave ~300 m of depth precision at 20 km and
 * make distant ridges flicker. This camera renders only the far layer first,
 * with near/far planes of 150 m / 50 km, then the race camera clears depth
 * and draws the LiDAR terrain and race objects on top. Every ray from a camera
 * inside the LiDAR rectangle meets LiDAR terrain before regional terrain, so
 * the draw order is also the visibility order.
 *
 * The far layer has its own shadowless sun so that the cascaded shadow maps
 * are only rendered once, for the race camera.
 */
export const FAR_RELIEF_LAYER_NAME = "Cortina far relief";

export class FarRelief {
  readonly layer: pc.Layer;
  readonly camera: pc.Entity;
  readonly sun: pc.Entity;
  private enabled = false;
  private readonly sync = () => {
    const main = this.main.camera!, far = this.camera.camera!;
    far.fov = main.fov;
    far.horizontalFov = main.horizontalFov;
    far.aspectRatioMode = main.aspectRatioMode;
    far.aspectRatio = main.aspectRatio;
    far.rect = main.rect;
    far.clearColor = main.clearColor;
    const light = this.mainSun.light!, farLight = this.sun.light!;
    farLight.intensity = light.intensity;
    farLight.color = light.color;
  };

  constructor(private readonly app: pc.Application, private readonly main: pc.Entity,
    private readonly mainSun: pc.Entity) {
    this.layer = new pc.Layer({ name: FAR_RELIEF_LAYER_NAME });
    // Mountains from near to far, then the sky where none was drawn.
    this.layer.opaqueSortMode = pc.SORTMODE_FRONT2BACK;
    const layers = app.scene.layers;
    layers.insert(this.layer, Math.max(0, layers.layerList.indexOf(layers.getLayerById(pc.LAYERID_WORLD)!)));
    // Race camera keeps every default layer except the far relief.
    main.camera!.layers = main.camera!.layers.filter(id => id !== this.layer.id);

    this.camera = new pc.Entity("Far relief camera");
    this.camera.addComponent("camera", {
      layers: [this.layer.id],
      priority: main.camera!.priority - 1,
      nearClip: 150,
      farClip: 50000,
      clearColorBuffer: true,
      clearDepthBuffer: true,
      fov: main.camera!.fov,
    });
    this.camera.camera!.toneMapping = main.camera!.toneMapping;
    this.camera.camera!.gammaCorrection = main.camera!.gammaCorrection;
    this.camera.enabled = false;
    main.addChild(this.camera);

    const light = mainSun.light!;
    this.sun = new pc.Entity("Far relief sun");
    this.sun.addComponent("light", {
      type: "directional", color: light.color.clone(), intensity: light.intensity,
      castShadows: false, layers: [this.layer.id],
    });
    mainSun.addChild(this.sun);
    app.on("prerender", this.sync);
  }

  /** Moves the sky dome to the far layer, behind every mountain. */
  addSky(sky: pc.Entity) {
    sky.render!.layers = [this.layer.id];
    for (const instance of sky.render!.meshInstances) instance.drawBucket = 255;
  }
  /** Only the measured Cortina world has far relief; other courses keep one camera. */
  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    this.camera.enabled = enabled;
    this.main.camera!.clearColorBuffer = !enabled;
  }
  get active() { return this.enabled; }
  destroy() {
    this.app.off("prerender", this.sync);
    this.camera.destroy();
    this.sun.destroy();
    this.app.scene.layers.remove(this.layer);
  }
}

let current: FarRelief | null = null;
export const activeFarRelief = () => current;
export function installFarRelief(app: pc.Application, main: pc.Entity, sun: pc.Entity) {
  current?.destroy();
  current = new FarRelief(app, main, sun);
  return current;
}
