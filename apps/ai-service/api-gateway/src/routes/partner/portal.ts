/**
 * Partner Portal routes — authenticated with partner JWT (role = 'partner')
 *
 * GET    /api/v1/partner/project                  — partner's project + checklist
 * PATCH  /api/v1/partner/checklist/:itemId        — update task status
 * POST   /api/v1/partner/checklist/:itemId/input   — submit a required input
 * POST   /api/v1/partner/checklist/:itemId/signoff — digital sign-off
 * GET    /api/v1/partner/documents/:projectId     — list partner's documents
 * POST   /api/v1/partner/documents/:projectId      — upload a document (Drive or local)
 */

import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify } from '../../middleware/auth';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { getFranchiseDrive, ensureProjectDocFolder, ensureSubfolder, uploadToFranchiseDrive } from '../../lib/franchiseDrive';
import { sendDocumentSubmitted } from '../../lib/mailer';

const router = Router();

// Partner-only guard: JWT must have role === 'partner' with partner_id
router.use(jwtVerify, (req: any, res: Response, next: any) => {
  if (req.user?.role !== 'partner' || !req.user?.partner_id) {
    return res.status(403).json({ error: 'Partner access required' });
  }
  next();
});

function getPartnerId(req: Request): string {
  return (req.user as any).partner_id;
}

// Find the partner's project (with drive folder name = project name)
async function partnerProject(partnerId: string) {
  const r = await pool.query(
    `SELECT fp.id, fp.name, fp.city, fp.status, fp.priority, fp.expected_launch_date,
            fp.franchise_id, fp.drive_folder_id
     FROM franchise_projects fp
     WHERE fp.franchise_partner_id = $1 AND fp.deleted_at IS NULL
     ORDER BY fp.created_at DESC LIMIT 1`,
    [partnerId]
  );
  return r.rows[0] || null;
}

