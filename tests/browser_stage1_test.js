/* ============================================================
   MottoTools Phase 4 第1段階（4ツール）ブラウザ実動作テスト
   ヘッドレスChromeをCDPで操作し、実際のDOM・クリップボード・
   LocalStorage・レスポンシブ表示を検証する。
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
     共通確認（テーマ・ツールページの共通仕様）
     ------------------------------------------------------------ */
  console.log("\n=== Common: theme / header / favorite / recent / responsive ===");

  await b.navigate("index.html");
  await b.evaluate("localStorage.clear()");
  await b.navigate("index.html");
  check("theme: default is light", await b.evaluate("document.documentElement.getAttribute('data-theme')") === "light");
  await b.evaluate(clickExpr('[data-action="toggle-theme"]'));
  await sleep(80);
  check("theme: toggles to dark", await b.evaluate("document.documentElement.getAttribute('data-theme')") === "dark");
  check("theme: dark is persisted", await b.evaluate("localStorage.getItem('motto_tools_theme')") === JSON.stringify("dark"));
  await b.navigate("tools/character-counter.html");
  check("theme: dark persists on tool page", await b.evaluate("document.documentElement.getAttribute('data-theme')") === "dark");
  await b.evaluate(clickExpr('[data-action="toggle-theme"]'));
  await sleep(80);
  check("theme: toggles back to light", await b.evaluate("document.documentElement.getAttribute('data-theme')") === "light");

  const commonTools = [
    { id: "character-counter", name: "文字数カウンター" },
    { id: "json-formatter", name: "JSON整形・検証" },
    { id: "calculator", name: "電卓" },
    { id: "url-encoder", name: "URLエンコード・デコード" },
  ];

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
     1. 文字数カウンター
     ------------------------------------------------------------ */
  console.log("\n=== Tool 1: character-counter ===");
  await b.navigate("tools/character-counter.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);

  const readCc = () => b.evaluate(`({
    chars: document.getElementById("cc-chars").textContent,
    nospace: document.getElementById("cc-chars-nospace").textContent,
    lines: document.getElementById("cc-lines").textContent,
    words: document.getElementById("cc-words").textContent,
    bytes: document.getElementById("cc-bytes").textContent,
    copyDisabled: document.getElementById("cc-copy").disabled,
    copyText: document.getElementById("cc-copy-text").value
  })`);

  let cc = await readCc();
  check("cc: initial state is all zero", cc.chars === "0" && cc.nospace === "0" && cc.lines === "0" && cc.words === "0" && cc.bytes === "0", JSON.stringify(cc));
  check("cc: copy disabled when empty", cc.copyDisabled === true);

  await b.evaluate(setValueExpr("#cc-input", "abc"));
  cc = await readCc();
  check("cc: ASCII 'abc' counts", cc.chars === "3" && cc.nospace === "3" && cc.lines === "1" && cc.words === "1" && cc.bytes === "3", JSON.stringify(cc));
  check("cc: copy enabled after input", cc.copyDisabled === false);

  await b.evaluate(setValueExpr("#cc-input", "日本語"));
  cc = await readCc();
  check("cc: Japanese 3 chars = 9 UTF-8 bytes", cc.chars === "3" && cc.bytes === "9", JSON.stringify(cc));

  const mixed = "こんにちは世界\nHello world 😀";
  await b.evaluate(setValueExpr("#cc-input", mixed));
  cc = await readCc();
  check("cc: mixed Japanese/English/emoji graphemes", cc.chars === "21" && cc.nospace === "18", JSON.stringify(cc));
  check("cc: mixed lines/words/bytes", cc.lines === "2" && cc.words === "4" && cc.bytes === "38", JSON.stringify(cc));
  check("cc: copy text summary is correct", cc.copyText.includes("文字数: 21") && cc.copyText.includes("UTF-8バイト数: 38") && cc.copyText.includes("行数: 2"), cc.copyText);

  await b.evaluate(clickExpr("#cc-copy"));
  await sleep(120);
  let clip = await b.evaluate("navigator.clipboard.readText()");
  check("cc: copy writes summary to clipboard", clip.includes("文字数: 21") && clip.includes("UTF-8バイト数: 38"), clip);

  await b.evaluate(setValueExpr("#cc-input", "あ".repeat(1000)));
  cc = await readCc();
  check("cc: long text (1000 chars) counts", cc.chars === "1,000" && cc.bytes === "3,000" && cc.lines === "1", JSON.stringify(cc));

  await b.evaluate(setValueExpr("#cc-input", "a b\nc"));
  cc = await readCc();
  check("cc: spaces and newlines excluded count", cc.chars === "5" && cc.nospace === "3" && cc.lines === "2" && cc.words === "3", JSON.stringify(cc));

  await b.evaluate(setValueExpr("#cc-input", ""));
  cc = await readCc();
  check("cc: clearing input returns to zero", cc.chars === "0" && cc.lines === "0" && cc.copyDisabled === true, JSON.stringify(cc));

  await b.evaluate(setValueExpr("#cc-input", "reset test"));
  await b.evaluate(clickExpr('[data-action="tool-reset"]'));
  await sleep(80);
  cc = await readCc();
  check("cc: reset clears input and stats", cc.chars === "0" && cc.bytes === "0" && cc.copyDisabled === true);
  check("cc: reset focuses textarea", await b.evaluate("document.activeElement && document.activeElement.id") === "cc-input");
  const ccText = await b.evaluate("document.getElementById('cc-input').value");
  check("cc: reset empties textarea value", ccText === "", ccText);

  /* ------------------------------------------------------------
     2. JSON整形・検証
     ------------------------------------------------------------ */
  console.log("\n=== Tool 2: json-formatter ===");
  await b.navigate("tools/json-formatter.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);

  const readJson = () => b.evaluate(`({
    output: document.getElementById("json-output").textContent,
    outputHidden: document.getElementById("json-output").hidden,
    placeholderHidden: document.getElementById("json-placeholder").hidden,
    alert: document.getElementById("json-alert").textContent,
    alertHidden: document.getElementById("json-alert").hidden,
    error: document.getElementById("json-error").textContent,
    inputError: document.getElementById("json-input").classList.contains("form-control--error"),
    copyDisabled: document.getElementById("json-copy").disabled,
    meta: document.getElementById("json-meta").textContent
  })`);

  let js = await readJson();
  check("json: initial output hidden and copy disabled", js.outputHidden && js.copyDisabled && !js.placeholderHidden, JSON.stringify(js));

  const jsonInput = '{"b":1,"a":[true,null,"日本"]}';
  await b.evaluate(setValueExpr("#json-input", jsonInput));
  await b.evaluate(clickExpr("#json-format"));
  js = await readJson();
  const expected2 = JSON.stringify(JSON.parse(jsonInput), null, 2);
  check("json: format with 2 spaces matches JSON.stringify", js.output === expected2 && !js.outputHidden, js.output);
  check("json: format success alert shown", !js.alertHidden && js.alert.includes("JSONを整形しました") && js.alert.includes("オブジェクト"), js.alert);
  check("json: copy enabled after format", js.copyDisabled === false);
  check("json: output keeps Japanese characters (no \\u escape)", js.output.includes("日本") && !js.output.includes("\\u"), js.output);

  await b.evaluate(clickExpr("#json-copy"));
  await sleep(120);
  clip = await b.evaluate("navigator.clipboard.readText()");
  check("json: copy writes formatted JSON to clipboard", clip.replace(/\r\n/g, "\n") === expected2, clip.slice(0, 80));

  await b.evaluate(setValueExpr("#json-indent", "4", "change"));
  await b.evaluate(clickExpr("#json-format"));
  js = await readJson();
  check("json: format with 4 spaces", js.output === JSON.stringify(JSON.parse(jsonInput), null, 4), js.output);

  await b.evaluate(setValueExpr("#json-indent", "tab", "change"));
  await b.evaluate(clickExpr("#json-format"));
  js = await readJson();
  check("json: format with tab indent", js.output === JSON.stringify(JSON.parse(jsonInput), null, "\t"), js.output);

  await b.evaluate(clickExpr("#json-minify"));
  js = await readJson();
  check("json: minify output equals compact JSON", js.output === JSON.stringify(JSON.parse(jsonInput)), js.output);
  check("json: minify success alert shown", !js.alertHidden && js.alert.includes("JSONを圧縮しました"), js.alert);
  check("json: minify meta shows lengths", js.meta.includes("→"), js.meta);

  await b.evaluate(clickExpr("#json-validate"));
  js = await readJson();
  check("json: validate valid JSON shows success", !js.alertHidden && js.alert.includes("有効なJSONです") && js.alert.includes("キー数: 2"), js.alert);

  // 不正なJSON（複数行）: 行・列が分かるエラー
  await b.evaluate(setValueExpr("#json-input", '{\n  "a": 1,\n  "b": 2,\n}'));
  js = await readJson();
  check("json: editing input clears stale output", js.outputHidden && js.copyDisabled && !js.placeholderHidden);
  await b.evaluate(clickExpr("#json-format"));
  js = await readJson();
  check("json: invalid JSON shows error", js.error.includes("JSONの構文エラー") && js.inputError && js.outputHidden && js.copyDisabled, js.error);
  check("json: invalid JSON error includes line/column", js.error.includes("4行目") && js.error.includes("列目"), js.error);
  check("json: invalid JSON hides success alert", js.alertHidden === true, js.alert);

  // 不正なJSON（1行）
  await b.evaluate(setValueExpr("#json-input", '{"a": }'));
  await b.evaluate(clickExpr("#json-validate"));
  js = await readJson();
  check("json: single-line syntax error reports line 1", js.error.includes("JSONの構文エラー") && js.error.includes("1行目"), js.error);

  // 空欄
  await b.evaluate(setValueExpr("#json-input", ""));
  await b.evaluate(clickExpr("#json-format"));
  js = await readJson();
  check("json: empty input shows message", js.error.includes("JSONを入力してください。") && js.outputHidden && js.copyDisabled, js.error);

  // Unicode
  await b.evaluate(setValueExpr("#json-input", '{"日本語":"テスト","emoji":"😀"}'));
  await b.evaluate(clickExpr("#json-format"));
  js = await readJson();
  check("json: Unicode keys/values preserved", js.output.includes('"日本語": "テスト"') && js.output.includes("😀"), js.output);

  // XSS: 文字列内のHTMLはテキストとして扱われる
  await b.evaluate(setValueExpr("#json-input", '{"x":"<img src=x onerror=window.__jsonXss=1><script>window.__jsonXss=2</script>"}'));
  await b.evaluate(clickExpr("#json-format"));
  js = await readJson();
  const xss = await b.evaluate(`({ flag: window.__jsonXss, childCount: document.getElementById("json-output").children.length })`);
  check("json: output escapes HTML (no XSS)", xss.flag === undefined && xss.childCount === 0 && js.output.includes("<img src=x"), JSON.stringify(xss));

  // 長いJSON
  const longArr = Array.from({ length: 500 }, (_, i) => ({ index: i, label: "項目" + i }));
  await b.evaluate(setValueExpr("#json-input", JSON.stringify({ items: longArr })));
  await b.evaluate(clickExpr("#json-minify"));
  js = await readJson();
  check("json: long JSON (500 items) minifies correctly", js.output === JSON.stringify({ items: longArr }), js.meta);

  // リセット
  await b.evaluate(clickExpr('[data-action="tool-reset"]'));
  await sleep(80);
  js = await readJson();
  const rest = await b.evaluate(`({ input: document.getElementById("json-input").value, indent: document.getElementById("json-indent").value, errorHidden: document.getElementById("json-error").classList.contains("error-message--hidden") || document.getElementById("json-error").children.length === 0 })`);
  check("json: reset clears all state", rest.input === "" && rest.indent === "2" && js.outputHidden && !js.placeholderHidden && js.copyDisabled && js.alertHidden && rest.errorHidden, JSON.stringify({ rest, js }));

  { const external = b.state.requests.filter((u) => /^https?:/i.test(u) && !u.startsWith(b.baseUrl)); }
  check("json: no uncaught JS exceptions", b.state.exceptions.length === 0, b.state.exceptions.join(" | "));
  check("json: no console errors", b.state.consoleErrors.length === 0, b.state.consoleErrors.join(" | "));

  /* ------------------------------------------------------------
     3. 電卓
     ------------------------------------------------------------ */
  console.log("\n=== Tool 3: calculator ===");
  await b.navigate("tools/calculator.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);

  const pressKeys = (keys) => b.evaluate(`(() => {
    for (const k of ${JSON.stringify(keys)}) {
      const el = document.querySelector('#calc-keys [data-key="' + k + '"]');
      if (!el) throw new Error("missing key: " + k);
      el.click();
    }
    return true;
  })()`);
  const readCalc = () => b.evaluate(`({
    expr: document.getElementById("calc-expression").textContent,
    result: document.getElementById("calc-result").textContent,
    error: document.getElementById("calc-error").textContent,
    hasError: !!document.querySelector("#calc-error .error-message"),
    copyDisabled: document.getElementById("calc-copy").disabled
  })`);

  let cal = await readCalc();
  check("calc: initial display is 0", cal.expr === "0" && cal.result === "" && cal.copyDisabled === true, JSON.stringify(cal));

  await pressKeys(["1", "2", "+", "3", "equals"]);
  cal = await readCalc();
  check("calc: 12 + 3 = 15", cal.result === "15" && cal.expr === "12+3", JSON.stringify(cal));
  check("calc: copy enabled after equals", cal.copyDisabled === false);

  await pressKeys(["clear"]);
  await pressKeys(["2", "+", "3", "*", "4", "equals"]);
  cal = await readCalc();
  check("calc: operator precedence 2+3*4=14", cal.result === "14" && cal.expr === "2+3×4", JSON.stringify(cal));

  await pressKeys(["clear", "0", ".", "1", "+", "0", ".", "2", "equals"]);
  cal = await readCalc();
  check("calc: decimal 0.1+0.2=0.3 (no float artifact)", cal.result === "0.3", JSON.stringify(cal));

  await pressKeys(["clear", "1", "0", "/", "4", "equals"]);
  cal = await readCalc();
  check("calc: 10 / 4 = 2.5", cal.result === "2.5" && cal.expr === "10÷4", JSON.stringify(cal));

  await pressKeys(["clear", "5", "/", "0", "equals"]);
  cal = await readCalc();
  check("calc: divide by zero shows error", cal.hasError && cal.error.includes("0で割ることはできません") && cal.result === "" && cal.copyDisabled, JSON.stringify(cal));

  await pressKeys(["clear", "-", "5", "+", "3", "equals"]);
  cal = await readCalc();
  check("calc: negative number -5+3=-2", cal.result === "-2" && cal.expr === "−5+3", JSON.stringify(cal));

  await pressKeys(["clear", "2", "0", "0", "*", "1", "0", "%", "equals"]);
  cal = await readCalc();
  check("calc: 200*10%=20", cal.result === "20", JSON.stringify(cal));

  // 結果から続けて計算
  await pressKeys(["clear", "2", "+", "3", "equals", "*", "2", "equals"]);
  cal = await readCalc();
  check("calc: continue from result (2+3)*2=10", cal.result === "10", JSON.stringify(cal));

  // 結果の後に数字を押すと新規入力
  await pressKeys(["clear", "2", "+", "3", "equals", "7"]);
  cal = await readCalc();
  check("calc: digit after equals starts new expression", cal.expr === "7" && cal.result === "", JSON.stringify(cal));

  // 逆入力順・エラー後の再入力
  await pressKeys(["clear", "5", "+", "-", "3", "equals"]);
  cal = await readCalc();
  check("calc: consecutive operators replace previous", cal.result === "2", JSON.stringify(cal));

  // 小数点の重複は無視
  await pressKeys(["clear", "1", ".", ".", "5"]);
  cal = await readCalc();
  check("calc: duplicate decimal point ignored", cal.expr === "1.5", cal.expr);

  // バックスペース
  await pressKeys(["clear", "1", "2", "3", "backspace"]);
  cal = await readCalc();
  check("calc: backspace removes last char", cal.expr === "12", cal.expr);

  // 空欄で =
  await pressKeys(["clear", "equals"]);
  cal = await readCalc();
  check("calc: equals on empty shows message", cal.hasError && cal.error.includes("計算式を入力してください"), JSON.stringify(cal));

  // コピー
  await pressKeys(["clear", "6", "*", "7", "equals"]);
  await b.evaluate(clickExpr("#calc-copy"));
  await sleep(120);
  clip = await b.evaluate("navigator.clipboard.readText()");
  check("calc: copy writes result to clipboard", clip === "42", clip);

  // キーボード操作
  await pressKeys(["clear"]);
  await b.pressKey("9");
  await b.pressKey("*");
  await b.pressKey("9");
  await b.pressKey("Enter");
  cal = await readCalc();
  check("calc: keyboard 9*9 Enter = 81", cal.result === "81", JSON.stringify(cal));
  await b.pressKey("Escape");
  cal = await readCalc();
  check("calc: Escape clears calculator", cal.expr === "0" && cal.result === "" && cal.copyDisabled, JSON.stringify(cal));

  // リセットボタン
  await pressKeys(["1", "+", "2", "equals"]);
  await b.evaluate(clickExpr('[data-action="tool-reset"]'));
  await sleep(80);
  cal = await readCalc();
  check("calc: reset button clears display", cal.expr === "0" && cal.result === "" && cal.copyDisabled && !cal.hasError, JSON.stringify(cal));

  check("calc: no uncaught JS exceptions", b.state.exceptions.length === 0, b.state.exceptions.join(" | "));
  check("calc: no console errors", b.state.consoleErrors.length === 0, b.state.consoleErrors.join(" | "));

  /* ------------------------------------------------------------
     4. URLエンコード・デコード
     ------------------------------------------------------------ */
  console.log("\n=== Tool 4: url-encoder ===");
  await b.navigate("tools/url-encoder.html");
  await b.waitFor(`document.querySelector("#tool-favorite svg") !== null`);

  const readUrl = () => b.evaluate(`({
    input: document.getElementById("url-input").value,
    output: document.getElementById("url-output").value,
    plus: document.getElementById("url-plus").checked,
    error: document.getElementById("url-error").textContent,
    hasError: !!document.querySelector("#url-error .error-message"),
    copyDisabled: document.getElementById("url-copy").disabled,
    meta: document.getElementById("url-meta").textContent
  })`);

  let urlState = await readUrl();
  check("url: initial state empty and copy disabled", urlState.output === "" && urlState.copyDisabled && urlState.plus === false, JSON.stringify(urlState));

  const jp = "こんにちは 世界 & 検索?";
  await b.evaluate(setValueExpr("#url-input", jp));
  await b.evaluate(clickExpr("#url-encode"));
  urlState = await readUrl();
  const expectedEnc = encodeURIComponent(jp);
  check("url: encode Japanese matches encodeURIComponent", urlState.output === expectedEnc && urlState.output.includes("%E3%81%93"), urlState.output);
  check("url: encode result copy enabled and meta shown", !urlState.copyDisabled && urlState.meta.includes("→"), urlState.meta);

  await b.evaluate(clickExpr("#url-copy"));
  await sleep(120);
  clip = await b.evaluate("navigator.clipboard.readText()");
  check("url: copy writes encoded result to clipboard", clip === expectedEnc, clip);

  // エンコード結果をデコードして元に戻る
  await b.evaluate(setValueExpr("#url-input", urlState.output));
  await b.evaluate(clickExpr("#url-decode"));
  urlState = await readUrl();
  check("url: decode restores original Japanese text", urlState.output === jp && !urlState.hasError, urlState.output);

  // スペースを + に変換（フォーム形式）
  await b.evaluate(setValueExpr("#url-input", "a b+c&d=e"));
  await b.evaluate(setCheckedExpr("#url-plus", true));
  await b.evaluate(clickExpr("#url-encode"));
  urlState = await readUrl();
  check("url: plus option encodes space as + and escapes +", urlState.output === "a+b%2Bc%26d%3De", urlState.output);
  await b.evaluate(setValueExpr("#url-input", urlState.output));
  await b.evaluate(clickExpr("#url-decode"));
  urlState = await readUrl();
  check("url: plus option decodes + as space and %2B as +", urlState.output === "a b+c&d=e", urlState.output);

  await b.evaluate(setCheckedExpr("#url-plus", false));
  await b.evaluate(setValueExpr("#url-input", "a b"));
  await b.evaluate(clickExpr("#url-encode"));
  urlState = await readUrl();
  check("url: default encodes space as %20", urlState.output === "a%20b", urlState.output);

  // 不正な%表記
  await b.evaluate(setValueExpr("#url-input", "abc%ZZ"));
  await b.evaluate(clickExpr("#url-decode"));
  urlState = await readUrl();
  check("url: invalid percent encoding shows error", urlState.hasError && urlState.error.includes("デコードできませんでした") && urlState.output === "" && urlState.copyDisabled, urlState.error);

  // 不完全なUTF-8パーセント表記
  await b.evaluate(setValueExpr("#url-input", "%E3%81"));
  await b.evaluate(clickExpr("#url-decode"));
  urlState = await readUrl();
  check("url: incomplete multibyte sequence shows error", urlState.hasError && urlState.output === "", urlState.error);

  // 空欄
  await b.evaluate(setValueExpr("#url-input", ""));
  await b.evaluate(clickExpr("#url-encode"));
  urlState = await readUrl();
  check("url: empty input shows error", urlState.hasError && urlState.error.includes("変換する文字列を入力してください") && urlState.output === "" && urlState.copyDisabled, urlState.error);

  // 絵文字・Unicode
  const emojiText = "😀 日本語テスト";
  await b.evaluate(setValueExpr("#url-input", emojiText));
  await b.evaluate(clickExpr("#url-encode"));
  urlState = await readUrl();
  const emojiEnc = urlState.output;
  await b.evaluate(setValueExpr("#url-input", emojiEnc));
  await b.evaluate(clickExpr("#url-decode"));
  urlState = await readUrl();
  check("url: emoji/Japanese encode-decode round trip", urlState.output === emojiText, urlState.output);

  // 長文
  const longText = "あいうえお".repeat(600);
  await b.evaluate(setValueExpr("#url-input", longText));
  await b.evaluate(clickExpr("#url-encode"));
  urlState = await readUrl();
  const longEnc = urlState.output;
  await b.evaluate(setValueExpr("#url-input", longEnc));
  await b.evaluate(clickExpr("#url-decode"));
  urlState = await readUrl();
  check("url: long text (3000 chars) round trip", urlState.output === longText, `len=${urlState.output.length}`);

  // 入力変更で古い結果が消える
  await b.evaluate(setValueExpr("#url-input", "changed"));
  urlState = await readUrl();
  check("url: editing input clears stale output", urlState.output === "" && urlState.copyDisabled, JSON.stringify(urlState));

  // リセット
  await b.evaluate(setCheckedExpr("#url-plus", true));
  await b.evaluate(clickExpr("#url-encode"));
  await b.evaluate(clickExpr('[data-action="tool-reset"]'));
  await sleep(80);
  urlState = await readUrl();
  check("url: reset clears input/output/checkbox/error", urlState.input === "" && urlState.output === "" && urlState.plus === false && !urlState.hasError && urlState.copyDisabled, JSON.stringify(urlState));
  check("url: reset focuses input", await b.evaluate("document.activeElement && document.activeElement.id") === "url-input");

  check("url: no uncaught JS exceptions", b.state.exceptions.length === 0, b.state.exceptions.join(" | "));
  check("url: no console errors", b.state.consoleErrors.length === 0, b.state.consoleErrors.join(" | "));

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
