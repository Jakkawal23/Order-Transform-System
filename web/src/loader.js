/* Turn an uploaded file (ArrayBuffer) into tables of rows using SheetJS. */
(function (root) {
  "use strict";

  function decodeText(buf) {
    const bytes = new Uint8Array(buf);
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^﻿/, "");
    } catch (e) {
      return new TextDecoder("windows-874").decode(bytes); // Thai Excel "CSV" saved as ANSI
    }
  }

  async function sha1(buf) {
    const c = (typeof crypto !== "undefined" && crypto.subtle) ? crypto.subtle : require("crypto").webcrypto.subtle;
    const h = await c.digest("SHA-1", buf);
    return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  /** -> {name, hash, tables:[{sheet, rows}], error?} */
  async function loadFile(XLSX, name, buf) {
    const out = { name, hash: await sha1(buf), tables: [] };
    const ext = (name.match(/\.[^.]+$/) || [""])[0].toLowerCase();
    try {
      let wb;
      if (ext === ".csv" || ext === ".txt") {
        // raw: keep 18-19 digit TikTok order numbers as text (no rounding)
        wb = XLSX.read(decodeText(buf), { type: "string", raw: true });
      } else if ([".xlsx", ".xlsm", ".xls"].includes(ext)) {
        wb = XLSX.read(new Uint8Array(buf), { type: "array", cellDates: true, dense: true });
      } else if (ext === ".pdf") {
        out.error = "ไฟล์ PDF ยังไม่รองรับในหน้าเว็บ — ใช้ไฟล์ Excel/CSV จาก Seller Center";
        return out;
      } else {
        out.error = `ไม่รองรับไฟล์ ${ext}`;
        return out;
      }
      for (const sn of wb.SheetNames) {
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: "", blankrows: false });
        out.tables.push({ sheet: sn, rows });
      }
    } catch (e) {
      out.error = "เปิดไฟล์ไม่ได้: " + e.message;
    }
    return out;
  }

  const api = { loadFile, decodeText };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.OrderLoader = api;
})(typeof window !== "undefined" ? window : globalThis);
