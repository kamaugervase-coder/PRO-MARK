-- Add optional secondary contact details without changing existing guardian links.
ALTER TABLE parent_guardians
  ADD COLUMN IF NOT EXISTS alt_phone text;

CREATE INDEX IF NOT EXISTS idx_parent_guardians_school_email
  ON parent_guardians(school_id, lower(email))
  WHERE email IS NOT NULL AND btrim(email) <> '';
