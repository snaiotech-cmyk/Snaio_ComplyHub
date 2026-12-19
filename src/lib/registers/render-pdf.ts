/**
 * PDF renderer (pdf-lib, standard Helvetica fonts, no files on disk). A4, letterhead with logo on the first
 * page of every section that starts a page, table headers repeated on each page, page numbers.
 */
import { PDFDocument, PDFFont, PDFImage, PDFPage, rgb, StandardFonts } from "pdf-lib";
import { fmtCell, headRows, type Cell, type DocModel, type DocSection, type DocTable } from "./model";

const M = 28; // margin, points
const GREY = rgb(0.94, 0.94, 0.94);
const LINE = rgb(0.3, 0.3, 0.3);
const INK = rgb(0.1, 0.1, 0.12);

/** Helvetica only knows WinAnsi characters: replace the rest so a name with an unusual character never breaks the file. */
export function winAnsi(s: string): string {
  return s
    .replace(/[‘’‛]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/₹/g, "Rs ")
    .replace(/…/g, "...").replace(/[  ]/g, " ").replace(/✓/g, "Y")
    // eslint-disable-next-line no-control-regex
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA1-\xFF]/g, "?");
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of winAnsi(text).split(/\n/)) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      if (!word) continue;
      let w = word;
      // break words longer than the cell
      while (font.widthOfTextAtSize(w, size) > width && w.length > 1) {
        let i = w.length - 1;
        while (i > 1 && font.widthOfTextAtSize(w.slice(0, i), size) > width) i--;
        if (line) { out.push(line); line = ""; }
        out.push(w.slice(0, i));
        w = w.slice(i);
      }
      const test = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(test, size) <= width) line = test;
      else { if (line) out.push(line); line = w; }
    }
    out.push(line);
  }
  return out.length ? out : [""];
}

