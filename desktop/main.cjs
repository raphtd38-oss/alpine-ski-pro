const {
  app,
  BrowserWindow,
  ipcMain,
  protocol,
  session,
  screen,
  net,
  shell,
} = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { display, resource, sizes } = require("./security.cjs");
const { storeURL, productName } = require("./package.json");

// Stable by edition, outside the install directory and independent of the version.
const profile = path.join(app.getPath("appData"), productName);
fs.mkdirSync(profile, { recursive: true });
app.setPath("userData", profile);
const preferences = path.join(profile, "display.json");
protocol.registerSchemesAsPrivileged([
  {
    scheme: "ski",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);
let win;
let current = { mode: "windowed", size: "1280x720" };
if (fs.existsSync(preferences)) {
  try {
    current =
      display(JSON.parse(fs.readFileSync(preferences, "utf8"))) ?? current;
  } catch {
    console.warn("Display preferences unreadable");
  }
}
const isGame = (url) => resource(url) === "index.html";
function openGame() {
  const { mode, size } = current;
  const [width, height] = size.split("x").map(Number);
  const { bounds, workArea } = screen.getPrimaryDisplay();
  const placement =
    mode === "windowed"
      ? {
          width: Math.min(width, workArea.width),
          height: Math.min(height, workArea.height),
        }
      : bounds;
  win = new BrowserWindow({
    ...placement,
    frame: mode === "windowed",
    fullscreen: mode === "fullscreen",
    resizable: mode === "windowed",
    autoHideMenuBar: true,
    backgroundColor: "#08131d",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      devTools: false,
    },
  });
  win.removeMenu();
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event, url) => {
    if (!isGame(url)) event.preventDefault();
  });
  win.loadURL("ski://game/");
}

function handle(channel, fn) {
  ipcMain.handle(channel, (event, ...args) => {
    if (
      event.sender !== win.webContents ||
      event.senderFrame !== win.webContents.mainFrame ||
      !isGame(event.senderFrame.url)
    )
      throw Error("Invalid caller");
    return fn(...args);
  });
}
if (!app.requestSingleInstanceLock()) app.quit();
else
  app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler(
      (_contents, _permission, done) => done(false),
    );
    session.defaultSession.setPermissionCheckHandler(() => false);
    protocol.handle("ski", async (request) => {
      const file = resource(request.url);
      if (!file || request.method !== "GET")
        return new Response(null, { status: 403 });
      try {
        const result = await net.fetch(
          pathToFileURL(path.join(__dirname, "game", file)).href,
        );
        const headers = new Headers(result.headers);
        headers.set(
          "Content-Security-Policy",
          "default-src 'self'; connect-src 'self' blob: data:; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-src 'none'; form-action 'none'",
        );
        return new Response(result.body, { headers, status: result.status });
      } catch {
        return new Response(null, { status: 404 });
      }
    });
    handle("display:get", () => ({ ...current, sizes }));
    handle("display:set", (value) => {
      const next = display(value);
      if (!next) return false;
      fs.writeFileSync(preferences + ".new", JSON.stringify(next));
      fs.renameSync(preferences + ".new", preferences);
      current = next;
      const old = win;
      openGame();
      old.close();
      return true;
    });
    handle("app:quit", () => app.quit());
    handle("app:store", () => {
      if (/^https:\/\/[a-z0-9-]+\.itch\.io\//i.test(storeURL))
        return shell.openExternal(storeURL);
    });
    app.on("second-instance", () => {
      win.restore();
      win.focus();
    });
    openGame();
  });
app.on("window-all-closed", () => app.quit());
