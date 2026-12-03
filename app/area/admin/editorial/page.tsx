import Link from "next/link";
import { EditorialForm } from "@/components/editorial-form";
import { MiniMarkdown } from "@/components/mini-markdown";
import { requireAdmin } from "@/lib/auth";
import { EDITORIAL_RULES_MD } from "@/lib/editorial-rules";
import { SLOT_LABEL, STATUS_LABEL, activeMembers, formatDay, historyFor, listEntries } from "@/lib/editorial";
import { formatWhen } from "@/lib/time";

export const metadata = { title: "Editorial plan" };
export const dynamic = "force-dynamic";

export default async function EditorialPlanPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; deleted?: string }>;
}) {
  await requireAdmin();
  const { error, deleted } = await searchParams;
  const [entries, members, history] = await Promise.all([listEntries(), activeMembers(), historyFor(null, 30)]);
  return (
    <>
      <h1 className="page-title">Editorial plan</h1>
      <p className="help">
        The LinkedIn calendar. Only admins see this page. Open an entry to edit it, write its text, or leave a comment or proposal.
        Every change is logged below. Nothing is posted to LinkedIn from here.
      </p>
      {deleted ? <p className="banner">Entry deleted.</p> : null}
      {error ? <p className="error">{error}</p> : null}
      <details style={{ margin: "0 0 20px" }}>
        <summary className="help" style={{ cursor: "pointer" }}>Slot format rules</summary>
        <div className="thread" style={{ marginTop: 8 }}>
          <MiniMarkdown source={EDITORIAL_RULES_MD} />
        </div>
      </details>
      <table>
        <thead>
          <tr><th>Date</th><th>Slot</th><th>Author(s)</th><th>Topic</th><th>Status</th><th>Draft due</th><th></th></tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.id}>
              <td style={{ whiteSpace: "nowrap" }}>{formatDay(e.entry_date)}</td>
              <td>{SLOT_LABEL[e.slot] ?? e.slot}</td>
              <td>{e.authors.length ? e.authors.map((a) => a.name).join(", ") : <span className="muted">Open</span>}</td>
              <td>{e.topic || <span className="muted">To be decided</span>}</td>
              <td>{STATUS_LABEL[e.status] ?? e.status}</td>
              <td style={{ whiteSpace: "nowrap" }}>{e.draft_due ? formatDay(e.draft_due) : <span className="muted">–</span>}</td>
              <td><Link href={`/area/admin/editorial/${e.id}`}>Open</Link></td>
            </tr>
          ))}
          {entries.length === 0 ? <tr><td colSpan={7} className="muted">No entries yet.</td></tr> : null}
        </tbody>
      </table>
      <section style={{ marginTop: 36 }}>
        <h2 className="page-title" style={{ fontSize: "1.4em" }}>Add an entry</h2>
        <EditorialForm members={members} />
      </section>
      <section style={{ marginTop: 36 }}>
        <h2 className="page-title" style={{ fontSize: "1.4em" }}>Change history</h2>
        {history.length === 0 ? <p className="muted">No changes yet.</p> : null}
        {history.map((h) => (
          <div className="comment" key={h.id}>
            <p className="by">
              {h.actor_name} {h.action} <strong>{h.entry_label}</strong> · {formatWhen(h.created_at)}
            </p>
            {h.changes.map((c, i) => (
              <p key={i} className="help" style={{ margin: "0 0 2px" }}>
                {c.field}: {c.from ?? "–"} → {c.to ?? "–"}
              </p>
            ))}
          </div>
        ))}
      </section>
    </>
  );
}
