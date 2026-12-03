import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { DeleteControl } from "@/components/delete-control";
import { EditorialForm } from "@/components/editorial-form";
import { SubmitButton } from "@/components/submit-button";
import { requireAdmin } from "@/lib/auth";
import { addEditorialComment, deleteEditorialComment, deleteEntry } from "@/lib/editorial-actions";
import { SLOT_LABEL, STATUS_LABEL, activeMembers, commentsFor, formatDay, getEntry, historyFor } from "@/lib/editorial";
import { formatWhen } from "@/lib/time";

export const metadata = { title: "Editorial entry" };
export const dynamic = "force-dynamic";

export default async function EditorialEntryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string; created?: string; commented?: string }>;
}) {
  const admin = await requireAdmin();
  const { id } = await params;
  const { error, saved, created, commented } = await searchParams;
  const entry = await getEntry(id);
  if (!entry) notFound();
  const [members, comments, history] = await Promise.all([activeMembers(), commentsFor(entry.id), historyFor(entry.id)]);
  return (
    <>
      <p className="help"><Link href="/area/admin/editorial">← Editorial plan</Link></p>
      <h1 className="page-title">
        {formatDay(entry.entry_date)} · {SLOT_LABEL[entry.slot] ?? entry.slot}
      </h1>
      {created ? <p className="banner">Entry added.</p> : null}
      {saved ? <p className="banner">Entry saved.</p> : null}
      {commented ? <p className="banner">Comment added.</p> : null}
      {error ? <p className="error">{error}</p> : null}
      <p>
        <strong>Status:</strong> {STATUS_LABEL[entry.status] ?? entry.status}
        {" · "}<strong>Author(s):</strong> {entry.authors.length ? entry.authors.map((a) => a.name).join(", ") : "Open"}
        {entry.draft_due ? <> · <strong>Draft due:</strong> {formatDay(entry.draft_due)}</> : null}
        {entry.updated_by_name ? <> · <span className="muted">Last edited by {entry.updated_by_name}, {formatWhen(entry.updated_at)}</span></> : null}
      </p>
      <section style={{ marginTop: 24 }} id="comments">
        <h2 className="page-title" style={{ fontSize: "1.2em" }}>Comments and proposals</h2>
        {comments.length === 0 ? <p className="muted">Nothing yet.</p> : null}
        {comments.map((c) => (
          <article className="thread" key={c.id}>
            <p className="by">
              {c.author_name || "Admin"} · {c.kind === "proposal" ? "Proposal" : "Comment"} · {formatWhen(c.created_at)}
            </p>
            <p style={{ whiteSpace: "pre-wrap" }}>{c.body}</p>
            {c.author_name === admin.display_name ? (
              <ActionForm action={deleteEditorialComment}>
                <input type="hidden" name="entry_id" value={entry.id} />
                <input type="hidden" name="comment_id" value={c.id} />
                <SubmitButton className="act">Delete my comment</SubmitButton>
              </ActionForm>
            ) : null}
          </article>
        ))}
        <ActionForm action={addEditorialComment} className="stack">
          <input type="hidden" name="entry_id" value={entry.id} />
          <div>
            <label className="lbl" htmlFor="kind">Type</label>
            <select id="kind" name="kind" defaultValue="comment">
              <option value="comment">Comment</option>
              <option value="proposal">Proposal (suggested change)</option>
            </select>
          </div>
          <div>
            <label className="lbl" htmlFor="comment">Your note</label>
            <textarea id="comment" name="comment" rows={4} required />
          </div>
          <SubmitButton className="btn">Add</SubmitButton>
        </ActionForm>
      </section>
      <section style={{ marginTop: 36 }}>
        <h2 className="page-title" style={{ fontSize: "1.2em" }}>Edit entry</h2>
        <EditorialForm members={members} entry={entry} />
      </section>
      <section style={{ marginTop: 36 }}>
        <h2 className="page-title" style={{ fontSize: "1.2em" }}>Change history</h2>
        {history.length === 0 ? <p className="muted">No changes recorded.</p> : null}
        {history.map((h) => (
          <div className="comment" key={h.id}>
            <p className="by">{h.actor_name} {h.action} this entry · {formatWhen(h.created_at)}</p>
            {h.changes.map((c, i) => (
              <p key={i} className="help" style={{ margin: "0 0 2px" }}>
                {c.field}: {c.from ?? "–"} → {c.to ?? "–"}
              </p>
            ))}
          </div>
        ))}
      </section>
      <DeleteControl
        action={deleteEntry}
        label="Delete this entry"
        confirm="Delete this entry and its comments? The change history keeps a record."
        hidden={{ entry_id: entry.id }}
        buttonId="delete-entry"
      />
    </>
  );
}
