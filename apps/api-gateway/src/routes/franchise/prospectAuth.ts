/**
 * Franchise prospect auth + prospect portal routes
 * POST /api/v1/franchise/prospects/accept-invite
 * POST /api/v1/franchise/prospects/login
 * GET  /api/v1/prospect/me
 * POST /api/v1/prospect/express-interest
 * POST /api/v1/prospect/roi-save
 */
import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import bcrypt from 'bcryptjs';
import { loginThrottle } from '../../middleware/rateLimit';
import { jwtVerify } from '../../middleware/auth';

export const prospectPublicRouter = Router();
export const prospectPortalRouter = Router();

// ── Accept invite (set password) ─────────────────────────────────────────────
prospectPublicRouter.post('/accept-invite', async (req: Request, res: Response) => {
  try {
    const { token, password } = req.body;
    if (!token || !password) return res.status(400).json({ error: 'token and password are required' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });

    const row = await pool.query(
      `SELECT id, name, email, franchise_id FROM franchise_prospects
       WHERE invite_token=$1 AND invite_accepted_at IS NULL AND is_active=true`,
      [token]
    );
    if (row.rows.length === 0) return res.status(404).json({ error: 'Invalid or already used invite link' });

    const p = row.rows[0];
    const hash = await bcrypt.hash(password, 12);
    await pool.query(
      `UPDATE franchise_prospects SET password_hash=$1, is_active=true, invite_accepted_at=now(),
       invite_token=NULL, status='portal_accessed', updated_at=now() WHERE id=$2`,
      [hash, p.id]
    );
    await pool.query(
      `INSERT INTO franchise_prospect_activity (prospect_id, action) VALUES ($1,'account_activated')`,
      [p.id]
    );
    return res.json({ success: true, message: 'Account activated. You can now log in.' });
  } catch (err) {
    console.error('[prospect accept-invite]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── Login ─────────────────────────────────────────────────────────────────────
prospectPublicRouter.post('/login', loginThrottle, async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'email and password required' });

    const row = await pool.query(
      `SELECT id, franchise_id, name, email, password_hash, is_active, status
       FROM franchise_prospects WHERE email=$1`,
      [email.trim().toLowerCase()]
    );
    if (row.rows.length === 0) return res.status(401).json({ error: 'Invalid credentials' });
    const p = row.rows[0];
    if (!p.is_active || p.status === 'deactivated') {
      return res.status(401).json({ error: 'Your account has been deactivated. Please contact Silver Oak Juniors.' });
    }
    if (!p.password_hash) return res.status(401).json({ error: 'Please use the invite link in your email to set up your password first.' });

    const valid = await bcrypt.compare(password, p.password_hash);
    if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

    await pool.query(
      `UPDATE franchise_prospects SET last_login_at=now(), status=CASE WHEN status='invited' THEN 'portal_accessed' ELSE status END, updated_at=now() WHERE id=$1`,
      [p.id]
    );
    await pool.query(
      `INSERT INTO franchise_prospect_activity (prospect_id, action) VALUES ($1,'login')`,
      [p.id]
    );

    const { signToken } = await import('../../lib/jwt');
    const token = signToken({ user_id: p.id, id: p.id, role: 'franchise_prospect', franchise_id: p.franchise_id, prospect_id: p.id, name: p.name, email: p.email } as any);
    return res.json({ token, name: p.name, email: p.email, role: 'franchise_prospect' });
  } catch (err) {
    console.error('[prospect login]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── Prospect portal routes (JWT required) ────────────────────────────────────
prospectPortalRouter.use(jwtVerify);

function prospectGuard(req: any, res: any, next: any) {
  if (req.user?.role !== 'franchise_prospect') return res.status(403).json({ error: 'Forbidden' });
  next();
}
prospectPortalRouter.use(prospectGuard);

prospectPortalRouter.get('/me', async (req: any, res: Response) => {
  try {
    const row = await pool.query(
      `SELECT id, name, email, phone, city, status, last_login_at, eoi_signed_at, created_at FROM franchise_prospects WHERE id=$1`,
      [req.user.prospect_id]
    );
    if (row.rows.length === 0) return res.status(404).json({ error: 'Not found' });
    return res.json(row.rows[0]);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

prospectPortalRouter.post('/express-interest', async (req: any, res: Response) => {
  try {
    const pid = req.user.prospect_id;
    await pool.query(
      `UPDATE franchise_prospects SET status='interested', updated_at=now() WHERE id=$1 AND status NOT IN ('eoi_signed','converted')`,
      [pid]
    );
    await pool.query(
      `INSERT INTO franchise_prospect_activity (prospect_id, action, details) VALUES ($1,'expressed_interest',$2)`,
      [pid, JSON.stringify({ message: req.body.message || null })]
    );
    // Notify franchise admin via email (fire-and-forget)
    try {
      const p = await pool.query(`SELECT fp.name, fp.email, fp.phone, fp.city, f.contact_email
        FROM franchise_prospects fp JOIN franchises f ON f.id=fp.franchise_id WHERE fp.id=$1`, [pid]);
      if (p.rows.length > 0 && p.rows[0].contact_email) {
        const { sendMail } = await import('../../lib/mailer');
        const r = p.rows[0];
        await sendMail({
          to: r.contact_email,
          subject: `Franchise Interest: ${r.name} from ${r.city}`,
          html: `<p><b>${r.name}</b> (${r.email}, ${r.phone}) from <b>${r.city}</b> has expressed interest in the Silver Oak Juniors franchise. Log in to your Franchise Admin portal to review their profile.</p>`,
        });
      }
    } catch {}
    return res.json({ success: true, message: 'Your interest has been noted. We will reach out within 24 hours.' });
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

prospectPortalRouter.post('/roi-save', async (req: any, res: Response) => {
  try {
    const pid = req.user.prospect_id;
    await pool.query(
      `INSERT INTO franchise_prospect_activity (prospect_id, action, details) VALUES ($1,'roi_calculated',$2)`,
      [pid, JSON.stringify(req.body)]
    );
    return res.json({ success: true });
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});