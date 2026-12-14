// node web/test/run_real.js "file::shop" ...
// Runs the engine on real export files and prints rows + summaries.
const path = require("path");
const fs = require("fs");
const XLSX = require("../vendor/xlsx.full.min.js");
const { Engine } = require("../src/engine.js");
const { loadFile } = require("../src/loader.js");

(async () => {
  const files = [];
  for (const arg of process.argv.slice(2)) {
    const [p, shop] = arg.split("::");
    const buf = fs.readFileSync(p);
    const f = await loadFile(XLSX, path.basename(p), buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
    f.shop = shop || null;
    files.push(f);
  }
  const eng = new Engine();
  const res = eng.process(files, { fallbackDate: "2026-12-09" });
  for (const r of res.reports) console.log("FILE", r.name, r.platform, r.shop, "orders", r.orders, "rows", r.rows, "excl", r.excludedRows, r.messages.join(" / "));
  for (const r of res.rows) console.log([r.needsCheck ? "!!" : (r.alerts.length ? "i " : "  "), r.date, r.platform, r.orderId, r.shop, r.detail, "|", r.tags.join(", "), "|", r.alerts.join(" ; ")].join(" "));
  console.log("EXCLUDED", res.excluded.map((e) => `${e.platform}:${e.orderId}:${e.reason}`).join(", "));
  console.log(JSON.stringify({ platforms: eng.platformCounts(res.rows, res.excluded), totals: eng.dashboard(res.rows).totals }, null, 1));
})();
