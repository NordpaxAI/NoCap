-- 019: editorial plan (admin-only calendar of LinkedIn posts).
-- New tables only. No existing table or row is changed.
-- Access follows the app's model: the web process is the only reader or
-- writer, and it checks role = 'admin' before every query. Row Level
-- Security is on with no policy for anon or authenticated, so a Supabase
-- Data API client cannot read or write these tables.

CREATE TABLE IF NOT EXISTS editorial_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_date date NOT NULL,
  slot text NOT NULL CHECK (slot IN ('A', 'B', 'founding')),
  format text,
  topic text,
  angle text,
  status text NOT NULL DEFAULT 'idea'
    CHECK (status IN ('idea', 'requested', 'draft_received', 'in_review', 'approved', 'published')),
  draft_due date,
  notes text,
  body text,
  created_by uuid REFERENCES profiles (id) ON DELETE SET NULL,
  updated_by uuid REFERENCES profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS editorial_entries_date_idx ON editorial_entries (entry_date);

CREATE TABLE IF NOT EXISTS editorial_entry_authors (
  entry_id uuid NOT NULL REFERENCES editorial_entries (id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  PRIMARY KEY (entry_id, profile_id)
);

CREATE TABLE IF NOT EXISTS editorial_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id uuid NOT NULL REFERENCES editorial_entries (id) ON DELETE CASCADE,
  author_id uuid REFERENCES profiles (id) ON DELETE SET NULL,
  kind text NOT NULL DEFAULT 'comment' CHECK (kind IN ('comment', 'proposal')),
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS editorial_comments_entry_idx ON editorial_comments (entry_id, created_at);

-- No foreign key on entry_id: the history of a deleted row stays readable.
CREATE TABLE IF NOT EXISTS editorial_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id uuid,
  entry_label text NOT NULL,
  actor_id uuid REFERENCES profiles (id) ON DELETE SET NULL,
  actor_name text NOT NULL,
  action text NOT NULL CHECK (action IN ('created', 'updated', 'deleted')),
  changes jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS editorial_history_entry_idx ON editorial_history (entry_id, created_at DESC);
CREATE INDEX IF NOT EXISTS editorial_history_recent_idx ON editorial_history (created_at DESC);

REVOKE ALL ON editorial_entries, editorial_entry_authors, editorial_comments, editorial_history FROM PUBLIC;
ALTER TABLE editorial_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE editorial_entry_authors ENABLE ROW LEVEL SECURITY;
ALTER TABLE editorial_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE editorial_history ENABLE ROW LEVEL SECURITY;

DO $grants$
DECLARE
  t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON editorial_entries, editorial_entry_authors, editorial_comments, editorial_history FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON editorial_entries, editorial_entry_authors, editorial_comments, editorial_history FROM authenticated';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nocap_app') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON editorial_entries, editorial_entry_authors, editorial_comments, editorial_history TO nocap_app';
    FOREACH t IN ARRAY ARRAY['editorial_entries', 'editorial_entry_authors', 'editorial_comments', 'editorial_history'] LOOP
      EXECUTE format('DROP POLICY IF EXISTS nocap_app_all ON %I', t);
      EXECUTE format('CREATE POLICY nocap_app_all ON %I FOR ALL TO nocap_app USING (true) WITH CHECK (true)', t);
    END LOOP;
  END IF;
END
$grants$;
