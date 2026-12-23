const fs = require("fs");
const path = require("path");
const file = path.join(__dirname, "..", "data", "tools.json");
const ids = process.argv.slice(2);
if (!ids.length) {
  console.error("usage: node tests/mark_available.js <toolId> [...]");
  process.exit(1);
}
const data = JSON.parse(fs.readFileSync(file, "utf8"));
for (const id of ids) {
  const tool = data.tools.find((t) => t.id === id);
  if (!tool) {
    console.error("unknown tool id: " + id);
    process.exit(1);
  }
  const htmlPath = path.join(__dirname, "..", tool.file);
  if (!fs.existsSync(htmlPath)) {
    console.error("tool file not found: " + tool.file);
    process.exit(1);
  }
  tool.available = true;
}
fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n", "utf8");
const available = data.tools.filter((t) => t.available).map((t) => t.id);
console.log("available (" + available.length + "): " + available.join(", "));
