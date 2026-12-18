/** Field definitions shared by the screens (server) and the form (browser). No database imports here. */
export type FieldType = "text" | "textarea" | "number" | "money" | "date" | "select" | "checkbox" | "email" | "ref";
export type RefKey = "clients" | "sites" | "employees" | "salaryTemplates" | "payComponents" | "placements" | "periods" | "departments" | "leaveTypes" | "designations" | "schedules";

/** Value a select posts when "Add new…" is chosen (the name comes in <field>__new). */
export const NEW_OPTION = "__new";

export interface FieldDef {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: readonly string[];
  /** a select whose choices are the codes of a master (e.g. leave types) */
  optionsRef?: RefKey;
  /** a free-text field that suggests the names of a master as you type */
  suggestRef?: RefKey;
  /** with optionsRef: the form offers "Add new…", which also adds the typed name to that master */
  addable?: boolean;
  /** shown only while this checkbox of the same form is ticked */
  showIf?: string;
  ref?: RefKey;
  help?: string;
  default?: string | number | boolean;
  /** shown in the list table */
  list?: boolean;
  /** filled by the app; shown but not editable */
  readOnly?: boolean;
  /** extra CSV header names accepted on import (v19 Creator export names) */
  aliases?: string[];
  section?: string;
  /** height of a textarea, in lines */
  rows?: number;
}
