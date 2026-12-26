/* ============================================================
   MottoTools 3Dコンビニ 自動翌日進行 ブラウザ実動作テスト
   対象: tools/konbini/index.html（単独起動）
   確認内容:
   - 閉店後に日報が表示され、確認できる時間の後に自動で翌日へ進む
   - 翌日の営業が自動で開始される
   - 手動の「次の日を始める」ボタンが完全に存在しない
   - 日報の内容が正常に表示される
   - 日付が二重に進まない（連打・待機後も含む）
   - 一時停止中は自動進行しない／再開後に自動進行する
   - セーブ・ロード後も自動進行し、既存データが維持される
   - 破損セーブデータでも自動進行できる
   - ゲーム終了（pagehide）後は自動進行しない
   ============================================================ */
const fs = require("fs");
const path = require("path");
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

async function poll(b, expression, timeoutMs = 10000, intervalMs = 150) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      if (await b.evaluate(expression)) return true;
    } catch (e) {}
    await sleep(intervalMs);
  }
  return false;
}

const PRODUCT_NAMES = ["おにぎり", "サンドイッチ", "お弁当", "プリン", "お茶", "コーヒー", "アイス", "パン", "カップ麺", "ポテチ", "チョコ", "ティッシュ"];
const invTen = () => Object.fromEntries(PRODUCT_NAMES.map((n) => [n, 10]));

async function waitReady(b, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const ready = await b.evaluate(`(() => {
      const s = document.getElementById('status');
      return !!(s && /所持金\\s*[\\d,]+円/.test(s.textContent)) &&
        typeof window.getKonbiniGameResult === 'function' &&
        !!document.getElementById('report');
    })()`).catch(() => false);
    if (ready) return true;
    await sleep(200);
  }
  return false;
}

async function freshGame(b, options = {}) {
  await b.navigate("tools/konbini/index.html");
  await sleep(150);
  await b.evaluate(`localStorage.clear()`);
  if (options.rawSave !== undefined) {
    await b.evaluate(`localStorage.setItem('konbini-save', ${JSON.stringify(options.rawSave)})`);
  } else if (options.save !== undefined) {
    await b.evaluate(`localStorage.setItem('konbini-save', ${JSON.stringify(JSON.stringify(options.save))})`);
  }
  await b.navigate("tools/konbini/index.html");
  const ready = await waitReady(b);
  if (!ready) throw new Error("game did not become ready");
  await sleep(150);
}

async function readState(b) {
  return b.evaluate(`(() => {
    const report = document.getElementById('report');
    const sheet = document.getElementById('sheet');
    const note = document.getElementById('autoNextNote');
    const overlay = document.getElementById('overlay');
    let save = null;
    try { save = JSON.parse(localStorage.getItem('konbini-save')); } catch (e) { save = { parseError: String(e) }; }
    const result = typeof window.getKonbiniGameResult === 'function' ? window.getKonbiniGameResult() : null;
    return {
      reportHidden: report.hidden,
      sheetText: sheet.textContent,
      sheetButtons: Array.from(sheet.querySelectorAll('button')).map(x => x.textContent),
      nextDayButtons: Array.from(document.querySelectorAll('button'))
        .filter(x => /次の日|翌日/.test(x.textContent)).map(x => x.textContent),
      noteText: note ? note.textContent : '',
      overlayHidden: overlay.hidden,
      msg: document.getElementById('msg').textContent,
      status: document.getElementById('status').textContent,
      day: result ? result.day : null,
      result: result,
      save: save
    };
  })()`);
}

function staticChecks() {
  console.log("\n=== 1. 静的確認（ボタン削除・自動進行ガード） ===");
  const gameSrc = fs.readFileSync(path.join(__dirname, "..", "tools", "konbini", "game.js"), "utf8");
  const htmlSrc = fs.readFileSync(path.join(__dirname, "..", "tools", "konbini", "index.html"), "utf8");
  check("静的: game.js に「次の日を始める」ボタン生成が残っていない",
    !gameSrc.includes("次の日を始める"), "game.js に手動翌日ボタンの文字列が残っています");
  check("静的: index.html に手動の翌日ボタンがない",
    !/次の日を始める|次の日へ進む|翌日へ進む/.test(htmlSrc), "index.html に手動翌日ボタンの記述があります");
  check("静的: 自動翌日進行の遅延・二重実行ガード・終了処理がある",
    gameSrc.includes("NEXT_DAY_DELAY_MS") &&
    gameSrc.includes("scheduleNextDay") &&
    gameSrc.includes("dayTransitioning") &&
    gameSrc.includes("stopAutoNextDay") &&
    /addEventListener\('pagehide', stopAutoNextDay\)/.test(gameSrc));
}

