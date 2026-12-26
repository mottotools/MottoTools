/* ============================================================
   MottoTools 人生シミュレーター
   配達員（トラック運転）ミニゲーム 実ブラウザ操作テスト
   - 実際の画面クリック・キー入力・タッチのみで操作（内部関数の直接呼び出しなし）
   - キャンバス描画（道路スクロール・トラック位置・障害物）はピクセル解析で検証
   ============================================================ */
const { launchBrowser, sleep } = require("./browser_lib");

let pass = 0;
let fail = 0;
const failures = [];

function check(name, condition, detail = "") {
  if (condition) {
    pass++;
    console.log("  [PASS] " + name);
  } else {
    fail++;
    failures.push(name + (detail ? " :: " + detail : ""));
    console.log("  [FAIL] " + name + (detail ? " :: " + detail : ""));
  }
}

const STATE_KEY = "motto_life_simulator_data";
const LANE_X = [79.5, 146.5, 213.5, 280.5];
const TRUCK_START_X = 180;

function baseState(overrides) {
  return Object.assign({
    day: 5, money: 1000, job: null, reputation: 50, credit: 50, hasPhone: false,
    inventory: [], housing: "apartment_small", energy: 3, events: [], playCount: 0,
    lastSaved: null, notifications: [], messages: [], transactions: [],
    nextNotificationId: 1, nextMessageId: 1, completedEvents: [], lastEventDay: 0,
    eventCooldown: {}, suspiciousJobUnlocked: false, eventHistory: [], furniture: [],
    npcRelations: {},
    lifeRecords: {
      jobs: [], totalIncome: 0, totalExpense: 0, housingHistory: [], furnitureHistory: [],
      eventsEncountered: [], npcsMet: [], endingsReached: [], daysLived: 0,
    },
    endingTriggered: false, endingId: null,
  }, overrides);
}

/* ---------------- 実マウス / タッチ / キー操作 ---------------- */
async function getRect(b, selector) {
  return b.evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    el.scrollIntoView({ block: "center", inline: "center" });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
}

async function realClick(b, selector) {
  const rect = await getRect(b, selector);
  if (!rect) throw new Error("element not found: " + selector);
  await sleep(15);
  await b.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: rect.x, y: rect.y });
  await b.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: rect.x, y: rect.y, button: "left", buttons: 1, clickCount: 1 });
  await b.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: rect.x, y: rect.y, button: "left", buttons: 0, clickCount: 1 });
  await sleep(40);
}

async function realTap(b, selector) {
  const rect = await getRect(b, selector);
  if (!rect) throw new Error("element not found: " + selector);
  await sleep(15);
  await b.cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: rect.x, y: rect.y }] });
  await sleep(25);
  await b.cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(50);
}

const KEY_DEFS = {
  ArrowLeft: { code: "ArrowLeft", vk: 37 },
  ArrowRight: { code: "ArrowRight", vk: 39 },
  a: { code: "KeyA", vk: 65 },
  d: { code: "KeyD", vk: 68 },
};

function keyParams(type, key) {
  const def = KEY_DEFS[key];
  return { type, key, code: def.code, windowsVirtualKeyCode: def.vk, nativeVirtualKeyCode: def.vk };
}

async function keyDown(b, key) {
  await b.cdp.send("Input.dispatchKeyEvent", keyParams("keyDown", key));
}

async function keyUp(b, key) {
  await b.cdp.send("Input.dispatchKeyEvent", keyParams("keyUp", key));
}

async function holdKey(b, key, ms) {
  await keyDown(b, key);
  await sleep(ms);
  await keyUp(b, key);
  await sleep(30);
}

async function holdPointer(b, selector, ms) {
  const rect = await getRect(b, selector);
  if (!rect) throw new Error("element not found: " + selector);
  await sleep(15);
  await b.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: rect.x, y: rect.y });
  await b.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: rect.x, y: rect.y, button: "left", buttons: 1, clickCount: 1 });
  await sleep(ms);
  await b.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: rect.x, y: rect.y, button: "left", buttons: 0, clickCount: 1 });
  await sleep(50);
}

async function holdTouch(b, selector, ms) {
  const rect = await getRect(b, selector);
  if (!rect) throw new Error("element not found: " + selector);
  await sleep(15);
  await b.cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: rect.x, y: rect.y }] });
  await sleep(ms);
  await b.cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(60);
}

async function setupPage(b, overrides) {
  await b.navigate("tools/life-simulator.html");
  await sleep(100);
  const json = JSON.stringify(baseState(overrides));
  await b.evaluate(`localStorage.setItem(${JSON.stringify(STATE_KEY)}, ${JSON.stringify(json)})`);
  await b.navigate("tools/life-simulator.html");
  await sleep(150);
}

async function openDelivery(b, clickFn = realClick) {
  await b.evaluate(`document.querySelector('.life-tab[data-tab="work"]').click()`);
  await sleep(70);
  await clickFn(b, '[data-job-id="delivery"]');
  await b.waitFor(`document.getElementById("delivery-game-overlay").style.display !== "none" && !!document.getElementById("delivery-canvas")`, 5000);
  await sleep(60);
}

