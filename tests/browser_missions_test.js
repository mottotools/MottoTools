/* ============================================================
   MottoTools Phase 3 ミッション ブラウザテスト
   - missions.html の表示確認
   - ミッションカードレンダリング
   - 進行状況バー表示
   - 報酬表示
   - 日替わり/通常ミッション
   - エラーなし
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
  console.log("Browser:", b.chromePath);
  console.log("Server:", b.baseUrl);

  /* ------------------------------------------------------------
     1. missions.html の読み込み
     ------------------------------------------------------------ */
  console.log("\n=== 1. missions.html 読み込み ===");
  await b.navigate("missions.html");
  await b.waitFor(`document.getElementById("mis-grid") !== null`);
  await sleep(500);

  const pageTitle = await b.evaluate(`document.title`);
  check("missions.html: タイトルがミッション", pageTitle.includes("ミッション"), pageTitle);

  const gridExists = await b.evaluate(`document.getElementById("mis-grid") !== null`);
  check("missions.html: ミッショングリッド要素が存在", gridExists);

  const noErrors = b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0;
  check("missions.html: 読み込み時に例外/コンソールエラーなし", noErrors,
    b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  /* ------------------------------------------------------------
     2. ミッションカード表示
     ------------------------------------------------------------ */
  console.log("\n=== 2. ミッションカード表示 ===");
  const cardCount = await b.evaluate(`document.querySelectorAll(".mis-card").length`);
  check("missions.html: ミッションカードが 1 枚以上表示される", cardCount >= 1, `count=${cardCount}`);

  const cardName = await b.evaluate(`document.querySelector(".mis-card__name")?.textContent || ""`);
  check("missions.html: ミッション名が表示される", cardName.length > 0, cardName);

  const cardDesc = await b.evaluate(`document.querySelector(".mis-card__desc")?.textContent || ""`);
  check("missions.html: ミッション説明が表示される", cardDesc.length > 0, cardDesc);

  const progressBar = await b.evaluate(`document.querySelector(".mis-progress-bar") !== null`);
  check("missions.html: 進行状況バーが表示される", progressBar);

  const rewardText = await b.evaluate(`document.querySelector(".mis-card__reward")?.textContent || ""`);
  check("missions.html: 報酬表示が存在", rewardText.includes("pt"), rewardText);

  /* ------------------------------------------------------------
     3. 日替わり・通常ミッションタイプ
     ------------------------------------------------------------ */
  console.log("\n=== 3. ミッションタイプ ===");
  const dailyType = await b.evaluate(`document.querySelector(".mis-type--daily") !== null`);
  check("missions.html: 日替わりタイプバッジが存在", dailyType);

  const normalType = await b.evaluate(`document.querySelector(".mis-type--normal") !== null`);
  check("missions.html: 通常タイプバッジが存在", normalType);

  /* ------------------------------------------------------------
     4. 統計表示
     ------------------------------------------------------------ */
  console.log("\n=== 4. 統計表示 ===");
  const completedNum = await b.evaluate(`document.getElementById("mis-completed-num")?.textContent || ""`);
  check("missions.html: 達成数表示が存在", completedNum.length > 0, completedNum);

  const totalNum = await b.evaluate(`document.getElementById("mis-total-num")?.textContent || ""`);
  check("missions.html: 総数表示が存在", totalNum.length > 0, totalNum);

  /* ------------------------------------------------------------
     5. ナビゲーションリンク
     ------------------------------------------------------------ */
  console.log("\n=== 5. ナビゲーションリンク ===");
  const shopLink = await b.evaluate(`document.querySelector('a[href*="shop.html"]') !== null`);
  check("missions.html: ショップリンクが存在", shopLink);

  const achievementsLink = await b.evaluate(`document.querySelector('a[href*="achievements.html"]') !== null`);
  check("missions.html: 実績リンクが存在", achievementsLink);

  /* ------------------------------------------------------------
     6. テーマ切替
     ------------------------------------------------------------ */
  console.log("\n=== 6. テーマ切替 ===");
  await b.evaluate(`document.querySelector('[data-action="toggle-theme"]').click()`);
  await sleep(300);
  const afterDark = await b.evaluate(`document.documentElement.getAttribute("data-theme")`);
  check("missions.html: ダークモードに切替わる", afterDark === "dark", afterDark);

  await b.evaluate(`document.querySelector('[data-action="toggle-theme"]').click()`);
  await sleep(300);
  const afterLight = await b.evaluate(`document.documentElement.getAttribute("data-theme")`);
  check("missions.html: ライトモードに戻る", afterLight === "light", afterLight);

  /* ------------------------------------------------------------
     7. エラーなし
     ------------------------------------------------------------ */
  console.log("\n=== 7. エラーなし ===");
  check("missions.html: テスト中に例外なし", b.state.exceptions.length === 0, b.state.exceptions.join(" | "));
  check("missions.html: テスト中にコンソールエラーなし", b.state.consoleErrors.length === 0, b.state.consoleErrors.join(" | "));

  console.log("\n========================================");
  console.log(`結果: PASS=${pass} / FAIL=${fail}`);
  if (failures.length) {
    console.log("失敗項目:");
    failures.forEach((f) => console.log("  - " + f));
  }
  console.log("========================================");

  await b.close();
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (err) => {
  console.error("TEST RUNNER ERROR:", err);
  process.exit(1);
});
