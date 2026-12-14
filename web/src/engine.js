/* Order → Google Sheet rows engine. Runs in the browser and in Node (for tests).
 * Input: tables already parsed from files (array of rows, each an array of cells).
 * No network, no AI: rules only. When unsure it warns instead of guessing.
 */
(function (root) {
  "use strict";

  // ------------------------------------------------------------------ defaults
  // Learned from the shop's Google Sheet ("Tag" tab and Sep–Oct month tabs).
  const DEFAULT_SETTINGS = {
    sender: "พี่สาว",
    tagSeparator: ", ",
    itemSeparator: " + ",
    platformOrder: ["Shopee", "Tiktok", "Lazada"],
    shops: ["YTN Farm", "Me Doi Farm"],
    varieties: [
      // tag, name written in "รายละเอียด", aliases (spacing/dash/tone marks don't matter)
      ["TR-AVO-STD", "ต้นอโวคาโด้พันธุ์ธรรมดา", ["ธรรมดา"]],
      ["TR-AVO-SNG-HAS", "แฮส", ["แฮส", "แฮสส์", "hass"]],
      ["TR-AVO-SNG-PIN", "พิงค์เคอร์ตัน", ["พิงค์เคอร์ตัน", "พิงเคอร์ตัน", "pinkerton"]],
      ["TR-AVO-SNG-BUC", "บัคคาเนีย", ["บัคคาเนีย", "บัคคาเนียร์", "buccaneer"]],
      ["TR-AVO-SNG-PET", "ปีเตอร์สัน", ["ปีเตอร์สัน", "ปีเตอร์ซัน", "peterson"]],
      ["TR-AVO-SNG-BO7", "บูท-7", ["บูท 7", "บูธ 7", "booth 7"]],
      ["TR-AVO-034", "034", ["034", "a034", "เอ034"]],
      ["TR-AVO-PP08", "พบพระ 08", ["พบพระ 08", "พบพระ08", "pp 08"]],
      ["TR-AVO-RH80", "รูเฮิล", ["รูเฮิล", "รูเฮิส", "รูเฮิร์ส", "ruehle", "rh 80"]],
      ["TR-AVO-CUBA", "คิวบา", ["คิวบา", "cuba"]],
      ["TR-AVO-RED", "เรดเวียดนาม", ["เรดเวียดนาม", "เรด เวียดนาม", "red vietnam", "redvietnam"]],
      ["TR-AVO-SEL", "ไร้เมล็ด", ["ไร้เมล็ด", "seedless"]],
      ["TR-AVO-TA21", "TA21", ["ta 21"]],
      ["TR-AVO-SET-HAS", "ชุด แฮส", ["ชุด แฮส"]],
      ["TR-AVO-SET-PIN", "ชุด พิงค์เคอร์ตัน", ["ชุด พิงค์เคอร์ตัน"]],
      ["TR-AVO-SET-BUC", "ชุด บัคคาเนีย", ["ชุด บัคคาเนีย"]],
      ["TR-AVO-SET-PET", "ชุด ปีเตอร์สัน", ["ชุด ปีเตอร์สัน"]],
      ["TR-AVO-SET-BO7", "ชุด บูท-7", ["ชุด บูท 7"]],
      ["TR-COF-ARB", "ต้นกาแฟอาราบิก้า", ["อาราบิก้า", "อราบิก้า", "arabica"]],
      ["TR-ABI", "ต้นเอบิ้ว", ["เอบิ้ว", "เอบิว", "abiu"]],
    ],
    shopKeywords: [
      ["yutthana", "YTN Farm"], ["ytn", "YTN Farm"], ["Y**a F**m A**o", "YTN Farm"],
      ["me doi", "Me Doi Farm"], ["medoi", "Me Doi Farm"],
    ],
    excludeStatus: ["ยกเลิก", "cancel", "คืนเงิน", "คืนสินค้า", "return", "refund", "unpaid",
      "ยังไม่ชำระ", "รอการชำระ", "รอชำระ", "ที่ต้องชำระ", "failed", "ไม่สำเร็จ", "lost", "damaged"],
    // a product with none of "ต้น" in its name but one of these words is fruit, not a tree
    fruitWords: ["กก.", "กิโล", "ลูก)", "ผลสด"],
    learned: {}, // normalized product text -> tag, taught from the web page
    // ---- costs (from the sheet's "Tag" and "ค่าดำเนินการ" tabs); editable on the page
    // tag -> [ราคาหน้าสวน, ค่าแพ็ค, หมายเหตุ]; ต้นทุนต่อต้น = ราคาหน้าสวน + ค่าแพ็ค
    costs: {
      "TR-AVO-STD": [30, 0, ""],
      "TR-AVO-SNG-HAS": [30, 10, ""], "TR-AVO-SNG-PIN": [30, 10, ""], "TR-AVO-SNG-BUC": [30, 10, ""],
      "TR-AVO-SNG-PET": [30, 10, ""], "TR-AVO-SNG-BO7": [30, 10, ""],
      "TR-AVO-034": [50, 10, ""], "TR-AVO-PP08": [50, 10, ""], "TR-AVO-RH80": [50, 10, "หมดชั่วคราว"],
      "TR-AVO-CUBA": [50, 10, "สต็อกไม่เยอะ"], "TR-AVO-RED": [50, 10, "สต็อกไม่เยอะ"],
      "TR-AVO-SEL": [50, 10, "สต็อกไม่เยอะ"], "TR-AVO-TA21": [50, 10, "สต็อกไม่เยอะ"],
      "TR-AVO-SET-HAS": [160, 0, ""], "TR-AVO-SET-PIN": [160, 0, ""], "TR-AVO-SET-BUC": [160, 0, ""],
      "TR-AVO-SET-PET": [160, 0, ""], "TR-AVO-SET-BO7": [160, 0, ""],
      "TR-COF-ARB": [15, 0, ""], "TR-ABI": [65, 0, ""],
    },
    // ค่ากล่อง/ค่าดำเนินการต่อออเดอร์ ตามจำนวนต้น: ไม่เกิน max ต้น → cost บาท
    boxTiers: [{ max: 2, cost: 15 }, { max: 6, cost: 25 }, { max: 12, cost: 32 }],
    // ค่าดำเนินการเพิ่มต่อต้น แยกร้าน (ในชีต: MedoiFarm = ต้นของ Me Doi Farm × 10)
    shopFee: { "YTN Farm": 0, "Me Doi Farm": 10 },
    dashPlatforms: ["Tiktok", "Shopee", "Lazada", "Facebook", "Line"],
  };

  const WARN = "⚠️", INFO = "ℹ️", DUP = "🔁";

  // ------------------------------------------------------------------ text
  const TONE = /[็่้๊๋์]/g;
  function norm(s) {
    if (s === null || s === undefined) return "";
    return String(s).normalize("NFC").replace(/ํา/g, "ำ").replace(TONE, "")
      .toLowerCase().replace(/[ \t]/g, " ").replace(/\s+/g, " ").trim();
  }
  const compact = (s) => norm(s).replace(/[\s_\-.]/g, "");
  const headerKey = (s) => norm(s).replace(/[^0-9a-z฀-๿]/g, "");
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  function tokens(alias) {
    const s = norm(alias).replace(/[\-_./,()[\]]/g, " ");
    const out = [];
    for (const part of s.split(" ")) {
      if (part) out.push(...(part.match(/[฀-๿]+|[a-z]+|[0-9]+|[^\s฀-๿a-z0-9]+/g) || []));
    }
    return out;
  }
  function aliasRegex(alias) {
    const t = tokens(alias);
    if (!t.length) return null;
    let body = t.map(esc).join("[\\s\\-_./]*");
    if (/^[a-z0-9]/.test(t[0])) body = "(?<![a-z0-9])" + body;
    if (/[a-z0-9]$/.test(t[t.length - 1])) body += "(?![a-z0-9])";
    return new RegExp(body, "g");
  }

  class Matcher {
    constructor(varieties) {
      this.display = {};
      this.pats = [];
      for (const [tag, display, aliases] of varieties) {
        this.display[tag] = display;
        for (const a of [...aliases, tag]) {
          const re = aliasRegex(a);
          if (re) this.pats.push([tag, re]);
        }
      }
    }
    find(text) {
      const t = norm(text);
      if (!t) return [];
      const hits = [];
      for (const [tag, re] of this.pats) {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(t))) {
          hits.push([m.index, m[0].length, tag]);
          if (!m[0].length) re.lastIndex++;
        }
      }
      hits.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
      let end = -1;
      const tags = [];
      for (const [start, len, tag] of hits) {
        if (start < end) continue;
        end = start + len;
        if (!tags.includes(tag)) tags.push(tag);
      }
      return tags;
    }
  }

  function packSizes(text) {
    const t = norm(text), found = new Set();
    for (const re of [/(\d{1,3})\s*ตน/g, /(?:แพค|ชุด|pack|set)\s*(\d{1,3})/g]) {
      let m;
      while ((m = re.exec(t))) if (+m[1] > 0) found.add(+m[1]);
    }
    return found;
  }

  // ------------------------------------------------------------------ columns
  const COLUMNS = {
    order_id: ["orderNumber", "Order ID", "หมายเลขคำสั่งซื้อ", "Order SN", "Order No.", "เลขที่คำสั่งซื้อ"],
    status: ["สถานะการสั่งซื้อ", "Order Status", "status", "สถานะคำสั่งซื้อ"],
    product: ["ชื่อสินค้า", "Product Name", "itemName", "Item Name"],
    variation: ["ชื่อตัวเลือก", "Variation Name", "Variation", "variation"],
    qty: ["จำนวน", "Quantity", "Qty"],
    returned_qty: ["จำนวนที่ส่งคืน", "Returned quantity", "Sku Quantity of return"],
    return_type: ["Cancelation/Return Type", "สถานะการคืนเงินหรือคืนสินค้า"],
    cancel_reason: ["Cancel Reason", "เหตุผลในการยกเลิกคำสั่งซื้อ"],
    sku: ["Seller SKU", "sellerSku", "เลขอ้างอิง SKU (SKU Reference No.)", "SKU Reference No."],
    ship_time: ["เวลาส่งสินค้า", "Shipped Time", "RTS Time"],
    order_time: ["วันที่ทำการสั่งซื้อ", "Created Time", "createTime"],
    shop: ["Shop Name", "ชื่อร้านค้า", "sellerName", "Seller Name"],
  };
  const COLKEYS = Object.fromEntries(Object.entries(COLUMNS).map(([k, v]) => [k, v.map(headerKey)]));
  const SIGNATURES = {
    Lazada: ["orderItemId", "orderNumber", "itemName", "lazadaSku", "lazadaId"],
    Tiktok: ["Sku Quantity of return", "Order Substatus", "Cancelation/Return Type", "SKU ID", "Buyer Username", "Tracking ID"],
    Shopee: ["หมายเลขคำสั่งซื้อ", "ชื่อตัวเลือก", "Variation Name", "Username (Buyer)", "ชื่อผู้ใช้ (ผู้ซื้อ)", "*หมายเลขติดตามพัสดุ"],
  };
  const SIGKEYS = Object.fromEntries(Object.entries(SIGNATURES).map(([k, v]) => [k, new Set(v.map(headerKey))]));
  const VALID_ID = /^[A-Za-z0-9]{8,24}$/;

  const cell = (v) => {
    if (v === null || v === undefined) return "";
    if (v instanceof Date) return v.toISOString();
    if (typeof v === "number" && Number.isInteger(v)) return String(v);
    return String(v).trim();
  };
  function toInt(v) {
    const s = cell(v).replace(/,/g, "");
    if (s === "") return null;
    const f = Number(s);
    return Number.isInteger(f) && f >= 0 ? f : null;
  }

  // ------------------------------------------------------------------ dates
  const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const pad = (n) => String(n).padStart(2, "0");
  /** returns "YYYY-MM-DD" or "" */
  function parseDate(v) {
    if (v === null || v === undefined || v === "") return "";
    if (v instanceof Date) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
    if (typeof v === "number" && v > 20000 && v < 80000) { // Excel serial
      const d = new Date(Math.round((v - 25569) * 86400000));
      return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    }
    const s = String(v).trim();
    let m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
    if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`; // TikTok: DD/MM/YYYY
    if ((m = s.match(/^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})/)) && MON[m[2].toLowerCase()])
      return `${m[3]}-${pad(MON[m[2].toLowerCase()])}-${pad(m[1])}`; // Lazada: 15 Nov 2026
    return "";
  }

  // ------------------------------------------------------------------ helpers
  function platformFromId(id) {
    if (/^\d{6}[A-Z0-9]{8}$/.test(id) && /[A-Z]/.test(id.slice(6))) return "Shopee";
    if (/^\d+$/.test(id)) {
      if (id.length >= 17) return "Tiktok";
      if (id.length >= 12) return "Lazada";
    }
    return null;
  }

  function findHeader(rows) {
    for (let i = 0; i < Math.min(rows.length, 15); i++) {
      const keys = (rows[i] || []).map((c) => headerKey(cell(c)));
      const cols = {};
      for (const [field, names] of Object.entries(COLKEYS)) {
        for (const n of names) {
          const j = keys.indexOf(n);
          if (j >= 0) { cols[field] = j; break; }
        }
      }
      if ("order_id" in cols && ("product" in cols || "variation" in cols)) return { index: i, cols, keys: new Set(keys) };
    }
    return null;
  }

  function detectPlatform(fileName, keys, ids) {
    const t = norm(fileName);
    const byName = [["Shopee", ["shopee"]], ["Tiktok", ["tiktok", "tik tok"]], ["Lazada", ["lazada"]]]
      .filter(([, kw]) => kw.some((k) => t.includes(k))).map(([p]) => p);
    const scores = Object.entries(SIGKEYS).map(([p, sig]) => [p, [...sig].filter((k) => keys.has(k)).length])
      .sort((a, b) => b[1] - a[1]);
    const byHeader = scores[0][1] > 0 && scores[0][1] !== scores[1][1] ? scores[0][0] : null;
    const idVotes = new Set(ids.map(platformFromId).filter(Boolean));
    const byId = idVotes.size === 1 ? [...idVotes][0] : null;
    const cands = [byName.length === 1 ? byName[0] : null, byHeader, byId].filter(Boolean);
    if (!cands.length) return { platform: null, warning: `${WARN} ระบุแพลตฟอร์มไม่ได้` };
    if (new Set(cands).size > 1)
      return { platform: null, warning: `${WARN} ข้อมูลแพลตฟอร์มขัดกัน (ชื่อไฟล์=${byName[0] || "-"}, หัวคอลัมน์=${byHeader || "-"}, เลขออเดอร์=${byId || "-"})` };
    return { platform: cands[0], warning: null };
  }

  // ------------------------------------------------------------------ engine
  class Engine {
    constructor(settings) {
      this.s = Object.assign({}, DEFAULT_SETTINGS, settings || {});
      this.matcher = new Matcher(this.s.varieties);
      this.exclude = this.s.excludeStatus.map(norm);
      this.shopKw = this.s.shopKeywords.map(([k, shop]) => [compact(k), shop]);
      this.fruit = this.s.fruitWords.map(norm);
      this.learned = this.s.learned || {};
    }

    detectShops(...texts) {
      const found = [];
      for (const t of texts) {
        const c = compact(t);
        if (!c) continue;
        for (const [kw, shop] of this.shopKw) if (kw && c.includes(kw) && !found.includes(shop)) found.push(shop);
      }
      return found;
    }

    static learnKey(product, variation) {
      return norm(product) + " || " + norm(variation);
    }

    /** -> {tag, warning, source} */
    resolve(product, variation, sku) {
      const lk = Engine.learnKey(product, variation);
      if (this.learned[lk]) return { tag: this.learned[lk], warning: null, learned: true };
      const m = this.matcher;
      const skuT = sku ? m.find(sku) : [], varT = variation ? m.find(variation) : [], prodT = product ? m.find(product) : [];
      if (skuT.length === 1) {
        if (varT.length === 1 && varT[0] !== skuT[0])
          return { tag: null, warning: `${WARN} ไม่ชัดเจน: SKU=${sku} แต่ตัวเลือก=${variation}` };
        return { tag: skuT[0], warning: null };
      }
      if (varT.length === 1) return { tag: varT[0], warning: null };
      if (varT.length > 1) return { tag: null, warning: `${WARN} ไม่ชัดเจน: ตัวเลือกมีหลายสายพันธุ์` };
      if (prodT.length === 1) return { tag: prodT[0], warning: null };
      if (prodT.length > 1) return { tag: null, warning: `${WARN} ไม่ชัดเจน: ชื่อสินค้ามีหลายสายพันธุ์และไม่ได้ระบุตัวเลือก` };
      return { tag: null, warning: `${WARN} ไม่รู้จัก` };
    }

    isFruit(product, variation) {
      const t = norm(product + " " + variation);
      return !t.includes("ตน") && this.fruit.some((w) => t.includes(w));
    }

    /**
     * file: {name, shop (chosen by user or null), tables:[{sheet, rows}]}
     * returns {orders, excluded, report}
     */
    readFile(file, seqStart) {
      const rep = { name: file.name, platform: null, shop: file.shop || null, orders: 0, rows: 0, excludedRows: 0, messages: [] };
      const orders = new Map(), excluded = [];
      let seq = seqStart, foundSheet = false;

      for (const { rows } of file.tables) {
        const hdr = findHeader(rows);
        if (!hdr) continue;
        foundSheet = true;
        const { index, cols, keys } = hdr;
        const data = rows.slice(index + 1);
        const get = (row, f) => (f in cols ? row[cols[f]] : undefined);
        const ids = data.slice(0, 50).map((r) => cell(get(r, "order_id"))).filter((x) => VALID_ID.test(x));
        const { platform, warning } = detectPlatform(file.name, keys, ids);
        rep.platform = platform;
        if (warning) rep.messages.push(warning);
        const autoShops = this.detectShops(file.name);

        data.forEach((row, k) => {
          const rowNo = index + 2 + k;
          const oid = cell(get(row, "order_id"));
          const product = cell(get(row, "product")), variation = cell(get(row, "variation"));
          if (!oid && !product && !variation) return;
          if (!VALID_ID.test(oid)) {
            if (this.matcher.find(product + " " + variation).length)
              rep.messages.push(`${WARN} แถว ${rowNo}: ไม่พบเลขออเดอร์ (${product})`);
            return;
          }
          rep.rows++;
          const status = cell(get(row, "status"));
          if (status && this.exclude.some((x) => norm(status).includes(x))) {
            rep.excludedRows++;
            const why = cell(get(row, "cancel_reason"));
            excluded.push({ platform, orderId: oid, reason: why ? `${status} (${why})` : status, file: file.name, product });
            return;
          }
          if (this.isFruit(product, variation)) {
            rep.excludedRows++;
            excluded.push({ platform, orderId: oid, reason: "ไม่ใช่ต้นไม้ (ผลอโวคาโด้)", file: file.name, product, fruit: true });
            return;
          }

          let o = orders.get(oid);
          if (!o) {
            const rowShops = "shop" in cols ? this.detectShops(cell(get(row, "shop"))) : [];
            const shops = file.shop ? [file.shop] : rowShops.length ? rowShops : autoShops;
            const ship = parseDate(get(row, "ship_time"));
            const ordered = parseDate(get(row, "order_time"));
            o = {
              platform, orderId: oid, shop: shops.length === 1 ? shops[0] : null, sender: this.s.sender,
              file: file.name, seq: seq++, status, shipDate: ship, orderDate: ordered,
              orderTime: cell(get(row, "order_time")), items: [], warnings: [], notes: [],
            };
            if (!platform) o.warnings.push(`${WARN} ระบุแพลตฟอร์มไม่ได้`);
            if (shops.length > 1) o.warnings.push(`${WARN} ระบุร้านไม่ได้ (พบหลายร้าน)`);
            else if (!shops.length) o.warnings.push(`${WARN} ยังไม่ได้เลือกร้านของไฟล์นี้`);
            orders.set(oid, o);
          }

          let qty = "qty" in cols ? toInt(get(row, "qty")) : 1; // Lazada: one row per unit
          const ret = "returned_qty" in cols ? toInt(get(row, "returned_qty")) : 0;
          if (qty !== null && ret) {
            // returned / refunded units are not counted (decided by the shop); keep a note
            const n = Math.min(ret, qty);
            const why = [cell(get(row, "return_type")), cell(get(row, "cancel_reason"))].filter(Boolean).join(" — ");
            const reason = `คืนสินค้า/คืนเงิน ${n} ชิ้น${o.shipDate ? " หลังส่งแล้ว" : ""}${why ? ` (${why})` : ""}`;
            excluded.push({ platform, orderId: oid, reason, file: file.name, product, returned: true });
            o.notes.push(`${INFO} ตัดออก: ${reason} — ${product.slice(0, 40)}`);
            qty -= n;
          }
          const sku = cell(get(row, "sku"));
          const r = this.resolve(product, variation, sku);
          const item = { product, variation, sku, tag: r.tag, qty, warning: r.warning, note: null, learned: !!r.learned };
          if (r.learned) item.note = `${INFO} ใช้แท็กที่สอนไว้`;
          const pack = packSizes(variation);
          if (qty !== null && pack.size) {
            if (pack.size > 1) { item.warning = item.warning || `${WARN} ตัวเลือกระบุจำนวนต้นหลายค่า (${variation})`; item.qty = null; }
            else {
              const n = [...pack][0];
              if (n > 1) { item.note = `${INFO} ตัวเลือก '${variation}' = ${n} ต้น × ${qty} → ${n * qty} ต้น`; item.qty = n * qty; }
            }
          }
          if (item.qty === null && !item.warning) item.warning = `${WARN} อ่านจำนวนต้นไม่ได้`;
          if (item.qty === 0) return;
          o.items.push(item);
        });
      }
      if (!foundSheet) rep.messages.push(`${WARN} ไม่พบหัวคอลัมน์เลขออเดอร์/ชื่อสินค้า — ข้ามไฟล์นี้`);
      const exIds = new Set(excluded.filter((e) => !e.returned).map((e) => e.orderId));
      for (const o of orders.values()) {
        if (exIds.has(o.orderId)) {
          const fr = excluded.some((e) => e.orderId === o.orderId && e.fruit);
          o.notes.push(fr ? `${INFO} มีผลอโวคาโด้ในออเดอร์นี้ด้วย ไม่นับ` : `${INFO} บางรายการถูกยกเลิก ไม่นับรายการนั้น`);
        }
      }
      // orders whose every row was excluded never become rows; drop empty ones
      for (const [k, o] of orders) if (!o.items.length) orders.delete(k);
      rep.orders = orders.size;
      return { orders: [...orders.values()], excluded, report: rep };
    }

    signature(o) {
      const sig = {};
      for (const it of o.items) { const k = it.tag || "?" + it.product; sig[k] = (sig[k] || 0) + (it.qty || 0); }
      return JSON.stringify(Object.entries(sig).sort());
    }

    /**
     * files: [{name, shop, hash, tables}]
     * opts: {fallbackDate: "YYYY-MM-DD"}
     */
    process(files, opts = {}) {
      const reports = [], all = [], excluded = [], seen = new Map();
      let seq = 0;
      for (const f of files) {
        if (f.hash && seen.has(f.hash)) {
          reports.push({ name: f.name, platform: null, shop: null, orders: 0, rows: 0, excludedRows: 0,
            messages: [`${DUP} ไฟล์เหมือนกับ ${seen.get(f.hash)} ทุกไบต์ — ข้าม`] });
          continue;
        }
        if (f.hash) seen.set(f.hash, f.name);
        if (f.error) {
          reports.push({ name: f.name, orders: 0, rows: 0, excludedRows: 0, messages: [`${WARN} ${f.error}`] });
          continue;
        }
        const r = this.readFile(f, seq);
        seq += r.orders.length + 1;
        reports.push(r.report);
        all.push(...r.orders);
        excluded.push(...r.excluded);
      }

      // de-duplicate the same (platform, order) across files
      const final = new Map(), dups = new Map();
      for (const o of all) {
        const k = o.platform + "|" + o.orderId;
        if (!final.has(k)) { final.set(k, o); continue; }
        const first = final.get(k);
        if (!dups.has(k)) dups.set(k, [first.file]);
        dups.get(k).push(o.file);
        if (this.signature(first) !== this.signature(o))
          first.warnings.push(`${WARN} พบซ้ำแต่ข้อมูลไม่ตรงกัน: ${o.file} — ใช้ข้อมูลจาก ${first.file}`);
        if (!first.shipDate && o.shipDate) first.shipDate = o.shipDate; // newer export knows the ship date
      }
      // active in one export but cancelled in another
      const exBy = new Map();
      for (const e of excluded) if (!e.fruit) exBy.set(e.platform + "|" + e.orderId, e);
      for (const [k, o] of final) {
        const e = exBy.get(k);
        if (e && e.file !== o.file) o.warnings.push(`${WARN} ไฟล์ ${e.file} ระบุสถานะ '${e.reason}' — ตรวจว่ายกเลิกหรือไม่`);
      }

      const rows = [];
      for (const [k, o] of final) {
        if (dups.has(k)) o.notes.unshift(`${DUP} พบซ้ำ ${dups.get(k).length} ไฟล์: ${[...new Set(dups.get(k))].join(" | ")}`);
        rows.push(this.buildRow(o, opts));
      }
      const rank = (p) => { const i = this.s.platformOrder.indexOf(p); return i < 0 ? 99 : i; };
      rows.sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999") || rank(a.platform) - rank(b.platform) ||
        (a.shop || "~").localeCompare(b.shop || "~") || a.order.orderTime.localeCompare(b.order.orderTime) || a.order.seq - b.order.seq);

      const active = new Set(final.keys()), exOut = [], exSeen = new Set();
      for (const e of excluded) {
        const k = e.platform + "|" + e.orderId;
        if (active.has(k) || exSeen.has(k)) continue;
        exSeen.add(k);
        exOut.push(e);
      }
      return { rows, reports, excluded: exOut };
    }

    buildRow(o, opts) {
      // merge items with the same tag, keep first-seen order
      const merged = [], byTag = new Map();
      for (const it of o.items) {
        if (it.tag && it.qty !== null && !it.warning) {
          if (byTag.has(it.tag)) { byTag.get(it.tag).qty += it.qty; continue; }
          const c = Object.assign({}, it);
          byTag.set(it.tag, c);
          merged.push(c);
        } else merged.push(it);
      }
      const parts = [], tags = [], alerts = [];
      let trees = 0;
      for (const it of merged) {
        const q = it.qty === null ? "?" : it.qty;
        if (it.tag && !it.warning) {
          parts.push(`${this.matcher.display[it.tag]} จำนวน ${q} ต้น`);
          for (let i = 0; i < it.qty; i++) tags.push(it.tag);
          trees += it.qty;
        } else if (it.tag) {
          parts.push(`${this.matcher.display[it.tag]} จำนวน ${q} ต้น`);
          alerts.push(`${it.warning}: ${it.product}`);
        } else {
          parts.push(`${(it.warning || WARN + " ไม่รู้จัก").split(":")[0]} (${it.sku || it.product.slice(0, 40)}) จำนวน ${q} ต้น`);
          alerts.push(`${it.warning}: ${it.product}${it.variation ? " / " + it.variation : ""}`);
        }
        if (it.note) alerts.push(it.note);
      }
      let date = o.shipDate;
      if (!date) {
        if (o.platform === "Lazada" && o.orderDate) {
          date = o.orderDate;
          alerts.push(`${INFO} Lazada ไม่มีวันส่งในไฟล์ ใช้วันที่สั่งซื้อ`);
        } else if (opts.fallbackDate) {
          date = opts.fallbackDate;
          alerts.push(`${INFO} ยังไม่มีวันส่งในไฟล์ ใช้วันที่ ${opts.fallbackDate}`);
        } else alerts.push(`${WARN} ไม่มีวันที่ส่ง`);
      }
      const c = this.rowCost(tags);
      if (c.note) alerts.push(c.note);
      const all = [...o.warnings, ...alerts, ...o.notes].filter((a, i, arr) => arr.indexOf(a) === i);
      return {
        order: o, date, platform: o.platform, orderId: o.orderId, shop: o.shop, sender: o.sender,
        detail: parts.join(this.s.itemSeparator) || `${WARN} อ่านรายการไม่ได้`,
        tags, trees, alerts: all, needsCheck: all.some((a) => a.startsWith(WARN)),
        unknownItems: merged.filter((it) => !it.tag),
        treeCost: c.treeCost, boxCost: c.boxCost, totalCost: c.treeCost + c.boxCost,
      };
    }

    // ---------------------------------------------------------------- costs
    /** ต้นทุนต่อต้นของแท็ก = ราคาหน้าสวน + ค่าแพ็ค */
    unitCost(tag) {
      const c = this.s.costs[tag];
      return c ? (+c[0] || 0) + (+c[1] || 0) : 0;
    }
    sortedTiers() {
      return [...(this.s.boxTiers || [])].filter((t) => +t.max > 0).sort((a, b) => a.max - b.max);
    }
    /** ค่ากล่อง/ค่าดำเนินการของออเดอร์ที่มี n ต้น (ตารางขั้นบันได เหมือนแถบ "ค่าดำเนินการ") */
    boxCost(n) {
      const tiers = this.sortedTiers();
      if (!n || !tiers.length) return { cost: 0, over: false };
      const t = tiers.find((x) => n <= x.max);
      return t ? { cost: +t.cost || 0, over: false } : { cost: +tiers[tiers.length - 1].cost || 0, over: true };
    }
    rowCost(tags) {
      let treeCost = 0;
      const noPrice = new Set();
      for (const t of tags) { if (!this.s.costs[t]) noPrice.add(t); treeCost += this.unitCost(t); }
      const b = this.boxCost(tags.length);
      let note = "";
      if (noPrice.size) note = `${WARN} ยังไม่ได้ตั้งราคาต้นทุน: ${[...noPrice].join(", ")}`;
      else if (b.over) note = `${INFO} ${tags.length} ต้น เกินตารางค่ากล่อง ใช้ ${b.cost} บาท (ตรวจค่ากล่อง)`;
      return { treeCost, boxCost: b.cost, note };
    }

    /** ข้อมูล dashboard แบบเดียวกับด้านขวาของแถบเดือนใน Google Sheet */
    dashboard(rows) {
      const S = this.s, sum = (a, f) => a.reduce((x, r) => x + f(r), 0);
      const totals = {
        orders: rows.length, trees: sum(rows, (r) => r.trees), treeCost: sum(rows, (r) => r.treeCost),
        boxCost: sum(rows, (r) => r.boxCost), totalCost: sum(rows, (r) => r.totalCost), check: rows.filter((r) => r.needsCheck).length,
      };
      // every tag, like columns R:T
      const byTag = {};
      for (const r of rows) for (const t of r.tags) byTag[t] = (byTag[t] || 0) + 1;
      const tags = S.varieties.map(([t, d]) => {
        const c = S.costs[t] || [0, 0, ""], n = byTag[t] || 0, farm = +c[0] || 0, pack = +c[1] || 0;
        return { tag: t, name: d, trees: n, farm, pack, unit: farm + pack, amount: n * (farm + pack), note: c[2] || "" };
      });
      // platforms (columns V:W)
      const plats = [...S.dashPlatforms];
      for (const r of rows) if (r.platform && !plats.includes(r.platform)) plats.push(r.platform);
      const platform = plats.map((p) => ({ platform: p, orders: rows.filter((r) => r.platform === p).length }));
      // shop × platform (columns Y:AD and AF:AK)
      const shopOf = (r) => (r.shop && S.shops.includes(r.shop) ? r.shop : "Other");
      const shopNames = [...S.shops, "Other"];
      const shop = shopNames.map((sh) => {
        const sr = rows.filter((r) => shopOf(r) === sh);
        const lines = plats.map((p) => {
          const pr = sr.filter((r) => r.platform === p);
          const trees = sum(pr, (r) => r.trees), cost = sum(pr, (r) => r.totalCost);
          return { platform: p, orders: pr.length, trees, cost, income: 0, profit: cost ? -cost : 0, perTree: trees ? -cost / trees : 0 };
        });
        const trees = sum(sr, (r) => r.trees), cost = sum(sr, (r) => r.totalCost);
        const feePerTree = +((S.shopFee || {})[sh]) || 0;
        return { shop: sh, lines, orders: sr.length, trees, cost, feePerTree, fee: feePerTree * trees };
      }).filter((x) => x.shop !== "Other" || x.orders);
      const fees = sum(shop, (x) => x.fee);
      // trees per order → box size (columns AM:AO)
      const dist = [];
      for (let n = 1; n <= 9; n++) dist.push({ label: String(n), orders: rows.filter((r) => r.trees === n).length });
      dist.push({ label: "มากกว่า 9", orders: rows.filter((r) => r.trees > 9).length });
      const boxes = [];
      let lo = 1;
      for (const t of this.sortedTiers()) {
        const rs = rows.filter((r) => r.trees >= lo && r.trees <= t.max);
        boxes.push({ label: lo === +t.max ? `${lo} ต้น` : `${lo}–${t.max} ต้น`, cost: +t.cost || 0, orders: rs.length, amount: sum(rs, (r) => r.boxCost) });
        lo = +t.max + 1;
      }
      const big = rows.filter((r) => r.trees >= lo);
      if (big.length) boxes.push({ label: `มากกว่า ${lo - 1} ต้น`, cost: null, orders: big.length, amount: sum(big, (r) => r.boxCost) });
      // per day (chart)
      const dm = new Map();
      for (const r of [...rows].sort((a, b) => (a.date || "~").localeCompare(b.date || "~"))) {
        const d = r.date || "?";
        const a = dm.get(d) || { date: d, orders: 0, trees: 0 };
        a.orders++; a.trees += r.trees; dm.set(d, a);
      }
      totals.fees = fees;
      totals.grand = totals.totalCost + fees;
      return { totals, tags, platform, shop, dist, boxes, daily: [...dm.values()] };
    }

    /** orders / excluded / fruit per platform, to compare with Seller Center */
    platformCounts(rows, excluded) {
      const rank = (p) => { const i = this.s.platformOrder.indexOf(p); return i < 0 ? 99 : i; };
      const plat = {};
      const at = (p) => (plat[p || "?"] ||= { platform: p || "?", orders: 0, trees: 0, cancelled: 0, fruit: 0 });
      for (const r of rows) { const p = at(r.platform); p.orders++; p.trees += r.trees; }
      for (const e of excluded) { const p = at(e.platform); e.fruit ? p.fruit++ : p.cancelled++; }
      return Object.values(plat).sort((a, b) => rank(a.platform) - rank(b.platform));
    }

    /** Tab-separated text in the Google Sheet's column order A..H (I..O are formulas in the sheet).
     *  withNumbers: add I..O as plain numbers, for a tab that has no formulas yet. */
    toTSV(rows, startNo, withNumbers) {
      return rows.map((r, i) => {
        const v = [startNo + i, r.date, r.detail, r.platform || "", r.orderId, r.shop || "", r.sender, r.tags.join(this.s.tagSeparator)];
        if (withNumbers) v.push(r.trees, r.treeCost, r.boxCost, r.totalCost, "", -r.totalCost, r.trees ? +(-r.totalCost / r.trees).toFixed(2) : 0);
        return v.map((x) => String(x).replace(/[\t\r\n]+/g, " ")).join("\t");
      }).join("\n");
    }
  }

  const api = { Engine, DEFAULT_SETTINGS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.OrderEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
