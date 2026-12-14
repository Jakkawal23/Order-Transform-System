/* Page logic: upload → engine → table → copy. Everything stays in this browser. */
(function () {
  "use strict";
  const { Engine, DEFAULT_SETTINGS } = window.OrderEngine;
  const { loadFile } = window.OrderLoader;
  const KEY = "orderHelper.settings.v1";
  const TH_MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม",
    "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------------------------------------------------------------- settings
  function loadSaved() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
  }
  let saved = loadSaved(); // {sender, display:{tag:name}, learned:{key:tag}}
  function save() { localStorage.setItem(KEY, JSON.stringify(saved)); }
  function settings() {
    const varieties = DEFAULT_SETTINGS.varieties.map(([t, d, a]) => [t, (saved.display && saved.display[t]) || d, a]);
    return {
      sender: saved.sender || DEFAULT_SETTINGS.sender, varieties, learned: saved.learned || {},
      costs: Object.assign({}, DEFAULT_SETTINGS.costs, saved.costs || {}),
      boxTiers: saved.boxTiers || DEFAULT_SETTINGS.boxTiers,
      shopFee: Object.assign({}, DEFAULT_SETTINGS.shopFee, saved.shopFee || {}),
    };
  }
  const fmt = (n, d = 0) => (n === null || n === undefined || n === "" ? "" :
    Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }));
  const money = (n, d = 0) => `<td class="n${n < 0 ? " neg" : ""}">${fmt(n, d)}</td>`;
  const pill = (kind, v) => v ? `<span class="pill ${kind}-${String(v).replace(/\s+/g, "")}">${esc(v)}</span>` : "";
  const thDate = (d) => (d && /^\d{4}-\d\d-\d\d$/.test(d) ? `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : d || "");

  // ---------------------------------------------------------------- state
  let files = [];      // loaded files + chosen shop
  let result = null;   // engine output
  let engine = null;
  let monthRows = [];  // rows shown (selected month)

  function toast(msg, ms = 4500) {
    const t = $("toast");
    t.innerHTML = msg;
    t.classList.remove("hidden");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.add("hidden"), ms);
  }

  // ---------------------------------------------------------------- files
  async function addFiles(list) {
    for (const f of list) {
      const buf = await f.arrayBuffer();
      const lf = await loadFile(window.XLSX, f.name, buf);
      if (files.some((x) => x.hash === lf.hash)) { toast(`ไฟล์ ${esc(f.name)} ใส่ไปแล้ว`); continue; }
      const probe = new Engine(settings());
      const guess = probe.detectShops(f.name);
      lf.shop = guess.length === 1 ? guess[0] : "";
      files.push(lf);
    }
    run();
  }

  function renderFiles() {
    const tb = $("fileTable").querySelector("tbody");
    $("fileTable").classList.toggle("hidden", !files.length);
    const reports = result ? result.reports : [];
    tb.innerHTML = files.map((f, i) => {
      const r = reports.find((x) => x.name === f.name) || {};
      const opts = ['<option value="">— เลือกร้าน —</option>']
        .concat(DEFAULT_SETTINGS.shops.map((s) => `<option ${f.shop === s ? "selected" : ""}>${esc(s)}</option>`)).join("");
      return `<tr><td>${esc(f.name)}</td><td>${esc(r.platform || (f.error ? "—" : "?"))}</td>
        <td>${r.orders ?? 0}${r.excludedRows ? ` <span class="hint">(ตัดออก ${r.excludedRows} แถว)</span>` : ""}</td>
        <td>${f.error ? "" : `<select data-i="${i}" class="shopSel ${f.shop ? "" : "need"}">${opts}</select>`}</td>
        <td><button data-rm="${i}" title="เอาไฟล์นี้ออก">✕</button></td></tr>`;
    }).join("");
    const msgs = reports.flatMap((r) => r.messages.map((m) => `<div class="msg">${esc(r.name)}: ${esc(m)}</div>`));
    $("fileMsgs").innerHTML = msgs.join("");
  }

  // ---------------------------------------------------------------- run
  function run() {
    engine = new Engine(settings());
    const fb = $("fallbackDate").value || today();
    result = engine.process(files.map((f) => Object.assign({}, f, { shop: f.shop || null })), { fallbackDate: fb });
    renderFiles();
    renderSettings();
    const has = files.length > 0;
    for (const id of ["optCard", "resCard", "dashCard", "sumCard"]) $(id).classList.toggle("hidden", !has);
    if (!has) return;
    fillMonths();
    render();
  }

  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function fillMonths() {
    const sel = $("month"), prev = sel.value;
    const count = {};
    for (const r of result.rows) if (r.date) count[r.date.slice(0, 7)] = (count[r.date.slice(0, 7)] || 0) + 1;
    const months = Object.keys(count).sort();
    sel.innerHTML = `<option value="">ทุกเดือน (${result.rows.length})</option>` + months.map((m) =>
      `<option value="${m}">${TH_MONTHS[+m.slice(5) - 1]} ${m.slice(0, 4)} (${count[m]})</option>`).join("");
    if (prev && (prev === "" || count[prev])) sel.value = prev;
    else sel.value = months.length ? months.reduce((a, b) => (count[b] > count[a] ? b : a)) : "";
  }

  function render() {
    const m = $("month").value;
    monthRows = result.rows.filter((r) => !m || !r.date || r.date.startsWith(m));
    const other = result.rows.length - monthRows.length;
    $("otherMonths").textContent = other ? `มีอีก ${other} ออเดอร์ที่ส่งในเดือนอื่น (เลือกเดือนด้านบนเพื่อดู) — ระบบแยกตามวันที่ส่ง` : "";
    const start = Math.max(1, parseInt($("startNo").value, 10) || 1);
    const tagOpts = engine.s.varieties.map(([t, d]) => `<option value="${t}">${esc(t)} — ${esc(d)}</option>`).join("");

    $("rows").querySelector("tbody").innerHTML = monthRows.map((r, i) => {
      const cls = r.needsCheck ? "warn" : r.alerts.length ? "info" : "";
      const teach = r.unknownItems.map((it, j) =>
        `<div><select class="teach" data-row="${i}" data-item="${j}"><option value="">สอนระบบ: ${esc((it.sku || it.product).slice(0, 30))} คือ…</option>${tagOpts}</select></div>`).join("");
      const perTree = r.trees ? -r.totalCost / r.trees : 0;
      return `<tr class="${cls}"><td>${start + i}</td><td>${esc(thDate(r.date))}</td><td class="det">${esc(r.detail)}</td><td>${pill("p", r.platform) || "⚠️"}</td>
        <td class="id">${esc(r.orderId)}</td><td>${pill("s", r.shop) || "⚠️ ?"}</td><td>${pill("u", r.sender)}</td>
        <td class="tag">${esc(r.tags.join(engine.s.tagSeparator))}</td>
        <td class="n">${r.trees}</td>${money(r.treeCost)}${money(r.boxCost)}${money(r.totalCost)}<td class="n"></td>${money(-r.totalCost, 2)}${money(perTree, 2).replace('class="n', 'class="n pt')}
        <td class="al">${r.alerts.map(esc).join("<br>")}${teach}</td></tr>`;
    }).join("") || `<tr><td colspan="16" class="hint">ไม่มีออเดอร์ในเดือนนี้</td></tr>`;

    const D = engine.dashboard(monthRows), T = D.totals;
    const avgPt = monthRows.length ? monthRows.reduce((a, r) => a + (r.trees ? -r.totalCost / r.trees : 0), 0) / monthRows.filter((r) => r.trees).length : 0;
    $("rows").querySelector("tfoot").innerHTML = `<tr class="total"><td colspan="7">ยอดรวม</td><td class="n">${T.orders}</td><td class="n">${fmt(T.trees)}</td>
      ${money(T.treeCost)}${money(T.boxCost)}${money(T.totalCost)}${money(0, 2)}${money(-T.totalCost, 2)}${money(avgPt || 0, 2)}<td></td></tr>`;
    $("stats").innerHTML = [
      ["ออเดอร์", T.orders, ""], ["ต้นไม้", fmt(T.trees), ""],
      ["ค่าใช้จ่ายรวม (บาท)", fmt(T.totalCost), ""],
      ["ต้องตรวจ (สีเหลือง)", T.check, T.check ? "warn" : ""],
      ["ตัดออก (ยกเลิก/คืน/ผลไม้)", result.excluded.length, ""],
    ].map(([l, n, c]) => `<div class="stat ${c}"><b>${n}</b><span>${l}</span></div>`).join("");
    renderDash(D);
    const counts = engine.platformCounts(result.rows, result.excluded);
    $("sumPlatform").innerHTML = "<tr><th>ช่องทาง</th><th>ออเดอร์ที่นับ</th><th>ตัดออก</th><th>ผลไม้</th></tr>" +
      counts.map((v) => `<tr><td>${esc(v.platform)}</td><td class="n">${v.orders}</td><td class="n">${v.cancelled}</td><td class="n">${v.fruit}</td></tr>`).join("");
    $("exCount").textContent = result.excluded.length;
    $("excluded").innerHTML = "<tr><th>ช่องทาง</th><th>หมายเลขคำสั่งซื้อ</th><th>เหตุผล / หมายเหตุ</th><th>สินค้า</th><th>ไฟล์</th></tr>" +
      result.excluded.map((e) => `<tr><td>${esc(e.platform)}</td><td class="id">${esc(e.orderId)}</td><td>${esc(e.reason)}</td><td>${esc((e.product || "").slice(0, 60))}</td><td>${esc(e.file)}</td></tr>`).join("");
    renderSettings();
  }

  // ---------------------------------------------------------------- copy
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {
      const ta = document.createElement("textarea");
      ta.value = text; document.body.appendChild(ta); ta.select();
      const ok = document.execCommand("copy"); ta.remove(); return ok;
    }
  }

  $("copyBtn").onclick = async () => {
    if (!result) return;
    const include = $("includeCheck").checked;
    const rows = include ? monthRows : monthRows.filter((r) => !r.needsCheck);
    if (!rows.length) return toast("ไม่มีแถวให้คัดลอก");
    const missingShop = rows.some((r) => !r.shop);
    if (missingShop && !confirm("บางแถวยังไม่ได้เลือกร้าน (ช่องร้านจะว่าง) ต้องการคัดลอกต่อหรือไม่?")) return;
    const start = Math.max(1, parseInt($("startNo").value, 10) || 1);
    await copyText(engine.toTSV(rows, start, $("withNumbers").checked));
    const warnN = rows.filter((r) => r.needsCheck).length;
    toast(`คัดลอก ${rows.length} แถวแล้ว${warnN ? ` (มีแถวที่ต้องตรวจ ${warnN} แถว)` : ""}<br>ไปที่ Google Sheet → คลิกช่อง A ของแถวว่างแรก → Ctrl+V`, 7000);
  };

  $("copyDashBtn").onclick = async () => {
    if (!result) return;
    const D = engine.dashboard(monthRows), T = D.totals, L = [];
    L.push(`Dashboard\t${$("dashTitle").textContent}\t${$("dashSub").textContent}`, "");
    L.push("Tag\tName\tจำนวนต้น\tราคา/ต้น\tรวมเงิน");
    for (const t of D.tags) if (t.trees || $("allTags").checked) L.push(`${t.tag}\t${t.name}\t${t.trees}\t${t.unit}\t${t.amount}`);
    L.push(`รวม\t\t${T.trees}\t\t${T.treeCost}`, "");
    L.push("รายการ\tจำนวนเงิน", `ต้นทุนต้นไม้\t${T.treeCost}`, `ค่ากล่อง/ค่าดำเนินการ\t${T.boxCost}`, `ค่าใช้จ่ายรวม\t${T.totalCost}`);
    for (const s of D.shop) if (s.fee) L.push(`ค่าดำเนินการ ${s.shop} (${s.trees} ต้น × ${s.feePerTree})\t${s.fee}`);
    L.push(`Total\t${T.grand}`, "");
    L.push("Platform\tยอดรวม", ...D.platform.map((p) => `${p.platform}\t${p.orders}`), `รวม\t${T.orders}`, "");
    L.push("ร้านค้า\tช่องทาง\tจำนวน ออเดอร์\tจำนวน ต้นรวม\tค่าใช้จ่ายรวม\tรายได้จริง\tกำไร (ขาดทุน)\tกำไรต่อต้น");
    for (const s of D.shop) s.lines.forEach((l, i) => L.push(`${i ? "" : s.shop}\t${l.platform}\t${l.orders}\t${l.trees}\t${l.cost}\t0\t${l.profit}\t${l.perTree.toFixed(2)}`));
    L.push(`ยอดรวม\t\t${T.orders}\t${T.trees}\t${T.totalCost}\t0\t${-T.totalCost}\t${T.trees ? (-T.totalCost / T.trees).toFixed(2) : 0}`, "");
    L.push("จำนวนต้น\tจำนวนออเดอร์", ...D.dist.map((d) => `${d.label}\t${d.orders}`), `ยอดรวม\t${T.orders}`, "");
    L.push("ขนาดกล่อง\tออเดอร์\tค่ากล่อง/ออเดอร์\tรวมเงิน", ...D.boxes.map((b) => `${b.label}\t${b.orders}\t${b.cost ?? ""}\t${b.amount}`), "");
    L.push("วันที่\tออเดอร์\tจำนวนต้น", ...D.daily.map((d) => `${thDate(d.date)}\t${d.orders}\t${d.trees}`));
    await copyText(L.join("\n"));
    toast("คัดลอก Dashboard แล้ว — วางในแถบใหม่หรือพื้นที่ว่างในชีตได้เลย");
  };

  // ---------------------------------------------------------------- dashboard
  function renderDash(D) {
    const T = D.totals, m = $("month").value;
    const dates = D.daily.map((d) => d.date).filter((d) => d !== "?");
    $("dashTitle").textContent = m ? `${TH_MONTHS[+m.slice(5) - 1]} ${m.slice(0, 4)}` : "ทุกเดือนในไฟล์";
    $("dashSub").textContent = dates.length ? `วันที่ส่ง ${thDate(dates[0])} – ${thDate(dates[dates.length - 1])} · ร้าน ${[...new Set(monthRows.map((r) => r.shop).filter(Boolean))].join(", ") || "-"}` : "";
    const kp = [["ออเดอร์", fmt(T.orders), ""], ["จำนวนต้น", fmt(T.trees), ""], ["ต้นทุนต้นไม้", fmt(T.treeCost), "บาท"],
      ["ค่ากล่อง/ดำเนินการ", fmt(T.boxCost), "บาท"], ["ค่าดำเนินการร้าน", fmt(T.fees), "บาท"], ["ยอดรวมทั้งหมด", fmt(T.grand), "บาท", "hero"]];
    $("kpis").innerHTML = kp.map(([l, v, u, c]) => `<div class="kpi ${c || ""}"><span>${l}</span><b>${v}</b><i>${u}</i></div>`).join("");

    const show = D.tags.filter((t) => t.trees || $("allTags").checked);
    $("dTags").innerHTML = `<tr><th>Tag</th><th>Name</th><th class="n">จำนวนต้น</th><th class="n">ราคา/ต้น</th><th class="n">รวมเงิน</th></tr>` +
      show.map((t) => `<tr class="${t.trees ? "" : "zero"}"><td class="tag">${esc(t.tag)}</td><td>${esc(t.name)}</td><td class="n hl">${t.trees}</td><td class="n">${fmt(t.unit)}</td><td class="n">${fmt(t.amount)}</td></tr>`).join("") +
      `<tr class="total"><td colspan="2">รวม</td><td class="n">${fmt(T.trees)}</td><td></td><td class="n">${fmt(T.treeCost)}</td></tr>`;

    $("dPay").innerHTML = `<tr><td>ต้นทุนต้นไม้</td><td class="n">${fmt(T.treeCost)}</td></tr>
      <tr><td>ค่ากล่อง / ค่าดำเนินการ</td><td class="n">${fmt(T.boxCost)}</td></tr>
      <tr class="sub"><td>ค่าใช้จ่ายรวม</td><td class="n">${fmt(T.totalCost)}</td></tr>` +
      D.shop.filter((s) => s.fee).map((s) => `<tr><td>ค่าดำเนินการ ${esc(s.shop)} <span class="hint">(${fmt(s.trees)} ต้น × ${s.feePerTree})</span></td><td class="n">${fmt(s.fee)}</td></tr>`).join("") +
      `<tr class="total grand"><td>Total</td><td class="n">${fmt(T.grand)}</td></tr>`;

    $("dPlat").innerHTML = `<tr><th>Platform</th><th class="n">ยอดรวม</th></tr>` +
      D.platform.map((p) => `<tr class="${p.orders ? "" : "zero"}"><td>${pill("p", p.platform)}</td><td class="n">${p.orders}</td></tr>`).join("") +
      `<tr class="total"><td>รวม</td><td class="n">${T.orders}</td></tr>`;

    $("dShop").innerHTML = `<tr><th>ร้านค้า</th><th>ช่องทาง</th><th class="n">จำนวน ออเดอร์</th><th class="n">จำนวน ต้นรวม</th><th class="n">รวม ออเดอร์</th><th class="n">รวม ต้น</th></tr>` +
      D.shop.map((s) => s.lines.map((l, i) => `<tr class="${l.orders ? "" : "zero"}">${i ? "" : `<td rowspan="${s.lines.length}" class="shopcell">${esc(s.shop)}</td>`}
        <td>${esc(l.platform)}</td><td class="n hl">${l.orders}</td><td class="n hl">${l.trees}</td>
        ${i ? "" : `<td rowspan="${s.lines.length}" class="n big">${s.orders}</td><td rowspan="${s.lines.length}" class="n big">${s.trees}</td>`}</tr>`).join("")).join("") +
      `<tr class="total"><td colspan="4">ยอดรวม</td><td class="n">${T.orders}</td><td class="n">${fmt(T.trees)}</td></tr>`;

    $("dCost").innerHTML = `<tr><th>ร้านค้า</th><th>ช่องทาง</th><th class="n">ค่าใช้จ่ายรวม</th><th class="n">รายได้จริง</th><th class="n">กำไร (ขาดทุน)</th><th class="n">กำไรต่อต้น</th></tr>` +
      D.shop.map((s) => s.lines.map((l, i) => `<tr class="${l.orders ? "" : "zero"}">${i ? "" : `<td rowspan="${s.lines.length}" class="shopcell">${esc(s.shop)}</td>`}
        <td>${esc(l.platform)}</td><td class="n hl">${fmt(l.cost)}</td><td class="n">${fmt(0, 2)}</td>${money(l.profit, 2)}${money(l.perTree, 2)}</tr>`).join("")).join("") +
      `<tr class="total"><td colspan="2">ยอดรวม</td><td class="n">${fmt(T.totalCost)}</td><td class="n">0.00</td>${money(T.totalCost ? -T.totalCost : 0, 2)}${money(T.trees ? -T.totalCost / T.trees : 0, 2)}</tr>`;

    const maxB = Math.max(1, ...D.dist.map((d) => d.orders));
    $("dBox").innerHTML = `<tr><th>จำนวนต้น</th><th class="n">ออเดอร์</th><th></th></tr>` +
      D.dist.map((d) => `<tr class="${d.orders ? "" : "zero"}"><td>${esc(d.label)}</td><td class="n">${d.orders}</td><td class="barcell"><span style="width:${(d.orders / maxB) * 100}%"></span></td></tr>`).join("") +
      `<tr class="total"><td>ยอดรวม</td><td class="n">${T.orders}</td><td></td></tr>` +
      `<tr><th>ขนาดกล่อง</th><th class="n">ออเดอร์</th><th class="n">ค่ากล่อง (บาท)</th></tr>` +
      D.boxes.map((b) => `<tr><td>${esc(b.label)}${b.cost !== null ? ` <span class="hint">@${b.cost}</span>` : ""}</td><td class="n hl">${b.orders}</td><td class="n">${fmt(b.amount)}</td></tr>`).join("") +
      `<tr class="total"><td>รวม</td><td class="n">${T.orders}</td><td class="n">${fmt(T.boxCost)}</td></tr>`;
    drawChart(D.daily);
  }

  /** bars = จำนวนต้น, line = ออเดอร์; both are counts → one shared y-axis */
  function drawChart(daily) {
    const el = $("dChart");
    if (!daily.length) { el.innerHTML = `<p class="hint">ไม่มีข้อมูล</p>`; return; }
    const W = Math.max(560, el.clientWidth || 0, daily.length * 26 + 60), H = 280, L = 40, R = 12, Tp = 14, B = 54;
    const max = Math.max(...daily.map((d) => Math.max(d.trees, d.orders)));
    const step = max <= 10 ? 2 : max <= 50 ? 10 : max <= 100 ? 20 : Math.ceil(max / 5 / 10) * 10;
    const top = Math.ceil(max / step) * step || step;
    const x = (i) => L + (i + 0.5) * ((W - L - R) / daily.length), y = (v) => Tp + (H - Tp - B) * (1 - v / top);
    const bw = Math.min(22, ((W - L - R) / daily.length) * 0.62);
    let g = "";
    for (let v = 0; v <= top; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${L - 6}" y="${y(v) + 4}" class="ax" text-anchor="end">${v}</text>`;
    const bars = daily.map((d, i) => {
      const h = y(0) - y(d.trees), x0 = x(i) - bw / 2, r = Math.min(4, h);
      const path = h > 0 ? `M${x0},${y(0)} V${y(d.trees) + r} Q${x0},${y(d.trees)} ${x0 + r},${y(d.trees)} H${x0 + bw - r} Q${x0 + bw},${y(d.trees)} ${x0 + bw},${y(d.trees) + r} V${y(0)} Z` : "";
      return `<path d="${path}" class="bar"/>`;
    }).join("");
    const line = `<polyline class="ln" points="${daily.map((d, i) => `${x(i)},${y(d.orders)}`).join(" ")}"/>` +
      daily.map((d, i) => `<circle cx="${x(i)}" cy="${y(d.orders)}" r="4" class="dot"/>`).join("");
    const every = Math.ceil(daily.length / 31);
    const xl = daily.map((d, i) => i % every ? "" : `<text class="ax" transform="translate(${x(i) + 4},${H - B + 12}) rotate(-50)" text-anchor="end">${esc(thDate(d.date).slice(0, 5))}</text>`).join("");
    const lab = daily.map((d, i) => d.trees ? `<text class="vl" x="${x(i)}" y="${y(d.trees) - 5}" text-anchor="middle">${d.trees}</text>` : "").join("");
    const hits = daily.map((d, i) => `<rect class="hit" data-i="${i}" x="${x(i) - (W - L - R) / daily.length / 2}" y="${Tp}" width="${(W - L - R) / daily.length}" height="${H - Tp - B}"/>`).join("");
    el.innerHTML = `<div class="clegend"><span><i class="sq bar"></i>จำนวนต้น</span><span><i class="sq ln"></i>ออเดอร์</span></div>
      <div class="cscroll"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="ออเดอร์และจำนวนต้นรายวัน">${g}${bars}${lab}${line}${xl}${hits}</svg></div>
      <div class="tip hidden"></div>`;
    const tip = el.querySelector(".tip");
    el.querySelectorAll(".hit").forEach((h) => {
      h.addEventListener("mouseenter", () => {
        const d = daily[+h.dataset.i];
        tip.innerHTML = `<b>${esc(thDate(d.date))}</b><br><i class="sq bar"></i>ต้น ${d.trees} &nbsp; <i class="sq ln"></i>ออเดอร์ ${d.orders}`;
        tip.classList.remove("hidden");
      });
      h.addEventListener("mousemove", (e) => { const b = el.getBoundingClientRect(); tip.style.left = e.clientX - b.left + 14 + "px"; tip.style.top = e.clientY - b.top - 10 + "px"; });
      h.addEventListener("mouseleave", () => tip.classList.add("hidden"));
    });
  }

  // ---------------------------------------------------------------- settings UI
  function renderSettings() {
    $("sender").value = engine.s.sender;
    $("varTable").innerHTML = "<tr><th>Tag</th><th>ชื่อในรายละเอียด</th></tr>" + engine.s.varieties.map(([t, d]) =>
      `<tr><td>${esc(t)}</td><td><input type="text" class="dispIn" data-tag="${esc(t)}" value="${esc(d)}"></td></tr>`).join("");
    renderCost();
    const L = saved.learned || {};
    const keys = Object.keys(L);
    $("learnTable").innerHTML = keys.length ? "<tr><th>สินค้า (ชื่อ || ตัวเลือก)</th><th>แท็ก</th><th></th></tr>" + keys.map((k) =>
      `<tr><td>${esc(k)}</td><td>${esc(L[k])}</td><td><button class="unlearn" data-k="${esc(k)}">ลบ</button></td></tr>`).join("")
      : `<tr><td class="hint">ยังไม่มี</td></tr>`;
  }

  function renderCost() {
    const C = engine.s.costs;
    $("costTable").innerHTML = "<tr><th>Tag</th><th>Name</th><th>ราคาหน้าสวน</th><th>ค่าแพ็ค</th><th>รวมต้นทุน</th><th>หมายเหตุ</th></tr>" +
      engine.s.varieties.map(([t, d]) => {
        const c = C[t] || [0, 0, ""], changed = JSON.stringify(c) !== JSON.stringify(DEFAULT_SETTINGS.costs[t]);
        return `<tr class="${changed ? "changed" : ""}"><td class="tag">${esc(t)}</td><td>${esc(d)}</td>
          <td><input type="number" min="0" step="any" class="costIn num" data-tag="${esc(t)}" data-k="0" value="${c[0]}"></td>
          <td><input type="number" min="0" step="any" class="costIn num" data-tag="${esc(t)}" data-k="1" value="${c[1]}"></td>
          <td class="n"><b>${fmt((+c[0] || 0) + (+c[1] || 0))}</b></td>
          <td><input type="text" class="costIn" data-tag="${esc(t)}" data-k="2" value="${esc(c[2] || "")}" placeholder="—"></td></tr>`;
      }).join("");
    const tiers = engine.sortedTiers();
    let lo = 1;
    $("tierTable").innerHTML = "<tr><th>จำนวนต้น</th><th>ถึง (ต้น)</th><th>บาท / ออเดอร์</th><th></th></tr>" + tiers.map((x, i) => {
      const row = `<tr><td>${lo} –</td><td><input type="number" min="1" class="tierIn num" data-i="${i}" data-k="max" value="${x.max}"></td>
        <td><input type="number" min="0" step="any" class="tierIn num" data-i="${i}" data-k="cost" value="${x.cost}"></td>
        <td><button class="rmTier" data-i="${i}" title="ลบขั้นนี้">✕</button></td></tr>`;
      lo = +x.max + 1; return row;
    }).join("") + `<tr><td colspan="4" class="hint">เกิน ${lo - 1} ต้น ใช้ราคาขั้นสุดท้าย และขึ้นหมายเหตุให้ตรวจ</td></tr>`;
    const F = engine.s.shopFee || {};
    $("feeTable").innerHTML = "<tr><th>ร้าน</th><th>บาท / ต้น</th></tr>" + DEFAULT_SETTINGS.shops.map((sh) =>
      `<tr><td>${esc(sh)}</td><td><input type="number" min="0" step="any" class="feeIn num" data-shop="${esc(sh)}" value="${+F[sh] || 0}"></td></tr>`).join("");
  }

  // ---------------------------------------------------------------- events
  const drop = $("drop");
  ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => addFiles([...e.dataTransfer.files]));
  $("fileInput").addEventListener("change", (e) => { addFiles([...e.target.files]); e.target.value = ""; });

  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.classList.contains("shopSel")) { files[+t.dataset.i].shop = t.value; run(); }
    else if (t.classList.contains("teach") && t.value) {
      const r = monthRows[+t.dataset.row], it = r.unknownItems[+t.dataset.item];
      saved.learned = saved.learned || {};
      saved.learned[Engine.learnKey(it.product, it.variation)] = t.value;
      save(); run();
      toast(`จำไว้แล้ว: สินค้านี้ = ${esc(t.value)} (ใช้กับทุกไฟล์ต่อจากนี้)`);
    } else if (t.classList.contains("dispIn")) {
      saved.display = saved.display || {};
      saved.display[t.dataset.tag] = t.value.trim();
      save(); run();
    } else if (t.id === "sender") { saved.sender = t.value.trim(); save(); run(); }
    else if (t.classList.contains("costIn")) {
      const tag = t.dataset.tag, cur = settings().costs[tag] || [0, 0, ""], k = +t.dataset.k;
      const v = cur.slice();
      v[k] = k === 2 ? t.value.trim() : Math.max(0, parseFloat(t.value) || 0);
      saved.costs = saved.costs || {};
      saved.costs[tag] = v;
      save(); run();
    } else if (t.classList.contains("tierIn")) {
      const tiers = settings().boxTiers.map((x) => Object.assign({}, x));
      tiers[+t.dataset.i][t.dataset.k] = Math.max(0, parseFloat(t.value) || 0);
      saved.boxTiers = tiers.filter((x) => x.max > 0).sort((a, b) => a.max - b.max);
      save(); run();
    } else if (t.classList.contains("feeIn")) {
      saved.shopFee = Object.assign({}, settings().shopFee, { [t.dataset.shop]: Math.max(0, parseFloat(t.value) || 0) });
      save(); run();
    }
    else if (["month", "startNo", "allTags"].includes(t.id)) render();
    else if (t.id === "fallbackDate") run();
  });
  document.addEventListener("click", (e) => {
    const t = e.target;
    if (t.dataset.rm !== undefined) { files.splice(+t.dataset.rm, 1); run(); }
    else if (t.classList.contains("unlearn")) { delete saved.learned[t.dataset.k]; save(); run(); }
    else if (t.classList.contains("rmTier")) {
      const tiers = settings().boxTiers.slice();
      tiers.splice(+t.dataset.i, 1);
      saved.boxTiers = tiers; save(); run();
    } else if (t.id === "addTier") {
      const tiers = settings().boxTiers.slice(), last = tiers[tiers.length - 1] || { max: 0, cost: 0 };
      tiers.push({ max: +last.max + 6, cost: +last.cost });
      saved.boxTiers = tiers; save(); run();
    } else if (t.id === "resetCost") {
      if (confirm("คืนราคาต้นทุน ค่ากล่อง และค่าดำเนินการ เป็นค่าเริ่มต้น?")) { delete saved.costs; delete saved.boxTiers; delete saved.shopFee; save(); run(); }
    }
  });
  $("exportBtn").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(saved, null, 2)], { type: "application/json" }));
    a.download = "ตั้งค่า-ตัวช่วยกรอกออเดอร์.json";
    a.click();
  };
  $("importInput").addEventListener("change", async (e) => {
    try { saved = JSON.parse(await e.target.files[0].text()); save(); run(); toast("นำเข้าการตั้งค่าแล้ว"); }
    catch (err) { toast("ไฟล์ตั้งค่าไม่ถูกต้อง"); }
  });
  $("resetBtn").onclick = () => {
    if (confirm("ลบสิ่งที่สอนไว้ ชื่อที่แก้ และต้นทุนที่แก้ทั้งหมด กลับเป็นค่าเริ่มต้น?")) { saved = {}; save(); run(); }
  };

  window.addEventListener("resize", () => { clearTimeout(render._r); render._r = setTimeout(() => result && files.length && render(), 200); });
  $("fallbackDate").value = today();
  engine = new Engine(settings());
  renderSettings();
})();
