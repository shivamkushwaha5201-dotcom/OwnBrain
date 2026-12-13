const { app, BrowserWindow, Menu, shell } = require("electron");
const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");
const path = require("node:path");

const resources = path.join(process.resourcesPath, "ownbrain");
const local = "http://127.0.0.1:3001";
const data = path.join(app.getPath("appData"), "..", "Local", "OwnBrain");
const localAppData = process.env.LOCALAPPDATA
  ? path.join(process.env.LOCALAPPDATA, "OwnBrain")
  : path.resolve(data);
app.setPath("userData", path.join(localAppData, "WebView"));
let window;
let runner;
let stopping = false;

async function message(event) {
  if (stopping || window.isDestroyed()) return;
  if (event.ready) {
    try {
      await window.loadURL(local);
    } catch {
      await window.loadFile(path.join(__dirname, "startup.html"));
      await message({ error: "The local workspace could not open. See the logs." });
    }
    return;
  }
  if (!window.webContents.getURL().startsWith("file:")) return;
  await window.webContents.executeJavaScript(
    `window.showOwnBrainStatus(${JSON.stringify(event)})`
  ).catch(() => {});
}

function start() {
  const env = {
    ...process.env,
    OWNBRAIN_DATA_DIR: localAppData,
  };
  delete env.NODE_OPTIONS;
  runner = spawn(path.join(resources, "bin", "node.exe"),
    [path.join(resources, "bootstrap.cjs")],
    { cwd: resources, env, windowsHide: true, stdio: ["pipe", "pipe", "ignore"] }
  );
  const lines = createInterface({ input: runner.stdout });
  let reportedError = false;
  lines.on("line", (line) => {
    try {
      const event = JSON.parse(line);
      if (event.error) reportedError = true;
      void message(event);
    } catch {
      // Only launcher status messages are displayed here.
    }
  });
  runner.once("error", () => {
    reportedError = true;
    void message({ error: "The bundled runtime could not start. Reinstall OwnBrain and try again." });
  });
  runner.once("close", () => {
    if (!reportedError && !stopping && !window.isDestroyed()) {
      void window.loadFile(path.join(__dirname, "startup.html")).then(() =>
        message({ error: "OwnBrain stopped. Open Logs Folder from the OwnBrain menu." })
      ).catch(() => {});
    }
  });
}

function openExternal(url) {
  try {
    const parsed = new URL(url);
    if (["https:", "http:", "mailto:"].includes(parsed.protocol))
      void shell.openExternal(url);
  } catch { /* Ignore invalid targets. */ }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.whenReady().then(async () => {
    window = new BrowserWindow({
      title: "OwnBrain", width: 1180, height: 790, minWidth: 620, minHeight: 480,
      backgroundColor: "#181924", icon: path.join(resources, "logo.png"),
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    window.webContents.setWindowOpenHandler(({ url }) => {
      openExternal(url);
      return { action: "deny" };
    });
    window.webContents.on("will-navigate", (event, url) => {
      if (url === local || url.startsWith(local + "/")) return;
      event.preventDefault();
      openExternal(url);
    });
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label: "OwnBrain", submenu: [
        { label: "Open Logs Folder", click: () => shell.openPath(path.join(localAppData, "logs")) },
        { label: "Restart OwnBrain", click: () => { app.relaunch(); app.quit(); } },
        { role: "quit" },
      ] },
      { role: "editMenu" },
      { role: "viewMenu" },
    ]));
    await window.loadFile(path.join(__dirname, "startup.html"));
    start();
  });
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", (event) => {
    if (stopping || !runner || runner.exitCode !== null || !runner.pid) return;
    event.preventDefault();
    stopping = true;
    runner.once("close", () => app.quit());
    runner.stdin.end();
    const timeout = setTimeout(() => {
      // Fall back to removing this exact process tree if a child does not exit.
      const cleanup = spawn("taskkill.exe", ["/PID", String(runner.pid), "/T", "/F"],
        { windowsHide: true, stdio: "ignore" });
      cleanup.once("close", () => app.quit());
      cleanup.once("error", () => app.quit());
    }, 5000);
    timeout.unref();
    runner.once("close", () => clearTimeout(timeout));
  });
}
