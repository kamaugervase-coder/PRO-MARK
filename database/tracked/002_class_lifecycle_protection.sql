ALTER TABLE classes
  ADD COLUMN IF NOT EXISTS closed_at timestamptz,
  ADD COLUMN IF NOT EXISTS closed_by uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS closure_reason text,
  ADD COLUMN IF NOT EXISTS reopened_at timestamptz,
  ADD COLUMN IF NOT EXISTS reopened_by uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS reopen_reason text;

CREATE TABLE IF NOT EXISTS class_lifecycle_events(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  academic_year_id uuid REFERENCES academic_years(id),
  action text NOT NULL CHECK(action IN ('CLOSED','REOPENED')),
  reason text,
  from_movement_class_id uuid REFERENCES classes(id),
  to_movement_class_id uuid REFERENCES classes(id),
  actor_user_id uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_class_lifecycle_school_class
  ON class_lifecycle_events(school_id,class_id,created_at DESC);
