import { expect, test } from "@playwright/test";

/**
 * The terrain material replaces three engine chunks, once in GLSL and once in
 * WGSL. The game uses WebGPU wherever a real adapter exists, but the CI only
 * has software adapters, which play on WebGL2: without this test a WGSL
 * mistake would make the mountain disappear on players' machines only.
 */
const launchOptions = {
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader",
    "--enable-unsafe-webgpu", "--use-webgpu-adapter=swiftshader"],
};
test.use({ launchOptions });

for (const type of ["webgl2", "webgpu"] as const) {
  test(`terrain shader compiles on ${type}`, async ({ page, browser }) => {
    test.setTimeout(60_000);
    const problems: string[] = [];
    page.on("console", m => { if (/shader|wgsl|glsl/i.test(m.text()) && m.type() === "error") problems.push(m.text().slice(0, 800)); });
    await page.goto("/robots.txt");
    test.skip(type === "webgpu" && !(await page.evaluate(async () => !!(await (navigator as never as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu?.requestAdapter()))), "no WebGPU adapter in this browser");
    await page.setContent("<canvas id=c width=320 height=180></canvas>");
    const result = await page.evaluate(async (type) => {
      const w = window as never as Record<string, any>;
      const codes: string[] = [];
      if (type === "webgpu") {
        const create = w.GPUDevice.prototype.createShaderModule;
        w.GPUDevice.prototype.createShaderModule = function (descriptor: { code: string }) {
          codes.push(descriptor.code);
          return create.call(this, descriptor);
        };
      }
      const module = "/src/render/terrain-shading.ts", shadeModule = "/src/render/mountain-shade.ts";
      const source = await fetch(module).then(r => r.text());
      const pc = await import(/* @vite-ignore */ source.match(/from "(\/[^"]*playcanvas[^"]*)"/)![1]);
      const { applyTerrainShading, terrainTextures } = await import(/* @vite-ignore */ module);
      const canvas = document.querySelector("#c") as HTMLCanvasElement;
      const device = await pc.createGraphicsDevice(canvas, { deviceTypes: [type] });
      const options = new pc.AppOptions();
      options.graphicsDevice = device;
      options.componentSystems = [pc.RenderComponentSystem, pc.CameraComponentSystem, pc.LightComponentSystem];
      const app = new pc.AppBase(canvas);
      app.init(options);
      const maps = terrainTextures(device, 64, 1);
      // The shade of the trees on the ground, and what its edge turns into where the painted mountains stand.
      const shade = new pc.Texture(device, { width: 1, height: 1, format: pc.PIXELFORMAT_RGBA8, levels: [new Uint8Array([255, 255, 255, 255])] });
      for (const [name, value] of Object.entries({ mountainsMap: shade, mountainsEye: new Float32Array([0, 500, 0]), mountainsView: new Float32Array([0, 1, .3, .4]), mountainsScale: new Float32Array([.5, 1]) }))
        device.scope.resolve(name).setValue(value);
      // The shade of the mountains covers the left half of the scene, up to a height of two metres.
      const { fadeInShade, installMountainShade, MountainShade, setMountainShade } = await import(/* @vite-ignore */ shadeModule);
      installMountainShade(device);
      setMountainShade(device, new MountainShade({ contains: () => true, height: (x: number, z: number) => x < 0 && z > 40 ? 40 : -5 }, [[-60, -60], [60, 60]], { x: 0, z: 1, rise: .65 }), 1);
      // With the snow maps, amid the mountains (LiDAR piste), and without any map, alone.
      for (const mapped of [true, false]) {
        const mesh = new pc.Mesh(device), P = [-9, 0, 0, 9, 0, 0, -9, 9, -9, 9, 9, -9], N = [0, .7, .7, 0, .7, .7, 0, .7, .7, 0, .7, .7];
        const U = [0, 0, 1, 0, 0, 1, 1, 1], I = [0, 1, 2, 2, 1, 3];
        mesh.setPositions(P); mesh.setNormals(N); mesh.setUvs(0, U); mesh.setIndices(I);
        mesh.setColors([1, .8, 1, 0, 1, .5, .5, .4, 1, .4, 0, 0, .3, .9, 1, 0]);
        mesh.setVertexStream(pc.SEMANTIC_TANGENT, pc.calculateTangents(P, N, U, I), 4);
        mesh.update();
        const material = new pc.StandardMaterial();
        material.useMetalness = true;
        if (mapped) {
          for (const slot of ["diffuseMap", "diffuseDetailMap", "normalMap", "normalDetailMap", "glossMap"]) material[slot] = maps.rock;
          material.bumpiness = material.normalDetailMapBumpiness = .1; // the rock is no normal map here: keep it faint
        }
        applyTerrainShading(material, maps, { window: [-400, -400, 400, 400], way: [0, 1], shade, reach: 85, dark: mapped ? 1 : 0, painted: mapped });
        const entity = new pc.Entity();
        entity.addComponent("render", { meshInstances: [new pc.MeshInstance(mesh, material)] });
        entity.setLocalPosition(mapped ? -10 : 10, 0, 0);
        app.root.addChild(entity);
      }
      // What stands on the snow takes that shade by the light of the engine, and a painted relief by its opacity.
      const plain = new pc.StandardMaterial(), track = new pc.StandardMaterial();
      plain.update(); track.blendType = pc.BLEND_NORMAL; track.opacity = .5; fadeInShade(device, track, .4);
      for (const [k, material] of [plain, track].entries()) {
        const box = new pc.Entity(); box.addComponent("render", { meshInstances: [new pc.MeshInstance(pc.Mesh.fromGeometry(device, new pc.BoxGeometry()), material)] });
        box.setLocalPosition(4 * k - 2, 3, 6); app.root.addChild(box);
      }
      const sun = new pc.Entity(); sun.addComponent("light", { type: "directional" }); sun.setEulerAngles(40, 20, 0); app.root.addChild(sun);
      const camera = new pc.Entity(); camera.addComponent("camera", { clearColor: new pc.Color(0, 0, 0) });
      camera.setPosition(0, 6, 22); app.root.addChild(camera);
      app.start();
      for (let k = 0; k < 4; k++) await new Promise(r => requestAnimationFrame(r));
      let lit = 0;
      if (type === "webgl2") {
        const copy = document.createElement("canvas"); copy.width = 320; copy.height = 180;
        const context = copy.getContext("2d")!;
        // The drawing buffer is only readable until the end of the frame.
        await new Promise<void>(done => app.once("frameend", () => { context.drawImage(canvas, 0, 0, 320, 180); done(); }));
        const pixels = context.getImageData(0, 0, 320, 180).data;
        for (let k = 0; k < pixels.length; k += 4) if (pixels[k] > 25) lit++;
      }
      return { type: device.deviceType as string, lit, codes };
    }, type);
    expect(result.type).toBe(type);
    expect(problems).toEqual([]);
    if (type === "webgl2") expect(result.lit).toBeGreaterThan(1500);
    else {
      // Software adapters lose the device when they draw: compile the code the
      // engine generated on its own, in a fresh browser.
      const codes = [...new Set(result.codes)].filter(code => code.includes("terrainStockGlossiness") || code.includes("fn mountainSun"));
      expect(codes.length).toBeGreaterThanOrEqual(4);
      const compiler = await browser.browserType().launch(launchOptions);
      try {
        const tab = await compiler.newPage();
        await tab.goto(new URL("/robots.txt", page.url()).toString());
        const errors = await tab.evaluate(async codes => {
          const adapter = await (navigator as never as Record<string, any>).gpu.requestAdapter();
          const device = await adapter.requestDevice({ requiredFeatures: [...adapter.features] });
          const found: string[] = [];
          for (const code of codes) {
            const info = await device.createShaderModule({ code }).getCompilationInfo();
            for (const m of info.messages) if (m.type === "error") found.push(`${m.lineNum}: ${m.message}`);
          }
          return found;
        }, codes);
        expect(errors).toEqual([]);
      } finally { await compiler.close(); }
    }
  });
}
