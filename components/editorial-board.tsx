"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  SLOTS,
  STATUSES,
  countWords,
  formatBadge,
  formatShortDay,
  formatStamp,
  type EditorialComment,
  type EditorialEntry,
  type EditorialHistory,
} from "@/lib/editorial-shared";
import {
  addInlineComment,
  createQuickEntry,
  deleteQuickEntry,
  loadEntryExtras,
  patchEntry,
  type EntryPatch,
} from "@/lib/editorial-inline";

type Member = { id: string; display_name: string };
type SaveState = "idle" | "saving" | "saved" | "error";

const MONTHS = [
  "2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05",
  "2027-06", "2027-07", "2027-08", "2027-09", "2027-10", "2027-11",
];

function monthTitle(key: string): string {
  return new Date(`${key}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}
function monthShort(key: string): string {
  return new Date(`${key}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
}
function sortEntries(list: EditorialEntry[]): EditorialEntry[] {
  return [...list].sort((a, b) => a.entry_date.localeCompare(b.entry_date) || a.slot.localeCompare(b.slot));
}

export function EditorialBoard({ initial, members }: { initial: EditorialEntry[]; members: Member[] }) {
  const [entries, setEntries] = useState(() => sortEntries(initial));
  const [message, setMessage] = useState<string | null>(null);
  const todayKey = new Date().toISOString().slice(0, 7);

  const replace = useCallback((entry: EditorialEntry) => {
    setEntries((list) => sortEntries(list.map((e) => (e.id === entry.id ? entry : e))));
  }, []);

  const grouped = useMemo(() => {
    const map = new Map<string, EditorialEntry[]>();
    for (const key of MONTHS) map.set(key, []);
    const other: EditorialEntry[] = [];
    for (const e of entries) {
      const bucket = map.get(e.entry_date.slice(0, 7));
      if (bucket) bucket.push(e);
      else other.push(e);
    }
    return { map, other };
  }, [entries]);

  async function add(month: string, slot: string) {
    setMessage(null);
    const first = grouped.map.get(month) ?? [];
    const date = first.length ? first[first.length - 1].entry_date : `${month}-01`;
    const res = await createQuickEntry(date, slot);
    if (!res.ok) return setMessage(res.error);
    setEntries((list) => sortEntries([...list, res.entry]));
    requestAnimationFrame(() => document.getElementById(`entry-${res.entry.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }));
  }

  async function remove(id: string) {
    const res = await deleteQuickEntry(id);
    if (!res.ok) return setMessage(res.error ?? "Could not delete.");
    setEntries((list) => list.filter((e) => e.id !== id));
  }

  const counts = useMemo(() => {
    const done = entries.filter((e) => e.status === "approved" || e.status === "published").length;
    return { total: entries.length, done };
  }, [entries]);

  return (
    <div className="ed">
      <div className="ed-legend" aria-label="Legend">
        {SLOTS.map((s) => (
          <span key={s.value} className={`ed-key ed-${s.value}`}><i /> {s.label}</span>
        ))}
        <span className="ed-count">{counts.done} of {counts.total} approved or published</span>
      </div>
      <nav className="ed-months" aria-label="Jump to month">
        {MONTHS.map((m) => (
          <a key={m} href={`#month-${m}`} className={m === todayKey ? "now" : undefined}>
            {monthShort(m)}
            <small>{(grouped.map.get(m) ?? []).length}</small>
          </a>
        ))}
      </nav>
      {message ? <p className="error">{message}</p> : null}
      {MONTHS.map((m) => (
        <section key={m} id={`month-${m}`} className="ed-month">
          <div className="ed-month-head">
            <h2>{monthTitle(m)}</h2>
            {m === todayKey ? <span className="ed-now">This month</span> : null}
          </div>
          {(grouped.map.get(m) ?? []).map((e) => (
            <EntryCard key={e.id} entry={e} members={members} onSaved={replace} onDelete={remove} />
          ))}
          {(grouped.map.get(m) ?? []).length === 0 ? <p className="muted">Nothing planned.</p> : null}
          <div className="ed-add">
            <button className="act" type="button" onClick={() => add(m, "A")}>+ Slot A</button>
            <button className="act" type="button" onClick={() => add(m, "B")}>+ Slot B</button>
          </div>
        </section>
      ))}
      {grouped.other.length ? (
        <section className="ed-month" id="month-other">
          <div className="ed-month-head"><h2>Other dates</h2></div>
          {grouped.other.map((e) => (
            <EntryCard key={e.id} entry={e} members={members} onSaved={replace} onDelete={remove} />
          ))}
        </section>
      ) : null}
    </div>
  );
}

