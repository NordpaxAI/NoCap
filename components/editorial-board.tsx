"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  SLOTS,
  NORDPAX_LABEL,
  countWords,
  formatBadge,
  isNordPaxSlot,
  type EditorialEntry,
} from "@/lib/editorial-shared";
import { EuroDate } from "@/components/euro-date";
import {
  createQuickEntry,
  patchEntry,
  type EntryPatch,
} from "@/lib/editorial-inline";

type Member = { id: string; display_name: string };
type SaveState = "idle" | "saving" | "saved" | "error";

const MONTHS = [
  "2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05",
  "2027-06", "2027-07", "2027-08", "2027-09", "2027-10", "2027-11", "2027-12",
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
  const [filter, setFilterState] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const m = new URLSearchParams(window.location.search).get("month");
    return m && MONTHS.includes(m) ? m : null;
  });
  const setFilter = (month: string | null) => {
    setFilterState(month);
    const url = new URL(window.location.href);
    if (month) url.searchParams.set("month", month);
    else url.searchParams.delete("month");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  };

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



  return (
    <div className="ed">
      <div className="ed-legend" aria-label="Legend">
        {SLOTS.map((s) => (
          <span key={s.value} className={`ed-key ed-${s.value}`}><i /> {s.label}</span>
        ))}
      </div>
      <nav className="ed-months" aria-label="Filter by month">
        <button type="button" className={filter === null ? "on" : undefined} onClick={() => setFilter(null)}>
          All
          <small>{entries.length}</small>
        </button>
        {MONTHS.map((m) => (
          <button key={m} type="button" className={filter === m ? "on" : undefined} onClick={() => setFilter(m)}>
            {monthShort(m)}
            <small>{(grouped.map.get(m) ?? []).length}</small>
          </button>
        ))}
      </nav>
      {message ? <p className="error">{message}</p> : null}
      {(filter ? [filter] : MONTHS).map((m) => (
        <section key={m} id={`month-${m}`} className="ed-month">
          <div className="ed-month-head">
            <h2>{monthTitle(m)}</h2>
            {m === todayKey ? <span className="ed-now">This month</span> : null}
          </div>
          {(grouped.map.get(m) ?? []).map((e) => (
            <EntryCard key={e.id} entry={e} members={members} onSaved={replace} />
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
            <EntryCard key={e.id} entry={e} members={members} onSaved={replace} />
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
}: {
  entry: EditorialEntry;
  members: Member[];
  onSaved: (entry: EditorialEntry) => void;
}) {
  const [f, setF] = useState(entry);
  const [state, setState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [showDraft, setShowDraft] = useState(true);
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
    // Do not trim the body: stored drafts must stay byte-identical unless the reviewer edits them.
    const now = key === "body" ? (f[key] ?? "") : (f[key] ?? "").trim();
    if (now !== before) save({ [key]: now });
  };

  const topicRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = topicRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [f.topic]);
  const badge = formatBadge(f.format);
  const hasDraft = (f.body ?? "") !== "";

  const setAuthor = (id: string) => {
    const m = members.find((x) => x.id === id);
    if (!m) return;
    const next = [{ id: m.id, name: m.display_name }];
    commit({ author_ids: [m.id] }, { authors: next });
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
        {hasDraft ? <span className="ed-ready">Draft ready for review</span> : null}
        <span className="ed-pub">
          <span className="ed-lbl">Publish</span>
          <EuroDate
            className="ed-date"
            ariaLabel="Publication date (dd/mm/yyyy)"
            value={f.entry_date}
            required
            onCommit={(iso) => {
              set("entry_date", iso);
              if (iso !== latest.current.entry_date) save({ entry_date: iso });
            }}
          />
        </span>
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
        {isNordPaxSlot(f.slot) ? (
          <span className="chip ed-chip ed-fixed">{NORDPAX_LABEL}</span>
        ) : f.slot === "A" ? (
          <select
            className="ed-author-one"
            aria-label="Author"
            value={f.authors[0]?.id ?? ""}
            onChange={(ev) => setAuthor(ev.target.value)}
          >
            {f.authors[0] ? null : <option value="">Choose a member</option>}
            {members.map((m) => (
              <option key={m.id} value={m.id}>{m.display_name}</option>
            ))}
          </select>
        ) : (
          f.authors.length ? f.authors.map((a) => (
            <span className="chip ed-chip ed-fixed" key={a.id}>{a.name}</span>
          )) : <span className="muted">Open</span>
        )}
      </div>

      {hasDraft ? (
        <div className="ed-draft">
          <div className="ed-row ed-draft-bar">
            <span className="ed-ready">Draft ready for review</span>
            <button className="act" type="button" aria-expanded={showDraft} onClick={() => setShowDraft((v) => !v)}>
              {showDraft ? "Hide draft" : "Show draft"}
            </button>
          </div>
          {showDraft ? (
            <textarea
              className="ed-draft-text"
              aria-label="Draft text"
              rows={14}
              value={f.body ?? ""}
              onChange={(ev) => set("body", ev.target.value)}
              onBlur={() => blurSave("body")}
            />
          ) : null}
        </div>
      ) : null}

      <div className="ed-row ed-foot">
        <span className={`ed-saved ${state}`} role="status" aria-live="polite">
          {state === "saving" ? "Saving…" : state === "saved" ? "Saved ✓" : state === "error" ? error ?? "Not saved" : ""}
        </span>
        <span className="muted ed-meta">
          {f.body ? `${countWords(f.body)} words` : null}
        </span>
      </div>
    </article>
  );
}
