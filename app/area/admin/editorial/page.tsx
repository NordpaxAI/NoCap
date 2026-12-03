import { EditorialBoard } from "@/components/editorial-board";
import { MiniMarkdown } from "@/components/mini-markdown";
import { requireAdmin } from "@/lib/auth";
import { EDITORIAL_RULES_MD } from "@/lib/editorial-rules";
import { activeMembers, historyFor, listEntries } from "@/lib/editorial";
import { formatWhen } from "@/lib/time";

export const metadata = { title: "Editorial plan" };
export const dynamic = "force-dynamic";

export default async function EditorialPlanPage() {
  await requireAdmin();
  const [entries, members, history] = await Promise.all([listEntries(), activeMembers(), historyFor(null, 30)]);
  return (
    <>
      <h1 className="page-title">Editorial plan</h1>
      <p className="help">
        The LinkedIn calendar, December 2026 to November 2027. Only admins see this page. Change the date, slot, authors,
        topic or status right on a card and it saves by itself. Open a card for the text, notes and comments.
        Every change is logged. Nothing is posted to LinkedIn from here.
      </p>
      <details style={{ margin: "0 0 18px" }}>
        <summary className="help" style={{ cursor: "pointer" }}>Slot format rules</summary>
        <div className="thread" style={{ marginTop: 8 }}>
          <MiniMarkdown source={EDITORIAL_RULES_MD} />
        </div>
      </details>
      <EditorialBoard initial={entries} members={members} />
      <details style={{ marginTop: 36 }}>
        <summary className="help" style={{ cursor: "pointer" }}>Recent changes (all entries)</summary>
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
      </details>
    </>
  );
}
