/**
 * Transport fee management — admin/principal JWT + school scope.
 *
 * Billing model (agreed):
 *  - Admin sets custom fee plans: monthly, quarterly or yearly amounts,
 *    optionally per route (route NULL = school-wide default plan).
 *  - Full-period billing, NO pro-rata: a child enrolled mid-period owes the
 *    full period amount.
 *  - One concession option per charge (fixed amount + reason).
 *  - Payments/receipts/reconciliation ride the existing financial module:
 *    charges create student_fee_accounts rows on a transport fee head, admin
 *    records payment through /api/v1/financial/payments (cash receipt is
 *    immediate; UPI/online/bank receipts release only after reconciliation),
 *    then marks the charge paid here with the payment id.
 *
 * Routes (mounted at /api/v1/admin/transport/fees):
 *   GET    /plans                        — list plans (with route name)
 *   POST   /plans                        — create plan (+ transport fee head)
 *   PATCH  /plans/:id                     — update amount / frequency / active
 *   POST   /generate                      — bill every active enrolment for a period
 *   GET    /                             — charge list with student/route/status
 *   PATCH  /:id/concession                — apply the single concession
 *   PATCH  /:id/mark-paid                 — link a financial payment to the charge
 */

import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify, forceResetGuard, schoolScope, roleGuard } from '../../middleware/auth';

const router = Router();
router.use(jwtVerify, forceResetGuard, schoolScope, roleGuard('admin', 'principal'));

function sid(req: Request): string { return req.user!.school_id!; }
function uid(req: Request): string { return req.user!.user_id!; }

function currentAcademicYear(): string {
  const now = new Date();
  const y = now.getFullYear();
  const start = now.getMonth() + 1 >= 4 ? y : y - 1; // academic year starts in April
  const a = `${start}`.slice(2), b = `${start + 1}`.slice(2);
  return `${a}-${b}`; // e.g. '26-27' style used by the financial module receipts
}

function periodEnd(periodStart: string, frequency: string): string {
  const d = new Date(periodStart + 'T00:00:00Z');
  const months = frequency === 'monthly' ? 1 : frequency === 'quarterly' ? 3 : 12;
  d.setUTCMonth(d.getUTCMonth() + months);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().split('T')[0];
}

// Ensure a school-level fee structure exists to hold transport fee heads
async function ensureTransportStructure(schoolId: string, academicYear: string): Promise<string> {
  const existing = await pool.query(
    `SELECT id FROM fee_structures
     WHERE school_id=$1 AND academic_year=$2 AND name='Transport Fees' AND is_active=true
     ORDER BY created_at DESC LIMIT 1`,
    [schoolId, academicYear]
  );
  if (existing.rows.length) return existing.rows[0].id;
  const r = await pool.query(
    `INSERT INTO fee_structures (school_id, class_id, name, academic_year, is_active)
     VALUES ($1, NULL, 'Transport Fees', $2, true) RETURNING id`,
    [schoolId, academicYear]
  );
  return r.rows[0].id;
}

async function ensureFeeHead(schoolId: string, plan: any, amount: number): Promise<string> {
  if (plan.fee_head_id) {
    await pool.query(
      `UPDATE fee_heads SET amount=$2, updated_at=now() WHERE id=$1 AND school_id=$3 AND deleted_at IS NULL`,
      [plan.fee_head_id, amount, schoolId]
    );
    return plan.fee_head_id;
  }
  const structureId = await ensureTransportStructure(schoolId, currentAcademicYear());
  const r = await pool.query(
    `INSERT INTO fee_heads (fee_structure_id, school_id, name, type, pricing_model, amount, is_variable)
     VALUES ($1,$2,$3,'transport','fixed',$4,false) RETURNING id`,
    [structureId, schoolId,
     `Transport (${plan.frequency}${plan.route_name ? ' - ' + plan.route_name : ''})`,
     amount]
  );
  return r.rows[0].id;
}

