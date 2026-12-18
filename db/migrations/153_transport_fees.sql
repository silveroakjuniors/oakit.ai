-- Migration 153: Transport fee management
--
-- Transport fees are billed as full periods (monthly / quarterly / yearly) set
-- by the admin. There is no pro-rata: a child enrolled mid-period owes the
-- full period amount. Payments, receipts and reconciliation ride the existing
-- financial module (fee_heads type 'transport', student_fee_accounts,
-- fee_payments), so transport dues and receipts behave exactly like tuition.

-- ── Transport fee plans ───────────────────────────────────────────────────────
-- One plan per frequency, optionally scoped to a single route (route_id NULL =
-- school-wide default used for every route without its own plan).
CREATE TABLE IF NOT EXISTS transport_fee_plans (
  id            UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id     UUID          NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  route_id      UUID          REFERENCES transport_routes(id) ON DELETE SET NULL,
  name          TEXT          NOT NULL,
  frequency     TEXT          NOT NULL
    CHECK (frequency IN ('monthly', 'quarterly', 'yearly')),
  amount        NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  fee_head_id   UUID          REFERENCES fee_heads(id) ON DELETE SET NULL,
  is_active     BOOLEAN       NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_transport_fee_plans_school ON transport_fee_plans(school_id);
CREATE INDEX IF NOT EXISTS idx_transport_fee_plans_route  ON transport_fee_plans(route_id);

-- ── Transport fee charges (one row per student per plan per billing period) ───
CREATE TABLE IF NOT EXISTS transport_fee_charges (
  id                     UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id              UUID          NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id             UUID          NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  assignment_id          UUID          REFERENCES transport_student_assignments(id) ON DELETE SET NULL,
  plan_id                UUID          NOT NULL REFERENCES transport_fee_plans(id) ON DELETE CASCADE,
  fee_head_id            UUID          REFERENCES fee_heads(id) ON DELETE SET NULL,
  student_fee_account_id UUID          REFERENCES student_fee_accounts(id) ON DELETE SET NULL,
  period_start           DATE          NOT NULL,
  period_end             DATE          NOT NULL,
  frequency              TEXT          NOT NULL
    CHECK (frequency IN ('monthly', 'quarterly', 'yearly')),
  amount                 NUMERIC(12,2) NOT NULL,
  concession_amount      NUMERIC(12,2) NOT NULL DEFAULT 0,
  concession_reason      TEXT,
  paid_amount            NUMERIC(12,2) NOT NULL DEFAULT 0,
  status                 TEXT          NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'concession_applied', 'partially_paid', 'paid')),
  generated_at           TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_transport_fee_charges_school  ON transport_fee_charges(school_id);
CREATE INDEX IF NOT EXISTS idx_transport_fee_charges_student ON transport_fee_charges(student_id);
-- Generation is idempotent per student + plan + period
CREATE UNIQUE INDEX IF NOT EXISTS idx_transport_fee_charges_unique
  ON transport_fee_charges(student_id, plan_id, period_start);
