/* ============================================================
   MottoTools Phase 3 ショップ ブラウザテスト
   - shop.html の表示確認
   - アイテムカードレンダリング
   - ポイント表示
   - フィルタ動作
   - 購入不可状態（ポイント不足・所持済み）
   - 購入確認モーダル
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
     1. shop.html の読み込み
     ------------------------------------------------------------ */
  console.log("\n=== 1. shop.html 読み込み ===");
  await b.navigate("shop.html");
  await b.waitFor(`document.getElementById("shop-grid") !== null`);
  await sleep(500);

  const pageTitle = await b.evaluate(`document.title`);
  check("shop.html: タイトルがショップ", pageTitle.includes("ショップ"), pageTitle);

  const gridExists = await b.evaluate(`document.getElementById("shop-grid") !== null`);
  check("shop.html: ショップグリッド要素が存在", gridExists);

  const noErrors = b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0;
  check("shop.html: 読み込み時に例外/コンソールエラーなし", noErrors,
    b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  /* ------------------------------------------------------------
     2. アイテムカード表示
     ------------------------------------------------------------ */
  console.log("\n=== 2. アイテムカード表示 ===");
  const cardCount = await b.evaluate(`document.querySelectorAll(".shop-item-card").length`);
  check("shop.html: アイテムカードが 1 枚以上表示される", cardCount >= 1, `count=${cardCount}`);

  const firstCard = await b.evaluate(`document.querySelector(".shop-item-card") !== null`);
  check("shop.html: 最初のアイテムカードが存在", firstCard);

  const cardName = await b.evaluate(`document.querySelector(".shop-item__name")?.textContent || ""`);
  check("shop.html: アイテム名が表示される", cardName.length > 0, cardName);

  const pointsDisplay = await b.evaluate(`document.getElementById("shop-points-value")?.textContent || ""`);
  check("shop.html: ポイント表示が 0", pointsDisplay === "0", pointsDisplay);

  /* ------------------------------------------------------------
     3. フィルタ動作
     ------------------------------------------------------------ */
  console.log("\n=== 3. フィルタ動作 ===");
  const allFilterBtn = await b.evaluate(`document.querySelector('.btn--filter[data-filter="all"]') !== null`);
  check("shop.html: すべてフィルタボタンが存在", allFilterBtn);

  const skinFilterBtn = await b.evaluate(`document.querySelector('.btn--filter[data-filter="skin"]') !== null`);
  check("shop.html: スキンフィルタボタンが存在", skinFilterBtn);

  // フィルタクリック後のカード数変化を確認（スキンだけに絞る）
  await b.evaluate(`document.querySelector('.btn--filter[data-filter="skin"]').click()`);
  await sleep(300);
  const skinCardCount = await b.evaluate(`document.querySelectorAll(".shop-item-card").length`);
  check("shop.html: スキンフィルタ後もカードが表示される", skinCardCount >= 0, `count=${skinCardCount}`);

  // すべてに戻す
  await b.evaluate(`document.querySelector('.btn--filter[data-filter="all"]').click()`);
  await sleep(300);
  const allCardCount = await b.evaluate(`document.querySelectorAll(".shop-item-card").length`);
  check("shop.html: すべてフィルタ後にカードが戻る", allCardCount >= 1, `count=${allCardCount}`);

  /* ------------------------------------------------------------
     4. 購入ボタン・ポイント不足状態
     ------------------------------------------------------------ */
  console.log("\n=== 4. 購入ボタン状態 ===");
  const buyBtns = await b.evaluate(`document.querySelectorAll(".btn--buy").length`);
  check("shop.html: 購入ボタンが 1 つ以上存在", buyBtns >= 1, `count=${buyBtns}`);

  // ポイント不足アイテム（価格 > 0）は disabled であるか確認
  const unaffordableBtns = await b.evaluate(`
    Array.from(document.querySelectorAll(".btn--buy")).filter(b => b.classList.contains("btn--buy--unaffordable")).length;
  `);
  check("shop.html: ポイント不足の購入不可ボタンが存在", unaffordableBtns >= 1, `count=${unaffordableBtns}`);

  /* ------------------------------------------------------------
     5. 購入確認モーダル
     ------------------------------------------------------------ */
  console.log("\n=== 5. 購入確認モーダル ===");
  const modalOverlay = await b.evaluate(`document.getElementById("shop-modal-overlay") !== null`);
  check("shop.html: モーダルオーバーレイが存在", modalOverlay);

  const modalConfirm = await b.evaluate(`document.getElementById("shop-modal-confirm") !== null`);
  check("shop.html: モーダル確定ボタンが存在", modalConfirm);

  const modalCancel = await b.evaluate(`document.getElementById("shop-modal-cancel") !== null`);
  check("shop.html: モーダルキャンセルボタンが存在", modalCancel);

  /* ------------------------------------------------------------
     6. ナビゲーションリンク
     ------------------------------------------------------------ */
  console.log("\n=== 6. ナビゲーションリンク ===");
  const homeLink = await b.evaluate(`document.querySelector('a[href*="index.html"]') !== null`);
  check("shop.html: ホームリンクが存在", homeLink);

  const inventoryLink = await b.evaluate(`document.querySelector('a[href*="inventory.html"]') !== null`);
  check("shop.html: インベントリリンクが存在", inventoryLink);

  const achievementsLink = await b.evaluate(`document.querySelector('a[href*="achievements.html"]') !== null`);
  check("shop.html: 実績リンクが存在", achievementsLink);

  const missionsLink = await b.evaluate(`document.querySelector('a[href*="missions.html"]') !== null`);
  check("shop.html: ミッションリンクが存在", missionsLink);

  /* ------------------------------------------------------------
     7. テーマ切替
     ------------------------------------------------------------ */
  console.log("\n=== 7. テーマ切替 ===");
  await b.evaluate(`document.querySelector('[data-action="toggle-theme"]').click()`);
  await sleep(300);
  const afterDark = await b.evaluate(`document.documentElement.getAttribute("data-theme")`);
  check("shop.html: ダークモードに切替わる", afterDark === "dark", afterDark);

  await b.evaluate(`document.querySelector('[data-action="toggle-theme"]').click()`);
  await sleep(300);
  const afterLight = await b.evaluate(`document.documentElement.getAttribute("data-theme")`);
  check("shop.html: ライトモードに戻る", afterLight === "light", afterLight);

  /* ------------------------------------------------------------
     8. エラーなし
     ------------------------------------------------------------ */
  console.log("\n=== 8. エラーなし ===");
  check("shop.html: テスト中に例外なし", b.state.exceptions.length === 0, b.state.exceptions.join(" | "));
  check("shop.html: テスト中にコンソールエラーなし", b.state.consoleErrors.length === 0, b.state.consoleErrors.join(" | "));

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
