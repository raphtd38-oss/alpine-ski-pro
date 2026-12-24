import * as pc from "playcanvas";

/** An application that draws nothing, on a picture of 1080 lines: what is built
 * for the screen can then be read without one. */
export function nullApp() {
  const canvas = { width: 1920, height: 1080, addEventListener() {}, removeEventListener() {} } as unknown as HTMLCanvasElement;
  const app = new pc.AppBase(canvas), options = new pc.AppOptions(); options.graphicsDevice = new pc.NullGraphicsDevice(canvas); options.componentSystems = [pc.RenderComponentSystem];
  app.init(options);
  return app;
}
