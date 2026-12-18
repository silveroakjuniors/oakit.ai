/**
 * Franchise PUBLIC auth routes — NO JWT required
 * Mounted FIRST at /api/v1/franchise, before the dashboard/curriculum routers
 * which apply router.use(jwtVerify) to everything under /api/v1/franchise.
 *
 * POST /api/v1/franchise/partners/accept-invite  — partner sets password
 * POST /api/v1/franchise/partners/login          — partner login
 * POST /api/v1/franchise/vendors/accept-invite   — vendor sets password
 * POST /api/v1/franchise/vendors/login           — vendor login
 */

import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import bcrypt from 'bcryptjs';
import { loginThrottle } from '../../middleware/rateLimit';

const router = Router();

// ── Partner accept-invite ─────────────────────────────────────────────────────
router.post('/partners/accept-invite', async (req: Request, res: Response) => {
  try {
    const { token, password } = req.body;
    if (!token || !password) return res.status(400).json({ error: 'token and password are required' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });

    const row = await pool.query(
      `SELECT id, franchise_id, name, email, official_email, city, company_name
       FROM franchise_partners
       WHERE invite_token = $1 AND invite_accepted_at IS NULL`,
      [token]
    );
    if (row.rows.length === 0) return res.status(404).json({ error: 'Invalid or already used invite link' });

    const partner = row.rows[0];
    const hash = await bcrypt.hash(password, 12);
    await pool.query(
      `UPDATE franchise_partners SET password_hash=$1, is_active=true, invite_accepted_at=now(), invite_token=NULL WHERE id=$2`,
      [hash, partner.id]
    );

    // ── Auto-create the onboarding project with the full checklist ──────────
    const existing = await pool.query(
      `SELECT id FROM franchise_projects WHERE franchise_partner_id = $1 AND deleted_at IS NULL`,
      [partner.id]
    );
    if (existing.rows.length === 0) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        const proj = await client.query(
          `INSERT INTO franchise_projects
             (franchise_id, franchise_partner_id, name, description, city, status, priority)
           VALUES ($1,$2,$3,$4,$5,'active','high')
           RETURNING id`,
          [partner.franchise_id, partner.id,
           `Franchise Onboarding - ${partner.company_name || partner.name}`,
           'Auto-created on partner account activation. Contains the standard Silver Oak Juniors onboarding checklist.',
           partner.city || null]
        );
        const projectId = proj.rows[0].id;

        const templates = await client.query(
          `SELECT * FROM franchise_checklist_templates
           WHERE franchise_id IS NULL OR franchise_id = $1
           ORDER BY sort_category, sort_order`,
          [partner.franchise_id]
        );

        for (const t of templates.rows) {
          await client.query(
            `INSERT INTO franchise_checklist_items
               (project_id, template_item_id, category, title, description, owner, is_required, sort_order, assigned_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8, now())`,
            [projectId, t.id, t.category, t.title, t.description, t.owner, t.is_required, t.sort_order]
          );
        }

        await client.query(
          `INSERT INTO franchise_project_activity
             (project_id, actor_partner_id, action, entity_type, entity_id, details)
           VALUES ($1,$2,'PROJECT_AUTO_CREATED','project',$1,$3)`,
          [projectId, partner.id, JSON.stringify({ items: templates.rows.length })]
        );

        await client.query('COMMIT');
        console.log(`[partner activation] Auto-created onboarding project ${projectId} with ${templates.rows.length} checklist items for ${partner.email}`);
      } catch (err) {
        await client.query('ROLLBACK');
        console.error('[partner activation] project creation failed:', err);
      } finally {
        client.release();
      }
    }

    return res.json({ success: true, message: 'Account activated. You can now log in.' });
  } catch (err) { console.error('[partner accept-invite]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── Partner login ─────────────────────────────────────────────────────────────
router.post('/partners/login', loginThrottle, async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'email and password required' });

    const row = await pool.query(
      `SELECT id, franchise_id, name, email, password_hash, is_active
       FROM franchise_partners
       WHERE email = $1 OR official_email = $1`,
      [email.trim().toLowerCase()]
    );
    if (row.rows.length === 0 || !row.rows[0].is_active) {
      return res.status(401).json({ error: 'Invalid credentials or account not activated' });
    }
    const valid = await bcrypt.compare(password, row.rows[0].password_hash);
    if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

    const { signToken } = await import('../../lib/jwt');
    const token = signToken({
      user_id: row.rows[0].id,
      id: row.rows[0].id,
      role: 'partner',
      franchise_id: row.rows[0].franchise_id,
      partner_id: row.rows[0].id,
      name: row.rows[0].name,
      email: row.rows[0].email,
    } as any);
    return res.json({ token, name: row.rows[0].name, email: row.rows[0].email, role: 'partner' });
  } catch (err) { console.error('[partner login]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── Vendor accept-invite ──────────────────────────────────────────────────────
// Works for first-time activation AND for password changes: whenever the
// franchise admin sends a link, a fresh invite_token is set and the vendor
// can set a new password here (whether or not they activated before).
router.post('/vendors/accept-invite', async (req: Request, res: Response) => {
  try {
    const { token, password } = req.body;
    if (!token || !password) return res.status(400).json({ error: 'token and password are required' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });

    const row = await pool.query(
      `SELECT id, name, email, invite_accepted_at FROM franchise_vendors
       WHERE invite_token = $1`,
      [token]
    );
    if (row.rows.length === 0) return res.status(404).json({ error: 'Invalid or already used invite link' });

    const wasActive = !!row.rows[0].invite_accepted_at;
    const hash = await bcrypt.hash(password, 12);
    await pool.query(
      `UPDATE franchise_vendors
       SET password_hash=$1, is_active=true,
           invite_accepted_at=COALESCE(invite_accepted_at, now()), invite_token=NULL
       WHERE id=$2`,
      [hash, row.rows[0].id]
    );
    return res.json({
      success: true,
      message: wasActive ? 'Password updated. You can now log in with your new password.' : 'Account activated. You can now log in.',
    });
  } catch (err) { console.error('[vendor accept-invite]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── Vendor login ──────────────────────────────────────────────────────────────
router.post('/vendors/login', loginThrottle, async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'email and password required' });

    const row = await pool.query(
      `SELECT id, franchise_id, name, email, password_hash, is_active, company_name, category, last_login_at
       FROM franchise_vendors WHERE email=$1`,
      [email.trim().toLowerCase()]
    );
    if (row.rows.length === 0 || !row.rows[0].is_active) {
      return res.status(401).json({ error: 'Invalid credentials or account not activated' });
    }
    const valid = await bcrypt.compare(password, row.rows[0].password_hash);
    if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

    const previousLogin = row.rows[0].last_login_at || null;

    // Record this login time (non-blocking)
    pool.query(`UPDATE franchise_vendors SET last_login_at=now() WHERE id=$1`, [row.rows[0].id]).catch(() => {});

    const { signToken } = await import('../../lib/jwt');
    const token = signToken({
      user_id: row.rows[0].id,
      id: row.rows[0].id,
      role: 'vendor',
      franchise_id: row.rows[0].franchise_id,
      vendor_id: row.rows[0].id,
      name: row.rows[0].name,
      email: row.rows[0].email,
    } as any);
    return res.json({
      token,
      name: row.rows[0].name,
      email: row.rows[0].email,
      company_name: row.rows[0].company_name,
      category: row.rows[0].category,
      role: 'vendor',
      last_login_at: previousLogin,
    });
  } catch (err) { console.error('[vendor login]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

export default router;
