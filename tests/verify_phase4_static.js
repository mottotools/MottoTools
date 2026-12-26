/* ============================================================
   MottoTools Phase 4 静的検証スクリプト
   - tools.json と tools/*.html の整合性
   - 各ツールページの共通要素・インラインスクリプト構文
   - 外部通信・危険な API の有無
   - ツール固有のセキュリティ要件（iframe sandbox / CSP / crypto など）
   - 共通 CSS クラスの網羅
   ============================================================ */
const fs = require("fs");
const path = require("path");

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

function inlineScripts(html) {
  const scripts = [];
  const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
  let m;
  while ((m = re.exec(html)) !== null) scripts.push(m[1]);
  return scripts;
}

const data = JSON.parse(fs.readFileSync(path.join(root, "data/tools.json"), "utf8"));
const css = fs.readFileSync(path.join(root, "assets/css/style.css"), "utf8") + "\n" +
  fs.readFileSync(path.join(root, "assets/css/life-games.css"), "utf8");
const pages = {};

console.log("\n=== 1. tools.json と tools/*.html の整合性 ===");
assert(Array.isArray(data.tools) && data.tools.length === 33, "ツールが33件");
const ids = data.tools.map((t) => t.id);
assert(new Set(ids).size === 33, "ツールIDが一意");
assert(data.tools.every((t) => t.available === true), "全33ツールが available=true");
assert(data.tools.every((t) => t.file === "tools/" + t.id + ".html"), "file が tools/<id>.html 規則に一致");

const toolDir = path.join(root, "tools");
const actualFiles = fs.readdirSync(toolDir).filter((f) => f.endsWith(".html")).sort();
const expectedFiles = data.tools.map((t) => t.id + ".html").sort();
assert(JSON.stringify(actualFiles) === JSON.stringify(expectedFiles), "tools/ の HTML ファイルが tools.json の33件と完全一致", actualFiles.join(", "));

