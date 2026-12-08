/**
 * Franchise admin — prospect management
 * All routes require JWT + franchise_admin role
 */
import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify, roleGuard } from '../../middleware/auth';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';

const router = Router();
router.use(jwtVerify);
router.use(roleGuard('franchise_admin'));

function getFranchiseId(req: any): string { return req.user.franchise_id; }

// GET /api/v1/franchise-admin/prospects
router.get('/', async (req: any, res: Response) => {
  try {
    const fid = getFranchiseId(req);
    const { status } = req.query;
    const rows = await pool.query(
      `SELECT id, name, phone, email, city, status, is_active,
              invite_sent_at, invite_accepted_at, last_login_at,
              eoi_signed_at, eoi_amount, created_at
       FROM franchise_prospects
       WHERE franchise_id=$1 ${status ? 'AND status=$2' : ''}
       ORDER BY created_at DESC`,
      status ? [fid, status] : [fid]
    );
    return res.json(rows.rows);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// GET /api/v1/franchise-admin/prospects/export-csv
router.get('/export-csv', async (req: any, res: Response) => {
  try {
    const fid = getFranchiseId(req);
    const rows = await pool.query(
      `SELECT name, phone, email, city, message, status,
              invite_sent_at, invite_accepted_at, last_login_at,
              eoi_signed_at, eoi_amount, created_at
       FROM franchise_prospects WHERE franchise_id=$1 ORDER BY created_at DESC`,
      [fid]
    );
    const headers = ['Name','Phone','Email','City','Message','Status','Invite Sent','Invite Accepted','Last Login','EOI Signed','EOI Amount','Enquiry Date'];
    const csvRows = rows.rows.map(r => [
      r.name, r.phone, r.email, r.city||'', (r.message||'').replace(/,/g,' '), r.status,
      r.invite_sent_at ? new Date(r.invite_sent_at).toLocaleDateString('en-IN') : '',
      r.invite_accepted_at ? new Date(r.invite_accepted_at).toLocaleDateString('en-IN') : '',
      r.last_login_at ? new Date(r.last_login_at).toLocaleDateString('en-IN') : '',
      r.eoi_signed_at ? new Date(r.eoi_signed_at).toLocaleDateString('en-IN') : '',
      r.eoi_amount || '',
      new Date(r.created_at).toLocaleDateString('en-IN'),
    ].map(v => `"${v}"`).join(','));
    const csv = [headers.join(','), ...csvRows].join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="franchise-prospects.csv"');
    return res.send(csv);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// GET /api/v1/franchise-admin/prospects/:id
router.get('/:id', async (req: any, res: Response) => {
  try {
    const fid = getFranchiseId(req);
    const row = await pool.query(
      `SELECT fp.*, fpa.action, fpa.details, fpa.created_at AS activity_at
       FROM franchise_prospects fp
       LEFT JOIN franchise_prospect_activity fpa ON fpa.prospect_id=fp.id
       WHERE fp.id=$1 AND fp.franchise_id=$2
       ORDER BY fpa.created_at DESC`,
      [req.params.id, fid]
    );
    if (row.rows.length === 0) return res.status(404).json({ error: 'Not found' });
    const p = row.rows[0];
    const activity = row.rows.map(r => ({ action: r.action, details: r.details, created_at: r.activity_at })).filter(r => r.action);
    return res.json({ ...p, activity });
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// PATCH /api/v1/franchise-admin/prospects/:id/deactivate
router.patch('/:id/deactivate', async (req: any, res: Response) => {
  try {
    const fid = getFranchiseId(req);
    await pool.query(
      `UPDATE franchise_prospects SET is_active=false, status='deactivated', updated_at=now() WHERE id=$1 AND franchise_id=$2`,
      [req.params.id, fid]
    );
    return res.json({ success: true });
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// PATCH /api/v1/franchise-admin/prospects/:id/reactivate
router.patch('/:id/reactivate', async (req: any, res: Response) => {
  try {
    const fid = getFranchiseId(req);
    await pool.query(
      `UPDATE franchise_prospects SET is_active=true, status='portal_accessed', updated_at=now() WHERE id=$1 AND franchise_id=$2`,
      [req.params.id, fid]
    );
    return res.json({ success: true });
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// POST /api/v1/franchise-admin/prospects/:id/send-reminder
router.post('/:id/send-reminder', async (req: any, res: Response) => {
  try {
    const fid = getFranchiseId(req);
    const row = await pool.query(
      `SELECT name, email, invite_accepted_at FROM franchise_prospects WHERE id=$1 AND franchise_id=$2`,
      [req.params.id, fid]
    );
    if (row.rows.length === 0) return res.status(404).json({ error: 'Not found' });
    const p = row.rows[0];
    // Generate a fresh token if not yet activated
    let token: string | null = null;
    if (!p.invite_accepted_at) {
      token = crypto.randomBytes(32).toString('hex');
      await pool.query(`UPDATE franchise_prospects SET invite_token=$1, invite_sent_at=now() WHERE id=$2`, [token, req.params.id]);
    }
    const baseUrl = process.env.FRONTEND_URL || 'https://oakit.silveroakjuniors.in';
    const link = token ? `${baseUrl}/prospect/accept-invite?token=${token}` : `${baseUrl}/prospect/login`;
    try {
      const { sendMail } = await import('../../lib/mailer');
      await sendMail({
        to: p.email,
        subject: 'Reminder: Your Silver Oak Juniors Franchise Portal awaits',
        html: `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:32px;">
          <h2 style="color:#1B4332;">Hi ${p.name},</h2>
          <p style="color:#555;">We noticed you have not yet explored your Franchise Information Portal. Click below to access the ROI calculator, investment details, and your personalised onboarding journey.</p>
          <a href="${link}" style="display:inline-block;margin:16px 0;background:#1B4332;color:#fff;text-decoration:none;padding:14px 28px;border-radius:8px;font-weight:700;">Open Franchise Portal</a>
          <p style="color:#9ca3af;font-size:12px;">Silver Oak Juniors · franchise@silveroakjuniors.in</p>
        </div>`,
      });
    } catch (e) { console.error('[reminder email]', e); }
    await pool.query(`INSERT INTO franchise_prospect_activity (prospect_id, action) VALUES ($1,'reminder_sent')`, [req.params.id]);
    return res.json({ success: true, message: 'Reminder sent' });
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// PATCH /api/v1/franchise-admin/prospects/:id/mark-eoi-signed
router.patch('/:id/mark-eoi-signed', async (req: any, res: Response) => {
  try {
    const fid = getFranchiseId(req);
    const { eoi_amount, eoi_notes } = req.body;
    await pool.query(
      `UPDATE franchise_prospects SET status='eoi_signed', eoi_signed_at=now(), eoi_amount=$1, eoi_notes=$2, updated_at=now() WHERE id=$3 AND franchise_id=$4`,
      [eoi_amount || 50000, eoi_notes || null, req.params.id, fid]
    );
    await pool.query(`INSERT INTO franchise_prospect_activity (prospect_id, action, details) VALUES ($1,'eoi_signed',$2)`,
      [req.params.id, JSON.stringify({ amount: eoi_amount || 50000 })]);
    return res.json({ success: true });
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// POST /api/v1/franchise-admin/prospects/:id/convert-to-partner
router.post('/:id/convert-to-partner', async (req: any, res: Response) => {
  try {
    const fid = getFranchiseId(req);
    const prow = await pool.query(
      `SELECT * FROM franchise_prospects WHERE id=$1 AND franchise_id=$2`,
      [req.params.id, fid]
    );
    if (prow.rows.length === 0) return res.status(404).json({ error: 'Not found' });
    const p = prow.rows[0];
    if (p.converted_to_partner_id) return res.status(409).json({ error: 'Already converted to partner' });

    const inviteToken = crypto.randomBytes(32).toString('hex');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const partnerRow = await client.query(
        `INSERT INTO franchise_partners (franchise_id, name, email, mobile, city, invite_token, invite_sent_at, is_active, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,now(),false,$7) RETURNING id`,
        [fid, p.name, p.email, p.phone, p.city, inviteToken, req.user.user_id]
      );
      const partnerId = partnerRow.rows[0].id;
      await client.query(
        `UPDATE franchise_prospects SET status='converted', converted_to_partner_id=$1, updated_at=now() WHERE id=$2`,
        [partnerId, p.id]
      );
      await client.query(`INSERT INTO franchise_prospect_activity (prospect_id, action, details) VALUES ($1,'converted',$2)`,
        [p.id, JSON.stringify({ partner_id: partnerId })]);
      await client.query('COMMIT');

      // Send partner invite email
      const baseUrl = process.env.FRONTEND_URL || 'https://oakit.silveroakjuniors.in';
      const link = `${baseUrl}/partner/accept-invite?token=${inviteToken}`;
      try {
        const { sendMail } = await import('../../lib/mailer');
        await sendMail({
          to: p.email,
          subject: 'Welcome to Silver Oak Juniors — Your Partner Portal is Ready',
          html: `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:32px;">
            <h2 style="color:#1B4332;">Congratulations, ${p.name}!</h2>
            <p style="color:#555;">Your EOI has been accepted. You are now an official Silver Oak Juniors franchise partner. Click below to set up your partner portal and begin your onboarding journey.</p>
            <a href="${link}" style="display:inline-block;margin:16px 0;background:#1B4332;color:#fff;text-decoration:none;padding:14px 28px;border-radius:8px;font-weight:700;">Set Up Partner Portal</a>
          </div>`,
        });
      } catch {}
      return res.json({ success: true, partner_id: partnerId });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally { client.release(); }
  } catch (err) { console.error('[convert-to-partner]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

export default router;