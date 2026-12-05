"use server";

import { requireAdmin } from "./auth";
import { pool, withTx } from "./db";
import { ENTRY_SELECT, commentsFor, historyFor } from "./editorial";
import {
  SLOT_LABEL,
  STATUS_LABEL,
  countWords,
  entryLabel,
  stripNordPaxNote,
  type EditorialComment,
  type EditorialEntry,
  type EditorialHistory,
  type HistoryChange,
} from "./editorial-shared";

// Server actions behind the editorial board. Each call re-checks that the
// caller is an admin. They return data instead of redirecting so that the
// board can autosave field by field.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export type EntryPatch = {
  entry_date?: string;
  slot?: string;
  format?: string | null;
  topic?: string | null;
  angle?: string | null;
  status?: string;
  draft_due?: string | null;
  notes?: string | null;
  body?: string | null;
  author_ids?: string[];
};

export type PatchResult =
  | { ok: true; entry: EditorialEntry }
  | { ok: false; error: string };

const COLUMNS: Record<string, string> = {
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

function shown(key: string, value: string | null): string | null {
  if (key === "status") return value ? STATUS_LABEL[value] ?? value : null;
  if (key === "slot") return value ? SLOT_LABEL[value] ?? value : null;
  return value;
}

function clean(key: string, raw: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw !== null && typeof raw !== "string") return { ok: false, error: "Invalid value." };
  const text = (raw ?? "").replace(/\r\n/g, "\n").trim();
  if (key === "entry_date") {
    if (!DAY.test(text)) return { ok: false, error: "Enter a valid date." };
    return { ok: true, value: text };
  }
  if (key === "draft_due") {
    if (text && !DAY.test(text)) return { ok: false, error: "Enter a valid date." };
    return { ok: true, value: text || null };
  }
  if (key === "slot") {
    if (!SLOT_LABEL[text]) return { ok: false, error: "Choose a slot." };
    return { ok: true, value: text };
  }
  if (key === "status") {
    if (!STATUS_LABEL[text]) return { ok: false, error: "Choose a status." };
    return { ok: true, value: text };
  }
  const limit = key === "body" ? 60000 : key === "topic" || key === "format" ? 300 : 5000;
  if (text.length > limit) return { ok: false, error: "That text is too long." };
  return { ok: true, value: text || null };
}

async function fetchEntry(client: { query: typeof pool.query }, id: string): Promise<EditorialEntry> {
  const { rows } = await client.query(`${ENTRY_SELECT} WHERE e.id = $1`, [id]);
  const entry = rows[0] as EditorialEntry;
  return { ...entry, notes: stripNordPaxNote(entry.notes) };
}

