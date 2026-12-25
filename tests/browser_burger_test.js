/* ============================================================
   MottoTools 人生シミュレーター
   ハンバーガー屋ミニゲーム ブラウザ実動作テスト
   - 注文判定（4種の正解ケース / 5種の不正解ケース）
   - バンズ焼き（適正タイミング / 生焼け / 焼きすぎ）
   - 給料・行動力・銀行履歴・二重支払い防止
   - PC幅 / 375px幅・タッチ操作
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
  "チーズバーガー": ["bun-bottom", "patty", "cheese", "bun-top"],
  "チーズ抜きバーガー": ["bun-bottom", "patty", "bun-top"],
  "レタスバーガー": ["bun-bottom", "lettuce", "patty", "bun-top"],
  "ダブルチーズバーガー": ["bun-bottom", "patty", "cheese", "patty", "cheese", "bun-top"],
};

const ING_NAMES = {
  "bun-bottom": "バンズ(下)",
  "patty": "パティ",
  "cheese": "チーズ",
  "lettuce": "レタス",
  "bun-top": "バンズ(上)",
};

function baseState(overrides) {
  return Object.assign({
    day: 4,
    money: 1000,
    job: null,
    reputation: 50,
    credit: 50,
    hasPhone: false,
    inventory: [],
    housing: "apartment_small",
    energy: 3,
    events: [],
    playCount: 0,
    lastSaved: null,
    notifications: [],
    messages: [],
    transactions: [],
    nextNotificationId: 1,
    nextMessageId: 1,
    completedEvents: [],
    lastEventDay: 0,
    eventCooldown: {},
    suspiciousJobUnlocked: false,
    eventHistory: [],
    furniture: [],
    npcRelations: {},
    lifeRecords: {
      jobs: [],
      totalIncome: 0,
      totalExpense: 0,
      housingHistory: [],
      furnitureHistory: [],
      eventsEncountered: [],
      npcsMet: [],
      endingsReached: [],
      daysLived: 0,
    },
    endingTriggered: false,
    endingId: null,
  }, overrides);
}

async function setupPage(b, overrides) {
  await b.navigate("tools/life-simulator.html");
  await sleep(120);
  const json = JSON.stringify(baseState(overrides));
  await b.evaluate(`localStorage.setItem(${JSON.stringify(STATE_KEY)}, ${JSON.stringify(json)})`);
  await b.navigate("tools/life-simulator.html");
  await sleep(180);
}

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
  await sleep(30);
  await b.cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(50);
}

async function openRestaurant(b, clickFn = realClick) {
  await b.evaluate(`document.querySelector('.life-tab[data-tab="work"]').click()`);
  await sleep(80);
  await clickFn(b, '[data-job-id="restaurant"]');
  await b.waitFor(`document.getElementById("burger-game-overlay").style.display !== "none" && !!document.querySelector(".burger-game")`, 5000);
  await sleep(100);
}

async function currentOrderInfo(b) {
  return b.evaluate(`(() => {
    const t = document.querySelector(".burger-order__title");
    const s = document.querySelector(".burger-order__steps");
    return { title: t ? t.textContent : "", steps: s ? s.textContent : "" };
  })()`);
}

async function makeToastPerfect(b, clickFn = realClick) {
  await clickFn(b, '[data-burger-action="start-toast"]');
  await sleep(1450);
  await clickFn(b, '[data-burger-action="flip"]');
  await sleep(1030);
  await clickFn(b, '[data-burger-action="finish-toast"]');
  await sleep(80);
  return b.evaluate(`({
    items: Array.from(document.querySelectorAll("#burger-assembly .burger-assembly__item")).map((e) => e.textContent),
    feedback: (document.getElementById("burger-feedback") || {}).textContent || "",
    toastPanelVisible: !!document.querySelector(".burger-toast"),
  })`);
}

async function addIngredient(b, ing, clickFn = realClick) {
  await clickFn(b, `[data-burger-action="add-ingredient"][data-ingredient="${ing}"]`);
  // 連打防止の80msロックを超える間隔を空ける
  await sleep(110);
}

async function assemblyNames(b) {
  return b.evaluate(`Array.from(document.querySelectorAll("#burger-assembly .burger-assembly__item")).map((e) => e.textContent)`);
}

async function serveAndRead(b, clickFn = realClick) {
  await clickFn(b, '[data-burger-action="serve"]');
  await b.waitFor(`!!document.querySelector(".burger-result")`, 3000);
  await sleep(60);
  return b.evaluate(`(() => {
    const root = document.querySelector(".burger-result");
    const grade = root.querySelector(".burger-result__grade");
    return {
      grade: grade ? grade.textContent.trim() : "",
      gradeClass: grade ? grade.className : "",
      text: root.textContent,
    };
  })()`);
}

async function waitForNextOrderOrEnd(b) {
  await b.waitFor(`(() => {
    const overlay = document.getElementById("burger-game-overlay");
    if (overlay && overlay.style.display === "none") return true;
    return !document.querySelector(".burger-result") && !!document.querySelector(".burger-order__title");
  })()`, 5000);
  await sleep(100);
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

(async () => {
  const b = await launchBrowser();
  console.log("Browser:", b.chromePath);
  console.log("Server:", b.baseUrl);

  const debugLogs = [];
  b.cdp.on("Runtime.consoleAPICalled", (params) => {
    if (params.type !== "log" || !params.args || params.args.length < 2) return;
    if (params.args[0].value !== "[BurgerGame] 注文判定") return;
    const raw = params.args[1].value;
    try {
      debugLogs.push(JSON.parse(raw));
    } catch (e) {
      debugLogs.push({ raw });
    }
  });

  const cleanErrors = (label) => {
    check(label + ": no exceptions / console errors",
      b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0,
      b.state.exceptions.concat(b.state.consoleErrors).join(" | "));
  };

  /* ------------------------------------------------------------
     1. 正解ケース（day=4 → チーズ / チーズ抜き / レタス）
     ------------------------------------------------------------ */
  console.log("\n=== 1. Positive orders (day=4) ===");
  await setupPage(b, { day: 4, money: 1000, energy: 3 });
  await openRestaurant(b);

  const orderNames1 = ["チーズバーガー", "チーズ抜きバーガー", "レタスバーガー"];
  for (let i = 0; i < orderNames1.length; i++) {
    const name = orderNames1[i];
    const info = await currentOrderInfo(b);
    check(`order ${i + 1}: shows ${name}`, info.title.includes(name), info.title);

    const toast = await makeToastPerfect(b);
    check(`order ${i + 1}: perfect toast auto-adds only bun-bottom`,
      toast.items.length === 1 && toast.items[0] === ING_NAMES["bun-bottom"] && !toast.toastPanelVisible,
      JSON.stringify(toast));

    if (i === 0) {
      const before = (await assemblyNames(b)).length;
      await addIngredient(b, "patty");
      const afterNames = await assemblyNames(b);
      const fb = await b.evaluate(`(document.getElementById("burger-feedback") || {}).textContent || ""`);
      check("desktop: single click on パティ adds exactly one item",
        afterNames.length === before + 1 && afterNames[afterNames.length - 1] === "パティ",
        JSON.stringify({ before, afterNames }));
      check("desktop: visual feedback shown after adding ingredient",
        fb.includes("パティを追加しました"), fb);
      for (const ing of BURGER_ORDERS[name].slice(2)) {
        await addIngredient(b, ing);
      }
    } else {
      for (const ing of BURGER_ORDERS[name].slice(1)) {
        await addIngredient(b, ing);
      }
    }

    const names = await assemblyNames(b);
    const expectedNames = BURGER_ORDERS[name].map((x) => ING_NAMES[x]);
    check(`order ${i + 1} (${name}): assembly display matches order`,
      JSON.stringify(names) === JSON.stringify(expectedNames),
      JSON.stringify(names));

    debugLogs.length = 0;
    const res = await serveAndRead(b);
    const dbg = debugLogs[debugLogs.length - 1];
    check(`order ${i + 1} (${name}): grade is 完璧`,
      res.grade === "完璧" && res.text.includes("注文どおりに完成しました"),
      JSON.stringify(res));
    check(`order ${i + 1} (${name}): debug matched and expected/actual arrays equal`,
      !!dbg && dbg.matched === true &&
      JSON.stringify(dbg.expected) === JSON.stringify(BURGER_ORDERS[name]) &&
      JSON.stringify(dbg.actual) === JSON.stringify(BURGER_ORDERS[name]),
      JSON.stringify(dbg));
    check(`order ${i + 1} (${name}): debug lengths and mismatch index -1`,
      !!dbg && dbg.expectedLength === BURGER_ORDERS[name].length &&
      dbg.actualLength === BURGER_ORDERS[name].length &&
      dbg.firstMismatchIndex === -1,
      JSON.stringify(dbg));

    if (i < orderNames1.length - 1) {
      const stored = await readStoredState(b);
      check(`order ${i + 1}: no salary paid while still working`, stored.money === 1000, String(stored.money));
      await waitForNextOrderOrEnd(b);
    }
  }

  await b.waitFor(`document.getElementById("burger-game-overlay").style.display === "none"`, 5000);
  await sleep(150);
  const stored1 = await readStoredState(b);
  check("3 perfect orders: salary 9000 + 50% bonus = 13500 added once",
    stored1.money === 1000 + 13500, String(stored1.money));
  check("3 perfect orders: energy consumed by 2 (3 -> 1)",
    stored1.energy === 1, String(stored1.energy));
  check("3 perfect orders: single income transaction with details",
    stored1.transactions.length === 1 &&
    stored1.transactions[0].type === "income" &&
    stored1.transactions[0].amount === 13500 &&
    stored1.transactions[0].description.includes("完了:3/3") &&
    stored1.transactions[0].description.includes("ミス:0"),
    JSON.stringify(stored1.transactions));
  check("3 perfect orders: reputation +3 (50 -> 53)",
    stored1.reputation === 53, String(stored1.reputation));
  const hud1 = await readHud(b);
  check("3 perfect orders: HUD reflects money/energy/reputation",
    hud1.money === "14,500円" && hud1.energy === "1" && hud1.reputation === "53",
    JSON.stringify(hud1));

  await b.evaluate(`window._burgerServe(); window._burgerQuit();`);
  await sleep(150);
  const stored1b = await readStoredState(b);
  check("after finish: extra serve/quit calls do not pay again",
    stored1b.money === stored1.money && stored1b.transactions.length === stored1.transactions.length,
    JSON.stringify({ before: stored1.money, after: stored1b.money }));
  cleanErrors("positive session");

  /* ------------------------------------------------------------
     2. ダブルチーズバーガー正解 + 途中終了
     ------------------------------------------------------------ */
  console.log("\n=== 2. Double cheeseburger (day=1) + quit midway ===");
  await setupPage(b, { day: 1, money: 1000, energy: 3 });
  await openRestaurant(b);
  let info2 = await currentOrderInfo(b);
  check("day=1 first order is ダブルチーズバーガー", info2.title.includes("ダブルチーズバーガー"), info2.title);

  const toast2 = await makeToastPerfect(b);
  check("double cheeseburger: bun-bottom auto-added after toast",
    toast2.items.length === 1 && toast2.items[0] === ING_NAMES["bun-bottom"], JSON.stringify(toast2));
  for (const ing of ["patty", "cheese", "patty", "cheese", "bun-top"]) {
    await addIngredient(b, ing);
  }
  const names2 = await assemblyNames(b);
  check("double cheeseburger: assembly display matches order",
    JSON.stringify(names2) === JSON.stringify(["バンズ(下)", "パティ", "チーズ", "パティ", "チーズ", "バンズ(上)"]),
    JSON.stringify(names2));

  debugLogs.length = 0;
  const res2 = await serveAndRead(b);
  const dbg2 = debugLogs[debugLogs.length - 1];
  check("double cheeseburger: grade is 完璧", res2.grade === "完璧", JSON.stringify(res2));
  check("double cheeseburger: debug arrays equal expected",
    !!dbg2 && dbg2.matched === true &&
    JSON.stringify(dbg2.expected) === JSON.stringify(BURGER_ORDERS["ダブルチーズバーガー"]) &&
    JSON.stringify(dbg2.actual) === JSON.stringify(BURGER_ORDERS["ダブルチーズバーガー"]),
    JSON.stringify(dbg2));
  const stored2a = await readStoredState(b);
  check("double cheeseburger: no salary paid at serve time", stored2a.money === 1000, String(stored2a.money));

  await waitForNextOrderOrEnd(b);
  await realClick(b, '[data-burger-action="quit"]');
  await b.waitFor(`document.getElementById("burger-game-overlay").style.display === "none"`, 3000);
  await sleep(120);
  const stored2 = await readStoredState(b);
  check("quit after 1/3 orders: only base salary 9000 paid (no bonus for unfinished)",
    stored2.money === 1000 + 9000, String(stored2.money));
  check("quit after 1/3: energy -2 and single income transaction",
    stored2.energy === 1 &&
    stored2.transactions.length === 1 &&
    stored2.transactions[0].amount === 9000 &&
    stored2.transactions[0].description.includes("完了:1/3"),
    JSON.stringify({ energy: stored2.energy, transactions: stored2.transactions }));

  await b.evaluate(`window._burgerQuit(); window._burgerQuit();`);
  await sleep(120);
  const stored2b = await readStoredState(b);
  check("quit: repeated quit calls do not pay again",
    stored2b.money === stored2.money && stored2b.transactions.length === 1,
    JSON.stringify({ before: stored2.money, after: stored2b.money }));
  cleanErrors("double cheeseburger / quit session");

  /* ------------------------------------------------------------
     3. 不正解ケース（day=3 → チーズ抜きバーガー）
     ------------------------------------------------------------ */
  console.log("\n=== 3. Negative order judgments (day=3: チーズ抜きバーガー) ===");
  const negativeCases = [
    { name: "extra lettuce", add: ["patty", "lettuce", "bun-top"] },
    { name: "extra cheese", add: ["patty", "cheese", "bun-top"] },
    { name: "missing ingredient (no bun-top)", add: ["patty"] },
    { name: "wrong order (bun-top before patty)", add: ["bun-top", "patty"] },
    { name: "duplicate same ingredient (extra patty)", add: ["patty", "patty", "bun-top"] },
  ];

  for (const tc of negativeCases) {
    await setupPage(b, { day: 3, money: 1000, energy: 3 });
    await openRestaurant(b);
    const inf = await currentOrderInfo(b);
    check(`negative [${tc.name}]: base order is チーズ抜きバーガー`, inf.title.includes("チーズ抜きバーガー"), inf.title);

    await makeToastPerfect(b);
    for (const ing of tc.add) {
      await addIngredient(b, ing);
    }

    debugLogs.length = 0;
    const r = await serveAndRead(b);
    const d = debugLogs[debugLogs.length - 1];
    check(`negative [${tc.name}]: grade is 失敗`,
      r.grade === "失敗" && r.gradeClass.includes("--fail"),
      JSON.stringify(r));
    check(`negative [${tc.name}]: result says mismatch`,
      r.text.includes("注文と一致しませんでした"), r.text);
    check(`negative [${tc.name}]: debug matched false and mismatch index recorded`,
      !!d && d.matched === false && d.firstMismatchIndex >= 0 &&
      JSON.stringify(d.expected) === JSON.stringify(BURGER_ORDERS["チーズ抜きバーガー"]) &&
      Array.isArray(d.actual),
      JSON.stringify(d));
    check(`negative [${tc.name}]: exactly one mistake counted`,
      !!d && d.mistakes === 1, JSON.stringify(d));
    cleanErrors(`negative [${tc.name}] session`);
  }

  /* ------------------------------------------------------------
     4. 生焼け・焼きすぎ判定（バンズ焼きのタイミング）
     ------------------------------------------------------------ */
  console.log("\n=== 4. Toast timing (raw / burnt) ===");

  // 生焼け: 焼き始めてすぐ裏返す
  await setupPage(b, { day: 4, money: 1000, energy: 3 });
  await openRestaurant(b);
  await realClick(b, '[data-burger-action="start-toast"]');
  await sleep(400); // < 1200ms
  await realClick(b, '[data-burger-action="flip"]');
  await realClick(b, '[data-burger-action="finish-toast"]');
  await sleep(100);
  const rawInfo = await b.evaluate(`({
    feedback: (document.getElementById("burger-feedback") || {}).textContent || "",
    items: document.querySelectorAll("#burger-assembly .burger-assembly__item").length,
  })`);
  check("raw toast: feedback indicates raw and bun-bottom still added",
    rawInfo.feedback.includes("生焼け") && rawInfo.items === 1,
    JSON.stringify(rawInfo));
  // 生焼けのまま正しい具材を置いて提供すると 完璧 にはならない（良好）
  for (const ing of ["patty", "cheese", "bun-top"]) {
    await addIngredient(b, ing);
  }
  const rawServe = await serveAndRead(b);
  check("raw toast + correct assembly: not 完璧, judgment is 良好",
    rawServe.grade === "良好" && rawServe.text.includes("注文どおりに完成しました"),
    JSON.stringify(rawServe));

  // 焼きすぎ: 裏返さずに放置（4秒超）
  await setupPage(b, { day: 4, money: 1000, energy: 3 });
  await openRestaurant(b);
  await realClick(b, '[data-burger-action="start-toast"]');
  await sleep(4300);
  const burntInfo = await b.evaluate(`({
    feedback: (document.getElementById("burger-feedback") || {}).textContent || "",
    startBtn: !!document.querySelector('[data-burger-action="start-toast"]'),
    lastAdded: Array.from(document.querySelectorAll("#burger-assembly .burger-assembly__item")).map((e) => e.textContent),
  })`);
  check("burnt toast: auto fails after >4s and returns to start-toast state",
    burntInfo.feedback.includes("焼きすぎ") && burntInfo.startBtn === true && burntInfo.lastAdded.length === 0,
    JSON.stringify(burntInfo));

  // 焼きすぎた後の正しい焼き直し: 1回目の焦げによるミスが残るため 完璧 にならない
  await makeToastPerfect(b);
  for (const ing of ["patty", "cheese", "bun-top"]) {
    await addIngredient(b, ing);
  }
  const burntServe = await serveAndRead(b);
  check("burnt then re-toasted + correct assembly: not 完璧 (1 toast mistake counted)",
    burntServe.grade === "良好" && burntServe.text.includes("注文どおりに完成しました") && burntServe.text.includes("ミス: 1回"),
    JSON.stringify(burntServe));

  /* ------------------------------------------------------------
     5. 375px幅 + タッチ操作
     ------------------------------------------------------------ */
  console.log("\n=== 5. Mobile 375px width + touch ===");
  await b.setViewport(375, 812);
  await b.cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await setupPage(b, { day: 4, money: 1000, energy: 3 });

  const overflowBefore = await b.evaluate(`document.documentElement.scrollWidth <= window.innerWidth + 1`);
  check("mobile 375px: no horizontal overflow on page", overflowBefore === true);

  await openRestaurant(b, realTap);
  const mobileLayout = await b.evaluate(`(() => {
    const modal = document.getElementById("burger-game-modal").getBoundingClientRect();
    return {
      modalRight: modal.right,
      innerWidth: window.innerWidth,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  })()`);
  check("mobile 375px: game modal fits viewport without horizontal overflow",
    mobileLayout.overflow === false && mobileLayout.modalRight <= mobileLayout.innerWidth + 1,
    JSON.stringify(mobileLayout));

  const mToast = await makeToastPerfect(b, realTap);
  check("mobile 375px: toast perfect via touch adds bun-bottom",
    mToast.items.length === 1 && mToast.items[0] === ING_NAMES["bun-bottom"],
    JSON.stringify(mToast));

  const beforeCount = await b.evaluate(`document.querySelectorAll("#burger-assembly .burger-assembly__item").length`);
  await realTap(b, '[data-burger-action="add-ingredient"][data-ingredient="patty"]');
  await sleep(120);
  const afterTap = await b.evaluate(`({
    count: document.querySelectorAll("#burger-assembly .burger-assembly__item").length,
    feedback: (document.getElementById("burger-feedback") || {}).textContent || "",
  })`);
  check("mobile 375px: single tap on パティ adds exactly one item",
    afterTap.count === beforeCount + 1, JSON.stringify({ beforeCount, afterTap }));
  check("mobile 375px: visual feedback shown after tap",
    afterTap.feedback.includes("パティを追加しました"), afterTap.feedback);

  // 連打（80ms以内の連続タップ）では二重配置されない
  const beforeRapid = await b.evaluate(`document.querySelectorAll("#burger-assembly .burger-assembly__item").length`);
  // 同じ要素を素早く2回タップ → ロックで1回だけ追加される想定
  const rectCheese = await getRect(b, '[data-burger-action="add-ingredient"][data-ingredient="cheese"]');
  await b.cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: rectCheese.x, y: rectCheese.y }] });
  await b.cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await b.cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: rectCheese.x, y: rectCheese.y }] });
  await b.cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(150);
  const afterRapid = await b.evaluate(`document.querySelectorAll("#burger-assembly .burger-assembly__item").length`);
  check("mobile 375px: rapid double tap does not double-place ingredient",
    afterRapid === beforeRapid + 1, JSON.stringify({ beforeRapid, afterRapid }));

  // 続けて上バンズを置いて提供（チーズバーガー）
  await addIngredient(b, "bun-top", realTap);
  const mNames = await assemblyNames(b);
  check("mobile 375px: assembly matches チーズバーガー",
    JSON.stringify(mNames) === JSON.stringify(["バンズ(下)", "パティ", "チーズ", "バンズ(上)"]),
    JSON.stringify(mNames));
  debugLogs.length = 0;
  const mServe = await serveAndRead(b, realTap);
  const mDbg = debugLogs[debugLogs.length - 1];
  check("mobile 375px: serve via touch gives 完璧",
    mServe.grade === "完璧" && mServe.text.includes("注文どおりに完成しました"),
    JSON.stringify(mServe));
  check("mobile 375px: debug matched true",
    !!mDbg && mDbg.matched === true, JSON.stringify(mDbg));

  await waitForNextOrderOrEnd(b);
  if (await b.evaluate(`document.getElementById("burger-game-overlay").style.display !== "none"`)) {
    await realTap(b, '[data-burger-action="quit"]');
  }
  await b.waitFor(`document.getElementById("burger-game-overlay").style.display === "none"`, 3000);
  await sleep(120);
  const mStored = await readStoredState(b);
  check("mobile 375px: work ended cleanly, energy consumed",
    mStored.energy === 1, String(mStored.energy));
  cleanErrors("mobile session");

  await b.cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false }).catch(() => {});

  console.log("\n========================================");
  console.log(`RESULT: PASS=${pass} / FAIL=${fail}`);
  if (failures.length) {
    console.log("FAILED:");
    failures.forEach((f) => console.log("  - " + f));
  }
  console.log("========================================");

  await b.close();
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (err) => {
  console.error("TEST RUNNER ERROR:", err);
  process.exit(1);
});
