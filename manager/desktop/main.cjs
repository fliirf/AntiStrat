// VM26 Manager desktop wrapper (Electron).
// Serves the built web app (../dist) from a small local HTTP server on a fixed port, so saves in
// localStorage stay in one place between launches, and proxies /api to the Python quick engine.
// If the engine is not running (or Python is missing) the game uses its built-in TS simulator.
const { app, BrowserWindow, shell } = require("electron");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const PORT = Number(process.env.VM26_PORT || 47826);
const ENGINE = process.env.VM26_ENGINE_URL || "http://127.0.0.1:8000";
const DIST = app.isPackaged ? path.join(process.resourcesPath, "dist") : path.join(__dirname, "..", "dist");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".ico": "image/x-icon", ".woff2": "font/woff2" };

function startServer() {
  const engine = new URL(ENGINE);
  const server = http.createServer((req, res) => {
    if (req.url.startsWith("/api/")) {
      const fwd = http.request({ hostname: engine.hostname, port: engine.port, path: req.url, method: req.method, headers: req.headers }, (r) => {
        res.writeHead(r.statusCode || 502, r.headers); r.pipe(res);
      });
      fwd.on("error", () => { res.writeHead(503); res.end("engine offline"); });
      req.pipe(fwd);
      return;
    }
    const rel = decodeURIComponent(req.url.split("?")[0]).replace(/^\/+/, "") || "index.html";
    const file = path.normalize(path.join(DIST, rel));
    if (!file.startsWith(DIST)) { res.writeHead(403); res.end(); return; }
    fs.readFile(fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(DIST, "index.html"), (err, data) => {
      if (err) { res.writeHead(404); res.end("Build not found. Run `npm run build` in manager/ first."); return; }
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
      res.end(data);
    });
  });
  return new Promise((resolve, reject) => { server.on("error", reject); server.listen(PORT, "127.0.0.1", () => resolve(server)); });
}

/** Optional: start the Python engine from the repo checkout when VM26_ENGINE_DIR is set. */
function startEngine() {
  const dir = process.env.VM26_ENGINE_DIR;
  if (!dir) return null;
  const py = process.env.VM26_PYTHON || (process.platform === "win32" ? "python" : "python3");
  const child = spawn(py, ["-m", "uvicorn", "antistrat.quick.service:app", "--port", new URL(ENGINE).port || "8000"], { cwd: dir, stdio: "ignore" });
  child.on("error", () => { /* no python: the TS simulator takes over */ });
  return child;
}

let engineProc = null;

app.whenReady().then(async () => {
  engineProc = startEngine();
  try { await startServer(); } catch (e) { console.error(`Port ${PORT} busy:`, e.message); }
  const win = new BrowserWindow({ width: 1440, height: 900, minWidth: 1024, minHeight: 680, backgroundColor: "#17171a", title: "VM26 Manager", icon: path.join(__dirname, "build", "icon.png"), autoHideMenuBar: true });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: "deny" }; });
  win.loadURL(`http://127.0.0.1:${PORT}/`);
  if (process.env.VM26_SMOKE) setTimeout(async () => {
    const title = await win.webContents.executeJavaScript("document.title + ' | ' + (document.body.innerText.slice(0, 60))");
    console.log("SMOKE", title.replace(/\n/g, " "));
    app.quit();
  }, 4000);
});

app.on("window-all-closed", () => app.quit());
app.on("quit", () => { if (engineProc) engineProc.kill(); });
