/* ============================================================
   MottoTools Phase 2 ゲームセンター ブラウザテスト
   - games.html の表示確認
   - ゲームカードのレンダリング
   - プレイボタンの動作
   - テーマ切替（ライト/ダーク）の動作
   - 共通ゲームシステム初期化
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

  /* ------------------------------------------------------------
     1. games.html の読み込み
     ------------------------------------------------------------ */
  console.log("\n=== 1. games.html 読み込み ===");
  await b.navigate("games.html");
  await b.waitFor(`document.getElementById("games-grid") !== null`);
  await sleep(500);

  const pageTitle = await b.evaluate(`document.title`);
  check("games.html: タイトルがゲームセンター", pageTitle.includes("ゲームセンター"), pageTitle);

  const gridExists = await b.evaluate(`document.getElementById("games-grid") !== null`);
  check("games.html: ゲームグリッド要素が存在", gridExists);

  const noErrors = b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0;
  check("games.html: 読み込み時に例外/コンソールエラーなし", noErrors,
    b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  /* ------------------------------------------------------------
     2. ゲームカードの表示
     ------------------------------------------------------------ */
  console.log("\n=== 2. ゲームカード表示 ===");
  const cardCount = await b.evaluate(`document.querySelectorAll(".game-card").length`);
  check("games.html: ゲームカードが 1 枚以上表示される", cardCount >= 1, `cardCount=${cardCount}`);

  const snakeCard = await b.evaluate(`document.querySelector('.game-card') !== null`);
  check("games.html: ヘビゲームカードが表示される", snakeCard);

  const cardTitle = await b.evaluate(`document.querySelector(".game-card__title")?.textContent || ""`);
  check("games.html: カードタイトルに 'ヘビゲーム' が含まれる", cardTitle.includes("ヘビゲーム"), cardTitle);

  const cardGenre = await b.evaluate(`document.querySelector(".game-badge")?.textContent || ""`);
  check("games.html: ジャンルバッジが表示される", cardGenre.includes("アクション"), cardGenre);

  const cardDifficulty = await b.evaluate(`document.querySelector(".game-badge--difficulty")?.textContent || ""`);
  check("games.html: 難易度バッジが表示される", cardDifficulty.includes("初級"), cardDifficulty);

  const playBtn = await b.evaluate(`document.querySelector(".btn--play") !== null`);
  check("games.html: プレイボタンが表示される", playBtn);

  const pointsBadge = await b.evaluate(`document.querySelector(".game-card__points")?.textContent || ""`);
  check("games.html: ポイントバッジが表示される", pointsBadge.includes("10pt"), pointsBadge);

  /* ------------------------------------------------------------
     3. テーマ切替（ライト/ダーク）
     ------------------------------------------------------------ */
  console.log("\n=== 3. テーマ切替 ===");
  const themeToggle = await b.evaluate(`document.querySelector('[data-action="toggle-theme"]') !== null`);
  check("games.html: テーマ切替ボタンが存在", themeToggle);

  await b.evaluate(`document.querySelector('[data-action="toggle-theme"]').click()`);
  await sleep(300);
  const afterDark = await b.evaluate(`document.documentElement.getAttribute("data-theme")`);
  check("games.html: ダークモードに切替わる", afterDark === "dark", afterDark);

  await b.evaluate(`document.querySelector('[data-action="toggle-theme"]').click()`);
  await sleep(300);
  const afterLight = await b.evaluate(`document.documentElement.getAttribute("data-theme")`);
  check("games.html: ライトモードに戻る", afterLight === "light", afterLight);

  /* ------------------------------------------------------------
     4. 共通ゲームシステム初期化
     ------------------------------------------------------------ */
  console.log("\n=== 4. 共通ゲームシステム初期化 ===");
  const gameSysLoaded = await b.evaluate(`typeof MottoGame !== "undefined"`);
  check("games.html: MottoGame が読み込まれている", gameSysLoaded);

  const points = await b.evaluate(`MottoGame.getPoints().total`);
  check("games.html: ポイント初期値は 0", points === 0, `points=${points}`);

  /* ------------------------------------------------------------
     5. プレイボタン動作（プレイ回数記録・遷移）
     ------------------------------------------------------------ */
  console.log("\n=== 5. プレイボタン動作 ===");
  // プレイボタンクリック → ページ遷移するため、クリック直後の状態を確認
  // 遷移先は tools/snake-game.html なので、URLが変わるかをチェック
  const beforeUrl = await b.evaluate(`location.href`);
  check("games.html: プレイ前のURL", beforeUrl.includes("games.html"), beforeUrl);

  // プレイボタンクリック（遷移するため、例外が発生しないかのみ確認）
  const clickResult = await b.evaluate(`(() => {
    try {
      document.querySelector(".btn--play").click();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  })()`);
  check("games.html: プレイボタンクリックで例外なし", clickResult.ok, clickResult.error);

  /* ------------------------------------------------------------
     6. ナビゲーションリンク
     ------------------------------------------------------------ */
  console.log("\n=== 6. ナビゲーションリンク ===");
  const homeLink = await b.evaluate(`document.querySelector('a[href*="index.html"]') !== null`);
  check("games.html: ホームリンクが存在", homeLink);

  const toolsLink = await b.evaluate(`document.querySelector('a[href*="tools.html"]') !== null`);
  check("games.html: ツール一覧リンクが存在", toolsLink);

  /* ------------------------------------------------------------
     7. エラーなし
     ------------------------------------------------------------ */
  console.log("\n=== 7. エラーなし ===");
  check("games.html: テスト中に例外なし", b.state.exceptions.length === 0, b.state.exceptions.join(" | "));
  check("games.html: テスト中にコンソールエラーなし", b.state.consoleErrors.length === 0, b.state.consoleErrors.join(" | "));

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
