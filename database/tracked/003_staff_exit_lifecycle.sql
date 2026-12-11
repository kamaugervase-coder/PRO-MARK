CREATE TABLE IF NOT EXISTS staff_exit_events(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  staff_type text NOT NULL DEFAULT 'TEACHER',
  teacher_id uuid REFERENCES teachers(id) ON DELETE CASCADE,
  staff_record_id uuid,
  action_type text NOT NULL,
  effective_date date NOT NULL,
  destination_note text,
  reason text,
  confirmation text,
  actor_user_id uuid REFERENCES users(id),
  class_assignments_ended int NOT NULL DEFAULT 0,
  subject_assignments_ended int NOT NULL DEFAULT 0,
  role_count_removed int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_staff_exit_school_teacher
  ON staff_exit_events(school_id,teacher_id,created_at DESC);

ALTER TABLE teacher_subject_assignments
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS ended_at timestamptz,
  ADD COLUMN IF NOT EXISTS ended_reason text;

ALTER TABLE class_teacher_assignments
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS ended_at timestamptz,
  ADD COLUMN IF NOT EXISTS ended_reason text;
