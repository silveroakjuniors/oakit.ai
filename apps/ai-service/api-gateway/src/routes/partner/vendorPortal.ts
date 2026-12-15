/**
 * Vendor Portal routes — authenticated with vendor JWT (role = 'vendor')
 *
 * GET    /api/v1/vendor/projects          — vendor's assigned projects
 * GET    /api/v1/vendor/projects/:id      — project detail + vendor's checklist items
 * PATCH  /api/v1/vendor/checklist/:itemId — update task status
 * GET    /api/v1/vendor/documents/:projectId — list vendor's uploaded documents
 * POST   /api/v1/vendor/documents/:projectId — upload a document (receipt, contract, invoice)
 * DELETE /api/v1/vendor/documents/:docId  — delete own unapproved document
 */

import { Router, Request, Response } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { pool } from '../../lib/db';
import { jwtVerify } from '../../middleware/auth';
import { sendDocumentSubmitted } from '../../lib/mailer';
import { getFranchiseDrive, ensureProjectDocFolder, ensureSubfolder, uploadToFranchiseDrive } from '../../lib/franchiseDrive';

/** Upload a vendor doc to the franchise's Google Drive.
 *  Folder structure: <franchise root> / Vendor_<vendorName> / <projectName> / Documents
 *  Falls back to local relative path when Drive is not configured.
 *  Returns { storedPath, webViewLink }
 */
async function uploadVendorDocToDrive(opts: {
  franchiseId: string;
  vendorName: string;
  projectName: string;
  localPath: string;
  fileName: string;
  mimeType: string;
}): Promise<{ storedPath: string; webViewLink: string | null }> {
  const drive = await getFranchiseDrive(opts.franchiseId);
  if (drive) {
    try {
      const vendorFolder = `Vendor_${opts.vendorName.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
      const projectFolderId = await ensureProjectDocFolder(drive, vendorFolder, opts.projectName);
      if (projectFolderId) {
        const docsFolderId = await ensureSubfolder(drive, projectFolderId, 'Documents');
        const buffer = fs.readFileSync(opts.localPath);
        const up = await uploadToFranchiseDrive(drive, docsFolderId, opts.fileName, opts.mimeType, buffer);
        fs.unlink(opts.localPath, () => {});
        if (up) {
          return { storedPath: `gdrive:${up.driveFileId}`, webViewLink: up.webViewLink };
        }
      }
    } catch (err) {
      console.error('[vendorPortal] Drive upload failed, falling back to local:', (err as any).message);
    }
  }
  // Fallback: local path
  const relPath = path.relative(process.env.UPLOAD_DIR || './uploads', opts.localPath);
  return { storedPath: relPath, webViewLink: null };
}

/** Derive a view URL from whatever was stored in drive_file_id */
function getVendorDocUrl(driveFileId: string): string | null {
  if (!driveFileId) return null;
  // Google Drive file ID stored with gdrive: prefix
  if (driveFileId.startsWith('gdrive:')) {
    const fileId = driveFileId.replace('gdrive:', '');
    return `https://drive.google.com/file/d/${fileId}/view`;
  }
  // Legacy: full https URL stored directly (old Supabase path)
  if (driveFileId.startsWith('http')) return driveFileId;
  // Local path — file gone on redeploy
  return null;
}

const router = Router();

// Vendor-only guard
router.use(jwtVerify, (req: any, res: Response, next: any) => {
  if (req.user?.role !== 'vendor' || !req.user?.vendor_id) {
    return res.status(403).json({ error: 'Vendor access required' });
  }
  next();
});

function getVendorId(req: Request): string {
  return (req.user as any).vendor_id;
}

// ── Multer — local upload for vendor docs ─────────────────────────────────────
const UPLOAD_DIR = path.join(process.env.UPLOAD_DIR || './uploads', 'vendor-docs');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const ALLOWED_TYPES = [
  'application/pdf',
  'image/jpeg', 'image/png', 'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

const upload = multer({
  dest: UPLOAD_DIR,
  limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_TYPES.includes(file.mimetype)) cb(null, true);
    else cb(new Error('File type not allowed. Permitted: PDF, JPG, PNG, Word, Excel'));
  },
});

