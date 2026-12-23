/* ============================================================
   MottoTools Phase 4 第2段階 A（7ツール）ブラウザ実動作テスト
   文章比較 / 文字変換 / HTMLプレビュー / Base64変換 /
   Markdownプレビュー / 割合計算 / 単位変換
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

function setValueExpr(selector, value, eventName = "input") {
  return `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) throw new Error("missing element: " + ${JSON.stringify(selector)});
    el.value = ${JSON.stringify(value)};
    el.dispatchEvent(new Event(${JSON.stringify(eventName)}, { bubbles: true }));
    return el.value;
  })()`;
}

function setCheckedExpr(selector, checked) {
  return `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) throw new Error("missing element: " + ${JSON.stringify(selector)});
    el.checked = ${checked ? "true" : "false"};
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return el.checked;
  })()`;
}

function clickExpr(selector) {
  return `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) throw new Error("missing element: " + ${JSON.stringify(selector)});
    if (el.disabled) throw new Error("element is disabled: " + ${JSON.stringify(selector)});
    el.click();
    return true;
  })()`;
}

(async () => {
  const b = await launchBrowser();
  console.log("Chrome:", b.chromePath);
  console.log("Server:", b.baseUrl);
  console.log("Clipboard permission granted:", b.clipboardGranted);

  /* ------------------------------------------------------------
     共通確認（16ツール）
     ------------------------------------------------------------ */
  console.log("\n=== Common: 16 tools (header / favorite / recent / responsive / network) ===");

  const commonTools = [
    { id: "text-comparison", name: "文章比較" },
    { id: "text-converter", name: "文字変換" },
    { id: "html-preview", name: "HTMLプレビュー" },
    { id: "base64-converter", name: "Base64変換" },
    { id: "markdown-preview", name: "Markdownプレビュー" },
    { id: "percentage-calculator", name: "割合計算" },
    { id: "unit-converter", name: "単位変換" },
    { id: "timer", name: "タイマー" },
    { id: "stopwatch", name: "ストップウォッチ" },
    { id: "random-generator", name: "乱数生成" },
    { id: "uuid-generator", name: "UUID生成" },
    { id: "password-generator", name: "パスワード生成" },
    { id: "qr-generator", name: "QRコード生成" },
    { id: "color-converter", name: "カラーコード変換" },
    { id: "image-resizer", name: "画像リサイズ" },
    { id: "image-compressor", name: "画像圧縮" },
  ];

  await b.navigate("index.html");
  await b.evaluate("localStorage.clear()");

  for (const tool of commonTools) {
    console.log(`\n-- Common tool checks: ${tool.id} --`);
    await b.navigate(`tools/${tool.id}.html`);
    await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);
    await b.waitFor(`performance.getEntriesByType("resource").some(r => r.name.includes("data/tools.json"))`);
    await sleep(120);

    const info = await b.evaluate(`({
      title: document.title,
      h1: document.querySelector("h1").textContent.trim(),
      toolId: document.body.getAttribute("data-tool-id"),
      navActive: Array.from(document.querySelectorAll(".nav__link--active")).map(a => a.textContent.trim()),
      favPressed: document.getElementById("tool-favorite").getAttribute("aria-pressed"),
      recent: localStorage.getItem("motto_tools_recent"),
      hasReset: !!document.querySelector('[data-action="tool-reset"]'),
      hasHeader: !!document.querySelector("header.header"),
      hasFooter: !!document.querySelector("footer.footer"),
      hasNav: !!document.querySelector("nav.nav"),
    })`);
    check(`${tool.id}: title contains tool name`, info.title.includes(tool.name), info.title);
    check(`${tool.id}: h1 matches tool name`, info.h1 === tool.name, info.h1);
    check(`${tool.id}: body data-tool-id matches`, info.toolId === tool.id, String(info.toolId));
    check(`${tool.id}: header/nav/footer exist`, info.hasHeader && info.hasNav && info.hasFooter);
    check(`${tool.id}: nav marks tools link active`, info.navActive.length === 1 && info.navActive[0].includes("ツール一覧"), info.navActive.join(","));
    check(`${tool.id}: reset button exists`, info.hasReset);
    check(`${tool.id}: recorded in recent history`, JSON.parse(info.recent || "[]")[0] === tool.id, String(info.recent));
    check(`${tool.id}: favorite initial state is off`, info.favPressed === "false", String(info.favPressed));

    // モバイル幅（375px）で横スクロールが発生しないこと
    await b.setViewport(375, 812);
    const overflow = await b.evaluate(`({ inner: window.innerWidth, doc: document.documentElement.scrollWidth, body: document.body.scrollWidth })`);
    check(`${tool.id}: no horizontal overflow at 375px`, overflow.doc <= overflow.inner + 1 && overflow.body <= overflow.inner + 1, JSON.stringify(overflow));
    await b.setViewport(null, null);

    // お気に入り切り替え
    await b.evaluate(clickExpr("#tool-favorite"));
    await sleep(80);
    let favState = await b.evaluate(`({
      pressed: document.getElementById("tool-favorite").getAttribute("aria-pressed"),
      active: document.getElementById("tool-favorite").classList.contains("btn--favorite--active"),
      store: localStorage.getItem("motto_tools_favorites")
    })`);
    check(`${tool.id}: favorite turns on`, favState.pressed === "true" && favState.active && JSON.parse(favState.store || "[]").includes(tool.id), JSON.stringify(favState));
    await b.evaluate(clickExpr("#tool-favorite"));
    await sleep(80);
    favState = await b.evaluate(`({
      pressed: document.getElementById("tool-favorite").getAttribute("aria-pressed"),
      active: document.getElementById("tool-favorite").classList.contains("btn--favorite--active"),
      store: localStorage.getItem("motto_tools_favorites")
    })`);
    check(`${tool.id}: favorite turns off`, favState.pressed === "false" && !favState.active && !JSON.parse(favState.store || "[]").includes(tool.id), JSON.stringify(favState));

    const external = b.state.requests.filter((u) => /^https?:/i.test(u) && !u.startsWith(b.baseUrl));
    check(`${tool.id}: no external network requests`, external.length === 0, external.join(", "));
    check(`${tool.id}: no uncaught JS exceptions`, b.state.exceptions.length === 0, b.state.exceptions.join(" | "));
    check(`${tool.id}: no console errors`, b.state.consoleErrors.length === 0, b.state.consoleErrors.join(" | "));
  }

  /* ------------------------------------------------------------
     1. 文章比較
     ------------------------------------------------------------ */
  console.log("\n=== Tool: text-comparison ===");
  await b.navigate("tools/text-comparison.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);

  const readDiff = () => b.evaluate(`({
    added: document.getElementById("diff-added").textContent,
    removed: document.getElementById("diff-removed").textContent,
    equal: document.getElementById("diff-equal").textContent,
    resultHidden: document.getElementById("diff-result").hidden,
    placeholderHidden: document.getElementById("diff-placeholder").hidden,
    errorText: document.getElementById("diff-error").textContent,
    copyDisabled: document.getElementById("diff-copy").disabled,
    viewClass: document.getElementById("diff-view").className,
    viewText: document.getElementById("diff-view").textContent,
    modeLabel: document.getElementById("diff-mode-label").textContent,
    addedRows: document.querySelectorAll(".diff-line--added").length,
    removedRows: document.querySelectorAll(".diff-line--removed").length,
    equalRows: document.querySelectorAll(".diff-line--equal").length,
    insCount: document.querySelectorAll("#diff-view ins").length,
    delCount: document.querySelectorAll("#diff-view del").length,
    childTags: Array.from(document.querySelectorAll("#diff-view *")).map(e => e.tagName.toLowerCase()),
    a: document.getElementById("diff-a").value,
    b: document.getElementById("diff-b").value,
    mode: document.getElementById("diff-mode").value
  })`);

  // 両方空 → エラー
  await b.evaluate(clickExpr("#diff-run"));
  await sleep(50);
  let df = await readDiff();
  check("diff: both empty shows error", df.errorText.includes("比較する文章を入力してください") && df.resultHidden && df.copyDisabled, JSON.stringify(df));
  check("diff: initial placeholder visible", df.placeholderHidden === false);

  // 行単位比較
  await b.evaluate(setValueExpr("#diff-a", "apple\nbanana\ncherry"));
  await b.evaluate(setValueExpr("#diff-b", "apple\nblueberry\ncherry"));
  await b.evaluate(clickExpr("#diff-run"));
  await sleep(50);
  df = await readDiff();
  check("diff: line mode counts added/removed/equal", df.added === "1" && df.removed === "1" && df.equal === "2", JSON.stringify({ added: df.added, removed: df.removed, equal: df.equal }));
  check("diff: line mode rows rendered", df.addedRows === 1 && df.removedRows === 1 && df.equalRows === 2 && df.resultHidden === false && df.placeholderHidden === true, JSON.stringify({ a: df.addedRows, r: df.removedRows, e: df.equalRows }));
  check("diff: line mode view shows removed banana and added blueberry", df.viewText.includes("banana") && df.viewText.includes("blueberry") && df.modeLabel === "行単位", df.viewText);
  check("diff: copy enabled after compare", df.copyDisabled === false);

  // コピー
  await b.evaluate(clickExpr("#diff-copy"));
  await sleep(120);
  let clip = await b.evaluate("navigator.clipboard.readText()");
  clip = clip.replace(/\r\n/g, "\n");
  check("diff: copy summary to clipboard", clip.includes("文章比較の結果（行単位）") && clip.includes("追加: 1") && clip.includes("削除: 1") && clip.includes("共通: 2"), clip);

  // 文字単位比較（日本語含む）
  await b.evaluate(setValueExpr("#diff-mode", "char", "change"));
  await b.evaluate(setValueExpr("#diff-a", "日本語のテスト"));
  await b.evaluate(setValueExpr("#diff-b", "日本語でテスト"));
  await b.evaluate(clickExpr("#diff-run"));
  await sleep(50);
  df = await readDiff();
  check("diff: char mode counts (Japanese)", df.added === "1" && df.removed === "1" && df.equal === "6" && df.modeLabel === "文字単位", JSON.stringify({ added: df.added, removed: df.removed, equal: df.equal }));
  check("diff: char mode inline ins/del", df.viewClass.includes("diff-inline") && df.insCount === 1 && df.delCount === 1, JSON.stringify({ cls: df.viewClass, ins: df.insCount, del: df.delCount }));
  check("diff: char mode marks の/で", await b.evaluate(`document.querySelector("#diff-view del").textContent === "の" && document.querySelector("#diff-view ins").textContent === "で"`));

  // 同一テキスト
  await b.evaluate(setValueExpr("#diff-a", "同じ文章"));
  await b.evaluate(setValueExpr("#diff-b", "同じ文章"));
  await b.evaluate(clickExpr("#diff-run"));
  await sleep(50);
  df = await readDiff();
  check("diff: identical text = all equal", df.added === "0" && df.removed === "0" && df.equal === "4", JSON.stringify({ added: df.added, removed: df.removed, equal: df.equal }));

  // 絵文字・サロゲートペアを文字単位で扱える
  await b.evaluate(setValueExpr("#diff-a", "😀😃"));
  await b.evaluate(setValueExpr("#diff-b", "😀😄"));
  await b.evaluate(clickExpr("#diff-run"));
  await sleep(50);
  df = await readDiff();
  check("diff: char mode handles surrogate pairs as 1 char", df.added === "1" && df.removed === "1" && df.equal === "1", JSON.stringify({ added: df.added, removed: df.removed, equal: df.equal }));

  // XSS（HTMLタグはテキストとして表示）
  await b.evaluate(setValueExpr("#diff-mode", "line", "change"));
  await b.evaluate(setValueExpr("#diff-a", "<b>bold</b>\n<img src=x onerror=alert(1)>"));
  await b.evaluate(setValueExpr("#diff-b", "<b>BOLD</b>\n<img src=x onerror=alert(2)>"));
  await b.evaluate(clickExpr("#diff-run"));
  await sleep(50);
  df = await readDiff();
  check("diff: HTML tags are not interpreted as elements", !df.childTags.includes("b") && !df.childTags.includes("img") && df.viewText.includes("<b>bold</b>"), df.childTags.join(","));
  check("diff: no script execution via input", await b.evaluate("window.__diffXss === undefined"));
  check("diff: XSS text counted as plain text", df.added === "2" && df.removed === "2", JSON.stringify({ added: df.added, removed: df.removed }));

  // 入力変更で結果クリア
  await b.evaluate(setValueExpr("#diff-a", "changed"));
  df = await readDiff();
  check("diff: editing input clears old result", df.resultHidden === true && df.copyDisabled === true && df.placeholderHidden === false);

  // 入れ替え
  await b.evaluate(setValueExpr("#diff-a", "AAA"));
  await b.evaluate(setValueExpr("#diff-b", "BBB"));
  await b.evaluate(clickExpr("#diff-swap"));
  await sleep(50);
  df = await readDiff();
  check("diff: swap exchanges inputs and recomputes", df.a === "BBB" && df.b === "AAA" && df.resultHidden === false && df.added === "1" && df.removed === "1", JSON.stringify({ a: df.a, b: df.b, added: df.added, removed: df.removed }));

  // 長文（文字単位 2001 文字 → エラー、2000 文字 → OK）
  await b.evaluate(setValueExpr("#diff-mode", "char", "change"));
  await b.evaluate(setValueExpr("#diff-a", "あ".repeat(2001)));
  await b.evaluate(setValueExpr("#diff-b", "い".repeat(2001)));
  await b.evaluate(clickExpr("#diff-run"));
  await sleep(50);
  df = await readDiff();
  check("diff: char mode > 2000 chars rejected", df.errorText.includes("2,000文字まで") && df.resultHidden && df.copyDisabled, df.errorText);
  await b.evaluate(setValueExpr("#diff-a", "あ".repeat(2000)));
  await b.evaluate(setValueExpr("#diff-b", "あ".repeat(1999) + "い"));
  await b.evaluate(clickExpr("#diff-run"));
  await sleep(80);
  df = await readDiff();
  check("diff: char mode 2000 chars accepted", df.equal === "1,999" && df.added === "1" && df.removed === "1" && df.resultHidden === false, JSON.stringify({ equal: df.equal, added: df.added, removed: df.removed }));

  // 行数上限
  await b.evaluate(setValueExpr("#diff-mode", "line", "change"));
  await b.evaluate(setValueExpr("#diff-a", Array(3001).fill("x").join("\n")));
  await b.evaluate(setValueExpr("#diff-b", "x"));
  await b.evaluate(clickExpr("#diff-run"));
  await sleep(50);
  df = await readDiff();
  check("diff: line mode > 3000 lines rejected", df.errorText.includes("3,000行まで") && df.resultHidden, df.errorText);

  // リセット
  await b.evaluate(clickExpr('[data-action="tool-reset"]'));
  await sleep(80);
  df = await readDiff();
  check("diff: reset clears inputs/mode/result/error", df.a === "" && df.b === "" && df.mode === "line" && df.resultHidden && df.copyDisabled && df.errorText.trim() === "", JSON.stringify({ a: df.a, b: df.b, mode: df.mode, err: df.errorText }));
  check("diff: reset focuses first textarea", await b.evaluate("document.activeElement && document.activeElement.id") === "diff-a");
  check("diff: no exceptions / console errors", b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0, b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  /* ------------------------------------------------------------
     2. 文字変換
     ------------------------------------------------------------ */
  console.log("\n=== Tool: text-converter ===");
  await b.navigate("tools/text-converter.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);

  const readConv = () => b.evaluate(`({
    input: document.getElementById("conv-input").value,
    mode: document.getElementById("conv-mode").value,
    output: document.getElementById("conv-output").value,
    meta: document.getElementById("conv-meta").textContent,
    copyDisabled: document.getElementById("conv-copy").disabled
  })`);

  let cv = await readConv();
  check("conv: initial output empty and copy disabled", cv.output === "" && cv.copyDisabled === true && cv.mode === "upper", JSON.stringify(cv));

  await b.evaluate(setValueExpr("#conv-input", "Hello World 123"));
  cv = await readConv();
  check("conv: uppercase realtime conversion", cv.output === "HELLO WORLD 123" && cv.copyDisabled === false, cv.output);
  check("conv: meta shows char count", cv.meta === "15 文字", cv.meta);

  await b.evaluate(setValueExpr("#conv-mode", "lower", "change"));
  cv = await readConv();
  check("conv: lowercase conversion", cv.output === "hello world 123", cv.output);

  await b.evaluate(setValueExpr("#conv-mode", "hiragana", "change"));
  await b.evaluate(setValueExpr("#conv-input", "ひらがな カタカナ 漢字"));
  cv = await readConv();
  check("conv: hiragana to katakana", cv.output === "ヒラガナ カタカナ 漢字", cv.output);

  await b.evaluate(setValueExpr("#conv-mode", "katakana", "change"));
  await b.evaluate(setValueExpr("#conv-input", "ヒラガナ ひらがな 漢字"));
  cv = await readConv();
  check("conv: katakana to hiragana", cv.output === "ひらがな ひらがな 漢字", cv.output);

  await b.evaluate(setValueExpr("#conv-mode", "zenkaku-to-hankaku", "change"));
  await b.evaluate(setValueExpr("#conv-input", "ＡＢＣ１２３　！＠＃ ガギグゲゴ パピプペポ"));
  cv = await readConv();
  check("conv: zenkaku to hankaku (ASCII + kana + dakuten)", cv.output === "ABC123 !@# ｶﾞｷﾞｸﾞｹﾞｺﾞ ﾊﾟﾋﾟﾌﾟﾍﾟﾎﾟ", cv.output);

  await b.evaluate(setValueExpr("#conv-mode", "hankaku-to-zenkaku", "change"));
  await b.evaluate(setValueExpr("#conv-input", "ABC123 !@# ｶﾞｷﾞｸﾞｹﾞｺﾞ ﾊﾟﾋﾟﾌﾟﾍﾟﾎﾟ"));
  cv = await readConv();
  check("conv: hankaku to zenkaku (ASCII + kana + dakuten)", cv.output === "ＡＢＣ１２３　！＠＃　ガギグゲゴ　パピプペポ", cv.output);

  // コピー
  await b.evaluate(clickExpr("#conv-copy"));
  await sleep(120);
  clip = await b.evaluate("navigator.clipboard.readText()");
  check("conv: copy writes converted text", clip === "ＡＢＣ１２３　！＠＃　ガギグゲゴ　パピプペポ", clip);

  // 長文
  await b.evaluate(setValueExpr("#conv-mode", "hiragana", "change"));
  await b.evaluate(setValueExpr("#conv-input", "あ".repeat(5000)));
  cv = await readConv();
  check("conv: long text (5000 chars) converted", cv.output === "ア".repeat(5000) && cv.meta === "5,000 文字", cv.meta);

  // 空入力
  await b.evaluate(setValueExpr("#conv-input", ""));
  cv = await readConv();
  check("conv: empty input clears output and disables copy", cv.output === "" && cv.copyDisabled === true && cv.meta === "");

  // リセット
  await b.evaluate(setValueExpr("#conv-input", "abc"));
  await b.evaluate(clickExpr('[data-action="tool-reset"]'));
  await sleep(80);
  cv = await readConv();
  check("conv: reset clears input/output and restores mode", cv.input === "" && cv.output === "" && cv.mode === "upper" && cv.copyDisabled === true, JSON.stringify(cv));
  check("conv: reset focuses input", await b.evaluate("document.activeElement && document.activeElement.id") === "conv-input");
  check("conv: no exceptions / console errors", b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0, b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  /* ------------------------------------------------------------
     3. HTMLプレビュー
     ------------------------------------------------------------ */
  console.log("\n=== Tool: html-preview ===");
  await b.navigate("tools/html-preview.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);
  await sleep(80);

  const readHp = () => b.evaluate(`({
    input: document.getElementById("hp-input").value,
    srcdoc: document.getElementById("hp-frame").getAttribute("srcdoc") || "",
    sandbox: document.getElementById("hp-frame").getAttribute("sandbox"),
    status: document.getElementById("hp-status").textContent,
    error: document.getElementById("hp-error").textContent,
    copyDisabled: document.getElementById("hp-copy").disabled
  })`);

  let hp = await readHp();
  check("hp: initial placeholder shown in srcdoc", hp.srcdoc.includes("HTMLコードを入力して") && hp.copyDisabled === true && hp.input === "", JSON.stringify({ status: hp.status, copy: hp.copyDisabled }));
  check("hp: iframe sandbox is exactly allow-scripts", hp.sandbox === "allow-scripts", String(hp.sandbox));

  // 空で更新 → エラー
  await b.evaluate(clickExpr("#hp-update"));
  await sleep(50);
  hp = await readHp();
  check("hp: empty update shows error", hp.error.includes("プレビューするHTMLを入力してください") && hp.srcdoc.includes("HTMLコードを入力して"), hp.error);

  // 通常のHTML
  await b.evaluate(setValueExpr("#hp-input", "<h1>Hello</h1>\n<p>日本語</p>"));
  hp = await readHp();
  check("hp: editing sets status and enables copy", hp.status.includes("内容が変更されました") && hp.copyDisabled === false, hp.status);
  await b.evaluate(clickExpr("#hp-update"));
  await sleep(100);
  hp = await readHp();
  check("hp: update injects content and CSP meta into srcdoc", hp.srcdoc.includes("<h1>Hello</h1>") && hp.srcdoc.includes('http-equiv="Content-Security-Policy"') && hp.srcdoc.includes("default-src &#39;none&#39;") || (hp.srcdoc.includes("<h1>Hello</h1>") && hp.srcdoc.includes("Content-Security-Policy")), hp.srcdoc.slice(0, 300));
  check("hp: CSP is injected inside head", /<head[^>]*>[\s\S]*<meta http-equiv="Content-Security-Policy"[^>]*>[\s\S]*<\/head>/.test(hp.srcdoc), hp.srcdoc.slice(0, 300));
  check("hp: update clears error and sets status", hp.error.trim() === "" && hp.status.includes("プレビューを更新しました") && hp.status.includes("25 文字"), hp.status);

  // コピー
  await b.evaluate(clickExpr("#hp-copy"));
  await sleep(120);
  clip = await b.evaluate("navigator.clipboard.readText()");
  clip = clip.replace(/\r\n/g, "\n");
  check("hp: copy copies input HTML to clipboard", clip === "<h1>Hello</h1>\n<p>日本語</p>", clip);

  // fragment（html/head なし）でも CSP を注入
  await b.evaluate(setValueExpr("#hp-input", "<p>fragment</p>"));
  await b.evaluate(clickExpr("#hp-update"));
  await sleep(80);
  hp = await readHp();
  check("hp: fragment HTML gets HTML+head+CSP wrapper", hp.srcdoc.includes("Content-Security-Policy") && hp.srcdoc.includes("<body><p>fragment</p></body>"), hp.srcdoc);

  // サンプル
  await b.evaluate(clickExpr("#hp-sample"));
  await sleep(80);
  hp = await readHp();
  check("hp: sample button fills textarea and preview", hp.input.includes("MottoTools") && hp.srcdoc.includes("こんにちは、MottoTools！") && hp.copyDisabled === false, hp.status);

  // セキュリティ: 外部通信・親ページへのアクセスを試みる HTML を入れても遮断される
  const probeUrl = `${b.baseUrl}/__csp_probe__`;
  const malicious = [
    "<!DOCTYPE html><html><head><title>probe</title></head><body>",
    "<img src=\"" + probeUrl + "/img.png\">",
    "<script>",
    "  try { fetch('" + probeUrl + "/fetch'); } catch (e) {}",
    "  try { var x = new XMLHttpRequest(); x.open('GET', '" + probeUrl + "/xhr'); x.send(); } catch (e) {}",
    "  try { window.parent.__hpXss = 1; } catch (e) {}",
    "  try { document.body.setAttribute('data-script-ran', 'yes'); } catch (e) {}",
    "</script>",
    "<img src=x onerror=\"try{window.parent.__hpXss=2}catch(e){}\">",
    "</body></html>",
  ].join("\n");
  await b.evaluate(setValueExpr("#hp-input", malicious));
  b.state.requests.length = 0;
  await b.evaluate(clickExpr("#hp-update"));
  await sleep(700);
  const probeRequests = b.state.requests.filter((u) => u.includes("__csp_probe__"));
  check("hp: CSP blocks iframe network requests (img/fetch/XHR)", probeRequests.length === 0, probeRequests.join(", "));
  check("hp: sandboxed script cannot touch parent page", await b.evaluate("window.__hpXss === undefined"));
  check("hp: parent page still intact", await b.evaluate("document.getElementById('hp-frame') !== null && document.getElementById('hp-update') !== null"));
  check("hp: sandbox attribute never includes allow-same-origin or top-navigation", await b.evaluate(`(() => { const s = document.getElementById("hp-frame").getAttribute("sandbox"); return s.trim().split(/\\s+/).join(" ") === "allow-scripts"; })()`));
  const externalAfter = b.state.requests.filter((u) => /^https?:/i.test(u) && !u.startsWith(b.baseUrl));
  check("hp: no external requests after malicious preview", externalAfter.length === 0, externalAfter.join(", "));

  // リセット
  await b.evaluate(clickExpr('[data-action="tool-reset"]'));
  await sleep(80);
  hp = await readHp();
  check("hp: reset restores empty input/placeholder/disabled copy", hp.input === "" && hp.srcdoc.includes("HTMLコードを入力して") && hp.copyDisabled === true && hp.status === "" && hp.error.trim() === "", JSON.stringify({ status: hp.status, copy: hp.copyDisabled }));
  check("hp: reset focuses textarea", await b.evaluate("document.activeElement && document.activeElement.id") === "hp-input");
  check("hp: no exceptions / console errors", b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0, b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  /* ------------------------------------------------------------
     4. Base64変換
     ------------------------------------------------------------ */
  console.log("\n=== Tool: base64-converter ===");
  await b.navigate("tools/base64-converter.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);

  const readB64 = () => b.evaluate(`({
    input: document.getElementById("b64-input").value,
    output: document.getElementById("b64-output").value,
    meta: document.getElementById("b64-meta").textContent,
    error: document.getElementById("b64-error").textContent,
    copyDisabled: document.getElementById("b64-copy").disabled
  })`);

  let b64 = await readB64();
  check("b64: initial output empty and copy disabled", b64.output === "" && b64.copyDisabled === true);

  // 空でエンコード
  await b.evaluate(clickExpr("#b64-encode"));
  await sleep(50);
  b64 = await readB64();
  check("b64: empty encode shows error", b64.error.includes("変換する文字列を入力してください") && b64.output === "" && b64.copyDisabled === true, b64.error);

  // ASCII encode / decode
  await b.evaluate(setValueExpr("#b64-input", "Hello"));
  await b.evaluate(clickExpr("#b64-encode"));
  await sleep(50);
  b64 = await readB64();
  check("b64: encode ASCII 'Hello'", b64.output === "SGVsbG8=" && b64.copyDisabled === false && b64.meta === "5 文字 → 8 文字", JSON.stringify({ out: b64.output, meta: b64.meta }));
  await b.evaluate(setValueExpr("#b64-input", "SGVsbG8="));
  await b.evaluate(clickExpr("#b64-decode"));
  await sleep(50);
  b64 = await readB64();
  check("b64: decode ASCII to 'Hello'", b64.output === "Hello" && b64.error.trim() === "", b64.output);

  // 日本語 encode / decode
  await b.evaluate(setValueExpr("#b64-input", "こんにちは世界"));
  await b.evaluate(clickExpr("#b64-encode"));
  await sleep(50);
  b64 = await readB64();
  check("b64: encode Japanese to UTF-8 Base64", b64.output === "44GT44KT44Gr44Gh44Gv5LiW55WM", b64.output);
  check("b64: Japanese encode meta counts chars", b64.meta === "7 文字 → 28 文字", b64.meta);

  await b.evaluate(setValueExpr("#b64-input", "44GT44KT44Gr44Gh44Gv5LiW55WM"));
  await b.evaluate(clickExpr("#b64-decode"));
  await sleep(50);
  b64 = await readB64();
  check("b64: decode Base64 to Japanese", b64.output === "こんにちは世界", b64.output);

  // コピー
  await b.evaluate(clickExpr("#b64-copy"));
  await sleep(120);
  clip = await b.evaluate("navigator.clipboard.readText()");
  check("b64: copy writes decoded text", clip === "こんにちは世界", clip);

  // 絵文字
  await b.evaluate(setValueExpr("#b64-input", "😀"));
  await b.evaluate(clickExpr("#b64-encode"));
  await sleep(50);
  b64 = await readB64();
  check("b64: encode emoji (surrogate pair, 4 bytes UTF-8)", b64.output === "8J+YgA==", b64.output);
  await b.evaluate(setValueExpr("#b64-input", "8J+YgA=="));
  await b.evaluate(clickExpr("#b64-decode"));
  await sleep(50);
  b64 = await readB64();
  check("b64: decode emoji", b64.output === "😀", b64.output);

  // 空白・パディングなし・URLセーフ
  await b.evaluate(setValueExpr("#b64-input", "SGVsbG8"));
  await b.evaluate(clickExpr("#b64-decode"));
  await sleep(50);
  b64 = await readB64();
  check("b64: decode accepts missing padding", b64.output === "Hello", b64.output);

  await b.evaluate(setValueExpr("#b64-input", " 44GT44KT\n44Gr44Gh \t44Gv5LiW55WM "));
  await b.evaluate(clickExpr("#b64-decode"));
  await sleep(50);
  b64 = await readB64();
  check("b64: decode ignores whitespace/newlines", b64.output === "こんにちは世界", b64.output);

  // URLセーフ文字（-_）を含む文字列: "?>?" は "Pz8/" → URLセーフ "Pz8_" は "???" ではなく "???" になるはず
  await b.evaluate(setValueExpr("#b64-input", "Pz8_"));
  await b.evaluate(clickExpr("#b64-decode"));
  await sleep(50);
  b64 = await readB64();
  check("b64: decode accepts URL-safe alphabet (- and _)", b64.output === "???", b64.output);

  // 不正入力
  await b.evaluate(setValueExpr("#b64-input", "!!!invalid!!!"));
  await b.evaluate(clickExpr("#b64-decode"));
  await sleep(50);
  b64 = await readB64();
  check("b64: invalid characters rejected", b64.error.includes("Base64文字列として認識できない文字") && b64.output === "" && b64.copyDisabled === true, b64.error);

  await b.evaluate(setValueExpr("#b64-input", "A"));
  await b.evaluate(clickExpr("#b64-decode"));
  await sleep(50);
  b64 = await readB64();
  check("b64: invalid length (mod 4 = 1) rejected", b64.error.includes("長さが正しくありません") && b64.output === "", b64.error);

  await b.evaluate(setValueExpr("#b64-input", "/w=="));
  await b.evaluate(clickExpr("#b64-decode"));
  await sleep(50);
  b64 = await readB64();
  check("b64: invalid UTF-8 bytes rejected", b64.error.includes("UTF-8として正しい文字列ではありません") && b64.output === "", b64.error);

  // 入力変更で出力クリア
  await b.evaluate(setValueExpr("#b64-input", "abc"));
  b64 = await readB64();
  check("b64: editing input clears output and error", b64.output === "" && b64.copyDisabled === true && b64.error.trim() === "");

  // 長文（日本語 3000 文字 → 9000 バイト → 12000 文字）
  await b.evaluate(setValueExpr("#b64-input", "あ".repeat(3000)));
  await b.evaluate(clickExpr("#b64-encode"));
  await sleep(100);
  b64 = await readB64();
  check("b64: long Japanese text encode", b64.output.length === 12000 && b64.output.startsWith("44GC"), String(b64.output.length));
  await b.evaluate(setValueExpr("#b64-input", b64.output));
  await b.evaluate(clickExpr("#b64-decode"));
  await sleep(150);
  b64 = await readB64();
  check("b64: long Japanese text round-trip", b64.output === "あ".repeat(3000), String(b64.output.length));

  // リセット
  await b.evaluate(clickExpr('[data-action="tool-reset"]'));
  await sleep(80);
  b64 = await readB64();
  check("b64: reset clears input/output/error", b64.input === "" && b64.output === "" && b64.copyDisabled === true && b64.error.trim() === "");
  check("b64: reset focuses input", await b.evaluate("document.activeElement && document.activeElement.id") === "b64-input");
  check("b64: no exceptions / console errors", b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0, b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  /* ------------------------------------------------------------
     5. Markdownプレビュー
     ------------------------------------------------------------ */
  console.log("\n=== Tool: markdown-preview ===");
  await b.navigate("tools/markdown-preview.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);

  const readMd = () => b.evaluate(`({
    input: document.getElementById("md-input").value,
    bodyHtml: document.getElementById("md-body").innerHTML,
    bodyText: document.getElementById("md-body").textContent,
    copyMdDisabled: document.getElementById("md-copy-md").disabled,
    copyHtmlDisabled: document.getElementById("md-copy-html").disabled,
    h1: Array.from(document.querySelectorAll("#md-body h1")).map(e => e.textContent),
    h2: Array.from(document.querySelectorAll("#md-body h2")).map(e => e.textContent),
    strong: Array.from(document.querySelectorAll("#md-body strong")).map(e => e.textContent),
    em: Array.from(document.querySelectorAll("#md-body em")).map(e => e.textContent),
    del: Array.from(document.querySelectorAll("#md-body del")).map(e => e.textContent),
    code: Array.from(document.querySelectorAll("#md-body code")).map(e => e.textContent),
    links: Array.from(document.querySelectorAll("#md-body a")).map(e => ({ href: e.getAttribute("href"), rel: e.getAttribute("rel"), target: e.getAttribute("target"), text: e.textContent })),
    imgs: Array.from(document.querySelectorAll("#md-body img")).map(e => e.getAttribute("src")),
    scripts: document.querySelectorAll("#md-body script").length,
    uls: document.querySelectorAll("#md-body ul").length,
    ols: document.querySelectorAll("#md-body ol").length,
    lis: Array.from(document.querySelectorAll("#md-body li")).map(e => e.textContent),
    quotes: Array.from(document.querySelectorAll("#md-body blockquote")).map(e => e.textContent.trim()),
    hrs: document.querySelectorAll("#md-body hr").length,
    pres: Array.from(document.querySelectorAll("#md-body pre code")).map(e => ({ text: e.textContent, lang: e.getAttribute("data-lang") })),
    paragraphs: document.querySelectorAll("#md-body p").length
  })`);

  let md = await readMd();
  check("md: initial placeholder and disabled copy buttons", md.bodyText.includes("Markdownを入力すると") && md.copyMdDisabled === true && md.copyHtmlDisabled === true, md.bodyHtml);

  // 見出し・強調・コード
  await b.evaluate(setValueExpr("#md-input", "# 見出し1\n\n**太字** と *斜体* と ~~取り消し~~ と `code`\n\n## 見出し2"));
  await sleep(50);
  md = await readMd();
  check("md: heading h1/h2 rendered", md.h1.length === 1 && md.h1[0] === "見出し1" && md.h2.length === 1 && md.h2[0] === "見出し2", JSON.stringify({ h1: md.h1, h2: md.h2 }));
  check("md: strong/em/del/code rendered", md.strong.includes("太字") && md.em.includes("斜体") && md.del.includes("取り消し") && md.code.includes("code"), JSON.stringify({ s: md.strong, e: md.em, d: md.del, c: md.code }));
  check("md: copy buttons enabled when input present", md.copyMdDisabled === false && md.copyHtmlDisabled === false);

  // リスト・引用・水平線・コードブロック
  const mdBlocks = [
    "- item1",
    "- item2",
    "",
    "1. first",
    "2. second",
    "",
    "> 引用のテスト",
    "",
    "---",
    "",
    "```js",
    "const x = 1 < 2 && 3 > 2;",
    "```",
  ].join("\n");
  await b.evaluate(setValueExpr("#md-input", mdBlocks));
  await sleep(50);
  md = await readMd();
  check("md: unordered list rendered", md.uls === 1 && md.lis.includes("item1") && md.lis.includes("item2"), JSON.stringify(md.lis));
  check("md: ordered list rendered", md.ols === 1 && md.lis.includes("first") && md.lis.includes("second"), JSON.stringify(md.lis));
  check("md: blockquote rendered", md.quotes.length === 1 && md.quotes[0] === "引用のテスト", JSON.stringify(md.quotes));
  check("md: horizontal rule rendered", md.hrs === 1);
  check("md: fenced code block escaped and keeps language", md.pres.length === 1 && md.pres[0].lang === "js" && md.pres[0].text === "const x = 1 < 2 && 3 > 2;", JSON.stringify(md.pres));

  // リンク
  await b.evaluate(setValueExpr("#md-input", "[Example](https://example.com/path?a=1&b=2)"));
  await sleep(50);
  md = await readMd();
  check("md: safe link rendered with rel/target", md.links.length === 1 && md.links[0].href === "https://example.com/path?a=1&b=2" && md.links[0].rel === "noopener noreferrer" && md.links[0].target === "_blank" && md.links[0].text === "Example", JSON.stringify(md.links));

  // XSS: 生HTML・javascript:・画像javascript:・onerror
  await b.evaluate(setValueExpr("#md-input", [
    "<script>window.__mdXss = 1;<\/script>",
    "",
    "<img src=x onerror=\"window.__mdXss = 2\">",
    "",
    "[click](javascript:alert(1))",
    "",
    "![img](javascript:alert(2))",
    "",
    "[data](data:text/html,<script>alert(1)<\/script>)",
    "",
    "**<svg onload=alert(1)>**",
  ].join("\n")));
  await sleep(100);
  md = await readMd();
  check("md: raw <script> is escaped, not executed", md.scripts === 0 && md.bodyText.includes("<script>window.__mdXss = 1;</script>"), JSON.stringify({ scripts: md.scripts, text: md.bodyText.slice(0, 120) }));
  check("md: raw <img onerror> becomes text (no img element)", md.imgs.length === 0 && md.bodyHtml.includes("&lt;img src=x onerror="), md.bodyHtml.slice(0, 200));
  check("md: javascript:/data: links rejected", md.links.length === 0, JSON.stringify(md.links));
  check("md: javascript: markdown image not rendered", md.imgs.length === 0);
  check("md: no XSS executed in parent page", await b.evaluate("window.__mdXss === undefined"));
  check("md: no unexpected elements (svg/iframe/object)", await b.evaluate("document.querySelectorAll('#md-body svg, #md-body iframe, #md-body object, #md-body embed').length === 0"));
  check("md: no external requests triggered", b.state.requests.filter((u) => /^https?:/i.test(u) && !u.startsWith(b.baseUrl)).length === 0);
  check("md: no exceptions after XSS attempt", b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0, b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  // サンプル
  await b.evaluate(clickExpr("#md-sample"));
  await sleep(80);
  md = await readMd();
  check("md: sample button loads sample Markdown", md.input.includes("# MottoTools Markdownプレビュー") && md.h1.includes("MottoTools Markdownプレビュー") && md.copyMdDisabled === false, JSON.stringify(md.h1));
  check("md: sample keeps raw HTML example as text", md.bodyText.includes("タグは無効") && md.bodyHtml.includes("&lt;b&gt;タグは無効&lt;/b&gt;"), md.bodyText.slice(-80));

  // コピー（Markdown / HTML）
  await b.evaluate(setValueExpr("#md-input", "# タイトル\n\n本文 **強調**"));
  await sleep(50);
  await b.evaluate(clickExpr("#md-copy-md"));
  await sleep(120);
  clip = (await b.evaluate("navigator.clipboard.readText()")).replace(/\r\n/g, "\n");
  check("md: copy Markdown copies source", clip === "# タイトル\n\n本文 **強調**", clip);
  await b.evaluate(clickExpr("#md-copy-html"));
  await sleep(120);
  clip = (await b.evaluate("navigator.clipboard.readText()")).replace(/\r\n/g, "\n");
  check("md: copy HTML copies generated HTML", clip.includes("<h1>タイトル</h1>") && clip.includes("<strong>強調</strong>"), clip);

  // 長文（日本語 2000 文字）
  await b.evaluate(setValueExpr("#md-input", "あ".repeat(2000)));
  await sleep(80);
  md = await readMd();
  check("md: long text (2000 Japanese chars) rendered as paragraph", md.paragraphs === 1 && md.bodyText.trim() === "あ".repeat(2000), String(md.bodyText.length));

  // 空入力に戻すとプレースホルダー
  await b.evaluate(setValueExpr("#md-input", ""));
  await sleep(50);
  md = await readMd();
  check("md: empty input restores placeholder and disables copy", md.bodyText.includes("Markdownを入力すると") && md.copyMdDisabled === true && md.copyHtmlDisabled === true);

  // リセット
  await b.evaluate(setValueExpr("#md-input", "# test"));
  await sleep(30);
  await b.evaluate(clickExpr('[data-action="tool-reset"]'));
  await sleep(80);
  md = await readMd();
  check("md: reset clears input and preview", md.input === "" && md.bodyText.includes("Markdownを入力すると") && md.copyMdDisabled === true && md.copyHtmlDisabled === true);
  check("md: reset focuses textarea", await b.evaluate("document.activeElement && document.activeElement.id") === "md-input");
  check("md: no exceptions / console errors at end", b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0, b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  /* ------------------------------------------------------------
     6. 割合計算
     ------------------------------------------------------------ */
  console.log("\n=== Tool: percentage-calculator ===");
  await b.navigate("tools/percentage-calculator.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);
  await sleep(60);

  const readPc = () => b.evaluate(`({
    mode: document.getElementById("pc-mode").value,
    a: document.getElementById("pc-a").value,
    b: document.getElementById("pc-b").value,
    labelA: document.getElementById("pc-label-a").textContent,
    labelB: document.getElementById("pc-label-b").textContent,
    value: document.getElementById("pc-result-value").textContent,
    unit: document.getElementById("pc-unit").textContent,
    detail: document.getElementById("pc-detail").textContent,
    copyText: document.getElementById("pc-copy-text").value,
    copyDisabled: document.getElementById("pc-copy").disabled,
    resultHidden: document.getElementById("pc-result-box").hidden,
    placeholderHidden: document.getElementById("pc-placeholder").hidden,
    error: document.getElementById("pc-error").textContent
  })`);

  const pcSet = async (mode, aVal, bVal) => {
    await b.evaluate(setValueExpr("#pc-mode", mode, "change"));
    await b.evaluate(setValueExpr("#pc-a", aVal));
    await b.evaluate(setValueExpr("#pc-b", bVal));
    await sleep(40);
  };

  let pc = await readPc();
  check("pc: initial mode ratio with empty result", pc.mode === "ratio" && pc.resultHidden === true && pc.copyDisabled === true && pc.labelA === "A: 比較する値" && pc.labelB === "B: 基準となる値", JSON.stringify(pc));

  await pcSet("ratio", "50", "200");
  pc = await readPc();
  check("pc: ratio 50/200 = 25%", pc.value === "25" && pc.unit === "%" && pc.copyDisabled === false && pc.resultHidden === false, JSON.stringify({ v: pc.value, u: pc.unit }));
  check("pc: ratio formula shown", pc.detail === "計算式: 50 ÷ 200 × 100 = 25%", pc.detail);
  check("pc: ratio summary text", pc.copyText === "50は200の25%です。", pc.copyText);

  await pcSet("ratio", "1", "3");
  pc = await readPc();
  check("pc: ratio rounds to 6 decimals", pc.value === "33.333333" && pc.unit === "%", pc.value);

  await pcSet("value", "25", "200");
  pc = await readPc();
  check("pc: value 25% of 200 = 50", pc.value === "50" && pc.unit === "" && pc.labelA === "A: 割合（%）" && pc.labelB === "B: 元になる値", JSON.stringify({ v: pc.value, u: pc.unit, la: pc.labelA }));
  check("pc: value formula", pc.detail === "計算式: 200 × 25% = 50", pc.detail);

  await pcSet("increase", "100", "20");
  pc = await readPc();
  check("pc: increase 100 by 20% = 120", pc.value === "120" && pc.copyText === "100を20%増やすと120です。", JSON.stringify({ v: pc.value, s: pc.copyText }));

  await pcSet("decrease", "100", "20");
  pc = await readPc();
  check("pc: decrease 100 by 20% = 80", pc.value === "80" && pc.copyText === "100を20%減らすと80です。", JSON.stringify({ v: pc.value, s: pc.copyText }));

  await pcSet("change", "100", "120");
  pc = await readPc();
  check("pc: change 100→120 = +20%", pc.value === "+20" && pc.unit === "%" && pc.copyText === "100から120への増減率は+20%です。", JSON.stringify({ v: pc.value, u: pc.unit, s: pc.copyText }));

  await pcSet("change", "120", "100");
  pc = await readPc();
  check("pc: change 120→100 = -16.666667%", pc.value === "-16.666667" && pc.unit === "%", pc.value);

  await pcSet("discount", "1000", "20");
  pc = await readPc();
  check("pc: discount 1000 at 20% = 800", pc.value === "800" && pc.labelA === "A: 元の価格" && pc.labelB === "B: 割引率（%）", JSON.stringify({ v: pc.value, la: pc.labelA }));
  check("pc: discount summary", pc.copyText === "1,000の20%割引後の価格は800です。", pc.copyText);

  // コピー
  await b.evaluate(clickExpr("#pc-copy"));
  await sleep(120);
  clip = await b.evaluate("navigator.clipboard.readText()");
  check("pc: copy writes summary sentence", clip === "1,000の20%割引後の価格は800です。", clip);

  // 0除算・0基準
  await pcSet("ratio", "50", "0");
  pc = await readPc();
  check("pc: ratio with zero denominator shows error", pc.error.includes("基準となる値（B）が0") && pc.resultHidden && pc.copyDisabled === true, pc.error);
  await pcSet("change", "0", "100");
  pc = await readPc();
  check("pc: change with zero base shows error", pc.error.includes("変更前の値（A）が0"), pc.error);

  // 片方空 → クリア（エラーなし）
  await pcSet("ratio", "", "200");
  pc = await readPc();
  check("pc: empty input hides result without error", pc.resultHidden === true && pc.copyDisabled === true && pc.error.trim() === "" && pc.placeholderHidden === false, JSON.stringify({ err: pc.error, ph: pc.placeholderHidden }));

  // 小数・負数
  await pcSet("ratio", "1.5", "3");
  pc = await readPc();
  check("pc: decimal values (1.5/3 = 50%)", pc.value === "50" && pc.unit === "%", pc.value);
  await pcSet("increase", "100", "-10");
  pc = await readPc();
  check("pc: negative rate accepted (100 with -10% = 90)", pc.value === "90", pc.value);

  // 巨大な桁数
  await pcSet("value", "1".repeat(41), "100");
  pc = await readPc();
  check("pc: overly long number rejected", pc.error.includes("桁数が多すぎます") && pc.resultHidden, pc.error);

  // リセット
  await b.evaluate(clickExpr('[data-action="tool-reset"]'));
  await sleep(80);
  pc = await readPc();
  check("pc: reset restores ratio mode, clears inputs/result/error", pc.mode === "ratio" && pc.a === "" && pc.b === "" && pc.resultHidden === true && pc.copyDisabled === true && pc.error.trim() === "" && pc.labelA === "A: 比較する値", JSON.stringify({ mode: pc.mode, a: pc.a, b: pc.b, err: pc.error }));
  check("pc: reset focuses first input", await b.evaluate("document.activeElement && document.activeElement.id") === "pc-a");
  check("pc: no exceptions / console errors", b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0, b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  /* ------------------------------------------------------------
     7. 単位変換
     ------------------------------------------------------------ */
  console.log("\n=== Tool: unit-converter ===");
  await b.navigate("tools/unit-converter.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);
  await sleep(60);

  const readUc = () => b.evaluate(`({
    category: document.getElementById("uc-category").value,
    value: document.getElementById("uc-value").value,
    from: document.getElementById("uc-from").value,
    to: document.getElementById("uc-to").value,
    fromOptions: document.getElementById("uc-from").options.length,
    toOptions: document.getElementById("uc-to").options.length,
    resultText: document.getElementById("uc-result-value").textContent,
    resultUnit: document.getElementById("uc-result-unit").textContent,
    detail: document.getElementById("uc-detail").textContent,
    copyText: document.getElementById("uc-copy-text").value,
    copyDisabled: document.getElementById("uc-copy").disabled,
    resultHidden: document.getElementById("uc-result-box").hidden,
    placeholderHidden: document.getElementById("uc-placeholder").hidden,
    error: document.getElementById("uc-error").textContent
  })`);

  const ucSet = async (sel, value, ev = "change") => {
    await b.evaluate(setValueExpr(sel, value, ev));
    await sleep(30);
  };

  let uc = await readUc();
  check("uc: initial 1 m = 100 cm", uc.category === "length" && uc.value === "1" && uc.from === "m" && uc.to === "cm" && uc.resultText === "100" && uc.resultUnit === "cm" && uc.detail === "1 m = 100 cm", JSON.stringify({ r: uc.resultText, u: uc.resultUnit, d: uc.detail }));
  check("uc: copy enabled with result", uc.copyDisabled === false && uc.copyText === "1 m = 100 cm");

  // 入れ替え
  await b.evaluate(clickExpr("#uc-swap"));
  await sleep(40);
  uc = await readUc();
  check("uc: swap 1 cm = 0.01 m", uc.from === "cm" && uc.to === "m" && uc.resultText === "0.01" && uc.resultUnit === "m", JSON.stringify({ f: uc.from, t: uc.to, r: uc.resultText }));

  // 長さ: 0.5 km → cm
  await ucSet("#uc-from", "km");
  await ucSet("#uc-to", "cm");
  await ucSet("#uc-value", "0.5", "input");
  uc = await readUc();
  check("uc: 0.5 km = 50,000 cm", uc.resultText === "50,000" && uc.resultUnit === "cm", uc.resultText);

  // 重さ: 1000 g → kg
  await ucSet("#uc-category", "weight");
  uc = await readUc();
  check("uc: weight category defaults g → kg", uc.from === "g" && uc.to === "kg" && uc.fromOptions === 6, JSON.stringify({ f: uc.from, t: uc.to, n: uc.fromOptions }));
  await ucSet("#uc-value", "1000", "input");
  uc = await readUc();
  check("uc: 1000 g = 1 kg", uc.resultText === "1" && uc.resultUnit === "kg", uc.resultText);

  // 面積: 1 m² → 坪
  await ucSet("#uc-category", "area");
  await ucSet("#uc-value", "1", "input");
  uc = await readUc();
  check("uc: area defaults m² → 坪 and 1 m² = 0.3025 坪", uc.from === "m2" && uc.to === "tsubo" && uc.resultText === "0.3025" && uc.resultUnit === "坪", JSON.stringify({ r: uc.resultText, t: uc.to }));
  await ucSet("#uc-to", "cm2");
  await ucSet("#uc-value", "1", "input");
  uc = await readUc();
  check("uc: 1 m² = 10,000 cm²", uc.resultText === "10,000" && uc.resultUnit === "cm²", uc.resultText);

  // 体積: 1 m³ → mL
  await ucSet("#uc-category", "volume");
  uc = await readUc();
  check("uc: volume defaults L → mL", uc.from === "l" && uc.to === "ml", JSON.stringify({ f: uc.from, t: uc.to }));
  await ucSet("#uc-from", "m3");
  await ucSet("#uc-to", "l");
  await ucSet("#uc-value", "1", "input");
  uc = await readUc();
  check("uc: 1 m³ = 1,000 L", uc.resultText === "1,000" && uc.resultUnit === "L", uc.resultText);
  await ucSet("#uc-from", "gal");
  await ucSet("#uc-to", "l");
  await ucSet("#uc-value", "1", "input");
  uc = await readUc();
  check("uc: 1 US gallon = 3.785411784 L", uc.resultText === "3.785411784", uc.resultText);

  // 温度: ℃ → ℉
  await ucSet("#uc-category", "temperature");
  uc = await readUc();
  check("uc: temperature defaults ℃ → ℉", uc.from === "c" && uc.to === "f" && uc.fromOptions === 3, JSON.stringify({ f: uc.from, t: uc.to }));
  await ucSet("#uc-value", "100", "input");
  uc = await readUc();
  check("uc: 100 ℃ = 212 ℉", uc.resultText === "212" && uc.resultUnit === "℉", uc.resultText);
  await ucSet("#uc-value", "0", "input");
  uc = await readUc();
  check("uc: 0 ℃ = 32 ℉", uc.resultText === "32" && uc.resultUnit === "℉", uc.resultText);
  await ucSet("#uc-value", "-40", "input");
  uc = await readUc();
  check("uc: -40 ℃ = -40 ℉", uc.resultText === "-40" && uc.resultUnit === "℉", uc.resultText);
  await ucSet("#uc-value", "-273.15", "input");
  uc = await readUc();
  check("uc: -273.15 ℃ = -459.67 ℉", uc.resultText === "-459.67" && uc.resultUnit === "℉", uc.resultText);
  await ucSet("#uc-to", "k");
  await ucSet("#uc-value", "0", "input");
  uc = await readUc();
  check("uc: 0 ℃ = 273.15 K", uc.resultText === "273.15" && uc.resultUnit === "K", uc.resultText);
  await ucSet("#uc-value", "-300", "input");
  uc = await readUc();
  check("uc: below absolute zero rejected (℃)", uc.error.includes("絶対零度より低い温度") && uc.resultHidden && uc.copyDisabled === true, uc.error);
  await ucSet("#uc-from", "f");
  await ucSet("#uc-to", "c");
  await ucSet("#uc-value", "-500", "input");
  uc = await readUc();
  check("uc: below absolute zero rejected (℉)", uc.error.includes("絶対零度より低い温度") && uc.resultHidden, uc.error);
  await ucSet("#uc-from", "k");
  await ucSet("#uc-to", "c");
  await ucSet("#uc-value", "-1", "input");
  uc = await readUc();
  check("uc: below absolute zero rejected (K)", uc.error.includes("絶対零度より低い温度") && uc.resultHidden, uc.error);
  // エラー後の正常値で復帰
  await ucSet("#uc-value", "300", "input");
  uc = await readUc();
  check("uc: recovers after temperature error (300 K = 26.85 ℃)", uc.resultText === "26.85" && uc.error.trim() === "" && uc.resultHidden === false, JSON.stringify({ r: uc.resultText, e: uc.error }));

  // 時間
  await ucSet("#uc-category", "time");
  uc = await readUc();
  check("uc: time defaults 秒 → 分", uc.from === "s" && uc.to === "min" && uc.fromOptions === 6, JSON.stringify({ f: uc.from, t: uc.to }));
  await ucSet("#uc-value", "86400", "input");
  uc = await readUc();
  check("uc: 86,400 s = 1,440 min", uc.resultText === "1,440" && uc.resultUnit === "分", uc.resultText);
  await ucSet("#uc-from", "day");
  await ucSet("#uc-to", "h");
  await ucSet("#uc-value", "1", "input");
  uc = await readUc();
  check("uc: 1 day = 24 時間", uc.resultText === "24" && uc.resultUnit === "時間", uc.resultText);

  // コピー
  await b.evaluate(clickExpr("#uc-copy"));
  await sleep(120);
  clip = await b.evaluate("navigator.clipboard.readText()");
  check("uc: copy writes conversion line", clip === "1 日 = 24 時間", clip);

  // 空入力
  await ucSet("#uc-value", "", "input");
  uc = await readUc();
  check("uc: empty value hides result without error", uc.resultHidden === true && uc.copyDisabled === true && uc.error.trim() === "" && uc.placeholderHidden === false, JSON.stringify({ err: uc.error, ph: uc.placeholderHidden }));

  // リセット
  await b.evaluate(clickExpr('[data-action="tool-reset"]'));
  await sleep(80);
  uc = await readUc();
  check("uc: reset restores length / 1 / m → cm", uc.category === "length" && uc.value === "1" && uc.from === "m" && uc.to === "cm" && uc.resultText === "100" && uc.resultUnit === "cm" && uc.error.trim() === "", JSON.stringify({ c: uc.category, f: uc.from, t: uc.to, r: uc.resultText }));
  check("uc: reset focuses value input", await b.evaluate("document.activeElement && document.activeElement.id") === "uc-value");
  check("uc: no exceptions / console errors", b.state.exceptions.length === 0 && b.state.consoleErrors.length === 0, b.state.exceptions.concat(b.state.consoleErrors).join(" | "));

  /* ------------------------------------------------------------
     結果
     ------------------------------------------------------------ */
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
