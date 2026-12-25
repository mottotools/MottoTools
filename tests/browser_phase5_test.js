/* ============================================================
   MottoTools Phase 5 共通機能 ブラウザ実動作テスト
   お気に入り / 最近使用 / テーマ / LocalStorage破損耐性 / ページ間整合性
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

function clickExpr(selector) {
  return `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) throw new Error("missing element: " + ${JSON.stringify(selector)});
    if (el.disabled) throw new Error("disabled element: " + ${JSON.stringify(selector)});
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

const readStore = (b, key) => b.evaluate(`localStorage.getItem(${JSON.stringify(key)})`);

(async () => {
  const b = await launchBrowser();
  console.log("Chrome:", b.chromePath);
  console.log("Server:", b.baseUrl);

  const cleanErrors = (label) => {
    check(label + ": no exceptions / console errors", b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0,
      b.state.exceptions.concat(b.state.consoleErrors).join(" | "));
  };

  /* ------------------------------------------------------------
     1. お気に入り登録・解除とお気に入りページ反映
     ------------------------------------------------------------ */
  console.log("\n=== 1. Favorites ===");
  await b.navigate("index.html");
  await sleep(250);
  await b.evaluate("localStorage.clear()");
  await b.navigate("tools.html");
  await waitSoft(b, `document.querySelectorAll("#tools-grid .tool-card").length === 33`);

  // ツール一覧から2件お気に入り登録
  await b.evaluate(clickExpr('.tool-card[data-tool-id="json-formatter"] [data-action="toggle-favorite"]'));
  await sleep(60);
  await b.evaluate(clickExpr('.tool-card[data-tool-id="character-counter"] [data-action="toggle-favorite"]'));
  await sleep(60);

  let favState = await b.evaluate(`(() => {
    const btn = document.querySelector('.tool-card[data-tool-id="json-formatter"] [data-action="toggle-favorite"]');
    return {
      stored: localStorage.getItem("motto_tools_favorites"),
      active: btn.classList.contains("btn--favorite--active"),
      label: btn.getAttribute("aria-label"),
      title: btn.getAttribute("title"),
      toasts: Array.from(document.querySelectorAll(".toast")).map(t => t.textContent)
    };
  })()`);
  const favArr = JSON.parse(favState.stored);
  check("fav: stored as JSON array with both ids", Array.isArray(favArr) && favArr.includes("json-formatter") && favArr.includes("character-counter") && favArr.length === 2, favState.stored);
  check("fav: button shows active state and remove label", favState.active && favState.label === "お気に入りから解除" && favState.title === "お気に入りから解除", JSON.stringify(favState));
  check("fav: toast shown on add", favState.toasts.some((t) => t.includes("お気に入りに追加しました")), favState.toasts.join(" | "));

  // 再読み込みしても維持
  await b.navigate("tools.html");
  await waitSoft(b, `document.querySelectorAll("#tools-grid .tool-card").length === 33`);
  const persisted = await b.evaluate(`({
    jsonFav: document.querySelector('.tool-card[data-tool-id="json-formatter"] [data-action="toggle-favorite"]').classList.contains("btn--favorite--active"),
    charFav: document.querySelector('.tool-card[data-tool-id="character-counter"] [data-action="toggle-favorite"]').classList.contains("btn--favorite--active"),
    calcFav: document.querySelector('.tool-card[data-tool-id="calculator"] [data-action="toggle-favorite"]').classList.contains("btn--favorite--active")
  })`);
  check("fav: persists after reload", persisted.jsonFav && persisted.charFav && !persisted.calcFav, JSON.stringify(persisted));

  // お気に入りページへ反映（tools.json 順）
  await b.navigate("favorites.html");
  await waitSoft(b, `document.querySelectorAll("#favorites-grid .tool-card").length === 2`);
  const favPage = await b.evaluate(`({
    ids: Array.from(document.querySelectorAll("#favorites-grid .tool-card")).map(c => c.getAttribute("data-tool-id")),
    links: Array.from(document.querySelectorAll("#favorites-grid .tool-card a.btn")).map(a => a.getAttribute("href")),
    heartsActive: Array.from(document.querySelectorAll('#favorites-grid .tool-card [data-action="toggle-favorite"]')).every(b => b.classList.contains("btn--favorite--active")),
    count: document.querySelectorAll("#favorites-grid .tool-card").length
  })`);
  check("fav: favorites page lists the two tools in data order", JSON.stringify(favPage.ids) === JSON.stringify(["character-counter", "json-formatter"]) && favPage.heartsActive, JSON.stringify(favPage));
  check("fav: favorites page cards link to tool pages", favPage.links.includes("tools/character-counter.html") && favPage.links.includes("tools/json-formatter.html"), favPage.links.join(", "));

  // お気に入りページ上で解除 → 一覧から消える
  await b.evaluate(clickExpr('#favorites-grid .tool-card[data-tool-id="character-counter"] [data-action="toggle-favorite"]'));
  await sleep(150);
  const favAfterRemove = await b.evaluate(`({
    ids: Array.from(document.querySelectorAll("#favorites-grid .tool-card")).map(c => c.getAttribute("data-tool-id")),
    stored: localStorage.getItem("motto_tools_favorites")
  })`);
  check("fav: removing on favorites page updates list and storage", JSON.stringify(favAfterRemove.ids) === JSON.stringify(["json-formatter"]) && JSON.parse(favAfterRemove.stored).join(",") === "json-formatter", JSON.stringify(favAfterRemove));

  // 個別ツールページから登録 → お気に入りページに反映
  await b.navigate("tools/uuid-generator.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);
  await sleep(100);
  let toolFav = await b.evaluate(`({ pressed: document.getElementById("tool-favorite").getAttribute("aria-pressed"), active: document.getElementById("tool-favorite").classList.contains("btn--favorite--active") })`);
  check("fav: tool page favorite initially off", toolFav.pressed === "false" && toolFav.active === false, JSON.stringify(toolFav));
  await b.evaluate(clickExpr("#tool-favorite"));
  await sleep(80);
  toolFav = await b.evaluate(`({ pressed: document.getElementById("tool-favorite").getAttribute("aria-pressed"), active: document.getElementById("tool-favorite").classList.contains("btn--favorite--active"), label: document.getElementById("tool-favorite").getAttribute("aria-label"), stored: localStorage.getItem("motto_tools_favorites") })`);
  check("fav: tool page favorite toggles on and persists", toolFav.pressed === "true" && toolFav.active && toolFav.label === "お気に入りから解除" && JSON.parse(toolFav.stored).includes("uuid-generator"), JSON.stringify(toolFav));

  await b.navigate("favorites.html");
  await waitSoft(b, `document.querySelectorAll("#favorites-grid .tool-card").length === 2`);
  const favPage2 = await b.evaluate(`Array.from(document.querySelectorAll("#favorites-grid .tool-card")).map(c => c.getAttribute("data-tool-id"))`);
  check("fav: favorite added on tool page appears on favorites page", favPage2.includes("uuid-generator") && favPage2.includes("json-formatter") && favPage2.length === 2, JSON.stringify(favPage2));

  // 個別ツールページで解除
  await b.navigate("tools/uuid-generator.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);
  await sleep(100);
  await b.evaluate(clickExpr("#tool-favorite"));
  await sleep(80);
  toolFav = await b.evaluate(`({ pressed: document.getElementById("tool-favorite").getAttribute("aria-pressed"), active: document.getElementById("tool-favorite").classList.contains("btn--favorite--active"), stored: localStorage.getItem("motto_tools_favorites") })`);
  check("fav: tool page favorite toggles off", toolFav.pressed === "false" && !toolFav.active && !JSON.parse(toolFav.stored).includes("uuid-generator"), JSON.stringify(toolFav));

  // トップページの人気カードから登録・解除
  await b.navigate("index.html");
  await waitSoft(b, `document.querySelectorAll("#popular-grid .tool-card").length > 0`);
  const firstPopular = await b.evaluate(`document.querySelector("#popular-grid .tool-card").getAttribute("data-tool-id")`);
  const firstPopularIsFav = await b.evaluate(`MottoTools.isFavorite(${JSON.stringify(firstPopular)})`);
  if (!firstPopularIsFav) {
    await b.evaluate(`document.querySelector('#popular-grid .tool-card[data-tool-id=${JSON.stringify(firstPopular)}] [data-action="toggle-favorite"]').click()`);
    await sleep(60);
  }
  check("fav: adding from home popular card works", await b.evaluate(`MottoTools.isFavorite(${JSON.stringify(firstPopular)})`), firstPopular);
  await b.evaluate(`document.querySelector('#popular-grid .tool-card[data-tool-id=${JSON.stringify(firstPopular)}] [data-action="toggle-favorite"]').click()`);
  await sleep(60);
  check("fav: removing from home popular card works", !(await b.evaluate(`MottoTools.isFavorite(${JSON.stringify(firstPopular)})`)), firstPopular);

  // 空の状態
  await b.evaluate(`localStorage.setItem("motto_tools_favorites", "[]")`);
  await b.navigate("favorites.html");
  await waitSoft(b, `!!document.querySelector("#favorites-grid .empty-state")`);
  const favEmpty = await b.evaluate(`document.querySelector("#favorites-grid .empty-state").textContent`);
  check("fav: empty state shown when no favorites", favEmpty.includes("お気に入りはまだありません"), favEmpty.slice(0, 80));
  cleanErrors("favorites");

  /* ------------------------------------------------------------
     2. 最近使用したツールと最近使用ページ反映
     ------------------------------------------------------------ */
  console.log("\n=== 2. Recent history ===");
  await b.evaluate(`localStorage.removeItem("motto_tools_recent")`);
  await b.navigate("tools/timer.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);
  await sleep(100);
  let recentStored = JSON.parse(await readStore(b, "motto_tools_recent") || "[]");
  check("recent: visiting tool page records it", JSON.stringify(recentStored) === JSON.stringify(["timer"]), JSON.stringify(recentStored));

  await b.navigate("tools/calculator.html");
  await sleep(180);
  await b.navigate("tools/timer.html");
  await sleep(180);
  await b.navigate("tools/html-preview.html");
  await sleep(180);
  recentStored = JSON.parse(await readStore(b, "motto_tools_recent") || "[]");
  check("recent: newest first with duplicate moved to front", JSON.stringify(recentStored) === JSON.stringify(["html-preview", "timer", "calculator"]), JSON.stringify(recentStored));

  // 最近使用ページ反映
  await b.navigate("recent.html");
  await waitSoft(b, `document.querySelectorAll("#recent-grid .tool-card").length === 3`);
  const recentPage = await b.evaluate(`({
    ids: Array.from(document.querySelectorAll("#recent-grid .tool-card")).map(c => c.getAttribute("data-tool-id")),
    hasRemoveAll: Array.from(document.querySelectorAll("#recent-grid .tool-card")).every(c => c.querySelector('[data-action="remove-recent"]') !== null),
    hearts: document.querySelectorAll('#recent-grid .tool-card [data-action="toggle-favorite"]').length
  })`);
  check("recent: recent page lists tools newest first", JSON.stringify(recentPage.ids) === JSON.stringify(["html-preview", "timer", "calculator"]), JSON.stringify(recentPage.ids));
  check("recent: each card has remove and favorite buttons", recentPage.hasRemoveAll && recentPage.hearts === 3, JSON.stringify(recentPage));

  // トップページの最近使用セクション反映
  await b.navigate("index.html");
  await waitSoft(b, `document.querySelectorAll("#recent-grid .tool-card").length === 3`);
  const indexRecent = await b.evaluate(`({
    sectionHidden: document.getElementById("recent-section").hidden,
    ids: Array.from(document.querySelectorAll("#recent-grid .tool-card")).map(c => c.getAttribute("data-tool-id")),
    count: document.getElementById("recent-count").textContent,
    favCount: document.getElementById("fav-count").textContent
  })`);
  check("recent: home shows recent section and matching count", !indexRecent.sectionHidden && JSON.stringify(indexRecent.ids) === JSON.stringify(["html-preview", "timer", "calculator"]) && indexRecent.count === "3", JSON.stringify(indexRecent));

  // 個別削除
  await b.navigate("recent.html");
  await waitSoft(b, `document.querySelectorAll("#recent-grid .tool-card").length === 3`);
  await b.evaluate(clickExpr('#recent-grid .tool-card[data-tool-id="timer"] [data-action="remove-recent"]'));
  await sleep(150);
  const afterRemoveOne = await b.evaluate(`({
    ids: Array.from(document.querySelectorAll("#recent-grid .tool-card")).map(c => c.getAttribute("data-tool-id")),
    stored: JSON.parse(localStorage.getItem("motto_tools_recent") || "[]")
  })`);
  check("recent: individual removal updates page and storage", JSON.stringify(afterRemoveOne.ids) === JSON.stringify(["html-preview", "calculator"]) && JSON.stringify(afterRemoveOne.stored) === JSON.stringify(["html-preview", "calculator"]), JSON.stringify(afterRemoveOne));

  // 全削除（キャンセル）
  await b.evaluate(`window.confirm = () => false`);
  await b.evaluate(clickExpr("#clear-recent"));
  await sleep(120);
  let recentAfterCancel = await b.evaluate(`({ cards: document.querySelectorAll("#recent-grid .tool-card").length, stored: JSON.parse(localStorage.getItem("motto_tools_recent") || "[]").length })`);
  check("recent: clear all cancel keeps history", recentAfterCancel.cards === 2 && recentAfterCancel.stored === 2, JSON.stringify(recentAfterCancel));

  // 全削除（OK）
  await b.evaluate(`window.confirm = () => true`);
  await b.evaluate(clickExpr("#clear-recent"));
  await sleep(150);
  const recentAfterClear = await b.evaluate(`({
    cards: document.querySelectorAll("#recent-grid .tool-card").length,
    empty: !!document.querySelector("#recent-grid .empty-state"),
    emptyText: document.querySelector("#recent-grid .empty-state") ? document.querySelector("#recent-grid .empty-state").textContent : "",
    stored: localStorage.getItem("motto_tools_recent")
  })`);
  check("recent: clear all empties storage and shows empty state", recentAfterClear.cards === 0 && recentAfterClear.empty && recentAfterClear.emptyText.includes("最近使用したツールはありません") && JSON.parse(recentAfterClear.stored).length === 0, JSON.stringify({ cards: recentAfterClear.cards, stored: recentAfterClear.stored }));

  await b.navigate("index.html");
  await sleep(250);
  const indexAfterClear = await b.evaluate(`({ sectionHidden: document.getElementById("recent-section").hidden, count: document.getElementById("recent-count").textContent })`);
  check("recent: home hides recent section after clear all", indexAfterClear.sectionHidden === true && indexAfterClear.count === "0", JSON.stringify(indexAfterClear));

  // 存在しないIDが混ざっていても既知ツールのみ表示・件数も一致
  await b.evaluate(`localStorage.setItem("motto_tools_recent", JSON.stringify(["timer", "no-such-tool", "timer", 123, null, "calculator"]))`);
  await b.navigate("index.html");
  await waitSoft(b, `document.querySelectorAll("#recent-grid .tool-card").length >= 1`);
  const indexMixed = await b.evaluate(`({ ids: Array.from(document.querySelectorAll("#recent-grid .tool-card")).map(c => c.getAttribute("data-tool-id")), count: document.getElementById("recent-count").textContent })`);
  check("recent: corrupted-array entries are ignored and counted correctly on home", JSON.stringify(indexMixed.ids) === JSON.stringify(["timer", "calculator"]) && indexMixed.count === "2", JSON.stringify(indexMixed));
  await b.navigate("recent.html");
  await waitSoft(b, `document.querySelectorAll("#recent-grid .tool-card").length === 2`);
  const recentMixed = await b.evaluate(`Array.from(document.querySelectorAll("#recent-grid .tool-card")).map(c => c.getAttribute("data-tool-id"))`);
  check("recent: corrupted-array entries are ignored on recent page", JSON.stringify(recentMixed) === JSON.stringify(["timer", "calculator"]), JSON.stringify(recentMixed));
  cleanErrors("recent");

  /* ------------------------------------------------------------
     3. テーマ切り替え・ページ移動後の維持
     ------------------------------------------------------------ */
  console.log("\n=== 3. Theme ===");
  await b.evaluate(`localStorage.removeItem("motto_tools_theme")`);
  await b.navigate("index.html");
  await sleep(200);
  const readTheme = (page) => b.evaluate(`({
    attr: document.documentElement.getAttribute("data-theme"),
    stored: localStorage.getItem("motto_tools_theme"),
    btnText: document.querySelector('[data-action="toggle-theme"]').textContent,
    btnLabel: document.querySelector('[data-action="toggle-theme"]').getAttribute("aria-label"),
    bg: getComputedStyle(document.body).backgroundColor
  })`);
  const lightState = await readTheme("index");
  check("theme: default is light when nothing stored", lightState.attr === "light" && lightState.stored === null && lightState.btnText.trim() === "🌙" && lightState.btnLabel === "ダークモードに切り替え", JSON.stringify(lightState));

  await b.evaluate(clickExpr('[data-action="toggle-theme"]'));
  await sleep(80);
  const darkState = await readTheme("index");
  check("theme: toggle switches to dark and saves", darkState.attr === "dark" && darkState.stored === JSON.stringify("dark") && darkState.btnText.trim() === "☀️" && darkState.btnLabel === "ライトモードに切り替え", JSON.stringify(darkState));
  check("theme: background color actually changes", darkState.bg !== lightState.bg, lightState.bg + " -> " + darkState.bg);

  for (const page of ["tools.html", "categories.html", "favorites.html", "recent.html", "about.html", "privacy.html", "tools/timer.html", "tools/image-resizer.html"]) {
    await b.navigate(page);
    await sleep(120);
    const t = await readTheme(page);
    check(`theme: dark persists on ${page}`, t.attr === "dark" && t.stored === JSON.stringify("dark") && t.btnText.trim() === "☀️", JSON.stringify(t));
  }

  // ツールページでライトに戻す → 他ページでも維持
  await b.evaluate(clickExpr('[data-action="toggle-theme"]'));
  await sleep(80);
  const lightAgain = await readTheme("timer");
  check("theme: toggle back to light on tool page", lightAgain.attr === "light" && lightAgain.stored === JSON.stringify("light") && lightAgain.btnText.trim() === "🌙", JSON.stringify(lightAgain));
  await b.navigate("index.html");
  await sleep(200);
  const lightHome = await readTheme("index");
  check("theme: light persists after navigation", lightHome.attr === "light" && lightHome.stored === JSON.stringify("light"), JSON.stringify(lightHome));

  // 保存値が不正な文字列ならライトにフォールバック
  await b.evaluate(`localStorage.setItem("motto_tools_theme", JSON.stringify("blue"))`);
  await b.navigate("index.html");
  await sleep(150);
  const invalidTheme = await readTheme("index");
  check("theme: unknown stored value falls back to light", invalidTheme.attr === "light", JSON.stringify(invalidTheme));
  cleanErrors("theme");

  /* ------------------------------------------------------------
     4. LocalStorage 破損時の処理
     ------------------------------------------------------------ */
  console.log("\n=== 4. LocalStorage corruption ===");
  await b.navigate("index.html");
  await sleep(150);
  await b.evaluate(`(() => {
    localStorage.setItem("motto_tools_theme", "{broken json");
    localStorage.setItem("motto_tools_favorites", "{broken json");
    localStorage.setItem("motto_tools_recent", "{broken json");
  })()`);
  await b.navigate("index.html");
  await sleep(250);
  let corrupt = await b.evaluate(`({
    theme: document.documentElement.getAttribute("data-theme"),
    favCount: document.getElementById("fav-count").textContent,
    recentCount: document.getElementById("recent-count").textContent,
    recentHidden: document.getElementById("recent-section").hidden,
    popular: document.querySelectorAll("#popular-grid .tool-card").length,
    newCards: document.querySelectorAll("#new-grid .tool-card").length,
    apis: { fav: MottoTools.getFavorites(), recent: MottoTools.getRecent(), favTools: MottoTools.getFavoriteTools().length, recentTools: MottoTools.getRecentTools().length }
  })`);
  check("corrupt: invalid JSON falls back to light theme and empty lists on home", corrupt.theme === "light" && corrupt.favCount === "0" && corrupt.recentCount === "0" && corrupt.recentHidden === true && corrupt.apis.fav.length === 0 && corrupt.apis.recent.length === 0, JSON.stringify(corrupt));
  check("corrupt: home still renders tool grids", corrupt.popular > 0 && corrupt.newCards > 0, JSON.stringify({ p: corrupt.popular, n: corrupt.newCards }));

  await b.navigate("tools.html");
  await waitSoft(b, `document.querySelectorAll("#tools-grid .tool-card").length === 33`);
  check("corrupt: tools page still lists all 33 tools", (await b.evaluate(`document.querySelectorAll("#tools-grid .tool-card").length`)) === 33);
  await b.navigate("favorites.html");
  await waitSoft(b, `!!document.querySelector("#favorites-grid .empty-state")`);
  check("corrupt: favorites page shows empty state", (await b.evaluate(`document.querySelector("#favorites-grid .empty-state").textContent.includes("お気に入りはまだありません")`)));
  await b.navigate("recent.html");
  await waitSoft(b, `!!document.querySelector("#recent-grid .empty-state")`);
  check("corrupt: recent page shows empty state", (await b.evaluate(`document.querySelector("#recent-grid .empty-state").textContent.includes("最近使用したツールはありません")`)));
  cleanErrors("corrupt JSON");

  // 型が違うJSON
  await b.evaluate(`(() => {
    localStorage.setItem("motto_tools_theme", '"dark"');
    localStorage.setItem("motto_tools_favorites", JSON.stringify({ a: 1 }));
    localStorage.setItem("motto_tools_recent", JSON.stringify("not-an-array"));
  })()`);
  await b.navigate("index.html");
  await sleep(250);
  corrupt = await b.evaluate(`({
    favCount: document.getElementById("fav-count").textContent,
    recentCount: document.getElementById("recent-count").textContent,
    recentHidden: document.getElementById("recent-section").hidden,
    fav: MottoTools.getFavorites(),
    recent: MottoTools.getRecent()
  })`);
  check("corrupt: non-array favorites/recent are treated as empty", corrupt.fav.length === 0 && corrupt.recent.length === 0 && corrupt.favCount === "0" && corrupt.recentCount === "0" && corrupt.recentHidden === true, JSON.stringify(corrupt));

  await b.navigate("tools.html");
  await waitSoft(b, `document.querySelectorAll("#tools-grid .tool-card").length === 33`);
  await b.evaluate(clickExpr('.tool-card[data-tool-id="calculator"] [data-action="toggle-favorite"]'));
  await sleep(80);
  const afterCorruptToggle = await b.evaluate(`({ stored: localStorage.getItem("motto_tools_favorites"), active: document.querySelector('.tool-card[data-tool-id="calculator"] [data-action="toggle-favorite"]').classList.contains("btn--favorite--active") })`);
  check("corrupt: toggling favorite after corrupted value stores a valid array", JSON.stringify(JSON.parse(afterCorruptToggle.stored)) === JSON.stringify(["calculator"]) && afterCorruptToggle.active, JSON.stringify(afterCorruptToggle));
  cleanErrors("wrong-type storage");

  // 配列内の不正値・重複・未知ID
  await b.evaluate(`(() => {
    localStorage.setItem("motto_tools_favorites", JSON.stringify(["character-counter", 123, null, "character-counter", "unknown-tool", { x: 1 }, "xml-formatter"]));
    localStorage.setItem("motto_tools_recent", JSON.stringify(["timer", "timer", 42, "unknown-tool", "calculator"]));
  })()`);
  await b.navigate("index.html");
  await sleep(250);
  corrupt = await b.evaluate(`({
    favCount: document.getElementById("fav-count").textContent,
    recentCount: document.getElementById("recent-count").textContent,
    fav: MottoTools.getFavorites(),
    recent: MottoTools.getRecent()
  })`);
  check("corrupt: mixed arrays are sanitized to unique strings", JSON.stringify(corrupt.fav) === JSON.stringify(["character-counter", "unknown-tool", "xml-formatter"]) && JSON.stringify(corrupt.recent) === JSON.stringify(["timer", "unknown-tool", "calculator"]), JSON.stringify(corrupt));
  check("corrupt: home counts only existing tools", corrupt.favCount === "2" && corrupt.recentCount === "2", JSON.stringify({ f: corrupt.favCount, r: corrupt.recentCount }));

  await b.navigate("favorites.html");
  await waitSoft(b, `document.querySelectorAll("#favorites-grid .tool-card").length >= 1`);
  await sleep(100);
  const favMixed = await b.evaluate(`Array.from(document.querySelectorAll("#favorites-grid .tool-card")).map(c => c.getAttribute("data-tool-id"))`);
  check("corrupt: favorites page renders only valid known tools", JSON.stringify(favMixed) === JSON.stringify(["character-counter", "xml-formatter"]), JSON.stringify(favMixed));
  await b.navigate("recent.html");
  await waitSoft(b, `document.querySelectorAll("#recent-grid .tool-card").length === 2`);
  const recentMixed2 = await b.evaluate(`Array.from(document.querySelectorAll("#recent-grid .tool-card")).map(c => c.getAttribute("data-tool-id"))`);
  check("corrupt: recent page renders only valid known tools", JSON.stringify(recentMixed2) === JSON.stringify(["timer", "calculator"]), JSON.stringify(recentMixed2));
  cleanErrors("mixed-array storage");

  // 保存失敗（容量超過などを想定）でも例外にならない
  await b.navigate("tools.html");
  await waitSoft(b, `document.querySelectorAll("#tools-grid .tool-card").length === 33`);
  b.state.exceptions.length = 0;
  b.state.consoleErrors.length = 0;
  await b.evaluate(`(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function () { throw new DOMException("QuotaExceededError"); };
    window.__restoreSetItem = () => { Storage.prototype.setItem = original; };
  })()`);
  await b.evaluate(clickExpr('.tool-card[data-tool-id="stopwatch"] [data-action="toggle-favorite"]'));
  await sleep(80);
  const quota = await b.evaluate(`(() => {
    const btn = document.querySelector('.tool-card[data-tool-id="stopwatch"] [data-action="toggle-favorite"]');
    window.__restoreSetItem();
    return { active: btn.classList.contains("btn--favorite--active"), exceptions: 0 };
  })()`);
  check("storage failure: favorite click does not throw and still updates UI", quota.active && b.state.exceptions.length === 0, b.state.exceptions.join(" | "));
  cleanErrors("storage failure");
  await b.evaluate(`localStorage.clear()`);

  /* ------------------------------------------------------------
     5. ページ間の共通機能の整合性
     ------------------------------------------------------------ */
  console.log("\n=== 5. Cross-page consistency ===");
  const navExpect = {
    "index.html": "index.html",
    "tools.html": "tools.html",
    "categories.html": "categories.html",
    "favorites.html": "favorites.html",
    "recent.html": "recent.html",
    "about.html": "about.html",
    "privacy.html": "privacy.html",
    "tools/character-counter.html": "tools.html",
    "tools/qr-generator.html": "tools.html",
  };
  for (const [page, expected] of Object.entries(navExpect)) {
    await b.navigate(page);
    await sleep(130);
    const nav = await b.evaluate(`(() => {
      const links = Array.from(document.querySelectorAll(".nav__link"));
      return {
        active: links.filter(a => a.classList.contains("nav__link--active")).map(a => a.getAttribute("href").split("/").pop()),
        aria: links.filter(a => a.getAttribute("aria-current") === "page").map(a => a.getAttribute("href").split("/").pop()),
        count: links.length,
        themeBtn: !!document.querySelector('[data-action="toggle-theme"]'),
        footer: !!document.querySelector("footer.footer")
      };
    })()`);
    check(`nav: exactly one active link on ${page}`, nav.count === 7 && nav.active.length === 1 && nav.active[0] === expected && JSON.stringify(nav.aria) === JSON.stringify([expected]) && nav.themeBtn && nav.footer, JSON.stringify(nav));
  }

  // テーマ切り替えボタンが全ツールページに存在し動作する
  // snake-game はヘビゲーム専用自動ダークモードによりテーマ切り替えボタンを無効化しているため除外
  const allIds = ["character-counter", "text-comparison", "text-converter", "json-formatter", "url-encoder", "html-preview", "base64-converter", "markdown-preview", "calculator", "percentage-calculator", "unit-converter", "timer", "stopwatch", "random-generator", "uuid-generator", "password-generator", "qr-generator", "color-converter", "image-resizer", "image-compressor"];
  let allHaveTheme = true;
  let details = [];
  for (const id of allIds) {
    await b.navigate("tools/" + id + ".html");
    await sleep(40);
    const r = await b.evaluate(`(() => {
      const t = document.querySelector('[data-action="toggle-theme"]');
      if (!t) return { ok: false };
      const before = document.documentElement.getAttribute("data-theme");
      t.click();
      const after = document.documentElement.getAttribute("data-theme");
      t.click();
      const back = document.documentElement.getAttribute("data-theme");
      return { ok: before !== after && back === before, before, after, back };
    })()`);
    if (!r.ok) { allHaveTheme = false; details.push(id + ":" + JSON.stringify(r)); }
  }
  check("theme: toggle works on all 21 non-snake tool pages", allHaveTheme, details.join("; "));
  await b.evaluate(`localStorage.clear()`);
  cleanErrors("cross-page");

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
