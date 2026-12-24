import * as pc from "playcanvas";

/** An application that draws nothing: what is built for the screen can then be
 * read without one. */
export function nullApp() {
  const canvas = { width: 1, height: 1, addEventListener() {}, removeEventListener() {} } as unknown as HTMLCanvasElement;
  const app = new pc.AppBase(canvas), options = new pc.AppOptions(); options.graphicsDevice = new pc.NullGraphicsDevice(canvas); options.componentSystems = [pc.RenderComponentSystem];
  app.init(options);
  return app;
}