// ── GET /project ──────────────────────────────────────────────────────────────
router.get('/project', async (req: Request, res: Response) => {
  try {
    const partnerId = getPartnerId(req);
    const project = await partnerProject(partnerId);
    if (!project) return res.status(404).json({ error: 'No project assigned yet' });

    const items = await pool.query(
      `SELECT id, category, title, description, owner, is_required, status,
              assigned_to_partner, due_date, assigned_at, started_at,
              input_required, input_label, input_value, input_submitted_at,
              signoff_required, digitally_signed_at,
              physical_doc_required, physical_doc_received_at,
              franchisor_approved_at, franchise_comment, franchise_commented_at
       FROM franchise_checklist_items
       WHERE project_id = $1
         AND (assigned_to_partner = true OR owner IN ('franchisee','both'))
       ORDER BY category, sort_order`,
      [project.id]
    );

    // Comments visible to the partner (internal franchisor notes excluded)
    const comments = await pool.query(
      `SELECT c.id, c.checklist_item_id, c.body, c.created_at,
              u.name AS user_name, fp2.name AS partner_name
       FROM franchise_project_comments c
       LEFT JOIN users u ON u.id = c.author_user_id
       LEFT JOIN franchise_partners fp2 ON fp2.id = c.author_partner_id
       WHERE c.project_id = $1 AND c.is_internal = false AND c.deleted_at IS NULL
       ORDER BY c.created_at ASC`,
      [project.id]
    );

    return res.json({ ...project, checklist: items.rows, comments: comments.rows });
  } catch (err) { console.error('[partner/project GET]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── PATCH /checklist/:itemId — update status ──────────────────────────────────
router.patch('/checklist/:itemId', async (req: Request, res: Response) => {
  try {
    const partnerId = getPartnerId(req);
    const { itemId } = req.params;
    const { status, notes } = req.body;

    if (!status || !['pending','in_progress','completed','blocked','not_applicable'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const check = await pool.query(
      `SELECT fci.id, fci.project_id, fci.title, fci.signoff_required, fci.physical_doc_required, fci.franchisor_approved_at
       FROM franchise_checklist_items fci
       JOIN franchise_projects fp ON fp.id = fci.project_id
       WHERE fci.id = $1 AND fp.franchise_partner_id = $2 AND fp.deleted_at IS NULL
         AND (fci.assigned_to_partner = true OR fci.owner IN ('franchisee','both'))`,
      [itemId, partnerId]
    );
    if (check.rows.length === 0) return res.status(404).json({ error: 'Checklist item not found' });
    const item = check.rows[0];

    // Items that need sign-off cannot be marked complete without the sign-off
    if (status === 'completed' && item.signoff_required && !item.franchisor_approved_at) {
      // Partner can mark in_progress and request sign-off; completion happens on franchisor approval
      return res.status(400).json({ error: 'This item requires digital sign-off and franchisor approval before it can be completed' });
    }

    const result = await pool.query(
      `UPDATE franchise_checklist_items
       SET status = $1,
           started_at = CASE WHEN $1 = 'in_progress' THEN COALESCE(started_at, now()) ELSE started_at END,
           completed_at = CASE WHEN $1 = 'completed' THEN now() ELSE completed_at END,
           completed_by_partner_id = CASE WHEN $1 = 'completed' THEN $2 ELSE completed_by_partner_id END,
           notes = COALESCE($3, notes),
           updated_at = now()
       WHERE id = $4 RETURNING id, status, notes, started_at`,
      [status, partnerId, notes || null, itemId]
    );

    pool.query(
      `INSERT INTO franchise_project_activity (project_id, actor_partner_id, action, entity_type, entity_id, details)
       VALUES ($1,$2,'ITEM_STATUS_UPDATED','checklist_item',$3,$4)`,
      [item.project_id, partnerId, itemId, JSON.stringify({ status })]
    ).catch(() => {});

    return res.json(result.rows[0]);
  } catch (err) { console.error('[partner/checklist PATCH]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── POST /checklist/:itemId/comment — partner comment ─────────────────────────
router.post('/checklist/:itemId/comment', async (req: Request, res: Response) => {
  try {
    const partnerId = getPartnerId(req);
    const { body } = req.body;
    if (!body?.trim()) return res.status(400).json({ error: 'comment body is required' });

    const check = await pool.query(
      `SELECT fci.project_id FROM franchise_checklist_items fci
       JOIN franchise_projects fp ON fp.id = fci.project_id
       WHERE fci.id = $1 AND fp.franchise_partner_id = $2 AND fp.deleted_at IS NULL`,
      [req.params.itemId, partnerId]
    );
    if (check.rows.length === 0) return res.status(404).json({ error: 'Item not found' });

    const result = await pool.query(
      `INSERT INTO franchise_project_comments
         (project_id, checklist_item_id, author_partner_id, body, is_internal)
       VALUES ($1,$2,$3,$4,false) RETURNING id, body, created_at`,
      [check.rows[0].project_id, req.params.itemId, partnerId, body.trim()]
    );

    pool.query(
      `INSERT INTO franchise_project_activity (project_id, actor_partner_id, action, entity_type, entity_id, details)
       VALUES ($1,$2,'COMMENT_ADDED','checklist_item',$3,'{}')`,
      [check.rows[0].project_id, partnerId, req.params.itemId]
    ).catch(() => {});

    return res.status(201).json(result.rows[0]);
  } catch (err) { console.error('[partner/checklist PATCH]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── POST /checklist/:itemId/input — submit required input ─────────────────────
router.post('/checklist/:itemId/input', async (req: Request, res: Response) => {
  try {
    const partnerId = getPartnerId(req);
    const { input_value } = req.body;
    if (!input_value?.trim()) return res.status(400).json({ error: 'input_value is required' });

    const check = await pool.query(
      `SELECT fci.id, fci.project_id, fci.input_required, fci.title, fci.input_label
       FROM franchise_checklist_items fci
       JOIN franchise_projects fp ON fp.id = fci.project_id
       WHERE fci.id = $1 AND fp.franchise_partner_id = $2 AND fp.deleted_at IS NULL`,
      [req.params.itemId, partnerId]
    );
    if (check.rows.length === 0) return res.status(404).json({ error: 'Checklist item not found' });
    const item = check.rows[0];
    if (!item.input_required) return res.status(400).json({ error: 'This item does not require an input' });

    const result = await pool.query(
      `UPDATE franchise_checklist_items
       SET input_value = $1, input_submitted_at = now(), updated_at = now()
       WHERE id = $2
       RETURNING id, input_value, input_submitted_at`,
      [input_value.trim(), req.params.itemId]
    );

    // Clear any previous franchisor approval — new input needs fresh review
    await pool.query(
      `UPDATE franchise_checklist_items SET franchisor_approved_at = NULL, franchisor_approved_by = NULL WHERE id = $1`,
      [req.params.itemId]
    );

    pool.query(
      `INSERT INTO franchise_project_activity (project_id, actor_partner_id, action, entity_type, entity_id, details)
       VALUES ($1,$2,'INPUT_SUBMITTED','checklist_item',$3,$4)`,
      [item.project_id, partnerId, req.params.itemId, JSON.stringify({ input_label: item.input_label, value: input_value.trim().slice(0, 200) })]
    ).catch(() => {});

    return res.json(result.rows[0]);
  } catch (err) { console.error('[partner/input POST]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── POST /checklist/:itemId/signoff — digital sign-off ────────────────────────
router.post('/checklist/:itemId/signoff', async (req: Request, res: Response) => {
  try {
    const partnerId = getPartnerId(req);

    const check = await pool.query(
      `SELECT fci.id, fci.project_id, fci.signoff_required, fci.physical_doc_required, fci.title
       FROM franchise_checklist_items fci
       JOIN franchise_projects fp ON fp.id = fci.project_id
       WHERE fci.id = $1 AND fp.franchise_partner_id = $2 AND fp.deleted_at IS NULL`,
      [req.params.itemId, partnerId]
    );
    if (check.rows.length === 0) return res.status(404).json({ error: 'Checklist item not found' });
    const item = check.rows[0];
    if (!item.signoff_required) return res.status(400).json({ error: 'This item does not require a sign-off' });

    const result = await pool.query(
      `UPDATE franchise_checklist_items
       SET digitally_signed_at = now(),
           digitally_signed_by_partner_id = $1,
           updated_at = now()
       WHERE id = $2
       RETURNING id, digitally_signed_at`,
      [partnerId, req.params.itemId]
    );

    // For physical-doc items, unlock the physical upload after digital sign-off
    const unlockPhysical = item.physical_doc_required;

    pool.query(
      `INSERT INTO franchise_project_activity (project_id, actor_partner_id, action, entity_type, entity_id, details)
       VALUES ($1,$2,'DIGITAL_SIGNOFF','checklist_item',$3,$4)`,
      [item.project_id, partnerId, req.params.itemId, JSON.stringify({ title: item.title, physical_unlocked: unlockPhysical })]
    ).catch(() => {});

    return res.json({
      ...result.rows[0],
      physical_upload_unlocked: unlockPhysical,
      message: unlockPhysical
        ? 'Digitally signed. You can now upload the physically signed document.'
        : 'Digitally signed.',
    });
  } catch (err) { console.error('[partner/signoff POST]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── Multer (local fallback storage) ─────────────────────────────────────────────
const UPLOAD_DIR = path.join(process.env.UPLOAD_DIR || './uploads', 'franchise-docs');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const ALLOWED_TYPES = [
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'video/mp4',
];

const upload = multer({
  dest: UPLOAD_DIR,
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_TYPES.includes(file.mimetype)) cb(null, true);
    else cb(new Error('File type not allowed'));
  },
});

// ── GET /documents/:projectId ───────────────────────────────────────────────────
router.get('/documents/:projectId', async (req: Request, res: Response) => {
  try {
    const partnerId = getPartnerId(req);
    const proj = await partnerProject(partnerId);
    if (!proj || proj.id !== req.params.projectId) {
      return res.status(404).json({ error: 'Project not found' });
    }
    const docs = await pool.query(
      `SELECT d.id, d.file_name, d.mime_type, d.file_size_bytes, d.category, d.document_kind,
              d.notes, d.created_at, d.approved_at,
              fci.title AS checklist_item_title
       FROM franchise_project_documents d
       LEFT JOIN franchise_checklist_items fci ON fci.id = d.checklist_item_id
       WHERE d.project_id = $1
         AND (d.uploaded_by_partner_id = $2 OR d.uploaded_by_user_id IS NOT NULL)
         AND d.deleted_at IS NULL
       ORDER BY d.created_at DESC`,
      [req.params.projectId, partnerId]
    );
    return res.json(docs.rows);
  } catch (err) { console.error('[partner/documents GET]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── POST /documents/:projectId — upload document (Drive-first, local fallback) ─
router.post('/documents/:projectId', upload.single('file'), async (req: Request, res: Response) => {
  try {
    const partnerId = getPartnerId(req);
    const file = (req as any).file;
    if (!file) return res.status(400).json({ error: 'No file uploaded' });

    const proj = await partnerProject(partnerId);
    if (!proj || proj.id !== req.params.projectId) {
      if (file) fs.unlink(file.path, () => {});
      return res.status(404).json({ error: 'Project not found' });
    }

    const { checklist_item_id, notes, document_kind } = req.body;
    const kind = ['upload', 'creative', 'physical_signed'].includes(document_kind)
      ? document_kind : 'upload';

    // Physical signed docs only allowed for items with physical_doc_required
    // AND already digitally signed
    if (kind === 'physical_signed') {
      if (!checklist_item_id) {
        fs.unlink(file.path, () => {});
        return res.status(400).json({ error: 'Physical documents must be linked to a checklist item' });
      }
      const item = await pool.query(
        `SELECT physical_doc_required, digitally_signed_at FROM franchise_checklist_items WHERE id = $1 AND project_id = $2`,
        [checklist_item_id, proj.id]
      );
      if (!item.rows[0]?.physical_doc_required) {
        fs.unlink(file.path, () => {});
        return res.status(400).json({ error: 'This item does not accept physical signed documents' });
      }
      if (!item.rows[0].digitally_signed_at) {
        fs.unlink(file.path, () => {});
        return res.status(400).json({ error: 'Digital sign-off must be completed before uploading the physical signed document' });
      }
    }

    let driveFileId: string | null = null;
    let webViewLink: string | null = null;

    // Try Google Drive (franchisor's configured Drive)
    const drive = await getFranchiseDrive(proj.franchise_id);
    if (drive) {
      // Folder naming: SilverOakFranchise_<official-email prefix>
      const pRow = await pool.query(
        `SELECT official_email, email FROM franchise_partners WHERE id = $1`, [partnerId]);
      const slug = (pRow.rows[0]?.official_email || pRow.rows[0]?.email || proj.name || 'project')
        .replace(/@.*$/, '').replace(/[^a-zA-Z0-9_-]/g, '_');
      const folderName = `SilverOakFranchise_${slug}`;

      // Use the project's stored folder; else create it by naming convention
      let projectFolderId = proj.drive_folder_id;
      if (!projectFolderId) {
        projectFolderId = await ensureProjectDocFolder(drive, folderName, undefined);
        if (projectFolderId) {
          await pool.query(`UPDATE franchise_projects SET drive_folder_id=$1 WHERE id=$2`, [projectFolderId, proj.id]);
        }
      }

      if (projectFolderId) {
        const subfolderName = kind === 'creative' ? 'Creatives'
          : (kind === 'physical_signed' ? 'Signed Documents' : 'Documents');
        const subfolderId = await ensureSubfolder(drive, projectFolderId, subfolderName);
        const up = await uploadToFranchiseDrive(drive, subfolderId, file.originalname, file.mimetype, fs.readFileSync(file.path));
        if (up) { driveFileId = up.driveFileId; webViewLink = up.webViewLink; }
      }
    }

    // Local fallback when Drive not configured
    const relPath = path.relative(process.env.UPLOAD_DIR || './uploads', file.path);

    const result = await pool.query(
      `INSERT INTO franchise_project_documents
         (project_id, checklist_item_id, drive_file_id, drive_folder_id,
          file_name, mime_type, file_size_bytes, category, document_kind,
          uploaded_by_partner_id, notes, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, now())
       RETURNING id, file_name, mime_type, file_size_bytes, category, document_kind, notes, created_at`,
      [proj.id, checklist_item_id || null, driveFileId || relPath, null,
       file.originalname, file.mimetype, file.size,
       kind === 'creative' ? 'creative' : (kind === 'physical_signed' ? 'agreement' : 'other'),
       kind, partnerId, notes || null]
    );

    const partnerRow = await pool.query(`SELECT name, official_email, email FROM franchise_partners WHERE id=$1`, [partnerId]);
    const FRONTEND_URL = process.env.FRONTEND_URL || 'https://oakit.silveroakjuniors.in';
    sendDocumentSubmitted({
      projectName: proj.name,
      deliverableName: (result.rows[0].document_kind || 'document'),
      submittedBy: partnerRow.rows[0]?.name || 'Partner',
      fileName: file.originalname,
      projectUrl: `${FRONTEND_URL}/franchise-admin/projects/${proj.id}`,
    }).catch(() => {});

    pool.query(
      `INSERT INTO franchise_project_activity (project_id, actor_partner_id, action, entity_type, entity_id, details)
       VALUES ($1,$2,'DOCUMENT_UPLOADED','document',$3,$4)`,
      [proj.id, partnerId, result.rows[0].id, JSON.stringify({ file_name: file.originalname, kind, drive: !!driveFileId })]
    ).catch(() => {});

    return res.status(201).json({ ...result.rows[0], drive_link: webViewLink, stored_in_drive: !!driveFileId });
  } catch (err: any) {
    if ((req as any).file) fs.unlink((req as any).file.path, () => {});
    console.error('[partner/documents POST]', err);
    return res.status(500).json({ error: err.message || 'Upload failed' });
  }
});

export default router;