function EntryCard({
  entry,
  members,
  onSaved,
  onDelete,
}: {
  entry: EditorialEntry;
  members: Member[];
  onSaved: (entry: EditorialEntry) => void;
  onDelete: (id: string) => Promise<void>;
}) {
  const [f, setF] = useState(entry);
  const [state, setState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(entry);

  // Another save (or a refresh) can change the entry; keep untouched fields in step.
  useEffect(() => {
    latest.current = entry;
  }, [entry]);

  const save = useCallback(
    (patch: EntryPatch) => {
      setState("saving");
      setError(null);
      queue.current = queue.current.then(async () => {
        const res = await patchEntry(entry.id, patch);
        if (timer.current) clearTimeout(timer.current);
        if (res.ok) {
          latest.current = res.entry;
          onSaved(res.entry);
          setF((cur) => ({ ...cur, updated_at: res.entry.updated_at, updated_by_name: res.entry.updated_by_name }));
          setState("saved");
          timer.current = setTimeout(() => setState("idle"), 3000);
        } else {
          setState("error");
          setError(res.error);
          setF(latest.current);
        }
      });
    },
    [entry.id, onSaved],
  );

  const set = <K extends keyof EditorialEntry>(key: K, value: EditorialEntry[K]) => setF((cur) => ({ ...cur, [key]: value }));

  // Fields that save as soon as they change.
  const commit = (patch: EntryPatch, local: Partial<EditorialEntry>) => {
    setF((cur) => ({ ...cur, ...local }));
    save(patch);
  };
  // Free text saves when you leave the field, and only if it changed.
  const blurSave = (key: "topic" | "format" | "angle" | "notes" | "body") => {
    const before = latest.current[key] ?? "";
    const now = (f[key] ?? "").trim();
    if (now !== before) save({ [key]: now });
  };

  const topicRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = topicRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [f.topic]);
  const dateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveDate = (value: string) => {
    if (/^20\d\d-\d\d-\d\d$/.test(value) && value !== latest.current.entry_date) save({ entry_date: value });
    else if (!value) setF((cur) => ({ ...cur, entry_date: latest.current.entry_date }));
  };

  const badge = formatBadge(f.format);
  const chosen = new Set(f.authors.map((a) => a.id));
  const addable = members.filter((m) => !chosen.has(m.id));

  const setAuthors = (list: { id: string; name: string }[]) => {
    commit({ author_ids: list.map((a) => a.id) }, { authors: list });
  };

  return (
    <article className={`ed-card ed-${f.slot}`} id={`entry-${entry.id}`}>
      <div className="ed-row ed-top">
        <select
          className={`ed-slot ed-${f.slot}`}
          aria-label="Slot"
          value={f.slot}
          onChange={(ev) => commit({ slot: ev.target.value }, { slot: ev.target.value as EditorialEntry["slot"] })}
        >
          {SLOTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        {badge ? <span className="ed-badge">{badge}</span> : null}
        <input
          className="ed-date"
          type="date"
          aria-label="Publication date"
          value={f.entry_date}
          onChange={(ev) => {
            const value = ev.target.value;
            set("entry_date", value);
            if (dateTimer.current) clearTimeout(dateTimer.current);
            // A picker can fire several changes while you type a year; wait for it to settle.
            if (/^20\d\d-\d\d-\d\d$/.test(value)) dateTimer.current = setTimeout(() => saveDate(value), 1200);
          }}
          onBlur={(ev) => {
            if (dateTimer.current) clearTimeout(dateTimer.current);
            saveDate(ev.target.value);
          }}
        />
        <select
          className={`ed-status st-${f.status}`}
          aria-label="Status"
          value={f.status}
          onChange={(ev) => commit({ status: ev.target.value }, { status: ev.target.value as EditorialEntry["status"] })}
        >
          {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </div>

      <textarea
        ref={topicRef}
        className="ed-topic"
        rows={1}
        aria-label="Topic or working title"
        placeholder="Topic / working title"
        value={f.topic ?? ""}
        onChange={(ev) => set("topic", ev.target.value.replace(/\n/g, " "))}
        onBlur={() => blurSave("topic")}
        onKeyDown={(ev) => { if (ev.key === "Enter") { ev.preventDefault(); (ev.target as HTMLTextAreaElement).blur(); } }}
      />

      <div className="ed-row ed-authors">
        <span className="ed-lbl">By</span>
        {f.authors.length === 0 ? <span className="muted">Open</span> : null}
        {f.authors.map((a) => (
          <span className="chip ed-chip" key={a.id}>
            {a.name}
            <button type="button" aria-label={`Remove ${a.name}`} onClick={() => setAuthors(f.authors.filter((x) => x.id !== a.id))}>×</button>
          </span>
        ))}
        {addable.length ? (
          <select
            className="ed-add-author"
            aria-label="Add an author"
            value=""
            onChange={(ev) => {
              const m = members.find((x) => x.id === ev.target.value);
              if (m) setAuthors([...f.authors, { id: m.id, name: m.display_name }]);
            }}
          >
            <option value="">+ author</option>
            {addable.map((m) => <option key={m.id} value={m.id}>{m.display_name}</option>)}
          </select>
        ) : null}
      </div>

      <div className="ed-row ed-foot">
        <span className={`ed-saved ${state}`} role="status" aria-live="polite">
          {state === "saving" ? "Saving…" : state === "saved" ? "Saved ✓" : state === "error" ? error ?? "Not saved" : ""}
        </span>
        <span className="muted ed-meta">
          {f.draft_due ? `Draft due ${formatShortDay(f.draft_due)}` : null}
          {f.body ? `${f.draft_due ? " · " : ""}${countWords(f.body)} words` : null}
        </span>
        <button className="act ed-toggle" type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? "Hide details" : "Text, notes & comments"} {open ? "▴" : "▾"}
        </button>
      </div>

      {open ? (
        <Panel
          f={f}
          set={set}
          blurSave={blurSave}
          commit={commit}
          onDelete={() => onDelete(entry.id)}
          id={entry.id}
        />
      ) : null}
    </article>
  );
}

function Panel({
  f,
  set,
  blurSave,
  commit,
  onDelete,
  id,
}: {
  f: EditorialEntry;
  set: <K extends keyof EditorialEntry>(key: K, value: EditorialEntry[K]) => void;
  blurSave: (key: "topic" | "format" | "angle" | "notes" | "body") => void;
  commit: (patch: EntryPatch, local: Partial<EditorialEntry>) => void;
  onDelete: () => Promise<void>;
  id: string;
}) {
  const [comments, setComments] = useState<EditorialComment[] | null>(null);
  const [history, setHistory] = useState<EditorialHistory[]>([]);
  const [note, setNote] = useState("");
  const [kind, setKind] = useState("comment");
  const [noteError, setNoteError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    let live = true;
    loadEntryExtras(id).then((res) => {
      if (!live) return;
      setComments(res.comments);
      setHistory(res.history);
    });
    return () => { live = false; };
  }, [id, f.updated_at]);

  async function send() {
    setNoteError(null);
    const res = await addInlineComment(id, kind, note);
    if (!res.ok) return setNoteError(res.error);
    setComments(res.comments);
    setNote("");
  }

  return (
    <div className="ed-panel">
      <div className="ed-grid">
        <div>
          <label className="lbl" htmlFor={`fmt-${id}`}>Format</label>
          <input id={`fmt-${id}`} value={f.format ?? ""} onChange={(e) => set("format", e.target.value)} onBlur={() => blurSave("format")} placeholder="Member voice, Multi-voice, Member spotlight…" />
        </div>
        <div>
          <label className="lbl" htmlFor={`due-${id}`}>Draft due</label>
          <input id={`due-${id}`} type="date" value={f.draft_due ?? ""} onChange={(e) => commit({ draft_due: e.target.value || null }, { draft_due: e.target.value || null })} />
        </div>
      </div>
      <div>
        <label className="lbl" htmlFor={`angle-${id}`}>Angle</label>
        <textarea id={`angle-${id}`} rows={2} value={f.angle ?? ""} onChange={(e) => set("angle", e.target.value)} onBlur={() => blurSave("angle")} />
      </div>
      <div>
        <label className="lbl" htmlFor={`notes-${id}`}>Notes</label>
        <textarea id={`notes-${id}`} rows={4} value={f.notes ?? ""} onChange={(e) => set("notes", e.target.value)} onBlur={() => blurSave("notes")} />
      </div>
      <div>
        <label className="lbl" htmlFor={`body-${id}`}>Text (the article or post) · {countWords(f.body)} words</label>
        <textarea id={`body-${id}`} className="ed-body" rows={16} value={f.body ?? ""} onChange={(e) => set("body", e.target.value)} onBlur={() => blurSave("body")} />
        <p className="help">Saves when you tap outside the box.</p>
      </div>

      <h3 className="ed-h">Comments and proposals</h3>
      {comments === null ? <p className="muted">Loading…</p> : null}
      {comments?.length === 0 ? <p className="muted">Nothing yet.</p> : null}
      {comments?.map((c) => (
        <div className="comment" key={c.id}>
          <p className="by">{c.author_name || "Admin"} · {c.kind === "proposal" ? "Proposal" : "Comment"} · {formatStamp(c.created_at)}</p>
          <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{c.body}</p>
        </div>
      ))}
      <div className="stack" style={{ marginTop: 10 }}>
        <select aria-label="Type" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="comment">Comment</option>
          <option value="proposal">Proposal (suggested change)</option>
        </select>
        <textarea aria-label="Your note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Write a comment or propose a change" />
        {noteError ? <p className="error">{noteError}</p> : null}
        <div><button className="btn" type="button" onClick={send} disabled={!note.trim()}>Add</button></div>
      </div>

      <h3 className="ed-h">Change history</h3>
      {history.length === 0 ? <p className="muted">No changes recorded.</p> : null}
      {history.map((h) => (
        <div className="comment" key={h.id}>
          <p className="by">{h.actor_name} {h.action} this entry · {formatStamp(h.created_at)}</p>
          {h.changes.map((c, i) => (
            <p key={i} className="help" style={{ margin: "0 0 2px" }}>{c.field}: {c.from ?? "–"} → {c.to ?? "–"}</p>
          ))}
        </div>
      ))}

      <div className="ed-row" style={{ marginTop: 16, justifyContent: "space-between" }}>
        <Link href={`/area/admin/editorial/${id}`} className="act">Open full page</Link>
        {confirming ? (
          <span className="ed-row">
            <span className="muted">Delete this entry?</span>
            <button className="btn solid" type="button" style={{ marginTop: 0 }} onClick={() => onDelete()}>Delete</button>
            <button className="btn" type="button" style={{ marginTop: 0 }} onClick={() => setConfirming(false)}>Cancel</button>
          </span>
        ) : (
          <button className="act" type="button" onClick={() => setConfirming(true)}>Delete entry</button>
        )}
      </div>
    </div>
  );
}
