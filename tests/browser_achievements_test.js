/* ============================================================
   MottoTools Phase 3 実績 ブラウザテスト
   - achievements.html の表示確認
   - 実績カードレンダリング
   - 解除済み/未解除の表示
   - 報酬表示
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
     1. achievements.html の読み込み
     ------------------------------------------------------------ */
  console.log("\n=== 1. achievements.html 読み込み ===");
  await b.navigate("achievements.html");
  await b.waitFor(`document.getElementById("ach-grid") !== null`);
  await sleep(500);

  const pageTitle = await b.evaluate(`document.title`);
  check("achievements.html: タイトルが実績", pageTitle.includes("実績"), pageTitle);

  const gridExists = await b.evaluate(`document.getElementById("ach-grid") !== null`);
  check("achievements.html: 実績グリッド要素が存在", gridExists);

  const noErrors = b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0;
  check("achievements.html: 読み込み時に例外/コンソールエラーなし", noErrors,
    b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  /* ------------------------------------------------------------
     2. 実績カード表示
     ------------------------------------------------------------ */
  console.log("\n=== 2. 実績カード表示 ===");
  const cardCount = await b.evaluate(`document.querySelectorAll(".ach-card").length`);
  check("achievements.html: 実績カードが 1 枚以上表示される", cardCount >= 1, `count=${cardCount}`);

  const cardName = await b.evaluate(`document.querySelector(".ach-card__name")?.textContent || ""`);
  check("achievements.html: 実績名が表示される", cardName.length > 0, cardName);

  const cardDesc = await b.evaluate(`document.querySelector(".ach-card__desc")?.textContent || ""`);
  check("achievements.html: 実績説明が表示される", cardDesc.length > 0, cardDesc);

  const rewardText = await b.evaluate(`document.querySelector(".ach-card__reward")?.textContent || ""`);
  check("achievements.html: 報酬表示が存在", rewardText.includes("pt"), rewardText);

  /* ------------------------------------------------------------
     3. 統計表示
     ------------------------------------------------------------ */
  console.log("\n=== 3. 統計表示 ===");
  const unlockedNum = await b.evaluate(`document.getElementById("ach-unlocked-num")?.textContent || ""`);
  check("achievements.html: 解除数表示が存在", unlockedNum.length > 0, unlockedNum);

  const totalNum = await b.evaluate(`document.getElementById("ach-total-num")?.textContent || ""`);
  check("achievements.html: 総数表示が存在", totalNum.length > 0, totalNum);

  /* ------------------------------------------------------------
     4. ナビゲーションリンク
     ------------------------------------------------------------ */
  console.log("\n=== 4. ナビゲーションリンク ===");
  const shopLink = await b.evaluate(`document.querySelector('a[href*="shop.html"]') !== null`);
  check("achievements.html: ショップリンクが存在", shopLink);

  const missionsLink = await b.evaluate(`document.querySelector('a[href*="missions.html"]') !== null`);
  check("achievements.html: ミッションリンクが存在", missionsLink);

  /* ------------------------------------------------------------
     5. テーマ切替
     ------------------------------------------------------------ */
  console.log("\n=== 5. テーマ切替 ===");
  await b.evaluate(`document.querySelector('[data-action="toggle-theme"]').click()`);
  await sleep(300);
  const afterDark = await b.evaluate(`document.documentElement.getAttribute("data-theme")`);
  check("achievements.html: ダークモードに切替わる", afterDark === "dark", afterDark);

  await b.evaluate(`document.querySelector('[data-action="toggle-theme"]').click()`);
  await sleep(300);
  const afterLight = await b.evaluate(`document.documentElement.getAttribute("data-theme")`);
  check("achievements.html: ライトモードに戻る", afterLight === "light", afterLight);

  /* ------------------------------------------------------------
     6. エラーなし
     ------------------------------------------------------------ */
  console.log("\n=== 6. エラーなし ===");
  check("achievements.html: テスト中に例外なし", b.state.exceptions.length === 0, b.state.exceptions.join(" | "));
  check("achievements.html: テスト中にコンソールエラーなし", b.state.consoleErrors.length === 0, b.state.consoleErrors.join(" | "));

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
