import { pool } from "./db";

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
  updated_at: Date;
  updated_by_name: string | null;
  authors: { id: string; name: string }[];
};

const SELECT = `
  SELECT e.id, to_char(e.entry_date, 'YYYY-MM-DD') AS entry_date, e.slot, e.format, e.topic, e.angle,
         e.status, to_char(e.draft_due, 'YYYY-MM-DD') AS draft_due, e.notes, e.body, e.updated_at,
         u.display_name AS updated_by_name,
         COALESCE((
           SELECT json_agg(json_build_object('id', p.id, 'name', p.display_name) ORDER BY p.display_name)
           FROM editorial_entry_authors ea JOIN profiles p ON p.id = ea.profile_id
           WHERE ea.entry_id = e.id
         ), '[]'::json) AS authors
  FROM editorial_entries e LEFT JOIN profiles u ON u.id = e.updated_by`;

export async function listEntries(): Promise<EditorialEntry[]> {
  const { rows } = await pool.query<EditorialEntry>(`${SELECT} ORDER BY e.entry_date, e.slot, e.created_at`);
  return rows;
}

export async function getEntry(id: string): Promise<EditorialEntry | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { rows } = await pool.query<EditorialEntry>(`${SELECT} WHERE e.id = $1`, [id]);
  return rows[0] ?? null;
}

export async function activeMembers(): Promise<{ id: string; display_name: string }[]> {
  const { rows } = await pool.query<{ id: string; display_name: string }>(
    `SELECT id, display_name FROM profiles WHERE status = 'active' ORDER BY display_name`,
  );
  return rows;
}

export type EditorialComment = {
  id: string;
  kind: "comment" | "proposal";
  body: string;
  author_name: string | null;
  created_at: Date;
};

export async function commentsFor(entryId: string): Promise<EditorialComment[]> {
  const { rows } = await pool.query<EditorialComment>(
    `SELECT c.id, c.kind, c.body, p.display_name AS author_name, c.created_at
     FROM editorial_comments c LEFT JOIN profiles p ON p.id = c.author_id
     WHERE c.entry_id = $1 ORDER BY c.created_at`,
    [entryId],
  );
  return rows;
}

export type HistoryChange = { field: string; from: string | null; to: string | null };
export type EditorialHistory = {
  id: string;
  entry_id: string | null;
  entry_label: string;
  actor_name: string;
  action: "created" | "updated" | "deleted";
  changes: HistoryChange[];
  created_at: Date;
};

export async function historyFor(entryId: string | null, limit = 40): Promise<EditorialHistory[]> {
  const { rows } = entryId
    ? await pool.query<EditorialHistory>(
        `SELECT id, entry_id, entry_label, actor_name, action, changes, created_at
         FROM editorial_history WHERE entry_id = $1 ORDER BY created_at DESC LIMIT $2`,
        [entryId, limit],
      )
    : await pool.query<EditorialHistory>(
        `SELECT id, entry_id, entry_label, actor_name, action, changes, created_at
         FROM editorial_history ORDER BY created_at DESC LIMIT $1`,
        [limit],
      );
  return rows;
}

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
