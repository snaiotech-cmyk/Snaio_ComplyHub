/** Excel renderer (exceljs): letterhead rows, logo, bold headers with borders, numbers as numbers. */
import ExcelJS from "exceljs";
import { fitInto, imageSize } from "./image-size";
import { fmtCell, type Cell, type DocModel, type DocTable } from "./model";

const thin = { style: "thin" as const, color: { argb: "FF888888" } };
const border = { top: thin, left: thin, bottom: thin, right: thin };

export interface PlainSheet {
  name: string;
  headers: string[];
  rows: Cell[][];
  /** columns kept as text even when the value looks like a number (UAN, IP number, account) */
  textCols?: number[];
  note?: string;
}

/** A plain workbook: one header row per sheet, for portal uploads and data exchange (ESI, CLM). */
export async function plainXlsx(sheets: PlainSheet[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "ComplyHub";
  for (const sh of sheets) {
    const ws = wb.addWorksheet(sh.name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31));
    ws.addRow(sh.headers).font = { bold: true };
    for (const row of sh.rows) {
      const added = ws.addRow(row.map((v, i) => (v == null ? "" : sh.textCols?.includes(i) ? String(v) : v)));
      for (const i of sh.textCols ?? []) added.getCell(i + 1).numFmt = "@";
    }
    sh.headers.forEach((h, i) => {
      const longest = Math.max(h.length, ...sh.rows.slice(0, 200).map((r) => String(r[i] ?? "").length));
      ws.getColumn(i + 1).width = Math.min(Math.max(10, longest + 2), 50);
    });
    ws.views = [{ state: "frozen", ySplit: 1 }];
    if (sh.note) ws.addRow([]).getCell(1).value = sh.note;
  }
  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out as ArrayBuffer);
}

export async function renderXlsx(doc: DocModel): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "ComplyHub";
  wb.created = new Date();
  const ws = wb.addWorksheet(doc.title.replace(/[\\/?*[\]:]/g, " ").slice(0, 31), {
    pageSetup: { paperSize: 9, orientation: doc.orientation, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const widths: number[] = [];
  const track = (i: number, v: string) => { widths[i] = Math.min(Math.max(widths[i] ?? 8, v.length + 2), 45); };
  let r = 1;
  const lh = doc.letterhead;

  const put = (vals: Cell[], opts: { bold?: boolean; size?: number; fill?: boolean; border?: boolean; numCols?: (boolean | undefined)[]; dp?: (number | undefined)[] } = {}) => {
    const row = ws.getRow(r++);
    vals.forEach((v, i) => {
      const c = row.getCell(i + 1);
      if (typeof v === "number" && opts.numCols?.[i] !== false) {
        c.value = v;
        c.numFmt = (opts.dp?.[i] ?? 2) === 0 ? "#,##0" : "#,##0.00";
        c.alignment = { horizontal: "right", vertical: "top" };
      } else {
        c.value = v == null ? "" : String(v);
        c.alignment = { wrapText: true, vertical: "top" };
      }
      if (opts.bold || opts.size) c.font = { bold: !!opts.bold, size: opts.size ?? 10 };
      if (opts.fill) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFEFEF" } };
      if (opts.border) c.border = border;
      if (opts.border) track(i, typeof v === "number" ? fmtCell(v) : String(v ?? "").slice(0, 60));
    });
    return row;
  };

  const header = () => {
    if (!lh.name) return;
    const start = r;
    if (lh.logo) {
      try {
        const id = wb.addImage({ base64: lh.logo.data, extension: lh.logo.mime.includes("png") ? "png" : "jpeg" });
        ws.addImage(id, { tl: { col: 0, row: start - 1 }, ext: fitInto(imageSize(Buffer.from(lh.logo.data, "base64")), 110, 48) });
        put([""]); put([""]); put([""]);
        r = start;
      } catch { /* logo is optional */ }
    }
    const off = lh.logo ? [""] : [];
    put([...off, lh.name], { bold: true, size: 14 });
    if (lh.address) put([...off, lh.address]);
    if (lh.ids.length) put([...off, lh.ids.map(([k, v]) => `${k}: ${v}`).join("   ")]);
    if (lh.logo && r < start + 3) r = start + 3;
    r++;
  };

  const table = (t: DocTable) => {
    const nums = t.columns.map((c) => c.num);
    const dps = t.columns.map((c) => c.dp);
    put(t.columns.map((c) => c.label), { bold: true, fill: true, border: true });
    ws.getRow(r - 1).alignment = { wrapText: true, vertical: "middle" };
    if (!t.rows.length) put([t.empty ?? "NIL", ...Array(t.columns.length - 1).fill("")], { border: true });
    for (const row of t.rows) put(row.map((v, i) => (t.columns[i]?.num ? v : v == null ? "" : typeof v === "number" ? v : String(v))), { border: true, numCols: nums, dp: dps });
    if (t.footer) put(t.footer, { bold: true, fill: true, border: true, numCols: nums, dp: dps });
    r++;
  };

  header();
  for (const s of doc.sections) {
    if (s.newPage && r > 1) { ws.getRow(r - 1).addPageBreak(); }
    if (s.formNo) put([s.formNo], { bold: true, size: 11 });
    if (s.title) put([s.title], { bold: true, size: 12 });
    if (s.subtitle) put([s.subtitle], { size: 9 });
    for (const [k, v] of s.meta ?? []) put([`${k}:`, typeof v === "number" ? v : v ?? ""], {});
    if (s.kv?.length) table({ columns: [{ label: "Particulars" }, { label: "Details" }], rows: s.kv.map(([k, v]) => [k, typeof v === "number" ? fmtCell(v) : v]) });
    if (s.table) table(s.table);
    for (const p of s.paragraphs ?? []) put([p]);
    if (s.signature) {
      put([]);
      put(["Date:", "", "Signature of contractor / authorised signatory"]);
      put(["", "", [lh.signatory, lh.signatoryDesignation ? `(${lh.signatoryDesignation})` : ""].filter(Boolean).join(" ")]);
      r++;
    }
  }
  for (const n of doc.notes ?? []) put([n], { size: 9 });
  widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  if (!widths.length) ws.getColumn(1).width = 40;
  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out as ArrayBuffer);
}
