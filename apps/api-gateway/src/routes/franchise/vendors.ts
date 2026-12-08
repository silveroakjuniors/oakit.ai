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
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { sendVendorInvite, renderVendorInvite, sendVendorDocument, sendMail } from '../../lib/mailer';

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

// ── POST /vendors/:id/reset-password — franchise admin resets vendor password ─
// Without a new_password, resets to the default 'Oakit@123'.
router.post('/vendors/:id/reset-password', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });

    const DEFAULT_PASSWORD = 'Oakit@123';
    const new_password = req.body?.new_password || DEFAULT_PASSWORD;
    if (new_password.length < 8)
      return res.status(400).json({ error: 'Password must be at least 8 characters' });

    const row = await pool.query(
      `SELECT id, name, email FROM franchise_vendors WHERE id=$1 AND franchise_id=$2`,
      [req.params.id, franchiseId]
    );
    if (row.rows.length === 0) return res.status(404).json({ error: 'Vendor not found' });

    const hash = await bcrypt.hash(new_password, 12);
    await pool.query(
      `UPDATE franchise_vendors SET password_hash=$1, invite_token=NULL, updated_at=now() WHERE id=$2`,
      [hash, req.params.id]
    );

    const isDefault = new_password === DEFAULT_PASSWORD;
    return res.json({
      success: true,
      message: isDefault
        ? `Password for ${row.rows[0].name} has been reset to the default (Oakit@123)`
        : `Password updated for ${row.rows[0].name}`,
      default_password: isDefault ? DEFAULT_PASSWORD : undefined,
    });
  } catch (err) {
    console.error('[vendors reset-password]', err);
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
// Always allowed: for a pending vendor it is an activation invite, for an
// active vendor it is a set-new-password link. The token also works for
// vendors who already activated (see publicAuth accept-invite).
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

    const alreadyActive = !!row.rows[0].invite_accepted_at;

    const inviteToken = crypto.randomBytes(32).toString('hex');
    const FRONTEND_URL = process.env.FRONTEND_URL || 'https://oakit.silveroakjuniors.in';
    const inviteUrl = `${FRONTEND_URL}/vendor/accept-invite?token=${inviteToken}`;

    await pool.query(
      `UPDATE franchise_vendors SET invite_token=$1, invite_sent_at=now() WHERE id=$2`,
      [inviteToken, req.params.id]
    );

    const rendered = renderVendorInvite({
      vendorName: row.rows[0].name,
      companyName: row.rows[0].company_name,
      inviteUrl,
      vendorCategory: row.rows[0].category,
      isPasswordReset: alreadyActive,
    });

    return res.json({
      success: true,
      invite_url: inviteUrl,
      sent_to: row.rows[0].email,
      mode: alreadyActive ? 'password_reset' : 'invite',
      ...rendered,
    });
  } catch (err) {
    console.error('[vendors resend-invite]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── POST /vendors/:id/pw-link-preview — stage the link, return email preview ──
// Creates and stores a fresh token but does NOT send. The UI shows the branded
// preview; pw-link-send then emails it.
router.post('/vendors/:id/pw-link-preview', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });

    const row = await pool.query(
      `SELECT id, name, email, company_name, category, invite_accepted_at
       FROM franchise_vendors WHERE id=$1 AND franchise_id=$2`,
      [req.params.id, franchiseId]
    );
    if (row.rows.length === 0) return res.status(404).json({ error: 'Vendor not found' });

    const alreadyActive = !!row.rows[0].invite_accepted_at;
    const inviteToken = crypto.randomBytes(32).toString('hex');
    const FRONTEND_URL = process.env.FRONTEND_URL || 'https://oakit.silveroakjuniors.in';
    const inviteUrl = `${FRONTEND_URL}/vendor/accept-invite?token=${inviteToken}`;

    // Stage the token (single-use; overwritten if preview is re-run)
    await pool.query(
      `UPDATE franchise_vendors SET invite_token=$1, invite_sent_at=now() WHERE id=$2`,
      [inviteToken, req.params.id]
    );

    const rendered = renderVendorInvite({
      vendorName: row.rows[0].name,
      companyName: row.rows[0].company_name,
      inviteUrl,
      vendorCategory: row.rows[0].category,
      isPasswordReset: alreadyActive,
    });

    return res.json({
      to: row.rows[0].email,
      mode: alreadyActive ? 'password_reset' : 'invite',
      ...rendered,
    });
  } catch (err) {
    console.error('[vendors pw-link-preview]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── POST /vendors/:id/pw-link-send — send the staged link email ────────────────
router.post('/vendors/:id/pw-link-send', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });

    const row = await pool.query(
      `SELECT id, name, email, company_name, category, invite_token, invite_accepted_at
       FROM franchise_vendors WHERE id=$1 AND franchise_id=$2`,
      [req.params.id, franchiseId]
    );
    if (row.rows.length === 0) return res.status(404).json({ error: 'Vendor not found' });
    const v = row.rows[0];
    if (!v.invite_token) return res.status(400).json({ error: 'No staged link - generate a preview first' });

    const FRONTEND_URL = process.env.FRONTEND_URL || 'https://oakit.silveroakjuniors.in';
    const inviteUrl = `${FRONTEND_URL}/vendor/accept-invite?token=${v.invite_token}`;

    const rendered = renderVendorInvite({
      vendorName: v.name,
      companyName: v.company_name,
      inviteUrl,
      vendorCategory: v.category,
      isPasswordReset: !!v.invite_accepted_at,
    });

    // Edited subject is allowed; body always uses the branded template
    sendMail({
      to: v.email,
      subject: (req.body?.subject as string) || rendered.subject,
      html: rendered.html,
    }).catch(() => {});

    return res.json({ success: true, sent_to: v.email });
  } catch (err) {
    console.error('[vendors pw-link-send]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── GET /vendors/:id/agreements — agreements for a vendor ──────────────────────
router.get('/vendors/:id/agreements', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });

    const vendor = await pool.query(
      `SELECT id FROM franchise_vendors WHERE id=$1 AND franchise_id=$2`,
      [req.params.id, franchiseId]
    );
    if (vendor.rows.length === 0) return res.status(404).json({ error: 'Vendor not found' });

    const r = await pool.query(
      `SELECT a.id, a.vendor_id, a.project_id, a.file_name, a.mime_type, a.file_size_bytes,
              a.uploaded_at, a.signed_at, a.signed_by_name, a.notes, a.created_at,
              fp.name AS project_name
       FROM franchise_vendor_agreements a
       LEFT JOIN franchise_projects fp ON fp.id = a.project_id
       WHERE a.vendor_id = $1
       ORDER BY a.created_at DESC`,
      [req.params.id]
    );
    return res.json(r.rows);
  } catch (err) {
    console.error('[vendors/:id/agreements GET]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── POST /vendors/:id/agreements/:agId/sign — franchise admin digitally signs ──
router.post('/vendors/:id/agreements/:agId/sign', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });

    const ag = await pool.query(
      `SELECT a.id FROM franchise_vendor_agreements a
       JOIN franchise_vendors v ON v.id = a.vendor_id
       WHERE a.id = $1 AND a.vendor_id = $2 AND v.franchise_id = $3`,
      [req.params.agId, req.params.id, franchiseId]
    );
    if (ag.rows.length === 0) return res.status(404).json({ error: 'Agreement not found' });

    const user = await pool.query(`SELECT name FROM users WHERE id=$1`, [req.user!.id]);
    const signedByName = user.rows[0]?.name || 'Franchise Admin';

    const r = await pool.query(
      `UPDATE franchise_vendor_agreements
       SET signed_by_user_id = $1, signed_at = now(), signed_by_name = $2, updated_at = now()
       WHERE id = $3
       RETURNING id, vendor_id, project_id, file_name, signed_at, signed_by_name`,
      [req.user!.id, signedByName, req.params.agId]
    );

    // Activity log against the linked project, if any
    if (r.rows[0]?.project_id) {
      pool.query(
        `INSERT INTO franchise_project_activity (project_id, action, entity_type, entity_id, details)
         VALUES ($1,'AGREEMENT_SIGNED','agreement',$2,$3)`,
        [r.rows[0].project_id, r.rows[0].id, JSON.stringify({ signed_by: signedByName })]
      ).catch(() => {});
    }

    return res.json(r.rows[0]);
  } catch (err) {
    console.error('[vendors/:id/agreements/sign POST]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
