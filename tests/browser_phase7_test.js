/* ============================================================
   MottoTools Phase 7 GitHub Pages サブディレクトリ公開検証
   /MottoTools/ 配下で全ページ・アセット・JSON・リンク・404・
   テーマ・お気に入り・履歴・検索・カテゴリーが動作するかを確認。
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

const ROOT_PAGES = ["index.html", "tools.html", "categories.html", "favorites.html", "recent.html", "about.html", "privacy.html"];
const TOOL_IDS = [
  "character-counter", "text-comparison", "text-converter", "json-formatter",
  "url-encoder", "html-preview", "base64-converter", "markdown-preview",
  "calculator", "percentage-calculator", "unit-converter", "timer",
  "stopwatch", "random-generator", "uuid-generator", "password-generator",
  "qr-generator", "color-converter", "image-resizer", "image-compressor",
  "image-to-hex",
];
const ALL_PAGES = ROOT_PAGES.concat(TOOL_IDS.map((id) => "tools/" + id + ".html"));

async function runSubdirSuite() {
  const b = await launchBrowser({ prefix: "/MottoTools", serve404: true });
  console.log("Browser:", b.chromePath);
  console.log("Subdir base URL:", b.baseUrl);

  const cleanErrors = (label) => {
    check(label + ": no exceptions / console errors",
      b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0,
      b.state.exceptions.concat(b.state.consoleErrors).join(" | "));
  };
  const requestsOutsideBase = () =>
    b.state.requests.filter((u) => !u.startsWith(b.baseUrl + "/") && !u.startsWith("data:") && !u.startsWith("blob:"));

  // ルート URL（/MottoTools/）
  await b.navigate("");
  await sleep(300);
  const rootInfo = await b.evaluate(`({
    path: location.pathname,
    h1: document.querySelector('h1') ? document.querySelector('h1').textContent.trim() : '',
    cssHref: document.querySelector('link[rel="stylesheet"]') ? document.querySelector('link[rel="stylesheet"]').href : '',
    headerDisplay: getComputedStyle(document.querySelector('.header__inner')).display,
    cardsInPopular: document.querySelectorAll('#popular-grid .tool-card').length,
    categories: document.querySelectorAll('#category-grid .category-card').length,
    brandHref: document.querySelector('.header__brand').href
  })`);
  check("/MottoTools/ root serves index with CSS and JSON data",
    rootInfo.path === "/MottoTools/" && rootInfo.h1.includes("もっと便利に") &&
    rootInfo.cssHref === b.origin + "/MottoTools/assets/css/style.css" &&
    rootInfo.headerDisplay === "flex" && rootInfo.cardsInPopular > 0 && rootInfo.categories > 0 &&
    rootInfo.brandHref === b.origin + "/MottoTools/index.html",
    JSON.stringify(rootInfo));
  check("/MottoTools/ requests stay under /MottoTools/", requestsOutsideBase().length === 0, requestsOutsideBase().join(","));
  cleanErrors("subdir root");
  await b.evaluate("localStorage.clear()");

  // 全27ページ
  console.log("\n=== All pages under /MottoTools/ ===");
  const pageProblems = [];
  for (const page of ALL_PAGES) {
    await b.navigate(page);
    await sleep(180);
    const info = await b.evaluate(`({
      path: location.pathname,
      title: document.title.trim(),
      h1: document.querySelectorAll('h1').length,
      css: document.querySelector('link[rel="stylesheet"]') ? document.querySelector('link[rel="stylesheet"]').href : '',
      links: Array.from(document.querySelectorAll('a[href]')).map(a => a.href).filter(h => !h.startsWith('#')),
      mainFlex: getComputedStyle(document.querySelector('main')).display
    })`);
    const bad = [];
    if (info.path !== "/MottoTools/" + page) bad.push("path=" + info.path);
    if (!info.title) bad.push("no title");
    if (info.h1 !== 1) bad.push("h1=" + info.h1);
    if (info.css !== b.origin + "/MottoTools/assets/css/style.css") bad.push("css=" + info.css);
    if (info.mainFlex !== "block" && info.mainFlex !== "flex") bad.push("mainDisplay=" + info.mainFlex);
    const outside = info.links.filter((h) => h.startsWith(b.origin) && !h.startsWith(b.origin + "/MottoTools/"));
    if (outside.length) bad.push("outsideLinks=" + outside.slice(0, 3).join(","));
    const reqOut = requestsOutsideBase();
    if (reqOut.length) bad.push("reqOutside=" + reqOut.slice(0, 3).join(","));
    if (b.state.exceptions.length || b.state.consoleErrors.length) bad.push("errors=" + b.state.exceptions.concat(b.state.consoleErrors).join("|"));
    if (bad.length) pageProblems.push(page + " :: " + bad.join(" ; "));
  }
  check("all 40 pages load under /MottoTools/ with CSS, single h1, links/requests within base, no errors",
    pageProblems.length === 0, pageProblems.slice(0, 6).join(" || "));

  // ツール一覧・検索・カテゴリー
  console.log("\n=== Tools / search / category / JSON path ===");
  await b.navigate("tools.html");
  await b.waitFor(`document.querySelectorAll('#tools-grid .tool-card').length === 33`);
  await sleep(120);
  const toolsInfo = await b.evaluate(`({
    jsonLoadedFrom: performance.getEntriesByType('resource').map(r => r.name).filter(n => n.includes('tools.json')),
    links: Array.from(document.querySelectorAll('#tools-grid .tool-card a.btn')).map(a => a.getAttribute('href')),
    resolved: document.querySelector('#tools-grid .tool-card a.btn').href
  })`);
  check("tools.json loaded from /MottoTools/data/tools.json", toolsInfo.jsonLoadedFrom.length === 1 && toolsInfo.jsonLoadedFrom[0] === b.origin + "/MottoTools/data/tools.json", JSON.stringify(toolsInfo.jsonLoadedFrom));
  check("tool card links resolve under /MottoTools/tools/",
    toolsInfo.links.length === 33 && toolsInfo.links.every((h) => h.startsWith("tools/") && h.endsWith(".html")) &&
    toolsInfo.resolved.startsWith(b.origin + "/MottoTools/tools/"), JSON.stringify(toolsInfo.resolved));

  await b.evaluate(`(() => {
    const el = document.getElementById('tool-search');
    el.value = 'QR';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(250);
  const searchRes = await b.evaluate(`Array.from(document.querySelectorAll('#tools-grid .tool-card')).map(c => c.getAttribute('data-tool-id'))`);
  check("search works under subdirectory", searchRes.includes("qr-generator") && searchRes.length < 20, JSON.stringify(searchRes));

  await b.navigate("categories.html");
  await b.waitFor(`document.querySelectorAll('#category-grid .category-card').length > 0`);
  const firstCat = await b.evaluate(`(() => { const a = document.querySelector('#category-grid .category-card'); return { id: a.getAttribute('href'), count: a.querySelector('.category-card__count').textContent, name: a.querySelector('.category-card__name').textContent }; })()`);
  await b.evaluate(`document.querySelector('#category-grid .category-card').click()`);
  await b.waitFor(`location.pathname.endsWith('/MottoTools/tools.html') && document.querySelectorAll('#tools-grid .tool-card').length > 0`);
  await sleep(150);
  const catRes = await b.evaluate(`({
    path: location.pathname,
    search: location.search,
    count: document.querySelectorAll('#tools-grid .tool-card').length,
    status: document.getElementById('tool-count').textContent,
    activeChips: Array.from(document.querySelectorAll('.filter-chip--active')).map(c => c.textContent.trim())
  })`);
  check("category card link navigates and filters tools under subdirectory",
    catRes.path === "/MottoTools/tools.html" && catRes.search.startsWith("?cat=") && catRes.count > 0 && catRes.count < 22 && catRes.activeChips.length === 1,
    JSON.stringify({ cat: firstCat, res: catRes }));

  // お気に入り・履歴・テーマ・ツール個別ページ
  console.log("\n=== Favorites / recent / theme / tool page ===");
  await b.navigate("tools.html");
  await b.waitFor(`document.querySelectorAll('#tools-grid .tool-card').length === 33`);
  await b.evaluate(`document.querySelector('.tool-card[data-tool-id="json-formatter"] [data-action="toggle-favorite"]').click()`);
  await sleep(100);
  await b.navigate("favorites.html");
  await b.waitFor(`document.querySelectorAll('#favorites-grid .tool-card').length === 1`);
  const fav = await b.evaluate(`({
    id: document.querySelector('#favorites-grid .tool-card').getAttribute('data-tool-id'),
    link: document.querySelector('#favorites-grid .tool-card a.btn').href
  })`);
  check("favorite works across subdirectory pages with resolved link",
    fav.id === "json-formatter" && fav.link === b.origin + "/MottoTools/tools/json-formatter.html", JSON.stringify(fav));

  await b.navigate("tools/timer.html");
  await sleep(250);
  const timerInfo = await b.evaluate(`({
    css: document.querySelector('link[rel="stylesheet"]').href,
    commonLoaded: typeof MottoTools === 'object' && typeof MottoToolPage === 'object',
    recent: JSON.parse(localStorage.getItem('motto_tools_recent') || '[]'),
    favLabel: document.getElementById('tool-favorite').getAttribute('aria-label'),
    title: document.title
  })`);
  check("tool page loads common JS/CSS and records recent under subdirectory",
    timerInfo.css === b.origin + "/MottoTools/assets/css/style.css" && timerInfo.commonLoaded && timerInfo.recent.includes("timer") && timerInfo.favLabel, JSON.stringify(timerInfo));

  await b.evaluate(`document.querySelector('[data-action="toggle-theme"]').click()`);
  await sleep(120);
  await b.navigate("recent.html");
  await b.waitFor(`document.querySelectorAll('#recent-grid .tool-card').length >= 1`);
  const recentInfo = await b.evaluate(`({
    ids: Array.from(document.querySelectorAll('#recent-grid .tool-card')).map(c => c.getAttribute('data-tool-id')),
    theme: document.documentElement.getAttribute('data-theme'),
    off: document.getElementById('recent-grid').querySelector('[data-action="remove-recent"]') !== null
  })`);
  check("recent page reflects visited tools, dark theme persists, remove button exists",
    recentInfo.ids.includes("timer") && recentInfo.theme === "dark" && recentInfo.off, JSON.stringify(recentInfo));

  await b.navigate("tools/qr-generator.html");
  await sleep(250);
  const qrInfo = await b.evaluate(`({
    theme: document.documentElement.getAttribute('data-theme'),
    libHref: document.querySelector('script[src*="qrcode-generator"]') ? document.querySelector('script[src*="qrcode-generator"]').src : '',
    libraryLink: Array.from(document.querySelectorAll('a')).map(a => a.href).find(h => h.includes('about.html#library')) || '',
    sidebarCss: getComputedStyle(document.querySelector('.tool-layout')).display
  })`);
  check("QR tool page: theme persists, vendored library and #library link resolve under /MottoTools/",
    qrInfo.theme === "dark" && qrInfo.libHref === b.origin + "/MottoTools/assets/js/vendor/qrcode-generator.js" &&
    qrInfo.libraryLink === b.origin + "/MottoTools/about.html#library" && qrInfo.sidebarCss === "grid", JSON.stringify(qrInfo));

  await b.navigate("index.html");
  await sleep(250);
  const homeDark = await b.evaluate(`({ theme: document.documentElement.getAttribute('data-theme'), favCount: document.getElementById('fav-count').textContent, recentCount: document.getElementById('recent-count').textContent })`);
  check("home retains dark theme and counts under subdirectory", homeDark.theme === "dark" && homeDark.favCount === "1" && Number(homeDark.recentCount) >= 1, JSON.stringify(homeDark));
  await b.evaluate(`document.querySelector('[data-action="toggle-theme"]').click()`);
  await sleep(100);
  cleanErrors("subdir interactive");

  // 404ページ（プロジェクトサイト）
  console.log("\n=== 404 page under /MottoTools/ ===");
  await b.evaluate(`localStorage.setItem("motto_tools_theme", JSON.stringify("dark"))`);
  await b.navigate("this-page-does-not-exist.html");
  await sleep(350);
  const nf = await b.evaluate(`({
    path: location.pathname,
    title: document.title,
    h1: document.querySelector('h1').textContent.trim(),
    css: document.querySelector('link[rel="stylesheet"]') ? document.querySelector('link[rel="stylesheet"]').href : '',
    headerDisplay: getComputedStyle(document.querySelector('.header__inner')).display,
    theme: document.documentElement.getAttribute('data-theme'),
    btnText: document.querySelector('[data-action="toggle-theme"]').textContent,
    btnLabel: document.querySelector('[data-action="toggle-theme"]').getAttribute('aria-label'),
    home: Array.from(document.querySelectorAll('a[data-base-path="index.html"]')).map(a => a.getAttribute('href')),
    tools: Array.from(document.querySelectorAll('a[data-base-path="tools.html"]')).map(a => a.getAttribute('href')),
    cssLoaded: Array.from(document.styleSheets).some(s => s.href === ${JSON.stringify(b.origin + "/MottoTools/assets/css/style.css")})
  })`);
  check("404 under /MottoTools/: custom page shown, CSS/theme/links resolved to /MottoTools/",
    nf.path === "/MottoTools/this-page-does-not-exist.html" && nf.title === "ページが見つかりません | MottoTools" &&
    nf.h1.includes("ページが見つかりません") && nf.css === b.origin + "/MottoTools/assets/css/style.css" && nf.cssLoaded &&
    nf.headerDisplay === "flex" && nf.theme === "dark" && nf.btnText.trim() === "☀️" && nf.btnLabel === "ライトモードに切り替え" &&
    nf.home.length > 0 && nf.home.every((h) => h === "/MottoTools/index.html") &&
    nf.tools.length > 0 && nf.tools.every((h) => h === "/MottoTools/tools.html"),
    JSON.stringify(nf));

  // テーマ切り替え（404ページ上）
  await b.evaluate(`document.querySelector('[data-action="toggle-theme"]').click()`);
  await sleep(80);
  const nfTheme = await b.evaluate(`({ theme: document.documentElement.getAttribute('data-theme'), stored: localStorage.getItem('motto_tools_theme') })`);
  check("404 page theme toggle works", nfTheme.theme === "light" && nfTheme.stored === '"light"', JSON.stringify(nfTheme));

  // 深いパスの404
  await b.navigate("tools/no-such-dir/deep-missing.html");
  await sleep(300);
  const deepNf = await b.evaluate(`({
    path: location.pathname,
    title: document.title,
    css: document.querySelector('link[rel="stylesheet"]') ? document.querySelector('link[rel="stylesheet"]').href : '',
    home: Array.from(document.querySelectorAll('[data-base-path="index.html"]')).map(a => a.getAttribute('href'))
  })`);
  check("deep 404 path (/MottoTools/tools/...) still resolves CSS and links to /MottoTools/",
    deepNf.path === "/MottoTools/tools/no-such-dir/deep-missing.html" && deepNf.title === "ページが見つかりません | MottoTools" &&
    deepNf.css === b.origin + "/MottoTools/assets/css/style.css" && deepNf.home.every((h) => h === "/MottoTools/index.html"),
    JSON.stringify(deepNf));

  // 404ページからホームへ遷移
  await b.evaluate(`document.querySelector('main a[data-base-path="index.html"]').click()`);
  await b.waitFor(`location.pathname === '/MottoTools/index.html' && document.querySelector('h1') !== null && document.querySelectorAll('#popular-grid .tool-card').length > 0`, 8000);
  const backHome = await b.evaluate(`({ path: location.pathname, h1: document.querySelector('h1').textContent.trim(), cards: document.querySelectorAll('#popular-grid .tool-card').length })`);
  check("404 page home button returns to /MottoTools/index.html", backHome.path === "/MottoTools/index.html" && backHome.h1.includes("もっと便利に") && backHome.cards > 0, JSON.stringify(backHome));
  cleanErrors("subdir 404");

  await b.close();
}

async function runRootSite404Suite() {
  console.log("\n=== 404 page at root deployment (fallback) ===");
  const b = await launchBrowser({ serve404: true });
  await b.navigate("index.html");
  await sleep(150);
  await b.evaluate(`localStorage.setItem("motto_tools_theme", JSON.stringify("dark"))`);
  await b.navigate("missing.html");
  await sleep(300);
  const nf = await b.evaluate(`({
    title: document.title,
    css: document.querySelector('link[rel="stylesheet"]') ? document.querySelector('link[rel="stylesheet"]').href : '',
    home: Array.from(document.querySelectorAll('[data-base-path="index.html"]')).map(a => a.getAttribute('href')),
    toolsHref: document.querySelector('main a[data-base-path="tools.html"]') ? document.querySelector('main a[data-base-path="tools.html"]').href : '',
    theme: document.documentElement.getAttribute('data-theme')
  })`);
  check("root 404 (shallow): CSS and links resolve to site root, theme kept",
    nf.title === "ページが見つかりません | MottoTools" &&
    nf.css === b.origin + "/assets/css/style.css" &&
    nf.home.every((h) => h === "/index.html") &&
    nf.toolsHref === b.origin + "/tools.html" && nf.theme === "dark",
    JSON.stringify(nf));

  // ユーザーサイトの深いパス（先頭セグメントがリポジトリ名ではない）でも
  // CSS 読み込み失敗時にルートへフォールバックすること
  await b.navigate("tools/no-such-dir/deep-missing.html");
  await sleep(500);
  const deepNf = await b.evaluate(`({
    title: document.title,
    css: document.querySelector('link[rel="stylesheet"]') ? document.querySelector('link[rel="stylesheet"]').href : '',
    home: Array.from(document.querySelectorAll('[data-base-path="index.html"]')).map(a => a.getAttribute('href')),
    toolsHref: document.querySelector('main a[data-base-path="tools.html"]') ? document.querySelector('main a[data-base-path="tools.html"]').href : '',
    cssLoaded: Array.from(document.styleSheets).some(s => s.href === ${JSON.stringify(b.origin + "/assets/css/style.css")}),
    headerDisplay: getComputedStyle(document.querySelector('.header__inner')).display
  })`);
  check("root 404 (deep path): falls back to site root CSS and links",
    deepNf.title === "ページが見つかりません | MottoTools" &&
    deepNf.css === b.origin + "/assets/css/style.css" &&
    deepNf.home.every((h) => h === "/index.html") &&
    deepNf.toolsHref === b.origin + "/tools.html" && deepNf.cssLoaded && deepNf.headerDisplay === "flex",
    JSON.stringify(deepNf));

  await b.evaluate(`document.querySelector('main a[data-base-path="tools.html"]').click()`);
  await b.waitFor(`location.pathname === '/tools.html' && document.querySelectorAll('#tools-grid .tool-card').length === 33`, 8000);
  check("root 404: tools link works", await b.evaluate(`location.pathname === '/tools.html'`));
  check("root 404: no exceptions / console errors", b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0,
    b.state.exceptions.concat(b.state.consoleErrors).join(" | "));
  await b.close();
}

(async () => {
  await runSubdirSuite();
  await runRootSite404Suite();

  console.log("\n========================================");
  console.log(`RESULT: PASS=${pass} / FAIL=${fail}`);
  if (failures.length) {
    console.log("FAILED:");
    failures.forEach((f) => console.log("  - " + f));
  }
  console.log("========================================");
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (err) => {
  console.error("TEST RUNNER ERROR:", err);
  process.exit(1);
});
