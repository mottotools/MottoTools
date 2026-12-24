/* ============================================================
   MottoTools Phase 3 ナビゲーション・ポイント共有 ブラウザテスト
   - 各ページ間のナビゲーションリンク
   - ポイント残高表示の共有
   - 購入情報の共有（ショップ→インベントリ）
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
     1. games.html から各ページへのナビゲーション
     ------------------------------------------------------------ */
  console.log("\n=== 1. games.html ナビゲーション ===");
  await b.navigate("games.html");
  await b.waitFor(`document.getElementById("games-grid") !== null`);
  await sleep(500);

  // ショップリンクをクリック
  await b.evaluate(`document.querySelector('a[href*="shop.html"]').click()`);
  await sleep(500);
  const shopUrl = await b.evaluate(`location.href`);
  check("nav: games.html → shop.html", shopUrl.includes("shop.html"), shopUrl);

  // インベントリリンクをクリック
  await b.evaluate(`document.querySelector('a[href*="inventory.html"]').click()`);
  await sleep(500);
  const invUrl = await b.evaluate(`location.href`);
  check("nav: shop.html → inventory.html", invUrl.includes("inventory.html"), invUrl);

  // 実績リンクをクリック
  await b.evaluate(`document.querySelector('a[href*="achievements.html"]').click()`);
  await sleep(500);
  const achUrl = await b.evaluate(`location.href`);
  check("nav: inventory.html → achievements.html", achUrl.includes("achievements.html"), achUrl);

  // ミッションリンクをクリック
  await b.evaluate(`document.querySelector('a[href*="missions.html"]').click()`);
  await sleep(500);
  const misUrl = await b.evaluate(`location.href`);
  check("nav: achievements.html → missions.html", misUrl.includes("missions.html"), misUrl);

  // ゲームセンターリンクをクリック
  await b.evaluate(`document.querySelector('a[href*="games.html"]').click()`);
  await sleep(500);
  const gameUrl = await b.evaluate(`location.href`);
  check("nav: missions.html → games.html", gameUrl.includes("games.html"), gameUrl);

  /* ------------------------------------------------------------
     2. ポイント表示の共有
     ------------------------------------------------------------ */
  console.log("\n=== 2. ポイント表示の共有 ===");
  await b.navigate("shop.html");
  await b.waitFor(`document.getElementById("shop-grid") !== null`);
  await sleep(500);

  const shopPoints = await b.evaluate(`document.getElementById("header-points-value")?.textContent || ""`);
  check("points: shop.html でポイント表示が存在", shopPoints.length > 0, shopPoints);

  await b.navigate("inventory.html");
  await b.waitFor(`document.getElementById("inv-grid") !== null`);
  await sleep(500);

  const invPoints = await b.evaluate(`document.getElementById("header-points-value")?.textContent || ""`);
  check("points: inventory.html でポイント表示が存在", invPoints.length > 0, invPoints);

  await b.navigate("achievements.html");
  await b.waitFor(`document.getElementById("ach-grid") !== null`);
  await sleep(500);

  const achPoints = await b.evaluate(`document.getElementById("header-points-value")?.textContent || ""`);
  check("points: achievements.html でポイント表示が存在", achPoints.length > 0, achPoints);

  await b.navigate("missions.html");
  await b.waitFor(`document.getElementById("mis-grid") !== null`);
  await sleep(500);

  const misPoints = await b.evaluate(`document.getElementById("header-points-value")?.textContent || ""`);
  check("points: missions.html でポイント表示が存在", misPoints.length > 0, misPoints);

  await b.navigate("games.html");
  await b.waitFor(`document.getElementById("games-grid") !== null`);
  await sleep(500);

  const gamePoints = await b.evaluate(`document.getElementById("header-points-value")?.textContent || ""`);
  check("points: games.html でポイント表示が存在", gamePoints.length > 0, gamePoints);

  /* ------------------------------------------------------------
     3. 購入情報の共有（ショップ→インベントリ）
     ------------------------------------------------------------ */
  console.log("\n=== 3. 購入情報の共有 ===");
  // localStorage をクリアして初期状態に戻す
  await b.evaluate(`localStorage.clear()`);
  await b.navigate("shop.html");
  await b.waitFor(`document.getElementById("shop-grid") !== null`);
  await sleep(500);

  // 無料アイテム（クラシックスキン）の購入ボタンを探す
  const freeBtn = await b.evaluate(`
    const btns = Array.from(document.querySelectorAll(".btn--buy"));
    const freeBtn = btns.find(b => b.textContent.includes("受け取る"));
    freeBtn ? freeBtn.getAttribute("data-item-id") : null;
  `);
  check("purchase: 無料アイテムの購入ボタンが存在", freeBtn !== null, freeBtn);

  // 購入ボタンをクリック → モーダルが開く
  if (freeBtn) {
    await b.evaluate(`document.querySelector('.btn--buy[data-item-id="${freeBtn}"]').click()`);
    await sleep(300);

    // モーダルの確定ボタンをクリック
    await b.evaluate(`document.getElementById("shop-modal-confirm").click()`);
    await sleep(500);

    const modalHidden = await b.evaluate(`document.getElementById("shop-modal-overlay").style.display !== "flex"`);
    check("purchase: 購入後にモーダルが閉じる", modalHidden);
  }

  // インベントリに遷移してアイテムが表示されるか確認
  await b.navigate("inventory.html");
  await b.waitFor(`document.getElementById("inv-grid") !== null`);
  await sleep(500);

  const invCardCount = await b.evaluate(`document.querySelectorAll(".inv-item-card").length`);
  check("purchase: インベントリにアイテムが 1 つ以上表示される", invCardCount >= 1, `count=${invCardCount}`);

  /* ------------------------------------------------------------
     4. エラーなし
     ------------------------------------------------------------ */
  console.log("\n=== 4. エラーなし ===");
  check("navpoints: テスト中に例外なし", b.state.exceptions.length === 0, b.state.exceptions.join(" | "));
  check("navpoints: テスト中にコンソールエラーなし", b.state.consoleErrors.length === 0, b.state.consoleErrors.join(" | "));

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