// ── GET /projects ──────────────────────────────────────────────────────────────
router.get('/projects', async (req: Request, res: Response) => {
  try {
    const vendorId = getVendorId(req);
    const result = await pool.query(
      `SELECT fp.id, fp.name, fp.city, fp.status, fp.priority,
              fp.expected_launch_date, fp.start_date,
              (SELECT COUNT(*)::int FROM franchise_checklist_items fci WHERE fci.project_id = fp.id AND fci.assigned_to_vendor = true) AS total_tasks,
              (SELECT COUNT(*)::int FROM franchise_checklist_items fci WHERE fci.project_id = fp.id AND fci.assigned_to_vendor = true AND fci.status = 'completed') AS completed_tasks
       FROM franchise_projects fp
       WHERE fp.franchise_vendor_id = $1 AND fp.deleted_at IS NULL
       ORDER BY fp.created_at DESC`,
      [vendorId]
    );
    return res.json(result.rows);
  } catch (err) { console.error('[vendor/projects]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── GET /notifications — activity feed for the vendor's projects ───────────────
// Everything that happened on the vendor's project(s), from either side
// (franchise admin actions, vendor uploads, completions, sign-offs...).
router.get('/notifications', async (req: Request, res: Response) => {
  try {
    const vendorId = getVendorId(req);
    const r = await pool.query(
      `SELECT a.id, a.project_id, a.action, a.entity_type, a.entity_id,
              a.details, a.created_at, fp.name AS project_name,
              u.name AS actor_user_name, v2.name AS actor_vendor_name
       FROM franchise_project_activity a
       JOIN franchise_projects fp ON fp.id = a.project_id AND fp.franchise_vendor_id = $1
       LEFT JOIN users u ON u.id = a.actor_user_id
       LEFT JOIN franchise_vendors v2 ON v2.id = a.actor_vendor_id
       WHERE fp.deleted_at IS NULL
       ORDER BY a.created_at DESC
       LIMIT 30`,
      [vendorId]
    );
    return res.json(r.rows);
  } catch (err) {
    console.error('[vendor/notifications]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── GET /projects/:id ──────────────────────────────────────────────────────────
router.get('/projects/:id', async (req: Request, res: Response) => {
  try {
    const vendorId = getVendorId(req);
    const proj = await pool.query(
      `SELECT fp.id, fp.name, fp.city, fp.status, fp.priority, fp.expected_launch_date, fp.start_date
       FROM franchise_projects fp
       WHERE fp.id = $1 AND fp.franchise_vendor_id = $2 AND fp.deleted_at IS NULL`,
      [req.params.id, vendorId]
    );
    if (proj.rows.length === 0) return res.status(404).json({ error: 'Project not found' });

    const items = await pool.query(
      `SELECT id, category, title, description, owner, is_required, status, assigned_to_vendor, due_date
       FROM franchise_checklist_items
       WHERE project_id = $1 AND assigned_to_vendor = true
       ORDER BY category, sort_order`,
      [req.params.id]
    );
    return res.json({ ...proj.rows[0], checklist: items.rows });
  } catch (err) { console.error('[vendor/projects/:id]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── PATCH /checklist/:itemId ───────────────────────────────────────────────────
router.patch('/checklist/:itemId', async (req: Request, res: Response) => {
  try {
    const vendorId = getVendorId(req);
    const { status, notes } = req.body;

    if (!status || !['pending','in_progress','completed','blocked','not_applicable'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const check = await pool.query(
      `SELECT fci.id, fci.project_id
       FROM franchise_checklist_items fci
       JOIN franchise_projects fp ON fp.id = fci.project_id
       WHERE fci.id = $1 AND fp.franchise_vendor_id = $2 AND fci.assigned_to_vendor = true AND fp.deleted_at IS NULL`,
      [req.params.itemId, vendorId]
    );
    if (check.rows.length === 0) return res.status(404).json({ error: 'Task not found' });

    const result = await pool.query(
      `UPDATE franchise_checklist_items
       SET status = $1,
           completed_at = CASE WHEN $1 = 'completed' THEN now() ELSE completed_at END,
           notes = COALESCE($2, notes),
           updated_at = now()
       WHERE id = $3 RETURNING id, status, notes`,
      [status, notes || null, req.params.itemId]
    );

    pool.query(
      `INSERT INTO franchise_project_activity (project_id, actor_vendor_id, action, entity_type, entity_id, details)
       VALUES ($1,$2,'TASK_STATUS_UPDATED','checklist_item',$3,$4)`,
      [check.rows[0].project_id, vendorId, req.params.itemId, JSON.stringify({ status })]
    ).catch(() => {});

    return res.json(result.rows[0]);
  } catch (err) { console.error('[vendor/checklist PATCH]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── GET /documents/:docId/download — redirect to Drive or serve local file ────
router.get('/documents/:docId/download', async (req: Request, res: Response) => {
  try {
    const vendorId = getVendorId(req);
    const doc = await pool.query(
      `SELECT d.id, d.file_name, d.mime_type, d.drive_file_id
       FROM franchise_project_documents d
       JOIN franchise_projects fp ON fp.id = d.project_id
       WHERE d.id = $1 AND fp.franchise_vendor_id = $2 AND d.deleted_at IS NULL`,
      [req.params.docId, vendorId]
    );
    if (doc.rows.length === 0) return res.status(404).json({ error: 'Document not found' });

    const stored: string = doc.rows[0].drive_file_id || '';

    // Google Drive — redirect to Drive view URL
    if (stored.startsWith('gdrive:')) {
      const fileId = stored.replace('gdrive:', '');
      return res.redirect(`https://drive.google.com/file/d/${fileId}/view`);
    }
    // Legacy full https URL (old Supabase path or direct Drive URL)
    if (stored.startsWith('http')) return res.redirect(stored);

    // Local disk fallback
    const UPLOAD_BASE = process.env.UPLOAD_DIR || './uploads';
    const filePath = path.join(UPLOAD_BASE, stored);
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'File not found on server' });
    res.setHeader('Content-Type', doc.rows[0].mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${doc.rows[0].file_name}"`);
    return res.sendFile(path.resolve(filePath));
  } catch (err) { console.error('[vendor/documents/download]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── GET /documents/:projectId ──────────────────────────────────────────────────
router.get('/documents/:projectId', async (req: Request, res: Response) => {
  try {
    const vendorId = getVendorId(req);
    // Confirm project belongs to this vendor
    const proj = await pool.query(
      `SELECT id FROM franchise_projects WHERE id=$1 AND franchise_vendor_id=$2 AND deleted_at IS NULL`,
      [req.params.projectId, vendorId]
    );
    if (proj.rows.length === 0) return res.status(404).json({ error: 'Project not found' });

    // Return ALL documents for this project (vendor's own + franchisor-shared)
    const docs = await pool.query(
      `SELECT d.id, d.file_name, d.mime_type, d.file_size_bytes, d.category,
              d.version, d.is_latest, d.notes, d.created_at, d.drive_file_id,
              fci.title AS checklist_item_title,
              CASE WHEN d.uploaded_by_vendor_id = $2 THEN 'vendor' ELSE 'franchisor' END AS uploaded_by
       FROM franchise_project_documents d
       LEFT JOIN franchise_checklist_items fci ON fci.id = d.checklist_item_id
       WHERE d.project_id = $1 AND d.deleted_at IS NULL
       ORDER BY d.created_at DESC`,
      [req.params.projectId, vendorId]
    );
    // Attach a view URL to each document
    const rows = docs.rows.map((d: any) => ({
      ...d,
      view_url: getVendorDocUrl(d.drive_file_id),
      drive_file_id: undefined, // don't expose storage path to client
    }));
    return res.json(rows);
  } catch (err) { console.error('[vendor/documents GET]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── POST /documents/:projectId — upload document ───────────────────────────────
router.post('/documents/:projectId', upload.single('file'), async (req: Request, res: Response) => {
  try {
    const vendorId = getVendorId(req);
    const file = (req as any).file;
    if (!file) return res.status(400).json({ error: 'No file uploaded' });

    // Confirm project belongs to vendor
    const proj = await pool.query(
      `SELECT fp.id, fp.name FROM franchise_projects fp WHERE fp.id=$1 AND fp.franchise_vendor_id=$2 AND fp.deleted_at IS NULL`,
      [req.params.projectId, vendorId]
    );
    if (proj.rows.length === 0) {
      fs.unlink(file.path, () => {});
      return res.status(404).json({ error: 'Project not found' });
    }

    const { category, notes, checklist_item_id } = req.body;

    // Upload to Google Drive (falls back to local path if Drive not configured)
    const vendorRow2 = await pool.query('SELECT name, franchise_id FROM franchise_vendors WHERE id=$1', [vendorId]);
    const vendorName = vendorRow2.rows[0]?.name || 'Vendor';
    const franchiseId = vendorRow2.rows[0]?.franchise_id || proj.rows[0]?.franchise_id;

    let storedPath: string;
    let webViewLink: string | null = null;
    try {
      const up = await uploadVendorDocToDrive({
        franchiseId,
        vendorName,
        projectName: proj.rows[0].name,
        localPath: file.path,
        fileName: file.originalname,
        mimeType: file.mimetype,
      });
      storedPath = up.storedPath;
      webViewLink = up.webViewLink;
    } catch (uploadErr: any) {
      fs.unlink(file.path, () => {});
      console.error('[vendor/documents upload]', uploadErr);
      return res.status(500).json({ error: `File upload failed: ${uploadErr.message}` });
    }

    const result = await pool.query(
      `INSERT INTO franchise_project_documents
         (project_id, checklist_item_id, file_name, mime_type, file_size_bytes, category,
          drive_file_id, uploaded_by_vendor_id, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING id, file_name, mime_type, file_size_bytes, category, created_at`,
      [req.params.projectId,
       checklist_item_id || null,
       file.originalname,
       file.mimetype,
       file.size,
       category || 'other',
       storedPath,
       vendorId,
       notes || null]
    );

    const doc = { ...result.rows[0], view_url: webViewLink || getVendorDocUrl(storedPath) };

    // Notify franchisor
    const FRONTEND_URL = process.env.FRONTEND_URL || 'https://oakit.silveroakjuniors.in';
    sendDocumentSubmitted({
      projectName: proj.rows[0].name,
      deliverableName: category || 'Document',
      submittedBy: vendorName,
      fileName: file.originalname,
      projectUrl: `${FRONTEND_URL}/franchise-admin/projects/${req.params.projectId}`,
    }).catch(() => {});

    // Activity log
    pool.query(
      `INSERT INTO franchise_project_activity (project_id, actor_vendor_id, action, entity_type, entity_id, details)
       VALUES ($1,$2,'DOCUMENT_UPLOADED','document',$3,$4)`,
      [req.params.projectId, vendorId, doc.id, JSON.stringify({ file_name: file.originalname })]
    ).catch(() => {});

    return res.status(201).json(doc);
  } catch (err: any) {
    if ((req as any).file) fs.unlink((req as any).file.path, () => {});
    console.error('[vendor/documents POST]', err);
    return res.status(500).json({ error: err.message || 'Upload failed' });
  }
});

// ── DELETE /documents/:docId ───────────────────────────────────────────────────
router.delete('/documents/:docId', async (req: Request, res: Response) => {
  try {
    const vendorId = getVendorId(req);
    const doc = await pool.query(
      `SELECT id, drive_file_id FROM franchise_project_documents
       WHERE id=$1 AND uploaded_by_vendor_id=$2 AND deleted_at IS NULL`,
      [req.params.docId, vendorId]
    );
    if (doc.rows.length === 0) return res.status(404).json({ error: 'Document not found' });

    // Soft delete
    await pool.query(`UPDATE franchise_project_documents SET deleted_at=now() WHERE id=$1`, [req.params.docId]);

    // Remove physical file if stored locally
    try {
      const filePath = path.join(process.env.UPLOAD_DIR || './uploads', doc.rows[0].drive_file_id);
      if (fs.existsSync(filePath)) fs.unlink(filePath, () => {});
    } catch { /* non-critical */ }

    return res.json({ success: true });
  } catch (err) { console.error('[vendor/documents DELETE]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── GET /checklist/:itemId/progress — progress comments for an item ──────────
router.get('/checklist/:itemId/progress', async (req: Request, res: Response) => {
  try {
    const vendorId = getVendorId(req);
    // Verify item belongs to a project assigned to this vendor
    const check = await pool.query(
      `SELECT fci.id FROM franchise_checklist_items fci
       JOIN franchise_projects fp ON fp.id = fci.project_id
       WHERE fci.id = $1 AND fp.franchise_vendor_id = $2 AND fp.deleted_at IS NULL`,
      [req.params.itemId, vendorId]
    );
    if (check.rows.length === 0) return res.status(404).json({ error: 'Item not found' });

    const r = await pool.query(
      `SELECT id, comment, by_name, by_role, status_snapshot, pct_complete, created_at
       FROM franchise_item_progress
       WHERE item_id = $1 ORDER BY created_at ASC`,
      [req.params.itemId]
    );
    return res.json(r.rows);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// ── POST /checklist/:itemId/progress — vendor adds a progress comment ────────
router.post('/checklist/:itemId/progress', async (req: Request, res: Response) => {
  try {
    const vendorId = getVendorId(req);
    const { comment, pct_complete } = req.body;
    if (!comment?.trim()) return res.status(400).json({ error: 'comment is required' });

    const check = await pool.query(
      `SELECT fci.id, fci.status, fv.name AS vendor_name, fci.project_id
       FROM franchise_checklist_items fci
       JOIN franchise_projects fp ON fp.id = fci.project_id
       JOIN franchise_vendors fv ON fv.id = $2
       WHERE fci.id = $1 AND fp.franchise_vendor_id = $2 AND fci.assigned_to_vendor = true AND fp.deleted_at IS NULL`,
      [req.params.itemId, vendorId]
    );
    if (check.rows.length === 0) return res.status(404).json({ error: 'Item not found' });

    const { project_id, status, vendor_name } = check.rows[0];

    if (typeof pct_complete === 'number') {
      await pool.query(
        `UPDATE franchise_checklist_items SET pct_complete = $1, updated_at = now() WHERE id = $2`,
        [Math.max(0, Math.min(100, pct_complete)), req.params.itemId]
      );
    }

    const r = await pool.query(
      `INSERT INTO franchise_item_progress
         (item_id, project_id, comment, by_vendor_id, by_name, by_role, status_snapshot, pct_complete)
       VALUES ($1, $2, $3, $4, $5, 'vendor', $6, $7)
       RETURNING *`,
      [req.params.itemId, project_id, comment.trim(), vendorId, vendor_name,
       status, typeof pct_complete === 'number' ? pct_complete : null]
    );
    return res.status(201).json(r.rows[0]);
  } catch (err) { console.error('[vendor/progress POST]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── PATCH /checklist/:itemId/due-date — vendor updates the due date ──────────
router.patch('/checklist/:itemId/due-date', async (req: Request, res: Response) => {
  try {
    const vendorId = getVendorId(req);
    const { due_date } = req.body;
    if (!due_date) return res.status(400).json({ error: 'due_date is required' });

    const check = await pool.query(
      `SELECT fci.id FROM franchise_checklist_items fci
       JOIN franchise_projects fp ON fp.id = fci.project_id
       WHERE fci.id = $1 AND fp.franchise_vendor_id = $2 AND fci.assigned_to_vendor = true AND fp.deleted_at IS NULL`,
      [req.params.itemId, vendorId]
    );
    if (check.rows.length === 0) return res.status(404).json({ error: 'Item not found' });

    const r = await pool.query(
      `UPDATE franchise_checklist_items SET due_date = $1, updated_at = now() WHERE id = $2 RETURNING id, due_date`,
      [due_date, req.params.itemId]
    );
    return res.json(r.rows[0]);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// ── GET /projects/:projectId/meetings — list meetings for a project ───────────
router.get('/projects/:projectId/meetings', async (req: Request, res: Response) => {
  try {
    const vendorId = getVendorId(req);
    const proj = await pool.query(
      `SELECT id FROM franchise_projects WHERE id=$1 AND franchise_vendor_id=$2 AND deleted_at IS NULL`,
      [req.params.projectId, vendorId]
    );
    if (proj.rows.length === 0) return res.status(404).json({ error: 'Project not found' });

    const r = await pool.query(
      `SELECT m.*,
              u.name  AS recorded_by_name,
              fv.name AS recorded_by_vendor_name,
              (SELECT json_agg(a ORDER BY a.created_at)
               FROM franchise_project_actions a WHERE a.meeting_id = m.id) AS actions
       FROM franchise_project_meetings m
       LEFT JOIN users u ON u.id = m.recorded_by
       LEFT JOIN franchise_vendors fv ON fv.id = m.recorded_by_vendor_id
       WHERE m.project_id = $1
       ORDER BY m.meeting_date DESC`,
      [req.params.projectId]
    );
    return res.json(r.rows);
  } catch (err) { console.error('[vendor/meetings GET]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── POST /projects/:projectId/meetings — vendor records a meeting ─────────────
router.post('/projects/:projectId/meetings', async (req: Request, res: Response) => {
  try {
    const vendorId = getVendorId(req);
    const proj = await pool.query(
      `SELECT fp.id, fp.franchise_id FROM franchise_projects fp WHERE fp.id=$1 AND fp.franchise_vendor_id=$2 AND fp.deleted_at IS NULL`,
      [req.params.projectId, vendorId]
    );
    if (proj.rows.length === 0) return res.status(404).json({ error: 'Project not found' });
    const { franchise_id } = proj.rows[0];

    const { meeting_date, title, attendees, summary, decisions, next_steps, actions } = req.body;
    if (!meeting_date || !title?.trim() || !summary?.trim()) {
      return res.status(400).json({ error: 'meeting_date, title and summary are required' });
    }

    const vendorRow = await pool.query('SELECT name FROM franchise_vendors WHERE id=$1', [vendorId]);
    const vendorName = vendorRow.rows[0]?.name || 'Vendor';

    const meeting = await pool.query(
      `INSERT INTO franchise_project_meetings
         (project_id, franchise_id, meeting_date, title, attendees, summary, decisions, next_steps,
          recorded_by_vendor_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [req.params.projectId, franchise_id, meeting_date, title.trim(),
       attendees || null, summary.trim(), decisions || null, next_steps || null, vendorId]
    );
    const meetingId = meeting.rows[0].id;

    const insertedActions: any[] = [];
    if (Array.isArray(actions) && actions.length > 0) {
      for (const a of actions) {
        if (!a.title?.trim()) continue;
        const ar = await pool.query(
          `INSERT INTO franchise_project_actions
             (project_id, meeting_id, franchise_id, title, description, assigned_to, priority, due_date, created_by_vendor_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
          [req.params.projectId, meetingId, franchise_id, a.title.trim(), a.description || null,
           a.assigned_to || 'vendor', a.priority || 'medium', a.due_date || null, vendorId]
        );
        insertedActions.push(ar.rows[0]);
      }
    }

    // Activity log
    pool.query(
      `INSERT INTO franchise_project_activity (project_id, actor_vendor_id, action, entity_type, entity_id, details)
       VALUES ($1,$2,'MEETING_RECORDED','meeting',$3,$4)`,
      [req.params.projectId, vendorId, meetingId, JSON.stringify({ title: title.trim(), meeting_date, by: vendorName })]
    ).catch(() => {});

    return res.status(201).json({ ...meeting.rows[0], actions: insertedActions, recorded_by_vendor_name: vendorName });
  } catch (err) { console.error('[vendor/meetings POST]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── GET /projects/:projectId/actions — action items for the vendor ─────────────
router.get('/projects/:projectId/actions', async (req: Request, res: Response) => {
  try {
    const vendorId = getVendorId(req);
    const proj = await pool.query(
      `SELECT id FROM franchise_projects WHERE id=$1 AND franchise_vendor_id=$2 AND deleted_at IS NULL`,
      [req.params.projectId, vendorId]
    );
    if (proj.rows.length === 0) return res.status(404).json({ error: 'Project not found' });

    const r = await pool.query(
      `SELECT a.*, m.title AS meeting_title, m.meeting_date
       FROM franchise_project_actions a
       LEFT JOIN franchise_project_meetings m ON m.id = a.meeting_id
       WHERE a.project_id = $1
       ORDER BY
         CASE a.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'done' THEN 2 ELSE 3 END,
         a.due_date ASC NULLS LAST`,
      [req.params.projectId]
    );
    return res.json(r.rows);
  } catch (err) { return res.status(500).json({ error: 'Internal server error' }); }
});

// ── GET /vendor-agreement/:projectId — agreements for the project ─────────────
router.get('/vendor-agreement/:projectId', async (req: Request, res: Response) => {
  try {
    const vendorId = getVendorId(req);
    const proj = await pool.query(
      `SELECT id FROM franchise_projects WHERE id=$1 AND franchise_vendor_id=$2 AND deleted_at IS NULL`,
      [req.params.projectId, vendorId]
    );
    if (proj.rows.length === 0) return res.status(404).json({ error: 'Project not found' });

    const r = await pool.query(
      `SELECT id, vendor_id, project_id, file_name, mime_type, file_size_bytes,
              uploaded_at, signed_at, signed_by_name, notes, created_at
       FROM franchise_vendor_agreements
       WHERE project_id = $1
       ORDER BY created_at DESC`,
      [req.params.projectId]
    );
    return res.json(r.rows);
  } catch (err) { console.error('[vendor-agreement GET]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── POST /vendor-agreement/:projectId — vendor uploads the Initial Agreement ──
router.post('/vendor-agreement/:projectId', upload.single('file'), async (req: Request, res: Response) => {
  try {
    const vendorId = getVendorId(req);
    const file = (req as any).file;
    if (!file) return res.status(400).json({ error: 'No file uploaded' });

    const proj = await pool.query(
      `SELECT fp.id, fp.name, fp.franchise_id, fp.franchise_vendor_id FROM franchise_projects fp
       WHERE fp.id=$1 AND fp.franchise_vendor_id=$2 AND fp.deleted_at IS NULL`,
      [req.params.projectId, vendorId]
    );
    if (proj.rows.length === 0) {
      fs.unlink(file.path, () => {});
      return res.status(404).json({ error: 'Project not found' });
    }

    const relPath = path.relative(process.env.UPLOAD_DIR || './uploads', file.path);
    const { notes } = req.body;

    const result = await pool.query(
      `INSERT INTO franchise_vendor_agreements
         (vendor_id, project_id, franchise_id, file_name, file_path, mime_type, file_size_bytes,
          uploaded_by_vendor_id, uploaded_at, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now(),$9)
       RETURNING id, vendor_id, project_id, file_name, mime_type, file_size_bytes,
                 uploaded_at, signed_at, signed_by_name, notes, created_at`,
      [vendorId, req.params.projectId, proj.rows[0].franchise_id,
       file.originalname, relPath, file.mimetype, file.size,
       vendorId, notes || null]
    );

    // Activity log
    pool.query(
      `INSERT INTO franchise_project_activity (project_id, actor_vendor_id, action, entity_type, entity_id, details)
       VALUES ($1,$2,'AGREEMENT_UPLOADED','agreement',$3,$4)`,
      [req.params.projectId, vendorId, result.rows[0].id, JSON.stringify({ file_name: file.originalname })]
    ).catch(() => {});

    return res.status(201).json(result.rows[0]);
  } catch (err: any) {
    if ((req as any).file) fs.unlink((req as any).file.path, () => {});
    console.error('[vendor-agreement POST]', err);
    return res.status(500).json({ error: err.message || 'Upload failed' });
  }
});

// ── POST /reset-password-preview — generate reset link, return email preview ──
router.post('/reset-password-preview', async (req: Request, res: Response) => {
  try {
    const vendorId = getVendorId(req);
    const row = await pool.query(
      `SELECT id, name, email, company_name, category FROM franchise_vendors WHERE id=$1 AND is_active=true`,
      [vendorId]
    );
    if (row.rows.length === 0) return res.status(404).json({ error: 'Vendor not found' });
    const v = row.rows[0];
    if (!v.email) return res.status(400).json({ error: 'No email address is associated with your account. Please contact your project manager.' });

    const { renderVendorInvite } = await import('../../lib/mailer');
    const FRONTEND_URL = process.env.FRONTEND_URL || 'https://oakit.silveroakjuniors.in';
    const crypto = await import('crypto');
    const inviteToken = crypto.randomBytes(32).toString('hex');
    const inviteUrl = `${FRONTEND_URL}/vendor/accept-invite?token=${inviteToken}`;

    await pool.query(
      `UPDATE franchise_vendors SET invite_token=$1, invite_sent_at=now() WHERE id=$2`,
      [inviteToken, vendorId]
    );

    const rendered = renderVendorInvite({
      vendorName: v.name,
      companyName: v.company_name,
      inviteUrl,
      vendorCategory: v.category,
      isPasswordReset: true,
    });

    return res.json({ to: v.email, subject: rendered.subject, html: rendered.html });
  } catch (err) {
    console.error('[vendor/reset-password-preview]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── POST /reset-password-send — send the staged reset link email ──────────────
router.post('/reset-password-send', async (req: Request, res: Response) => {
  try {
    const vendorId = getVendorId(req);
    const row = await pool.query(
      `SELECT id, name, email, company_name, category, invite_token FROM franchise_vendors WHERE id=$1 AND is_active=true`,
      [vendorId]
    );
    if (row.rows.length === 0) return res.status(404).json({ error: 'Vendor not found' });
    const v = row.rows[0];
    if (!v.email) return res.status(400).json({ error: 'No email associated with your account.' });
    if (!v.invite_token) return res.status(400).json({ error: 'No staged link found. Please generate a preview first.' });

    const { renderVendorInvite, sendMail } = await import('../../lib/mailer');
    const FRONTEND_URL = process.env.FRONTEND_URL || 'https://oakit.silveroakjuniors.in';
    const inviteUrl = `${FRONTEND_URL}/vendor/accept-invite?token=${v.invite_token}`;

    const rendered = renderVendorInvite({
      vendorName: v.name,
      companyName: v.company_name,
      inviteUrl,
      vendorCategory: v.category,
      isPasswordReset: true,
    });

    await sendMail({ to: v.email, subject: rendered.subject, html: rendered.html });
    return res.json({ success: true, sent_to: v.email });
  } catch (err) {
    console.error('[vendor/reset-password-send]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── GET /brief — serve the Oakit platform brief (vendor-authenticated only) ───
// The HTML file lives in the frontend's public folder; we read and serve it from
// the API so only authenticated vendors can access it.
router.get('/brief', async (req: Request, res: Response) => {
  try {
    // Brief lives next to this service's known root; try a few relative paths
    const candidates = [
      path.resolve(process.cwd(), 'src/public/oakit-brief.html'),
      path.resolve(process.cwd(), '../frontend/public/oakit-brief.html'),
      path.resolve(process.cwd(), '../../frontend/public/oakit-brief.html'),
      path.resolve(__dirname, '../../../../frontend/public/oakit-brief.html'),
    ];
    let html: string | null = null;
    for (const p of candidates) {
      if (fs.existsSync(p)) { html = fs.readFileSync(p, 'utf8'); break; }
    }
    if (!html) {
      // Fall back: redirect to the public URL — still requires the vendor to be logged in to reach this route
      return res.redirect('https://oakit.silveroakjuniors.in/oakit-brief.html');
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(html);
  } catch (err) {
    console.error('[vendor/brief]', err);
    return res.status(500).json({ error: 'Brief unavailable' });
  }
});

export default router;
