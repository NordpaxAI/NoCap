import { ActionForm } from "@/components/action-form";
import { EuroDate } from "@/components/euro-date";
import { SubmitButton } from "@/components/submit-button";
import { createEntry, saveEntry } from "@/lib/editorial-actions";
import { SLOTS, STATUSES, NORDPAX_LABEL, isNordPaxSlot, type EditorialEntry } from "@/lib/editorial";

export function EditorialForm({
  members,
  entry,
}: {
  members: { id: string; display_name: string }[];
  entry?: EditorialEntry;
}) {
  const chosen = new Set(entry?.authors.map((a) => a.id) ?? []);
  return (
    <ActionForm action={entry ? saveEntry : createEntry} className="stack">
      {entry ? <input type="hidden" name="entry_id" value={entry.id} /> : null}
      <div>
        <label className="lbl" htmlFor="entry_date">Publication date</label>
        <EuroDate id="entry_date" name="entry_date" value={entry?.entry_date ?? ""} required ariaLabel="Publication date (dd/mm/yyyy)" />
      </div>
      <div>
        <label className="lbl" htmlFor="slot">Slot</label>
        <select id="slot" name="slot" defaultValue={entry?.slot ?? "A"} required>
          {SLOTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </div>
      <div>
        <label className="lbl" htmlFor="format">Format</label>
        <input id="format" name="format" defaultValue={entry?.format ?? ""} placeholder="e.g. Member voice, short post, interview" />
      </div>
      <fieldset className="plain">
        <label className="lbl">Author(s)</label>
        {isNordPaxSlot(entry?.slot ?? "") ? (
          <p className="help" style={{ margin: 0 }}><span className="chip ed-chip ed-fixed">{NORDPAX_LABEL}</span> Slot B is always written by NordPax.</p>
        ) : (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: "2px 16px" }}>
              {members.map((m) => (
                <label key={m.id} className="choice-line" style={{ margin: "0 0 4px" }}>
                  <input type="checkbox" name="author_ids" value={m.id} defaultChecked={chosen.has(m.id)} />
                  <span>{m.display_name}</span>
                </label>
              ))}
            </div>
            <p className="help">Leave empty while the author is open.</p>
          </>
        )}
      </fieldset>
      <div>
        <label className="lbl" htmlFor="topic">Topic / working title</label>
        <input id="topic" name="topic" defaultValue={entry?.topic ?? ""} />
      </div>
      <div>
        <label className="lbl" htmlFor="angle">Angle</label>
        <textarea id="angle" name="angle" rows={3} defaultValue={entry?.angle ?? ""} />
      </div>
      <div>
        <label className="lbl" htmlFor="status">Status</label>
        <select id="status" name="status" defaultValue={entry?.status ?? "idea"}>
          {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </div>
      <div>
        <label className="lbl" htmlFor="draft_due">Draft due</label>
        <EuroDate id="draft_due" name="draft_due" value={entry?.draft_due ?? ""} ariaLabel="Draft due (dd/mm/yyyy)" />
      </div>
      <div>
        <label className="lbl" htmlFor="notes">Notes</label>
        <textarea id="notes" name="notes" rows={3} defaultValue={entry?.notes ?? ""} />
      </div>
      <div>
        <label className="lbl" htmlFor="body">Text (the article or post)</label>
        <textarea id="body" name="body" rows={entry ? 22 : 8} defaultValue={entry?.body ?? ""} style={{ minHeight: 160 }} />
      </div>
      <SubmitButton className="btn solid">{entry ? "Save changes" : "Add entry"}</SubmitButton>
    </ActionForm>
  );
}
