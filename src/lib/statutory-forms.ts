/** Reads the act and document forms (Statutory pages and the Developer Admin's library). */
import { FIELDS, type DocTemplate } from "./statutory";
import type { ActInput, DocInput } from "./services/statutory";

const g = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export function readActForm(fd: FormData): ActInput {
  return {
    code: g(fd, "code"), name: g(fd, "name"), shortName: g(fd, "shortName"), stateName: g(fd, "stateName"), level: g(fd, "level"),
    covers: g(fd, "covers"), appliesTo: g(fd, "appliesTo"), source: g(fd, "source"), verified: fd.get("verified") === "on", active: fd.get("has_active") ? fd.get("active") === "on" : true,
  };
}

/** Columns come from ticked boxes (col_<key>) ordered by their position box (pos_<key>), then by the list order. */
export function readTemplate(fd: FormData): DocTemplate {
  const keys = Object.keys(FIELDS);
  const columns = keys.filter((k) => fd.get(`col_${k}`) === "on")
    .map((k, i) => ({ k, pos: Number(g(fd, `pos_${k}`)) || 1000 + i, i }))
    .sort((a, b) => a.pos - b.pos || a.i - b.i).map((x) => x.k);
  const onlyWhere = g(fd, "onlyWhere");
  return {
    columns, perSite: fd.get("perSite") === "on", orientation: g(fd, "orientation") === "portrait" ? "portrait" : "landscape",
    totals: fd.get("totals") === "on", onlyWhere: onlyWhere || undefined, note: g(fd, "note") || undefined,
  };
}

export function readDocForm(fd: FormData): DocInput {
  const kind = g(fd, "kind");
  return {
    code: g(fd, "code"), formNo: g(fd, "formNo"), title: g(fd, "title"), ruleRef: g(fd, "ruleRef"), frequency: g(fd, "frequency"), due: g(fd, "due"), kind,
    builderKey: g(fd, "builderKey"), fileKey: g(fd, "fileKey"), template: kind === "template" ? readTemplate(fd) : null, howTo: g(fd, "howTo"),
    verified: fd.get("verified") === "on", active: fd.get("has_active") ? fd.get("active") === "on" : true,
  };
}
