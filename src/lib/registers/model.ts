/**
 * One model per document, rendered three ways: HTML (screen and print), PDF (pdf-lib) and Excel (exceljs).
 * Builders in ./builders.ts produce it from plain data, so they are unit tested without a database.
 */
import type { Letterhead } from "../services/snapshot";

export type Cell = string | number | null | undefined;

export interface DocColumn {
  label: string;
  /** right-aligned number; Excel gets a number cell */
  num?: boolean;
  /** decimals for money columns (default 2 when num) */
  dp?: number;
}

export interface DocTable {
  columns: DocColumn[];
  rows: Cell[][];
  footer?: Cell[];
  /** shown when there are no rows */
  empty?: string;
}

export interface DocSection {
  /** form number line, e.g. "Form XVII" */
  formNo?: string;
  title?: string;
  /** act / rule line under the title */
  subtitle?: string;
  /** label: value pairs printed in two columns above the table */
  meta?: [string, Cell][];
  /** two-column particulars table (returns, cards, letters) */
  kv?: [string, Cell][];
  table?: DocTable;
  paragraphs?: string[];
  /** start on a new page and repeat the letterhead */
  newPage?: boolean;
  /** small block (wage slip) that should not be split across pages */
  compact?: boolean;
  signature?: boolean;
}

export interface DocModel {
  key: string;
  /** used for the file name and the Excel sheet */
  title: string;
  orientation: "landscape" | "portrait";
  letterhead: Letterhead;
  sections: DocSection[];
  notes?: string[];
  fileName: string;
}

/** Formats a cell for HTML and PDF. Numbers get Indian grouping. */
export function fmtCell(v: Cell, col?: DocColumn): string {
  if (v == null) return "";
  if (typeof v === "number") {
    const dp = col?.dp ?? (col?.num || !Number.isInteger(v) ? 2 : 0);
    return v.toLocaleString("en-IN", { minimumFractionDigits: dp, maximumFractionDigits: dp });
  }
  return v;
}

export const safeFile = (s: string) => s.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