async function mainAutoScenario(b) {
  console.log("\n=== 2. 閉店→日報→自動翌日→営業自動開始・二重進行防止 ===");
  await freshGame(b);
  const initial = await readState(b);
  check("初期状態: 手動の翌日ボタンが存在しない",
    initial.nextDayButtons.length === 0, initial.nextDayButtons);

  await b.evaluate(`document.getElementById('closeBtn').click()`);
  await sleep(350);
  const r1 = await readState(b);
  const requiredLabels = ["1日目の結果", "売上", "接客した人数", "売れた商品", "一番売れた商品", "所持金", "お釣りのミス", "品出し"];
  const missing = requiredLabels.filter((t) => !r1.sheetText.includes(t));
  check("閉店: 1日目の日報が正常に表示される",
    !r1.reportHidden && missing.length === 0,
    JSON.stringify({ missing, sheet: r1.sheetText.slice(0, 200) }));
  check("日報: 手動の「次の日を始める」ボタンが画面上に完全にない",
    r1.sheetButtons.length === 0 && r1.nextDayButtons.length === 0,
    JSON.stringify({ sheetButtons: r1.sheetButtons, nextDayButtons: r1.nextDayButtons }));
  check("日報: 自動で次の日へ進む案内が表示される",
    /自動/.test(r1.noteText) && /次の日/.test(r1.noteText), r1.noteText);

  // 遅延（4秒）より前は日報を確認できる状態のまま
  await sleep(1500);
  const during = await readState(b);
  check("日報: 自動移行前に確認できる時間がある",
    !during.reportHidden && during.day === 1,
    JSON.stringify({ hidden: during.reportHidden, day: during.day, msg: during.msg }));

  const toDay2 = await poll(b, `window.getKonbiniGameResult().day === 2 && document.getElementById('report').hidden`, 9000, 150);
  const after2 = await readState(b);
  check("自動翌日: 日報表示後に自動で2日目へ進む",
    toDay2 && after2.day === 2 && after2.reportHidden,
    JSON.stringify({ day: after2.day, hidden: after2.reportHidden, msg: after2.msg }));
  check("自動翌日: 翌日の営業が自動で開始される（開店メッセージ）",
    /2日目、開店！/.test(after2.msg), after2.msg);

  const customerAppeared = await poll(b,
    `/店内\\s*[1-9]\\d*人/.test(document.getElementById('status').textContent)`, 8000, 200);
  check("自動翌日: 翌日の営業処理が動いている（お客さんが来店）",
    customerAppeared, (await readState(b)).status);

  // 追加で待っても余分に進まない
  await sleep(1500);
  const stay2 = await readState(b);
  check("二重進行防止: 移行後に待っても日付が進まない",
    stay2.day === 2 && stay2.reportHidden,
    JSON.stringify({ day: stay2.day, hidden: stay2.reportHidden }));

  // 閉店ボタン連打でも日報・タイマーを作り直さず、1回だけ進む
  await b.evaluate(`(() => {
    const btn = document.getElementById('closeBtn');
    btn.click(); btn.click(); btn.click();
  })()`);
  await sleep(500);
  const day2Report = await readState(b);
  check("2日目: 閉店ボタンを連打しても2日目の日報のまま",
    !day2Report.reportHidden && day2Report.day === 2 && /2日目の結果/.test(day2Report.sheetText),
    JSON.stringify({ day: day2Report.day, hidden: day2Report.reportHidden, sheet: day2Report.sheetText.slice(0, 100) }));
  const toDay3 = await poll(b, `window.getKonbiniGameResult().day === 3 && document.getElementById('report').hidden`, 9000, 150);
  const after3 = await readState(b);
  check("自動翌日: 連打後も自動で3日目へ1回だけ進む",
    toDay3 && after3.day === 3 && after3.reportHidden,
    JSON.stringify({ day: after3.day, hidden: after3.reportHidden, msg: after3.msg }));
  await sleep(1200);
  const stay3 = await readState(b);
  check("二重進行防止: 連打後も余分に日付が進まない",
    stay3.day === 3 && stay3.reportHidden,
    JSON.stringify({ day: stay3.day, hidden: stay3.reportHidden }));
}

async function pauseScenario(b) {
  console.log("\n=== 3. 一時停止中の自動進行抑止と再開後の自動進行 ===");
  await freshGame(b);
  await b.evaluate(`document.getElementById('closeBtn').click()`);
  await sleep(300);
  const reportShown = await readState(b);
  await b.evaluate(`document.getElementById('pauseBtn').click()`);
  await sleep(300);
  const paused = await readState(b);
  check("一時停止: 日報表示中に一時停止するとオーバーレイが表示される",
    !paused.overlayHidden && !paused.reportHidden && paused.day === 1,
    JSON.stringify({ overlayHidden: paused.overlayHidden, reportHidden: paused.reportHidden, day: paused.day, reportShown: !reportShown.reportHidden }));

  // 通常の遅延（4秒）を超えて待っても進まない
  await sleep(4500);
  const held = await readState(b);
  check("一時停止中: 自動で翌日へ進まない",
    !held.reportHidden && !held.overlayHidden && held.day === 1,
    JSON.stringify({ day: held.day, reportHidden: held.reportHidden, overlayHidden: held.overlayHidden, msg: held.msg }));

  await b.evaluate(`document.getElementById('resumeBtn').click()`);
  await sleep(200);
  const resumed = await readState(b);
  check("再開: 一時停止が解除される",
    resumed.overlayHidden, JSON.stringify({ overlayHidden: resumed.overlayHidden }));

  const advanced = await poll(b, `window.getKonbiniGameResult().day === 2 && document.getElementById('report').hidden`, 9000, 150);
  const after = await readState(b);
  check("再開後: 自動翌日進行が再開され2日目になる",
    advanced && after.day === 2 && after.reportHidden,
    JSON.stringify({ day: after.day, hidden: after.reportHidden, msg: after.msg }));
}

