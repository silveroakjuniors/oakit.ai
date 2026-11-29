/**
 * Franchise Vendor Management
 * PUBLIC:
 *   POST /api/v1/franchise/vendors/accept-invite  — vendor sets password
 *   POST /api/v1/franchise/vendors/login          — vendor login
 * PROTECTED (franchise_admin / super_admin):
 *   GET  /api/v1/franchise/vendors                — list vendors
 *   POST /api/v1/franchise/vendors                — invite vendor (sends email)
 *   GET  /api/v1/franchise/vendors/:id            — vendor detail
 *   PATCH /api/v1/franchise/vendors/:id           — update vendor
 */

import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify, forceResetGuard, franchiseScope } from '../../middleware/auth';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { sendVendorInvite } from '../../lib/mailer';

const router = Router();

function getFranchiseId(req: Request): string | null {
  if ((req.user as any)?.role === 'super_admin') return (req.query.franchise_id as string) || null;
  return (req.user as any)?.franchise_id || null;
}

// ── PUBLIC: vendor accept-invite ──────────────────────────────────────────────
router.post('/vendors/accept-invite', async (req: Request, res: Response) => {
  try {
    const { token, password } = req.body;
    if (!token || !password) return res.status(400).json({ error: 'token and password are required' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });

    const row = await pool.query(
      `SELECT id, franchise_id, name, email FROM franchise_vendors
       WHERE invite_token = $1 AND invite_accepted_at IS NULL`,
      [token]
    );
    if (row.rows.length === 0) return res.status(404).json({ error: 'Invalid or already used invite link' });

    const hash = await bcrypt.hash(password, 12);
    await pool.query(
      `UPDATE franchise_vendors
       SET password_hash=$1, is_active=true, invite_accepted_at=now(), invite_token=NULL
       WHERE id=$2`,
      [hash, row.rows[0].id]
    );
    return res.json({ success: true, message: 'Account activated. You can now log in.' });
  } catch (err) {
    console.error('[vendor accept-invite]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── PUBLIC: vendor login ──────────────────────────────────────────────────────
router.post('/vendors/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'email and password required' });

    const row = await pool.query(
      `SELECT id, franchise_id, name, email, password_hash, is_active, category, company_name
       FROM franchise_vendors WHERE email=$1`,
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
    });
  } catch (err) {
    console.error('[vendor login]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── All routes below require franchise_admin or super_admin JWT ───────────────
router.use(jwtVerify, forceResetGuard, franchiseScope);

// ── GET /vendors ──────────────────────────────────────────────────────────────
router.get('/vendors', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });

    const result = await pool.query(
      `SELECT id, name, company_name, email, mobile, category, is_active,
              invite_sent_at, invite_accepted_at, notes, created_at
       FROM franchise_vendors
       WHERE franchise_id=$1
       ORDER BY created_at DESC`,
      [franchiseId]
    );
    return res.json(result.rows);
  } catch (err) {
    console.error('[vendors GET]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── POST /vendors — invite a vendor (sends email) ─────────────────────────────
router.post('/vendors', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });

    const { name, company_name, email, mobile, category, notes } = req.body;
    if (!name?.trim())         return res.status(400).json({ error: 'name is required' });
    if (!company_name?.trim()) return res.status(400).json({ error: 'company_name is required' });
    if (!email?.trim())        return res.status(400).json({ error: 'email is required' });

    const inviteToken = crypto.randomBytes(32).toString('hex');
    const FRONTEND_URL = process.env.FRONTEND_URL || 'https://oakit.silveroakjuniors.in';
    const inviteUrl = `${FRONTEND_URL}/vendor/accept-invite?token=${inviteToken}`;

    const result = await pool.query(
      `INSERT INTO franchise_vendors
         (franchise_id, name, company_name, email, mobile, category, notes,
          invite_token, invite_sent_at, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now(),$9)
       RETURNING id, name, company_name, email, category`,
      [franchiseId, name.trim(), company_name.trim(), email.trim().toLowerCase(),
       mobile || null, category || 'other', notes || null, inviteToken, req.user!.id]
    );

    const vendor = result.rows[0];

    // Fire-and-forget invite email to vendor's own address
    sendVendorInvite({
      toEmail: vendor.email,
      vendorName: name.trim(),
      companyName: company_name.trim(),
      inviteUrl,
      vendorCategory: category,
    }).catch(() => {});

    return res.status(201).json({ ...vendor, invite_url: inviteUrl });
  } catch (err: any) {
    if (err?.code === '23505') return res.status(409).json({ error: 'A vendor with this email already exists' });
    console.error('[vendors POST]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── GET /vendors/:id ──────────────────────────────────────────────────────────
router.get('/vendors/:id', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });

    const result = await pool.query(
      `SELECT v.*,
              fp.id AS project_id, fp.name AS project_name, fp.status AS project_status
       FROM franchise_vendors v
       LEFT JOIN franchise_projects fp
         ON fp.franchise_vendor_id = v.id AND fp.deleted_at IS NULL
       WHERE v.id=$1 AND v.franchise_id=$2`,
      [req.params.id, franchiseId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Vendor not found' });
    return res.json(result.rows[0]);
  } catch (err) {
    console.error('[vendors/:id GET]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── PATCH /vendors/:id ────────────────────────────────────────────────────────
router.patch('/vendors/:id', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });

    const { name, company_name, mobile, category, notes, is_active } = req.body;
    const result = await pool.query(
      `UPDATE franchise_vendors SET
         name         = COALESCE($1, name),
         company_name = COALESCE($2, company_name),
         mobile       = COALESCE($3, mobile),
         category     = COALESCE($4, category),
         notes        = COALESCE($5, notes),
         is_active    = COALESCE($6, is_active),
         updated_at   = now()
       WHERE id=$7 AND franchise_id=$8
       RETURNING id, name, company_name, email, category, is_active`,
      [name ?? null, company_name ?? null, mobile ?? null, category ?? null,
       notes ?? null, is_active !== undefined ? is_active : null,
       req.params.id, franchiseId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Vendor not found' });
    return res.json(result.rows[0]);
  } catch (err) {
    console.error('[vendors PATCH]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
