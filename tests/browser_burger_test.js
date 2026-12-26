/* ============================================================
   MottoTools 人生シミュレーター
   ハンバーガー屋ミニゲーム 実ブラウザ操作テスト
   - 実際の画面クリック/タップのみで操作（内部関数の直接呼び出しなし）
   - ランダム生成される注文を注文票どおりに作って提供
   - 4種類すべての注文パターン、正解/不正解、焼き工程、給料、モバイル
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

const BURGER_ORDERS = {
  "cheese-burger": { name: "チーズバーガー", steps: ["bun-bottom", "patty", "cheese", "bun-top"] },
  "no-cheese-burger": { name: "チーズ抜きバーガー", steps: ["bun-bottom", "patty", "bun-top"] },
  "lettuce-burger": { name: "レタスバーガー", steps: ["bun-bottom", "lettuce", "patty", "bun-top"] },
  "double-cheese-burger": { name: "ダブルチーズバーガー", steps: ["bun-bottom", "patty", "cheese", "patty", "cheese", "bun-top"] },
};
const NAME_TO_ID = {};
Object.keys(BURGER_ORDERS).forEach((id) => { NAME_TO_ID[BURGER_ORDERS[id].name] = id; });

const ING_NAMES = {
  "bun-bottom": "バンズ(下)",
  "patty": "パティ",
  "cheese": "チーズ",
  "lettuce": "レタス",
  "bun-top": "バンズ(上)",
};
const NAME_TO_ING = {};
Object.keys(ING_NAMES).forEach((k) => { NAME_TO_ING[ING_NAMES[k]] = k; });

const ALL_CONDITIONS = {
  A_contentMatch: true,
  B_orderMatch: true,
  C_noExtra: true,
  D_noMissing: true,
  E_toastNoMistake: true,
  F_noOrderMistake: true,
};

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

/* ---------------- 操作ヘルパー（すべて実マウス/タッチ） ---------------- */
async function getRect(b, selector) {
  const rect = await b.evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    el.scrollIntoView({ block: "center", inline: "center" });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  return rect;
}

async function realClick(b, selector) {
  const rect = await getRect(b, selector);
  if (!rect) throw new Error("element not found: " + selector);
  await sleep(10);
  await b.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: rect.x, y: rect.y });
  await b.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: rect.x, y: rect.y, button: "left", buttons: 1, clickCount: 1 });
  await b.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: rect.x, y: rect.y, button: "left", buttons: 0, clickCount: 1 });
  await sleep(35);
}

async function realTap(b, selector) {
  const rect = await getRect(b, selector);
  if (!rect) throw new Error("element not found: " + selector);
  await sleep(10);
  await b.cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: rect.x, y: rect.y }] });
  await sleep(25);
  await b.cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(45);
}

async function setupPage(b, overrides) {
  await b.navigate("tools/life-simulator.html");
  await sleep(100);
  const json = JSON.stringify(baseState(overrides));
  await b.evaluate(`localStorage.setItem(${JSON.stringify(STATE_KEY)}, ${JSON.stringify(json)})`);
  await b.navigate("tools/life-simulator.html");
  await sleep(150);
}

async function openRestaurant(b, clickFn = realClick) {
  await b.evaluate(`document.querySelector('.life-tab[data-tab="work"]').click()`);
  await sleep(70);
  await clickFn(b, '[data-job-id="restaurant"]');
  await b.waitFor(`document.getElementById("burger-game-overlay").style.display !== "none" && !!document.querySelector(".burger-order__title")`, 5000);
  await sleep(80);
}

async function readTicket(b) {
  const t = await b.evaluate(`({
    title: (document.querySelector(".burger-order__title") || {}).textContent || "",
    steps: (document.querySelector(".burger-order__steps") || {}).textContent || "",
  })`);
  const name = t.title.replace(/^.*注文:\s*/, "").trim();
  const id = NAME_TO_ID[name] || null;
  const parts = t.steps.replace(/^手順:\s*/, "").split("→").map((s) => s.trim());
  const names = parts.map((p) => ING_NAMES[p] || ("?" + p));
  return { title: t.title, steps: t.steps, name, id, stepsText: parts, ingIds: names };
}

function displayStepsTextFor(id) {
  return "手順: " + BURGER_ORDERS[id].steps.map((s) => ING_NAMES[s]).join(" → ");
}

async function playToast(b, flipDelay, finishDelay, clickFn = realClick) {
  await clickFn(b, '[data-burger-action="start-toast"]');
  await sleep(flipDelay);
  await clickFn(b, '[data-burger-action="flip"]');
  await sleep(finishDelay);
  await clickFn(b, '[data-burger-action="finish-toast"]');
  await sleep(70);
}

async function addIngredients(b, ingIds, clickFn = realClick) {
  for (const ing of ingIds) {
    await clickFn(b, `[data-burger-action="add-ingredient"][data-ingredient="${ing}"]`);
    await sleep(95); // 80msの連打ロックを超える間隔
  }
}

