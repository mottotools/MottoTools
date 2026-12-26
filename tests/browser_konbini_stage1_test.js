/* ============================================================
   MottoTools 3Dコンビニ 第1段階 ブラウザ実動作テスト
   tools/konbini/index.html を単独起動し、表示・移動・レジ/お釣り・
   品出し・バックヤード/PC発注・セーブ/ロード・閉店/翌日・
   外部通信なし・既存UIへの影響を確認する。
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

const toNum = (s) => Number(String(s).replace(/[^\d]/g, ""));

const CLIP_PC = { x: 450, y: 300, width: 450, height: 400, scale: 1 };
const CLIP_MOBILE = { x: 80, y: 300, width: 200, height: 200, scale: 1 };

async function shot(b, clip = CLIP_PC) {
  const s = await b.cdp.send("Page.captureScreenshot", { format: "png", clip: clip });
  return `data:image/png;base64,${s.data}`;
}

async function imageStats(b, dataUri) {
  const expr = `(() => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      const colors = new Set();
      let sum = 0, sumSq = 0, n = 0;
      for (let i = 0; i < d.length; i += 16) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        colors.add((r >> 3) + ',' + (g >> 3) + ',' + (b >> 3));
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        sum += lum; sumSq += lum * lum; n++;
      }
      const mean = sum / n;
      resolve({ width: c.width, height: c.height, unique: colors.size, mean, std: Math.sqrt(Math.max(0, sumSq / n - mean * mean)) });
    };
    img.onerror = () => resolve({ error: 'image load failed' });
    img.src = ${JSON.stringify(dataUri)};
  }))()`;
  return b.evaluate(expr);
}

async function diffRatio(b, urlA, urlB) {
  const expr = `(() => new Promise((resolve) => {
    const ia = new Image(); const ib = new Image();
    ia.onload = () => {
      ib.onload = () => {
        const c = document.createElement('canvas');
        c.width = ia.width; c.height = ia.height;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(ia, 0, 0);
        const d1 = ctx.getImageData(0, 0, c.width, c.height).data;
        ctx.clearRect(0, 0, c.width, c.height);
        ctx.drawImage(ib, 0, 0);
        const d2 = ctx.getImageData(0, 0, c.width, c.height).data;
        let diff = 0;
        for (let i = 0; i < d1.length; i += 4) {
          if (Math.abs(d1[i] - d2[i]) + Math.abs(d1[i + 1] - d2[i + 1]) + Math.abs(d1[i + 2] - d2[i + 2]) > 30) diff++;
        }
        resolve(diff / (d1.length / 4));
      };
      ib.src = ${JSON.stringify(urlB)};
    };
    ia.src = ${JSON.stringify(urlA)};
  }))()`;
  return b.evaluate(expr);
}

async function pressKey(b, code, key, ms) {
  await b.evaluate(`((code, key) => window.dispatchEvent(new KeyboardEvent('keydown', { code, key, bubbles: true })))(${JSON.stringify(code)}, ${JSON.stringify(key)})`);
  await sleep(ms);
  await b.evaluate(`((code, key) => window.dispatchEvent(new KeyboardEvent('keyup', { code, key, bubbles: true })))(${JSON.stringify(code)}, ${JSON.stringify(key)})`);
  await sleep(100);
}

async function clickMouse(b, x, y) {
  await b.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
  await b.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
  await sleep(120);
}

async function poll(b, expression, timeoutMs = 10000, intervalMs = 200) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      if (await b.evaluate(expression)) return true;
    } catch (e) {}
    await sleep(intervalMs);
  }
  return false;
}

const NET_INJECTION = `(() => {
  window.__netCalls = [];
  const of = window.fetch;
  if (of) window.fetch = function(...args) { window.__netCalls.push('fetch ' + String(args[0])); return of.apply(this, args); };
  const ox = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, url) { window.__netCalls.push('xhr ' + url); return ox.apply(this, arguments); };
  const OW = window.WebSocket;
  if (OW) window.WebSocket = function(url) { window.__netCalls.push('ws ' + url); return new OW(url); };
  const OE = window.EventSource;
  if (OE) window.EventSource = function(url) { window.__netCalls.push('es ' + url); return new OE(url); };
})();`;

const PRODUCTS = [
  ["おにぎり", 138], ["サンドイッチ", 298], ["お弁当", 548], ["プリン", 168],
  ["お茶", 151], ["コーヒー", 127], ["アイス", 183], ["パン", 159],
  ["カップ麺", 214], ["ポテチ", 162], ["チョコ", 118], ["ティッシュ", 98]
];

const invTen = () => Object.fromEntries(PRODUCTS.map(([n]) => [n, 10]));

async function waitService(b, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const s = await b.evaluate(`({
      msg: document.getElementById('msg').textContent,
      heist: /強盗|通報/.test(document.getElementById('msg').textContent)
    })`).catch(() => ({ msg: "", heist: false }));
    if (s.heist) return { ok: false, heist: true };
    if (/スキャン/.test(s.msg)) return { ok: true };
    await sleep(250);
  }
  return { ok: false, heist: false };
}

async function waitForGameReady(b, timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const s = await b.evaluate(`document.getElementById('status').textContent`).catch(() => "");
    if (/所持金\s*[\d,]+円/.test(s)) return true;
    await sleep(200);
  }
  return false;
}

async function ensureRegisterPage(b) {
  for (let attempt = 0; attempt < 4; attempt++) {
    await b.evaluate(`localStorage.clear()`);
    await b.navigate("tools/konbini/index.html");
    await sleep(400);
    const r = await waitService(b, 20000);
    if (r.ok) return { ok: true, attempt: attempt + 1 };
    await sleep(500);
  }
  return { ok: false, attempt: 4 };
}

async function completeSale(b) {
  const statusBefore = await b.evaluate(`document.getElementById('status').textContent`);
  const beforeMoney = toNum((statusBefore.match(/所持金\s*([\d,]+)円/) || [0, 0])[1]);

  const points = [[685, 638], [609, 638], [533, 638], [457, 638]];
  let scanned = 0;
  let msg = "";
  for (let round = 0; round < 2; round++) {
    for (const [x, y] of points) {
      const state = await b.evaluate(`document.getElementById('msg').textContent`);
      if (/お会計/.test(state)) break;
      await clickMouse(b, x, y);
      await sleep(100);
      const s = await b.evaluate(`({
        lis: document.querySelectorAll('#game li').length,
        msg: document.getElementById('msg').textContent
      })`);
      scanned = s.lis;
      msg = s.msg;
      if (/お会計/.test(msg)) break;
    }
    if (/お会計/.test(msg)) break;
  }
  const scanOk = scanned > 0 && /お会計/.test(msg);
  check("レジ: 商品をスキャンできる（レジ横の商品クリック）",
    scanOk, `scanned=${scanned} msg=${msg}`);

  await b.evaluate(`(() => {
    const b = Array.from(document.querySelectorAll('#game button')).find(x => x.textContent === 'レジを開く');
    if (!b) throw new Error('レジを開く button not found');
    b.click();
  })()`);
  await sleep(400);

  const readPay = () => b.evaluate(`(() => {
    const big = document.querySelector('#game .big');
    const pre = Array.from(document.querySelectorAll('#game p')).find(p => p.textContent.includes('お預かり'));
    const change = Array.from(document.querySelectorAll('#game p')).find(p => p.textContent.includes('渡すお釣り'));
    return {
      big: big ? big.textContent : '',
      pre: pre ? pre.textContent : '',
      change: change ? change.textContent : ''
    };
  })()`);
  let pay = await readPay();
  for (let i = 0; i < 30 && !(pay.big && pay.pre && pay.change); i++) {
    await sleep(100);
    pay = await readPay();
  }
  const total = toNum(pay.big);
  const paid = toNum(pay.pre);
  const shownChange = toNum(pay.change);
  const expectedChange = paid - total;
  const payOk = total > 0 && paid >= total;
  const changeOk = shownChange === 0;
  check("レジ: 合計とお預かり額が表示される", payOk, JSON.stringify(pay));
  check("レジ: お釣り額の初期表示が0（選択前）", shownChange === 0,
    JSON.stringify({ expectedChange, shownChange, pay }));

  let remaining = expectedChange;
  for (const coin of [10000, 5000, 1000, 500, 100, 50, 10, 5, 1]) {
    let guard = 0;
    while (remaining >= coin && guard++ < 100) {
      const ok = await b.evaluate(`((coin) => {
        const want = coin.toLocaleString('ja-JP') + '円';
        const b = Array.from(document.querySelectorAll('#game button')).find(x => x.textContent === want);
        if (!b) return false;
        b.click();
        return true;
      })(${coin})`);
      if (!ok) throw new Error("coin button not found: " + coin);
      remaining -= coin;
      await sleep(60);
    }
  }
  const coinsOk = remaining === 0;
  check("レジ: お釣り用の硬貨を正しく選べる", coinsOk, { remaining });

  const payAfterCoins = await readPay();
  check("レジ: 選択したお釣りが目標額に一致", toNum(payAfterCoins.change) === expectedChange,
    JSON.stringify({ payAfterCoins, expectedChange }));

  await b.evaluate(`(() => {
    const b = Array.from(document.querySelectorAll('#game button')).find(x => x.textContent === 'お釣りを渡す');
    if (!b) throw new Error('お釣りを渡す button not found');
    b.click();
  })()`);
  await sleep(1200);

  const after = await b.evaluate(`({
    msg: document.getElementById('msg').textContent,
    score: (document.getElementById('score') || {}).textContent || '',
    status: document.getElementById('status').textContent
  })`);
  const afterMoney = toNum((after.status.match(/所持金\s*([\d,]+)円/) || [0, 0])[1]);
  const completedByMessage = /ありがとうございました/.test(after.msg);
  const completedByState = afterMoney === beforeMoney + total &&
    /ミス 0回/.test(after.score) && /接客 1人/.test(after.score);
  const completedOk = completedByMessage || completedByState;
  check("レジ: 会計完了（ありがとう、または売上/スコアで確認）", completedOk,
    JSON.stringify({ msg: after.msg, score: after.score, beforeMoney, total, afterMoney,
      completedByMessage, completedByState }));
  check("レジ: ミス0で接客済み", /ミス 0回/.test(after.score) && /接客 1人/.test(after.score), after.score);
  check("レジ: 売上が所持金に加算される", afterMoney === beforeMoney + total,
    { beforeMoney, total, afterMoney });
  return { ok: scanOk && payOk && changeOk && coinsOk && completedOk, total, paid, after,
    scanOk, payOk, changeOk, coinsOk, completedOk };
}

async function doRestock(b) {
  await sleep(4500); // 客の退店と棚の sold 化を待つ
  const beforeSave = await b.evaluate(`JSON.parse(localStorage.getItem('konbini-save'))`);
  const invTotal = (o) => Object.values(o.inv).reduce((a, b) => a + b, 0);
  const beforeInv = invTotal(beforeSave);

  await b.evaluate(`document.getElementById('stockBtn').click()`);

  let stocking = null;
  const start = Date.now();
  while (Date.now() - start < 15000) {
    stocking = await b.evaluate(`({
      hidden: document.getElementById('stockBar').hidden,
      msg: document.getElementById('stockMsg').textContent,
      panel: document.getElementById('panel').hidden,
      toolbar: document.getElementById('toolbar').hidden
    })`).catch(() => null);
    if (stocking && !stocking.hidden && /空き/.test(stocking.msg)) break;
    if (stocking && !stocking.hidden && /空いている棚はない/.test(stocking.msg)) {
      // 客の退店が遅い/ヒーストの可能性。少し待って再確認する
      await sleep(2000);
      stocking = await b.evaluate(`({
        hidden: document.getElementById('stockBar').hidden,
        msg: document.getElementById('stockMsg').textContent,
        panel: document.getElementById('panel').hidden,
        toolbar: document.getElementById('toolbar').hidden
      })`).catch(() => null);
      if (stocking && !stocking.hidden && /空き/.test(stocking.msg)) break;
    }
    if (!stocking || stocking.hidden) await sleep(400);
  }

  if (!stocking || stocking.hidden) return { ok: false, fatal: false, reason: "stock bar did not appear" };
  const hasEmpty = /空き/.test(stocking.msg);
  const noEmpty = /空いている棚はない/.test(stocking.msg);
  check("品出し: 空き棚とストックバーが表示される", hasEmpty || noEmpty, stocking);
  if (!hasEmpty) return { ok: false, fatal: false, reason: "no empty shelf yet (timing/heist)" };

  await b.evaluate(`document.getElementById('fillBtn').click()`);
  await sleep(900);
  const afterSave = await b.evaluate(`JSON.parse(localStorage.getItem('konbini-save'))`);
  const afterInv = invTotal(afterSave);
  if (!(afterInv < beforeInv)) {
    return { ok: false, fatal: true, reason: "fill did not decrease inventory", beforeInv, afterInv, stocking };
  }
  check("品出し: 棚を並べると倉庫在庫が減る（補充された）", true,
    { beforeInv, afterInv, diff: beforeInv - afterInv });

  await b.evaluate(`document.getElementById('backBtn').click()`);
  await sleep(400);
  const back = await b.evaluate(`({
    stockHidden: document.getElementById('stockBar').hidden,
    panelHidden: document.getElementById('panel').hidden,
    toolbarHidden: document.getElementById('toolbar').hidden
  })`);
  check("品出し: 通常画面に戻る", back.stockHidden && !back.panelHidden && !back.toolbarHidden, back);
  return { ok: back.stockHidden && !back.panelHidden && !back.toolbarHidden, beforeInv, afterInv };
}

async function registerScenario(b) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const ready = await ensureRegisterPage(b);
    if (!ready.ok) {
      console.log(`    接客開始待ち: attempt ${attempt + 1} failed`);
      continue;
    }
    let sale;
    try {
      sale = await completeSale(b);
    } catch (e) {
      return { ok: false, fatal: true, reason: "sale exception: " + e.message };
    }
    if (!sale.ok) return { ok: false, fatal: true, reason: "sale checks failed" };
    const restock = await doRestock(b);
    if (restock.ok) return { ok: true, attempt: attempt + 1, total: sale.total, ...restock };
    if (restock.fatal) return restock;
    // タイムアウト/ヒースト等の再試行対象
    console.log(`    品出しの再試行: attempt ${attempt + 1} (${restock.reason || "no empty"})`);
  }
  return { ok: false, fatal: false, reason: "register/restock retries exhausted" };
}

async function settleAfter(b, click, clip, timeout = 5000) {
  await click();
  const start = Date.now();
  let prev = null;
  let stable = 0;
  while (Date.now() - start < timeout) {
    await sleep(120);
    const now = await shot(b, clip);
    if (prev) {
      const d = await diffRatio(b, prev, now);
      if (d < 0.002) {
        stable++;
        if (stable >= 3) break;
      } else {
        stable = 0;
      }
    }
    prev = now;
  }
  return await shot(b, clip);
}

async function movementTest(b) {
  const base = await shot(b);
  const info0 = await b.evaluate(`({
    msg: document.getElementById('msg').textContent,
    status: document.getElementById('status').textContent
  })`);
  await pressKey(b, "KeyW", "w", 400);
  const afterW = await shot(b);
  await pressKey(b, "KeyS", "s", 400);
  const afterS = await shot(b);
  const afterReturn = await settleAfter(b, () => b.evaluate(`document.getElementById('returnBtn').click()`), CLIP_PC);
  const dW = await diffRatio(b, base, afterW);
  const dR = await diffRatio(b, base, afterReturn);
  const dWR = await diffRatio(b, afterW, afterReturn);
  const ok = dW > 0.2 && dR < 0.02 && dWR > 0.2;
  return { ok, dW, dR, dWR, info0 };
}

async function mobileAttempt(b) {
  await b.setViewport(375, 667);
  await b.navigate("tools/konbini/index.html");
  const ready = await waitForGameReady(b);
  await sleep(ready ? 500 : 2500);
  const info = await b.evaluate(`({
    vw: innerWidth, vh: innerHeight,
    padDisplay: getComputedStyle(document.getElementById('pad')).display,
    padRect: (() => { const r = document.getElementById('pad').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })(),
    buttons: Array.from(document.querySelectorAll('#pad button')).map(e => {
      const r = e.getBoundingClientRect();
      return { key: e.dataset.key, text: e.textContent, x: r.x, y: r.y, w: r.width, h: r.height };
    }),
    toolbarHidden: document.getElementById('toolbar').hidden,
    panelHidden: document.getElementById('panel').hidden,
    msg: document.getElementById('msg').textContent,
    status: document.getElementById('status').textContent
  })`);
  const layoutOk = info.vw === 375 && info.vh === 667 && info.padDisplay === "grid" &&
    info.buttons.length === 4 && !info.toolbarHidden && !info.panelHidden;

  const before = await shot(b, CLIP_MOBILE);
  const rect = await b.evaluate(`(() => {
    const e = document.querySelector('#pad [data-key="KeyD"]');
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);
  let diff = 0;
  if (rect) {
    await b.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: rect.x, y: rect.y, button: "left", clickCount: 1 });
    await sleep(450);
    await b.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: rect.x, y: rect.y, button: "left", clickCount: 1 });
    await sleep(200);
    const after = await shot(b, CLIP_MOBILE);
    diff = await diffRatio(b, before, after);
  }
  const afterReturn = await settleAfter(b, () => b.evaluate(`document.getElementById('returnBtn').click()`), CLIP_MOBILE);
  const diffReturn = await diffRatio(b, before, afterReturn);
  const ok = layoutOk && diff > 0.15 && diffReturn < 0.08;
  return { ok, layoutOk, diff, diffReturn, info, ready };
}

async function mobileTest(b) {
  let last = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    last = await mobileAttempt(b);
    if (last.ok) return last;
    console.log("    スマホ移動の再試行: attempt " + (attempt + 2));
    await b.navigate("tools/konbini/index.html");
    await waitForGameReady(b);
    await sleep(500);
  }
  return last;
}

async function openPC(b) {
  await b.evaluate(`document.getElementById('officeBtn').click()`);
  await sleep(500);
  await clickMouse(b, 640, 450);
  await sleep(400);
  return b.evaluate(`document.getElementById('pc').hidden`);
}

async function readPC(b) {
  return b.evaluate(`({
    hidden: document.getElementById('pc').hidden,
    money: (document.getElementById('pcMoney') || {}).textContent || '',
    text: document.getElementById('pcSheet').textContent
  })`);
}

async function pcOrderSaveLoad(b) {
  await b.evaluate(`localStorage.clear()`);
  await b.navigate("tools/konbini/index.html");
  await sleep(1200);
  const seed = JSON.stringify({ money: 100000, hired: 0, inv: invTen(), orders: [] });
  await b.evaluate(`localStorage.setItem('konbini-save', ${JSON.stringify(seed)})`);
  await b.navigate("tools/konbini/index.html");
  await sleep(2200);

  const loaded = await b.evaluate(`document.getElementById('status').textContent`);
  check("PC: セーブ読み込みで所持金100,000円", /所持金 100,000円/.test(loaded), loaded);

  const hidden = await openPC(b);
  check("PC: バックヤードからPCを開ける", hidden === false);
  const before = await readPC(b);
  check("PC: 所持金・バイト・発注画面", !before.hidden && /所持金 100,000円/.test(before.money) && /バイト 0\/3人/.test(before.text) && /発注/.test(before.text), before);

  await b.evaluate(`(() => {
    const b = Array.from(document.querySelectorAll('#pcSheet button')).find(x => x.textContent === '+10個 970円');
    if (!b) throw new Error('おにぎり発注ボタン not found');
    b.click();
  })()`);
  await sleep(500);
  const afterOrder = await readPC(b);
  const save1 = await b.evaluate(`JSON.parse(localStorage.getItem('konbini-save'))`);
  check("PC: 10個発注で所持金が減り、配達中になる",
    /所持金 99,030円/.test(afterOrder.money) && /配達中10/.test(afterOrder.text) &&
    save1.money === 99030 && save1.orders.length === 1 && save1.orders[0].name === "おにぎり" && save1.orders[0].n === 10,
    { money: afterOrder.money, orders: save1.orders });

  await b.evaluate(`(() => {
    const b = Array.from(document.querySelectorAll('#pcSheet button')).find(x => x.textContent === 'パソコンを閉じる');
    if (b) b.click();
  })()`);
  await sleep(300);
  await b.navigate("tools/konbini/index.html");
  await sleep(2200);
  const reloaded = await b.evaluate(`document.getElementById('status').textContent`);
  check("セーブ/ロード: リロード後も所持金99,030円", /所持金 99,030円/.test(reloaded), reloaded);

  const hidden2 = await openPC(b);
  const afterReload = await readPC(b);
  check("セーブ/ロード: リロード後もPCに発注（配達中10）と所持金が残る",
    hidden2 === false && /所持金 99,030円/.test(afterReload.money) && /配達中10/.test(afterReload.text),
    { money: afterReload.money, text: afterReload.text.slice(0, 200) });
  return { ok: true, money: afterReload.money };
}

async function deliveryTest(b) {
  await b.evaluate(`localStorage.clear()`);
  await b.navigate("tools/konbini/index.html");
  await sleep(800);
  const seed = JSON.stringify({
    money: 100000, hired: 0, inv: invTen(),
    orders: [{ name: "おにぎり", n: 10, t: 2 }]
  });
  await b.evaluate(`localStorage.setItem('konbini-save', ${JSON.stringify(seed)})`);
  await b.navigate("tools/konbini/index.html");
  await sleep(4500);
  const save = await b.evaluate(`JSON.parse(localStorage.getItem('konbini-save'))`);
  const ok = save.inv["おにぎり"] === 20 && save.orders.length === 0;
  check("発注: 配達タイマーが0で倉庫に到着し、保存が更新される", ok,
    { inv: save.inv["おにぎり"], orders: save.orders.length });
  return { ok, inv: save.inv["おにぎり"], orders: save.orders.length };
}

async function dayScenario(b) {
  await b.evaluate(`localStorage.clear()`);
  await b.navigate("tools/konbini/index.html");
  await sleep(1500);
  await b.evaluate(`document.getElementById('pauseBtn').click()`);
  await sleep(250);
  const paused = await b.evaluate(`document.getElementById('overlay').hidden`);
  check("一時停止: オーバーレイが表示される", paused === false);
  await b.evaluate(`document.getElementById('resumeBtn').click()`);
  await sleep(250);
  const resumed = await b.evaluate(`document.getElementById('overlay').hidden`);
  check("再開: オーバーレイが消える", resumed === true);

  await b.evaluate(`document.getElementById('closeBtn').click()`);
  await sleep(500);
  const day1 = await b.evaluate(`({
    hidden: document.getElementById('report').hidden,
    sheet: document.getElementById('sheet').textContent,
    buttons: Array.from(document.querySelectorAll('#sheet button')).map(x => x.textContent),
    day: window.getKonbiniGameResult().day
  })`);
  check("閉店: 1日目の結果が表示され、手動の翌日ボタンはない",
    !day1.hidden && /1日目の結果/.test(day1.sheet) && day1.buttons.length === 0 && day1.day === 1,
    JSON.stringify(day1).slice(0, 300));

  const advanced = await poll(b, `window.getKonbiniGameResult().day === 2 && document.getElementById('report').hidden`, 8000, 200);
  const next = await b.evaluate(`({
    hidden: document.getElementById('report').hidden,
    msg: document.getElementById('msg').textContent,
    day: window.getKonbiniGameResult().day
  })`);
  check("翌日: 自動的に結果が閉じられ「2日目、開店！」になる",
    advanced && next.hidden && next.day === 2 && /2日目、開店！/.test(next.msg), JSON.stringify(next));

  await b.evaluate(`document.getElementById('closeBtn').click()`);
  await sleep(500);
  const day2 = await b.evaluate(`({
    hidden: document.getElementById('report').hidden,
    sheet: document.getElementById('sheet').textContent
  })`);
  check("2日目: 再度閉店すると2日目の結果になる",
    !day2.hidden && /2日目の結果/.test(day2.sheet), day2.sheet.slice(0, 120));
  return { ok: true };
}

(async () => {
  const b = await launchBrowser();
  console.log("Browser:", b.chromePath);
  const allErrors = [];
  const takeErrors = () => {
    const e = b.state.exceptions.slice().concat(b.state.consoleErrors.slice());
    b.state.exceptions.length = 0;
    b.state.consoleErrors.length = 0;
    allErrors.push(...e);
    return e;
  };
  const isLocalRequest = (u) => u.startsWith(b.origin) || u.startsWith("data:") || u.startsWith("blob:");

  try {
    await b.cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: NET_INJECTION });

    console.log("\n=== 1. 起動・3D表示・CSP・外部通信 ===");
    await b.navigate("tools/konbini/index.html");
    await sleep(2500);
    const info = await b.evaluate(`({
      title: document.title,
      canvas: (() => { const c = document.querySelector('canvas'); return c ? { w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight } : null; })(),
      gl: (() => { const c = document.querySelector('canvas'); if (!c) return null; try { return (c.getContext('webgl2') ? 'webgl2' : (c.getContext('webgl') ? 'webgl' : null)); } catch (e) { return null; } })(),
      msg: document.getElementById('msg').textContent,
      status: document.getElementById('status').textContent,
      csp: (document.querySelector('meta[http-equiv="Content-Security-Policy"]') || {}).content || ""
    })`);
    check("起動: タイトル/キャンバス/WebGL2", info.title === "コンビニ店員になろう" && info.canvas && info.canvas.w > 0 && info.canvas.h > 0 && info.gl === "webgl2",
      JSON.stringify(info));
    check("CSP: 外部通信禁止（connect-src 'none'）",
      info.csp.includes("default-src 'none'") && info.csp.includes("connect-src 'none'"), info.csp);
    check("起動: メッセージ/ステータス表示", /開店/.test(info.msg) && /所持金/.test(info.status), { msg: info.msg, status: info.status });
    const netLoad = await b.evaluate(`window.__netCalls`);
    check("外部通信なし（ロード時: fetch/XHR/WebSocket/EventSource）", netLoad.length === 0, netLoad);
    check("外部通信なし（ロード時: ローカル以外のリクエスト）",
      b.state.requests.every(isLocalRequest), b.state.requests.filter((u) => !isLocalRequest(u)));
    const stats = await imageStats(b, await shot(b));
    console.log("render stats:", JSON.stringify(stats));
    check("3D店舗が描画されている（画面が非一様）",
      !stats.error && stats.unique > 50 && stats.std > 5, JSON.stringify(stats));
    takeErrors();

    console.log("\n=== 2. 移動（PC: W/Sとレジの位置へ） ===");
    const mv = await movementTest(b);
    check("移動: Wで前進し、S/レジの位置へで戻る", mv.ok, JSON.stringify({ dW: mv.dW, dR: mv.dR, dWR: mv.dWR }));
    takeErrors();

    console.log("\n=== 3. スマホ375px: D-pad ===");
    const mob = await mobileTest(b);
    check("スマホ375px: D-padで移動し、戻るボタンで復帰", mob.ok,
      JSON.stringify({ layoutOk: mob.layoutOk, diff: mob.diff, diffReturn: mob.diffReturn }));
    takeErrors();

    console.log("\n=== 4. レジ接客・お釣り・品出し ===");
    await b.setViewport(null);
    await b.navigate("tools/konbini/index.html");
    await sleep(800);
    const reg = await registerScenario(b);
    check("レジ接客・お釣り・品出しの一連の流れ", reg.ok, JSON.stringify(reg));
    takeErrors();

    console.log("\n=== 5. PC発注・セーブ/ロード・配達 ===");
    const pc = await pcOrderSaveLoad(b);
    check("PC発注・セーブ/ロード", pc.ok, JSON.stringify(pc));
    takeErrors();

    let del;
    try {
      del = await deliveryTest(b);
    } catch (e) {
      console.log("delivery test crashed, retrying in a fresh browser:", e.message);
      const b2 = await launchBrowser();
      try { del = await deliveryTest(b2); } finally { await b2.close(); }
    }
    check("発注: 配達タイマー満了で倉庫に到着", del.ok, JSON.stringify(del));
    takeErrors();

    console.log("\n=== 6. 一時停止・閉店・翌日 ===");
    const day = await dayScenario(b);
    check("一時停止/再開・閉店/翌日", day.ok, JSON.stringify(day));
    takeErrors();

    console.log("\n=== 7. 最終確認 ===");
    check("外部通信なし（全体）", (await b.evaluate(`window.__netCalls`)).length === 0, await b.evaluate(`window.__netCalls`));
    check("外部通信なし（現在のリクエストはローカル/データのみ）",
      b.state.requests.every(isLocalRequest), b.state.requests.filter((u) => !isLocalRequest(u)));
    check("ページの例外/コンソールエラーなし", allErrors.length === 0, allErrors.slice(0, 5).join(" | "));
  } finally {
    await b.close();
  }

  console.log(`\nRESULT: PASS=${pass} FAIL=${fail}`);
  if (fail > 0) {
    console.log("Failures:");
    for (const f of failures) console.log(" - " + f);
    process.exitCode = 1;
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});