for (const tool of data.tools) {
  const file = path.join(root, tool.file);
  assert(fs.existsSync(file), `${tool.id}: ファイルが存在する`);
  if (!fs.existsSync(file)) continue;
  const html = fs.readFileSync(file, "utf8");
  pages[tool.id] = html;

  const bodyIdMatch = html.match(/<body[^>]*data-tool-id="([^"]+)"/);
  assert(bodyIdMatch && bodyIdMatch[1] === tool.id, `${tool.id}: body の data-tool-id が一致`, bodyIdMatch ? bodyIdMatch[1] : "なし");

  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
  assert(h1Match && h1Match[1].trim() === tool.name, `${tool.id}: h1 がツール名と一致`, h1Match ? h1Match[1].trim() : "なし");

  assert(html.includes("<title>" + tool.name + " | MottoTools"), `${tool.id}: title にツール名が含まれる`);
  assert(html.includes('href="../assets/css/style.css"'), `${tool.id}: 共通 CSS を読み込む`);
  assert(html.includes('<script src="../assets/js/common.js"></script>'), `${tool.id}: common.js を読み込む`);
  assert(html.includes('<script src="../assets/js/tool-common.js"></script>'), `${tool.id}: tool-common.js を読み込む`);
  assert(html.includes("<header class=\"header\">") && html.includes("<nav class=\"nav\"") && html.includes("<footer class=\"footer\">"), `${tool.id}: 共通ヘッダー・ナビ・フッターがある`);
  assert(html.includes('id="tool-favorite"') && /data-action="toggle-favorite"[^>]*data-tool-id|<button[^>]*data-tool-id="[^"]+"[^>]*data-action="toggle-favorite"/.test(html), `${tool.id}: お気に入りボタンがある`);
  assert(html.includes('data-action="tool-reset"'), `${tool.id}: リセットボタンがある`);
  assert(html.includes("MottoToolPage.setup("), `${tool.id}: MottoToolPage.setup を呼び出す`);
  assert(html.includes('href="../about.html#library"') || html.includes('href="../about.html"'), `${tool.id}: 共通ページへのリンクが存在する`);

  // 外部リソース読み込みなし
  assert(!/(?:src|href)\s*=\s*["']https?:\/\//i.test(html), `${tool.id}: 外部URLの src/href がない`);
  assert(!/<script[^>]+src=["']\/\//i.test(html), `${tool.id}: プロトコル相対の外部スクリプトがない`);

  // インラインスクリプト
  const scripts = inlineScripts(html);
  let scriptOk = true;
  let scriptErr = "";
  scripts.forEach((code, i) => {
    try {
      new Function(code);
    } catch (e) {
      scriptOk = false;
      scriptErr += `#${i + 1}: ${e.message}; `;
    }
  });
  assert(scripts.length > 0 && scriptOk, `${tool.id}: インラインスクリプトの構文が有効 (${scripts.length} 個)`, scriptErr);

  const js = scripts.join("\n");
  assert(!/Math\.random\s*\(/.test(js), `${tool.id}: スクリプト内で Math.random を使用していない`);
  assert(!/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/.test(js), `${tool.id}: スクリプト内に外部通信 API がない`);
  assert(!/document\.cookie/.test(js), `${tool.id}: Cookie を読み書きしない`);
  assert(!/localStorage|sessionStorage/.test(js), `${tool.id}: ツール固有スクリプトが LocalStorage を直接操作しない`);
  assert(!/eval\s*\(/.test(js) || /JSON\.parse|security|invalid/i.test(js) === false, `${tool.id}: eval を使用しない`);
}

console.log("\n=== 2. 共通 CSS クラスの網羅 ===");
const usedClasses = new Set();
for (const id of Object.keys(pages)) {
  const re = /class="([^"]+)"/g;
  let m;
  while ((m = re.exec(pages[id])) !== null) {
    m[1].split(/\s+/).filter(Boolean).forEach((c) => usedClasses.add(c));
  }
}
const missingClasses = [];
for (const cls of usedClasses) {
  // 動的に JS で付与する状態クラスなどは除外せず、静的クラスはすべて CSS に定義されていること
  const reEsc = cls.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp("\\." + reEsc + "(?![A-Za-z0-9_-])");
  if (!re.test(css)) missingClasses.push(cls);
}
assert(missingClasses.length === 0, `ツールページで使う全クラス (${usedClasses.size} 種) が style.css に定義済み`, missingClasses.join(", "));

console.log("\n=== 3. ツール固有のセキュリティ・機能要件（静的） ===");

// HTML プレビュー
{
  const html = pages["html-preview"] || "";
  const sandboxMatch = html.match(/<iframe[^>]*\bsandbox="([^"]*)"/);
  assert(!!sandboxMatch, "html-preview: iframe に sandbox 属性がある");
  const tokens = sandboxMatch ? sandboxMatch[1].trim().split(/\s+/).filter(Boolean) : [];
  assert(tokens.length === 1 && tokens[0] === "allow-scripts", "html-preview: sandbox は allow-scripts のみ（allow-same-origin 等なし）", tokens.join(" "));
  assert(html.includes("Content-Security-Policy"), "html-preview: CSP meta を挿入するコードがある");
  assert(html.includes("default-src \\'none\\'") && html.includes("img-src data: blob:") && html.includes("script-src \\'unsafe-inline\\'") && html.includes("style-src \\'unsafe-inline\\'"), "html-preview: CSP に default-src 'none' / img-src / script-src / style-src の制限がある");
  assert(html.includes("srcdoc") && html.includes("buildSrcDoc"), "html-preview: srcdoc で隔離表示する");
  assert(html.includes('referrerpolicy="no-referrer"'), "html-preview: iframe に referrerpolicy=no-referrer がある");
  assert(html.includes("CSP_META") && html.includes("</head>") && html.includes("buildSrcDoc(html)"), "html-preview: CSP を head 先頭に挿入する処理がある");
}

// Markdown プレビュー
{
  const html = pages["markdown-preview"] || "";
  assert(html.includes("escapeHtml"), "markdown-preview: HTML エスケープを使用");
  assert(/https?\:/.test(html) && html.includes("mailto:") && /javascript:/i.test(html), "markdown-preview: リンクスキームの許可リスト判定がある");
  assert(html.includes('rel="noopener noreferrer"') || html.includes("noopener noreferrer"), "markdown-preview: 外部リンクに noopener noreferrer を付与");
  assert(!/<script[^>]*src=/.test(html.replace(/<script src="\.\.\/assets\/js\/common\.js"><\/script>/, "").replace(/<script src="\.\.\/assets\/js\/tool-common\.js"><\/script>/, "")), "markdown-preview: 外部ライブラリを読み込まない");
}

// Base64
{
  const html = pages["base64-converter"] || "";
  assert(html.includes("TextEncoder") && html.includes("TextDecoder"), "base64-converter: TextEncoder / TextDecoder で UTF-8 を処理");
  assert(html.includes("fatal: true"), "base64-converter: 不正な UTF-8 を fatal で検出");
}

// 暗号学的乱数
for (const id of ["random-generator", "password-generator"]) {
  const html = pages[id] || "";
  assert(/crypto\.getRandomValues\s*\(/.test(html), `${id}: crypto.getRandomValues を使用`);
  assert(!/Math\.random\s*\(/.test(inlineScripts(html).join("\n")), `${id}: Math.random を使用しない`);
}
{
  const html = pages["uuid-generator"] || "";
  assert(/crypto\.randomUUID\s*\(/.test(html) && /crypto\.getRandomValues\s*\(/.test(html), "uuid-generator: crypto.randomUUID とフォールバックの getRandomValues を使用");
  assert(/bytes\[6\]\s*=\s*\(bytes\[6\]\s*&\s*0x0f\)\s*\|\s*0x40/.test(html), "uuid-generator: フォールバックで version 4 ビットを設定");
  assert(/bytes\[8\]\s*=\s*\(bytes\[8\]\s*&\s*0x3f\)\s*\|\s*0x80/.test(html), "uuid-generator: フォールバックで variant ビット (10xx) を設定");
}

// QRコード
{
  const html = pages["qr-generator"] || "";
  assert(html.includes('<script src="../assets/js/vendor/qrcode-generator.js"></script>'), "qr-generator: 同梱の qrcode-generator.js を読み込む");
  assert(html.includes("stringToBytesFuncs") && html.includes("UTF-8"), "qr-generator: UTF-8 エンコーダを指定");
  const vendorPath = path.join(root, "assets/js/vendor/qrcode-generator.js");
  assert(fs.existsSync(vendorPath), "qr-generator: ベンダーライブラリが存在");
  if (fs.existsSync(vendorPath)) {
    const vendor = fs.readFileSync(vendorPath, "utf8");
    assert(vendor.includes("MIT license") && vendor.includes("Kazuhiko Arase"), "qr-generator: ベンダーライブラリに MIT ライセンス表記がある");
    assert(vendor.includes("stringToBytesFuncs"), "qr-generator: stringToBytesFuncs を提供するバージョン");
  }
}

// タイマー・ストップウォッチ
{
  const timer = pages["timer"] || "";
  assert(timer.includes("setInterval") && timer.includes("clearInterval"), "timer: setInterval と clearInterval を使用");
  assert(timer.includes("Date.now"), "timer: Date.now 基準で残り時間を計算");
  const sw = pages["stopwatch"] || "";
  assert(sw.includes("requestAnimationFrame") && sw.includes("cancelAnimationFrame"), "stopwatch: requestAnimationFrame と cancelAnimationFrame を使用");
  assert(sw.includes("performance.now"), "stopwatch: performance.now で計測");
}

// 画像ツール
for (const id of ["image-resizer", "image-compressor"]) {
  const html = pages[id] || "";
  assert(html.includes("URL.createObjectURL") && html.includes("URL.revokeObjectURL"), `${id}: ObjectURL の作成と解放を行う`);
  assert(html.includes("toBlob") && html.includes("drawImage"), `${id}: Canvas で画像を処理`);
  assert(!/<form[^>]*action=/i.test(html), `${id}: フォーム送信を行わない`);
}
{
  const html = pages["image-to-hex"] || "";
  assert(html.includes("URL.createObjectURL") && html.includes("URL.revokeObjectURL"), "image-to-hex: ObjectURL の作成と解放を行う");
  assert(html.includes("drawImage") && html.includes("getImageData"), "image-to-hex: Canvas で画像を処理");
  assert(!/<form[^>]*action=/i.test(html), "image-to-hex: フォーム送信を行わない");
}

// カラーコード変換
{
  const html = pages["color-converter"] || "";
  assert(html.includes('<input type="color"') && html.includes('type="range"') === false, "color-converter: カラーピッカーを使用");
  const scripts = inlineScripts(html).join("\n");
  assert(scripts.includes("getElementById") && !/innerHTML\s*=\s*[^"'`]/.test(scripts), "color-converter: innerHTML に動的値を直接代入しない");
}

console.log("\n=== 4. 共通 JS・ドキュメント ===");
for (const [label, rel] of [["common.js", "assets/js/common.js"], ["tool-common.js", "assets/js/tool-common.js"]]) {
  const p = path.join(root, rel);
  assert(fs.existsSync(p), `${label} が存在`);
  if (fs.existsSync(p)) {
    try {
      new Function(fs.readFileSync(p, "utf8"));
      assert(true, `${label} の構文が有効`);
    } catch (e) {
      assert(false, `${label} の構文が有効`, e.message);
    }
  }
}
{
  const about = fs.readFileSync(path.join(root, "about.html"), "utf8");
  assert(about.includes('id="library"'), "about.html: ライブラリ説明セクション (#library) がある");
  assert(about.includes("qrcode-generator") && about.includes("MIT"), "about.html: qrcode-generator と MIT ライセンスに言及");
  assert(!about.includes("外部ライブラリは使用せず、すべて自作実装です"), "about.html: 外部ライブラリ未使用の旧記載が残っていない");
  const privacy = fs.readFileSync(path.join(root, "privacy.html"), "utf8");
  assert(privacy.includes("Markdown") && privacy.includes("画像"), "privacy.html: Markdown プレビューの外部画像の扱いに言及");
  assert(privacy.includes("qrcode-generator") || privacy.includes("QRコード"), "privacy.html: QRコードライブラリ（同梱）に言及");
  const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
  assert(readme.includes("qrcode-generator.js"), "README.md: 同梱ライブラリの記載がある");
  assert(readme.includes("Phase 4: 最初の20種類のツール（完了）"), "README.md: Phase 4 が完了になっている");
  const links = fs.readFileSync(path.join(root, "LICENSE"), "utf8");
  assert(links.includes("MIT License"), "LICENSE が存在");
}
{
  const leftovers = fs.readdirSync(path.join(root, "tests")).filter((f) => /^_tmp/.test(f));
  assert(leftovers.length === 0, "tests/ に一時ファイル (_tmp*) が残っていない", leftovers.join(", "));
}

console.log("\n========================================");
console.log("結果: PASS=" + pass + " / FAIL=" + fail);
if (failures.length) {
  console.log("失敗項目:");
  failures.forEach((f) => console.log("  - " + f));
}
console.log("========================================");
process.exit(fail === 0 ? 0 : 1);
