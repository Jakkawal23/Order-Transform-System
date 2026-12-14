// node web/build.js  → builds the single-file page "ตัวช่วยกรอกออเดอร์.html" in the project folder
const fs = require("fs");
const path = require("path");
const S = (p) => fs.readFileSync(path.join(__dirname, p), "utf8");
const safe = (js) => js.replace(/<\/script/gi, "<\/script");
let html = S("src/index.template.html");
const parts = {
  "/*CSS*/": S("src/style.css"),
  "/*XLSX*/": safe(S("vendor/xlsx.full.min.js")),
  "/*ENGINE*/": safe(S("src/engine.js")),
  "/*LOADER*/": safe(S("src/loader.js")),
  "/*APP*/": safe(S("src/app.js")),
};
for (const [k, v] of Object.entries(parts)) html = html.split(k).join(v); // no $-pattern surprises
const out = path.join(__dirname, "..", "ตัวช่วยกรอกออเดอร์.html");
fs.writeFileSync(out, html);
console.log("built", out, Math.round(html.length / 1024), "KB");