async function readStoredState(b) {
  return b.evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(STATE_KEY)}))`);
}

async function readHud(b) {
  return b.evaluate(`({
    money: document.getElementById("life-money").textContent,
    energy: document.getElementById("life-energy").textContent,
    reputation: document.getElementById("life-reputation").textContent,
  })`);
}

async function readDeliveryResult(b) {
  return b.evaluate(`(() => {
    const root = document.querySelector(".delivery-result");
    if (!root) return null;
    return {
      text: root.innerText,
      rank: (document.getElementById("delivery-result-rank") || {}).textContent || "",
      delivered: (document.getElementById("delivery-result-delivered") || {}).textContent || "",
      mistakes: (document.getElementById("delivery-result-mistakes") || {}).textContent || "",
      pay: (document.getElementById("delivery-result-pay") || {}).textContent || "",
    };
  })()`);
}

/* ---------------- キャンバス解析 ---------------- */
async function readHudDom(b) {
  return b.evaluate(`({
    delivered: (document.getElementById("delivery-delivered") || {}).textContent || "",
    mistakes: (document.getElementById("delivery-mistakes") || {}).textContent || "",
    speed: (document.getElementById("delivery-speed") || {}).textContent || "",
    banner: (document.getElementById("delivery-banner") || {}).textContent || "",
    result: !!document.querySelector(".delivery-result"),
  })`);
}

async function scanDelivery(b) {
  return b.evaluate(`(() => {
    const c = document.getElementById("delivery-canvas");
    if (!c) return null;
    const ctx = c.getContext("2d");
    const W = c.width, H = c.height;
    // 読み取り負荷を抑えるため、必要な1行・4列だけを getImageData する
    // トラック荷台の白色 (#f8fafc) を行から探して中心Xを求める（無敵時間の点滅・赤フラッシュ中でも検出可能）
    // H=540, トラック top = 540-64-86 = 390, 荷台上面は top+40 = 430
    const ty = H - 64 - 86 + 40;
    const truckRow = ctx.getImageData(0, ty, W, 1).data;
    function rowPx(x) { const i = x * 4; return [truckRow[i], truckRow[i + 1], truckRow[i + 2]]; }
    function whiteish(p) {
      return p[0] >= 135 && p[1] >= 120 && p[2] >= 120 && (p[0] - p[1]) <= 52 && Math.abs(p[1] - p[2]) <= 26;
    }
    let truckX = -1;
    let runStart = -1;
    for (let x = 0; x <= W; x++) {
      const isW = x < W && whiteish(rowPx(x));
      if (isW && runStart < 0) runStart = x;
      if (!isW && runStart >= 0) {
        const len = x - runStart;
        if (len >= 36 && len <= 58) { truckX = (runStart + x - 1) / 2; break; }
        runStart = -1;
      }
    }
    // 各車線の中央列を走査し、アスファルト以外のピクセル（障害物）の縦方向セグメントを求める
    const lanes = [];
    for (let l = 0; l < 4; l++) {
      const x = Math.round(46 + 67 * (l + 0.5));
      const col = ctx.getImageData(x, 0, 1, H).data;
      function colPx(y) { const i = y * 4; return [col[i], col[i + 1], col[i + 2]]; }
      const segments = [];
      let runTop = -1;
      for (let y = 0; y < H; y++) {
        // 自トラックの描画領域（トラック中心±29px, y 386..484）は障害物判定から除く
        const skip = truckX >= 0 && Math.abs(x - truckX) < 29 && y >= 386 && y <= 484;
        let obstacle = false;
        if (!skip) {
          const p = colPx(y);
          const asphalt = Math.abs(p[0] - 63) + Math.abs(p[1] - 70) + Math.abs(p[2] - 82) <= 30;
          // 衝突フラッシュ中の道路（赤を25%重ねた色）も道路として扱う
          const flashRoad = Math.abs(p[0] - 107) + Math.abs(p[1] - 70) + Math.abs(p[2] - 79) <= 36;
          obstacle = !asphalt && !flashRoad;
        }
        if (obstacle) {
          if (runTop < 0) runTop = y;
        } else if (runTop >= 0) {
          if (y - runTop >= 3) segments.push({ top: runTop, bottom: y - 1 });
          runTop = -1;
        }
      }
      if (runTop >= 0 && H - runTop >= 3) segments.push({ top: runTop, bottom: H - 1 });
      const minY = segments.length ? segments[0].top : -1;
      const maxY = segments.length ? segments[segments.length - 1].bottom : -1;
      lanes.push({ minY: minY, maxY: maxY, segments: segments });
    }
    const del = document.getElementById("delivery-delivered");
    const mis = document.getElementById("delivery-mistakes");
    const spd = document.getElementById("delivery-speed");
    return {
      truckX: truckX,
      lanes: lanes,
      deliveredText: del ? del.textContent : "",
      mistakesText: mis ? mis.textContent : "",
      speedText: spd ? spd.textContent : "",
      result: !!document.querySelector(".delivery-result"),
    };
  })()`);
}

async function readTruckCenter(b) {
  const scan = await scanDelivery(b);
  return scan ? scan.truckX : -1;
}

async function roadSnapshot(b) {
  return b.evaluate(`document.getElementById("delivery-canvas").toDataURL()`);
}

/* ---------------- 自動操縦（実キー入力のみ） ---------------- */
async function driveDelivery(b, options) {
  const maxMs = options.maxMs || 60000;
  const start = Date.now();
  let lastTruckX = TRUCK_START_X;
  let held = null;
  const trace = [];
  let lastMistakesText = "";
  // 物理パラメータ（ゲーム本体 DELIVERY_CONFIG と同値）
  const BAND_TOP = 382;      // 障害物がこの下端を越えたらトラック衝突帯に接近
  const BAND_BOTTOM = 486;   // これより下にある障害物はすでに通過済み
  const TRUCK_SPEED = 250;   // px/s
  const HALF_OVERLAP = 46;   // 車線中心とトラック中心がこの距離以内で横方向に重なる
  const SCORE_CAP = 3.0;

  async function setHeld(k) {
    if (held === k) return;
    if (held) await keyUp(b, held);
    held = k;
    if (held) await keyDown(b, held);
  }

  // 車線内の障害物セグメントから、衝突帯に到達するまでの秒数を返す（帯にいれば 0、なければ Infinity）
  function timeToBand(segments, speedPx) {
    let T = Infinity;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (seg.bottom >= BAND_TOP && seg.top <= BAND_BOTTOM) return 0;
      if (seg.bottom < BAND_TOP) {
        const t = (BAND_TOP - seg.bottom) / speedPx;
        if (t < T) T = t;
      }
    }
    return T;
  }

  try {
    while (Date.now() - start < maxMs) {
      const tScan0 = Date.now();
      const scan = await scanDelivery(b);
      const scanMs = Date.now() - tScan0;
      if (!scan || scan.result) break;
      if (options.stop && options.stop(scan)) break;
      if (options.debug && scan.mistakesText !== lastMistakesText) {
        lastMistakesText = scan.mistakesText;
        console.log("  [trace] mistakes " + scan.mistakesText + " :: " + JSON.stringify(trace.slice(-24)));
      }
      const truckX = scan.truckX >= 0 ? scan.truckX : null;
      if (truckX === null) {
        await setHeld(null);
        await sleep(25);
        continue;
      }
      lastTruckX = truckX;
      const speedPx = Math.max(200, (parseInt(scan.speedText, 10) || 60) * 4);
      const T = scan.lanes.map((l) => timeToBand(l.segments || [], speedPx));

      // 各車線へ向かった場合の安全性を評価する。
      // トラックが現在位置から目標車線へ直進すると仮定し、横方向に重なる時間帯 [enter, exit] を
      // 車線ごとに求め、その時間帯に障害物が衝突帯へ来ないことを確認する。
      // 目標車線では到着後しばらく余裕があることを条件とし、最終的な安全性（T[j]）を優先して選ぶ。
      const scores = [];
      for (let j = 0; j < 4; j++) {
        const targetX = LANE_X[j];
        const delta = targetX - truckX;
        const tArr = Math.abs(delta) / TRUCK_SPEED + 0.04;
        const dir = delta === 0 ? 0 : (delta > 0 ? 1 : -1);
        let viable = true;
        let crossSlack = Infinity;
        for (let k = 0; k < 4; k++) {
          const lx = LANE_X[k];
          let enter, exit;
          if (dir === 0) {
            if (Math.abs(lx - truckX) >= HALF_OVERLAP) continue;
            enter = 0;
            exit = tArr;
          } else {
            const u = (lx - truckX) * dir; // 進行方向への符号付き距離
            const tIn = (u - HALF_OVERLAP) / TRUCK_SPEED;
            const tOut = (u + HALF_OVERLAP) / TRUCK_SPEED;
            if (tOut <= 0) continue; // 後方の車線 → 重ならない
            enter = Math.max(0, tIn);
            exit = Math.min(tArr, tOut);
            if (exit <= enter + 1e-6) continue;
          }
          const tk = T[k];
          if (k === j) {
            if (!(tk > tArr + 0.2)) { viable = false; break; }
          } else if (tk < enter - 0.05) {
            crossSlack = Math.min(crossSlack, 0.3 + (enter - tk)); // 障害物が先に通過する
          } else if (tk > exit + 0.14) {
            crossSlack = Math.min(crossSlack, tk - exit); // 通過し終わってから障害物が来る
          } else {
            viable = false;
            break;
          }
        }
        let value;
        if (!viable) {
          value = -1;
        } else {
          const destSafety = T[j] === Infinity ? SCORE_CAP : Math.min(T[j], SCORE_CAP);
          value = Math.min(destSafety, crossSlack + 0.6);
        }
        // 近い車線を優先（1車線ぶん離れるごとに -0.2）
        const adjusted = value - 0.2 * (Math.abs(delta) / 67);
        scores.push({ j: j, score: value, adjusted: adjusted });
      }
      let best = scores[0];
      scores.forEach((s) => { if (s.adjusted > best.adjusted) best = s; });
      // すべての車線が安全に到達できない場合は、危険な障害物との重なり時間が最小になる方向へ逃げる
      if (best.score <= 0) {
        let bestEscape = -Infinity;
        for (let j = 0; j < 4; j++) {
          const targetX = LANE_X[j];
          const delta = targetX - truckX;
          const tArr = Math.abs(delta) / TRUCK_SPEED + 0.04;
          const dir = delta === 0 ? 0 : (delta > 0 ? 1 : -1);
          let risk = 0;
          for (let k = 0; k < 4; k++) {
            const lx = LANE_X[k];
            const tk = T[k];
            if (tk === Infinity) continue; // この車線に障害物は来ない
            let tStart, tEnd;
            if (dir === 0) {
              if (Math.abs(lx - truckX) >= HALF_OVERLAP) continue;
              tStart = 0;
              tEnd = k === j ? tArr + 0.15 : 0;
            } else {
              const u = (lx - truckX) * dir;
              const tOut = (u + HALF_OVERLAP) / TRUCK_SPEED;
              if (tOut <= 0) continue;
              tStart = Math.max(0, (u - HALF_OVERLAP) / TRUCK_SPEED);
              tEnd = Math.min(tArr + (k === j ? 0.15 : 0), tOut);
            }
            if (tEnd <= tStart) continue;
            // 障害物が衝突帯の前後を通過する危険時間帯 [tk-0.2, tk+0.6] と重なる長さ
            const hStart = Math.max(0, tk - 0.2);
            const hEnd = tk + 0.6;
            const exposure = Math.max(0, Math.min(tEnd, hEnd) - Math.max(tStart, hStart));
            risk += exposure;
          }
          const tj = T[j] === Infinity ? SCORE_CAP : T[j];
          const val = -risk + 0.02 * Math.min(tj, SCORE_CAP) - 0.01 * (Math.abs(delta) / 67);
          if (val > bestEscape) { bestEscape = val; best = { j: j, score: scores[j].score, adjusted: val }; }
        }
      }
      const targetX = LANE_X[best.j];
      const tSet0 = Date.now();
      if (truckX < targetX - 5) await setHeld("ArrowRight");
      else if (truckX > targetX + 5) await setHeld("ArrowLeft");
      else await setHeld(null);
      const setMs = Date.now() - tSet0;
      if (options.debug) {
        trace.push({
          t: Date.now() - start, tx: Math.round(truckX),
          T: T.map((v) => v === Infinity ? "inf" : Math.round(v * 100) / 100),
          scores: scores.map((s) => s.score === Infinity ? "inf" : Math.round(s.score * 100) / 100),
          pick: best.j, held: held, scanMs: scanMs, setMs: setMs,
        });
        if (trace.length > 200) trace.shift();
      }
      await sleep(25);
    }
  } finally {
    if (held) await keyUp(b, held);
  }
}

async function causeCollisions(b, dive, count, maxMs) {
  const start = Date.now();
  let held = null;
  let lastTruckX = TRUCK_START_X;
  dive.hudSeen = [];

  async function setHeld(k) {
    if (held === k) return;
    if (held) await keyUp(b, held);
    held = k;
    if (held) await keyDown(b, held);
  }

  try {
    while (Date.now() - start < maxMs && dive.collide.length < count) {
      const scan = await scanDelivery(b);
      if (!scan) break;
      if (scan.mistakesText && !dive.hudSeen.includes(scan.mistakesText)) dive.hudSeen.push(scan.mistakesText);
      if (scan.result) break;
      if (scan.truckX >= 0) lastTruckX = scan.truckX;
      const truckX = scan.truckX >= 0 ? scan.truckX : null;
      const occupied = [];
      scan.lanes.forEach((l, i) => { if (l.maxY >= 0) occupied.push({ i: i, maxY: l.maxY }); });
      occupied.sort((x, y) => x.maxY - y.maxY);
      if (truckX !== null && occupied.length) {
        const target = LANE_X[occupied[0].i];
        if (truckX < target - 5) await setHeld("ArrowRight");
        else if (truckX > target + 5) await setHeld("ArrowLeft");
        else await setHeld(null);
      } else {
        await setHeld(null);
      }
      await sleep(25);
    }
  } finally {
    if (held) await keyUp(b, held);
  }
}

function expectedDeliveryPay(r) {
  const basePay = Math.round(r.base * r.delivered / r.total);
  const penalty = r.mistakes * 300;
  let bonusRate = 0;
  if (r.delivered === r.total && r.mistakes === 0) bonusRate = 0.5;
  else if (r.delivered === r.total) bonusRate = 0.2;
  const bonus = Math.floor(r.base * bonusRate);
  return { basePay: basePay, penalty: penalty, bonus: bonus, totalPay: Math.max(0, basePay - penalty + bonus) };
}

(async () => {
  const b = await launchBrowser();
  console.log("Browser:", b.chromePath);
  console.log("Server:", b.baseUrl);

  const dive = { start: [], collide: [], deliver: [], result: [] };
  b.cdp.on("Runtime.consoleAPICalled", (params) => {
    if (params.type !== "log" || !params.args || params.args.length < 2) return;
    const key = params.args[0].value;
    const raw = params.args[1].value;
    if (typeof raw !== "string") return;
    let parsed;
    try { parsed = JSON.parse(raw); } catch (e) { return; }
    if (key === "[DeliveryGame] 開始") dive.start.push(parsed);
    else if (key === "[DeliveryGame] 衝突") dive.collide.push(parsed);
    else if (key === "[DeliveryGame] 配達") dive.deliver.push(parsed);
    else if (key === "[DeliveryGame] 結果") dive.result.push(parsed);
  });

  function clearErrors() { b.state.exceptions.length = 0; b.state.consoleErrors.length = 0; }
  function cleanErrors(label) {
    check(label + ": no exceptions / console errors",
      b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0,
      b.state.exceptions.concat(b.state.consoleErrors).join(" | "));
    clearErrors();
  }

  /* ============================================================
     1. 起動・初期表示・道路スクロール・HUD
     ============================================================ */
  console.log("\n=== 1. Start / initial canvas / road scroll ===");
  clearErrors();
  dive.start.length = 0; dive.collide.length = 0; dive.deliver.length = 0; dive.result.length = 0;
  await setupPage(b, { money: 1000, energy: 3, reputation: 50 });
  const jobsInfo = await b.evaluate(`Array.from(document.querySelectorAll("[data-job-id]")).map((el) => ({ id: el.getAttribute("data-job-id"), disabled: el.disabled, text: el.textContent.trim() }))`);
  check("job list still has 7 jobs incl. convenience/delivery/restaurant (all three selectable)",
    jobsInfo.length === 7 && ["convenience", "restaurant", "delivery"].every((id) => jobsInfo.some((j) => j.id === id && !j.disabled)),
    JSON.stringify(jobsInfo));

  await openDelivery(b);
  check("overlay opened with 配達員 title and modal", await b.evaluate(`document.getElementById("delivery-game-overlay").style.display === "flex" && document.getElementById("delivery-game-modal").textContent.includes("配達員")`));
  check("start log emitted once with totalPackages=6 / maxMistakes=3 / baseSpeed=240",
    dive.start.length === 1 && dive.start[0].totalPackages === 6 && dive.start[0].maxMistakes === 3 && dive.start[0].baseSpeed === 240,
    JSON.stringify(dive.start));
  const initial = await scanDelivery(b);
  check("canvas 360x540 is rendered and not blank (asphalt + grass pixels detected)",
    initial !== null && await b.evaluate(`(() => {
      const c = document.getElementById("delivery-canvas");
      const ctx = c.getContext("2d");
      const road = ctx.getImageData(150, 250, 1, 1).data;
      const grass = ctx.getImageData(10, 250, 1, 1).data;
      return road[0] < 100 && grass[1] > road[1];
    })()`),
    JSON.stringify(initial));
  check("truck starts at road center (x≈180) and no obstacles at very start",
    initial && Math.abs(initial.truckX - TRUCK_START_X) <= 2 && initial.lanes.every((l) => l.maxY < 0),
    JSON.stringify(initial));
  const hud0 = await readHudDom(b);
  // 開始直後は baseSpeed 240px/s（60km/h）。読み取りまでに約0.1〜0.6秒経過すると加減速で61km/hになり得る
  check("initial HUD: 配達 0/6, 衝突 0/3, speed 60km/h (or 61km/h after a brief moment)",
    hud0.delivered === "0/6" && hud0.mistakes === "0/3" && /^(60|61)km\/h$/.test(hud0.speed), JSON.stringify(hud0));

  // 道路スクロール: 一定時間後のキャンバス画像が変化する（破線・草地が動く）
  const snapA = await roadSnapshot(b);
  await sleep(220);
  const snapB = await roadSnapshot(b);
  check("road scrolls: canvas image changes over 220ms", snapA !== snapB);
  const hudLater = await readHudDom(b);
  const speedNum = parseInt(hudLater.speed, 10);
  check("speed increases over time (HUD > 60km/h after 1s+)", speedNum > 60, hudLater.speed);
  const stBefore = await readStoredState(b);
  check("starting the game does not consume energy or pay salary yet",
    stBefore.energy === 3 && stBefore.money === 1000 && stBefore.transactions.length === 0,
    JSON.stringify({ energy: stBefore.energy, money: stBefore.money, tx: stBefore.transactions.length }));
  cleanErrors("start section");

  /* ============================================================
     2. キーボード操作（矢印キー・A/D）
     ============================================================ */
  console.log("\n=== 2. Keyboard controls ===");
  // 各サブテストは新しいゲームで開始する（最初の障害物到達 ~2.8s より前に完了させる）
  // --- 矢印キー ---
  await setupPage(b, { money: 1000, energy: 3, reputation: 50 });
  await openDelivery(b);
  const x0 = await readTruckCenter(b);
  await holdKey(b, "ArrowRight", 320);
  await sleep(60);
  const x1 = await readTruckCenter(b);
  check("ArrowRight moves truck right", x0 > 0 && x1 > x0 + 30, JSON.stringify({ x0, x1 }));
  await holdKey(b, "ArrowLeft", 620);
  await sleep(60);
  const x2 = await readTruckCenter(b);
  check("ArrowLeft moves truck left", x2 >= 0 && x2 < x1 - 40, JSON.stringify({ x1, x2 }));
  // --- A / D キー ---
  await setupPage(b, { money: 1000, energy: 3, reputation: 50 });
  await openDelivery(b);
  const k0 = await readTruckCenter(b);
  await holdKey(b, "d", 300);
  await sleep(60);
  const k1 = await readTruckCenter(b);
  check("D key moves truck right", k0 > 0 && k1 > k0 + 20, JSON.stringify({ k0, k1 }));
  await holdKey(b, "a", 560);
  await sleep(60);
  const k2 = await readTruckCenter(b);
  check("A key moves truck left", k2 >= 0 && k2 < k1 - 20, JSON.stringify({ k1, k2 }));
  // --- 左端クランプ ---
  await setupPage(b, { money: 1000, energy: 3, reputation: 50 });
  await openDelivery(b);
  await holdKey(b, "ArrowLeft", 700);
  await sleep(60);
  const xLeftEnd = await readTruckCenter(b);
  check("truck stops at left road edge (clamped inside road)", xLeftEnd >= 46 + 25 && xLeftEnd <= 88, String(xLeftEnd));
  // --- 右端クランプ ---
  await setupPage(b, { money: 1000, energy: 3, reputation: 50 });
  await openDelivery(b);
  await holdKey(b, "ArrowRight", 900);
  await sleep(60);
  const xRightEnd = await readTruckCenter(b);
  check("truck stops at right road edge (clamped inside road)", xRightEnd >= 270 && xRightEnd <= 314 - 25 + 1, String(xRightEnd));
  cleanErrors("keyboard section");

  /* ============================================================
     3. 画面ボタン操作（マウス押下保持）
     ============================================================ */
  console.log("\n=== 3. On-screen buttons (mouse hold) ===");
  await setupPage(b, { money: 1000, energy: 3, reputation: 50 });
  await openDelivery(b);
  const bx0 = await readTruckCenter(b);
  await holdPointer(b, '[data-delivery-action="left"]', 450);
  const bx1 = await readTruckCenter(b);
  check("holding left button moves truck left", bx0 > 0 && bx1 >= 0 && bx1 < bx0 - 30, JSON.stringify({ bx0, bx1 }));
  await holdPointer(b, '[data-delivery-action="right"]', 650);
  const bx2 = await readTruckCenter(b);
  check("holding right button moves truck right", bx2 > bx1 + 30, JSON.stringify({ bx1, bx2 }));
  await sleep(200);
  const bx3 = await readTruckCenter(b);
  check("releasing button stops truck movement", bx3 > 0 && Math.abs(bx3 - bx2) <= 3, JSON.stringify({ bx2, bx3 }));
  // やめる → 結果画面
  await realClick(b, '[data-delivery-action="quit"]');
  await b.waitFor(`!!document.querySelector(".delivery-result")`, 3000);
  await sleep(80);
  const early = await readDeliveryResult(b);
  check("quit opens result screen with rank/delivered/mistakes/pay", !!early && early.rank.length > 0 && /\/ 6件/.test(early.delivered) && /回/.test(early.mistakes) && /円/.test(early.pay), JSON.stringify(early));
  check("quit log has quit=true and game ended before any collision/delivery (deterministic controls run)",
    dive.result.length === 1 && dive.result[0].quit === true && dive.result[0].mistakes === 0 && dive.result[0].delivered === 0,
    JSON.stringify(dive.result));
  cleanErrors("buttons section");

  /* ============================================================
     4. 自動操縦で全6配達ノーミス → 評価S・給料15000円
     ============================================================ */
  console.log("\n=== 4. Full play: avoid obstacles, deliver all 6 packages ===");
  dive.start.length = 0; dive.collide.length = 0; dive.deliver.length = 0; dive.result.length = 0;
  await setupPage(b, { money: 1000, energy: 3, reputation: 50 });
  await openDelivery(b);
  const runStart = Date.now();
  await driveDelivery(b, { maxMs: 60000, stop: (s) => s.result });
  const runElapsed = Date.now() - runStart;
  await b.waitFor(`!!document.querySelector(".delivery-result")`, 5000);
  await sleep(100);
  const fullResult = await readDeliveryResult(b);
  const fullDbg = dive.result[dive.result.length - 1];
  console.log("  full run elapsed(ms):", runElapsed, "deliver logs:", dive.deliver.length, "collisions:", dive.collide.length, JSON.stringify(dive.collide));
  check("autopilot run avoided all obstacles (0 collisions)", dive.collide.length === 0 && fullDbg && fullDbg.mistakes === 0, JSON.stringify({ collide: dive.collide.length, dbg: fullDbg && fullDbg.mistakes }));
  check("delivery log fired 6 times with incrementing delivered 1..6",
    dive.deliver.length === 6 && dive.deliver.every((d, i) => d.delivered === i + 1 && d.totalPackages === 6),
    JSON.stringify(dive.deliver.map((d) => d.delivered)));
  check("deliveries spaced by metersPerPackage*index (distance grows monotonically)",
    dive.deliver.length === 6 && dive.deliver.every((d, i) => i === 0 || d.distance > dive.deliver[i - 1].distance) && dive.deliver[5].distance >= 36000,
    JSON.stringify(dive.deliver.map((d) => d.distance)));
  check("speed accelerated over the run (last delivery speed > first delivery speed)",
    dive.deliver.length === 6 && dive.deliver[5].speed > dive.deliver[0].speed && dive.deliver[5].speed > 400,
    JSON.stringify(dive.deliver.map((d) => d.speed)));
  check("result screen shows 評価 S, 配達数 6/6, 衝突 0回, 給料 15,000円",
    !!fullResult && fullResult.rank === "S" && fullResult.delivered === "6 / 6件" && fullResult.mistakes === "0回" && fullResult.pay === "15,000円" && fullResult.text.includes("パーフェクト配達"),
    JSON.stringify(fullResult));
  check("result log matches: delivered 6, mistakes 0, rank S, basePay 10000, penalty 0, bonus 5000, totalPay 15000",
    !!fullDbg && fullDbg.delivered === 6 && fullDbg.mistakes === 0 && fullDbg.rank === "S" && fullDbg.basePay === 10000 && fullDbg.penalty === 0 && fullDbg.bonus === 5000 && fullDbg.totalPay === 15000 && fullDbg.quit === false,
    JSON.stringify(fullDbg));
  const stFull = await readStoredState(b);
  check("state: money 1000 -> 16000, energy 3 -> 0, reputation 50 -> 53",
    stFull.money === 16000 && stFull.energy === 0 && stFull.reputation === 53,
    JSON.stringify({ money: stFull.money, energy: stFull.energy, rep: stFull.reputation }));
  check("single income transaction 15000円 with 配達:6/6 / 衝突:0 / 評価:S",
    stFull.transactions.length === 1 && stFull.transactions[0].type === "income" && stFull.transactions[0].amount === 15000 &&
    stFull.transactions[0].description.includes("配達員の給料") && stFull.transactions[0].description.includes("配達:6/6") &&
    stFull.transactions[0].description.includes("衝突:0") && stFull.transactions[0].description.includes("評価:S"),
    JSON.stringify(stFull.transactions));
  check("event log entry added with rank and pay", stFull.events.length >= 1 && stFull.events[0].message.includes("配達員") && stFull.events[0].message.includes("配達: 6/6") && stFull.events[0].message.includes("15,000円"), JSON.stringify(stFull.events[0]));
  const hudFull = await readHud(b);
  check("HUD updated: 16,000円 / energy 0 / reputation 53", hudFull.money === "16,000円" && hudFull.energy === "0" && hudFull.reputation === "53", JSON.stringify(hudFull));
  await sleep(1500);
  const stFull2 = await readStoredState(b);
  check("no extra payment / collision after finish timers", stFull2.money === 16000 && stFull2.transactions.length === 1 && dive.result.length === 1, JSON.stringify({ money: stFull2.money, tx: stFull2.transactions.length, results: dive.result.length }));
  // 結果を閉じる
  await realClick(b, '[data-delivery-action="close"]');
  await sleep(120);
  check("close hides overlay and clears game content",
    await b.evaluate(`document.getElementById("delivery-game-overlay").style.display === "none" && document.getElementById("delivery-game-content").innerHTML === ""`));
  // セーブ/ロード
  await b.navigate("tools/life-simulator.html");
  await sleep(180);
  const hudReload = await readHud(b);
  check("money/energy persisted after reload", hudReload.money === "16,000円" && hudReload.energy === "0", JSON.stringify(hudReload));
  // 行動力不足では再開しない
  await b.evaluate(`document.querySelector('.life-tab[data-tab="work"]').click()`);
  await sleep(60);
  await realClick(b, '[data-job-id="delivery"]');
  await sleep(120);
  check("with energy 0, clicking 配達員 does not reopen the game",
    await b.evaluate(`document.getElementById("delivery-game-overlay").style.display === "none"`));
  cleanErrors("full play section");

  /* ============================================================
     5. 途中終了（1件配達後にやめる）→ 基本給のみ
     ============================================================ */
  console.log("\n=== 5. Partial run: deliver 1 then quit ===");
  dive.start.length = 0; dive.collide.length = 0; dive.deliver.length = 0; dive.result.length = 0;
  await setupPage(b, { money: 1000, energy: 3, reputation: 50 });
  await openDelivery(b);
  await driveDelivery(b, { maxMs: 20000, stop: (s) => s.deliveredText === "1/6" });
  await sleep(60);
  const partialHud = await readHudDom(b);
  check("autopilot delivered 1 package (HUD 1/6, 0 collisions)", partialHud.delivered === "1/6" && partialHud.mistakes === "0/3", JSON.stringify(partialHud));
  await realClick(b, '[data-delivery-action="quit"]');
  await b.waitFor(`!!document.querySelector(".delivery-result")`, 3000);
  await sleep(80);
  const partResult = await readDeliveryResult(b);
  const partDbg = dive.result[dive.result.length - 1];
  check("partial quit result: 評価 C, 配達数 1/6, 給料 1,667円 (base 10000*1/6, no bonus), 途中終了表示",
    !!partResult && partResult.rank === "C" && partResult.delivered === "1 / 6件" && partResult.pay === "1,667円" && partResult.text.includes("途中終了") && partResult.text.includes("修行が必要"),
    JSON.stringify(partResult));
  check("partial quit log: delivered 1, mistakes 0, basePay 1667, penalty 0, bonus 0, totalPay 1667, quit true",
    !!partDbg && partDbg.delivered === 1 && partDbg.mistakes === 0 && partDbg.basePay === 1667 && partDbg.penalty === 0 && partDbg.bonus === 0 && partDbg.totalPay === 1667 && partDbg.quit === true,
    JSON.stringify(partDbg));
  const stPart = await readStoredState(b);
  check("partial quit state: money 2667, energy 0, transactions 1 (1667円, 配達:1/6), reputation unchanged 50",
    stPart.money === 2667 && stPart.energy === 0 && stPart.transactions.length === 1 && stPart.transactions[0].amount === 1667 &&
    stPart.transactions[0].description.includes("配達:1/6") && stPart.transactions[0].description.includes("評価:C") && stPart.reputation === 50,
    JSON.stringify({ money: stPart.money, energy: stPart.energy, tx: stPart.transactions, rep: stPart.reputation }));
  await sleep(1300);
  const stPart2 = await readStoredState(b);
  check("partial quit: no extra payment after waiting", stPart2.money === 2667 && stPart2.transactions.length === 1 && dive.result.length === 1, JSON.stringify({ money: stPart2.money, tx: stPart2.transactions.length, results: dive.result.length }));
  await realClick(b, '[data-delivery-action="close"]');
  await sleep(100);
  cleanErrors("partial run section");

  /* ============================================================
     6. 衝突3回で終了（衝突判定・無敵時間・評価・給料）
     ============================================================ */
  console.log("\n=== 6. Collisions: 3 hits end the game ===");
  dive.start.length = 0; dive.collide.length = 0; dive.deliver.length = 0; dive.result.length = 0;
  await setupPage(b, { money: 1000, energy: 3, reputation: 50 });
  await openDelivery(b);
  await sleep(500);
  await causeCollisions(b, dive, 3, 40000);
  await sleep(400);
  const crashHud = await readHudDom(b);
  check("3 collisions counted in HUD / log (HUD showed 1/3 and 2/3 mid-run, result screen shown at 3/3)",
    dive.collide.length === 3 && dive.collide.map((c) => c.mistakes).join(",") === "1,2,3" &&
    dive.hudSeen.includes("1/3") && dive.hudSeen.includes("2/3") && crashHud.result === true && dive.result[0] && dive.result[0].mistakes === 3,
    JSON.stringify({ logs: dive.collide, hudSeen: dive.hudSeen, hud: crashHud }));
  check("collision logs include obstacle type, lane, truckX, distance, elapsedMs",
    dive.collide.every((c) => (c.obstacleType === "car" || c.obstacleType === "cone") && typeof c.lane === "number" && typeof c.truckX === "number" && typeof c.distance === "number" && typeof c.elapsedMs === "number"),
    JSON.stringify(dive.collide));
  check("collisions are spaced at least ~1.2s apart (invulnerability after hit)",
    dive.collide.length === 3 && dive.collide[1].elapsedMs - dive.collide[0].elapsedMs >= 1100 && dive.collide[2].elapsedMs - dive.collide[1].elapsedMs >= 1100,
    JSON.stringify(dive.collide.map((c) => c.elapsedMs)));
  await b.waitFor(`!!document.querySelector(".delivery-result")`, 3000);
  const crashResult = await readDeliveryResult(b);
  const crashDbg = dive.result[dive.result.length - 1];
  const expCrash = crashDbg ? expectedDeliveryPay(crashDbg) : null;
  check("game ended exactly at 3 collisions with result screen (衝突数 3回)",
    !!crashResult && crashResult.mistakes === "3回" && !!crashDbg && crashDbg.quit === false && crashDbg.mistakes === 3 && crashDbg.maxMistakes === 3,
    JSON.stringify({ res: crashResult, dbg: crashDbg }));
  check("rank computed from delivered/mistakes (delivered<6 => rank C or lower)",
    !!crashDbg && (crashDbg.delivered >= 3 ? crashDbg.rank === "B" : (crashDbg.delivered >= 1 ? crashDbg.rank === "C" : crashDbg.rank === "D")) &&
    crashResult.rank === crashDbg.rank,
    JSON.stringify({ delivered: crashDbg && crashDbg.delivered, rank: crashDbg && crashDbg.rank }));
  check("salary accounts for delivered count and collision penalty (basePay - 900, bonus only if all delivered)",
    !!crashDbg && !!expCrash && crashDbg.penalty === 900 && crashDbg.basePay === expCrash.basePay && crashDbg.bonus === expCrash.bonus && crashDbg.totalPay === expCrash.totalPay && crashResult.pay === crashDbg.totalPay.toLocaleString() + "円",
    JSON.stringify({ dbg: crashDbg, exp: expCrash }));
  const stCrash = await readStoredState(b);
  check("collision run state: energy 0, reputation 50 -> 48, single transaction matching totalPay",
    stCrash.energy === 0 && stCrash.reputation === 48 && stCrash.transactions.length === 1 && stCrash.transactions[0].amount === crashDbg.totalPay && stCrash.money === 1000 + crashDbg.totalPay,
    JSON.stringify({ money: stCrash.money, energy: stCrash.energy, rep: stCrash.reputation, tx: stCrash.transactions, pay: crashDbg.totalPay }));
  await sleep(1400);
  const stCrash2 = await readStoredState(b);
  check("after collision end, no more collisions or payments while result screen is shown",
    dive.collide.length === 3 && dive.result.length === 1 && stCrash2.money === stCrash.money && stCrash2.transactions.length === 1,
    JSON.stringify({ collisions: dive.collide.length, results: dive.result.length, money: stCrash2.money }));
  await realClick(b, '[data-delivery-action="close"]');
  await sleep(100);
  cleanErrors("collision section");

  /* ============================================================
     7. 二重クリック・二重報酬・タイマー残存の防止
     ============================================================ */
  console.log("\n=== 7. Double click / double reward / cleanup ===");
  dive.start.length = 0; dive.collide.length = 0; dive.deliver.length = 0; dive.result.length = 0;
  await setupPage(b, { money: 1000, energy: 3, reputation: 50 });
  await openDelivery(b);
  const quitRect = await getRect(b, '[data-delivery-action="quit"]');
  for (let i = 0; i < 3; i++) {
    await b.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: quitRect.x, y: quitRect.y, button: "left", buttons: 1, clickCount: 1 });
    await b.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: quitRect.x, y: quitRect.y, button: "left", buttons: 0, clickCount: 1 });
  }
  await sleep(250);
  const dblResult = await readDeliveryResult(b);
  const stDbl = await readStoredState(b);
  check("triple-clicking quit: result screen shown once, single result log, single transaction (amount 0, 配達:0/6)",
    !!dblResult && dive.result.length === 1 && stDbl.transactions.length === 1 && stDbl.transactions[0].amount === 0 &&
    stDbl.money === 1000 && stDbl.energy === 0 && dblResult.pay === "0円" && dblResult.rank === "D",
    JSON.stringify({ results: dive.result.length, tx: stDbl.transactions, money: stDbl.money, energy: stDbl.energy, res: dblResult }));
  const closeRect = await getRect(b, '[data-delivery-action="close"]');
  for (let i = 0; i < 2; i++) {
    await b.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: closeRect.x, y: closeRect.y, button: "left", buttons: 1, clickCount: 1 });
    await b.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: closeRect.x, y: closeRect.y, button: "left", buttons: 0, clickCount: 1 });
  }
  await sleep(200);
  check("double-clicking close hides overlay safely without errors",
    await b.evaluate(`document.getElementById("delivery-game-overlay").style.display === "none"`));
  // 終了後にキーを押しても状態が変わらない（リスナー解除・タイマー停止）
  await holdKey(b, "ArrowRight", 300);
  await sleep(300);
  const stDbl2 = await readStoredState(b);
  check("after closing, keys/timers no longer change state (no extra logs/payments)",
    stDbl2.money === 1000 && stDbl2.transactions.length === 1 && dive.result.length === 1 && dive.start.length === 1,
    JSON.stringify({ money: stDbl2.money, tx: stDbl2.transactions.length, results: dive.result.length }));
  cleanErrors("double click section");

  /* ============================================================
     8. スマホ幅 375px + タッチ操作
     ============================================================ */
  console.log("\n=== 8. Mobile 375px + touch ===");
  await b.setViewport(375, 812);
  await b.cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  clearErrors();
  await setupPage(b, { money: 1000, energy: 3, reputation: 50 });
  check("mobile 375px: no horizontal overflow before opening", await b.evaluate(`document.documentElement.scrollWidth <= window.innerWidth + 1`));
  await openDelivery(b, realTap);
  const mLayout = await b.evaluate(`(() => {
    const modal = document.getElementById("delivery-game-modal").getBoundingClientRect();
    const canvas = document.getElementById("delivery-canvas").getBoundingClientRect();
    const leftBtn = document.querySelector('[data-delivery-action="left"]').getBoundingClientRect();
    const rightBtn = document.querySelector('[data-delivery-action="right"]').getBoundingClientRect();
    return {
      inner: window.innerWidth,
      scrollW: document.documentElement.scrollWidth,
      modalLeft: modal.left, modalRight: modal.right,
      canvasW: canvas.width, canvasH: canvas.height,
      btnH: rightBtn.height,
      btnGap: rightBtn.left - leftBtn.right,
    };
  })()`);
  check("mobile 375px: modal/canvas fit viewport without horizontal overflow",
    mLayout.scrollW <= mLayout.inner + 1 && mLayout.modalLeft >= 0 && mLayout.modalRight <= mLayout.inner + 1 && mLayout.canvasW <= mLayout.modalRight - mLayout.modalLeft,
    JSON.stringify(mLayout));
  check("mobile 375px: canvas keeps 360:540 aspect ratio and buttons are >=44px tall",
    Math.abs((mLayout.canvasW / mLayout.canvasH) - (360 / 540)) < 0.02 && mLayout.btnH >= 44,
    JSON.stringify(mLayout));
  const m0 = await readTruckCenter(b);
  await holdTouch(b, '[data-delivery-action="right"]', 420);
  const m1 = await readTruckCenter(b);
  check("mobile touch: holding right button moves truck right", m1 > m0 + 30, JSON.stringify({ m0, m1 }));
  await holdTouch(b, '[data-delivery-action="left"]', 420);
  const m2 = await readTruckCenter(b);
  check("mobile touch: holding left button moves truck left", m2 < m1 - 30, JSON.stringify({ m1, m2 }));
  // 配達完了まで少し走らせてから終了
  await realTap(b, '[data-delivery-action="quit"]');
  await b.waitFor(`!!document.querySelector(".delivery-result")`, 3000);
  await sleep(100);
  const mResult = await readDeliveryResult(b);
  const mFit = await b.evaluate(`(() => {
    const modal = document.getElementById("delivery-game-modal").getBoundingClientRect();
    return { overflow: document.documentElement.scrollWidth > window.innerWidth + 1, modalRight: modal.right, inner: window.innerWidth };
  })()`);
  check("mobile 375px: result screen shown on tap and fits viewport", !!mResult && mFit.overflow === false && mFit.modalRight <= mFit.inner + 1, JSON.stringify({ res: mResult && mResult.text, fit: mFit }));
  await realTap(b, '[data-delivery-action="close"]');
  await sleep(150);
  check("mobile 375px: close works via tap", await b.evaluate(`document.getElementById("delivery-game-overlay").style.display === "none"`));
  const stM = await readStoredState(b);
  check("mobile 375px: energy consumed (3 -> 0), single transaction recorded", stM.energy === 0 && stM.transactions.length === 1, JSON.stringify({ energy: stM.energy, tx: stM.transactions.length }));
  cleanErrors("mobile section");
  await b.cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false }).catch(() => {});
  await b.setViewport(1280, 900);

  console.log("\n========================================");
  console.log(`RESULT: PASS=${pass} / FAIL=${fail}`);
  if (failures.length) {
    console.log("FAILED:");
    failures.forEach((f) => console.log("  - " + f));
  }
  console.log("========================================");

  await b.close();
  process.exit(fail === 0 ? 0 : 1);
})().catch((err) => {
  console.error("TEST RUNNER ERROR:", err);
  process.exit(1);
});
