/* ============================================================
   MottoTools 人生シミュレーター
   コンビニ店員（レジ接客）ミニゲーム 実ブラウザ操作テスト
   - 実際の画面クリック・タップのみで操作（内部関数の直接呼び出しなし）
   - 画像は透過WebP 2枚（背景・レジカウンター）を実際に読み込んで検証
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
const PRODUCTS = {
  onigiri: { name: "おにぎり", price: 150 },
  bread: { name: "パン", price: 200 },
  drink: { name: "飲み物", price: 160 },
  snack: { name: "お菓子", price: 130 },
  bento: { name: "お弁当", price: 550 },
  icecream: { name: "アイス", price: 180 },
};
const NAME_TO_ID = {};
Object.keys(PRODUCTS).forEach((id) => { NAME_TO_ID[PRODUCTS[id].name] = id; });
const DENOMS_DESC = [10000, 5000, 1000, 500, 100, 50, 10, 5, 1];
const PAYMENT_CANDIDATES = [500, 1000, 2000, 5000, 10000];
const TARGET_CUSTOMERS = 5;
const MAX_MISTAKES = 3;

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

/* ---------------- 実マウス / タッチ操作 ---------------- */
async function getRect(b, selector) {
  return b.evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    el.scrollIntoView({ block: "center", inline: "center" });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  })()`);
}

async function realClick(b, selector) {
  const rect = await getRect(b, selector);
  if (!rect) throw new Error("element not found: " + selector);
  await sleep(15);
  await b.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: rect.x, y: rect.y });
  await b.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: rect.x, y: rect.y, button: "left", buttons: 1, clickCount: 1 });
  await b.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: rect.x, y: rect.y, button: "left", buttons: 0, clickCount: 1 });
  await sleep(45);
}

async function doubleClick(b, selector) {
  const rect = await getRect(b, selector);
  if (!rect) throw new Error("element not found: " + selector);
  await sleep(15);
  await b.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: rect.x, y: rect.y });
  for (let i = 0; i < 2; i++) {
    await b.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: rect.x, y: rect.y, button: "left", buttons: 1, clickCount: 1 });
    await b.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: rect.x, y: rect.y, button: "left", buttons: 0, clickCount: 1 });
  }
  await sleep(45);
}

async function realTap(b, selector) {
  const rect = await getRect(b, selector);
  if (!rect) throw new Error("element not found: " + selector);
  await sleep(15);
  await b.cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: rect.x, y: rect.y }] });
  await sleep(25);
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

async function openConvenience(b, clickFn = realClick) {
  await b.evaluate(`document.querySelector('.life-tab[data-tab="work"]').click()`);
  await sleep(70);
  await clickFn(b, '[data-job-id="convenience"]');
  await b.waitFor(`document.getElementById("convenience-game-overlay").style.display !== "none" && !!document.getElementById("convenience-stage")`, 5000);
}

async function waitOrdering(b, timeoutMs = 6000) {
  await b.waitFor(`(() => {
    const btn = document.querySelector('[data-conv-action="select-item"]');
    const order = document.getElementById("convenience-order-text");
    return !!(btn && !btn.disabled && order && order.textContent.trim().length > 0);
  })()`, timeoutMs);
  await sleep(30);
}

async function waitResult(b, timeoutMs = 6000) {
  await b.waitFor(`!!document.querySelector(".convenience-result")`, timeoutMs);
  await sleep(70);
}

async function readUi(b) {
  return b.evaluate(`(() => {
    const t = (id) => { const el = document.getElementById(id); return el ? el.textContent : null; };
    const btn = document.querySelector('[data-conv-action="select-item"]');
    const addBtn = document.getElementById("convenience-add-btn");
    const coinBtn = document.querySelector('[data-conv-action="give-money"]');
    const cust = document.getElementById("convenience-customer");
    const timer = document.getElementById("convenience-timer");
    const fill = document.getElementById("convenience-timer-fill");
    const bubbleEl = document.getElementById("convenience-bubble");
    return {
      served: t("convenience-served"), mistakes: t("convenience-mistakes"),
      timerLabel: t("convenience-timer-label"), feedback: t("convenience-feedback"),
      timerWarning: !!(timer && timer.classList.contains("convenience-timer--warning")),
      timerFill: fill ? parseFloat(fill.style.width) : null,
      cart: t("convenience-cart"), total: t("convenience-total"), payment: t("convenience-payment"), change: t("convenience-change"),
      order: t("convenience-order-text"), selected: t("convenience-selected"),
      itemEnabled: !!(btn && !btn.disabled), addEnabled: !!(addBtn && !addBtn.disabled), coinEnabled: !!(coinBtn && !coinBtn.disabled),
      customerClass: cust ? cust.className : null, customerText: cust ? cust.textContent : null,
      bubble: bubbleEl ? bubbleEl.innerText : "",
      bubblePayment: t("convenience-bubble-payment"),
      overlayDisplay: document.getElementById("convenience-game-overlay").style.display,
    };
  })()`);
}

async function readResult(b) {
  return b.evaluate(`(() => {
    const root = document.querySelector(".convenience-result");
    if (!root) return null;
    const t = (id) => { const el = document.getElementById(id); return el ? el.textContent : ""; };
    return {
      text: root.innerText,
      rank: t("convenience-result-rank"), served: t("convenience-result-served"),
      mistakes: t("convenience-result-mistakes"), avg: t("convenience-result-avg"), pay: t("convenience-result-pay"),
    };
  })()`);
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

function parseOrder(text) {
  if (!text) return [];
  return text.split(" / ").map((part) => {
    const m = part.trim().match(/^(.+?) ×(\d+)$/);
    if (!m) return null;
    const id = NAME_TO_ID[m[1]];
    if (!id) return null;
    return { id: id, qty: parseInt(m[2], 10) };
  });
}

function expectedPayment(total) {
  for (let i = 0; i < PAYMENT_CANDIDATES.length; i++) {
    if (PAYMENT_CANDIDATES[i] > total) return PAYMENT_CANDIDATES[i];
  }
  return PAYMENT_CANDIDATES[PAYMENT_CANDIDATES.length - 1];
}

function coinPlan(change) {
  const plan = [];
  let left = change;
  DENOMS_DESC.forEach((d) => {
    while (left >= d) { plan.push(d); left -= d; }
  });
  return plan;
}

function itemSel(id) {
  return `[data-conv-action="select-item"][data-item-id="${id}"]`;
}
function coinSel(amount) {
  return `[data-conv-action="give-money"][data-amount="${amount}"]`;
}

async function isItemSelected(b, id) {
  return b.evaluate(`(() => { const el = document.querySelector(${JSON.stringify(itemSel(id))}); return !!(el && el.classList.contains("convenience-item-btn--selected")); })()`);
}

async function readStageImages(b) {
  return b.evaluate(`(() => {
    const stage = document.getElementById("convenience-stage");
    if (!stage) return null;
    const bg = stage.querySelector(".convenience-stage__bg");
    const reg = stage.querySelector(".convenience-stage__register");
    const slot = stage.querySelector(".convenience-slot");
    const bubble = stage.querySelector(".convenience-bubble");
    const cust = document.getElementById("convenience-customer");
    const sr = stage.getBoundingClientRect();
    function info(img) {
      const r = img.getBoundingClientRect();
      const cs = getComputedStyle(img);
      return {
        src: img.getAttribute("src"), complete: img.complete, nw: img.naturalWidth, nh: img.naturalHeight,
        w: r.width, h: r.height, left: r.left - sr.left, top: r.top - sr.top, z: cs.zIndex, fit: cs.objectFit,
      };
    }
    function alphaAt(img, x, y) {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0);
      return ctx.getImageData(x, y, 1, 1).data[3];
    }
    const kids = Array.from(stage.children).map((el) => el.className || el.id || el.tagName);
    let custRect = null;
    if (cust) {
      const cr = cust.getBoundingClientRect();
      custRect = { left: cr.left - sr.left, right: cr.right - sr.left, top: cr.top - sr.top, bottom: cr.bottom - sr.top, width: cr.width, height: cr.height };
    }
    return {
      stage: { w: sr.width, h: sr.height, cw: stage.clientWidth, ch: stage.clientHeight, bg: getComputedStyle(stage).backgroundColor, aspect: getComputedStyle(stage).aspectRatio },
      bg: info(bg), reg: info(reg), slotZ: getComputedStyle(slot).zIndex, bubbleZ: getComputedStyle(bubble).zIndex,
      kids: kids, custRect: custRect,
      bgAlphaTopLeft: alphaAt(bg, 2, 2), bgAlphaBottomMiddle: alphaAt(bg, 227, 300),
      regAlphaTopLeft: alphaAt(reg, 2, 2), regAlphaTopMiddle: alphaAt(reg, 227, 20),
      regAlphaCounterLeft: alphaAt(reg, 100, 265), regAlphaCounterMid: alphaAt(reg, 227, 300),
    };
  })()`);
}

async function readEnteringCustomer(b) {
  return b.evaluate(`(() => {
    const c = document.getElementById("convenience-customer");
    if (!c) return null;
    const stage = document.getElementById("convenience-stage");
    if (!stage) return null;
    const r = c.getBoundingClientRect();
    const sr = stage.getBoundingClientRect();
    const cs = getComputedStyle(c);
    const btn = document.querySelector('[data-conv-action="select-item"]');
    return {
      cls: c.className, animationName: cs.animationName, transform: cs.transform, opacity: parseFloat(cs.opacity),
      left: r.left - sr.left, right: r.right - sr.left, top: r.top - sr.top, bottom: r.bottom - sr.top,
      stageW: sr.width, stageH: sr.height,
      ordering: !!(btn && !btn.disabled && document.getElementById("convenience-order-text")),
    };
  })()`);
}

/* ---------------- 注文投入ヘルパー ---------------- */
async function addOrderItems(b, items, options = {}) {
  // items: [{id, qty}] を UI クリックだけでレジに追加する。追加後の合計金額を返す。
  let total = 0;
  let added = 0;
  const totalNeeded = items.reduce((a, it) => a + it.qty, 0);
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const p = PRODUCTS[it.id];
    for (let n = 0; n < it.qty; n++) {
      await realClick(b, itemSel(it.id));
      const afterSelect = await readUi(b);
      if (options.checkSelection && added === 0) {
        const selectedOk = afterSelect.selected && afterSelect.selected.includes(p.name) && afterSelect.selected.includes("¥" + p.price.toLocaleString());
        const clsOk = await isItemSelected(b, it.id);
        check("selecting an item highlights it and shows 選択中 with name/price", !!selectedOk && clsOk, JSON.stringify({ selected: afterSelect.selected, clsOk: clsOk }));
      }
      await realClick(b, '[data-conv-action="add-item"]');
      total += p.price;
      added++;
      const afterAdd = await readUi(b);
      if (added < totalNeeded) {
        const cartOk = afterAdd.cart && afterAdd.cart.includes(p.name + " ×" + (n + 1)) && afterAdd.total === "¥" + total.toLocaleString();
        check("after adding " + p.name + " (" + added + "/" + totalNeeded + "): cart shows item and 合計 = ¥" + total.toLocaleString(),
          !!cartOk && afterAdd.itemEnabled === true && afterAdd.coinEnabled === false, JSON.stringify({ cart: afterAdd.cart, total: afterAdd.total, itemEnabled: afterAdd.itemEnabled }));
      } else {
        // 最後の商品を追加すると自動で支払いフェーズへ
        if (options.doubleClickLastAdd) {
          // 完了直後にもう一度「レジに追加」をクリックしても（ボタンは disabled）二重加算されない
          await realClick(b, '[data-conv-action="add-item"]');
          const afterExtra = await readUi(b);
          check("clicking レジに追加 again right after completion does not double-add the item",
            afterExtra.total === "¥" + total.toLocaleString() && afterExtra.coinEnabled === true && afterExtra.addEnabled === false,
            JSON.stringify({ total: afterExtra.total, coinEnabled: afterExtra.coinEnabled, addEnabled: afterExtra.addEnabled }));
        }
      }
    }
  }
  return total;
}

/* ============================================================ */
(async () => {
  const b = await launchBrowser();
  console.log("Browser:", b.chromePath);
  console.log("Server:", b.baseUrl);

  const conv = { start: [], arrive: [], payment: [], success: [], mistake: [], timeout: [], result: [] };
  b.cdp.on("Runtime.consoleAPICalled", (params) => {
    if (params.type !== "log" || !params.args || params.args.length < 2) return;
    const key = params.args[0].value;
    const raw = params.args[1].value;
    if (typeof raw !== "string") return;
    let parsed;
    try { parsed = JSON.parse(raw); } catch (e) { return; }
    const entry = { t: Date.now(), data: parsed };
    if (key === "[ConvenienceGame] 開始") conv.start.push(entry);
    else if (key === "[ConvenienceGame] お客様来店") conv.arrive.push(entry);
    else if (key === "[ConvenienceGame] 支払額表示") conv.payment.push(entry);
    else if (key === "[ConvenienceGame] 接客成功") conv.success.push(entry);
    else if (key === "[ConvenienceGame] ミス") conv.mistake.push(entry);
    else if (key === "[ConvenienceGame] 接客失敗") conv.timeout.push(entry);
    else if (key === "[ConvenienceGame] 結果") conv.result.push(entry);
  });

  function clearConvLogs() {
    Object.keys(conv).forEach((k) => { conv[k].length = 0; });
  }
  function clearErrors() { b.state.exceptions.length = 0; b.state.consoleErrors.length = 0; }
  function cleanErrors(label) {
    check(label + ": no exceptions / console errors",
      b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0,
      b.state.exceptions.concat(b.state.consoleErrors).join(" | "));
    clearErrors();
  }

  /* ============================================================
     1. 起動・店内ステージ画像・お客様の横からの登場・注文表示
     ============================================================ */
  console.log("\n=== 1. Start / stage images / customer enters from side / order display ===");
  clearErrors();
  clearConvLogs();
  await setupPage(b, { money: 1000, energy: 3, reputation: 50 });
  const jobsInfo = await b.evaluate(`Array.from(document.querySelectorAll("[data-job-id]")).map((el) => ({ id: el.getAttribute("data-job-id"), disabled: el.disabled }))`);
  check("job list still has 7 jobs incl. convenience/delivery/restaurant (all three selectable)",
    jobsInfo.length === 7 && ["convenience", "restaurant", "delivery"].every((id) => jobsInfo.some((j) => j.id === id && !j.disabled)),
    JSON.stringify(jobsInfo));

  // お客様が横から登場する瞬間を捕まえるため、クリック直後からポーリングする
  await b.evaluate(`document.querySelector('.life-tab[data-tab="work"]').click()`);
  await sleep(70);
  await realClick(b, '[data-job-id="convenience"]');
  let enteringSample = null;
  {
    const deadline = Date.now() + 2500;
    while (Date.now() < deadline && !enteringSample) {
      const s = await readEnteringCustomer(b);
      if (s) enteringSample = s;
      else await sleep(12);
    }
  }
  check("customer element appears while phase is entering (animation convenience-enter, opacity < 1 or shifted right)",
    !!enteringSample && enteringSample.cls.includes("convenience-customer--entering") && enteringSample.animationName === "convenience-enter",
    JSON.stringify(enteringSample && { cls: enteringSample.cls, anim: enteringSample.animationName, transform: enteringSample.transform, opacity: enteringSample.opacity }));
  check("start log emitted once with targetCustomers=5 / maxMistakes=3",
    conv.start.length === 1 && conv.start[0].data.targetCustomers === 5 && conv.start[0].data.maxMistakes === 3, JSON.stringify(conv.start.map((e) => e.data)));

  await waitOrdering(b);
  const firstUi = await readUi(b);
  const resting = await readEnteringCustomer(b);
  check("customer reaches the counter: entering class removed, waiting class applied, fully visible (opacity 1)",
    !!resting && resting.cls.includes("convenience-customer--waiting") && resting.opacity === 1 && resting.ordering === true,
    JSON.stringify(resting && { cls: resting.cls, opacity: resting.opacity, ordering: resting.ordering }));
  check("customer entered from the right side (entering position is right of resting position)",
    !!enteringSample && !!resting &&
    ((parseFloat(enteringSample.transform.replace(/^matrix\(([^)]+)\)$/, "$1").split(",")[4] || "0")) > 10 || enteringSample.left > resting.left + 10 || enteringSample.opacity < 1),
    JSON.stringify({ entering: enteringSample && { left: enteringSample.left, transform: enteringSample.transform, opacity: enteringSample.opacity }, resting: resting && { left: resting.left, opacity: resting.opacity } }));
  check("initial HUD: 対応 0/5, ミス 0/3; no energy/money change before finishing",
    firstUi.served === "0/5" && firstUi.mistakes === "0/3" && conv.start.length === 1, JSON.stringify({ served: firstUi.served, mistakes: firstUi.mistakes }));
  {
    const st = await readStoredState(b);
    check("starting the game does not consume energy or pay salary yet (state: energy 3, money 1000, tx 0)",
      st.energy === 3 && st.money === 1000 && st.transactions.length === 0, JSON.stringify({ energy: st.energy, money: st.money, tx: st.transactions.length }));
  }

  // 画像の読み込み・透過・重ね順・縦横比
  const img = await readStageImages(b);
  check("both images loaded from the specified paths (bg / register); natural size 454x340",
    !!img && img.bg.complete && img.reg.complete && img.bg.nw === 454 && img.bg.nh === 340 && img.reg.nw === 454 && img.reg.nh === 340 &&
    img.bg.src === "../assets/images/convenience-store-background.webp" && img.reg.src === "../assets/images/convenience-store-register.webp",
    JSON.stringify(img && { bg: img.bg, reg: img.reg }));
  check("transparency preserved: bg alpha=255 at top-left / 0 at transparent bottom; register alpha=0 at top / 255 on counter",
    !!img && img.bgAlphaTopLeft === 255 && img.bgAlphaBottomMiddle === 0 && img.regAlphaTopLeft === 0 && img.regAlphaTopMiddle === 0 && img.regAlphaCounterLeft === 255 && img.regAlphaCounterMid === 255,
    JSON.stringify(img && { bgTopLeft: img.bgAlphaTopLeft, bgBottomMid: img.bgAlphaBottomMiddle, regTopLeft: img.regAlphaTopLeft, regTopMid: img.regAlphaTopMiddle, regCounterLeft: img.regAlphaCounterLeft, regCounterMid: img.regAlphaCounterMid }));
  check("both images fill the stage content box (inside the 1px border) with 454:340 aspect ratio, same rect, object-fit contain, stage aspect-ratio 454 / 340",
    !!img && Math.abs(img.stage.w / img.stage.h - 454 / 340) < 0.02 &&
    Math.abs(img.bg.w - img.stage.cw) < 1 && Math.abs(img.bg.h - img.stage.ch) < 1 &&
    Math.abs(img.reg.w - img.stage.cw) < 1 && Math.abs(img.reg.h - img.stage.ch) < 1 &&
    Math.abs(img.bg.w - img.reg.w) < 0.5 && Math.abs(img.bg.h - img.reg.h) < 0.5 &&
    img.bg.fit === "contain" && img.reg.fit === "contain" && img.stage.aspect.replace(/\s/g, "") === "454/340" &&
    Math.abs(img.bg.w / img.bg.h - 454 / 340) < 0.02 && Math.abs(img.reg.w / img.reg.h - 454 / 340) < 0.02,
    JSON.stringify({ stage: img && img.stage, bg: img && { w: img.bg.w, h: img.bg.h, fit: img.bg.fit }, reg: img && { w: img.reg.w, h: img.reg.h, fit: img.reg.fit } }));
  check("layer order: background(0) < customer slot(1) < register(2) < speech bubble(3), and DOM order is bg → slot → register → bubble",
    !!img && img.bg.z === "0" && img.slotZ === "1" && img.reg.z === "2" && img.bubbleZ === "3" &&
    img.kids[0].includes("convenience-stage__bg") && img.kids[1] === "convenience-slot" && img.kids[2].includes("convenience-stage__register") && img.kids[3].includes("convenience-bubble"),
    JSON.stringify(img && { z: [img.bg.z, img.slotZ, img.reg.z, img.bubbleZ], kids: img.kids }));
  check("customer stands behind the counter inside the stage (horizontally inside stage, bottom around counter height)",
    !!img && !!img.custRect && img.custRect.left > 0 && img.custRect.right < img.stage.w && img.custRect.bottom <= img.stage.h &&
    img.custRect.left > img.stage.w * 0.2 && img.custRect.left < img.stage.w * 0.5 && img.custRect.bottom > img.stage.h * 0.6,
    JSON.stringify(img && { cust: img.custRect, stage: img.stage }));
  check("stage keeps warm background color visible through transparent areas (#e8dcc8 = rgb(232, 220, 200))",
    !!img && img.stage.bg === "rgb(232, 220, 200)", img && img.stage.bg);

  // 注文表示と待ち時間タイマー
  const firstOrder = parseOrder(firstUi.order);
  const firstKinds = firstOrder.filter(Boolean).length;
  const firstQty = firstOrder.reduce((a, o) => a + (o ? o.qty : 0), 0);
  check("first customer's order is displayed in the bubble (1 kind / 2 items at served=0)",
    firstOrder.every(Boolean) && firstKinds === 1 && firstQty === 2 && firstUi.bubble.includes("ご購入商品") && firstUi.bubble.includes("×"),
    JSON.stringify({ order: firstUi.order, bubble: firstUi.bubble }));
  const arrival0 = conv.arrive[0];
  check("arrival log: customerIndex 1, served 0, patienceMs 15000, total/payment/change consistent with displayed order",
    !!arrival0 && arrival0.data.customerIndex === 1 && arrival0.data.served === 0 && arrival0.data.patienceMs === 15000 &&
    arrival0.data.total === firstOrder.reduce((a, o) => a + PRODUCTS[o.id].price * o.qty, 0) &&
    arrival0.data.payment === expectedPayment(arrival0.data.total) && arrival0.data.change === arrival0.data.payment - arrival0.data.total,
    JSON.stringify({ log: arrival0 && arrival0.data, parsed: firstOrder }));
  {
    const t1 = parseFloat((firstUi.timerLabel || "").replace("残り時間: ", ""));
    const fill1 = firstUi.timerFill;
    await sleep(500);
    const middle = await readUi(b);
    const t2 = parseFloat((middle.timerLabel || "").replace("残り時間: ", ""));
    const fill2 = middle.timerFill;
    check("waiting timer counts down (label decreases and bar width shrinks) starting from ~15.0s; no warning class yet",
      t1 > 14.0 && t1 <= 15.1 && t2 < t1 && t2 > t1 - 1.5 && fill2 < fill1 && fill1 > 90 && fill2 < 100 && middle.timerWarning === false,
      JSON.stringify({ t1, t2, fill1, fill2, label2: middle.timerLabel }));
  }
  cleanErrors("start section");

  /* ============================================================
     2. フル勤務（5人正解・ミス0）→ 評価S・給料12,000円・進行による増加
     ============================================================ */
  console.log("\n=== 2. Full shift: serve 5 customers perfectly -> rank S / 12,000円 ===");
  let totalServed = 0;
  const displayedOrders = [];
  for (let i = 0; i < TARGET_CUSTOMERS; i++) {
    if (i > 0) {
      // 次のお客様も横から登場する（entering アニメーションが再度付与される）
      await b.waitFor(`!!document.querySelector(".convenience-customer--entering")`, 6000);
    }
    await waitOrdering(b);
    const ui = await readUi(b);
    const items = parseOrder(ui.order);
    const kindCount = items.filter(Boolean).length;
    const qtyCount = items.reduce((a, o) => a + (o ? o.qty : 0), 0);
    const expKinds = i < 2 ? 1 : (i < 4 ? 2 : 3);
    const expQty = Math.min(6, 2 + Math.floor(i / 2));
    const expPatience = Math.max(8000, 15000 - i * 1300);
    const arr = conv.arrive[i];
    displayedOrders.push(items);
    check("customer " + (i + 1) + ": order has " + expKinds + " kind(s) / " + expQty + " item(s) (difficulty grows with served=" + i + ")",
      items.every(Boolean) && kindCount === expKinds && qtyCount === expQty && ui.bubble.includes("ご購入商品"),
      JSON.stringify({ served: i, orderText: ui.order, items: items }));
    check("customer " + (i + 1) + ": arrival log matched (served=" + i + ", customerIndex=" + (i + 1) + ", patienceMs=" + expPatience + ", order/total/payment/change)",
      !!arr && arr.data.served === i && arr.data.customerIndex === i + 1 && arr.data.patienceMs === expPatience &&
      JSON.stringify(arr.data.order) === JSON.stringify(items.map((o) => ({ itemId: o.id, qty: o.qty }))) &&
      arr.data.total === items.reduce((a, o) => a + PRODUCTS[o.id].price * o.qty, 0) &&
      arr.data.payment === expectedPayment(arr.data.total) && arr.data.change === arr.data.payment - arr.data.total,
      JSON.stringify({ log: arr && arr.data, items: items }));
    check("customer " + (i + 1) + ": HUD shows 対応 " + i + "/5, ミス 0/3; item buttons enabled / coin buttons disabled while ordering",
      ui.served === i + "/5" && ui.mistakes === "0/3" && ui.itemEnabled === true && ui.addEnabled === true && ui.coinEnabled === false &&
      ui.payment === "-" && ui.change === "¥0",
      JSON.stringify({ served: ui.served, mistakes: ui.mistakes, itemEnabled: ui.itemEnabled, addEnabled: ui.addEnabled, coinEnabled: ui.coinEnabled, payment: ui.payment, change: ui.change }));
    {
      const tNow = parseFloat((ui.timerLabel || "").replace("残り時間: ", ""));
      check("customer " + (i + 1) + ": countdown starts near " + (expPatience / 1000).toFixed(0) + "s (shorter for later customers)",
        tNow > expPatience / 1000 - 1.0 && tNow <= expPatience / 1000 + 0.1, JSON.stringify({ label: ui.timerLabel, expectedSec: expPatience / 1000 }));
    }

    // 注文どおりに商品を選択→レジに追加（最初の客の最後の追加直後に二重クリック対策も検証）
    const addedTotal = await addOrderItems(b, items, { checkSelection: i === 0, doubleClickLastAdd: i === 0 });
    const expectedTotal = arr.data.total;
    check("customer " + (i + 1) + ": added total equals order total ¥" + expectedTotal.toLocaleString(), addedTotal === expectedTotal, JSON.stringify({ addedTotal: addedTotal, expected: expectedTotal }));

    // 支払いフェーズ
    const payUi = await readUi(b);
    const expPay = arr.data.payment;
    const expChange = arr.data.change;
    check("customer " + (i + 1) + ": payment phase shows 合計 ¥" + expectedTotal.toLocaleString() + " / お預かり ¥" + expPay.toLocaleString() + " / お釣り合計 ¥0; item & add disabled, coins enabled",
      payUi.total === "¥" + expectedTotal.toLocaleString() && payUi.payment === "¥" + expPay.toLocaleString() && payUi.change === "¥0" &&
      payUi.itemEnabled === false && payUi.addEnabled === false && payUi.coinEnabled === true &&
      payUi.bubblePayment === "お預かり: ¥" + expPay.toLocaleString() && payUi.feedback.includes("お預かり"),
      JSON.stringify({ total: payUi.total, payment: payUi.payment, change: payUi.change, itemEnabled: payUi.itemEnabled, addEnabled: payUi.addEnabled, coinEnabled: payUi.coinEnabled, bubblePayment: payUi.bubblePayment }));
    const payLog = conv.payment[conv.payment.length - 1];
    check("customer " + (i + 1) + ": 支払額表示 log has total/payment/change/cartTotal matching UI",
      !!payLog && payLog.data.total === expectedTotal && payLog.data.payment === expPay && payLog.data.change === expChange && payLog.data.cartTotal === expectedTotal && payLog.data.customerIndex === i + 1,
      JSON.stringify(payLog && payLog.data));

    // お釣りを硬貨・紙幣ボタンで渡す（合計はリアルタイム表示）
    const plan = coinPlan(expChange);
    let running = 0;
    for (let k = 0; k < plan.length; k++) {
      const isLast = k === plan.length - 1;
      if (isLast && i === 0) await doubleClick(b, coinSel(plan[k]));
      else await realClick(b, coinSel(plan[k]));
      running += plan[k];
      if (!isLast) {
        const mid = await readUi(b);
        check("customer " + (i + 1) + ": お釣り合計 updates in real time after " + plan[k] + "円 coin (¥" + running.toLocaleString() + ") and matches feedback",
          mid.change === "¥" + running.toLocaleString() && mid.feedback.includes("お釣り合計: " + running.toLocaleString() + "円") && mid.coinEnabled === true,
          JSON.stringify({ change: mid.change, feedback: mid.feedback, running: running }));
      }
    }
    totalServed = i + 1;
    check("customer " + (i + 1) + ": success log emitted once (served=" + totalServed + ", mistakes=0, given=" + expChange + ", responseMs within limit)",
      conv.success.length === totalServed && conv.success[i].data.served === totalServed && conv.success[i].data.mistakes === 0 &&
      conv.success[i].data.given === expChange && conv.success[i].data.change === expChange && conv.success[i].data.responseMs > 0 && conv.success[i].data.responseMs <= 8000,
      JSON.stringify(conv.success[i] && conv.success[i].data));

    if (i < TARGET_CUSTOMERS - 1) {
      // 正解すると次の客へ（退店アニメーション → 次のお客様）
      const after = await readUi(b);
      check("customer " + (i + 1) + ": after correct change the customer leaves (leaving class, thank-you bubble) and HUD shows 対応 " + totalServed + "/5",
        !!after.customerClass && after.customerClass.includes("convenience-customer--leaving") && after.bubble.includes("ありがとうございました") && after.served === totalServed + "/5",
        JSON.stringify({ cls: after.customerClass, bubble: after.bubble, served: after.served }));
    }
  }
  await waitResult(b);
  const sResult = await readResult(b);
  const sLog = conv.result[0];
  check("full shift result screen: rank S, 対応 5/5人, ミス 0回, pay 12,000円, label スピードと正確さが抜群",
    !!sResult && sResult.rank === "S" && sResult.served === "5 / 5人" && sResult.mistakes === "0回" && sResult.pay === "12,000円" &&
    sResult.text.includes("勤務終了！") && !sResult.text.includes("途中終了") && sResult.text.includes("スピードと正確さが抜群！") &&
    sResult.text.includes("基本給 8,000円 − ミスペナルティ 0円 + ボーナス 4,000円"),
    JSON.stringify(sResult));
  check("result log: served 5, mistakes 0, timeouts 0, rank S, base 8000, basePay 8000, penalty 0, bonus 4000, totalPay 12000, avg <= 8000ms, 5 response times",
    !!sLog && sLog.data.served === 5 && sLog.data.target === 5 && sLog.data.mistakes === 0 && sLog.data.timeouts === 0 && sLog.data.quit === false &&
    sLog.data.rank === "S" && sLog.data.base === 8000 && sLog.data.basePay === 8000 && sLog.data.penalty === 0 && sLog.data.bonus === 4000 && sLog.data.totalPay === 12000 &&
    sLog.data.avgResponseMs > 0 && sLog.data.avgResponseMs <= 8000 && sLog.data.responseTimes.length === 5,
    JSON.stringify(sLog && sLog.data));
  check("all logs collected for the 5 customers: 1 start, 5 arrivals, 5 payments, 5 successes, 0 mistakes, 0 timeouts, 1 result",
    conv.start.length === 1 && conv.arrive.length === 5 && conv.payment.length === 5 && conv.success.length === 5 && conv.mistake.length === 0 && conv.timeout.length === 0 && conv.result.length === 1,
    JSON.stringify({ start: conv.start.length, arrive: conv.arrive.length, payment: conv.payment.length, success: conv.success.length, mistake: conv.mistake.length, timeout: conv.timeout.length, result: conv.result.length }));
  {
    // 来店間隔が勤務進行で短くなっていく（退店アニメーション380ms + 来店間隔 max(600, 1600 - served*220)）
    const gaps = [];
    for (let i = 0; i < 4; i++) {
      const leaveEnd = conv.success[i].t + 380;
      gaps.push(conv.arrive[i + 1].t - leaveEnd);
    }
    const expectedGaps = [1380, 1160, 940, 720];
    check("arrival intervals shorten as the shift progresses (gaps approx 1380 -> 720ms; later arrivals faster than early ones)",
      gaps.every((g, idx) => Math.abs(g - expectedGaps[idx]) <= 380) && gaps[3] < gaps[0] - 250,
      JSON.stringify({ gaps: gaps, expected: expectedGaps }));
  }
  {
    const st = await readStoredState(b);
    check("state after full shift: money 1000 -> 13000, energy 3 -> 1 (cost 2), reputation 50 -> 53, transaction 12000円 with 対応:5/5 / ミス:0 / 評価:S",
      st.money === 13000 && st.energy === 1 && st.reputation === 53 && st.transactions.length === 1 && st.transactions[0].type === "income" && st.transactions[0].amount === 12000 &&
      st.transactions[0].description === "コンビニ店員の給料 (対応:5/5, ミス:0, 評価:S)",
      JSON.stringify({ money: st.money, energy: st.energy, rep: st.reputation, tx: st.transactions }));
    check("event log entry added with rank / average response time / pay",
      st.events.length >= 1 && st.events[0].message.includes("コンビニ店員で働きました。") && st.events[0].message.includes("対応: 5/5") && st.events[0].message.includes("ミス: 0回") &&
      st.events[0].message.includes("平均対応時間:") && st.events[0].message.includes("評価: S") && st.events[0].message.includes("12,000円"),
      JSON.stringify(st.events[0]));
    const hud = await readHud(b);
    check("HUD updated: 13,000円 / energy 1 / reputation 53", hud.money === "13,000円" && hud.energy === "1" && hud.reputation === "53", JSON.stringify(hud));
  }
  // 二重報酬・タイマー残存なし
  await sleep(1500);
  {
    const st2 = await readStoredState(b);
    check("no extra payment / arrival / success after finishing (timers cleared, single result log)",
      st2.money === 13000 && st2.transactions.length === 1 && conv.result.length === 1 && conv.success.length === 5 && conv.arrive.length === 5 && conv.mistake.length === 0,
      JSON.stringify({ money: st2.money, tx: st2.transactions.length, results: conv.result.length, successes: conv.success.length, arrives: conv.arrive.length, mistakes: conv.mistake.length }));
  }
  // 二重クリックで結果を閉じる
  await doubleClick(b, '[data-conv-action="close-result"]');
  await sleep(200);
  check("double-clicking 結果を閉じる hides overlay and clears game content safely",
    await b.evaluate(`document.getElementById("convenience-game-overlay").style.display === "none" && document.getElementById("convenience-game-content").innerHTML === ""`));
  await sleep(1200);
  {
    const st3 = await readStoredState(b);
    check("after closing result: no timers/logs remain, state unchanged (money 13000, tx 1, result logs 1)",
      st3.money === 13000 && st3.transactions.length === 1 && conv.result.length === 1 && conv.success.length === 5 && conv.arrive.length === 5 && conv.mistake.length === 0,
      JSON.stringify({ money: st3.money, tx: st3.transactions.length, results: conv.result.length, successes: conv.success.length, arrives: conv.arrive.length }));
  }
  // セーブ/ロード
  await b.navigate("tools/life-simulator.html");
  await sleep(180);
  {
    const hudReload = await readHud(b);
    check("money/energy/reputation persisted after reload (13,000円 / 1 / 53)", hudReload.money === "13,000円" && hudReload.energy === "1" && hudReload.reputation === "53", JSON.stringify(hudReload));
    await b.evaluate(`document.querySelector('.life-tab[data-tab="work"]').click()`);
    await sleep(70);
    await realClick(b, '[data-job-id="convenience"]');
    await sleep(150);
    check("with insufficient energy (1 < cost 2), clicking コンビニ店員 does not reopen the game",
      await b.evaluate(`document.getElementById("convenience-game-overlay").style.display === "none"`));
    const txAfter = await readStoredState(b);
    check("blocked click does not change money/transactions (13,000円 / tx 1)", txAfter.money === 13000 && txAfter.transactions.length === 1, JSON.stringify({ money: txAfter.money, tx: txAfter.transactions.length }));
  }
  cleanErrors("full shift section");

  /* ============================================================
     3. 誤った商品・未選択でミス → 3ミスで終了（評価D・給料0円・評判-2）
     ============================================================ */
  console.log("\n=== 3. Wrong item mistakes -> 3 mistakes end the shift (rank D / 0円 / reputation -2) ===");
  clearConvLogs();
  await setupPage(b, { money: 1000, energy: 3, reputation: 50 });
  await openConvenience(b);
  await waitOrdering(b);
  {
    const ui = await readUi(b);
    // 未選択のまま「レジに追加」→ ミスにはならない
    await realClick(b, '[data-conv-action="add-item"]');
    const noSel = await readUi(b);
    check("pressing レジに追加 without selecting an item shows guidance and does not count as a mistake",
      noSel.feedback.includes("先に商品を選択してください") && noSel.mistakes === "0/3" && noSel.total === "¥0" && conv.mistake.length === 0,
      JSON.stringify({ feedback: noSel.feedback, mistakes: noSel.mistakes, total: noSel.total }));
    const items = parseOrder(ui.order);
    const orderedIds = items.map((o) => o.id);
    const wrongId = Object.keys(PRODUCTS).find((id) => !orderedIds.includes(id));
    check("found an item that is not in the order for the wrong-item test", !!wrongId, JSON.stringify({ orderedIds: orderedIds }));
    for (let k = 1; k <= MAX_MISTAKES; k++) {
      await realClick(b, itemSel(wrongId));
      await realClick(b, '[data-conv-action="add-item"]');
      if (k < MAX_MISTAKES) {
        const after = await readUi(b);
        check("wrong item mistake " + k + "/3: HUD ミス " + k + "/3, feedback explains wrong product, total stays ¥0, still ordering",
          after.mistakes === k + "/3" && after.feedback.includes("注文と違う商品です！ ミス " + k + "/3") && after.total === "¥0" && after.itemEnabled === true && after.coinEnabled === false,
          JSON.stringify({ mistakes: after.mistakes, feedback: after.feedback, total: after.total, itemEnabled: after.itemEnabled }));
      }
    }
    await waitResult(b);
    const r = await readResult(b);
    const rl = conv.result[0];
    check("3rd wrong item ends the shift: result screen rank D, 対応 0/5人, ミス 3回, avg -, pay 0円, 勤務終了 (not 途中終了)",
      !!r && r.rank === "D" && r.served === "0 / 5人" && r.mistakes === "3回" && r.avg === "-" && r.pay === "0円" &&
      r.text.includes("勤務終了！") && !r.text.includes("途中終了") && r.text.includes("接客未完了") && r.text.includes("基本給 0円 − ミスペナルティ 750円 + ボーナス 0円"),
      JSON.stringify(r));
    check("3 wrong-item mistakes logged (reason wrong_item, mistakes 1,2,3, served 0); result log served 0, mistakes 3, rank D, basePay 0, penalty 750, totalPay 0",
      conv.mistake.length === 3 && conv.mistake.every((m, idx) => m.data.reason === "wrong_item" && m.data.mistakes === idx + 1 && m.data.served === 0 && m.data.itemId === wrongId) &&
      !!rl && rl.data.served === 0 && rl.data.mistakes === 3 && rl.data.timeouts === 0 && rl.data.rank === "D" && rl.data.basePay === 0 && rl.data.penalty === 750 && rl.data.bonus === 0 && rl.data.totalPay === 0 && rl.data.quit === false,
      JSON.stringify({ mistakes: conv.mistake.map((m) => m.data), result: rl && rl.data }));
    const st = await readStoredState(b);
    check("state: money stays 1000, energy 3 -> 1, reputation 50 -> 48, transaction 0円 (対応:0/5, ミス:3, 評価:D)",
      st.money === 1000 && st.energy === 1 && st.reputation === 48 && st.transactions.length === 1 && st.transactions[0].amount === 0 &&
      st.transactions[0].description === "コンビニ店員の給料 (対応:0/5, ミス:3, 評価:D)",
      JSON.stringify({ money: st.money, energy: st.energy, rep: st.reputation, tx: st.transactions }));
    const hud = await readHud(b);
    check("HUD updated: 1,000円 / energy 1 / reputation 48", hud.money === "1,000円" && hud.energy === "1" && hud.reputation === "48", JSON.stringify(hud));
    await sleep(1500);
    const st2 = await readStoredState(b);
    check("after 3-mistake ending: no more customers/logs/timers, state unchanged",
      st2.money === 1000 && st2.transactions.length === 1 && conv.result.length === 1 && conv.arrive.length === 1 && conv.mistake.length === 3 && conv.timeout.length === 0,
      JSON.stringify({ money: st2.money, tx: st2.transactions.length, results: conv.result.length, arrives: conv.arrive.length, mistakes: conv.mistake.length }));
    await realClick(b, '[data-conv-action="close-result"]');
    await sleep(150);
    check("close result hides overlay", await b.evaluate(`document.getElementById("convenience-game-overlay").style.display === "none"`));
  }
  cleanErrors("wrong item section");

  /* ============================================================
     4. お釣りの誤り（超過）→ ミス・リセット → 正しいお釣り（最終硬貨を二重クリック）→ 1人対応 → 途中終了
     ============================================================ */
  console.log("\n=== 4. Wrong change (overpay) resets -> correct change with double-clicked final coin -> quit after 1 served ===");
  clearConvLogs();
  await setupPage(b, { money: 1000, energy: 3, reputation: 50 });
  await openConvenience(b);
  await waitOrdering(b);
  {
    const ui0 = await readUi(b);
    const items = parseOrder(ui0.order);
    await addOrderItems(b, items);
    const payUi = await readUi(b);
    const arr0 = conv.arrive[0].data;
    const expChange = arr0.change;
    check("reached payment phase: お預かり ¥" + arr0.payment.toLocaleString() + ", expected change ¥" + expChange.toLocaleString(),
      payUi.payment === "¥" + arr0.payment.toLocaleString() && payUi.change === "¥0" && payUi.coinEnabled === true && expChange > 0 && expChange < 1000,
      JSON.stringify({ payment: payUi.payment, expectedChange: expChange }));
    // 1000円硬貨は必ずお釣りを超過する
    await realClick(b, coinSel(1000));
    const over = await readUi(b);
    check("giving 1,000円 when change is " + expChange + "円: mistake 1/3, お釣り合計 resets to ¥0, feedback explains wrong change, still payment phase",
      over.mistakes === "1/3" && over.change === "¥0" && over.feedback.includes("お釣りが違います！ ミス 1/3") && over.coinEnabled === true && over.payment === "¥" + arr0.payment.toLocaleString(),
      JSON.stringify({ mistakes: over.mistakes, change: over.change, feedback: over.feedback, coinEnabled: over.coinEnabled }));
    check("wrong change log: reason wrong_change, given 1000, expectedChange " + expChange + ", mistakes 1, served 0",
      conv.mistake.length === 1 && conv.mistake[0].data.reason === "wrong_change" && conv.mistake[0].data.given === 1000 &&
      conv.mistake[0].data.expectedChange === expChange && conv.mistake[0].data.mistakes === 1 && conv.mistake[0].data.served === 0,
      JSON.stringify(conv.mistake[0] && conv.mistake[0].data));

    // 正しいお釣りを渡す（最後の硬貨は素早く2回クリック → 成功は1回だけ）
    const plan = coinPlan(expChange);
    let running = 0;
    for (let k = 0; k < plan.length; k++) {
      const isLast = k === plan.length - 1;
      if (isLast) await doubleClick(b, coinSel(plan[k]));
      else await realClick(b, coinSel(plan[k]));
      running += plan[k];
      if (!isLast) {
        const mid = await readUi(b);
        check("real-time お釣り合計 after " + plan[k] + "円: ¥" + running.toLocaleString(), mid.change === "¥" + running.toLocaleString(), JSON.stringify({ change: mid.change, expected: running }));
      }
    }
    check("double-clicking the final coin gives success exactly once (1 success log, served 1, mistakes still 1)",
      conv.success.length === 1 && conv.success[0].data.served === 1 && conv.success[0].data.mistakes === 1 && conv.success[0].data.given === expChange && conv.success[0].data.responseMs > 0,
      JSON.stringify({ successes: conv.success.map((s) => s.data) }));

    // 次のお客様が来て注文フェーズへ
    await b.waitFor(`!!document.querySelector(".convenience-customer--entering")`, 6000);
    await waitOrdering(b);
    const ui2 = await readUi(b);
    check("next customer arrives after 1 served: HUD 対応 1/5, ミス 1/3, 2nd arrival log served=1 patienceMs=13700",
      ui2.served === "1/5" && ui2.mistakes === "1/3" && conv.arrive.length === 2 && conv.arrive[1].data.served === 1 && conv.arrive[1].data.customerIndex === 2 && conv.arrive[1].data.patienceMs === 13700,
      JSON.stringify({ served: ui2.served, mistakes: ui2.mistakes, arrive2: conv.arrive[1] && conv.arrive[1].data }));

    // 仕事をやめる（途中終了）
    await realClick(b, '[data-conv-action="quit"]');
    await waitResult(b);
    const r = await readResult(b);
    const rl = conv.result[0];
    check("quit mid-shift: result screen 途中終了, rank C, 対応 1/5人, ミス 1回, avg response shown, pay 1,350円 (round(8000/5)=1600 - 250)",
      !!r && r.rank === "C" && r.served === "1 / 5人" && r.mistakes === "1回" && /^\d+\.\d秒$/.test(r.avg) && r.pay === "1,350円" &&
      r.text.includes("勤務終了！（途中終了）") && r.text.includes("修行が必要") && r.text.includes("基本給 1,600円 − ミスペナルティ 250円 + ボーナス 0円"),
      JSON.stringify(r));
    check("result log: served 1, mistakes 1, rank C, basePay 1600, penalty 250, bonus 0, totalPay 1350, quit true, 1 response time",
      !!rl && rl.data.served === 1 && rl.data.mistakes === 1 && rl.data.timeouts === 0 && rl.data.rank === "C" && rl.data.basePay === 1600 && rl.data.penalty === 250 &&
      rl.data.bonus === 0 && rl.data.totalPay === 1350 && rl.data.quit === true && rl.data.responseTimes.length === 1 && rl.data.avgResponseMs === rl.data.responseTimes[0],
      JSON.stringify(rl && rl.data));
    const st = await readStoredState(b);
    check("state: money 1000 -> 2350, energy 3 -> 1, reputation stays 50, transaction 1,350円 (対応:1/5, ミス:1, 評価:C), event log mentions 途中終了",
      st.money === 2350 && st.energy === 1 && st.reputation === 50 && st.transactions.length === 1 && st.transactions[0].amount === 1350 &&
      st.transactions[0].description === "コンビニ店員の給料 (対応:1/5, ミス:1, 評価:C)" &&
      st.events.length >= 1 && st.events[0].message.includes("(途中終了)") && st.events[0].message.includes("給料: 1,350円"),
      JSON.stringify({ money: st.money, energy: st.energy, rep: st.reputation, tx: st.transactions, ev: st.events[0] }));
    const hud = await readHud(b);
    check("HUD updated: 2,350円 / energy 1 / reputation 50", hud.money === "2,350円" && hud.energy === "1" && hud.reputation === "50", JSON.stringify(hud));
    await sleep(1300);
    const st2 = await readStoredState(b);
    check("after quit: no delayed customers/logs/payments (timers cleared)", st2.money === 2350 && st2.transactions.length === 1 && conv.result.length === 1 && conv.arrive.length === 2 && conv.success.length === 1,
      JSON.stringify({ money: st2.money, tx: st2.transactions.length, results: conv.result.length, arrives: conv.arrive.length, success: conv.success.length }));
    await doubleClick(b, '[data-conv-action="close-result"]');
    await sleep(180);
    check("double-clicking close after quit hides overlay safely",
      await b.evaluate(`document.getElementById("convenience-game-overlay").style.display === "none" && document.getElementById("convenience-game-content").innerHTML === ""`));
  }
  cleanErrors("wrong change section");

  /* ============================================================
     5. 時間切れ（待ち時間）→ 接客失敗 → 次の客 → 途中終了
     ============================================================ */
  console.log("\n=== 5. Timeout: waiting too long fails the customer, next customer arrives ===");
  clearConvLogs();
  await setupPage(b, { money: 1000, energy: 3, reputation: 50 });
  await openConvenience(b);
  await waitOrdering(b);
  {
    const ui0 = await readUi(b);
    const t0 = parseFloat((ui0.timerLabel || "").replace("残り時間: ", ""));
    check("ordering started with ~15.0s patience timer and no warning class yet",
      t0 > 14.0 && t0 <= 15.1 && ui0.timerWarning === false && conv.timeout.length === 0, JSON.stringify({ label: ui0.timerLabel, warn: ui0.timerWarning }));
    // 残り5秒以下になると警告表示（convenience-timer--warning）
    await b.waitFor(`(() => {
      const label = document.getElementById("convenience-timer-label");
      const timer = document.getElementById("convenience-timer");
      if (!label || !timer) return false;
      const m = label.textContent.match(/([\\d.]+)秒/);
      return !!m && parseFloat(m[1]) <= 5.0 && timer.classList.contains("convenience-timer--warning");
    })()`, 12000, 100);
    const warnUi = await readUi(b);
    check("when remaining time <= 5s the timer shows warning style and still no mistake yet",
      warnUi.timerWarning === true && warnUi.mistakes === "0/3" && conv.timeout.length === 0, JSON.stringify({ label: warnUi.timerLabel, warn: warnUi.timerWarning, mistakes: warnUi.mistakes }));
    // 時間切れを待つ
    await b.waitFor(`Boolean(document.getElementById("convenience-feedback") && document.getElementById("convenience-feedback").textContent.includes("時間切れ"))`, 7000, 80);
    const failUi = await readUi(b);
    check("timeout: mistake counted 1/3, feedback 時間切れ… 接客失敗です。, customer leaves with 時間切れ bubble",
      failUi.mistakes === "1/3" && failUi.feedback.includes("時間切れ… 接客失敗です。") && !!failUi.customerClass && failUi.customerClass.includes("convenience-customer--leaving") && failUi.bubble.includes("時間切れ"),
      JSON.stringify({ mistakes: failUi.mistakes, feedback: failUi.feedback, cls: failUi.customerClass, bubble: failUi.bubble }));
    check("timeout log: reason timeout, customerIndex 1, served 0, mistakes 1, patienceMs 15000",
      conv.timeout.length === 1 && conv.timeout[0].data.reason === "timeout" && conv.timeout[0].data.customerIndex === 1 && conv.timeout[0].data.served === 0 && conv.timeout[0].data.mistakes === 1 && conv.timeout[0].data.patienceMs === 15000,
      JSON.stringify(conv.timeout[0] && conv.timeout[0].data));
    // 次のお客様（対応数はまだ0なので同じ難易度・同じ待ち時間）
    await b.waitFor(`!!document.querySelector(".convenience-customer--entering")`, 5000);
    await waitOrdering(b);
    const ui2 = await readUi(b);
    check("after timeout, next customer arrives: HUD 対応 0/5, ミス 1/3, arrival log customerIndex 2 served 0 patienceMs 15000",
      ui2.served === "0/5" && ui2.mistakes === "1/3" && conv.arrive.length === 2 && conv.arrive[1].data.customerIndex === 2 && conv.arrive[1].data.served === 0 && conv.arrive[1].data.patienceMs === 15000,
      JSON.stringify({ served: ui2.served, mistakes: ui2.mistakes, arrive2: conv.arrive[1] && conv.arrive[1].data }));
    await realClick(b, '[data-conv-action="quit"]');
    await waitResult(b);
    const r = await readResult(b);
    const rl = conv.result[0];
    check("quit after 0 served / 1 timeout: result 途中終了, rank D, 対応 0/5人, ミス 1回, avg -, pay 0円",
      !!r && r.rank === "D" && r.served === "0 / 5人" && r.mistakes === "1回" && r.avg === "-" && r.pay === "0円" && r.text.includes("勤務終了！（途中終了）"),
      JSON.stringify(r));
    check("result log: served 0, mistakes 1, timeouts 1, rank D, basePay 0, penalty 250, totalPay 0, quit true",
      !!rl && rl.data.served === 0 && rl.data.mistakes === 1 && rl.data.timeouts === 1 && rl.data.rank === "D" && rl.data.basePay === 0 && rl.data.penalty === 250 && rl.data.totalPay === 0 && rl.data.quit === true,
      JSON.stringify(rl && rl.data));
    const st = await readStoredState(b);
    check("state: money stays 1000, energy 3 -> 1, reputation stays 50 (mistakes<3), transaction 0円 (対応:0/5, ミス:1, 評価:D)",
      st.money === 1000 && st.energy === 1 && st.reputation === 50 && st.transactions.length === 1 && st.transactions[0].amount === 0 &&
      st.transactions[0].description === "コンビニ店員の給料 (対応:0/5, ミス:1, 評価:D)",
      JSON.stringify({ money: st.money, energy: st.energy, rep: st.reputation, tx: st.transactions }));
    await sleep(1300);
    const st2 = await readStoredState(b);
    check("after closing out: no more timeouts/logs/payments (timers cleared)",
      st2.money === 1000 && st2.transactions.length === 1 && conv.result.length === 1 && conv.timeout.length === 1 && conv.arrive.length === 2 && conv.mistake.length === 0,
      JSON.stringify({ money: st2.money, results: conv.result.length, timeouts: conv.timeout.length, arrives: conv.arrive.length }));
    await realClick(b, '[data-conv-action="close-result"]');
    await sleep(150);
  }
  cleanErrors("timeout section");

  /* ============================================================
     6. スマホ幅 375px + タッチ操作
     ============================================================ */
  console.log("\n=== 6. Mobile 375px + touch ===");
  await b.setViewport(375, 812);
  await b.cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  clearErrors();
  clearConvLogs();
  await setupPage(b, { money: 1000, energy: 3, reputation: 50 });
  check("mobile 375px: no horizontal overflow before opening", await b.evaluate(`document.documentElement.scrollWidth <= window.innerWidth + 1`));
  await openConvenience(b, realTap);
  await waitOrdering(b);
  {
    const mLayout = await b.evaluate(`(() => {
      const modal = document.getElementById("convenience-game-modal").getBoundingClientRect();
      const stage = document.getElementById("convenience-stage").getBoundingClientRect();
      const content = document.getElementById("convenience-game-content").getBoundingClientRect();
      const imgs = Array.from(document.querySelectorAll(".convenience-stage img")).map((i) => { const r = i.getBoundingClientRect(); return { w: r.width, h: r.height, nw: i.naturalWidth, nh: i.naturalHeight, complete: i.complete }; });
      const itemBtns = Array.from(document.querySelectorAll('[data-conv-action="select-item"]')).map((x) => x.getBoundingClientRect());
      const coinBtns = Array.from(document.querySelectorAll('[data-conv-action="give-money"]')).map((x) => x.getBoundingClientRect());
      const cust = document.getElementById("convenience-customer");
      const cr = cust ? cust.getBoundingClientRect() : null;
      return {
        inner: window.innerWidth, scrollW: document.documentElement.scrollWidth,
        modalLeft: modal.left, modalRight: modal.right, modalW: modal.width,
        stageW: stage.width, stageH: stage.height, stageCW: document.getElementById("convenience-stage").clientWidth, stageCH: document.getElementById("convenience-stage").clientHeight, stageLeft: stage.left, stageRight: stage.right,
        contentLeft: content.left, contentRight: content.right,
        imgs: imgs, itemCount: itemBtns.length, itemMinH: Math.min.apply(null, itemBtns.map((r) => r.height)),
        coinCount: coinBtns.length, coinMinH: Math.min.apply(null, coinBtns.map((r) => r.height)),
        coinMaxRight: Math.max.apply(null, coinBtns.map((r) => r.right)),
        custInside: cr ? (cr.left >= stage.left && cr.right <= stage.right) : false,
      };
    })()`);
    check("mobile 375px: modal, stage and images fit viewport without horizontal overflow",
      mLayout.scrollW <= mLayout.inner + 1 && mLayout.modalLeft >= 0 && mLayout.modalRight <= mLayout.inner + 1 &&
      mLayout.stageLeft >= mLayout.modalLeft && mLayout.stageRight <= mLayout.modalRight && mLayout.coinMaxRight <= mLayout.inner + 1,
      JSON.stringify(mLayout));
    check("mobile 375px: stage keeps 454:340 aspect ratio, both images loaded 454x340 filling the stage content box",
      Math.abs(mLayout.stageW / mLayout.stageH - 454 / 340) < 0.02 && mLayout.imgs.length === 2 &&
      mLayout.imgs.every((im) => im.complete && im.nw === 454 && im.nh === 340 && Math.abs(im.w - mLayout.stageCW) < 1 && Math.abs(im.h - mLayout.stageCH) < 1 &&
        Math.abs(im.w / im.h - 454 / 340) < 0.02),
      JSON.stringify({ stageW: mLayout.stageW, stageH: mLayout.stageH, cw: mLayout.stageCW, ch: mLayout.stageCH, imgs: mLayout.imgs }));
    check("mobile 375px: 6 item buttons and 9 coin buttons all reachable (>=40px tall), customer stays inside stage",
      mLayout.itemCount === 6 && mLayout.coinCount === 9 && mLayout.itemMinH >= 44 && mLayout.coinMinH >= 40 && mLayout.custInside === true,
      JSON.stringify({ itemCount: mLayout.itemCount, itemMinH: mLayout.itemMinH, coinCount: mLayout.coinCount, coinMinH: mLayout.coinMinH, custInside: mLayout.custInside }));
  }
  {
    const ui = await readUi(b);
    const items = parseOrder(ui.order);
    let added = 0;
    for (let i = 0; i < items.length; i++) {
      for (let n = 0; n < items[i].qty; n++) {
        await realTap(b, itemSel(items[i].id));
        await realTap(b, '[data-conv-action="add-item"]');
        added++;
      }
    }
    const payUi = await readUi(b);
    const arr = conv.arrive[0].data;
    check("mobile: ordering via taps works (added " + added + " item(s), payment phase shows ¥" + arr.payment.toLocaleString() + ", change target ¥" + arr.change.toLocaleString() + ")",
      added === items.reduce((a, o) => a + o.qty, 0) && payUi.coinEnabled === true && payUi.payment === "¥" + arr.payment.toLocaleString() && payUi.total === "¥" + arr.total.toLocaleString(),
      JSON.stringify({ added: added, total: payUi.total, payment: payUi.payment, coinEnabled: payUi.coinEnabled }));
    const plan = coinPlan(arr.change);
    for (let k = 0; k < plan.length; k++) await realTap(b, coinSel(plan[k]));
    check("mobile: tapping coin buttons for exact change succeeds once (served 1, mistakes 0)",
      conv.success.length === 1 && conv.success[0].data.served === 1 && conv.success[0].data.mistakes === 0 && conv.success[0].data.given === arr.change,
      JSON.stringify(conv.success[0] && conv.success[0].data));
    // 次のお客様を待ってから途中終了
    await b.waitFor(`!!document.querySelector(".convenience-customer--entering")`, 6000);
    await waitOrdering(b);
    await realTap(b, '[data-conv-action="quit"]');
    await waitResult(b);
    const r = await readResult(b);
    const fit = await b.evaluate(`(() => { const m = document.getElementById("convenience-game-modal").getBoundingClientRect(); return { scrollW: document.documentElement.scrollWidth, inner: window.innerWidth, left: m.left, right: m.right }; })()`);
    check("mobile: tap on 仕事をやめる shows result screen (対応 1/5人, ミス 0回, 1,600円, 途中終了) fitting 375px viewport",
      !!r && r.served === "1 / 5人" && r.mistakes === "0回" && r.pay === "1,600円" && r.text.includes("途中終了") &&
      fit.scrollW <= fit.inner + 1 && fit.left >= 0 && fit.right <= fit.inner + 1,
      JSON.stringify({ res: r && { rank: r.rank, served: r.served, mistakes: r.mistakes, pay: r.pay }, fit: fit }));
    await realTap(b, '[data-conv-action="close-result"]');
    await sleep(180);
    check("mobile: tap on 結果を閉じる closes the overlay", await b.evaluate(`document.getElementById("convenience-game-overlay").style.display === "none"`));
    const st = await readStoredState(b);
    check("mobile: energy consumed (3 -> 1), single transaction 1,600円 (対応:1/5, ミス:0, 評価:C)",
      st.energy === 1 && st.money === 2600 && st.transactions.length === 1 && st.transactions[0].amount === 1600 &&
      st.transactions[0].description === "コンビニ店員の給料 (対応:1/5, ミス:0, 評価:C)",
      JSON.stringify({ money: st.money, energy: st.energy, tx: st.transactions }));
  }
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
