"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "./auth";
import { pool, withTx } from "./db";
import { STATUS_LABEL, SLOT_LABEL, entryLabel, type HistoryChange } from "./editorial-shared";

const BASE = "/area/admin/editorial";

function go(path: string, error?: string): never {
  redirect(error ? `${path}${path.includes("?") ? "&" : "?"}error=${encodeURIComponent(error)}` : path);
}

function text(formData: FormData, key: string): string {
  return String(formData.get(key) || "").trim();
}

function optional(formData: FormData, key: string): string | null {
  return text(formData, key) || null;
}

function day(formData: FormData, key: string): string | null {
  const value = text(formData, key);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLOT_VALUES = new Set(["A", "B", "founding"]);
const STATUS_VALUES = new Set(Object.keys(STATUS_LABEL));

type Fields = {
  entry_date: string;
  slot: string;
  format: string | null;
  topic: string | null;
  angle: string | null;
  status: string;
  draft_due: string | null;
  notes: string | null;
  body: string | null;
};

function parseFields(formData: FormData): Fields | string {
  const entry_date = day(formData, "entry_date");
  const slot = text(formData, "slot");
  const status = text(formData, "status") || "idea";
  if (!entry_date) return "Enter a publication date.";
  if (!SLOT_VALUES.has(slot)) return "Choose a slot.";
  if (!STATUS_VALUES.has(status)) return "Choose a status.";
  const body = String(formData.get("body") ?? "").replace(/\r\n/g, "\n").trim();
  return {
    entry_date,
    slot,
    format: optional(formData, "format"),
    topic: optional(formData, "topic"),
    angle: optional(formData, "angle"),
    status,
    draft_due: day(formData, "draft_due"),
    notes: optional(formData, "notes"),
    body: body || null,
  };
}

function authorIds(formData: FormData): string[] {
  const seen = new Set<string>();
  for (const value of formData.getAll("author_ids")) {
    const id = String(value);
    if (UUID.test(id)) seen.add(id.toLowerCase());
  }
  return [...seen];
}

function show(field: string, value: string | null): string | null {
  if (field === "status") return value ? STATUS_LABEL[value] ?? value : null;
  if (field === "slot") return value ? SLOT_LABEL[value] ?? value : null;
  return value;
}

function words(value: string | null): number {
  return value ? value.trim().split(/\s+/).length : 0;
}

const LABELS: Record<keyof Fields, string> = {
  entry_date: "Date",
  slot: "Slot",
  format: "Format",
  topic: "Topic",
  angle: "Angle",
  status: "Status",
  draft_due: "Draft due",
  notes: "Notes",
  body: "Text",
};

export async function createEntry(formData: FormData) {
  const admin = await requireAdmin();
  const fields = parseFields(formData);
  if (typeof fields === "string") go(BASE, fields);
  const authors = authorIds(formData);
  const id = await withTx(async (client) => {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO editorial_entries (entry_date, slot, format, topic, angle, status, draft_due, notes, body, created_by, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10) RETURNING id`,
      [fields.entry_date, fields.slot, fields.format, fields.topic, fields.angle, fields.status, fields.draft_due, fields.notes, fields.body, admin.id],
    );
    const entryId = rows[0].id;
    for (const profileId of authors) {
      await client.query(
        `INSERT INTO editorial_entry_authors (entry_id, profile_id)
         SELECT $1, id FROM profiles WHERE id = $2`,
        [entryId, profileId],
      );
    }
    await client.query(
      `INSERT INTO editorial_history (entry_id, entry_label, actor_id, actor_name, action, changes)
       VALUES ($1, $2, $3, $4, 'created', '[]'::jsonb)`,
      [entryId, entryLabel(fields), admin.id, admin.display_name],
    );
    return entryId;
  });
  revalidatePath(BASE);
  redirect(`${BASE}/${id}?created=1`);
}

export async function saveEntry(formData: FormData) {
  const admin = await requireAdmin();
  const id = text(formData, "entry_id");
  if (!UUID.test(id)) go(BASE, "That entry does not exist.");
  const back = `${BASE}/${id}`;
  const fields = parseFields(formData);
  if (typeof fields === "string") go(back, fields);
  const authors = authorIds(formData);
  const found = await withTx(async (client) => {
    const { rows } = await client.query<Record<string, string | null>>(
      `SELECT to_char(entry_date,'YYYY-MM-DD') AS entry_date, slot, format, topic, angle, status,
              to_char(draft_due,'YYYY-MM-DD') AS draft_due, notes, body
       FROM editorial_entries WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const before = rows[0];
    if (!before) return false;
    const changes: HistoryChange[] = [];
    for (const key of Object.keys(LABELS) as (keyof Fields)[]) {
      const from = before[key] ?? null;
      const to = fields[key] ?? null;
      if (from === to) continue;
      if (key === "body") {
        changes.push({ field: LABELS[key], from: `${words(from)} words`, to: `${words(to)} words` });
      } else {
        changes.push({ field: LABELS[key], from: show(key, from), to: show(key, to) });
      }
    }
    const { rows: oldAuthors } = await client.query<{ profile_id: string; display_name: string }>(
      `SELECT ea.profile_id, p.display_name FROM editorial_entry_authors ea JOIN profiles p ON p.id = ea.profile_id
       WHERE ea.entry_id = $1 ORDER BY p.display_name`,
      [id],
    );
    const oldIds = new Set(oldAuthors.map((a) => a.profile_id.toLowerCase()));
    const sameAuthors = oldIds.size === authors.length && authors.every((a) => oldIds.has(a));
    if (!sameAuthors) {
      await client.query(`DELETE FROM editorial_entry_authors WHERE entry_id = $1`, [id]);
      for (const profileId of authors) {
        await client.query(
          `INSERT INTO editorial_entry_authors (entry_id, profile_id) SELECT $1, id FROM profiles WHERE id = $2`,
          [id, profileId],
        );
      }
      const { rows: newAuthors } = await client.query<{ display_name: string }>(
        `SELECT p.display_name FROM editorial_entry_authors ea JOIN profiles p ON p.id = ea.profile_id
         WHERE ea.entry_id = $1 ORDER BY p.display_name`,
        [id],
      );
      changes.push({
        field: "Authors",
        from: oldAuthors.map((a) => a.display_name).join(", ") || null,
        to: newAuthors.map((a) => a.display_name).join(", ") || null,
      });
    }
    if (changes.length === 0) return true;
    await client.query(
      `UPDATE editorial_entries SET entry_date=$2, slot=$3, format=$4, topic=$5, angle=$6, status=$7,
         draft_due=$8, notes=$9, body=$10, updated_by=$11, updated_at=now() WHERE id=$1`,
      [id, fields.entry_date, fields.slot, fields.format, fields.topic, fields.angle, fields.status, fields.draft_due, fields.notes, fields.body, admin.id],
    );
    await client.query(
      `INSERT INTO editorial_history (entry_id, entry_label, actor_id, actor_name, action, changes)
       VALUES ($1, $2, $3, $4, 'updated', $5::jsonb)`,
      [id, entryLabel(fields), admin.id, admin.display_name, JSON.stringify(changes)],
    );
    return true;
  });
  if (!found) go(BASE, "That entry no longer exists.");
  revalidatePath(BASE);
  revalidatePath(back);
  redirect(`${back}?saved=1`);
}

export async function deleteEntry(formData: FormData) {
  const admin = await requireAdmin();
  const id = text(formData, "entry_id");
  if (!UUID.test(id)) go(BASE, "That entry does not exist.");
  await withTx(async (client) => {
    const { rows } = await client.query<{ entry_date: string; slot: string; topic: string | null }>(
      `SELECT to_char(entry_date,'YYYY-MM-DD') AS entry_date, slot, topic FROM editorial_entries WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (!rows[0]) return;
    await client.query(`DELETE FROM editorial_entries WHERE id = $1`, [id]);
    await client.query(
      `INSERT INTO editorial_history (entry_id, entry_label, actor_id, actor_name, action, changes)
       VALUES ($1, $2, $3, $4, 'deleted', '[]'::jsonb)`,
      [id, entryLabel(rows[0]), admin.id, admin.display_name],
    );
  });
  revalidatePath(BASE);
  redirect(`${BASE}?deleted=1`);
}

export async function addEditorialComment(formData: FormData) {
  const admin = await requireAdmin();
  const id = text(formData, "entry_id");
  if (!UUID.test(id)) go(BASE, "That entry does not exist.");
  const back = `${BASE}/${id}`;
  const body = text(formData, "comment");
  const kind = text(formData, "kind") === "proposal" ? "proposal" : "comment";
  if (!body) go(`${back}#comments`, "Write the comment first.");
  if (body.length > 5000) go(`${back}#comments`, "Keep the comment under 5,000 characters.");
  const { rowCount } = await pool.query(
    `INSERT INTO editorial_comments (entry_id, author_id, kind, body)
     SELECT id, $2, $3, $4 FROM editorial_entries WHERE id = $1`,
    [id, admin.id, kind, body],
  );
  if (!rowCount) go(BASE, "That entry no longer exists.");
  revalidatePath(back);
  redirect(`${back}?commented=1#comments`);
}

export async function deleteEditorialComment(formData: FormData) {
  const admin = await requireAdmin();
  const id = text(formData, "entry_id");
  const commentId = text(formData, "comment_id");
  if (!UUID.test(id) || !UUID.test(commentId)) go(BASE, "That comment does not exist.");
  await pool.query(`DELETE FROM editorial_comments WHERE id = $1 AND entry_id = $2 AND author_id = $3`, [commentId, id, admin.id]);
  revalidatePath(`${BASE}/${id}`);
  redirect(`${BASE}/${id}#comments`);
}
