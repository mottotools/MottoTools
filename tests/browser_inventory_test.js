/* ============================================================
   MottoTools Phase 3 インベントリ ブラウザテスト
   - inventory.html の表示確認
   - 所持アイテム一覧
   - カテゴリフィルタ
   - アイテムなし状態の表示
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
     1. inventory.html の読み込み
     ------------------------------------------------------------ */
  console.log("\n=== 1. inventory.html 読み込み ===");
  await b.navigate("inventory.html");
  await b.waitFor(`document.getElementById("inv-grid") !== null`);
  await sleep(500);

  const pageTitle = await b.evaluate(`document.title`);
  check("inventory.html: タイトルがインベントリ", pageTitle.includes("インベントリ"), pageTitle);

  const gridExists = await b.evaluate(`document.getElementById("inv-grid") !== null`);
  check("inventory.html: インベントリーグリッド要素が存在", gridExists);

  const noErrors = b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0;
  check("inventory.html: 読み込み時に例外/コンソールエラーなし", noErrors,
    b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  /* ------------------------------------------------------------
     2. アイテムなし状態の表示
     ------------------------------------------------------------ */
  console.log("\n=== 2. アイテムなし状態 ===");
  const emptyMsg = await b.evaluate(`
    const empty = document.querySelector(".inv-empty");
    empty ? empty.textContent.includes("アイテムはありません") : false;
  `);
  check("inventory.html: 初期状態でアイテムなしメッセージが表示される", emptyMsg);

  const countDisplay = await b.evaluate(`document.getElementById("inv-item-count")?.textContent || ""`);
  check("inventory.html: アイテム数表示が 0", countDisplay === "アイテム数: 0", countDisplay);

  /* ------------------------------------------------------------
     3. フィルタボタン
     ------------------------------------------------------------ */
  console.log("\n=== 3. フィルタボタン ===");
  const allFilter = await b.evaluate(`document.querySelector('.btn--filter[data-filter="all"]') !== null`);
  check("inventory.html: すべてフィルタボタンが存在", allFilter);

  const skinFilter = await b.evaluate(`document.querySelector('.btn--filter[data-filter="skin"]') !== null`);
  check("inventory.html: スキンフィルタボタンが存在", skinFilter);

  const itemFilter = await b.evaluate(`document.querySelector('.btn--filter[data-filter="item"]') !== null`);
  check("inventory.html: アイテムフィルタボタンが存在", itemFilter);

  /* ------------------------------------------------------------
     4. ナビゲーションリンク
     ------------------------------------------------------------ */
  console.log("\n=== 4. ナビゲーションリンク ===");
  const shopLink = await b.evaluate(`document.querySelector('a[href*="shop.html"]') !== null`);
  check("inventory.html: ショップリンクが存在", shopLink);

  const gameLink = await b.evaluate(`document.querySelector('a[href*="games.html"]') !== null`);
  check("inventory.html: ゲームセンターリンクが存在", gameLink);

  /* ------------------------------------------------------------
     5. テーマ切替
     ------------------------------------------------------------ */
  console.log("\n=== 5. テーマ切替 ===");
  await b.evaluate(`document.querySelector('[data-action="toggle-theme"]').click()`);
  await sleep(300);
  const afterDark = await b.evaluate(`document.documentElement.getAttribute("data-theme")`);
  check("inventory.html: ダークモードに切替わる", afterDark === "dark", afterDark);

  await b.evaluate(`document.querySelector('[data-action="toggle-theme"]').click()`);
  await sleep(300);
  const afterLight = await b.evaluate(`document.documentElement.getAttribute("data-theme")`);
  check("inventory.html: ライトモードに戻る", afterLight === "light", afterLight);

  /* ------------------------------------------------------------
     6. エラーなし
     ------------------------------------------------------------ */
  console.log("\n=== 6. エラーなし ===");
  check("inventory.html: テスト中に例外なし", b.state.exceptions.length === 0, b.state.exceptions.join(" | "));
  check("inventory.html: テスト中にコンソールエラーなし", b.state.consoleErrors.length === 0, b.state.consoleErrors.join(" | "));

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
