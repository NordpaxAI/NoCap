-- 018: board titles on published member cards (pub_role).
-- Does not change published, status, bios, or payment columns.
ALTER TABLE member_public_profiles
  ADD COLUMN IF NOT EXISTS pub_role text
    CHECK (pub_role IS NULL OR char_length(pub_role) BETWEEN 1 AND 80);

-- Default every current public-profile row to Member, then set officers.
UPDATE member_public_profiles
   SET pub_role = 'Member'
 WHERE pub_role IS DISTINCT FROM 'Member';

UPDATE member_public_profiles m
   SET pub_role = 'Co-chairman'
  FROM profiles p
 WHERE m.profile_id = p.id
   AND p.status = 'active'
   AND (
     p.display_name = 'Paolo Piccirilli'
     OR p.display_name = 'Joseph P. Moser'
   );

UPDATE member_public_profiles m
   SET pub_role = 'Secretary'
  FROM profiles p
 WHERE m.profile_id = p.id
   AND p.status = 'active'
   AND p.display_name = 'Carlos Porto';
