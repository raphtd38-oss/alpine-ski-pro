const {
  app,
  BrowserWindow,
  ipcMain,
  protocol,
  session,
  screen,
  dialog,
  shell,
} = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { gameProtocol } = require("./game-protocol.cjs");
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
const compatibility = process.argv.includes("--ski-compat");
if (compatibility) {
  // Keep the 3D context available. Only desktop compositing is forced to CPU.
  app.commandLine.appendSwitch("disable-gpu-compositing");
  app.commandLine.appendSwitch("disable-gpu-shader-disk-cache");
}

const reportPath = path.join(profile, "demarrage.log");
function log(event) {
  try {
    const line = new Date().toISOString() + " " + event + "\n";
    // A best-effort local log, with no uploaded reports or player data.
    fs.writeFileSync(reportPath, line, {
      flag:
        fs.statSync(reportPath, { throwIfNoEntry: false })?.size > 65536
          ? "w"
          : "a",
    });
  } catch {
    // Read-only profiles must not hide a launch error.
  }
}

function reportReadError(code, file) {
  log("Lecture " + code + " " + file.slice(0, 120));
}

function startMenu(window) {
  const page = window.webContents;
  let diagnosed = false;
  const timer = setTimeout(() => failure("DELAI"), 20000);
  window.once("closed", () => clearTimeout(timer));
  function failure(code) {
    clearTimeout(timer);
    if (diagnosed || window.isDestroyed() || win !== window) return;
    diagnosed = true;
    log("Échec " + code);
    const buttons = compatibility
      ? ["Fermer"]
      : ["Relancer en dépannage", "Fermer"];
    dialog
      .showMessageBox(window, {
        type: "error",
        title: productName,
        message: "Le jeu n’a pas pu afficher la fenêtre.",
        detail:
          "Code " +
          code +
          "\n\n" +
          (compatibility
            ? "Vérifie que tous les fichiers du jeu sont présents."
            : "Le mode dépannage essaie un affichage fenêtré différent sans modifier tes sauvegardes.") +
          "\n\nJournal local\n" +
          reportPath,
        buttons,
        cancelId: buttons.length - 1,
      })
      .then(({ response }) => {
        if (window.isDestroyed() || win !== window) return;
        if (!compatibility && response === 0)
          app.relaunch({ args: ["--ski-compat"] });
        app.quit();
      })
      .catch(() => app.quit());
  }
  page.on("render-process-gone", (_event, details) =>
    failure("RENDU-" + details.reason),
  );
  page.on("preload-error", () => failure("PRECHARGEMENT"));
  page.on("did-fail-load", (_event, error, _reason, _url, mainFrame) => {
    if (mainFrame && error !== -3) failure("PAGE-" + error);
  });
  // An HTTP-style 404 can resolve loadURL successfully with an empty document.
  // Check the actual menu as well, even if Electron reported a successful load.
  window
    .loadURL("ski://game/")
    .then(async () => {
      if (window.isDestroyed() || win !== window || diagnosed) return;
      if (page.getURL() !== "ski://game/") return failure("ORIGINE");
      const ready = await page.executeJavaScript(
        '!!document.querySelector("#app.asp-lobby .asp-nav [data-view]") && !!document.styleSheets.length',
      );
      if (!ready) return failure("MENU");
      clearTimeout(timer);
      log("Menu prêt");
    })
    .catch(() => failure("CHARGEMENT"));
}

let win;
let current = { mode: "windowed", size: "1280x720" };
if (!compatibility && fs.existsSync(preferences)) {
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
  startMenu(win);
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
  app
    .whenReady()
    .then(() => {
      session.defaultSession.setPermissionRequestHandler(
        (_contents, _permission, done) => done(false),
      );
      session.defaultSession.setPermissionCheckHandler(() => false);
      log(
        productName +
          " " +
          app.getVersion() +
          (compatibility ? " dépannage" : " normal"),
      );
      protocol.handle(
        "ski",
        gameProtocol(path.join(__dirname, "game"), reportReadError),
      );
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
    })
    .catch(() => {
      log("Échec INITIALISATION");
      dialog.showErrorBox(
        productName,
        "Initialisation impossible. Vérifie l’installation du jeu.",
      );
      app.quit();
    });
app.on("window-all-closed", () => app.quit());
