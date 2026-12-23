/* ============================================================
   MottoTools Phase 4 第2段階 B（9ツール）ブラウザ実動作テスト
   タイマー / ストップウォッチ / 乱数生成 / UUID生成 /
   パスワード生成 / QRコード生成 / カラーコード変換 /
   画像リサイズ / 画像圧縮
   ============================================================ */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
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

function setValueExpr(selector, value, eventName = "input") {
  return `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) throw new Error("missing element: " + ${JSON.stringify(selector)});
    el.value = ${JSON.stringify(value)};
    el.dispatchEvent(new Event(${JSON.stringify(eventName)}, { bubbles: true }));
    return el.value;
  })()`;
}

function setCheckedExpr(selector, checked) {
  return `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) throw new Error("missing element: " + ${JSON.stringify(selector)});
    el.checked = ${checked ? "true" : "false"};
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return el.checked;
  })()`;
}

function clickExpr(selector) {
  return `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) throw new Error("missing element: " + ${JSON.stringify(selector)});
    if (el.disabled) throw new Error("element is disabled: " + ${JSON.stringify(selector)});
    el.click();
    return true;
  })()`;
}

async function waitSoft(browser, expr, timeout = 8000) {
  try {
    await browser.waitFor(expr, timeout);
    return true;
  } catch (e) {
    return false;
  }
}

