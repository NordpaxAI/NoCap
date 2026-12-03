import { pool } from "./db";
import { stripNordPaxNote, type EditorialComment, EditorialEntry, EditorialHistory } from "./editorial-shared";

export * from "./editorial-shared";

function withNotes(entry: EditorialEntry): EditorialEntry {
  return { ...entry, notes: stripNordPaxNote(entry.notes) };
}

const ISO = `'YYYY-MM-DD"T"HH24:MI:SS"Z"'`;

export const ENTRY_SELECT = `
  SELECT e.id, to_char(e.entry_date, 'YYYY-MM-DD') AS entry_date, e.slot, e.format, e.topic, e.angle,
         e.status, to_char(e.draft_due, 'YYYY-MM-DD') AS draft_due, e.notes, e.body,
         to_char(e.updated_at AT TIME ZONE 'UTC', ${ISO}) AS updated_at,
         u.display_name AS updated_by_name,
         COALESCE((
           SELECT json_agg(json_build_object('id', p.id, 'name', p.display_name) ORDER BY p.display_name)
           FROM editorial_entry_authors ea JOIN profiles p ON p.id = ea.profile_id
           WHERE ea.entry_id = e.id
         ), '[]'::json) AS authors
  FROM editorial_entries e LEFT JOIN profiles u ON u.id = e.updated_by`;

export async function listEntries(): Promise<EditorialEntry[]> {
  const { rows } = await pool.query<EditorialEntry>(`${ENTRY_SELECT} ORDER BY e.entry_date, e.slot, e.created_at`);
  return rows.map(withNotes);
}

export async function getEntry(id: string): Promise<EditorialEntry | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { rows } = await pool.query<EditorialEntry>(`${ENTRY_SELECT} WHERE e.id = $1`, [id]);
  return rows[0] ? withNotes(rows[0]) : null;
}

export async function activeMembers(): Promise<{ id: string; display_name: string }[]> {
  const { rows } = await pool.query<{ id: string; display_name: string }>(
    `SELECT id, display_name FROM profiles WHERE status = 'active' ORDER BY display_name`,
  );
  return rows;
}

export async function commentsFor(entryId: string): Promise<EditorialComment[]> {
  const { rows } = await pool.query<EditorialComment>(
    `SELECT c.id, c.kind, c.body, p.display_name AS author_name,
            to_char(c.created_at AT TIME ZONE 'UTC', ${ISO}) AS created_at
     FROM editorial_comments c LEFT JOIN profiles p ON p.id = c.author_id
     WHERE c.entry_id = $1 ORDER BY c.created_at`,
    [entryId],
  );
  return rows;
}

export async function historyFor(entryId: string | null, limit = 40): Promise<EditorialHistory[]> {
  const cols = `id, entry_id, entry_label, actor_name, action, changes, to_char(created_at AT TIME ZONE 'UTC', ${ISO}) AS created_at`;
  const { rows } = entryId
    ? await pool.query<EditorialHistory>(
        `SELECT ${cols} FROM editorial_history WHERE entry_id = $1 ORDER BY editorial_history.created_at DESC LIMIT $2`,
        [entryId, limit],
      )
    : await pool.query<EditorialHistory>(
        `SELECT ${cols} FROM editorial_history ORDER BY editorial_history.created_at DESC LIMIT $1`,
        [limit],
      );
  return rows;
}
