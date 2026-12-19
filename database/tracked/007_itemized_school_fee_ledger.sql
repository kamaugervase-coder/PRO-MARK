ALTER TABLE school_fee_charges
  ADD COLUMN IF NOT EXISTS voided_at timestamptz,
  ADD COLUMN IF NOT EXISTS voided_by uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS void_reason text NOT NULL DEFAULT '';

ALTER TABLE school_fee_payments
  ADD COLUMN IF NOT EXISTS allocation_mode text NOT NULL DEFAULT 'AUTO'
    CHECK (allocation_mode IN ('AUTO','MANUAL'));

ALTER TABLE school_finance_adjustments
  ADD COLUMN IF NOT EXISTS charge_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='school_finance_adjustments'::regclass
      AND conname='school_finance_adjustments_charge_school_fk'
  ) THEN
    ALTER TABLE school_finance_adjustments
      ADD CONSTRAINT school_finance_adjustments_charge_school_fk
      FOREIGN KEY(school_id,charge_id)
      REFERENCES school_fee_charges(school_id,id)
      ON DELETE RESTRICT;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS school_fee_charges_active_learner_idx
  ON school_fee_charges(school_id,learner_id,due_on,created_at)
  WHERE voided_at IS NULL;

CREATE INDEX IF NOT EXISTS school_finance_adjustments_charge_idx
  ON school_finance_adjustments(school_id,charge_id,created_at)
  WHERE charge_id IS NOT NULL;