(async () => {
  const b = await launchBrowser();
  console.log("Chrome:", b.chromePath);
  console.log("Server:", b.baseUrl);
  console.log("Clipboard permission granted:", b.clipboardGranted);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "motto-stage2b-"));
  const decodePy = path.join(tmpDir, "decode_qr.py");
  fs.writeFileSync(decodePy, [
    "import sys, json",
    "import cv2",
    "img = cv2.imread(sys.argv[1])",
    "if img is None:",
    "    print(json.dumps({'ok': False, 'text': 'imread failed'})); sys.exit(0)",
    "det = cv2.QRCodeDetector()",
    "text, pts, _ = det.detectAndDecode(img)",
    "print(json.dumps({'ok': bool(text), 'text': text}, ensure_ascii=True))",
  ].join("\n"), "utf8");

  const decodeQrDataUrl = (dataUrl, name) => {
    const base64 = dataUrl.replace(/^data:image\/png;base64,/, "");
    const file = path.join(tmpDir, name);
    fs.writeFileSync(file, Buffer.from(base64, "base64"));
    const out = execFileSync("python", [decodePy, file], { encoding: "utf8" });
    return JSON.parse(out.trim());
  };

  /* ------------------------------------------------------------
     1. タイマー
     ------------------------------------------------------------ */
  console.log("\n=== Tool: timer ===");
  await b.navigate("tools/timer.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);
  await sleep(100);
  const timerInitialTitle = await b.evaluate("document.title");

  const readTimer = () => b.evaluate(`({
    display: document.getElementById("timer-display").textContent,
    status: document.getElementById("timer-status").textContent,
    h: document.getElementById("timer-hours").value,
    m: document.getElementById("timer-minutes").value,
    s: document.getElementById("timer-seconds").value,
    inputsDisabled: document.getElementById("timer-hours").disabled && document.getElementById("timer-minutes").disabled && document.getElementById("timer-seconds").disabled,
    presetDisabled: Array.from(document.querySelectorAll("[data-preset-minutes]")).every(x => x.disabled),
    startDisabled: document.getElementById("timer-start").disabled,
    startText: document.getElementById("timer-start").textContent,
    pauseDisabled: document.getElementById("timer-pause").disabled,
    stopDisabled: document.getElementById("timer-stop").disabled,
    error: document.getElementById("timer-error").textContent,
    title: document.title,
    toasts: Array.from(document.querySelectorAll(".toast")).map(t => t.textContent)
  })`);

  let tm = await readTimer();
  check("timer: initial display and button states", tm.display === "00:00:00" && tm.startText.includes("スタート") && !tm.startDisabled && tm.pauseDisabled && tm.stopDisabled && !tm.inputsDisabled, JSON.stringify({ d: tm.display, s: tm.startText, p: tm.pauseDisabled }));
  check("timer: initial title is tool title", tm.title === timerInitialTitle && tm.title.includes("タイマー"), tm.title);

  // 0秒でスタート → エラー
  await b.evaluate(clickExpr("#timer-start"));
  await sleep(60);
  tm = await readTimer();
  check("timer: zero duration rejected", tm.error.includes("時間を1秒以上に設定してください") && tm.display === "00:00:00" && !tm.startDisabled, tm.error);

  // 範囲外・小数の検証
  await b.evaluate(setValueExpr("#timer-minutes", "60"));
  await b.evaluate(clickExpr("#timer-start"));
  await sleep(40);
  tm = await readTimer();
  check("timer: minutes > 59 rejected", tm.error.includes("分は59以下で入力してください"), tm.error);

  await b.evaluate(setValueExpr("#timer-minutes", "0"));
  await b.evaluate(setValueExpr("#timer-hours", "100"));
  await b.evaluate(clickExpr("#timer-start"));
  await sleep(40);
  tm = await readTimer();
  check("timer: hours > 99 rejected", tm.error.includes("時間は99以下で入力してください"), tm.error);

  await b.evaluate(setValueExpr("#timer-hours", "0"));
  await b.evaluate(setValueExpr("#timer-seconds", "-1"));
  await b.evaluate(clickExpr("#timer-start"));
  await sleep(40);
  tm = await readTimer();
  check("timer: negative seconds rejected", tm.error.includes("秒は0以上で入力してください"), tm.error);

  await b.evaluate(setValueExpr("#timer-seconds", "1.5"));
  await b.evaluate(clickExpr("#timer-start"));
  await sleep(40);
  tm = await readTimer();
  check("timer: non-integer rejected", tm.error.includes("秒は整数で入力してください"), tm.error);

  // 2秒タイマーを最後まで実行
  await b.evaluate(setValueExpr("#timer-hours", "0"));
  await b.evaluate(setValueExpr("#timer-minutes", "0"));
  await b.evaluate(setValueExpr("#timer-seconds", "2"));
  await sleep(30);
  tm = await readTimer();
  check("timer: input updates display while idle", tm.display === "00:00:02" && tm.error.trim() === "", JSON.stringify({ d: tm.display, e: tm.error }));

  await b.evaluate(clickExpr("#timer-start"));
  await sleep(150);
  tm = await readTimer();
  check("timer: running state disables start/inputs and enables pause/stop", tm.startDisabled && !tm.pauseDisabled && !tm.stopDisabled && tm.inputsDisabled && tm.presetDisabled && tm.status.includes("カウントダウン中"), JSON.stringify({ s: tm.status, d: tm.display }));
  check("timer: countdown display starts at 2 seconds", tm.display === "00:00:02", tm.display);

  await sleep(1050);
  tm = await readTimer();
  check("timer: countdown decreases after ~1.2s", tm.display === "00:00:01", tm.display);

  const finished = await waitSoft(b, `document.getElementById("timer-status").textContent.includes("終了しました")`, 3000);
  await sleep(100);
  tm = await readTimer();
  check("timer: finishes after 2 seconds", finished && tm.display === "00:00:00" && tm.status === "タイマーが終了しました！", JSON.stringify({ d: tm.display, s: tm.status }));
  check("timer: finish restores buttons/inputs", !tm.startDisabled && tm.startText.includes("スタート") && tm.pauseDisabled && tm.stopDisabled && !tm.inputsDisabled && !tm.presetDisabled, JSON.stringify({ sd: tm.startDisabled, pd: tm.pauseDisabled, st: tm.stopDisabled }));
  check("timer: finish shows toast", tm.toasts.some((t) => t.includes("タイマーが終了しました")), tm.toasts.join(" | "));
  check("timer: finish sets alert title", tm.title === "⏰ タイマー終了 | MottoTools", tm.title);

  // 一時停止 → 再開 → 停止
  await b.evaluate(setValueExpr("#timer-seconds", "10"));
  await sleep(30);
  await b.evaluate(clickExpr("#timer-start"));
  await sleep(250);
  await b.evaluate(clickExpr("#timer-pause"));
  await sleep(80);
  tm = await readTimer();
  const pausedDisplay = tm.display;
  check("timer: pause shows paused state and resume label", tm.status.includes("一時停止中") && tm.startText.includes("再開") && !tm.startDisabled && tm.pauseDisabled && !tm.stopDisabled && !tm.title.includes("終了"), JSON.stringify({ s: tm.status, t: tm.startText, title: tm.title }));
  await sleep(400);
  tm = await readTimer();
  check("timer: paused countdown does not advance", tm.display === pausedDisplay && tm.startText.includes("再開"), JSON.stringify({ before: pausedDisplay, after: tm.display }));

  await b.evaluate(clickExpr("#timer-start"));
  await sleep(300);
  tm = await readTimer();
  check("timer: resume restarts countdown", tm.startDisabled && !tm.pauseDisabled && tm.status.includes("カウントダウン中"), JSON.stringify({ s: tm.status, sd: tm.startDisabled }));

  await b.evaluate(clickExpr("#timer-stop"));
  await sleep(80);
  tm = await readTimer();
  check("timer: stop resets to full duration and idle", tm.display === "00:00:10" && tm.status.includes("停止しました") && !tm.startDisabled && tm.pauseDisabled && tm.stopDisabled && !tm.inputsDisabled, JSON.stringify({ d: tm.display, s: tm.status }));

  // プリセット + コピー
  await b.evaluate(clickExpr('[data-preset-minutes="5"]'));
  await sleep(60);
  tm = await readTimer();
  check("timer: preset 5 minutes fills inputs and display", tm.h === "0" && tm.m === "5" && tm.s === "0" && tm.display === "00:05:00" && tm.status.includes("プリセット（5分）"), JSON.stringify({ m: tm.m, d: tm.display, s: tm.status }));
  await b.evaluate(clickExpr("#timer-copy"));
  await sleep(120);
  let clip = await b.evaluate("navigator.clipboard.readText()");
  check("timer: copy copies displayed time", clip === "00:05:00", clip);

  // 動作中にリセット → タイマーが止まり、表示・入力・タイトルが戻る
  await b.evaluate(clickExpr("#timer-start"));
  await sleep(200);
  await b.evaluate(clickExpr('[data-action="tool-reset"]'));
  await sleep(100);
  tm = await readTimer();
  check("timer: reset during run stops and clears everything", tm.display === "00:00:00" && tm.h === "0" && tm.m === "0" && tm.s === "0" && tm.status === "時間をセットしてスタートしてください。" && !tm.startDisabled && tm.pauseDisabled && tm.stopDisabled && tm.error.trim() === "", JSON.stringify({ d: tm.display, s: tm.status, err: tm.error }));
  check("timer: reset restores title and focuses hours", tm.title === timerInitialTitle && await b.evaluate("document.activeElement && document.activeElement.id") === "timer-hours", tm.title);
  await sleep(450);
  tm = await readTimer();
  check("timer: no tick continues after reset", tm.display === "00:00:00" && tm.title === timerInitialTitle && tm.pauseDisabled, JSON.stringify({ d: tm.display, title: tm.title }));
  check("timer: no exceptions / console errors", b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0, b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  /* ------------------------------------------------------------
     2. ストップウォッチ
     ------------------------------------------------------------ */
  console.log("\n=== Tool: stopwatch ===");
  await b.navigate("tools/stopwatch.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);
  await sleep(80);

  const readSw = () => b.evaluate(`({
    display: document.getElementById("sw-display").textContent,
    status: document.getElementById("sw-status").textContent,
    toggleText: document.getElementById("sw-toggle").textContent,
    lapDisabled: document.getElementById("sw-lap").disabled,
    copyDisabled: document.getElementById("sw-copy").disabled,
    rows: Array.from(document.querySelectorAll("#sw-laps tbody tr")).map(tr => Array.from(tr.children).map(td => td.textContent)),
    empty: !!document.querySelector("#sw-laps .lap-list__empty"),
    hasTable: !!document.querySelector("#sw-laps table")
  })`);

  let sw = await readSw();
  check("sw: initial state", sw.display === "00:00:00.00" && sw.toggleText.includes("スタート") && sw.lapDisabled && sw.copyDisabled && sw.empty && !sw.hasTable && sw.status.includes("スタート"), JSON.stringify(sw));

  await b.evaluate(clickExpr("#sw-toggle"));
  await sleep(320);
  sw = await readSw();
  check("sw: start begins counting", sw.toggleText.includes("一時停止") && !sw.lapDisabled && sw.status.includes("計測中") && sw.display !== "00:00:00.00", JSON.stringify({ t: sw.toggleText, d: sw.display, s: sw.status }));
  check("sw: display format hh:mm:ss.cc", /^\d{2}:\d{2}:\d{2}\.\d{2}$/.test(sw.display), sw.display);

  await b.evaluate(clickExpr("#sw-lap"));
  await sleep(160);
  await b.evaluate(clickExpr("#sw-lap"));
  await sleep(60);
  sw = await readSw();
  check("sw: two laps recorded in table", sw.hasTable && sw.rows.length === 2 && !sw.empty, JSON.stringify(sw.rows));
  check("sw: laps listed newest first with lap numbers", sw.rows[0][0] === "2" && sw.rows[1][0] === "1", JSON.stringify(sw.rows));
  check("sw: lap times and total formatted", /^\d{2}:\d{2}:\d{2}\.\d{2}$/.test(sw.rows[0][1]) && /^\d{2}:\d{2}:\d{2}\.\d{2}$/.test(sw.rows[0][2]) && /^\d{2}:\d{2}:\d{2}\.\d{2}$/.test(sw.rows[1][1]), JSON.stringify(sw.rows));

  // 一時停止 → 再開
  await b.evaluate(clickExpr("#sw-toggle"));
  await sleep(80);
  sw = await readSw();
  const pausedSw = sw.display;
  check("sw: pause shows resume label and disables lap", sw.toggleText.includes("再開") && sw.lapDisabled && sw.status.includes("一時停止中"), JSON.stringify({ t: sw.toggleText, s: sw.status }));
  await sleep(300);
  sw = await readSw();
  check("sw: paused time does not advance", sw.display === pausedSw, JSON.stringify({ before: pausedSw, after: sw.display }));

  await b.evaluate(clickExpr("#sw-toggle"));
  await sleep(250);
  sw = await readSw();
  check("sw: resume continues counting", sw.toggleText.includes("一時停止") && !sw.lapDisabled && sw.display !== pausedSw && sw.status.includes("計測中"), JSON.stringify({ d: sw.display, t: sw.toggleText }));

  // コピー
  await b.evaluate(clickExpr("#sw-toggle"));
  await sleep(60);
  await b.evaluate(clickExpr("#sw-copy"));
  await sleep(120);
  clip = (await b.evaluate("navigator.clipboard.readText()")).replace(/\r\n/g, "\n");
  check("sw: copy contains summary and laps", clip.startsWith("ストップウォッチ計測結果\n合計タイム: ") && clip.includes("ラップ:\n1. ") && clip.includes("2. ") && clip.includes("（合計 "), clip);

  // リセット（一時停止中）
  await b.evaluate(clickExpr('[data-action="tool-reset"]'));
  await sleep(80);
  sw = await readSw();
  check("sw: reset clears time and laps", sw.display === "00:00:00.00" && sw.toggleText.includes("スタート") && sw.lapDisabled && sw.copyDisabled && sw.empty && !sw.hasTable && sw.status.includes("スタート"), JSON.stringify(sw));
  check("sw: reset focuses toggle button", await b.evaluate("document.activeElement && document.activeElement.id") === "sw-toggle");

  // 動作中にリセットしても止まる
  await b.evaluate(clickExpr("#sw-toggle"));
  await sleep(200);
  await b.evaluate(clickExpr('[data-action="tool-reset"]'));
  await sleep(80);
  const afterResetSw = await b.evaluate("document.getElementById('sw-display').textContent");
  await sleep(300);
  sw = await readSw();
  check("sw: reset during run stops the timer", afterResetSw === "00:00:00.00" && sw.display === "00:00:00.00" && sw.toggleText.includes("スタート") && sw.lapDisabled, JSON.stringify({ after: afterResetSw, later: sw.display, t: sw.toggleText }));
  check("sw: no exceptions / console errors", b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0, b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  /* ------------------------------------------------------------
     3. 乱数生成
     ------------------------------------------------------------ */
  console.log("\n=== Tool: random-generator ===");
  await b.navigate("tools/random-generator.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);
  await sleep(60);

  const readRnd = () => b.evaluate(`({
    min: document.getElementById("rnd-min").value,
    max: document.getElementById("rnd-max").value,
    count: document.getElementById("rnd-count").value,
    unique: document.getElementById("rnd-unique").checked,
    output: document.getElementById("rnd-output").value,
    meta: document.getElementById("rnd-meta").textContent,
    error: document.getElementById("rnd-error").textContent,
    copyDisabled: document.getElementById("rnd-copy").disabled
  })`);

  let rnd = await readRnd();
  check("rnd: initial defaults", rnd.min === "1" && rnd.max === "100" && rnd.count === "10" && !rnd.unique && rnd.output === "" && rnd.copyDisabled === true, JSON.stringify(rnd));

  // 通常生成
  await b.evaluate(clickExpr("#rnd-generate"));
  await sleep(60);
  rnd = await readRnd();
  let nums = rnd.output.split("\n").map(Number);
  check("rnd: generates requested count within range", nums.length === 10 && nums.every((n) => Number.isInteger(n) && n >= 1 && n <= 100), rnd.output);
  check("rnd: copy enabled and meta shows range/count", rnd.copyDisabled === false && rnd.meta.includes("1 〜 100 / 10 個"), rnd.meta);
  await b.evaluate(clickExpr("#rnd-copy"));
  await sleep(120);
  clip = (await b.evaluate("navigator.clipboard.readText()")).replace(/\r\n/g, "\n");
  check("rnd: copy writes generated numbers", clip === rnd.output, clip);

  // 入力変更で出力クリア
  await b.evaluate(setValueExpr("#rnd-min", "5"));
  rnd = await readRnd();
  check("rnd: editing clears output", rnd.output === "" && rnd.copyDisabled === true && rnd.meta === "");

  // バリデーション
  await b.evaluate(setValueExpr("#rnd-min", "10"));
  await b.evaluate(setValueExpr("#rnd-max", "1"));
  await b.evaluate(clickExpr("#rnd-generate"));
  await sleep(40);
  rnd = await readRnd();
  check("rnd: min > max rejected", rnd.error.includes("最小値は最大値以下にしてください") && rnd.output === "", rnd.error);

  await b.evaluate(setValueExpr("#rnd-min", ""));
  await b.evaluate(clickExpr("#rnd-generate"));
  await sleep(40);
  rnd = await readRnd();
  check("rnd: empty min rejected", rnd.error.includes("最小値を入力してください"), rnd.error);

  await b.evaluate(setValueExpr("#rnd-min", "1.5"));
  await b.evaluate(setValueExpr("#rnd-max", "100"));
  await b.evaluate(clickExpr("#rnd-generate"));
  await sleep(40);
  rnd = await readRnd();
  check("rnd: non-integer rejected", rnd.error.includes("最小値は整数で入力してください"), rnd.error);

  await b.evaluate(setValueExpr("#rnd-min", "1"));
  await b.evaluate(setValueExpr("#rnd-count", "0"));
  await b.evaluate(clickExpr("#rnd-generate"));
  await sleep(40);
  rnd = await readRnd();
  check("rnd: count 0 rejected", rnd.error.includes("個数は1〜1000の範囲で入力してください"), rnd.error);

  await b.evaluate(setValueExpr("#rnd-count", "1001"));
  await b.evaluate(clickExpr("#rnd-generate"));
  await sleep(40);
  rnd = await readRnd();
  check("rnd: count 1001 rejected", rnd.error.includes("個数は1〜1000の範囲で入力してください"), rnd.error);

  await b.evaluate(setValueExpr("#rnd-count", "1"));
  await b.evaluate(setValueExpr("#rnd-min", "0"));
  await b.evaluate(setValueExpr("#rnd-max", "4294967296"));
  await b.evaluate(clickExpr("#rnd-generate"));
  await sleep(40);
  rnd = await readRnd();
  check("rnd: range > 2^32 rejected", rnd.error.includes("範囲が大きすぎます") && rnd.output === "", rnd.error);

  await b.evaluate(setValueExpr("#rnd-min", "9007199254740992"));
  await b.evaluate(setValueExpr("#rnd-max", "9007199254740993"));
  await b.evaluate(setValueExpr("#rnd-count", "1"));
  await b.evaluate(clickExpr("#rnd-generate"));
  await sleep(40);
  rnd = await readRnd();
  check("rnd: non-safe integer rejected", rnd.error.includes("整数で入力してください"), rnd.error);

  // 最大範囲に近い値（2^32 通り）
  await b.evaluate(setValueExpr("#rnd-min", "0"));
  await b.evaluate(setValueExpr("#rnd-max", "4294967295"));
  await b.evaluate(setValueExpr("#rnd-count", "20"));
  await b.evaluate(clickExpr("#rnd-generate"));
  await sleep(60);
  rnd = await readRnd();
  nums = rnd.output.split("\n").map(Number);
  check("rnd: full 32-bit range works", rnd.error.trim() === "" && nums.length === 20 && nums.every((n) => Number.isInteger(n) && n >= 0 && n <= 4294967295), rnd.error || rnd.output.slice(0, 80));

  // 重複なし
  await b.evaluate(setValueExpr("#rnd-min", "1"));
  await b.evaluate(setValueExpr("#rnd-max", "5"));
  await b.evaluate(setValueExpr("#rnd-count", "5"));
  await b.evaluate(setCheckedExpr("#rnd-unique", true));
  await b.evaluate(clickExpr("#rnd-generate"));
  await sleep(60);
  rnd = await readRnd();
  nums = rnd.output.split("\n").map(Number).sort((x, y) => x - y);
  check("rnd: unique mode returns each number once", JSON.stringify(nums) === JSON.stringify([1, 2, 3, 4, 5]) && rnd.meta.includes("重複なし"), JSON.stringify({ nums, meta: rnd.meta }));

  await b.evaluate(setValueExpr("#rnd-count", "6"));
  await b.evaluate(clickExpr("#rnd-generate"));
  await sleep(40);
  rnd = await readRnd();
  check("rnd: unique count > range rejected", rnd.error.includes("重複なしで生成できません") && rnd.output === "", rnd.error);

  // 重複あり: 狭い範囲でも指定個数
  await b.evaluate(setCheckedExpr("#rnd-unique", false));
  await b.evaluate(setValueExpr("#rnd-min", "1"));
  await b.evaluate(setValueExpr("#rnd-max", "2"));
  await b.evaluate(setValueExpr("#rnd-count", "50"));
  await b.evaluate(clickExpr("#rnd-generate"));
  await sleep(60);
  rnd = await readRnd();
  nums = rnd.output.split("\n").map(Number);
  check("rnd: duplicates allowed when unique off", nums.length === 50 && nums.every((n) => n === 1 || n === 2) && new Set(nums).size <= 2, JSON.stringify({ len: nums.length }));

  // 負数・1点範囲
  await b.evaluate(setValueExpr("#rnd-min", "-10"));
  await b.evaluate(setValueExpr("#rnd-max", "-10"));
  await b.evaluate(setValueExpr("#rnd-count", "3"));
  await b.evaluate(clickExpr("#rnd-generate"));
  await sleep(40);
  rnd = await readRnd();
  check("rnd: single-value range returns repeated value", rnd.output === "-10\n-10\n-10", rnd.output);

  // 大量（重複なし 1..1000 を 1000 個）
  await b.evaluate(setValueExpr("#rnd-min", "1"));
  await b.evaluate(setValueExpr("#rnd-max", "1000"));
  await b.evaluate(setValueExpr("#rnd-count", "1000"));
  await b.evaluate(setCheckedExpr("#rnd-unique", true));
  await b.evaluate(clickExpr("#rnd-generate"));
  await sleep(120);
  rnd = await readRnd();
  nums = rnd.output.split("\n").map(Number).sort((x, y) => x - y);
  check("rnd: 1000 unique numbers from 1..1000 is a full permutation", nums.length === 1000 && nums.every((n, i) => n === i + 1), "len=" + nums.length);

  // 別実行で異なる結果
  await b.evaluate(clickExpr("#rnd-generate"));
  await sleep(80);
  const rnd2 = await readRnd();
  check("rnd: consecutive generations differ", rnd2.output !== rnd.output);

  // リセット
  await b.evaluate(clickExpr('[data-action="tool-reset"]'));
  await sleep(80);
  rnd = await readRnd();
  check("rnd: reset restores defaults and clears output", rnd.min === "1" && rnd.max === "100" && rnd.count === "10" && rnd.unique === false && rnd.output === "" && rnd.copyDisabled === true && rnd.error.trim() === "" && rnd.meta === "", JSON.stringify(rnd));
  check("rnd: reset focuses min input", await b.evaluate("document.activeElement && document.activeElement.id") === "rnd-min");
  check("rnd: no exceptions / console errors", b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0, b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  /* ------------------------------------------------------------
     4. UUID生成
     ------------------------------------------------------------ */
  console.log("\n=== Tool: uuid-generator ===");
  await b.navigate("tools/uuid-generator.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);
  await sleep(60);

  const readUuid = () => b.evaluate(`({
    count: document.getElementById("uuid-count").value,
    upper: document.getElementById("uuid-uppercase").checked,
    noHyphen: document.getElementById("uuid-nohyphen").checked,
    output: document.getElementById("uuid-output").value,
    meta: document.getElementById("uuid-meta").textContent,
    error: document.getElementById("uuid-error").textContent,
    copyDisabled: document.getElementById("uuid-copy").disabled
  })`);
  const V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  let uu = await readUuid();
  check("uuid: initial state", uu.count === "1" && !uu.upper && !uu.noHyphen && uu.output === "" && uu.copyDisabled === true, JSON.stringify(uu));

  await b.evaluate(clickExpr("#uuid-generate"));
  await sleep(60);
  uu = await readUuid();
  check("uuid: generates one valid v4 UUID", V4_RE.test(uu.output) && uu.meta.includes("1 個（UUID v4）") && uu.copyDisabled === false, uu.output);

  await b.evaluate(clickExpr("#uuid-copy"));
  await sleep(120);
  clip = (await b.evaluate("navigator.clipboard.readText()")).trim();
  check("uuid: copy writes UUID", clip === uu.output, clip);

  await b.evaluate(setValueExpr("#uuid-count", "100"));
  await b.evaluate(clickExpr("#uuid-generate"));
  await sleep(120);
  uu = await readUuid();
  let uuList = uu.output.split("\n");
  check("uuid: generates 100 valid v4 UUIDs", uuList.length === 100 && uuList.every((x) => V4_RE.test(x)), "len=" + uuList.length);
  check("uuid: 100 UUIDs are all unique", new Set(uuList).size === 100, "unique=" + new Set(uuList).size);

  // 大文字・ハイフンなし
  await b.evaluate(setCheckedExpr("#uuid-uppercase", true));
  await b.evaluate(setCheckedExpr("#uuid-nohyphen", true));
  await b.evaluate(setValueExpr("#uuid-count", "5"));
  await b.evaluate(clickExpr("#uuid-generate"));
  await sleep(80);
  uu = await readUuid();
  uuList = uu.output.split("\n");
  check("uuid: uppercase & no-hyphen output format", uuList.length === 5 && uuList.every((x) => /^[0-9A-F]{12}4[0-9A-F]{3}[89AB][0-9A-F]{15}$/.test(x)), uu.output);

  // 片方だけ（大文字のみ）
  await b.evaluate(setCheckedExpr("#uuid-uppercase", true));
  await b.evaluate(setCheckedExpr("#uuid-nohyphen", false));
  await b.evaluate(setValueExpr("#uuid-count", "1"));
  await b.evaluate(clickExpr("#uuid-generate"));
  await sleep(60);
  uu = await readUuid();
  check("uuid: uppercase with hyphens", /^[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/.test(uu.output), uu.output);

  // 入力変更でクリア
  await b.evaluate(setValueExpr("#uuid-count", "2"));
  uu = await readUuid();
  check("uuid: editing clears output", uu.output === "" && uu.copyDisabled === true && uu.meta === "");

  // バリデーション
  for (const [val, label, expectMsg] of [
    ["0", "0", "1〜100"],
    ["101", "101", "1〜100"],
    ["1.5", "1.5", "整数"],
    ["", "empty", "個数を入力してください"],
  ]) {
    await b.evaluate(setValueExpr("#uuid-count", val));
    await b.evaluate(clickExpr("#uuid-generate"));
    await sleep(40);
    uu = await readUuid();
    check(`uuid: invalid count (${label}) rejected`, uu.error.includes(expectMsg) && uu.output === "" && uu.copyDisabled === true, uu.error);
  }

  // リセット
  await b.evaluate(clickExpr('[data-action="tool-reset"]'));
  await sleep(80);
  uu = await readUuid();
  check("uuid: reset restores defaults", uu.count === "1" && !uu.upper && !uu.noHyphen && uu.output === "" && uu.copyDisabled === true && uu.error.trim() === "", JSON.stringify(uu));
  check("uuid: reset focuses count input", await b.evaluate("document.activeElement && document.activeElement.id") === "uuid-count");
  check("uuid: no exceptions / console errors", b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0, b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  /* ------------------------------------------------------------
     5. パスワード生成
     ------------------------------------------------------------ */
  console.log("\n=== Tool: password-generator ===");
  await b.navigate("tools/password-generator.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);
  await sleep(60);

  const readPwd = () => b.evaluate(`({
    result: document.getElementById("pwd-result").value,
    length: document.getElementById("pwd-length").value,
    range: document.getElementById("pwd-length-range").value,
    lengthLabel: document.getElementById("pwd-length-value").textContent,
    checks: {
      lower: document.getElementById("pwd-lower").checked,
      upper: document.getElementById("pwd-upper").checked,
      digits: document.getElementById("pwd-digits").checked,
      symbols: document.getElementById("pwd-symbols").checked
    },
    strengthHidden: document.getElementById("pwd-strength-box").hidden,
    strengthText: document.getElementById("pwd-strength-text").textContent,
    strengthClass: document.getElementById("pwd-strength-fill").className,
    strengthWidth: document.getElementById("pwd-strength-fill").style.width,
    meta: document.getElementById("pwd-meta").textContent,
    error: document.getElementById("pwd-error").textContent,
    copyDisabled: document.getElementById("pwd-copy").disabled
  })`);

  let pw = await readPwd();
  check("pwd: initial state", pw.result === "" && pw.length === "16" && pw.range === "16" && pw.lengthLabel === "16 文字" && pw.checks.lower && pw.checks.upper && pw.checks.digits && pw.checks.symbols && pw.strengthHidden && pw.copyDisabled === true, JSON.stringify(pw));

  await b.evaluate(clickExpr("#pwd-generate"));
  await sleep(60);
  pw = await readPwd();
  check("pwd: default password length 16", pw.result.length === 16 && pw.copyDisabled === false, pw.result);
  check("pwd: default password includes every selected class", /[a-z]/.test(pw.result) && /[A-Z]/.test(pw.result) && /[0-9]/.test(pw.result) && /[!@#$%^&*()\-_=+\[\]{};:,.?\/]/.test(pw.result), pw.result);
  check("pwd: result uses only allowed characters", /^[A-Za-z0-9!@#$%^&*()\-_=+\[\]{};:,.?\/]+$/.test(pw.result), pw.result);
  check("pwd: strength box visible with very strong rating", !pw.strengthHidden && pw.strengthText.includes("非常に強い") && pw.strengthText.includes("bit") && pw.strengthClass.includes("strength-bar__fill--strong") && pw.strengthWidth !== "0%", JSON.stringify({ t: pw.strengthText, c: pw.strengthClass, w: pw.strengthWidth }));
  check("pwd: meta shows length and pool size", /^長さ 16 文字 \/ 使用する文字 86 種類$/.test(pw.meta), pw.meta);

  const firstPw = pw.result;
  await b.evaluate(clickExpr("#pwd-generate"));
  await sleep(60);
  pw = await readPwd();
  check("pwd: regenerating produces a different password", pw.result !== firstPw, firstPw + " / " + pw.result);

  // 大文字・小文字・数字・記号の混在を複数回確認
  let classOk = true;
  for (let i = 0; i < 20; i++) {
    await b.evaluate(clickExpr("#pwd-generate"));
    const v = await b.evaluate("document.getElementById('pwd-result').value");
    if (!(/[a-z]/.test(v) && /[A-Z]/.test(v) && /[0-9]/.test(v) && /[!@#$%^&*()\-_=+\[\]{};:,.?\/]/.test(v))) classOk = false;
  }
  check("pwd: 20 generations all contain every class", classOk);

  // コピー
  await sleep(40);
  const curPw = await b.evaluate("document.getElementById('pwd-result').value");
  await b.evaluate(clickExpr("#pwd-copy"));
  await sleep(120);
  clip = (await b.evaluate("navigator.clipboard.readText()")).trim();
  check("pwd: copy writes generated password", clip === curPw, clip);

  // スライダー連動（32）
  await b.evaluate(setValueExpr("#pwd-length-range", "32"));
  await sleep(40);
  pw = await readPwd();
  check("pwd: slider updates length input and label", pw.length === "32" && pw.range === "32" && pw.lengthLabel === "32 文字" && pw.result === "" && pw.copyDisabled === true && pw.strengthHidden, JSON.stringify({ l: pw.length, r: pw.range, label: pw.lengthLabel, res: pw.result }));
  await b.evaluate(clickExpr("#pwd-generate"));
  await sleep(60);
  pw = await readPwd();
  check("pwd: generated password has slider length 32", pw.result.length === 32, String(pw.result.length));

  // 数値入力連動（64）
  await b.evaluate(setValueExpr("#pwd-length", "64"));
  await sleep(40);
  pw = await readPwd();
  check("pwd: length input syncs slider", pw.range === "64" && pw.lengthLabel === "64 文字" && pw.result === "" && pw.copyDisabled === true);
  await b.evaluate(clickExpr("#pwd-generate"));
  await sleep(60);
  pw = await readPwd();
  check("pwd: generated password has length 64", pw.result.length === 64, String(pw.result.length));

  // 数字のみ
  await b.evaluate(setCheckedExpr("#pwd-lower", false));
  await b.evaluate(setCheckedExpr("#pwd-upper", false));
  await b.evaluate(setCheckedExpr("#pwd-symbols", false));
  await b.evaluate(setValueExpr("#pwd-length", "8"));
  await b.evaluate(clickExpr("#pwd-generate"));
  await sleep(60);
  pw = await readPwd();
  check("pwd: digits-only password", /^[0-9]{8}$/.test(pw.result) && pw.meta === "長さ 8 文字 / 使用する文字 10 種類", JSON.stringify({ r: pw.result, m: pw.meta }));
  check("pwd: digits-only length 8 is weak", pw.strengthText.includes("弱い") && pw.strengthText.includes("26.6 bit") && pw.strengthClass.includes("strength-bar__fill--weak"), pw.strengthText);

  // 全部OFF → エラー
  await b.evaluate(setCheckedExpr("#pwd-digits", false));
  await b.evaluate(clickExpr("#pwd-generate"));
  await sleep(40);
  pw = await readPwd();
  check("pwd: no character classes selected rejected", pw.error.includes("文字の種類を1つ以上選択してください") && pw.result === "" && pw.copyDisabled === true && pw.strengthHidden, pw.error);

  // 小文字のみ・長さ8 → 弱い / 全部・長さ8 → 普通
  await b.evaluate(setCheckedExpr("#pwd-lower", true));
  await b.evaluate(clickExpr("#pwd-generate"));
  await sleep(60);
  pw = await readPwd();
  check("pwd: lowercase-only password", /^[a-z]{8}$/.test(pw.result) && pw.meta === "長さ 8 文字 / 使用する文字 26 種類", pw.result);

  await b.evaluate(setCheckedExpr("#pwd-upper", true));
  await b.evaluate(setCheckedExpr("#pwd-digits", true));
  await b.evaluate(setCheckedExpr("#pwd-symbols", true));
  await b.evaluate(clickExpr("#pwd-generate"));
  await sleep(60);
  pw = await readPwd();
  check("pwd: length 8 with all classes is fair", pw.strengthText.includes("普通") && pw.strengthClass.includes("strength-bar__fill--fair"), pw.strengthText);
  check("pwd: length 8 all-class password contains each class", /[a-z]/.test(pw.result) && /[A-Z]/.test(pw.result) && /[0-9]/.test(pw.result) && /[!@#$%^&*()\-_=+\[\]{};:,.?\/]/.test(pw.result), pw.result);

  // 長さバリデーション
  for (const [val, label, expectMsg] of [
    ["7", "7", "8〜128"],
    ["129", "129", "8〜128"],
    ["12.5", "12.5", "整数"],
    ["", "empty", "長さを入力してください"],
  ]) {
    await b.evaluate(setValueExpr("#pwd-length", val));
    await b.evaluate(clickExpr("#pwd-generate"));
    await sleep(40);
    pw = await readPwd();
    check(`pwd: invalid length (${label}) rejected`, pw.error.includes(expectMsg) && pw.result === "" && pw.copyDisabled === true, pw.error);
  }

  // 最大長 128
  await b.evaluate(setValueExpr("#pwd-length", "128"));
  await b.evaluate(clickExpr("#pwd-generate"));
  await sleep(80);
  pw = await readPwd();
  check("pwd: max length 128 works", pw.result.length === 128 && pw.meta.startsWith("長さ 128 文字"), String(pw.result.length));

  // 入力変更でクリア
  await b.evaluate(setCheckedExpr("#pwd-symbols", false));
  await sleep(30);
  pw = await readPwd();
  check("pwd: toggling class clears result", pw.result === "" && pw.copyDisabled === true && pw.strengthHidden && pw.meta === "");

  // リセット
  await b.evaluate(clickExpr('[data-action="tool-reset"]'));
  await sleep(80);
  pw = await readPwd();
  check("pwd: reset restores defaults", pw.length === "16" && pw.range === "16" && pw.lengthLabel === "16 文字" && pw.checks.lower && pw.checks.upper && pw.checks.digits && pw.checks.symbols && pw.result === "" && pw.copyDisabled === true && pw.strengthHidden && pw.error.trim() === "" && pw.meta === "", JSON.stringify(pw));
  check("pwd: reset focuses length input", await b.evaluate("document.activeElement && document.activeElement.id") === "pwd-length");
  check("pwd: no exceptions / console errors", b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0, b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  /* ------------------------------------------------------------
     6. QRコード生成
     ------------------------------------------------------------ */
  console.log("\n=== Tool: qr-generator ===");
  await b.navigate("tools/qr-generator.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);
  await sleep(80);

  const readQr = () => b.evaluate(`({
    input: document.getElementById("qr-input").value,
    ecc: document.getElementById("qr-ecc").value,
    placeholderHidden: document.getElementById("qr-placeholder").hidden,
    canvasHidden: document.getElementById("qr-canvas").hidden,
    canvasW: document.getElementById("qr-canvas").width,
    canvasH: document.getElementById("qr-canvas").height,
    meta: document.getElementById("qr-meta").textContent,
    error: document.getElementById("qr-error").textContent,
    pngDisabled: document.getElementById("qr-download-png").disabled,
    svgDisabled: document.getElementById("qr-download-svg").disabled,
    copyDisabled: document.getElementById("qr-copy-image").disabled,
    toasts: Array.from(document.querySelectorAll(".toast")).map(t => t.textContent)
  })`);

  let qr = await readQr();
  check("qr: initial placeholder and disabled buttons", qr.placeholderHidden === false && qr.canvasHidden === true && qr.pngDisabled && qr.svgDisabled && qr.copyDisabled && qr.ecc === "M", JSON.stringify(qr));

  await b.evaluate(clickExpr("#qr-generate"));
  await sleep(50);
  qr = await readQr();
  check("qr: empty input rejected", qr.error.includes("QRコードにするテキストまたはURLを入力してください") && qr.canvasHidden && qr.pngDisabled && qr.svgDisabled, qr.error);

  // ASCII URL
  await b.evaluate(setValueExpr("#qr-input", "https://example.com/hello?q=1"));
  await b.evaluate(clickExpr("#qr-generate"));
  await sleep(120);
  qr = await readQr();
  check("qr: generates canvas for URL", qr.canvasHidden === false && qr.placeholderHidden === true && qr.canvasW === qr.canvasH && qr.canvasW > 0 && qr.pngDisabled === false && qr.svgDisabled === false && qr.copyDisabled === false, JSON.stringify({ w: qr.canvasW, h: qr.canvasH, ph: qr.placeholderHidden }));
  check("qr: meta shows module count and ECC M", /モジュール数: \d+×\d+ ／ 入力: 29 文字 ／ 誤り訂正: M/.test(qr.meta), qr.meta);

  // キャンバスに白背景と黒モジュールが描かれている
  const qrPixels = await b.evaluate(`(() => {
    const c = document.getElementById("qr-canvas");
    const ctx = c.getContext("2d");
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let dark = 0, light = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] === 0 && d[i+1] === 0 && d[i+2] === 0) dark++;
      else if (d[i] === 255 && d[i+1] === 255 && d[i+2] === 255) light++;
    }
    const corner = Array.from(ctx.getImageData(0, 0, 1, 1).data);
    return { dark, light, total: d.length / 4, corner };
  })()`);
  check("qr: canvas has white background and black modules", qrPixels.dark > 0 && qrPixels.light > 0 && qrPixels.dark + qrPixels.light === qrPixels.total && qrPixels.corner.join(",") === "255,255,255,255", JSON.stringify({ dark: qrPixels.dark, light: qrPixels.light, corner: qrPixels.corner }));

  // 実際にQRとして読み取れるか（OpenCVでデコード）
  let dataUrl = await b.evaluate(`document.getElementById("qr-canvas").toDataURL("image/png")`);
  let decoded = decodeQrDataUrl(dataUrl, "qr-url.png");
  check("qr: generated URL QR decodes to the original text (OpenCV)", decoded.ok && decoded.text === "https://example.com/hello?q=1", JSON.stringify(decoded));

  // 日本語（UTF-8）
  await b.evaluate(setValueExpr("#qr-input", "こんにちは世界"));
  await b.evaluate(clickExpr("#qr-generate"));
  await sleep(120);
  qr = await readQr();
  check("qr: generates for Japanese text", qr.canvasHidden === false && qr.meta.includes("入力: 7 文字") && qr.error.trim() === "", qr.meta);
  dataUrl = await b.evaluate(`document.getElementById("qr-canvas").toDataURL("image/png")`);
  decoded = decodeQrDataUrl(dataUrl, "qr-ja.png");
  check("qr: Japanese QR decodes back to UTF-8 text (OpenCV)", decoded.ok && decoded.text === "こんにちは世界", JSON.stringify(decoded));

  // 誤り訂正レベルを変えて生成・デコード
  for (const ecc of ["L", "Q", "H"]) {
    await b.evaluate(setValueExpr("#qr-input", "MottoTools QR " + ecc));
    await b.evaluate(setValueExpr("#qr-ecc", ecc, "change"));
    await sleep(30);
    const cleared = await readQr();
    check(`qr: changing ECC (${ecc}) clears preview`, cleared.canvasHidden === true && cleared.pngDisabled && cleared.svgDisabled && cleared.copyDisabled);
    await b.evaluate(clickExpr("#qr-generate"));
    await sleep(100);
    qr = await readQr();
    dataUrl = await b.evaluate(`document.getElementById("qr-canvas").toDataURL("image/png")`);
    decoded = decodeQrDataUrl(dataUrl, "qr-ecc-" + ecc + ".png");
    check(`qr: ECC ${ecc} generated and decodes correctly`, qr.meta.includes("誤り訂正: " + ecc) && decoded.ok && decoded.text === "MottoTools QR " + ecc, JSON.stringify({ meta: qr.meta, dec: decoded }));
  }

  // ダウンロード・画像コピー（例外なく動作し、トーストが出る）
  b.state.exceptions.length = 0;
  b.state.consoleErrors.length = 0;
  await b.evaluate(clickExpr("#qr-download-png"));
  await sleep(350);
  qr = await readQr();
  check("qr: PNG download click shows success toast", qr.toasts.some((t) => t.includes("PNG画像をダウンロードしました")), qr.toasts.join(" | "));
  await b.evaluate(clickExpr("#qr-download-svg"));
  await sleep(200);
  qr = await readQr();
  check("qr: SVG download click shows success toast", qr.toasts.some((t) => t.includes("SVG画像をダウンロードしました")), qr.toasts.join(" | "));
  await b.evaluate(clickExpr("#qr-copy-image"));
  await sleep(500);
  qr = await readQr();
  check("qr: copy image click shows a toast (success or unsupported notice)", qr.toasts.some((t) => t.includes("QRコード画像をクリップボードにコピーしました") || t.includes("画像のコピーに対応していない") || t.includes("画像のコピーに失敗")), qr.toasts.join(" | "));

  // 入力変更でクリア
  await b.evaluate(setValueExpr("#qr-input", "changed"));
  qr = await readQr();
  check("qr: editing input clears preview and buttons", qr.canvasHidden === true && qr.pngDisabled && qr.svgDisabled && qr.copyDisabled && qr.error.trim() === "" && qr.meta === "");

  // 文字数オーバー
  await b.evaluate(setValueExpr("#qr-input", "a".repeat(3000)));
  await b.evaluate(clickExpr("#qr-generate"));
  await sleep(100);
  qr = await readQr();
  check("qr: too long text shows overflow error", qr.error.includes("文字数が多すぎてQRコードを生成できません") && qr.canvasHidden && qr.pngDisabled && qr.svgDisabled && qr.copyDisabled, qr.error);

  // エラー後の入力変更でエラーが消える
  await b.evaluate(setValueExpr("#qr-input", "ok"));
  qr = await readQr();
  check("qr: editing after error clears error", qr.error.trim() === "");

  // マルチバイト長文（700文字の日本語 = 2100バイト、Mで生成可能）
  await b.evaluate(setValueExpr("#qr-input", "あ".repeat(700)));
  await b.evaluate(setValueExpr("#qr-ecc", "M", "change"));
  await b.evaluate(clickExpr("#qr-generate"));
  await sleep(200);
  qr = await readQr();
  check("qr: 700 Japanese chars at ECC M generates", qr.canvasHidden === false && qr.error.trim() === "" && qr.meta.includes("入力: 700 文字"), JSON.stringify({ err: qr.error, meta: qr.meta }));
  dataUrl = await b.evaluate(`document.getElementById("qr-canvas").toDataURL("image/png")`);
  decoded = decodeQrDataUrl(dataUrl, "qr-long-ja.png");
  check("qr: long Japanese QR decodes back (OpenCV)", decoded.ok && decoded.text === "あ".repeat(700), decoded.ok ? "len=" + Array.from(decoded.text).length : JSON.stringify(decoded));

  // リセット
  await b.evaluate(clickExpr('[data-action="tool-reset"]'));
  await sleep(80);
  qr = await readQr();
  check("qr: reset clears input, ECC, preview and errors", qr.input === "" && qr.ecc === "M" && qr.canvasHidden === true && qr.placeholderHidden === false && qr.pngDisabled && qr.svgDisabled && qr.copyDisabled && qr.error.trim() === "" && qr.meta === "", JSON.stringify({ input: qr.input, ecc: qr.ecc, err: qr.error }));
  check("qr: reset focuses input", await b.evaluate("document.activeElement && document.activeElement.id") === "qr-input");
  check("qr: no exceptions / console errors", b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0, b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  /* ------------------------------------------------------------
     7. カラーコード変換
     ------------------------------------------------------------ */
  console.log("\n=== Tool: color-converter ===");
  await b.navigate("tools/color-converter.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);
  await sleep(80);

  const readColor = () => b.evaluate(`(() => {
    const preview = document.getElementById("color-preview");
    if (preview.getAnimations) preview.getAnimations().forEach(a => a.finish());
    return {
      hex: document.getElementById("color-hex").value,
      r: document.getElementById("color-r").value,
      g: document.getElementById("color-g").value,
      b: document.getElementById("color-b").value,
      h: document.getElementById("color-h").value,
      s: document.getElementById("color-s").value,
      l: document.getElementById("color-l").value,
      picker: document.getElementById("color-picker").value,
      bg: getComputedStyle(preview).backgroundColor,
      error: document.getElementById("color-error").textContent
    };
  })()`);

  let col = await readColor();
  check("color: initial default #2563eb", col.hex === "#2563eb" && col.r === "37" && col.g === "99" && col.b === "235" && col.h === "221" && col.s === "83" && col.l === "53" && col.picker === "#2563eb" && col.bg === "rgb(37, 99, 235)", JSON.stringify(col));

  // HEX 6桁
  await b.evaluate(setValueExpr("#color-hex", "#ff0000"));
  await sleep(30);
  col = await readColor();
  check("color: HEX #ff0000 → RGB(255,0,0) HSL(0,100%,50%)", col.r === "255" && col.g === "0" && col.b === "0" && col.h === "0" && col.s === "100" && col.l === "50" && col.bg === "rgb(255, 0, 0)" && col.picker === "#ff0000" && col.error.trim() === "", JSON.stringify(col));

  // 3桁拡張
  await b.evaluate(setValueExpr("#color-hex", "#fff"));
  await sleep(30);
  col = await readColor();
  check("color: 3-digit #fff expands to #ffffff", col.hex === "#ffffff" && col.r === "255" && col.g === "255" && col.b === "255" && col.h === "0" && col.s === "0" && col.l === "100" && col.bg === "rgb(255, 255, 255)", JSON.stringify(col));

  // #なし・大文字
  await b.evaluate(setValueExpr("#color-hex", "00FF00"));
  await sleep(30);
  col = await readColor();
  check("color: HEX without # and uppercase accepted", col.hex === "#00ff00" && col.r === "0" && col.g === "255" && col.b === "0" && col.h === "120" && col.s === "100" && col.l === "50", JSON.stringify(col));

  // 不正HEX → エラー、直前の色は保持
  await b.evaluate(setValueExpr("#color-hex", "#12"));
  await sleep(30);
  col = await readColor();
  check("color: invalid HEX shows error and keeps previous color", col.error.includes("HEXカラーコード") && col.bg === "rgb(0, 255, 0)" && col.r === "0" && col.g === "255" && col.b === "0", JSON.stringify({ err: col.error, bg: col.bg }));
  await b.evaluate(setValueExpr("#color-hex", "zzzzzz"));
  await sleep(30);
  col = await readColor();
  check("color: non-hex characters rejected", col.error.includes("HEXカラーコード") && col.bg === "rgb(0, 255, 0)", col.error);

  // 正常値でエラー解消
  await b.evaluate(setValueExpr("#color-hex", "#123456"));
  await sleep(30);
  col = await readColor();
  check("color: valid HEX clears error", col.hex === "#123456" && col.r === "18" && col.g === "52" && col.b === "86" && col.error.trim() === "", JSON.stringify(col));

  // カラーピッカー
  await b.evaluate(setValueExpr("#color-picker", "#abcdef"));
  await sleep(30);
  col = await readColor();
  check("color: picker updates all formats", col.hex === "#abcdef" && col.r === "171" && col.g === "205" && col.b === "239" && col.picker === "#abcdef" && col.bg === "rgb(171, 205, 239)" && col.error.trim() === "", JSON.stringify({ hex: col.hex, rgb: [col.r, col.g, col.b] }));

  // RGB入力 → HEX/HSL
  await b.evaluate(setValueExpr("#color-r", "0"));
  await b.evaluate(setValueExpr("#color-g", "0"));
  await b.evaluate(setValueExpr("#color-b", "255"));
  await sleep(30);
  col = await readColor();
  check("color: RGB(0,0,255) → #0000ff / HSL(240,100%,50%)", col.hex === "#0000ff" && col.h === "240" && col.s === "100" && col.l === "50" && col.bg === "rgb(0, 0, 255)" && col.picker === "#0000ff", JSON.stringify({ hex: col.hex, h: col.h, s: col.s, l: col.l }));

  // 不正RGB
  await b.evaluate(setValueExpr("#color-r", "300"));
  await sleep(30);
  col = await readColor();
  check("color: RGB out of range shows error and keeps previous color", col.error.includes("RGBはそれぞれ0〜255の整数") && col.hex === "#0000ff" && col.bg === "rgb(0, 0, 255)", JSON.stringify({ err: col.error, hex: col.hex }));
  await b.evaluate(setValueExpr("#color-r", "0"));
  await sleep(30);
  col = await readColor();
  check("color: fixing RGB clears error", col.error.trim() === "" && col.hex === "#0000ff", col.error);

  // HSL入力
  await b.evaluate(setValueExpr("#color-h", "120"));
  await b.evaluate(setValueExpr("#color-s", "100"));
  await b.evaluate(setValueExpr("#color-l", "50"));
  await sleep(30);
  col = await readColor();
  check("color: HSL(120,100%,50%) → #00ff00", col.hex === "#00ff00" && col.r === "0" && col.g === "255" && col.b === "0" && col.bg === "rgb(0, 255, 0)", JSON.stringify({ hex: col.hex, r: col.r, g: col.g, b: col.b }));

  // 不正HSL
  await b.evaluate(setValueExpr("#color-h", "361"));
  await sleep(30);
  col = await readColor();
  check("color: HSL H out of range rejected", col.error.includes("HSLは H: 0〜360") && col.hex === "#00ff00", col.error);
  await b.evaluate(setValueExpr("#color-h", "120"));
  await b.evaluate(setValueExpr("#color-s", "101"));
  await sleep(30);
  col = await readColor();
  check("color: HSL S out of range rejected", col.error.includes("HSLは H: 0〜360") && col.hex === "#00ff00", col.error);
  await b.evaluate(setValueExpr("#color-s", "100"));
  await b.evaluate(setValueExpr("#color-l", "-1"));
  await sleep(30);
  col = await readColor();
  check("color: HSL L out of range rejected", col.error.includes("HSLは H: 0〜360") && col.hex === "#00ff00", col.error);
  await b.evaluate(setValueExpr("#color-l", "50"));
  await sleep(30);
  col = await readColor();
  check("color: fixing HSL clears error", col.error.trim() === "" && col.hex === "#00ff00", col.error);

  // コピー各種
  await b.evaluate(clickExpr("#color-copy-hex"));
  await sleep(120);
  clip = await b.evaluate("navigator.clipboard.readText()");
  check("color: copy HEX", clip.trim() === "#00ff00", clip);
  await b.evaluate(clickExpr("#color-copy-rgb"));
  await sleep(120);
  clip = await b.evaluate("navigator.clipboard.readText()");
  check("color: copy RGB", clip.trim() === "rgb(0, 255, 0)", clip);
  await b.evaluate(clickExpr("#color-copy-hsl"));
  await sleep(120);
  clip = await b.evaluate("navigator.clipboard.readText()");
  check("color: copy HSL", clip.trim() === "hsl(120, 100%, 50%)", clip);
  await b.evaluate(clickExpr("#color-copy-all"));
  await sleep(120);
  clip = (await b.evaluate("navigator.clipboard.readText()")).replace(/\r\n/g, "\n").trim();
  check("color: copy all formats", clip === "HEX: #00ff00\nRGB: rgb(0, 255, 0)\nHSL: hsl(120, 100%, 50%)", clip);

  // リセット
  await b.evaluate(clickExpr('[data-action="tool-reset"]'));
  await sleep(80);
  col = await readColor();
  check("color: reset restores default color and clears error", col.hex === "#2563eb" && col.r === "37" && col.g === "99" && col.b === "235" && col.h === "221" && col.s === "83" && col.l === "53" && col.picker === "#2563eb" && col.bg === "rgb(37, 99, 235)" && col.error.trim() === "", JSON.stringify(col));
  check("color: reset focuses hex input", await b.evaluate("document.activeElement && document.activeElement.id") === "color-hex");
  check("color: no exceptions / console errors", b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0, b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  /* ------------------------------------------------------------
     画像テスト用ファイルの生成
     ------------------------------------------------------------ */
  const makeDataUrls = await b.evaluate(`(() => {
    const noise = (w, h, type, q) => {
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      const ctx = c.getContext("2d");
      const data = ctx.createImageData(w, h);
      let seed = 12345;
      const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed; };
      for (let i = 0; i < data.data.length; i += 4) {
        data.data[i] = rnd() & 255;
        data.data[i + 1] = rnd() & 255;
        data.data[i + 2] = rnd() & 255;
        data.data[i + 3] = 255;
      }
      ctx.putImageData(data, 0, 0);
      return c.toDataURL(type, q);
    };
    const transparent = (size) => {
      const c = document.createElement("canvas");
      c.width = size; c.height = size;
      return c.toDataURL("image/png");
    };
    return {
      jpg400: noise(400, 200, "image/jpeg", 1.0),
      png400: noise(400, 200, "image/png"),
      transparent100: transparent(100),
      tiny1: transparent(1)
    };
  })()`);
  const saveDataUrl = (dataUrl, name) => {
    const file = path.join(tmpDir, name);
    fs.writeFileSync(file, Buffer.from(dataUrl.replace(/^data:[^;]+;base64,/, ""), "base64"));
    return file;
  };
  const fJpg400 = saveDataUrl(makeDataUrls.jpg400, "noise400.jpg");
  const fPng400 = saveDataUrl(makeDataUrls.png400, "noise400.png");
  const fTransparent = saveDataUrl(makeDataUrls.transparent100, "transparent100.png");
  const fTiny = saveDataUrl(makeDataUrls.tiny1, "tiny1.png");
  const fNote = path.join(tmpDir, "note.txt");
  fs.writeFileSync(fNote, "this is not an image", "utf8");
  const fCorrupt = path.join(tmpDir, "corrupt.png");
  fs.writeFileSync(fCorrupt, "not a real png file", "utf8");
  const fEmpty = path.join(tmpDir, "empty.png");
  fs.writeFileSync(fEmpty, Buffer.alloc(0));
  const fBig = path.join(tmpDir, "big.png");
  fs.writeFileSync(fBig, Buffer.alloc(21 * 1024 * 1024, 7));

  /* ------------------------------------------------------------
     8. 画像リサイズ
     ------------------------------------------------------------ */
  console.log("\n=== Tool: image-resizer ===");
  await b.navigate("tools/image-resizer.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);
  await sleep(80);

  const readIr = () => b.evaluate(`({
    err: document.getElementById("ir-error").textContent,
    ow: document.getElementById("ir-width").value,
    oh: document.getElementById("ir-height").value,
    owDisabled: document.getElementById("ir-width").disabled,
    ohDisabled: document.getElementById("ir-height").disabled,
    format: document.getElementById("ir-format").value,
    lock: document.getElementById("ir-lock").checked,
    quality: document.getElementById("ir-quality").value,
    qualityDisabled: document.getElementById("ir-quality").disabled,
    qualityLabel: document.getElementById("ir-quality-value").textContent,
    runDisabled: document.getElementById("ir-run").disabled,
    downloadDisabled: document.getElementById("ir-download").disabled,
    copyDisabled: document.getElementById("ir-copy").disabled,
    origHidden: document.getElementById("ir-original-img").hidden,
    origW: document.getElementById("ir-original-img").naturalWidth,
    origH: document.getElementById("ir-original-img").naturalHeight,
    origEmptyHidden: document.getElementById("ir-original-empty").hidden,
    origStats: document.getElementById("ir-original-stats").textContent,
    origStatsHidden: document.getElementById("ir-original-stats").hidden,
    resHidden: document.getElementById("ir-result-img").hidden,
    resW: document.getElementById("ir-result-img").naturalWidth,
    resH: document.getElementById("ir-result-img").naturalHeight,
    resEmptyHidden: document.getElementById("ir-result-empty").hidden,
    resStats: document.getElementById("ir-result-stats").textContent,
    resStatsHidden: document.getElementById("ir-result-stats").hidden,
    toasts: Array.from(document.querySelectorAll(".toast")).map(t => t.textContent)
  })`);

  let ir = await readIr();
  check("ir: initial state", ir.runDisabled && ir.downloadDisabled && ir.copyDisabled && ir.owDisabled && ir.ohDisabled && ir.origHidden && ir.origEmptyHidden === false && ir.resHidden && ir.format === "image/png" && ir.lock === true && ir.quality === "0.9" && ir.qualityDisabled && ir.qualityLabel === "90%", JSON.stringify(ir));

  // 非画像ファイル
  await b.setFileInput("#ir-file", [fNote]);
  await sleep(150);
  ir = await readIr();
  check("ir: non-image file rejected", ir.err.includes("PNG・JPEG・WebP・GIF形式の画像を選択してください") && ir.runDisabled && ir.origHidden, ir.err);

  // 空ファイル
  await b.setFileInput("#ir-file", [fEmpty]);
  await sleep(150);
  ir = await readIr();
  check("ir: empty file rejected", ir.err.includes("ファイルが空です") && ir.runDisabled, ir.err);

  // 20MB超
  await b.setFileInput("#ir-file", [fBig]);
  await sleep(150);
  ir = await readIr();
  check("ir: file over 20MB rejected", ir.err.includes("20MB以下の画像を選択してください") && ir.runDisabled, ir.err);

  // 破損PNG
  await b.setFileInput("#ir-file", [fCorrupt]);
  await waitSoft(b, `document.getElementById("ir-error").textContent.length > 0`, 4000);
  await sleep(100);
  ir = await readIr();
  check("ir: corrupt image rejected", ir.err.includes("画像を読み込めませんでした") && ir.runDisabled && ir.origHidden, ir.err);

  // 正常PNG読み込み
  await b.setFileInput("#ir-file", [fPng400]);
  const loadedPng = await waitSoft(b, `(() => { const i = document.getElementById("ir-original-img"); return !i.hidden && i.complete && i.naturalWidth === 400; })()`, 6000);
  await sleep(80);
  ir = await readIr();
  check("ir: PNG loads with natural size 400x200", loadedPng && ir.origW === 400 && ir.origH === 200 && ir.origEmptyHidden === true && ir.origStatsHidden === false, JSON.stringify({ w: ir.origW, h: ir.origH }));
  check("ir: inputs prefilled and enabled after load", ir.ow === "400" && ir.oh === "200" && !ir.owDisabled && !ir.ohDisabled && !ir.runDisabled && ir.err.trim() === "", JSON.stringify({ ow: ir.ow, oh: ir.oh }));
  check("ir: original stats show dimensions and size", ir.origStats.includes("400 × 200 px") && /B|KB|MB/.test(ir.origStats), ir.origStats);
  check("ir: PNG output disables quality slider", ir.format === "image/png" && ir.qualityDisabled && ir.qualityLabel === "90%", JSON.stringify({ f: ir.format, d: ir.qualityDisabled }));

  // JPEG選択 → 画質有効
  await b.evaluate(setValueExpr("#ir-format", "image/jpeg", "change"));
  await sleep(30);
  ir = await readIr();
  check("ir: selecting JPEG enables quality slider", ir.qualityDisabled === false && ir.qualityLabel === "90%");

  // 縦横比固定で幅200 → 高さ100
  await b.evaluate(setValueExpr("#ir-width", "200"));
  await sleep(30);
  ir = await readIr();
  check("ir: aspect ratio lock updates height automatically", ir.ow === "200" && ir.oh === "100" && ir.runDisabled === false, JSON.stringify({ ow: ir.ow, oh: ir.oh }));

  // リサイズ実行
  await b.evaluate(clickExpr("#ir-run"));
  const resized1 = await waitSoft(b, `(() => { const i = document.getElementById("ir-result-img"); return !i.hidden && i.complete && i.naturalWidth === 200; })()`, 6000);
  await sleep(80);
  ir = await readIr();
  check("ir: resized JPEG result 200x100", resized1 && ir.resW === 200 && ir.resH === 100 && ir.resEmptyHidden === true && ir.resStatsHidden === false, JSON.stringify({ w: ir.resW, h: ir.resH }));
  check("ir: result stats show dimensions, size, JPEG", ir.resStats.includes("200 × 100 px") && ir.resStats.includes("JPEG") && /B|KB|MB/.test(ir.resStats), ir.resStats);
  check("ir: download/copy enabled after resize", ir.downloadDisabled === false && ir.copyDisabled === false && ir.err.trim() === "");

  // 縦横比固定を解除して任意サイズ
  await b.evaluate(setCheckedExpr("#ir-lock", false));
  await b.evaluate(setValueExpr("#ir-height", "150"));
  await sleep(30);
  ir = await readIr();
  check("ir: unlocked height does not change width", ir.ow === "200" && ir.oh === "150");
  await b.evaluate(clickExpr("#ir-run"));
  const resized2 = await waitSoft(b, `(() => { const i = document.getElementById("ir-result-img"); return !i.hidden && i.complete && i.naturalWidth === 200 && i.naturalHeight === 150; })()`, 6000);
  await sleep(80);
  ir = await readIr();
  check("ir: arbitrary 200x150 resize works", resized2 && ir.resW === 200 && ir.resH === 150 && ir.resStats.includes("200 × 150 px"), JSON.stringify({ w: ir.resW, h: ir.resH, s: ir.resStats }));

  // 入力エラー
  for (const [wVal, hVal, expectMsg, label] of [
    ["0", "150", "幅は1〜10000px", "width 0"],
    ["10001", "150", "幅は1〜10000px", "width 10001"],
    ["10.5", "150", "幅は整数", "width 10.5"],
    ["", "150", "幅を入力してください", "width empty"],
    ["200", "0", "高さは1〜10000px", "height 0"],
    ["200", "10001", "高さは1〜10000px", "height 10001"],
    ["200", "", "高さを入力してください", "height empty"],
  ]) {
    await b.evaluate(setValueExpr("#ir-width", wVal));
    await b.evaluate(setValueExpr("#ir-height", hVal));
    await b.evaluate(clickExpr("#ir-run"));
    await sleep(60);
    ir = await readIr();
    check(`ir: invalid size (${label}) rejected and clears result`, ir.err.includes(expectMsg) && ir.resHidden && ir.resStatsHidden && ir.downloadDisabled && ir.copyDisabled, JSON.stringify({ err: ir.err, resHidden: ir.resHidden }));
  }

  // 画素数上限（4,000万超え）
  await b.evaluate(setCheckedExpr("#ir-lock", true));
  await b.evaluate(setValueExpr("#ir-width", "10000"));
  await sleep(30);
  ir = await readIr();
  check("ir: lock computes height 5000 for width 10000", ir.oh === "5000", ir.oh);
  await b.evaluate(clickExpr("#ir-run"));
  await sleep(80);
  ir = await readIr();
  check("ir: over 40 megapixels rejected", ir.err.includes("4,000万画素以下") && ir.resHidden && ir.downloadDisabled && ir.copyDisabled, ir.err);

  // PNGで再実行（200x100）
  await b.evaluate(setValueExpr("#ir-width", "200"));
  await b.evaluate(setValueExpr("#ir-format", "image/png", "change"));
  await sleep(30);
  await b.evaluate(clickExpr("#ir-run"));
  const resizedPng = await waitSoft(b, `(() => { const i = document.getElementById("ir-result-img"); return !i.hidden && i.complete && i.naturalWidth === 200 && i.getAttribute("src").startsWith("blob:"); })()`, 6000);
  await sleep(80);
  ir = await readIr();
  check("ir: PNG output works", resizedPng && ir.resW === 200 && ir.resH === 100 && ir.resStats.includes("PNG") && ir.qualityDisabled, JSON.stringify({ stats: ir.resStats, q: ir.qualityDisabled }));

  // WebPで実行
  await b.evaluate(setValueExpr("#ir-format", "image/webp", "change"));
  await b.evaluate(setValueExpr("#ir-quality", "0.7"));
  await sleep(30);
  ir = await readIr();
  check("ir: quality label updates on input", ir.qualityLabel === "70%" && ir.qualityDisabled === false, ir.qualityLabel);
  await b.evaluate(setValueExpr("#ir-width", "240"));
  await sleep(30);
  await b.evaluate(clickExpr("#ir-run"));
  const resizedWebp = await waitSoft(b, `(() => { const i = document.getElementById("ir-result-img"); return !i.hidden && i.complete && i.naturalWidth === 240; })()`, 6000);
  await sleep(80);
  ir = await readIr();
  const webpOk = resizedWebp && ir.resW === 240 && ir.resH === 120 && ir.resStats.includes("WebP");
  const webpUnsupported = ir.err.includes("WebP形式の書き出しに対応していません");
  check("ir: WebP output works (or shows unsupported notice)", webpOk || webpUnsupported, JSON.stringify({ ok: webpOk, err: ir.err, stats: ir.resStats }));

  // 透過PNG → JPEGは白背景
  await b.setFileInput("#ir-file", [fTransparent]);
  const loadedTr = await waitSoft(b, `(() => { const i = document.getElementById("ir-original-img"); return !i.hidden && i.complete && i.naturalWidth === 100; })()`, 6000);
  await b.evaluate(setValueExpr("#ir-format", "image/jpeg", "change"));
  await b.evaluate(setValueExpr("#ir-width", "100"));
  await sleep(40);
  await b.evaluate(clickExpr("#ir-run"));
  const resizedTr = await waitSoft(b, `(() => { const i = document.getElementById("ir-result-img"); return !i.hidden && i.complete && i.naturalWidth === 100 && i.naturalHeight === 100; })()`, 6000);
  await sleep(80);
  const trPixel = await b.evaluate(`(() => {
    const img = document.getElementById("ir-result-img");
    const c = document.createElement("canvas");
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3]];
  })()`);
  ir = await readIr();
  check("ir: transparent PNG to JPEG uses white background", loadedTr && resizedTr && trPixel.join(",") === "255,255,255,255" && ir.resStats.includes("JPEG"), JSON.stringify({ px: trPixel, stats: ir.resStats }));

  // ドラッグ＆ドロップ（合成dropイベント）
  await b.evaluate(`(async () => {
    const r = await fetch(${JSON.stringify(makeDataUrls.png400)});
    const blob = await r.blob();
    const file = new File([blob], "dropped.png", { type: "image/png" });
    const dt = new DataTransfer();
    dt.items.add(file);
    const ev = new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt });
    document.getElementById("ir-drop").dispatchEvent(ev);
  })()`);
  await sleep(80);
  const droppedLoaded = await waitSoft(b, `(() => { const i = document.getElementById("ir-original-img"); return !i.hidden && i.complete && i.naturalWidth === 400 && document.getElementById("ir-width").value === "400"; })()`, 6000);
  await sleep(60);
  ir = await readIr();
  check("ir: drag & drop loads image and resets dimensions", droppedLoaded && ir.ow === "400" && ir.oh === "200" && ir.resHidden && ir.format === "image/png", JSON.stringify({ ow: ir.ow, oh: ir.oh, f: ir.format }));

  // ダウンロード・コピー（例外なし・トースト）
  await b.evaluate(clickExpr("#ir-run"));
  await waitSoft(b, `!document.getElementById("ir-result-img").hidden && document.getElementById("ir-result-img").complete`, 6000);
  await sleep(60);
  b.state.exceptions.length = 0;
  b.state.consoleErrors.length = 0;
  await b.evaluate(clickExpr("#ir-download"));
  await sleep(200);
  ir = await readIr();
  check("ir: download shows success toast", ir.toasts.some((t) => t.includes("画像をダウンロードしました")), ir.toasts.join(" | "));
  await b.evaluate(clickExpr("#ir-copy"));
  await sleep(500);
  ir = await readIr();
  check("ir: copy image click shows a toast", ir.toasts.some((t) => t.includes("クリップボードにコピーしました") || t.includes("画像のコピーに対応していません")), ir.toasts.join(" | "));

  // リセット
  await b.evaluate(clickExpr('[data-action="tool-reset"]'));
  await sleep(100);
  ir = await readIr();
  check("ir: reset clears everything and restores defaults", ir.err.trim() === "" && ir.ow === "" && ir.oh === "" && ir.owDisabled && ir.ohDisabled && ir.runDisabled && ir.downloadDisabled && ir.copyDisabled && ir.origHidden && ir.origEmptyHidden === false && ir.resHidden && ir.resStatsHidden && ir.resEmptyHidden === false && ir.format === "image/png" && ir.lock === true && ir.quality === "0.9" && ir.qualityDisabled && ir.qualityLabel === "90%", JSON.stringify(ir));
  check("ir: file input value cleared on reset", await b.evaluate(`document.getElementById("ir-file").value`) === "");
  check("ir: no exceptions / console errors", b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0, b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  /* ------------------------------------------------------------
     9. 画像圧縮
     ------------------------------------------------------------ */
  console.log("\n=== Tool: image-compressor ===");
  await b.navigate("tools/image-compressor.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);
  await sleep(80);

  const readIc = () => b.evaluate(`({
    err: document.getElementById("ic-error").textContent,
    format: document.getElementById("ic-format").value,
    maxWidth: document.getElementById("ic-max-width").value,
    maxDisabled: document.getElementById("ic-max-width").disabled,
    quality: document.getElementById("ic-quality").value,
    qualityLabel: document.getElementById("ic-quality-value").textContent,
    runDisabled: document.getElementById("ic-run").disabled,
    downloadDisabled: document.getElementById("ic-download").disabled,
    copyDisabled: document.getElementById("ic-copy").disabled,
    origHidden: document.getElementById("ic-original-img").hidden,
    origW: document.getElementById("ic-original-img").naturalWidth,
    origH: document.getElementById("ic-original-img").naturalHeight,
    origEmptyHidden: document.getElementById("ic-original-empty").hidden,
    origStats: document.getElementById("ic-original-stats").textContent,
    origStatsHidden: document.getElementById("ic-original-stats").hidden,
    resHidden: document.getElementById("ic-result-img").hidden,
    resW: document.getElementById("ic-result-img").naturalWidth,
    resH: document.getElementById("ic-result-img").naturalHeight,
    resEmptyHidden: document.getElementById("ic-result-empty").hidden,
    resStats: document.getElementById("ic-result-stats").textContent,
    resStatsHidden: document.getElementById("ic-result-stats").hidden,
    toasts: Array.from(document.querySelectorAll(".toast")).map(t => t.textContent)
  })`);

  let ic = await readIc();
  check("ic: initial state", ic.runDisabled && ic.downloadDisabled && ic.copyDisabled && ic.maxDisabled && ic.maxWidth === "" && ic.format === "image/jpeg" && ic.quality === "0.8" && ic.qualityLabel === "80%" && ic.origHidden && ic.origEmptyHidden === false && ic.resHidden, JSON.stringify(ic));

  await b.setFileInput("#ic-file", [fNote]);
  await sleep(150);
  ic = await readIc();
  check("ic: non-image file rejected", ic.err.includes("PNG・JPEG・WebP・GIF形式の画像を選択してください") && ic.runDisabled, ic.err);

  // JPEG読み込み
  await b.setFileInput("#ic-file", [fJpg400]);
  const icLoaded = await waitSoft(b, `(() => { const i = document.getElementById("ic-original-img"); return !i.hidden && i.complete && i.naturalWidth === 400; })()`, 6000);
  await sleep(80);
  ic = await readIc();
  check("ic: JPEG loads with stats", icLoaded && ic.origW === 400 && ic.origH === 200 && ic.origEmptyHidden === true && ic.origStatsHidden === false && ic.origStats.includes("400 × 200 px") && /B|KB|MB/.test(ic.origStats), JSON.stringify({ w: ic.origW, stats: ic.origStats }));
  check("ic: max width and run enabled after load", !ic.maxDisabled && !ic.runDisabled && ic.format === "image/jpeg" && ic.err.trim() === "", JSON.stringify({ d: ic.maxDisabled, r: ic.runDisabled }));

  // 既定設定で圧縮
  await b.evaluate(clickExpr("#ic-run"));
  const icRes1 = await waitSoft(b, `(() => { const i = document.getElementById("ic-result-img"); return !i.hidden && i.complete && i.naturalWidth === 400; })()`, 6000);
  await sleep(80);
  ic = await readIc();
  check("ic: default compression outputs 400x200 JPEG", icRes1 && ic.resW === 400 && ic.resH === 200 && ic.resEmptyHidden === true && ic.resStatsHidden === false && ic.resStats.includes("400 × 200 px"), JSON.stringify({ w: ic.resW, h: ic.resH, s: ic.resStats }));
  check("ic: reduction rate shown for noisy JPEG", ic.resStats.includes("削減率") && !ic.resStats.includes("増加") && ic.downloadDisabled === false && ic.copyDisabled === false, ic.resStats);
  const icBlobType1 = await b.evaluate(`fetch(document.getElementById("ic-result-img").src).then(r => r.blob()).then(bl => bl.type)`);
  check("ic: output blob is image/jpeg", icBlobType1 === "image/jpeg", icBlobType1);

  // 最大幅200・画質50%
  await b.evaluate(setValueExpr("#ic-max-width", "200"));
  await b.evaluate(setValueExpr("#ic-quality", "0.5"));
  await sleep(30);
  ic = await readIc();
  check("ic: changing settings clears previous result", ic.qualityLabel === "50%" && ic.resHidden && ic.downloadDisabled && ic.copyDisabled, JSON.stringify({ q: ic.qualityLabel, hidden: ic.resHidden }));
  await b.evaluate(clickExpr("#ic-run"));
  const icRes2 = await waitSoft(b, `(() => { const i = document.getElementById("ic-result-img"); return !i.hidden && i.complete && i.naturalWidth === 200; })()`, 6000);
  await sleep(80);
  ic = await readIc();
  check("ic: max width 200 resizes to 200x100 with reduction", icRes2 && ic.resW === 200 && ic.resH === 100 && ic.resStats.includes("200 × 100 px") && ic.resStats.includes("削減率"), JSON.stringify({ w: ic.resW, h: ic.resH, s: ic.resStats }));

  // 最大幅バリデーション
  for (const [val, expectMsg, label] of [
    ["0", "最大幅は1〜10000px", "0"],
    ["10001", "最大幅は1〜10000px", "10001"],
    ["1.5", "最大幅は整数", "1.5"],
  ]) {
    await b.evaluate(setValueExpr("#ic-max-width", val));
    await b.evaluate(clickExpr("#ic-run"));
    await sleep(60);
    ic = await readIc();
    check(`ic: invalid max width (${label}) rejected`, ic.err.includes(expectMsg) && ic.resHidden && ic.downloadDisabled && ic.copyDisabled, ic.err);
  }

  // 空欄に戻すと元の幅で圧縮（WebP）
  await b.evaluate(setValueExpr("#ic-max-width", ""));
  await b.evaluate(setValueExpr("#ic-format", "image/webp", "change"));
  await b.evaluate(setValueExpr("#ic-quality", "0.7"));
  await sleep(30);
  await b.evaluate(clickExpr("#ic-run"));
  const icWebp = await waitSoft(b, `(() => { const i = document.getElementById("ic-result-img"); return !i.hidden && i.complete && i.naturalWidth === 400; })()`, 6000);
  await sleep(80);
  ic = await readIc();
  const icBlobTypeWebp = await b.evaluate(`fetch(document.getElementById("ic-result-img").src).then(r => r.blob()).then(bl => bl.type)`);
  const icWebpOk = icWebp && ic.resW === 400 && ic.resH === 200 && icBlobTypeWebp === "image/webp";
  const icWebpUnsupported = ic.err.includes("WebP形式の書き出しに対応していません");
  check("ic: WebP compression works (or shows unsupported notice)", icWebpOk || icWebpUnsupported, JSON.stringify({ ok: icWebpOk, type: icBlobTypeWebp, err: ic.err, stats: ic.resStats }));

  // 透過PNG → JPEG 白背景
  await b.setFileInput("#ic-file", [fTransparent]);
  const icLoadedTr = await waitSoft(b, `(() => { const i = document.getElementById("ic-original-img"); return !i.hidden && i.complete && i.naturalWidth === 100; })()`, 6000);
  await b.evaluate(setValueExpr("#ic-format", "image/jpeg", "change"));
  await b.evaluate(setValueExpr("#ic-quality", "0.9"));
  await b.evaluate(clickExpr("#ic-run"));
  const icResTr = await waitSoft(b, `(() => { const i = document.getElementById("ic-result-img"); return !i.hidden && i.complete && i.naturalWidth === 100 && i.naturalHeight === 100; })()`, 6000);
  await sleep(80);
  const icTrPixel = await b.evaluate(`(() => {
    const img = document.getElementById("ic-result-img");
    const c = document.createElement("canvas");
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3]];
  })()`);
  ic = await readIc();
  const icBlobTypeTr = await b.evaluate(`fetch(document.getElementById("ic-result-img").src).then(r => r.blob()).then(bl => bl.type)`);
  check("ic: transparent PNG to JPEG uses white background", icLoadedTr && icResTr && icTrPixel.join(",") === "255,255,255,255" && icBlobTypeTr === "image/jpeg", JSON.stringify({ px: icTrPixel, type: icBlobTypeTr, stats: ic.resStats }));

  // 元よりサイズが増えるケース（1x1 PNG → JPEG 100%）
  await b.setFileInput("#ic-file", [fTiny]);
  const icLoadedTiny = await waitSoft(b, `(() => { const i = document.getElementById("ic-original-img"); return !i.hidden && i.complete && i.naturalWidth === 1; })()`, 6000);
  await b.evaluate(setValueExpr("#ic-format", "image/jpeg", "change"));
  await b.evaluate(setValueExpr("#ic-quality", "1"));
  await sleep(30);
  await b.evaluate(clickExpr("#ic-run"));
  const icResTiny = await waitSoft(b, `(() => { const i = document.getElementById("ic-result-img"); return !i.hidden && i.complete && i.naturalWidth === 1; })()`, 6000);
  await sleep(120);
  ic = await readIc();
  const tinyLarger = icResTiny && ic.resStats.includes("増加");
  check("ic: warns when output is larger than source", icLoadedTiny && tinyLarger && ic.toasts.some((t) => t.includes("元の画像より大きくなりました")), JSON.stringify({ loaded: icLoadedTiny, stats: ic.resStats, toasts: ic.toasts }));

  // ダウンロード・コピー
  b.state.exceptions.length = 0;
  b.state.consoleErrors.length = 0;
  await b.evaluate(clickExpr("#ic-download"));
  await sleep(200);
  ic = await readIc();
  check("ic: download shows success toast", ic.toasts.some((t) => t.includes("圧縮した画像をダウンロードしました")), ic.toasts.join(" | "));
  await b.evaluate(clickExpr("#ic-copy"));
  await sleep(500);
  ic = await readIc();
  check("ic: copy image click shows a toast", ic.toasts.some((t) => t.includes("クリップボードにコピーしました") || t.includes("画像のコピーに対応していません")), ic.toasts.join(" | "));

  // 設定変更で結果クリア
  await b.evaluate(setValueExpr("#ic-quality", "0.6"));
  await sleep(30);
  ic = await readIc();
  check("ic: quality change clears result", ic.qualityLabel === "60%" && ic.resHidden && ic.downloadDisabled && ic.copyDisabled && ic.resStatsHidden, JSON.stringify({ q: ic.qualityLabel, h: ic.resHidden }));

  // リセット
  await b.evaluate(clickExpr('[data-action="tool-reset"]'));
  await sleep(100);
  ic = await readIc();
  check("ic: reset clears everything and restores defaults", ic.err.trim() === "" && ic.format === "image/jpeg" && ic.maxWidth === "" && ic.maxDisabled && ic.quality === "0.8" && ic.qualityLabel === "80%" && ic.runDisabled && ic.downloadDisabled && ic.copyDisabled && ic.origHidden && ic.origEmptyHidden === false && ic.resHidden && ic.resStatsHidden && ic.resEmptyHidden === false && ic.origStatsHidden, JSON.stringify(ic));
  check("ic: file input value cleared on reset", await b.evaluate(`document.getElementById("ic-file").value`) === "");
  check("ic: no exceptions / console errors", b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0, b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  /* ------------------------------------------------------------
     結果
     ------------------------------------------------------------ */
  console.log("\n========================================");
  console.log(`RESULT: PASS=${pass} / FAIL=${fail}`);
  if (failures.length) {
    console.log("FAILED:");
    failures.forEach((f) => console.log("  - " + f));
  }
  console.log("========================================");

  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  await b.close();
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (err) => {
  console.error("TEST RUNNER ERROR:", err);
  process.exit(1);
});
