export const FOUNDING_MEMBER_LABEL = "Founding Member";

export function FoundingMemberBadge({ className }: { className: string }) {
  return <span className={className}>{FOUNDING_MEMBER_LABEL}</span>;
}