async function saveLoadScenario(b) {
  console.log("\n=== 4. セーブ・ロード後の自動進行と既存データ維持 ===");
  const seed = {
    money: 100000,
    hired: 0,
    inv: invTen(),
    orders: [{ name: "おにぎり", n: 10, t: 9999 }]
  };
  await freshGame(b, { save: seed });
  const loaded = await readState(b);
  check("セーブ/ロード: 保存データ（所持金100,000円）を読み込んで起動",
    /所持金 100,000円/.test(loaded.status) && loaded.result && loaded.result.money === 100000 && loaded.result.day === 1,
    JSON.stringify({ status: loaded.status, result: loaded.result }));

  await b.evaluate(`document.getElementById('closeBtn').click()`);
  await sleep(400);
  const report = await readState(b);
  check("セーブ/ロード: 日報に読み込んだ所持金が反映される",
    !report.reportHidden && report.sheetText.includes("所持金") && report.sheetText.includes("100,000円"),
    report.sheetText.slice(0, 300));

  const advanced = await poll(b, `window.getKonbiniGameResult().day === 2 && document.getElementById('report').hidden`, 9000, 150);
  const after = await readState(b);
  check("セーブ/ロード: ロード後も自動で翌日へ進む",
    advanced && after.day === 2 && after.reportHidden,
    JSON.stringify({ day: after.day, hidden: after.reportHidden, msg: after.msg }));
  check("セーブ/ロード: 翌日処理後も所持金・在庫・発注データが維持される",
    /所持金 100,000円/.test(after.status) &&
    after.result && after.result.money === 100000 &&
    after.save && after.save.money === 100000 &&
    after.save.inv && after.save.inv["おにぎり"] === 20 &&
    Array.isArray(after.save.orders) && after.save.orders.length === 0,
    JSON.stringify({ status: after.status, money: after.save && after.save.money, onigiri: after.save && after.save.inv && after.save.inv["おにぎり"], orders: after.save && after.save.orders }));
}

async function corruptSaveScenario(b) {
  console.log("\n=== 5. 破損セーブデータからの復帰と自動進行 ===");
  await freshGame(b, { rawSave: "{broken json" });
  const loaded = await readState(b);
  check("破損セーブ: 破損データでもゲームが起動する",
    loaded.day === 1 && /所持金/.test(loaded.status),
    JSON.stringify({ day: loaded.day, status: loaded.status, msg: loaded.msg }));

  await b.evaluate(`document.getElementById('closeBtn').click()`);
  await sleep(350);
  const report = await readState(b);
  check("破損セーブ: 破損データでも日報が表示される",
    !report.reportHidden && /1日目の結果/.test(report.sheetText),
    JSON.stringify({ hidden: report.reportHidden, sheet: report.sheetText.slice(0, 100) }));

  const advanced = await poll(b, `window.getKonbiniGameResult().day === 2 && document.getElementById('report').hidden`, 9000, 150);
  const after = await readState(b);
  check("破損セーブ: 破損データでも自動で翌日へ進む",
    advanced && after.day === 2 && after.reportHidden,
    JSON.stringify({ day: after.day, hidden: after.reportHidden, msg: after.msg }));
  check("破損セーブ: 翌日処理で正常なセーブデータに修復される",
    after.save && !after.save.parseError && after.save.money === 0 &&
    after.save.inv && typeof after.save.inv["おにぎり"] === "number" &&
    Array.isArray(after.save.orders),
    JSON.stringify(after.save));
}

async function gameEndedScenario(b) {
  console.log("\n=== 6. ゲーム終了（pagehide）後の自動進行抑止 ===");
  await freshGame(b);
  await b.evaluate(`document.getElementById('closeBtn').click()`);
  await sleep(300);
  const before = await readState(b);
  await b.evaluate(`window.dispatchEvent(new Event('pagehide'))`);
  await sleep(4500);
  const after = await readState(b);
  check("ゲーム終了: pagehide 後は自動で翌日へ進まない",
    !before.reportHidden && !after.reportHidden && after.day === 1,
    JSON.stringify({ day: after.day, reportHidden: after.reportHidden, msg: after.msg }));
}

(async () => {
  const b = await launchBrowser();
  console.log("Browser:", b.chromePath);
  try {
    staticChecks();
    await mainAutoScenario(b);
    await pauseScenario(b);
    await saveLoadScenario(b);
    await corruptSaveScenario(b);
    await gameEndedScenario(b);

    console.log("\n=== 7. 最終確認 ===");
    const errors = b.state.exceptions.concat(b.state.consoleErrors);
    check("ページの例外/コンソールエラーなし", errors.length === 0, errors.slice(0, 5).join(" | "));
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
