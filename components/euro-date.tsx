"use client";

import { useEffect, useId, useRef, useState } from "react";

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isoToEu(iso: string): string {
  const m = ISO.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

export function euToIso(value: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (year < 2000 || year > 2100) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) return null;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function maskEu(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** A date field that always shows and accepts dd/mm/yyyy, with an optional calendar picker. The stored value is yyyy-mm-dd. */
export function EuroDate({
  id,
  name,
  value,
  required = false,
  ariaLabel,
  className,
  onCommit,
}: {
  id?: string;
  name?: string;
  value: string;
  required?: boolean;
  ariaLabel?: string;
  className?: string;
  onCommit?: (iso: string) => void;
}) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const [text, setText] = useState(() => isoToEu(value));
  const committed = useRef(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (value !== committed.current) {
      committed.current = value;
      setText(isoToEu(value));
    }
  }, [value]);

  const apply = (iso: string) => {
    setText(isoToEu(iso));
    if (iso !== committed.current) {
      committed.current = iso;
      onCommit?.(iso);
    }
  };

  const revert = () => setText(isoToEu(committed.current));

  return (
    <span className={`euro-date ${className ?? ""}`.trim()}>
      {name ? <input type="hidden" name={name} value={committed.current} /> : null}
      <input
        id={fieldId}
        className="euro-date-text"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="dd/mm/yyyy"
        aria-label={ariaLabel}
        value={text}
        required={required}
        onChange={(ev) => {
          const next = maskEu(ev.target.value);
          setText(next);
          const iso = euToIso(next);
          if (timer.current) clearTimeout(timer.current);
          if (iso) timer.current = setTimeout(() => apply(iso), 700);
        }}
        onFocus={(ev) => ev.currentTarget.select()}
        onBlur={() => {
          if (timer.current) clearTimeout(timer.current);
          const iso = euToIso(text);
          if (iso) apply(iso);
          else if (!text.trim() && !required) apply("");
          else revert();
        }}
        onKeyDown={(ev) => {
          if (ev.key === "Enter") {
            ev.preventDefault();
            (ev.target as HTMLInputElement).blur();
          }
        }}
      />
      <span className="euro-date-cal" aria-hidden="true" />
      <input
        className="euro-date-pick"
        type="date"
        tabIndex={-1}
        aria-label="Choose a date from the calendar"
        value={ISO.test(committed.current) ? committed.current : ""}
        onChange={(ev) => {
          const iso = ev.target.value;
          if (ISO.test(iso)) apply(iso);
        }}
      />
    </span>
  );
}
