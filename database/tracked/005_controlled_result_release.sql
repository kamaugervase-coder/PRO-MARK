-- Preserve existing published results while adding an explicit staged/release lifecycle.
ALTER TABLE result_publications
  ADD COLUMN IF NOT EXISTS override_reason text,
  ADD COLUMN IF NOT EXISTS released_at timestamptz,
  ADD COLUMN IF NOT EXISTS released_by uuid REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE result_publications
  DROP CONSTRAINT IF EXISTS result_publications_status_check;

ALTER TABLE result_publications
  ADD CONSTRAINT result_publications_status_check
  CHECK (status IN ('STAGED','PUBLISHED','WITHDRAWN'));

UPDATE result_publications
SET released_at=COALESCE(released_at,created_at),
    released_by=COALESCE(released_by,created_by)
WHERE status='PUBLISHED' AND released_at IS NULL;

CREATE TABLE IF NOT EXISTS communication_message_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  communication_message_id uuid NOT NULL REFERENCES communication_messages(id) ON DELETE CASCADE,
  attempt_no integer NOT NULL CHECK (attempt_no > 0),
  attempt_type text NOT NULL CHECK (attempt_type IN ('INITIAL','RETRY','RESEND')),
  status text NOT NULL DEFAULT 'SENDING'
    CHECK (status IN ('SENDING','SENT','QUEUED','FAILED','SKIPPED')),
  provider text,
  provider_message_id text,
  failure_reason text,
  resend_reason text,
  attempted_by uuid REFERENCES users(id) ON DELETE SET NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (communication_message_id,attempt_no)
);

CREATE INDEX IF NOT EXISTS idx_communication_message_attempts_message
  ON communication_message_attempts(school_id,communication_message_id,attempt_no DESC);