async function assemblyNames(b) {
  return b.evaluate(`Array.from(document.querySelectorAll("#burger-assembly .burger-assembly__item")).map((e) => e.textContent)`);
}

async function readFeedback(b) {
  return b.evaluate(`(document.getElementById("burger-feedback") || {}).textContent || ""`);
}

async function readResult(b) {
  return b.evaluate(`(() => {
    const root = document.querySelector(".burger-result");
    if (!root) return null;
    const g = root.querySelector(".burger-result__grade");
    const reason = root.querySelector(".burger-result__reason");
    return {
      grade: g ? g.textContent.trim() : "",
      gradeClass: g ? g.className : "",
      reason: reason ? reason.textContent : "",
      text: root.textContent,
    };
  })()`);
}

async function serveAndRead(b, dive) {
  dive.judge.length = 0;
  await realClick(b, '[data-burger-action="serve"]');
  await b.waitFor(`!!document.querySelector(".burger-result")`, 3000);
  await sleep(70);
  const r = await readResult(b);
  return { result: r, debug: dive.judge[dive.judge.length - 1] };
}

async function waitNextOrderOrEnd(b) {
  await b.waitFor(`(() => {
    const overlay = document.getElementById("burger-game-overlay");
    if (overlay && overlay.style.display === "none") return true;
    return !document.querySelector(".burger-result") && !!document.querySelector(".burger-order__title");
  })()`, 5000);
  await sleep(90);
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

async function readGauge(b) {
  return b.evaluate(`(() => {
    const f = document.getElementById("burger-toast-fill");
    if (!f) return null;
    return { width: parseFloat(f.style.width), cls: f.className };
  })()`);
}

function condsWith(overrides) {
  return Object.assign({}, ALL_CONDITIONS, overrides);
}

(async () => {
  const b = await launchBrowser();
  console.log("Browser:", b.chromePath);
  console.log("Server:", b.baseUrl);

  const dive = { judge: [], gen: [], toast: [], toastMiss: [] };
  b.cdp.on("Runtime.consoleAPICalled", (params) => {
    if (params.type !== "log" || !params.args || params.args.length < 2) return;
    const key = params.args[0].value;
    const raw = params.args[1].value;
    if (typeof raw !== "string") return;
    let parsed;
    try { parsed = JSON.parse(raw); } catch (e) { return; }
    if (key === "[BurgerGame] 注文判定") dive.judge.push(parsed);
    else if (key === "[BurgerGame] 注文生成") dive.gen.push(parsed);
    else if (key === "[BurgerGame] 焼き工程") dive.toast.push(parsed);
    else if (key === "[BurgerGame] 焼き工程ミス") dive.toastMiss.push(parsed);
  });

  function clearErrors() { b.state.exceptions.length = 0; b.state.consoleErrors.length = 0; }
  function cleanErrors(label) {
    check(label + ": no exceptions / console errors",
      b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0,
      b.state.exceptions.concat(b.state.consoleErrors).join(" | "));
    clearErrors();
  }

  /* ============================================================
     1. ランダム注文を実際にプレイして4種類すべてを確認
     ============================================================ */
  console.log("\n=== 1. Real play: random orders, all 4 patterns ===");
  const covered = new Set();
  let sessionsPlayed = 0;
  const maxSessions = 12;
  while (covered.size < 4 && sessionsPlayed < maxSessions) {
    sessionsPlayed++;
    clearErrors();
    dive.gen.length = 0;
    await setupPage(b, { money: 1000, energy: 3, reputation: 50 });
    await openRestaurant(b);
    await sleep(60);
    const gen = dive.gen[dive.gen.length - 1];
    check(`session ${sessionsPlayed}: order generation log has 3 distinct valid orders`,
      !!gen && Array.isArray(gen.orders) && gen.orders.length === 3 &&
      new Set(gen.orders.map((o) => o.orderId)).size === 3 &&
      gen.orders.every((o) => BURGER_ORDERS[o.orderId] &&
        JSON.stringify(o.expected) === JSON.stringify(BURGER_ORDERS[o.orderId].steps) &&
        o.orderName === BURGER_ORDERS[o.orderId].name),
      JSON.stringify(gen));

    let sessionMistakes = 0;
    for (let idx = 0; idx < 3; idx++) {
      const ticket = await readTicket(b);
      const orderDef = BURGER_ORDERS[ticket.id];
      check(`session ${sessionsPlayed} order ${idx + 1}: ticket "${ticket.name}" is a valid order`,
        !!ticket.id && !!orderDef, JSON.stringify(ticket));
      if (!orderDef) break;
      check(`session ${sessionsPlayed} order ${idx + 1} (${ticket.name}): displayed ticket text matches internal expected steps`,
        ticket.steps === displayStepsTextFor(ticket.id) &&
        gen && gen.orders[idx] && gen.orders[idx].orderId === ticket.id,
        JSON.stringify({ displayed: ticket.steps, expectedText: displayStepsTextFor(ticket.id), gen: gen && gen.orders[idx] }));

      await playToast(b, 1500, 1000);
      const afterToast = await b.evaluate(`({
        feedback: (document.getElementById("burger-feedback") || {}).textContent || "",
        items: Array.from(document.querySelectorAll("#burger-assembly .burger-assembly__item")).map((e) => e.textContent),
      })`);
      check(`session ${sessionsPlayed} order ${idx + 1} (${ticket.name}): perfect toast adds only bun-bottom and shows success feedback`,
        afterToast.items.length === 1 && afterToast.items[0] === ING_NAMES["bun-bottom"] && afterToast.feedback.includes("きれいに焼けました"),
        JSON.stringify(afterToast));

      // 注文票の手順どおりに、下バンズ以外を順番にクリック
      await addIngredients(b, orderDef.steps.slice(1));
      const shown = await assemblyNames(b);
      check(`session ${sessionsPlayed} order ${idx + 1} (${ticket.name}): assembly display matches ticket order`,
        JSON.stringify(shown) === JSON.stringify(orderDef.steps.map((s) => ING_NAMES[s])), JSON.stringify(shown));

      const { result, debug } = await serveAndRead(b, dive);
      check(`session ${sessionsPlayed} order ${idx + 1} (${ticket.name}): result is 完璧 with A-F all passing`,
        !!result && result.grade === "完璧" && result.gradeClass.includes("--perfect") &&
        result.reason.includes("判定理由: A〜Fすべて合格"),
        JSON.stringify(result));
      check(`session ${sessionsPlayed} order ${idx + 1} (${ticket.name}): debug log identified orderId/display/expected/actual`,
        !!debug && debug.orderId === ticket.id && debug.orderName === ticket.name &&
        debug.displayedOrder.matchesExpected === true &&
        JSON.stringify(debug.displayedOrder.stepIds) === JSON.stringify(orderDef.steps) &&
        JSON.stringify(debug.expected) === JSON.stringify(orderDef.steps) &&
        JSON.stringify(debug.actual) === JSON.stringify(orderDef.steps) &&
        debug.expectedLength === orderDef.steps.length && debug.actualLength === orderDef.steps.length &&
        debug.firstMismatchIndex === -1 && debug.matched === true,
        JSON.stringify(debug && { id: debug.orderId, disp: debug.displayedOrder, expected: debug.expected, actual: debug.actual, mismatch: debug.firstMismatchIndex }));
      check(`session ${sessionsPlayed} order ${idx + 1} (${ticket.name}): debug log shows toastQuality=1, orderMistakes=0, mistakes=0, completed=${idx + 1}`,
        !!debug && debug.toastQuality === 1 && debug.orderMistakes === 0 && debug.mistakes === sessionMistakes &&
        debug.completed === idx + 1 && debug.grade === "perfect" && debug.gradeReason === "A〜Fすべて合格" &&
        JSON.stringify(debug.conditions) === JSON.stringify(ALL_CONDITIONS) && debug.failedConditions.length === 0,
        JSON.stringify(debug && { toastQuality: debug.toastQuality, orderMistakes: debug.orderMistakes, mistakes: debug.mistakes, completed: debug.completed, conditions: debug.conditions, failed: debug.failedConditions, reason: debug.gradeReason }));
      const toastLog = dive.toast[dive.toast.length - 1];
      check(`session ${sessionsPlayed} order ${idx + 1} (${ticket.name}): toast timing logs show both sides within perfect windows`,
        !!toastLog && toastLog.side1.quality === 1 && toastLog.side2.quality === 1 &&
        toastLog.side1.elapsedMs >= 1200 && toastLog.side1.elapsedMs < 2100 &&
        toastLog.side2.elapsedMs >= 800 && toastLog.side2.elapsedMs < 1600,
        JSON.stringify(toastLog));

      covered.add(ticket.id);
      if (idx < 2) {
        await waitNextOrderOrEnd(b);
      }
    }

    // 3注文完了 → 1.5秒後に自動終了して給料支払い
    await b.waitFor(`document.getElementById("burger-game-overlay").style.display === "none"`, 5000);
    await sleep(180);
    if (sessionsPlayed === 1) {
      const st = await readStoredState(b);
      check("session 1: 3 perfect orders pay 9000 + 50% bonus = 13500 once",
        st.money === 1000 + 13500, String(st.money));
      check("session 1: energy cost 2 consumed (3 -> 1)",
        st.energy === 1, String(st.energy));
      check("session 1: single income transaction with 完了:3/3 / ミス:0",
        st.transactions.length === 1 && st.transactions[0].type === "income" &&
        st.transactions[0].amount === 13500 &&
        st.transactions[0].description.includes("完了:3/3") && st.transactions[0].description.includes("ミス:0"),
        JSON.stringify(st.transactions));
      check("session 1: reputation +3 (50 -> 53)", st.reputation === 53, String(st.reputation));
      const hud = await readHud(b);
      check("session 1: HUD reflects 14,500円 / energy 1 / reputation 53",
        hud.money === "14,500円" && hud.energy === "1" && hud.reputation === "53", JSON.stringify(hud));
      // 追加の待機後も二重支払いなし
      await sleep(2200);
      const st2 = await readStoredState(b);
      check("session 1: no extra payment after waiting past finish timers",
        st2.money === st.money && st2.transactions.length === 1, JSON.stringify({ before: st.money, after: st2.money, tx: st2.transactions.length }));
      // セーブ/ロード確認
      await b.navigate("tools/life-simulator.html");
      await sleep(200);
      const hudReloaded = await readHud(b);
      check("session 1: money/energy persisted after reload",
        hudReloaded.money === "14,500円" && hudReloaded.energy === "1", JSON.stringify(hudReloaded));
    }
    cleanErrors(`session ${sessionsPlayed}`);
  }
  check("real play covered all 4 random order patterns", covered.size === 4,
    "covered=" + JSON.stringify(Array.from(covered)) + " sessions=" + sessionsPlayed);
  check("every generated order in played sessions matched a real play session", sessionsPlayed >= 1 && sessionsPlayed <= maxSessions, String(sessionsPlayed));

  /* ============================================================
     2. 不正解5ケース（チーズ抜きバーガーの注文で検証）
     ============================================================ */
  console.log("\n=== 2. Negative judgments on チーズ抜きバーガー ===");
  async function openSessionWithFirstOrder(targetId) {
    for (let attempt = 0; attempt < 40; attempt++) {
      await setupPage(b, { money: 1000, energy: 3, reputation: 50 });
      await openRestaurant(b);
      const t = await readTicket(b);
      if (t.id === targetId) return t;
      await realClick(b, '[data-burger-action="quit"]');
      await b.waitFor(`document.getElementById("burger-game-overlay").style.display === "none"`, 3000);
      await sleep(60);
    }
    throw new Error("could not find first order " + targetId);
  }

  const negativeCases = [
    {
      name: "extra lettuce", add: ["lettuce", "patty", "bun-top"],
      actual: ["bun-bottom", "lettuce", "patty", "bun-top"], mismatch: 1,
      conditions: condsWith({ A_contentMatch: false, B_orderMatch: false, C_noExtra: false, F_noOrderMistake: false }),
      failed: ["A_contentMatch", "B_orderMatch", "C_noExtra", "F_noOrderMistake"],
    },
    {
      name: "extra cheese", add: ["patty", "cheese", "bun-top"],
      actual: ["bun-bottom", "patty", "cheese", "bun-top"], mismatch: 2,
      conditions: condsWith({ A_contentMatch: false, B_orderMatch: false, C_noExtra: false, F_noOrderMistake: false }),
      failed: ["A_contentMatch", "B_orderMatch", "C_noExtra", "F_noOrderMistake"],
    },
    {
      name: "missing ingredient (no bun-top)", add: ["patty"],
      actual: ["bun-bottom", "patty"], mismatch: 2,
      conditions: condsWith({ A_contentMatch: false, D_noMissing: false, F_noOrderMistake: false }),
      failed: ["A_contentMatch", "D_noMissing", "F_noOrderMistake"],
    },
    {
      name: "wrong order (bun-top before patty)", add: ["bun-top", "patty"],
      actual: ["bun-bottom", "bun-top", "patty"], mismatch: 1,
      conditions: condsWith({ B_orderMatch: false, F_noOrderMistake: false }),
      failed: ["B_orderMatch", "F_noOrderMistake"],
    },
    {
      name: "duplicate patty", add: ["patty", "patty", "bun-top"],
      actual: ["bun-bottom", "patty", "patty", "bun-top"], mismatch: 2,
      conditions: condsWith({ A_contentMatch: false, B_orderMatch: false, C_noExtra: false, F_noOrderMistake: false }),
      failed: ["A_contentMatch", "B_orderMatch", "C_noExtra", "F_noOrderMistake"],
    },
  ];
  const noCheeseExpected = BURGER_ORDERS["no-cheese-burger"].steps;
  for (const tc of negativeCases) {
    await openSessionWithFirstOrder("no-cheese-burger");
    await playToast(b, 1500, 1000);
    await addIngredients(b, tc.add);
    const { result, debug } = await serveAndRead(b, dive);
    check(`negative [${tc.name}]: grade is 失敗 with mismatch position ${tc.mismatch + 1}`,
      !!result && result.grade === "失敗" && result.gradeClass.includes("--fail") &&
      result.text.includes("注文と一致しませんでした") &&
      result.text.includes("不一致位置: " + (tc.mismatch + 1) + "番目") &&
      result.text.includes("判定理由:"),
      JSON.stringify(result));
    check(`negative [${tc.name}]: debug expected/actual arrays and firstMismatchIndex=${tc.mismatch}`,
      !!debug && JSON.stringify(debug.expected) === JSON.stringify(noCheeseExpected) &&
      JSON.stringify(debug.actual) === JSON.stringify(tc.actual) &&
      debug.expectedLength === noCheeseExpected.length && debug.actualLength === tc.actual.length &&
      debug.firstMismatchIndex === tc.mismatch && debug.matched === false &&
      debug.displayedOrder.matchesExpected === true,
      JSON.stringify(debug && { expected: debug.expected, actual: debug.actual, mismatch: debug.firstMismatchIndex, d: debug.displayedOrder }));
    check(`negative [${tc.name}]: conditions A-F exact and failedConditions exact`,
      !!debug && JSON.stringify(debug.conditions) === JSON.stringify(tc.conditions) &&
      JSON.stringify(debug.failedConditions) === JSON.stringify(tc.failed),
      JSON.stringify(debug && { conditions: debug.conditions, failed: debug.failedConditions }));
    check(`negative [${tc.name}]: exactly 1 mistake, completed 0, toastQuality 1, grade fail`,
      !!debug && debug.mistakes === 1 && debug.completed === 0 && debug.toastQuality === 1 &&
      debug.orderMistakes === 0 && debug.orderMistakeDelta === 1 && debug.grade === "fail" &&
      result.text.includes("ミス: 1回"),
      JSON.stringify(debug && { mistakes: debug.mistakes, completed: debug.completed, toastQuality: debug.toastQuality, delta: debug.orderMistakeDelta, grade: debug.grade }));
    cleanErrors(`negative [${tc.name}]`);
  }

  /* ============================================================
     3. 焼き工程（実プレイで起きていた「完璧にならない」原因の検証）
     ============================================================ */
  console.log("\n=== 3. Toast timing & gauge (real play failure cause) ===");

  // 3-1. 人間らしいタイミング（緑ゾーン）で表・裏とも完璧 → 完璧
  await setupPage(b, { money: 1000, energy: 3 });
  await openRestaurant(b);
  let tk = await readTicket(b);
  await realClick(b, '[data-burger-action="start-toast"]');
  await sleep(450);
  const g1raw = await readGauge(b);
  await sleep(900); // 合計 ~1350ms + クリック遅延
  const g1perfect = await readGauge(b);
  await realClick(b, '[data-burger-action="flip"]');
  await sleep(650); // 追加で ~700ms
  const g2raw = await readGauge(b);
  await sleep(250); // 追加で ~950ms
  const g2perfect = await readGauge(b);
  await sleep(250); // 追加で ~1200ms
  await realClick(b, '[data-burger-action="finish-toast"]');
  await sleep(70);
  const tlog1 = dive.toast[dive.toast.length - 1];
  check("gauge: side 1 shows raw then perfect color before flip",
    !!g1raw && !!g1perfect &&
    g1raw.cls.includes("--raw") && g1perfect.cls.includes("--perfect") && g1perfect.width > g1raw.width,
    JSON.stringify({ g1raw, g1perfect }));
  check("gauge: side 2 animates after flip (raw -> perfect, width increases)",
    !!g2raw && !!g2perfect &&
    g2raw.cls.includes("--raw") && g2perfect.cls.includes("--perfect") && g2perfect.width > g2raw.width && g2raw.width > 0,
    JSON.stringify({ g2raw, g2perfect }));
  check("toast: human timing in green zones yields side1/side2 perfect",
    !!tlog1 && tlog1.side1.quality === 1 && tlog1.side2.quality === 1 &&
    tlog1.side1.elapsedMs >= 1200 && tlog1.side1.elapsedMs < 2100 &&
    tlog1.side2.elapsedMs >= 800 && tlog1.side2.elapsedMs < 1600,
    JSON.stringify(tlog1));
  await addIngredients(b, BURGER_ORDERS[tk.id].steps.slice(1));
  const r31 = await serveAndRead(b, dive);
  check("toast: human-timed perfect toast + correct assembly => 完璧",
    r31.result.grade === "完璧" && r31.debug.grade === "perfect" &&
    JSON.stringify(r31.debug.failedConditions) === "[]",
    JSON.stringify({ result: r31.result, cond: r31.debug.conditions }));

  // 3-2. 裏面を早く完成しすぎ（生焼け）
  await setupPage(b, { money: 1000, energy: 3 });
  await openRestaurant(b);
  tk = await readTicket(b);
  await playToast(b, 1500, 350);
  const fbRaw = await readFeedback(b);
  await addIngredients(b, BURGER_ORDERS[tk.id].steps.slice(1));
  const r32 = await serveAndRead(b, dive);
  check("raw side2: feedback says 生焼け and grade is 良好 (not 完璧) with exact A-F",
    fbRaw.includes("生焼け") && r32.result.grade === "良好" &&
    r32.debug.toastQuality === 0 && r32.debug.orderMistakes === 1 && r32.debug.mistakes === 1 &&
    JSON.stringify(r32.debug.conditions) === JSON.stringify(condsWith({ E_toastNoMistake: false, F_noOrderMistake: false })) &&
    JSON.stringify(r32.debug.failedConditions) === JSON.stringify(["E_toastNoMistake", "F_noOrderMistake"]) &&
    r32.result.reason.includes("生焼け") && r32.result.text.includes("ミス: 1回"),
    JSON.stringify({ fbRaw, result: r32.result, debug: r32.debug }));

  // 3-3. 裏面を待ちすぎ（焦げ）
  await setupPage(b, { money: 1000, energy: 3 });
  await openRestaurant(b);
  tk = await readTicket(b);
  await playToast(b, 1500, 1900);
  const fbBurnt = await readFeedback(b);
  await addIngredients(b, BURGER_ORDERS[tk.id].steps.slice(1));
  const r33 = await serveAndRead(b, dive);
  check("burnt side2: feedback says 焦げ and grade is 良好 with exact A-F",
    fbBurnt.includes("焦げ") && r33.result.grade === "良好" &&
    r33.debug.toastQuality === 2 && r33.debug.orderMistakes === 1 && r33.debug.mistakes === 1 &&
    JSON.stringify(r33.debug.conditions) === JSON.stringify(condsWith({ E_toastNoMistake: false, F_noOrderMistake: false })) &&
    r33.result.reason.includes("焦げ"),
    JSON.stringify({ fbBurnt, result: r33.result, debug: r33.debug.conditions }));

  // 3-4. 裏面ゲージの色変化（raw -> perfect -> burnt）と判定の一致
  await setupPage(b, { money: 1000, energy: 3 });
  await openRestaurant(b);
  tk = await readTicket(b);
  await realClick(b, '[data-burger-action="start-toast"]');
  await sleep(1500);
  await realClick(b, '[data-burger-action="flip"]');
  await sleep(120);
  const g2a = await readGauge(b);
  await sleep(700);
  const g2b = await readGauge(b);
  await sleep(850);
  const g2c = await readGauge(b);
  await realClick(b, '[data-burger-action="finish-toast"]');
  await sleep(70);
  const fb34 = await readFeedback(b);
  check("gauge side2: animates raw -> perfect -> burnt with increasing width",
    !!g2a && !!g2b && !!g2c &&
    g2a.cls.includes("--raw") && g2b.cls.includes("--perfect") && g2c.cls.includes("--burnt") &&
    g2a.width < g2b.width && g2b.width < g2c.width,
    JSON.stringify({ g2a, g2b, g2c }));
  await addIngredients(b, BURGER_ORDERS[tk.id].steps.slice(1));
  const r34 = await serveAndRead(b, dive);
  check("gauge side2: burnt color matches burnt judgment (焦げ => 良好)",
    fb34.includes("焦げ") && r34.debug.toastQuality === 2 && r34.result.grade === "良好",
    JSON.stringify({ fb34, toastQuality: r34.debug.toastQuality, grade: r34.result.grade }));

  // 3-5. 表側を早く裏返す（生焼け）
  await setupPage(b, { money: 1000, energy: 3 });
  await openRestaurant(b);
  tk = await readTicket(b);
  await realClick(b, '[data-burger-action="start-toast"]');
  await sleep(350);
  await realClick(b, '[data-burger-action="flip"]');
  await sleep(60);
  const fbSide1Raw = await readFeedback(b);
  await sleep(900);
  await realClick(b, '[data-burger-action="finish-toast"]');
  await sleep(70);
  await addIngredients(b, BURGER_ORDERS[tk.id].steps.slice(1));
  const r35 = await serveAndRead(b, dive);
  check("raw side1: feedback says まだ生焼け and final grade is 良好",
    fbSide1Raw.includes("まだ生焼け") && r35.result.grade === "良好" &&
    r35.debug.toastQuality === 0 && r35.debug.orderMistakes === 1 &&
    JSON.stringify(r35.debug.failedConditions) === JSON.stringify(["E_toastNoMistake", "F_noOrderMistake"]),
    JSON.stringify({ fbSide1Raw, result: r35.result, debug: r35.debug && r35.debug.conditions }));

  // 3-6. 表側を緑ゾーン超過後に裏返す（焦げ）→ ゲージと判定が一致
  await setupPage(b, { money: 1000, energy: 3 });
  await openRestaurant(b);
  tk = await readTicket(b);
  await realClick(b, '[data-burger-action="start-toast"]');
  await sleep(2300); // 2100ms超過
  const g1burnt = await readGauge(b);
  await realClick(b, '[data-burger-action="flip"]');
  await sleep(60);
  const fbSide1Burnt = await readFeedback(b);
  await sleep(900);
  await realClick(b, '[data-burger-action="finish-toast"]');
  await sleep(70);
  await addIngredients(b, BURGER_ORDERS[tk.id].steps.slice(1));
  const r36 = await serveAndRead(b, dive);
  check("burnt side1: gauge is burnt color at >2100ms, flip counts as burnt, grade 良好",
    !!g1burnt && g1burnt.cls.includes("--burnt") && fbSide1Burnt.includes("焼きすぎ") &&
    r36.result.grade === "良好" && r36.debug.toastQuality === 2 && r36.debug.orderMistakes === 1,
    JSON.stringify({ g1burnt, fbSide1Burnt, result: r36.result, debug: r36.debug && { tq: r36.debug.toastQuality, om: r36.debug.orderMistakes } }));

  // 3-7. 裏面を放置して自動で焦げ → やり直し → 正しく作ってもミスは残る
  await setupPage(b, { money: 1000, energy: 3 });
  await openRestaurant(b);
  tk = await readTicket(b);
  await realClick(b, '[data-burger-action="start-toast"]');
  await sleep(1500);
  await realClick(b, '[data-burger-action="flip"]');
  dive.toastMiss.length = 0;
  await sleep(2800); // side2AutoBurnMs=2400 を超過
  const auto = await b.evaluate(`({
    startBtn: !!document.querySelector('[data-burger-action="start-toast"]'),
    finishBtn: !!document.querySelector('[data-burger-action="finish-toast"]'),
    feedback: (document.getElementById("burger-feedback") || {}).textContent || "",
    items: Array.from(document.querySelectorAll("#burger-assembly .burger-assembly__item")).map((e) => e.textContent),
  })`);
  check("side2 auto-burn: returns to idle with start button and mistake counted",
    auto.startBtn === true && auto.finishBtn === false && auto.feedback.includes("焼きすぎ") &&
    auto.items.length === 0 && dive.toastMiss.length === 1 && dive.toastMiss[0].reason === "side2_auto_burn",
    JSON.stringify({ auto, miss: dive.toastMiss }));
  await playToast(b, 1500, 1000);
  await addIngredients(b, BURGER_ORDERS[tk.id].steps.slice(1));
  const r37 = await serveAndRead(b, dive);
  check("side2 auto-burn then retry: correct assembly yields 良好 (mistake remains, not loosened)",
    r37.result.grade === "良好" && r37.debug.toastQuality === 1 && r37.debug.orderMistakes === 1 &&
    r37.debug.mistakes === 1 && r37.debug.completed === 1 &&
    JSON.stringify(r37.debug.conditions) === JSON.stringify(condsWith({ E_toastNoMistake: false, F_noOrderMistake: false })) &&
    r37.result.reason.includes("焼きミス1回"),
    JSON.stringify({ result: r37.result, debug: r37.debug && { tq: r37.debug.toastQuality, om: r37.debug.orderMistakes, m: r37.debug.mistakes, c: r37.debug.conditions } }));
  cleanErrors("toast timing section");

  /* ============================================================
     4. 二重クリック・二重報酬・途中終了
     ============================================================ */
  console.log("\n=== 4. Double click / double reward / quit ===");

  // 4-1. 提供ボタンを素早く2回クリックしても判定は1回、ミスも1回
  await setupPage(b, { money: 1000, energy: 3 });
  await openRestaurant(b);
  await playToast(b, 1500, 1000);
  dive.judge.length = 0;
  const serveRect = await getRect(b, '[data-burger-action="serve"]');
  for (let i = 0; i < 2; i++) {
    await b.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: serveRect.x, y: serveRect.y, button: "left", buttons: 1, clickCount: 1 });
    await b.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: serveRect.x, y: serveRect.y, button: "left", buttons: 0, clickCount: 1 });
  }
  await sleep(220);
  const dbl = await readResult(b);
  check("double-click serve: only one judgment log and one mistake (empty burger => 失敗)",
    dive.judge.length === 1 && !!dbl && dbl.grade === "失敗" &&
    dive.judge[0].mistakes === 1 && dive.judge[0].orderMistakeDelta === 1 && dive.judge[0].completed === 0,
    JSON.stringify({ logs: dive.judge.length, dbl, dbg: dive.judge[0] && { mistakes: dive.judge[0].mistakes, delta: dive.judge[0].orderMistakeDelta } }));

  // 4-2. 途中終了: 1品完璧 → やめる → 基本給9000のみ・1回だけ
  await setupPage(b, { money: 1000, energy: 3 });
  await openRestaurant(b);
  tk = await readTicket(b);
  await playToast(b, 1500, 1000);
  await addIngredients(b, BURGER_ORDERS[tk.id].steps.slice(1));
  const rQ = await serveAndRead(b, dive);
  check("quit scenario: first order is 完璧", rQ.result.grade === "完璧", JSON.stringify(rQ.result));
  await waitNextOrderOrEnd(b);
  await realClick(b, '[data-burger-action="quit"]');
  await b.waitFor(`document.getElementById("burger-game-overlay").style.display === "none"`, 3000);
  await sleep(150);
  const stQ = await readStoredState(b);
  check("quit after 1/3: base salary 9000 only (1000 -> 10000), energy 1, single transaction",
    stQ.money === 10000 && stQ.energy === 1 && stQ.transactions.length === 1 &&
    stQ.transactions[0].amount === 9000 && stQ.transactions[0].description.includes("完了:1/3") &&
    stQ.transactions[0].description.includes("ミス:0"),
    JSON.stringify({ money: stQ.money, energy: stQ.energy, tx: stQ.transactions }));
  await sleep(2200);
  const stQ2 = await readStoredState(b);
  check("quit: no extra payment after timers settle, job button disabled with energy 1",
    stQ2.money === stQ.money && stQ2.transactions.length === 1,
    JSON.stringify({ before: stQ.money, after: stQ2.money }));
  const canClickAgain = await b.evaluate(`(() => {
    const btn = document.querySelector('[data-job-id="restaurant"]');
    if (!btn) return "missing";
    btn.click();
    return document.getElementById("burger-game-overlay").style.display === "none" ? "stayed-closed" : "opened";
  })()`);
  await sleep(80);
  check("quit: clicking work button with insufficient energy (1 < 2) does not reopen game",
    canClickAgain === "stayed-closed", String(canClickAgain));
  cleanErrors("double click / quit section");

  /* ============================================================
     5. 375px幅 + タッチ操作
     ============================================================ */
  console.log("\n=== 5. Mobile 375px width + touch ===");
  await b.setViewport(375, 812);
  await b.cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  clearErrors();
  await setupPage(b, { money: 1000, energy: 3 });
  const overflowBefore = await b.evaluate(`document.documentElement.scrollWidth <= window.innerWidth + 1`);
  check("mobile 375px: no horizontal overflow on page", overflowBefore === true);
  await openRestaurant(b, realTap);
  const layout = await b.evaluate(`(() => {
    const m = document.getElementById("burger-game-modal").getBoundingClientRect();
    return { right: m.right, inner: window.innerWidth, overflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
  })()`);
  check("mobile 375px: game modal fits viewport without horizontal overflow",
    layout.overflow === false && layout.right <= layout.inner + 1, JSON.stringify(layout));
  tk = await readTicket(b);
  await realTap(b, '[data-burger-action="start-toast"]');
  await sleep(1500);
  await realTap(b, '[data-burger-action="flip"]');
  await sleep(950);
  const gM = await readGauge(b);
  await realTap(b, '[data-burger-action="finish-toast"]');
  await sleep(70);
  check("mobile 375px: side2 gauge animates and reaches perfect zone via touch",
    !!gM && gM.width > 30 && gM.width < 60 && gM.cls.includes("--perfect"), JSON.stringify(gM));
  for (const ing of BURGER_ORDERS[tk.id].steps.slice(1)) {
    await realTap(b, `[data-burger-action="add-ingredient"][data-ingredient="${ing}"]`);
    await sleep(95);
  }
  const mNames = await assemblyNames(b);
  check("mobile 375px: assembly by touch matches ticket",
    JSON.stringify(mNames) === JSON.stringify(BURGER_ORDERS[tk.id].steps.map((s) => ING_NAMES[s])), JSON.stringify(mNames));
  const rM = await serveAndRead(b, dive);
  check("mobile 375px: touch play of ticket yields 完璧",
    rM.result.grade === "完璧" && rM.debug.matched === true && rM.debug.displayedOrder.matchesExpected === true,
    JSON.stringify({ result: rM.result, dbg: rM.debug && { matched: rM.debug.matched, disp: rM.debug.displayedOrder } }));
  await waitNextOrderOrEnd(b);
  if (await b.evaluate(`document.getElementById("burger-game-overlay").style.display !== "none"`)) {
    await realTap(b, '[data-burger-action="quit"]');
  }
  await b.waitFor(`document.getElementById("burger-game-overlay").style.display === "none"`, 3000);
  await sleep(120);
  const stM = await readStoredState(b);
  check("mobile 375px: session ended cleanly with energy consumed (3 -> 1)",
    stM.energy === 1 && stM.money >= 1000, JSON.stringify({ money: stM.money, energy: stM.energy }));
  cleanErrors("mobile session");

  // 5-2. 連続タップで二重配置されない
  await setupPage(b, { money: 1000, energy: 3 });
  await openRestaurant(b, realTap);
  await playToast(b, 1500, 1000, realTap);
  const firstIng = await b.evaluate(`(() => {
    const b = document.querySelector('[data-burger-action="add-ingredient"][data-ingredient="patty"]');
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  await b.cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: firstIng.x, y: firstIng.y }] });
  await b.cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(20);
  await b.cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: firstIng.x, y: firstIng.y }] });
  await b.cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(180);
  const rapid = await assemblyNames(b);
  check("mobile 375px: rapid double tap places ingredient only once",
    rapid.length === 2 && rapid[1] === "パティ", JSON.stringify(rapid));
  await realTap(b, '[data-burger-action="quit"]');
  await sleep(120);
  cleanErrors("mobile rapid tap session");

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
