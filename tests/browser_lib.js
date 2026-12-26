/* ============================================================
   MottoTools - ブラウザ実動作テスト用ヘルパー
   Node.js 标准機能（http / child_process / WebSocket）のみを使用し、
   ローカルHTTPサーバーとヘッドレスChrome（またはEdge）を CDP で操作する。
   ============================================================ */
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const net = require("net");
const { spawn, execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

function startServer(options = {}) {
  const prefix = String(options.prefix || "").replace(/\/+$/, ""); // "" または "/MottoTools"
  const serve404 = Boolean(options.serve404);
  const notFoundHtml = path.join(ROOT, "404.html");
  const send404 = (res, message) => {
    if (serve404 && fs.existsSync(notFoundHtml)) {
      res.writeHead(404, { "Content-Type": MIME[".html"], "Cache-Control": "no-store" });
      fs.createReadStream(notFoundHtml).pipe(res);
    } else {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(message);
    }
  };
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url, "http://127.0.0.1");
        let pathname = decodeURIComponent(reqUrl.pathname);
        if (prefix) {
          if (pathname === prefix) {
            res.writeHead(302, { Location: prefix + "/" });
            res.end();
            return;
          }
          if (!pathname.startsWith(prefix + "/")) {
            send404(res, "Not Found: " + pathname);
            return;
          }
          pathname = pathname.slice(prefix.length) || "/";
        }
        if (pathname === "/") pathname = "/index.html";
        const target = path.normalize(path.join(ROOT, pathname));
        if (target !== ROOT && !target.startsWith(ROOT + path.sep)) {
          res.writeHead(403);
          res.end("Forbidden");
          return;
        }
        if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
          send404(res, "Not Found: " + pathname);
          return;
        }
        const ext = path.extname(target).toLowerCase();
        res.writeHead(200, {
          "Content-Type": MIME[ext] || "application/octet-stream",
          "Cache-Control": "no-store",
        });
        fs.createReadStream(target).pipe(res);
      } catch (err) {
        res.writeHead(500);
        res.end("Server error: " + err.message);
      }
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      resolve({ server, port, url: `http://127.0.0.1:${port}${prefix}` });
    });
  });
}

function findChrome() {
  const candidates = [
    process.env.BROWSER_PATH,
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "Google\\Chrome\\Application\\chrome.exe") : null,
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

class CDP {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.closed = false;
  }

  connect() {
    return new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      ws.addEventListener("open", () => {
        settled = true;
        resolve();
      });
      ws.addEventListener("error", () => {
        if (!settled) {
          settled = true;
          reject(new Error("WebSocket connection failed: " + this.wsUrl));
        }
      });
      ws.addEventListener("message", (ev) => this._onMessage(ev));
      ws.addEventListener("close", () => {
        this.closed = true;
        for (const p of this.pending.values()) {
          p.reject(new Error("WebSocket closed"));
        }
        this.pending.clear();
      });
    });
  }

  _onMessage(ev) {
    let msg;
    try {
      msg = JSON.parse(typeof ev.data === "string" ? ev.data : String(ev.data));
    } catch (e) {
      return;
    }
    if (msg.id) {
      const pending = this.pending.get(msg.id);
      if (!pending) return;
      this.pending.delete(msg.id);
      if (msg.error) {
        pending.reject(new Error(msg.error.message + (msg.error.data ? " :: " + msg.error.data : "")));
      } else {
        pending.resolve(msg.result);
      }
      return;
    }
    if (msg.method) {
      const handlers = this.listeners.get(msg.method) || [];
      for (const handler of handlers) {
        try {
          handler(msg.params);
        } catch (e) {
          // ignore listener errors
        }
      }
    }
  }

  on(method, handler) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(handler);
  }

  send(method, params = {}) {
    if (this.closed) return Promise.reject(new Error("CDP connection closed"));
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    try {
      this.ws.close();
    } catch (e) {
      // ignore
    }
  }
}

