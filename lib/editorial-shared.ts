// Constants and types shared by the server and the browser. No database code here.

export const SLOTS = [
  { value: "founding", label: "Founding" },
  { value: "A", label: "Slot A" },
  { value: "B", label: "Slot B" },
] as const;
export type EditorialSlot = (typeof SLOTS)[number]["value"];

export const STATUSES = [
  { value: "idea", label: "Idea" },
  { value: "requested", label: "Requested" },
  { value: "draft_received", label: "Draft received" },
  { value: "in_review", label: "In review" },
  { value: "approved", label: "Approved" },
  { value: "published", label: "Published" },
] as const;
export type EditorialStatus = (typeof STATUSES)[number]["value"];

export const SLOT_LABEL: Record<string, string> = Object.fromEntries(SLOTS.map((s) => [s.value, s.label]));
export const STATUS_LABEL: Record<string, string> = Object.fromEntries(STATUSES.map((s) => [s.value, s.label]));

export type EditorialEntry = {
  id: string;
  entry_date: string;
  slot: EditorialSlot;
  format: string | null;
  topic: string | null;
  angle: string | null;
  status: EditorialStatus;
  draft_due: string | null;
  notes: string | null;
  body: string | null;
  updated_at: string;
  updated_by_name: string | null;
  authors: { id: string; name: string }[];
};

export type EditorialComment = {
  id: string;
  kind: "comment" | "proposal";
  body: string;
  author_name: string | null;
  created_at: string;
};

export type HistoryChange = { field: string; from: string | null; to: string | null };
export type EditorialHistory = {
  id: string;
  entry_id: string | null;
  entry_label: string;
  actor_name: string;
  action: "created" | "updated" | "deleted";
  changes: HistoryChange[];
  created_at: string;
};

export function entryLabel(entry: { entry_date: string; slot: string; topic: string | null }): string {
  return `${entry.entry_date} · ${SLOT_LABEL[entry.slot] ?? entry.slot}${entry.topic ? ` · ${entry.topic}` : ""}`;
}

export function formatDay(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatShortDay(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

export function formatStamp(value: string): string {
  return new Date(value).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/New_York",
  });
}

export function formatBadge(format: string | null): "Multi-voice" | "Spotlight" | null {
  const f = (format ?? "").toLowerCase();
  if (/multi[\s-]?voice/.test(f)) return "Multi-voice";
  if (/spotlight|interview/.test(f)) return "Spotlight";
  return null;
}

export function countWords(text: string | null): number {
  const t = (text ?? "").trim();
  return t ? t.split(/\s+/).length : 0;
}

export const NORDPAX_LABEL = "NordPax";

export function isNordPaxSlot(slot: string): boolean {
  return slot === "B";
}

/** Seeded Slot B notes used to start with this line; the author chip now carries it. */
export function stripNordPaxNote(notes: string | null): string | null {
  if (!notes) return notes;
  const cleaned = notes.replace(/^Written by NordPax\.\s*/i, "").replace(/^\n+/, "").trimEnd();
  return cleaned || null;
}
