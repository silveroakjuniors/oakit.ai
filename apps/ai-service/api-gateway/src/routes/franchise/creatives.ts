/**
 * Franchisor creative request management
 *
 * GET   /api/v1/franchise/creatives                 — all creative requests across projects
 * GET   /api/v1/franchise/creatives/:id             — single request detail
 * PATCH /api/v1/franchise/creatives/:id             — update status / notes
 * POST  /api/v1/franchise/creatives/:id/deliver     — upload the delivered creative file
 */

import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify, forceResetGuard, franchiseScope } from '../../middleware/auth';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { getFranchiseDrive, ensureSubfolder, uploadToFranchiseDrive } from '../../lib/franchiseDrive';

const router = Router();
router.use(jwtVerify, forceResetGuard, franchiseScope);

function getFranchiseId(req: Request): string | null {
  if ((req.user as any)?.role === 'super_admin') return (req.query.franchise_id as string) || null;
  return (req.user as any)?.franchise_id || null;
}

const UPLOAD_DIR = path.join(process.env.UPLOAD_DIR || './uploads', 'creatives');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const upload = multer({
  dest: UPLOAD_DIR,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB for creatives
  fileFilter: (_req, file, cb) => {
    const allowed = ['application/pdf','image/jpeg','image/png','image/webp','image/gif',
      'application/zip','application/x-zip-compressed'];
    cb(null, allowed.includes(file.mimetype) || file.mimetype.startsWith('image/'));
  },
});

const VALID_STATUSES = ['requested','acknowledged','in_progress','review','delivered','revision_needed','closed'];

// ── GET /creatives ─────────────────────────────────────────────────────────────
router.get('/creatives', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });
    const { status } = req.query;

    const r = await pool.query(
      `SELECT cr.*, fp.name AS project_name, fp2.name AS partner_name, fp2.official_email AS partner_email
       FROM franchise_creative_requests cr
       JOIN franchise_projects fp ON fp.id = cr.project_id
       LEFT JOIN franchise_partners fp2 ON fp2.id = cr.partner_id
       WHERE cr.franchise_id = $1
         ${status ? `AND cr.status = '${status}'` : ''}
       ORDER BY cr.requested_at DESC`,
      [franchiseId]
    );
    return res.json(r.rows);
  } catch (err) { console.error('[franchise/creatives GET]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── GET /creatives/:id ─────────────────────────────────────────────────────────
router.get('/creatives/:id', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });

    const r = await pool.query(
      `SELECT cr.*, fp.name AS project_name, fp2.name AS partner_name,
              COALESCE(
                (SELECT json_agg(json_build_object(
                   'id', d.id, 'file_name', d.file_name, 'mime_type', d.mime_type,
                   'created_at', d.created_at
                 )) FROM franchise_project_documents d
                 WHERE d.creative_request_id = cr.id AND d.deleted_at IS NULL
                ), '[]'::json
              ) AS delivered_files
       FROM franchise_creative_requests cr
       JOIN franchise_projects fp ON fp.id = cr.project_id
       LEFT JOIN franchise_partners fp2 ON fp2.id = cr.partner_id
       WHERE cr.id = $1 AND cr.franchise_id = $2`,
      [req.params.id, franchiseId]
    );
    if (r.rows.length === 0) return res.status(404).json({ error: 'Request not found' });
    return res.json(r.rows[0]);
  } catch (err) { console.error('[franchise/creatives/:id GET]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── PATCH /creatives/:id — update status / notes ──────────────────────────────
router.patch('/creatives/:id', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });

    const { status, franchisor_notes } = req.body;
    if (status && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const extra: string[] = [];
    if (status === 'acknowledged') extra.push(`acknowledged_at = COALESCE(acknowledged_at, now())`);
    if (status === 'delivered')    extra.push(`delivered_at = COALESCE(delivered_at, now())`);

    const result = await pool.query(
      `UPDATE franchise_creative_requests
       SET status          = COALESCE($1, status),
           franchisor_notes = COALESCE($2, franchisor_notes),
           updated_at      = now()
           ${extra.length ? ',' + extra.join(',') : ''}
       WHERE id = $3 AND franchise_id = $4
       RETURNING id, status, franchisor_notes, acknowledged_at, delivered_at`,
      [status || null, franchisor_notes || null, req.params.id, franchiseId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Request not found' });
    return res.json(result.rows[0]);
  } catch (err) { console.error('[franchise/creatives PATCH]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── POST /creatives/:id/deliver — upload the finished creative ─────────────────
router.post('/creatives/:id/deliver', upload.single('file'), async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });

    const file = (req as any).file;
    if (!file) return res.status(400).json({ error: 'No file uploaded' });

    const cr = await pool.query(
      `SELECT cr.id, cr.project_id, cr.creative_type, cr.title, fp.drive_folder_id, fp.franchise_id
       FROM franchise_creative_requests cr
       JOIN franchise_projects fp ON fp.id = cr.project_id
       WHERE cr.id = $1 AND cr.franchise_id = $2`,
      [req.params.id, franchiseId]
    );
    if (cr.rows.length === 0) {
      fs.unlink(file.path, () => {});
      return res.status(404).json({ error: 'Request not found' });
    }
    const req_data = cr.rows[0];

    let driveFileId: string | null = null;
    let webViewLink: string | null = null;

    const drive = await getFranchiseDrive(franchiseId);
    if (drive && req_data.drive_folder_id) {
      const subfolderId = await ensureSubfolder(drive, req_data.drive_folder_id, 'Creatives');
      if (subfolderId) {
        const buffer = fs.readFileSync(file.path);
        const up = await uploadToFranchiseDrive(drive, subfolderId, file.originalname, file.mimetype, buffer);
        if (up) { driveFileId = up.driveFileId; webViewLink = up.webViewLink; }
      }
    }

    const relPath = path.relative(process.env.UPLOAD_DIR || './uploads', file.path);

    const doc = await pool.query(
      `INSERT INTO franchise_project_documents
         (project_id, creative_request_id, drive_file_id, file_name, mime_type,
          file_size_bytes, category, document_kind, uploaded_by_user_id, notes)
       VALUES ($1,$2,$3,$4,$5,$6,'creative','creative',$7,$8)
       RETURNING id, file_name, created_at`,
      [req_data.project_id, req.params.id, driveFileId || relPath,
       file.originalname, file.mimetype, file.size,
       req.user!.id, `Delivered creative: ${req_data.title}`]
    );

    // Auto-mark as delivered
    await pool.query(
      `UPDATE franchise_creative_requests
       SET status = 'delivered', delivered_at = COALESCE(delivered_at, now()), updated_at = now()
       WHERE id = $1`,
      [req.params.id]
    );

    pool.query(
      `INSERT INTO franchise_project_activity
         (project_id, actor_user_id, action, entity_type, entity_id, details)
       VALUES ($1,$2,'CREATIVE_DELIVERED','creative_request',$3,$4)`,
      [req_data.project_id, req.user!.id, req.params.id,
       JSON.stringify({ file: file.originalname, drive: !!driveFileId })]
    ).catch(() => {});

    return res.status(201).json({ ...doc.rows[0], drive_link: webViewLink });
  } catch (err: any) {
    if ((req as any).file) fs.unlink((req as any).file.path, () => {});
    console.error('[franchise/creatives deliver POST]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