async function waitForDebugger(debugPort, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${debugPort}/json/version`);
      if (res.ok) return await res.json();
    } catch (e) {
      // retry
    }
    await sleep(150);
  }
  throw new Error("Chrome DevTools endpoint did not start in time");
}

async function launchBrowser(options = {}) {
  const chromePath = findChrome();
  if (!chromePath) throw new Error("Chrome / Edge not found (set CHROME_PATH or BROWSER_PATH)");

  const { server, port: serverPort, url: baseUrl } = await startServer(options);
  const origin = new URL(baseUrl).origin;
  const debugPort = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "mottotools-chrome-"));
  const args = [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-sync",
    "--mute-audio",
    "--hide-scrollbars",
    "--window-size=1280,900",
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    "about:blank",
  ];
  const proc = spawn(chromePath, args, { stdio: "ignore" });

  let versionInfo;
  try {
    versionInfo = await waitForDebugger(debugPort);
  } catch (err) {
    try { execFileSync("taskkill", ["/pid", String(proc.pid), "/T", "/F"], { stdio: "ignore" }); } catch (e) {}
    server.close();
    throw err;
  }

  // ページ用ターゲットを作成
  const newTabRes = await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: "PUT" });
  const pageInfo = await newTabRes.json();

  const browserCdp = new CDP(versionInfo.webSocketDebuggerUrl);
  const cdp = new CDP(pageInfo.webSocketDebuggerUrl);
  await browserCdp.connect();
  await cdp.connect();

  const state = {
    exceptions: [],
    consoleErrors: [],
    requests: [],
  };

  cdp.on("Runtime.exceptionThrown", (params) => {
    const d = params.exceptionDetails || {};
    state.exceptions.push((d.exception && (d.exception.description || d.exception.value)) || d.text || "unknown exception");
  });
  cdp.on("Runtime.consoleAPICalled", (params) => {
    if (params.type === "error") {
      const text = (params.args || []).map((a) => a.value !== undefined ? String(a.value) : (a.description || a.type)).join(" ");
      state.consoleErrors.push(text);
    }
  });
  cdp.on("Network.requestWillBeSent", (params) => {
    if (params.request && params.request.url) state.requests.push(params.request.url);
  });

  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Network.enable");
  await cdp.send("DOM.enable");
  await cdp.send("Page.bringToFront");

  // クリップボードの読み書きを許可（実クリップボードAPIの検証用）
  let clipboardGranted = false;
  try {
    await browserCdp.send("Browser.grantPermissions", {
      origin,
      permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"],
    });
    clipboardGranted = true;
  } catch (e) {
    clipboardGranted = false;
  }

  const resetDiagnostics = () => {
    state.exceptions.length = 0;
    state.consoleErrors.length = 0;
    state.requests.length = 0;
  };

  const evaluateRaw = (expression) => cdp.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  });

  const evaluate = async (expression) => {
    const res = await evaluateRaw(expression);
    if (res.exceptionDetails) {
      const desc = res.exceptionDetails.exception && res.exceptionDetails.exception.description
        ? res.exceptionDetails.exception.description
        : res.exceptionDetails.text;
      throw new Error("Page evaluation error: " + desc);
    }
    return res.result ? res.result.value : undefined;
  };

  const waitFor = async (expression, timeoutMs = 10000, intervalMs = 80) => {
    const start = Date.now();
    let lastError = null;
    while (Date.now() - start < timeoutMs) {
      try {
        const value = await evaluate(`Boolean(${expression})`);
        if (value) return true;
      } catch (err) {
        lastError = err;
      }
      await sleep(intervalMs);
    }
    throw new Error(`waitFor timeout: ${expression}` + (lastError ? ` (${lastError.message})` : ""));
  };

  const navigate = async (target) => {
    resetDiagnostics();
    const url = /^https?:\/\//.test(target) ? target : baseUrl + "/" + target.replace(/^\//, "");
    await cdp.send("Page.navigate", { url });
    await waitFor("document.readyState === 'complete'", 15000);
    return url;
  };

  const setViewport = async (width, height) => {
    if (width === null) {
      await cdp.send("Emulation.clearDeviceMetricsOverride");
      return;
    }
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: width < 640,
    });
  };

  const setFileInput = async (selector, filePaths) => {
    const res = await cdp.send("Runtime.evaluate", {
      expression: `document.querySelector(${JSON.stringify(selector)})`,
    });
    const objectId = res.result && res.result.objectId;
    if (!objectId) throw new Error("File input not found: " + selector);
    await cdp.send("DOM.setFileInputFiles", {
      files: filePaths.map((p) => path.resolve(p)),
      objectId,
    });
  };

  const pressKey = async (key) => {
    await evaluate(`(() => {
      const e = new KeyboardEvent("keydown", { key: ${JSON.stringify(key)}, bubbles: true, cancelable: true });
      document.dispatchEvent(e);
    })()`);
  };

  const close = async () => {
    try { cdp.close(); } catch (e) {}
    try { browserCdp.close(); } catch (e) {}
    try {
      if (process.platform === "win32") {
        execFileSync("taskkill", ["/pid", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
      } else {
        proc.kill("SIGKILL");
      }
    } catch (e) {}
    await new Promise((resolve) => server.close(resolve));
    for (let i = 0; i < 5; i++) {
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
        break;
      } catch (e) {
        await sleep(200);
      }
    }
  };

  return {
    baseUrl,
    origin,
    chromePath,
    cdp,
    browserCdp,
    state,
    clipboardGranted,
    evaluate,
    evaluateRaw,
    waitFor,
    navigate,
    setViewport,
    setFileInput,
    pressKey,
    sleep,
    resetDiagnostics,
    close,
  };
}

module.exports = { ROOT, launchBrowser, sleep };