export async function renderPdf(doc: DocModel): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(winAnsi(doc.title));
  pdf.setCreator("ComplyHub");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [W, H] = doc.paper === "A3" ? [1190.55, 841.89] : doc.orientation === "landscape" ? [841.89, 595.28] : [595.28, 841.89];
  let logo: PDFImage | null = null;
  if (doc.letterhead.logo) {
    try {
      const bytes = Buffer.from(doc.letterhead.logo.data, "base64");
      logo = doc.letterhead.logo.mime.includes("png") ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
    } catch { logo = null; }
  }

  let page: PDFPage = pdf.addPage([W, H]);
  let y = H - M;
  const text = (t: string, x: number, yy: number, size: number, f = font) => page.drawText(winAnsi(t), { x, y: yy, size, font: f, color: INK });
  const center = (t: string, size: number, f = font) => {
    for (const ln of wrap(t, f, size, W - 2 * M)) {
      text(ln, (W - f.widthOfTextAtSize(ln, size)) / 2, y - size, size, f);
      y -= size + 3;
    }
  };
  const newPage = () => { page = pdf.addPage([W, H]); y = H - M; };
  const ensure = (h: number) => { if (y - h < M + 14) newPage(); };

  const letterhead = (compact: boolean) => {
    const lh = doc.letterhead;
    if (!lh.name) return;
    const top = y;
    let x = M;
    if (logo) {
      // full letterhead: 42 pt high; small blocks such as wage slips: 20 pt
      const h = compact ? 20 : 42, maxW = compact ? 60 : 120, w = Math.min((logo.width / logo.height) * h, maxW);
      page.drawImage(logo, { x: M, y: y - h, width: w, height: w === maxW ? (maxW * logo.height) / logo.width : h });
      x = M + w + (compact ? 6 : 10);
    }
    text(lh.name, x, y - 13, compact ? 10 : 14, bold);
    y -= compact ? (logo ? 24 : 14) : 18;
    if (!compact) {
      for (const ln of wrap(lh.address, font, 8, W - x - M)) { text(ln, x, y - 8, 8); y -= 10; }
      const ids = lh.ids.map(([k, v]) => `${k}: ${v}`).join("   ");
      for (const ln of wrap(ids, font, 7.5, W - x - M)) { text(ln, x, y - 8, 7.5); y -= 10; }
      y = Math.min(y, top - 46);
      page.drawLine({ start: { x: M, y: y - 2 }, end: { x: W - M, y: y - 2 }, thickness: 0.8, color: LINE });
      y -= 8;
    }
  };

  const meta = (pairs: [string, Cell][]) => {
    const colW = (W - 2 * M) / 2 - 6;
    for (let i = 0; i < pairs.length; i += 2) {
      const cells = [pairs[i], pairs[i + 1]].filter(Boolean) as [string, Cell][];
      const lines = cells.map(([k, v]) => wrap(`${k}: ${fmtCell(v)}`, font, 8, colW));
      const h = Math.max(...lines.map((l) => l.length)) * 10;
      ensure(h);
      lines.forEach((ls, j) => ls.forEach((ln, k) => text(ln, M + j * (colW + 12), y - 8 - k * 10, 8)));
      y -= h + 1;
    }
    y -= 4;
  };

  const drawTable = (t: DocTable) => {
    if (doc.official) {
      // long headings may break after a slash, never inside a word
      const slash = (s: string) => s.replace(/(\w|')\/(?=\w)/g, "$1/ ");
      t = { ...t, columns: t.columns.map((c) => ({ ...c, label: slash(c.label) })), groups: t.groups?.map((g) => ({ ...g, label: slash(g.label) })) };
    }
    const n = t.columns.length;
    let size = n > 26 ? 5.5 : n > 18 ? 6.5 : n > 10 ? 7 : 8;
    const avail = W - 2 * M;
    // width by content: longest header word and typical cell length, then scaled to the page
    const sample = t.rows.slice(0, 200);
    const want = t.columns.map((c, i) => {
      const head = Math.max(...c.label.split(/\s+/).map((w) => bold.widthOfTextAtSize(winAnsi(w), size)));
      const cells = sample.map((r) => font.widthOfTextAtSize(winAnsi(fmtCell(r[i], c)), size));
      const typical = cells.length ? Math.min(Math.max(...cells), size * 22) : 0;
      return Math.max(head, typical, size * 1.6) + 6;
    });
    const total = want.reduce((a, b) => a + b, 0);
    let widths = want.map((w) => (w / total) * avail);
    if (doc.official) {
      const word = (s: string, f: PDFFont) => Math.max(0, ...winAnsi(s).split(/\s+/).map((w) => f.widthOfTextAtSize(w, size)));
      const least = () => t.columns.map((c, i) => Math.max(word(c.label, bold), ...sample.map((r) => word(fmtCell(r[i], c), font)), t.footer ? word(fmtCell(t.footer[i], c), bold) : 0) + 5);
      let min = least();
      while (min.reduce((a, b) => a + b, 0) > avail && size > 4.5) { size -= 0.25; min = least(); }
      const used = min.reduce((a, b) => a + b, 0);
      if (used <= avail) {
        const more = want.map((w, i) => Math.max(0, w - min[i]) + 1), m = more.reduce((a, b) => a + b, 0);
        widths = min.map((w, i) => w + (more[i] / m) * (avail - used));
      }
    }
    if (t.columns.every((c) => c.share)) widths = t.columns.map((c) => avail * c.share!);
    const cellLines = (vals: string[], f: PDFFont) => vals.map((v, i) => wrap(v, f, size, widths[i] - 4));
    const rowH = (lines: string[][]) => Math.max(...lines.map((l) => l.length)) * (size + 2) + 4;
    const drawRow = (lines: string[][], h: number, head: boolean, nums: boolean[], foot = false) => {
      let x = M;
      lines.forEach((ls, i) => {
        if (head) page.drawRectangle({ x, y: y - h, width: widths[i], height: h, color: GREY });
        page.drawRectangle({ x, y: y - h, width: widths[i], height: h, borderColor: LINE, borderWidth: 0.4 });
        ls.forEach((ln, k) => {
          const f = head ? bold : font;
          const tx = nums[i] && (!head || foot) ? x + widths[i] - 2 - f.widthOfTextAtSize(ln, size) : x + 2;
          page.drawText(ln, { x: tx, y: y - 2 - size - k * (size + 2), size, font: f, color: INK });
        });
        x += widths[i];
      });
      y -= h;
    };
    const nums = t.columns.map((c) => !!c.num);
    const box = (ls: string[], x: number, top: number, w: number, h: number, mid: boolean) => {
      page.drawRectangle({ x, y: top - h, width: w, height: h, color: GREY, borderColor: LINE, borderWidth: 0.4 });
      ls.forEach((ln, k) => page.drawText(ln, { x: mid ? x + (w - bold.widthOfTextAtSize(ln, size)) / 2 : x + 2, y: top - 2 - size - k * (size + 2), size, font: bold, color: INK }));
    };
    const high = (n: number) => n * (size + 2) + 4;
    const g = t.groups?.length ? headRows(t) : null;
    const xs = widths.map((_, i) => M + widths.slice(0, i).reduce((a, b) => a + b, 0));
    const spanW = (at: number, span: number) => widths.slice(at, at + span).reduce((a, b) => a + b, 0);
    const numH = t.numbers ? size + 6 : 0;
    const plain = g ? [] : cellLines(t.columns.map((c) => c.label), bold);
    const topH = g ? Math.max(...g.top.filter((c) => !c.down).map((c) => high(wrap(c.label, bold, size, spanW(c.at, c.span) - 4).length))) : 0;
    const subH = g ? Math.max(...g.sub.map((c) => high(wrap(c.label, bold, size, widths[c.at] - 4).length)), ...g.top.filter((c) => c.down).map((c) => high(wrap(c.label, bold, size, widths[c.at] - 4).length) - topH)) : 0;
    const headH = (g ? topH + subH : rowH(plain)) + numH;
    const drawHead = () => {
      if (g) {
        for (const c of g.top) { const w = spanW(c.at, c.span); box(wrap(c.label, bold, size, w - 4), xs[c.at], y, w, c.down ? topH + subH : topH, !c.down); }
        for (const c of g.sub) box(wrap(c.label, bold, size, widths[c.at] - 4), xs[c.at], y - topH, widths[c.at], subH, false);
        y -= topH + subH;
      } else drawRow(plain, rowH(plain), true, nums);
      if (t.numbers) { t.numbers.forEach((n, i) => box([winAnsi(n)], xs[i], y, widths[i], numH, true)); y -= numH; }
    };
    ensure(headH + size + 8);
    drawHead();
    if (!t.rows.length && doc.official) {
      // one line across the whole form
      const h = size + 12, note = winAnsi(t.empty ?? "NIL");
      page.drawRectangle({ x: M, y: y - h, width: avail, height: h, borderColor: LINE, borderWidth: 0.4 });
      page.drawText(note, { x: M + (avail - bold.widthOfTextAtSize(note, size + 1)) / 2, y: y - h / 2 - size / 2 + 1, size: size + 1, font: bold, color: INK });
      y -= h + 6;
      return;
    }
    const all = t.rows.length ? t.rows : [[t.empty ?? "NIL", ...Array(n - 1).fill("")]];
    for (const r of all) {
      const ls = cellLines(t.columns.map((c, i) => fmtCell(r[i], c)), font);
      const h = rowH(ls);
      if (y - h < M + 14) { newPage(); drawHead(); }
      drawRow(ls, h, false, nums);
    }
    if (t.footer) {
      const ls = cellLines(t.columns.map((c, i) => fmtCell(t.footer![i], c)), bold);
      const h = rowH(ls);
      ensure(h);
      drawRow(ls, h, true, nums, true);
    }
    y -= 6;
  };

  /** bordered label and value boxes of an official form */
  const boxes = (rows: Cell[][]) => {
    const A = W - 2 * M, size = 8;
    for (const row of rows) {
      const lw = A * (row.length === 2 && doc.orientation === "portrait" ? 0.42 : 0.2), vw = (A - lw * (row.length / 2)) / (row.length / 2);
      const cells = row.map((v, i) => wrap(fmtCell(v), i % 2 ? bold : font, size, (i % 2 ? vw : lw) - 6));
      const h = Math.max(...cells.map((c) => c.length)) * (size + 2) + 5;
      ensure(h);
      let x = M;
      cells.forEach((ls, i) => {
        const w = i % 2 ? vw : lw;
        page.drawRectangle({ x, y: y - h, width: w, height: h, borderColor: LINE, borderWidth: 0.4 });
        ls.forEach((ln, k) => text(ln, x + 3, y - 2 - size - k * (size + 2), size, i % 2 ? bold : font));
        x += w;
      });
      y -= h;
    }
    y -= 6;
  };

  const kv = (pairs: [string, Cell][]) => doc.official ? boxes(pairs.map(([k, v]) => [k, v])) : drawTable({ columns: [{ label: "Particulars" }, { label: "Details" }], rows: pairs.map(([k, v]) => [k, fmtCell(v)]) });

  const signature = (who?: DocSection["sign"]) => {
    ensure(48);
    y -= 26;
    text(who?.left ?? "Date: ____________", M, y, 8);
    const s1 = who?.right ?? "Signature of contractor / authorised signatory";
    const s2 = [doc.letterhead.signatory, doc.letterhead.signatoryDesignation ? `(${doc.letterhead.signatoryDesignation})` : ""].filter(Boolean).join(" ");
    text(s1, W - M - font.widthOfTextAtSize(s1, 8), y, 8);
    if (s2) text(s2, W - M - font.widthOfTextAtSize(winAnsi(s2), 8), y - 11, 8);
    text(doc.letterhead.name, W - M - bold.widthOfTextAtSize(winAnsi(doc.letterhead.name), 8), y - 22, 8, bold);
    y -= 30;
  };

  const section = (s: DocSection, first: boolean) => {
    if (s.newPage && !first) newPage();
    if (doc.official) { if (s.compact) ensure(330); /* the form's own boxes name the establishment */ }
    else if (first || s.newPage) letterhead(false);
    else if (s.compact) { ensure(160); letterhead(true); }
    if (s.formNo) center(s.formNo, 10, bold);
    if (s.rule) center(s.rule, 8);
    if (s.title) center(s.title, 11, bold);
    if (s.subtitle) center(s.subtitle, 7.5);
    y -= 3;
    if (s.boxes?.length) boxes(s.boxes);
    if (s.meta?.length) meta(s.meta);
    if (s.kv?.length) kv(s.kv);
    if (s.table && doc.official) drawTable(s.table);
    for (const p of s.paragraphs ?? []) {
      for (const ln of wrap(p, font, 9, W - 2 * M)) { ensure(12); text(ln, M, y - 9, 9); y -= 12; }
      y -= 4;
    }
    if (s.table && !doc.official) drawTable(s.table);
    if (s.signature) signature(s.sign);
    if (s.compact) {
      page.drawLine({ start: { x: M, y: y + 2 }, end: { x: W - M, y: y + 2 }, thickness: 0.3, color: LINE, dashArray: [3, 3] });
      y -= 8;
    }
  };

  doc.sections.forEach((s, i) => section(s, i === 0));
  for (const nt of doc.notes ?? []) { for (const ln of wrap(nt, font, 7, W - 2 * M)) { ensure(10); text(ln, M, y - 7, 7); y -= 9; } }

  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    const label = winAnsi(`${doc.title} - page ${i + 1} of ${pages.length}`);
    p.drawText(label, { x: W - M - font.widthOfTextAtSize(label, 7), y: M / 2, size: 7, font, color: rgb(0.45, 0.45, 0.45) });
  });
  return pdf.save();
}
