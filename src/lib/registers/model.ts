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
  /** fixed share of the table width (give it to every column of the table) */
  share?: number;
}

export interface DocTable {
  columns: DocColumn[];
  rows: Cell[][];
  footer?: Cell[];
  /** shown when there are no rows */
  empty?: string;
  /** a heading over several columns (from and to are column positions, both included) */
  groups?: { label: string; from: number; to: number }[];
  /** the row of column numbers official forms print under the headings */
  numbers?: string[];
}

export interface DocSection {
  /** form number line, e.g. "Form XVII" */
  formNo?: string;
  title?: string;
  /** rule line between the form number and the title, as official forms print it */
  rule?: string;
  /** act / rule line under the title */
  subtitle?: string;
  /** bordered boxes at the top of an official form: label, value, label, value... per line */
  boxes?: Cell[][];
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
  /** who signs, as the form words it: right is the employer, left (with it) the worker */
  sign?: { left?: string; right?: string };
}

export interface DocModel {
  key: string;
  /** used for the file name and the Excel sheet */
  title: string;
  orientation: "landscape" | "portrait";
  /** paper for a very wide form (default A4) */
  paper?: "A3";
  letterhead: Letterhead;
  sections: DocSection[];
  notes?: string[];
  /** an official form printed as it is prescribed: no letterhead (the form's own boxes name the establishment) */
  official?: boolean;
  fileName: string;
}

/** The two heading rows of a table with grouped columns: a column outside every group spans both. */
export function headRows(t: DocTable): { top: { label: string; span: number; down: boolean; at: number }[]; sub: { label: string; at: number }[] } {
  const top: { label: string; span: number; down: boolean; at: number }[] = [], sub: { label: string; at: number }[] = [];
  for (let i = 0; i < t.columns.length; i++) {
    const g = t.groups?.find((x) => x.from === i);
    if (!g) { top.push({ label: t.columns[i].label, span: 1, down: true, at: i }); continue; }
    top.push({ label: g.label, span: g.to - g.from + 1, down: false, at: i });
    for (; i <= g.to; i++) sub.push({ label: t.columns[i].label, at: i });
    i--;
  }
  return { top, sub };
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
