/**
 * Franchise Vendor Management (all routes JWT-protected)
 * Public vendor auth routes (accept-invite, login) live in ./publicAuth.ts
 *
 *   GET  /api/v1/franchise/vendors        — list vendors
 *   POST /api/v1/franchise/vendors        — invite vendor (sends email)
 *   GET  /api/v1/franchise/vendors/:id    — vendor detail
 *   PATCH /api/v1/franchise/vendors/:id   — update vendor
 */

import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify, forceResetGuard, franchiseScope } from '../../middleware/auth';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { sendVendorInvite } from '../../lib/mailer';

const router = Router();
router.use(jwtVerify, forceResetGuard, franchiseScope);

function getFranchiseId(req: Request): string | null {
  if ((req.user as any)?.role === 'super_admin') return (req.query.franchise_id as string) || null;
  return (req.user as any)?.franchise_id || null;
}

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

// ── DELETE /vendors/:id ───────────────────────────────────────────────────────
router.delete('/vendors/:id', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });

    const vendor = await pool.query(
      `SELECT id FROM franchise_vendors WHERE id=$1 AND franchise_id=$2`,
      [req.params.id, franchiseId]
    );
    if (vendor.rows.length === 0) return res.status(404).json({ error: 'Vendor not found' });

    const projects = await pool.query(
      `SELECT name FROM franchise_projects WHERE franchise_vendor_id=$1 AND deleted_at IS NULL`,
      [req.params.id]
    );
    if (projects.rows.length > 0) {
      const names = projects.rows.map((r: any) => r.name).join(', ');
      return res.status(409).json({ error: `Vendor is assigned to project(s): ${names}. Remove the assignment first.` });
    }

    await pool.query(`DELETE FROM franchise_vendors WHERE id=$1`, [req.params.id]);
    return res.json({ success: true });
  } catch (err) {
    console.error('[vendors DELETE]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── POST /vendors/:id/resend-invite ───────────────────────────────────────────
router.post('/vendors/:id/resend-invite', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });

    const row = await pool.query(
      `SELECT id, name, email, company_name, category, invite_accepted_at
       FROM franchise_vendors WHERE id=$1 AND franchise_id=$2`,
      [req.params.id, franchiseId]
    );
    if (row.rows.length === 0) return res.status(404).json({ error: 'Vendor not found' });
    if (row.rows[0].invite_accepted_at) {
      return res.status(400).json({ error: 'This vendor has already activated their account' });
    }

    const inviteToken = crypto.randomBytes(32).toString('hex');
    const FRONTEND_URL = process.env.FRONTEND_URL || 'https://oakit.silveroakjuniors.in';
    const inviteUrl = `${FRONTEND_URL}/vendor/accept-invite?token=${inviteToken}`;

    await pool.query(
      `UPDATE franchise_vendors SET invite_token=$1, invite_sent_at=now() WHERE id=$2`,
      [inviteToken, req.params.id]
    );

    sendVendorInvite({
      toEmail: row.rows[0].email,
      vendorName: row.rows[0].name,
      companyName: row.rows[0].company_name,
      inviteUrl,
      vendorCategory: row.rows[0].category,
    }).catch(() => {});

    return res.json({ success: true, invite_url: inviteUrl, sent_to: row.rows[0].email });
  } catch (err) {
    console.error('[vendors resend-invite]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