// ── Plans ─────────────────────────────────────────────────────────────────────
router.get('/plans', async (req: Request, res: Response) => {
  try {
    const r = await pool.query(
      `SELECT p.*, rt.name AS route_name,
              (SELECT COUNT(*)::int FROM transport_fee_charges c WHERE c.plan_id=p.id) AS charge_count
       FROM transport_fee_plans p
       LEFT JOIN transport_routes rt ON rt.id=p.route_id
       WHERE p.school_id=$1
       ORDER BY p.frequency, rt.name NULLS FIRST, p.created_at DESC`,
      [sid(req)]
    );
    return res.json(r.rows);
  } catch (err) { console.error('[transport-fees GET /plans]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

router.post('/plans', async (req: Request, res: Response) => {
  try {
    const { name, frequency, amount, route_id } = req.body;
    if (!name?.trim() || !frequency || !amount || Number(amount) <= 0)
      return res.status(400).json({ error: 'name, frequency (monthly/quarterly/yearly) and a positive amount are required' });
    if (!['monthly', 'quarterly', 'yearly'].includes(frequency))
      return res.status(400).json({ error: 'frequency must be monthly, quarterly or yearly' });

    // One active plan per scope+frequency: route-specific, or the school default
    const routeId = route_id || null;
    const dup = await pool.query(
      routeId
        ? `SELECT id FROM transport_fee_plans
           WHERE school_id=$1 AND frequency=$2 AND is_active=true AND route_id=$3`
        : `SELECT id FROM transport_fee_plans
           WHERE school_id=$1 AND frequency=$2 AND is_active=true AND route_id IS NULL`,
      routeId ? [sid(req), frequency, routeId] : [sid(req), frequency]
    );
    if (dup.rows.length)
      return res.status(409).json({ error: `An active ${frequency} plan already exists for ${routeId ? 'this route' : 'the school'}. Edit it instead.` });

    const routeName = routeId
      ? (await pool.query(`SELECT name FROM transport_routes WHERE id=$1 AND school_id=$2`, [routeId, sid(req)])).rows[0]?.name
      : null;
    const plan = (await pool.query(
      `INSERT INTO transport_fee_plans (school_id, route_id, name, frequency, amount)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [sid(req), routeId, name.trim(), frequency, amount]
    )).rows[0];
    plan.route_name = routeName;

    const headId = await ensureFeeHead(sid(req), plan, Number(amount));
    await pool.query(`UPDATE transport_fee_plans SET fee_head_id=$2 WHERE id=$1`, [plan.id, headId]);
    return res.status(201).json({ ...plan, fee_head_id: headId });
  } catch (err) { console.error('[transport-fees POST /plans]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

router.patch('/plans/:id', async (req: Request, res: Response) => {
  try {
    const { amount, name, is_active } = req.body;
    const plan = (await pool.query(
      `SELECT p.*, rt.name AS route_name FROM transport_fee_plans p
       LEFT JOIN transport_routes rt ON rt.id=p.route_id
       WHERE p.id=$1 AND p.school_id=$2`, [req.params.id, sid(req)]
    )).rows[0];
    if (!plan) return res.status(404).json({ error: 'Plan not found' });

    if (amount !== undefined && (Number(amount) <= 0))
      return res.status(400).json({ error: 'amount must be positive' });

    const r = await pool.query(
      `UPDATE transport_fee_plans SET
         amount=COALESCE($2, amount), name=COALESCE($3, name),
         is_active=COALESCE($4, is_active), updated_at=now()
       WHERE id=$1 RETURNING *`,
      [req.params.id, amount ?? null, name ?? null, is_active ?? null]
    );
    if (amount !== undefined) await ensureFeeHead(sid(req), plan, Number(amount));
    return res.json(r.rows[0]);
  } catch (err) { console.error('[transport-fees PATCH /plans/:id]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── Generate charges for a billing period ─────────────────────────────────────
// Full-period billing. No pro-rata: every active enrolment is charged the full
// plan amount even when the child joined mid-period.
router.post('/generate', async (req: Request, res: Response) => {
  const client = await pool.connect();
  try {
    const { frequency, period_start } = req.body;
    if (!['monthly', 'quarterly', 'yearly'].includes(frequency))
      return res.status(400).json({ error: 'frequency must be monthly, quarterly or yearly' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(period_start || ''))
      return res.status(400).json({ error: 'period_start must be a YYYY-MM-DD date' });

    const periodStart = period_start;
    const periodFinish = periodEnd(periodStart, frequency);

    await client.query('BEGIN');

    const plans = (await client.query(
      `SELECT p.*, rt.name AS route_name FROM transport_fee_plans p
       LEFT JOIN transport_routes rt ON rt.id=p.route_id
       WHERE p.school_id=$1 AND p.frequency=$2 AND p.is_active=true`,
      [sid(req), frequency]
    )).rows;
    if (!plans.length) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: `No active ${frequency} transport fee plan exists. Create one first.` });
    }

    const enrolments = (await client.query(
      `SELECT tsa.id AS assignment_id, tsa.student_id, tsa.route_id, tsa.service_type,
              st.name AS student_name, c.name AS class_name
       FROM transport_student_assignments tsa
       JOIN students st ON st.id=tsa.student_id AND st.school_id=$1 AND st.is_active=true
       LEFT JOIN classes c ON c.id=st.class_id
       WHERE tsa.school_id=$1 AND tsa.status='active'`,
      [sid(req)]
    )).rows;

    let created = 0, skipped = 0;
    const billed: any[] = [];

    for (const e of enrolments) {
      const plan = plans.find(p => p.route_id === e.route_id) || plans.find(p => p.route_id === null);
      if (!plan || !plan.fee_head_id) { skipped++; continue; }

      const dup = await client.query(
        `SELECT id FROM transport_fee_charges WHERE student_id=$1 AND plan_id=$2 AND period_start=$3`,
        [e.student_id, plan.id, periodStart]
      );
      if (dup.rows.length) { skipped++; continue; }

      // Fee account for (student, transport fee head) — created once, amounts accumulate per period
      let acct = (await client.query(
        `SELECT id, assigned_amount, outstanding_balance FROM student_fee_accounts
         WHERE student_id=$1 AND fee_head_id=$2 AND school_id=$3 AND deleted_at IS NULL`,
        [e.student_id, plan.fee_head_id, sid(req)]
      )).rows[0];
      if (!acct) {
        acct = (await client.query(
          `INSERT INTO student_fee_accounts (student_id, school_id, fee_head_id, assigned_amount, outstanding_balance, status)
           VALUES ($1,$2,$3,0,0,'pending') RETURNING id, assigned_amount, outstanding_balance`,
          [e.student_id, sid(req), plan.fee_head_id]
        )).rows[0];
      }

      const amount = Number(plan.amount);
      const charge = (await client.query(
        `INSERT INTO transport_fee_charges
           (school_id, student_id, assignment_id, plan_id, fee_head_id, student_fee_account_id,
            period_start, period_end, frequency, amount)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [sid(req), e.student_id, e.assignment_id, plan.id, plan.fee_head_id, acct.id,
         periodStart, periodFinish, frequency, amount]
      )).rows[0];

      await client.query(
        `UPDATE student_fee_accounts SET
           assigned_amount = assigned_amount + $2,
           outstanding_balance = outstanding_balance + $2,
           status='pending', updated_at=now()
         WHERE id=$1`,
        [acct.id, amount]
      );

      created++;
      billed.push({ student_name: e.student_name, class_name: e.class_name, route_name: plan.route_name, amount });
    }

    await client.query('COMMIT');
    return res.json({ frequency, period_start: periodStart, period_end: periodFinish, created, skipped, billed });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[transport-fees POST /generate]', err);
    return res.status(500).json({ error: 'Internal server error' });
  } finally { client.release(); }
});

// ── Charge list ───────────────────────────────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    const { frequency, status, route_id, q } = req.query as Record<string, string>;
    const vals: any[] = [sid(req)];
    let where = `c.school_id=$1`;
    if (frequency) { vals.push(frequency); where += ` AND c.frequency=$${vals.length}`; }
    if (status)     { vals.push(status);     where += ` AND c.status=$${vals.length}`; }
    if (route_id)   { vals.push(route_id);    where += ` AND p.route_id=$${vals.length}`; }
    if (q)          { vals.push(`%${q}%`);    where += ` AND (st.name ILIKE $${vals.length} OR tv.registration_number ILIKE $${vals.length})`; }
    const r = await pool.query(
      `SELECT c.*, st.name AS student_name, cls.name AS class_name,
              p.name AS plan_name, rt.name AS route_name, tv.registration_number AS vehicle_reg,
              tsa.service_type
       FROM transport_fee_charges c
       JOIN students st ON st.id=c.student_id
       LEFT JOIN classes cls ON cls.id=st.class_id
       LEFT JOIN transport_fee_plans p ON p.id=c.plan_id
       LEFT JOIN transport_routes rt ON rt.id=p.route_id
       LEFT JOIN transport_student_assignments tsa ON tsa.id=c.assignment_id
       LEFT JOIN transport_vehicles tv ON tv.id=tsa.vehicle_id
       WHERE ${where}
       ORDER BY c.period_start DESC, st.name`,
      vals
    );
    return res.json(r.rows);
  } catch (err) { console.error('[transport-fees GET /]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── Concession (single, fixed amount + reason) ────────────────────────────────
router.patch('/:id/concession', async (req: Request, res: Response) => {
  try {
    const { concession_amount, reason } = req.body;
    if (concession_amount === undefined || Number(concession_amount) <= 0)
      return res.status(400).json({ error: 'A positive concession_amount is required' });
    if (!reason?.trim())
      return res.status(400).json({ error: 'A reason is required for the concession' });

    const charge = (await pool.query(
      `SELECT c.*, p.fee_head_id, sfa.id AS account_id, sfa.outstanding_balance
       FROM transport_fee_charges c
       JOIN transport_fee_plans p ON p.id=c.plan_id
       LEFT JOIN student_fee_accounts sfa ON sfa.id=c.student_fee_account_id
       WHERE c.id=$1 AND c.school_id=$2`, [req.params.id, sid(req)]
    )).rows[0];
    if (!charge) return res.status(404).json({ error: 'Charge not found' });

    const newConcession = Number(concession_amount);
    const maxConcession = Number(charge.amount) - Number(charge.paid_amount);
    if (newConcession > maxConcession)
      return res.status(400).json({ error: `Concession cannot exceed the unpaid amount (${maxConcession})` });

    const delta = newConcession - Number(charge.concession_amount || 0);

    const upd = await pool.query(
      `UPDATE transport_fee_charges SET
         concession_amount=$2, concession_reason=$3,
         status = CASE WHEN $2 + paid_amount >= amount THEN 'paid'
                        WHEN $2 > 0 THEN 'concession_applied' ELSE status END
       WHERE id=$1 RETURNING *`,
      [req.params.id, newConcession, reason.trim()]
    );
    if (charge.account_id && delta !== 0) {
      await pool.query(
        `UPDATE student_fee_accounts SET
           outstanding_balance = GREATEST(0, outstanding_balance - $2),
           assigned_amount = GREATEST(0, assigned_amount - $2),
           status = CASE WHEN GREATEST(0, outstanding_balance - $2) = 0 THEN 'paid' ELSE status END
         WHERE id=$1`,
        [charge.account_id, delta]
      );
    }
    // Record the concession on the transport fee head so it shows on the parent invoice
    await pool.query(
      `INSERT INTO concessions (school_id, student_id, fee_head_id, type, value, reason, status, created_by, approved_by, approved_at)
       VALUES ($1,$2,$3,'fixed',$4,$5,'approved',$6,$6,now())`,
      [sid(req), charge.student_id, charge.fee_head_id, newConcession, reason.trim(), uid(req)]
    );
    return res.json(upd.rows[0]);
  } catch (err) {
    console.error('[transport-fees PATCH /:id/concession]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── Link a financial payment to a charge (after admin records it) ─────────────
router.patch('/:id/mark-paid', async (req: Request, res: Response) => {
  try {
    const { payment_id } = req.body;
    if (!payment_id) return res.status(400).json({ error: 'payment_id is required' });

    const charge = (await pool.query(
      `SELECT c.* FROM transport_fee_charges c WHERE c.id=$1 AND c.school_id=$2`,
      [req.params.id, sid(req)]
    )).rows[0];
    if (!charge) return res.status(404).json({ error: 'Charge not found' });

    const payment = (await pool.query(
      `SELECT * FROM fee_payments WHERE id=$1 AND school_id=$2 AND deleted_at IS NULL`,
      [payment_id, sid(req)]
    )).rows[0];
    if (!payment) return res.status(404).json({ error: 'Payment not found' });
    if (payment.student_id !== charge.student_id || payment.fee_head_id !== charge.fee_head_id)
      return res.status(400).json({ error: 'Payment does not belong to this charge (student/fee head mismatch)' });

    const paid = Number(payment.amount);
    const r = await pool.query(
      `UPDATE transport_fee_charges SET
         paid_amount = paid_amount + $2,
         status = CASE WHEN paid_amount + $2 + concession_amount >= amount THEN 'paid'
                       WHEN paid_amount + $2 > 0 THEN 'partially_paid' ELSE status END
       WHERE id=$1 RETURNING *`,
      [req.params.id, paid]
    );
    return res.json(r.rows[0]);
  } catch (err) { console.error('[transport-fees PATCH /:id/mark-paid]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

export default router;
