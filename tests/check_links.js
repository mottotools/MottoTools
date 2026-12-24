const fs = require("fs");
const path = require("path");

const root = "C:\\Users\\user\\OneDrive\\ドキュメント\\デフォルトプロジェクト\\MottoTools";
const htmlFiles = fs
  .readdirSync(root, { withFileTypes: true })
  .filter((f) => f.isFile() && f.name.endsWith(".html"))
  .map((f) => f.name)
  .concat(
    fs
      .readdirSync(path.join(root, "tools"), { withFileTypes: true })
      .filter((f) => f.isFile() && f.name.endsWith(".html"))
      .map((f) => "tools/" + f.name)
  );

let issues = 0;
let checked = 0;

for (const file of htmlFiles) {
  const content = fs.readFileSync(path.join(root, file), "utf8");
  // インラインスクリプト内の文字列（HTML生成コードなど）はリンク検査の対象外
  const markup = content.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");

  // href links
  const hrefs = [];
  const hrefRe = /href="([^"]+)"/g;
  let m;
  while ((m = hrefRe.exec(markup)) !== null) hrefs.push(m[1]);
  for (const h of hrefs) {
    if (h.startsWith("http") || h.startsWith("#") || h.startsWith("data:")) continue;
    // テンプレートリテラルの動的リンクは静的チェック対象外
    if (h.includes("${")) continue;
    // クエリパラメータを除去してファイルの存在を確認
    const clean = h.split("?")[0].split("#")[0];
    if (!clean) continue;
    const target = path.resolve(root, file, "..", clean);
    checked++;
    if (!fs.existsSync(target)) {
      console.log("  [BROKEN] " + file + " -> " + h);
      issues++;
    }
  }

  // script src
  const scriptRe = /<script[^>]+src="([^"]+)"/g;
  while ((m = scriptRe.exec(content)) !== null) {
    const s = m[1];
    if (s.startsWith("http") || s.startsWith("data:")) continue;
    const target = path.resolve(root, file, "..", s);
    checked++;
    if (!fs.existsSync(target)) {
      console.log("  [BROKEN SCRIPT] " + file + " -> " + s);
      issues++;
    }
  }

  // link href (css etc.)
  const linkRe = /<link[^>]+href="([^"]+)"/g;
  while ((m = linkRe.exec(markup)) !== null) {
    const l = m[1];
    if (l.startsWith("data:")) continue;
    const target = path.resolve(root, file, "..", l);
    checked++;
    if (!fs.existsSync(target)) {
      console.log("  [BROKEN LINK] " + file + " -> " + l);
      issues++;
    }
  }
}

console.log(`Checked ${checked} static links in ${htmlFiles.length} HTML files.`);
if (issues === 0) {
  console.log("All internal links OK.");
} else {
  console.log(issues + " broken links found.");
  process.exit(1);
}
