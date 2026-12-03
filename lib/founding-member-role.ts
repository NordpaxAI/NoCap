export const FOUNDING_MEMBER_LABEL = "Founding Member";

/** Show "Founding Member" in place of "Member" on role lines. Stored data is not changed. */
export function foundingMemberRole(role: string | null | undefined, prefixIfBareTitle = false): string | null {
  const label = FOUNDING_MEMBER_LABEL;
  const trimmed = (role ?? "").trim();
  if (!trimmed) return prefixIfBareTitle ? label : null;
  if (trimmed === label || trimmed.startsWith(`${label} · `)) return trimmed;
  if (trimmed === "Member") return label;
  if (trimmed.startsWith("Member · ")) return `${label}${trimmed.slice("Member".length)}`;
  if (prefixIfBareTitle) return `${label} · ${trimmed}`;
  return trimmed;
}
