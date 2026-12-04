import { foundingMemberRole } from "@/lib/founding-member-role";
import { publicRows } from "@/lib/public-data";

export const revalidate = 300;

export const metadata = { title: "Members" };

const GRADIENTS: Record<string, string> = {
  "Elena Rossi": "linear-gradient(140deg,#F0A88E,#F2CDBD 55%,#E6E2E4)",
  "Lukas Brandt": "linear-gradient(140deg,#B9C6E4,#D5DCEC 55%,#EFEBE7)",
  "Sofie Jansen": "linear-gradient(140deg,#E6E2E4,#F0C7B6 60%,#F0A88E)",
  "Camille Baptiste": "linear-gradient(140deg,#CBD5EA,#E8E2E2 60%,#F0B79E)",
  "Andrés Vidal": "linear-gradient(140deg,#F0A88E,#E8C4BC 55%,#C6CFE6)",
  "Erik Lindqvist": "linear-gradient(140deg,#D9E0EE,#EDE7E3 55%,#F2CDBD)",
  "Paolo Piccirilli": "linear-gradient(140deg,#131F30,#5E6B7E 55%,#B9C6E4)",
};

function initials(name: string) {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");
}

/** Published members always appear as founding members; officers also show their board title. */
function membersPageRole(role: string | null, fromPublishedMember: boolean) {
  return foundingMemberRole(role, fromPublishedMember);
}

/** Compare names without case, punctuation or diacritics. */
function normalizeName(name: string) {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Officers lead the grid: Paolo, then Joseph, then Carlos. Everyone else stays A–Z. */
const OFFICER_ORDER: Record<string, number> = {
  "paolo piccirilli": 0,
  "joseph p moser": 1,
  "carlos porto": 2,
};

function membersPageOrder(a: { display_name: string }, b: { display_name: string }) {
  const aRank = OFFICER_ORDER[normalizeName(a.display_name)] ?? 100;
  const bRank = OFFICER_ORDER[normalizeName(b.display_name)] ?? 100;
  if (aRank !== bRank) return aRank - bRank;
  return a.display_name.localeCompare(b.display_name, "en", { sensitivity: "base" });
}

export default async function MembersPage() {
  // Example cards (public_members, if any) plus member cards approved by an admin.
  const rows = (
    await publicRows<{
      id: string;
      display_name: string;
      public_role: string | null;
      bio: string | null;
      city: string | null;
      jurisdiction: string | null;
      photo: string | null;
      src: number;
    }>(`SELECT id::text, display_name, public_role, bio, city, jurisdiction, NULL::text AS photo, sort, 0 AS src
     FROM public_members
     UNION ALL
     SELECT m.profile_id::text, m.pub_name, m.pub_role, m.pub_bio, m.pub_city, m.pub_country,
            CASE WHEN m.pub_photo_key IS NULL THEN NULL
                 ELSE '/api/member-photos/' || m.profile_id || '?v=' || md5(m.pub_photo_key) || '&s=card' END,
            m.sort, 1
     FROM member_public_profiles m JOIN profiles p ON p.id = m.profile_id
     WHERE m.published AND m.pub_name IS NOT NULL AND p.status = 'active'
     ORDER BY src DESC, sort, display_name`)
  ).slice().sort(membersPageOrder);
  return (
    <div className="wrap inner">
      <div className="eyebrow">Members</div>
      <h1 className="pt">The people, not the letterheads.</h1>
      <p className="lede">Meet the lawyers behind nocap, their stories and the places they call home.</p>
      <div className="mem-grid">
        {rows.map((member, index) => {
          const role = membersPageRole(member.public_role, member.src === 1);
          return (
            <article className="mem" key={member.id}>
            <div
              className="mem-photo"
              style={{ background: GRADIENTS[member.display_name] || "linear-gradient(140deg,#B9C6E4,#E8E2E2 60%,#F0A88E)" }}
            >
              {member.photo ? (
                <img
                  src={member.photo}
                  alt={member.display_name}
                  width={800}
                  height={800}
                  loading={index < 3 ? "eager" : "lazy"}
                  fetchPriority={index < 3 ? "high" : "auto"}
                  decoding="async"
                  style={{ filter: "grayscale(1)" }}
                />
              ) : (
                <span className="mem-initials">{initials(member.display_name)}</span>
              )}
            </div>
            <div className="mem-body">
              <h3>{member.display_name}</h3>
              {role ? <div className="mem-role">{role}</div> : null}
              {member.bio ? <p>{member.bio}</p> : null}
              <div className="mem-meta">
                {[member.city, member.jurisdiction].filter(Boolean).join(" – ") || "—"}
              </div>
            </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
