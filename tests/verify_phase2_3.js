/* ============================================================
   MottoTools Phase 2 / Phase 3 静的検証スクリプト
   Node.js の vm で common.js をモック環境で実行し、
   ロジックと HTML の整合性を検証する。
   ============================================================ */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = "C:\\Users\\user\\OneDrive\\ドキュメント\\デフォルトプロジェクト\\MottoTools";

let pass = 0;
let fail = 0;
const failures = [];

function assert(condition, name, detail) {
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
  /* ---------- 1. tools.json の検証 ---------- */
  console.log("\n=== 1. tools.json の検証 ===");
  const data = JSON.parse(fs.readFileSync(path.join(root, "data/tools.json"), "utf8"));

  assert(Array.isArray(data.categories) && data.categories.length === 6, "カテゴリーが6件");
  assert(Array.isArray(data.tools) && data.tools.length === 21, "ツールが21件");

  const ids = data.tools.map((t) => t.id);
  assert(new Set(ids).size === ids.length, "ツールIDが一意");
  const catIds = new Set(data.categories.map((c) => c.id));
  assert(data.tools.every((t) => catIds.has(t.category)), "全ツールのカテゴリーが存在する");
  assert(data.tools.every((t) => typeof t.available === "boolean"), "全ツールに available がある");
  assert(data.tools.every((t) => typeof t.popular === "boolean"), "全ツールに popular がある");
  assert(data.tools.every((t) => /^\d{4}-\d{2}-\d{2}$/.test(t.addedAt || "")), "全ツールに addedAt (YYYY-MM-DD) がある");
  assert(data.tools.every((t) => t.file === "tools/" + t.id + ".html"), "全ツールの file パスが規則的");
  const popularCount = data.tools.filter((t) => t.popular).length;
  assert(popularCount > 0, "人気ツールが1件以上ある (" + popularCount + " 件)");
  const notAvailable = data.tools.filter((t) => !t.available).length;
  assert(notAvailable === 0, "Phase 4 で全20ツールの個別ページを作成済みのため全ツール available=true (" + notAvailable + " 件が false)");

  /* ---------- 2. common.js をモック環境でロード ---------- */
  console.log("\n=== 2. common.js のロジック検証（モック環境） ===");
  const store = {};
  const localStorageMock = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };

  const sandbox = {
    console,
    localStorage: localStorageMock,
    fetch: async () => ({ ok: true, json: async () => JSON.parse(JSON.stringify(data)) }),
    location: { pathname: "/index.html" },
    document: {
      documentElement: { setAttribute: () => {}, getAttribute: () => "light" },
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: () => null,
      addEventListener: () => {},
      body: { addEventListener: () => {}, appendChild: () => {} },
      createElement: () => ({
        style: {},
        setAttribute: () => {},
        querySelector: () => ({ addEventListener: () => {} }),
        classList: { add: () => {}, remove: () => {} },
        addEventListener: () => {},
      }),
    },
    requestAnimationFrame: (fn) => fn(),
    setTimeout,
    clearTimeout,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  const code = fs.readFileSync(path.join(root, "assets/js/common.js"), "utf8") + "\n;globalThis.__MottoTools = MottoTools;";
  vm.runInContext(code, sandbox);
  const MT = sandbox.__MottoTools;

  await MT.loadTools();

  assert(typeof MT === "object" && typeof MT.init === "function", "MottoTools が読み込める");
  assert(MT.getTools().length === 21, "getTools が21件返す");
  assert(MT.getCategories().length === 6, "getCategories が6件返す");

  // escapeHtml
  const escaped = MT.escapeHtml('<script>alert("x")</script> & \'test\'');
  assert(!escaped.includes("<script"), "escapeHtml が <script> を無害化");
  assert(escaped.includes("&lt;script&gt;"), "escapeHtml が < を &lt; に変換");
  assert(escaped.includes("&amp;") && escaped.includes("&#039;"), "escapeHtml が & と ' を変換");

  // filterTools
  assert(MT.filterTools(data.tools, { query: "文字数" }).some((t) => t.id === "character-counter"), "検索: ツール名「文字数」でヒット");
  assert(MT.filterTools(data.tools, { query: "JSON" }).some((t) => t.id === "json-formatter"), "検索: ツール名「JSON」でヒット");
  assert(MT.filterTools(data.tools, { query: "バイト数" }).some((t) => t.id === "character-counter"), "検索: タグ「バイト数」でヒット");
  assert(MT.filterTools(data.tools, { query: "文章系" }).length === 3, "検索: カテゴリー名「文章系」で3件ヒット");
  assert(MT.filterTools(data.tools, { query: "存在しないキーワードXYZ" }).length === 0, "検索: 存在しない語は0件");
  assert(MT.filterTools(data.tools, { categoryId: "generate" }).length === 4, "カテゴリー絞り込み: 生成系=4件");
  assert(MT.filterTools(data.tools, { categoryId: "design" }).length === 4, "カテゴリー絞り込み: 画像・デザイン系=4件");
  assert(MT.filterTools(data.tools, { categoryId: "no-such-category" }).length === 0, "存在しないカテゴリーIDは0件");
  assert(MT.filterTools(data.tools, { query: "計算", categoryId: "calc" }).length >= 1, "検索＋カテゴリーの併用");
  assert(MT.filterTools(data.tools, { query: "", categoryId: "" }).length === 21, "条件なしは全21件");

  // getPopularTools / getNewTools
  assert(MT.getPopularTools().length === 7, "人気ツールが7件取得できる");
  const newTools = MT.getNewTools(6);
  assert(newTools.length === 6, "新着ツールが6件取得できる");
  assert(newTools[0].id === "image-to-hex", "新着1位が image-to-hex (2026-12-23)");
  assert(newTools[1].id === "image-compressor", "新着2位が image-compressor (2026-12-20)");
  for (let i = 1; i < newTools.length; i++) {
    if (String(newTools[i - 1].addedAt) < String(newTools[i].addedAt)) {
      assert(false, "新着ツールが addedAt 降順");
      break;
    }
  }
  assert(newTools.every((t, i) => i === 0 || String(newTools[i - 1].addedAt) >= String(t.addedAt)), "新着ツールが addedAt 降順");

  // お気に入り
  store["motto_tools_favorites"] = JSON.stringify(["character-counter", "json-formatter"]);
  assert(MT.getFavorites().length === 2, "お気に入り2件を取得");
  assert(MT.getFavoriteTools().map((t) => t.id).join(",") === "character-counter,json-formatter", "お気に入りツールを取得");
  assert(MT.toggleFavorite("calculator") === true, "お気に入り追加");
  assert(MT.getFavorites().includes("calculator"), "追加したお気に入りが保存される");
  assert(MT.toggleFavorite("calculator") === false, "お気に入り解除");
  assert(!MT.getFavorites().includes("calculator"), "解除したお気に入りが消える");

  // 最近使用
  MT.addRecent("calculator");
  MT.addRecent("json-formatter");
  MT.addRecent("calculator");
  assert(MT.getRecent().join(",") === "calculator,json-formatter", "最近使用は重複排除して先頭に並ぶ");
  assert(MT.getRecentTools().length === 2, "getRecentTools が2件返す");
  MT.removeRecent("calculator");
  assert(MT.getRecent().join(",") === "json-formatter", "removeRecent で個別削除");
  MT.clearRecent();
  assert(MT.getRecent().length === 0, "clearRecent で全削除");

  // renderToolCard: 未実装ツールへのリンクが出力されないこと
  const soonTool = Object.assign({}, data.tools[0], { available: false });
  const soonHtml = MT.renderToolCard(soonTool, { showFavorite: true });
  assert(!soonHtml.includes('href="tools/'), "available=false のカードに個別ページへの href がない");
  assert(soonHtml.includes("準備中"), "available=false のカードに「準備中」表示");
  assert(soonHtml.includes("toggle-favorite"), "カードにお気に入りボタンが含まれる");

  // available=true を一時的にシミュレートした場合
  const availableTool = Object.assign({}, soonTool, { available: true });
  const availHtml = MT.renderToolCard(availableTool, { showFavorite: true });
  assert(availHtml.includes('href="' + availableTool.file + '"'), "available=true のカードは個別ページへの href を出力");
  assert(availHtml.includes('data-action="open-tool"'), "available=true のカードは open-tool 属性を出力");
  assert(!availHtml.includes("準備中"), "available=true のカードに「準備中」はない");

  // 人気ツールにバッジ
  const popularHtml = MT.renderToolCard(data.tools.find((t) => t.popular), {});
  assert(popularHtml.includes("badge--popular"), "人気ツールに人気バッジが付く");

  // XSS: ツール名に script が入っていてもエスケープされる
  const evilTool = { id: "evil", name: '<img src=x onerror=alert(1)>', description: '"><script>alert(2)</script>', category: "text", tags: ["<b>x</b>"], icon: "🧪", file: "tools/evil.html", available: false, popular: false };
  const evilHtml = MT.renderToolCard(evilTool, { showFavorite: true });
  assert(!evilHtml.includes("<img src=x") && !evilHtml.includes("<script>alert(2)"), "renderToolCard で入力由来のHTMLがエスケープされる");

  // テーマ初期値: 保存なし → light
  assert(MT.currentTheme() === "light", "保存なしの初期テーマは light（ライト標準）");

  // テーマ初期化の検証（保存なし → light / 保存値 dark → dark）
  function makeThemeSandbox(initialStore) {
    const attrs = {};
    const storeCopy = Object.assign({}, initialStore);
    const sb = {
      console,
      localStorage: {
        getItem: (k) => (k in storeCopy ? storeCopy[k] : null),
        setItem: (k, v) => { storeCopy[k] = String(v); },
        removeItem: (k) => { delete storeCopy[k]; },
      },
      fetch: async () => ({ ok: true, json: async () => JSON.parse(JSON.stringify(data)) }),
      location: { pathname: "/index.html" },
      document: {
        documentElement: { setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: (k) => attrs[k] },
        querySelectorAll: () => [],
        querySelector: () => null,
        getElementById: () => null,
        addEventListener: () => {},
        body: { addEventListener: () => {}, appendChild: () => {} },
        createElement: () => ({ style: {}, setAttribute: () => {}, querySelector: () => ({ addEventListener: () => {} }), classList: { add: () => {}, remove: () => {} }, addEventListener: () => {} }),
      },
      requestAnimationFrame: (fn) => fn(),
      setTimeout,
      clearTimeout,
    };
    sb.window = sb;
    vm.createContext(sb);
    vm.runInContext(code, sb);
    return { sb, mt: sb.__MottoTools, attrs };
  }

  const t1 = makeThemeSandbox({});
  t1.mt.init();
  assert(t1.mt.currentTheme() === "light", "init(): 保存なしはライトモード");
  assert(t1.attrs["data-theme"] === "light", "init(): data-theme=light が設定される");

  const t2 = makeThemeSandbox({ motto_tools_theme: JSON.stringify("dark") });
  t2.mt.init();
  assert(t2.mt.currentTheme() === "dark", "init(): 保存されたダークモードが復元される");
  assert(t2.attrs["data-theme"] === "dark", "init(): data-theme=dark が設定される");

  /* ---------- 3. HTML の統一性・構文検証 ---------- */
  console.log("\n=== 3. HTML の統一性・構文検証 ===");
  const htmlFiles = ["index.html", "tools.html", "categories.html", "favorites.html", "recent.html", "about.html", "privacy.html"];

  // ヘッダー・ナビ・フッターの統一確認
  function extractBetween(content, startMarker, endMarker) {
    const s = content.indexOf(startMarker);
    const e = content.indexOf(endMarker, s);
    if (s < 0 || e < 0) return null;
    return content.slice(s, e + endMarker.length);
  }
  const navs = [];
  const footers = [];
  const headers = [];

  for (const file of htmlFiles) {
    const content = fs.readFileSync(path.join(root, file), "utf8");

    // 共通ヘッダー（header__inner 部分）
    const headerBlock = extractBetween(content, '<header class="header">', "</header>");
    headers.push(headerBlock);

    // ナビ
    const navBlock = extractBetween(content, '<nav class="nav"', "</nav>");
    navs.push(navBlock);

    // フッター
    const footerBlock = extractBetween(content, '<footer class="footer">', "</footer>");
    footers.push(footerBlock);

    // インラインスクリプトの構文チェック
    const scripts = [];
    const scriptRe = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
    let sm;
    while ((sm = scriptRe.exec(content)) !== null) scripts.push(sm[1]);
    for (let i = 0; i < scripts.length; i++) {
      try {
        new Function(scripts[i]);
        assert(true, file + " インラインスクリプト#" + (i + 1) + " 構文OK");
      } catch (e) {
        assert(false, file + " インラインスクリプト#" + (i + 1) + " 構文エラー", e.message);
      }
    }

    // escapeHtml の参照チェック
    // 「MottoTools.」が直前に付かない escapeHtml( 呼び出しを使っている場合、
    // const escapeHtml = MottoTools.escapeHtml; の宣言があること。
    const usesEscapeDirectly = /(^|[^.\w])escapeHtml\s*\(/m.test(content);
    const declaresEscape = /const\s+escapeHtml\s*=\s*MottoTools\.escapeHtml/.test(content);
    assert(!usesEscapeDirectly || declaresEscape, file + " の escapeHtml は MottoTools.escapeHtml から定義済み");
    // グローバルに存在しない関数を直接使っていないこと（MottoTools. 経由のみ許可）
    const bareMottoCall = /(^|[^.\w])MottoTools_ICON_PLACE/.test(content);
    assert(!bareMottoCall, file + " にプレースホルダーが残っていない");

    // ツール個別ページへの静的リンクがないこと
    const staticToolLinks = content.match(/href="tools\/[^"$]+\.html"/g) || [];
    assert(staticToolLinks.length === 0, file + " に存在しない個別ツールページへの静的リンクがない");

    // 閉じタグの不整合チェック（h3 を開いて h2 で閉じていないか等の簡易チェック）
    assert(!/<h3[^>]*>[^<]*<\/h2>/.test(content), file + " に <h3>...</h2> の閉じタグ不整合がない");
    assert(!/<h2[^>]*>[^<]*<\/h>$/.test(content), file + " に </h> の不完全な閉じタグがない");
  }

  const allNavSame = navs.every((n) => n === navs[0] && n !== null);
  assert(allNavSame, "全7ページのナビゲーションが完全に統一されている");
  const allFooterSame = footers.every((f) => f === footers[0] && f !== null);
  assert(allFooterSame, "全7ページのフッターが完全に統一されている");
  const allHeaderSame = headers.every((h) => h === headers[0] && h !== null);
  assert(allHeaderSame, "全7ページのヘッダーが完全に統一されている");

  /* ---------- 4. トップページの必要要素 ---------- */
  console.log("\n=== 4. トップページ（index.html）の必要要素 ===");
  const indexHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert(/<form[^>]+action="tools\.html"/.test(indexHtml), "トップページに検索フォーム（tools.html へ遷移）がある");
  assert(indexHtml.includes('name="q"'), "検索フォームに name=q がある");
  assert(indexHtml.includes('href="favorites.html"') && indexHtml.includes('href="recent.html"'), "お気に入り・最近使用への導線がある");
  assert(indexHtml.includes('id="category-grid"'), "カテゴリー一覧の要素がある");
  assert(indexHtml.includes('id="popular-grid"'), "人気ツールの要素がある");
  assert(indexHtml.includes('id="new-grid"'), "最近追加されたツールの要素がある");
  assert(indexHtml.includes('id="recent-section"'), "最近使用したツールの要素がある");
  assert(!indexHtml.includes("MottoTools_ICON_PLACE"), "プレースホルダーが残っていない");

  /* ---------- 5. tools.html のクエリパラメータ対応 ---------- */
  console.log("\n=== 5. tools.html のクエリパラメータ対応 ===");
  const toolsHtml = fs.readFileSync(path.join(root, "tools.html"), "utf8");
  assert(toolsHtml.includes("URLSearchParams"), "URLSearchParams を使用している");
  assert(toolsHtml.includes('params.get("q")') || toolsHtml.includes("params.get('q')"), "?q= パラメータを読み取る");
  assert(toolsHtml.includes('params.get("cat")') || toolsHtml.includes("params.get('cat')"), "?cat= パラメータを読み取る");
  assert(toolsHtml.includes("指定されたカテゴリーは見つかりませんでした"), "存在しないカテゴリーのメッセージがある");
  assert(toolsHtml.includes("ツールが見つかりませんでした"), "検索結果0件のメッセージがある");
  assert(toolsHtml.includes("filter-chips"), "カテゴリーフィルタチップがある");

  /* ---------- 6. CSS の基本検証 ---------- */
  console.log("\n=== 6. CSS の検証 ===");
  const css = fs.readFileSync(path.join(root, "assets/css/style.css"), "utf8");
  assert(css.includes('[data-theme="dark"]'), "ダークモードのスタイルがある");
  assert(css.includes("--color-bg: #ffffff"), "ライトモードの背景色が白 (#ffffff)");
  assert(css.includes(".hero__search"), "ヒーロー検索のスタイルがある");
  assert(css.includes(".filter-chip"), "フィルターチップのスタイルがある");
  assert(css.includes(".badge--soon") && css.includes(".badge--popular"), "バッジのスタイルがある");
  assert(css.includes(".tool-card--soon"), "準備中カードのスタイルがある");
  assert(!/@import\s+url\(/.test(css), "CSSに外部 @import がない");
  // 波括弧の対応チェック
  const openBraces = (css.match(/\{/g) || []).length;
  const closeBraces = (css.match(/\}/g) || []).length;
  assert(openBraces === closeBraces, "CSSの波括弧が対応している (" + openBraces + "/" + closeBraces + ")");

  /* ---------- 7. common.js 構文チェック ---------- */
  console.log("\n=== 7. common.js の構文 ===");
  try {
    new Function(fs.readFileSync(path.join(root, "assets/js/common.js"), "utf8"));
    assert(true, "common.js の構文が有効");
  } catch (e) {
    assert(false, "common.js の構文が無効", e.message);
  }

  /* ---------- 結果 ---------- */
  console.log("\n========================================");
  console.log("結果: PASS=" + pass + " / FAIL=" + fail);
  if (failures.length) {
    console.log("失敗項目:");
    failures.forEach((f) => console.log("  - " + f));
  }
  console.log("========================================");
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => {
  console.error("テスト実行エラー:", e);
  process.exit(1);
});
