/**
 * Franchise Admin — Prospect management routes
 * All routes require franchise_admin JWT
 * GET    /api/v1/franchise/prospects
 * GET    /api/v1/franchise/prospects/export-csv
 * GET    /api/v1/franchise/prospects/:id
 * PATCH  /api/v1/franchise/prospects/:id/deactivate
 * PATCH  /api/v1/franchise/prospects/:id/reactivate
 * POST   /api/v1/franchise/prospects/:id/send-reminder
 * PATCH  /api/v1/franchise/prospects/:id/mark-eoi-signed
 * POST   /api/v1/franchise/prospects/:id/convert-to-partner
 */
import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify } from '../../middleware/auth';
import crypto from 'crypto';

const router = Router();
router.use(jwtVerify);

function adminGuard(req: any, res: any, next: any) {
  if (req.user?.role !== 'franchise_admin') return res.status(403).json({ error: 'Forbidden' });
  next();
}
router.use(adminGuard);

function fid(req: any): string { return req.user.franchise_id; }

// List
router.get('/', async (req: any, res: Response) => {
  try {
    const { status } = req.query;
    const params: any[] = [fid(req)];
    let where = 'franchise_id=$1';
    if (status) { params.push(status); where += ` AND status=$${params.length}`; }
    const r = await pool.query(
      `SELECT id, name, phone, email, city, status, is_active, invite_sent_at,
              invite_accepted_at, last_login_at, eoi_signed_at, eoi_amount, created_at
       FROM franchise_prospects WHERE ${where} ORDER BY created_at DESC`, params
    );
    return res.json(r.rows);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// Export CSV
router.get('/export-csv', async (req: any, res: Response) => {
  try {
    const r = await pool.query(
      `SELECT name, phone, email, city, status, created_at, last_login_at, eoi_signed_at, eoi_amount
       FROM franchise_prospects WHERE franchise_id=$1 ORDER BY created_at DESC`, [fid(req)]
    );
    const header = 'Name,Phone,Email,City,Status,Enquiry Date,Last Login,EOI Date,EOI Amount';
    const rows = r.rows.map((p: any) =>
      [p.name, p.phone, p.email, p.city || '', p.status,
       p.created_at ? new Date(p.created_at).toLocaleDateString('en-IN') : '',
       p.last_login_at ? new Date(p.last_login_at).toLocaleDateString('en-IN') : '',
       p.eoi_signed_at ? new Date(p.eoi_signed_at).toLocaleDateString('en-IN') : '',
       p.eoi_amount || ''].map((v: any) => `"${String(v).replace(/"/g, '""')}"`).join(',')
    );
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="franchise-prospects.csv"');
    return res.send([header, ...rows].join('\n'));
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// Detail
router.get('/:id', async (req: any, res: Response) => {
  try {
    const r = await pool.query(
      `SELECT * FROM franchise_prospects WHERE id=$1 AND franchise_id=$2`, [req.params.id, fid(req)]
    );
    if (r.rows.length === 0) return res.status(404).json({ error: 'Not found' });
    const activity = await pool.query(
      `SELECT action, details, created_at FROM franchise_prospect_activity WHERE prospect_id=$1 ORDER BY created_at DESC LIMIT 50`,
      [req.params.id]
    );
    return res.json({ ...r.rows[0], activity: activity.rows });
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// Deactivate
router.patch('/:id/deactivate', async (req: any, res: Response) => {
  try {
    await pool.query(
      `UPDATE franchise_prospects SET is_active=false, status='deactivated', updated_at=now() WHERE id=$1 AND franchise_id=$2`,
      [req.params.id, fid(req)]
    );
    return res.json({ success: true });
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// Reactivate
router.patch('/:id/reactivate', async (req: any, res: Response) => {
  try {
    await pool.query(
      `UPDATE franchise_prospects SET is_active=true,
       status=CASE WHEN invite_accepted_at IS NOT NULL THEN 'portal_accessed' ELSE 'invited' END,
       updated_at=now() WHERE id=$1 AND franchise_id=$2`,
      [req.params.id, fid(req)]
    );
    return res.json({ success: true });
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// Send reminder email
router.post('/:id/send-reminder', async (req: any, res: Response) => {
  try {
    const r = await pool.query(
      `SELECT name, email, invite_token, invite_accepted_at FROM franchise_prospects WHERE id=$1 AND franchise_id=$2`,
      [req.params.id, fid(req)]
    );
    if (r.rows.length === 0) return res.status(404).json({ error: 'Not found' });
    const p = r.rows[0];

    // If not yet activated, re-issue token
    let token = p.invite_token;
    if (!p.invite_accepted_at) {
      token = crypto.randomBytes(32).toString('hex');
      await pool.query(`UPDATE franchise_prospects SET invite_token=$1, invite_sent_at=now() WHERE id=$2`, [token, req.params.id]);
    }

    try {
      const { sendMail } = await import('../../lib/mailer');
      const baseUrl = process.env.FRONTEND_URL || 'https://oakit.silveroakjuniors.in';
      const link = p.invite_accepted_at ? `${baseUrl}/prospect/login` : `${baseUrl}/prospect/accept-invite?token=${token}`;
      await sendMail({
        to: p.email,
        subject: 'Reminder: Your Silver Oak Juniors Franchise Portal awaits',
        html: `<p>Hi ${p.name},</p><p>Just a reminder that your exclusive access to the Silver Oak Juniors Franchise Portal is ready. Explore the ROI calculator, investment details and express your interest.</p><p><a href="${link}" style="background:#1B4332;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">Open Franchise Portal</a></p>`,
      });
    } catch (e) { console.error('[reminder email]', e); }

    await pool.query(`INSERT INTO franchise_prospect_activity (prospect_id, action) VALUES ($1,'reminder_sent')`, [req.params.id]);
    return res.json({ success: true });
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// Mark EOI signed
router.patch('/:id/mark-eoi-signed', async (req: any, res: Response) => {
  try {
    const { amount, notes } = req.body;
    await pool.query(
      `UPDATE franchise_prospects SET status='eoi_signed', eoi_signed_at=now(), eoi_amount=$1, eoi_notes=$2, updated_at=now() WHERE id=$3 AND franchise_id=$4`,
      [amount || null, notes || null, req.params.id, fid(req)]
    );
    await pool.query(`INSERT INTO franchise_prospect_activity (prospect_id, action, details) VALUES ($1,'eoi_signed',$2)`,
      [req.params.id, JSON.stringify({ amount, notes })]
    );
    return res.json({ success: true });
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// Convert to partner
router.post('/:id/convert-to-partner', async (req: any, res: Response) => {
  try {
    const r = await pool.query(
      `SELECT * FROM franchise_prospects WHERE id=$1 AND franchise_id=$2`, [req.params.id, fid(req)]
    );
    if (r.rows.length === 0) return res.status(404).json({ error: 'Not found' });
    const p = r.rows[0];

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const inviteToken = crypto.randomBytes(32).toString('hex');
      const partner = await client.query(
        `INSERT INTO franchise_partners (franchise_id, name, email, mobile, city, invite_token, invite_sent_at, is_active, notes)
         VALUES ($1,$2,$3,$4,$5,$6,now(),false,$7) RETURNING id`,
        [p.franchise_id, p.name, p.email, p.phone, p.city, inviteToken, `Converted from prospect on ${new Date().toLocaleDateString('en-IN')}`]
      );
      const partnerId = partner.rows[0].id;
      await client.query(
        `UPDATE franchise_prospects SET status='converted', converted_to_partner_id=$1, updated_at=now() WHERE id=$2`,
        [partnerId, p.id]
      );
      await client.query(`INSERT INTO franchise_prospect_activity (prospect_id, action, details) VALUES ($1,'converted',$2)`,
        [p.id, JSON.stringify({ partner_id: partnerId })]
      );
      await client.query('COMMIT');

      // Send partner invite email
      try {
        const { sendMail } = await import('../../lib/mailer');
        const baseUrl = process.env.FRONTEND_URL || 'https://oakit.silveroakjuniors.in';
        await sendMail({
          to: p.email,
          subject: 'Welcome to Silver Oak Juniors — Your Partner Portal is Ready',
          html: `<p>Hi ${p.name},</p><p>Congratulations! You are now an official Silver Oak Juniors franchise partner. Your onboarding portal is ready.</p><p><a href="${baseUrl}/partner/accept-invite?token=${inviteToken}" style="background:#1B4332;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">Set Up Partner Account</a></p>`,
        });
      } catch (e) { console.error('[convert partner email]', e); }

      return res.json({ success: true, partner_id: partnerId });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally { client.release(); }
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

export default router;