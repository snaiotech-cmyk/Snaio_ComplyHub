/** Logo on documents, logo size, and site colours. */
import ExcelJS from "exceljs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { fitInto, imageSize } from "@/lib/registers/image-size";
import type { DocModel } from "@/lib/registers/model";
import { renderPdf } from "@/lib/registers/render-pdf";
import { plainXlsx, renderXlsx } from "@/lib/registers/render-xlsx";
import { letterheadFrom } from "@/lib/services/snapshot";
import { SITE_COLOR_NAMES, siteColor } from "@/lib/site-colors";

// 1 x 1 PNG
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

function pngHeader(w: number, h: number) {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}
function jpegHeader(w: number, h: number) {
  // SOI, APP0 (length 4), SOF0 with height and width
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 0, 0, 0]);
}

const lh = letterheadFrom({ companyName: "Sunrise Facility Services", companyAddress: "Chennai", pfCode: "TN/123" }, { mime: "image/png", data: PNG });
const doc = (compact: boolean): DocModel => ({
  key: "test", title: "Wage slips", fileName: "slips", orientation: "portrait", letterhead: lh,
  sections: [1, 2, 3].map((i) => ({ title: `Wage slip ${i}`, compact, kv: [["Name", `Worker ${i}`], ["Net pay", 1000 * i]] })),
});

describe("logo size", () => {
  it("reads PNG and JPEG sizes", () => {
    expect(imageSize(pngHeader(400, 100))).toEqual({ width: 400, height: 100 });
    expect(imageSize(jpegHeader(300, 150))).toEqual({ width: 300, height: 150 });
    expect(imageSize(new Uint8Array([1, 2, 3]))).toBeNull();
  });
  it("keeps the logo's shape inside the letterhead box", () => {
    expect(fitInto({ width: 400, height: 100 }, 110, 48)).toEqual({ width: 110, height: 28 });
    expect(fitInto({ width: 100, height: 100 }, 110, 48)).toEqual({ width: 48, height: 48 });
    expect(fitInto(null, 110, 48)).toEqual({ width: 110, height: 48 });
  });
});

describe("logo on documents", () => {
  it("Excel registers carry the logo", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await renderXlsx(doc(false)) as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    expect(ws.getImages().length).toBe(1);
    expect(String(ws.getCell("B1").value)).toBe("Sunrise Facility Services");
  });

  it("PDF wage slips (small blocks) still render with the logo", async () => {
    const pdf = await PDFDocument.load(await renderPdf(doc(true)));
    expect(pdf.getPageCount()).toBeGreaterThan(0);
    // the logo is embedded once and drawn on each slip
    const withImage = await renderPdf(doc(true));
    const without = await renderPdf({ ...doc(true), letterhead: { ...lh, logo: null } });
    expect(withImage.length).toBeGreaterThan(without.length);
  });

  it("portal upload files stay plain (no logo, header in row 1)", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await plainXlsx([{ name: "ESI", headers: ["IP Number", "IP Name"], rows: [["123", "A"]] }]) as unknown as ArrayBuffer);
    expect(wb.worksheets[0].getImages().length).toBe(0);
    expect(wb.worksheets[0].getCell("A1").value).toBe("IP Number");
  });
});

describe("site colours", () => {
  it("uses the chosen colour, or picks one from the id", () => {
    expect(siteColor({ id: 5, color: "Mint" }).name).toBe("Mint");
    expect(siteColor({ id: 1, color: null }).name).toBe(SITE_COLOR_NAMES[0]);
    expect(siteColor({ id: 2 }).name).toBe(SITE_COLOR_NAMES[1]);
    expect(siteColor({ id: 1 + SITE_COLOR_NAMES.length }).name).toBe(SITE_COLOR_NAMES[0]);
    expect(siteColor({ id: 3, color: "Not a colour" }).name).toBe(SITE_COLOR_NAMES[2]);
  });
  it("neighbouring sites look different", () => {
    const names = [1, 2, 3, 4, 5, 6, 7, 8].map((id) => siteColor({ id }).name);
    expect(new Set(names).size).toBe(8);
  });
});
