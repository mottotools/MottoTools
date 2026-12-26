/* ============================================================
   MottoTools - ヘビゲーム (snake-game) 動作テスト
   Canvas描画 / キーボード操作 / 難易度 / ポーズ・リトライ / 共通リセット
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

(async () => {
  const b = await launchBrowser();
  console.log("Chrome:", b.chromePath);
  console.log("Server:", b.baseUrl);

  await b.navigate("tools/snake-game.html");
  await b.waitFor(`document.getElementById("sg-canvas") !== null`);
  await sleep(300);
  await b.evaluate(`localStorage.clear()`);
  await b.navigate("tools/snake-game.html");
  await b.waitFor(`document.getElementById("sg-canvas") !== null`);
  await sleep(300);

  /* ------------------------------------------------------------
     1. 初期状態
     ------------------------------------------------------------ */
  console.log("\n=== 1. Initial state ===");
  const initial = await b.evaluate(`({
    score: document.getElementById("sg-score").textContent,
    highScore: document.getElementById("sg-highscore").textContent,
    overlayHidden: document.getElementById("sg-overlay").hidden,
    pauseText: document.getElementById("sg-pause").textContent,
    canvasExists: !!document.getElementById("sg-canvas"),
    theme: document.documentElement.getAttribute("data-theme"),
    themeBtnDisabled: document.querySelector('[data-action="toggle-theme"]').disabled,
  })`);
  check("snake: initial score is 0", initial.score === "0", JSON.stringify(initial));
  check("snake: initial high score is 0", initial.highScore === "0", JSON.stringify(initial));
  check("snake: game-over overlay hidden initially", initial.overlayHidden === true, JSON.stringify(initial));
  check("snake: pause button shows pause", initial.pauseText === "⏸ ポーズ", JSON.stringify(initial));
  check("snake: canvas element exists", initial.canvasExists === true, JSON.stringify(initial));
  check("snake: auto dark mode applied (data-theme=dark)", initial.theme === "dark", JSON.stringify(initial));
  check("snake: theme toggle button disabled during game", initial.themeBtnDisabled === true, JSON.stringify(initial));
  check("snake: no exceptions on load", b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0,
    b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  /* ------------------------------------------------------------
     2. 難易度変更（初級・中級・上級）
     ------------------------------------------------------------ */
  console.log("\n=== 2. Difficulty levels ===");
  for (const [value, expectedW] of [["easy", 256], ["medium", 320], ["hard", 384]]) {
    await b.evaluate(`(v => { document.getElementById("sg-difficulty").value = v; document.getElementById("sg-difficulty").dispatchEvent(new Event("change")) })("${value}")`);
    await sleep(300);
    const res = await b.evaluate(`({
      score: document.getElementById("sg-score").textContent,
      canvasW: document.getElementById("sg-canvas").width,
      canvasH: document.getElementById("sg-canvas").height,
    })`);
    check(`snake: difficulty=${value} resets score to 0`, res.score === "0", JSON.stringify(res));
    check(`snake: difficulty=${value} canvas size`, res.canvasW === expectedW && res.canvasH === expectedW, JSON.stringify(res));
  }

  /* ------------------------------------------------------------
     3. ポーズ / 再開
     ------------------------------------------------------------ */
  console.log("\n=== 3. Pause / resume ===");
  await b.evaluate(`document.getElementById("sg-pause").click()`);
  await sleep(100);
  const paused = await b.evaluate(`({ text: document.getElementById("sg-pause").textContent })`);
  check("snake: pause shows resume text", paused.text === "▶ 再開", JSON.stringify(paused));

  await b.evaluate(`document.getElementById("sg-pause").click()`);
  await sleep(100);
  const resumed = await b.evaluate(`({ text: document.getElementById("sg-pause").textContent })`);
  check("snake: resume shows pause text", resumed.text === "⏸ ポーズ", JSON.stringify(resumed));

  /* ------------------------------------------------------------
     4. キーボード操作（矢印キー / WASD）
     ------------------------------------------------------------ */
  console.log("\n=== 4. Keyboard input ===");
  b.state.exceptions.length = 0;
  b.state.consoleErrors.length = 0;
  for (const key of ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "d", "s", "a", "w"]) {
    await b.pressKey(key);
    await sleep(60);
  }
  await sleep(500);
  check("snake: arrow/WASD keys do not throw exceptions", b.state.exceptions.length === 0, b.state.exceptions.join(" | "));
  check("snake: arrow/WASD keys do not produce console errors", b.state.consoleErrors.length === 0, b.state.consoleErrors.join(" | "));
  const afterKeys = await b.evaluate(`({ score: document.getElementById("sg-score").textContent })`);
  check("snake: score remains numeric after key input", /^\d+$/.test(afterKeys.score), JSON.stringify(afterKeys));

  /* ------------------------------------------------------------
     5. リトライボタン
     ------------------------------------------------------------ */
  console.log("\n=== 5. Retry button ===");
  await b.evaluate(`document.getElementById("sg-retry").click()`);
  await sleep(100);
  const afterRetry = await b.evaluate(`({
    score: document.getElementById("sg-score").textContent,
    overlayHidden: document.getElementById("sg-overlay").hidden,
  })`);
  check("snake: retry resets score to 0", afterRetry.score === "0", JSON.stringify(afterRetry));
  check("snake: retry keeps overlay hidden", afterRetry.overlayHidden === true, JSON.stringify(afterRetry));

  /* ------------------------------------------------------------
     6. 共通リセットボタン (data-action="tool-reset")
     ------------------------------------------------------------ */
  console.log("\n=== 6. Common tool-reset ===");
  await b.evaluate(`document.querySelector('[data-action="tool-reset"]').click()`);
  await sleep(100);
  const afterReset = await b.evaluate(`({ score: document.getElementById("sg-score").textContent })`);
  check("snake: tool-reset resets score to 0", afterReset.score === "0", JSON.stringify(afterReset));

  /* ------------------------------------------------------------
     7. テーマ復元（他ページ遷移後）
     ------------------------------------------------------------ */
  console.log("\n=== 7. Theme restore after navigation ===");
  // 元のテーマを light に設定してから snake ページを開き、他ページに遷移して復元確認
  await b.evaluate(`localStorage.setItem("motto_tools_theme", JSON.stringify("light"))`);
  await b.navigate("index.html");
  await sleep(200);
  const beforeSnakeTheme = await b.evaluate(`document.documentElement.getAttribute("data-theme")`);
  check("theme: index page starts with light theme", beforeSnakeTheme === "light", JSON.stringify(beforeSnakeTheme));

  await b.navigate("tools/snake-game.html");
  await sleep(300);
  const snakeTheme = await b.evaluate(`document.documentElement.getAttribute("data-theme")`);
  check("theme: snake page switches to dark", snakeTheme === "dark", JSON.stringify(snakeTheme));

  // 他ページに遷移して元のテーマに戻るか確認
  await b.navigate("index.html");
  await sleep(300);
  const afterNavTheme = await b.evaluate(`document.documentElement.getAttribute("data-theme")`);
  check("theme: restored to light after leaving snake page", afterNavTheme === "light", JSON.stringify(afterNavTheme));

  /* ------------------------------------------------------------
     8. エラーなし
     ------------------------------------------------------------ */
  console.log("\n=== 8. No errors ===");
  check("snake: no exceptions during all operations", b.state.exceptions.length === 0, b.state.exceptions.join(" | "));
  check("snake: no console errors during all operations", b.state.consoleErrors.length === 0, b.state.consoleErrors.join(" | "));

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
