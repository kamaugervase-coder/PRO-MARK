CREATE TABLE IF NOT EXISTS school_change_versions (
  school_id uuid PRIMARY KEY REFERENCES schools(id) ON DELETE CASCADE,
  version bigint NOT NULL DEFAULT 0 CHECK (version >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