export async function patchEntry(id: string, patch: EntryPatch): Promise<PatchResult> {
  const admin = await requireAdmin();
  if (!UUID.test(id)) return { ok: false, error: "That entry does not exist." };
  const next: Record<string, string | null> = {};
  for (const key of Object.keys(COLUMNS)) {
    if (!(key in patch)) continue;
    const parsed = clean(key, (patch as Record<string, unknown>)[key]);
    if (!parsed.ok) return parsed;
    next[key] = parsed.value;
  }
  let authors: string[] | undefined;
  if (patch.author_ids !== undefined) {
    if (!Array.isArray(patch.author_ids)) return { ok: false, error: "Invalid authors." };
    authors = [...new Set(patch.author_ids.map((a) => String(a).toLowerCase()).filter((a) => UUID.test(a)))];
  }
  try {
    return await withTx(async (client): Promise<PatchResult> => {
      const { rows } = await client.query<Record<string, string | null>>(
        `SELECT to_char(entry_date,'YYYY-MM-DD') AS entry_date, slot, format, topic, angle, status,
                to_char(draft_due,'YYYY-MM-DD') AS draft_due, notes, body
         FROM editorial_entries WHERE id = $1 FOR UPDATE`,
        [id],
      );
      const before = rows[0];
      if (!before) return { ok: false, error: "That entry no longer exists." };
      const changes: HistoryChange[] = [];
      const sets: string[] = [];
      const values: unknown[] = [id];
      for (const [key, value] of Object.entries(next)) {
        const from = before[key] ?? null;
        if (from === value) continue;
        values.push(value);
        sets.push(`${key} = $${values.length}${key === "entry_date" || key === "draft_due" ? "::date" : ""}`);
        changes.push(
          key === "body"
            ? { field: COLUMNS[key], from: `${countWords(from)} words`, to: `${countWords(value)} words` }
            : { field: COLUMNS[key], from: shown(key, from), to: shown(key, value) },
        );
      }
      if (authors) {
        const { rows: old } = await client.query<{ profile_id: string; display_name: string }>(
          `SELECT ea.profile_id, p.display_name FROM editorial_entry_authors ea
           JOIN profiles p ON p.id = ea.profile_id WHERE ea.entry_id = $1 ORDER BY p.display_name`,
          [id],
        );
        const oldIds = new Set(old.map((a) => a.profile_id.toLowerCase()));
        const same = oldIds.size === authors.length && authors.every((a) => oldIds.has(a));
        if (!same) {
          await client.query(`DELETE FROM editorial_entry_authors WHERE entry_id = $1`, [id]);
          for (const profileId of authors) {
            await client.query(
              `INSERT INTO editorial_entry_authors (entry_id, profile_id) SELECT $1, id FROM profiles WHERE id = $2`,
              [id, profileId],
            );
          }
          const { rows: fresh } = await client.query<{ display_name: string }>(
            `SELECT p.display_name FROM editorial_entry_authors ea JOIN profiles p ON p.id = ea.profile_id
             WHERE ea.entry_id = $1 ORDER BY p.display_name`,
            [id],
          );
          changes.push({
            field: "Authors",
            from: old.map((a) => a.display_name).join(", ") || null,
            to: fresh.map((a) => a.display_name).join(", ") || null,
          });
        }
      }
      if (changes.length) {
        values.push(admin.id);
        await client.query(
          `UPDATE editorial_entries SET ${sets.length ? sets.join(", ") + "," : ""} updated_by = $${values.length}, updated_at = now() WHERE id = $1`,
          values,
        );
        const merged = { ...before, ...next };
        await client.query(
          `INSERT INTO editorial_history (entry_id, entry_label, actor_id, actor_name, action, changes)
           VALUES ($1, $2, $3, $4, 'updated', $5::jsonb)`,
          [id, entryLabel({ entry_date: merged.entry_date as string, slot: merged.slot as string, topic: merged.topic }), admin.id, admin.display_name, JSON.stringify(changes)],
        );
      }
      return { ok: true, entry: await fetchEntry(client, id) };
    });
  } catch (error) {
    console.error("[editorial] patch failed", error instanceof Error ? error.message.split("\n")[0] : error);
    return { ok: false, error: "Could not save. Try again." };
  }
}

export async function createQuickEntry(entryDate: string, slot: string): Promise<PatchResult> {
  const admin = await requireAdmin();
  if (!DAY.test(entryDate) || !SLOT_LABEL[slot]) return { ok: false, error: "Invalid entry." };
  try {
    return await withTx(async (client): Promise<PatchResult> => {
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO editorial_entries (entry_date, slot, status, created_by, updated_by)
         VALUES ($1::date, $2, 'idea', $3, $3) RETURNING id`,
        [entryDate, slot, admin.id],
      );
      const id = rows[0].id;
      await client.query(
        `INSERT INTO editorial_history (entry_id, entry_label, actor_id, actor_name, action, changes)
         VALUES ($1, $2, $3, $4, 'created', '[]'::jsonb)`,
        [id, entryLabel({ entry_date: entryDate, slot, topic: null }), admin.id, admin.display_name],
      );
      return { ok: true, entry: await fetchEntry(client, id) };
    });
  } catch (error) {
    console.error("[editorial] create failed", error instanceof Error ? error.message.split("\n")[0] : error);
    return { ok: false, error: "Could not add the entry." };
  }
}

export async function deleteQuickEntry(id: string): Promise<{ ok: boolean; error?: string }> {
  const admin = await requireAdmin();
  if (!UUID.test(id)) return { ok: false, error: "That entry does not exist." };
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
  return { ok: true };
}

export async function loadEntryExtras(id: string): Promise<{ comments: EditorialComment[]; history: EditorialHistory[] }> {
  await requireAdmin();
  if (!UUID.test(id)) return { comments: [], history: [] };
  const [comments, history] = await Promise.all([commentsFor(id), historyFor(id, 30)]);
  return { comments, history };
}

export async function addInlineComment(
  id: string,
  kind: string,
  body: string,
): Promise<{ ok: true; comments: EditorialComment[] } | { ok: false; error: string }> {
  const admin = await requireAdmin();
  if (!UUID.test(id)) return { ok: false, error: "That entry does not exist." };
  const text = String(body ?? "").trim();
  if (!text) return { ok: false, error: "Write the note first." };
  if (text.length > 5000) return { ok: false, error: "Keep it under 5,000 characters." };
  const { rowCount } = await pool.query(
    `INSERT INTO editorial_comments (entry_id, author_id, kind, body)
     SELECT id, $2, $3, $4 FROM editorial_entries WHERE id = $1`,
    [id, admin.id, kind === "proposal" ? "proposal" : "comment", text],
  );
  if (!rowCount) return { ok: false, error: "That entry no longer exists." };
  return { ok: true, comments: await commentsFor(id) };
}
