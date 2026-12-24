/**
 * Franchise Project Meetings & Action Items
 *
 * GET  /api/v1/franchise/projects/:id/meetings        — list meetings
 * POST /api/v1/franchise/projects/:id/meetings        — record a meeting
 * PUT  /api/v1/franchise/projects/:id/meetings/:mid   — edit a meeting
 * DELETE /api/v1/franchise/projects/:id/meetings/:mid — delete a meeting
 *
 * GET  /api/v1/franchise/projects/:id/actions         — list action items
 * POST /api/v1/franchise/projects/:id/actions         — add action item
 * PATCH /api/v1/franchise/projects/:id/actions/:aid   — update action status/fields
 * DELETE /api/v1/franchise/projects/:id/actions/:aid  — delete action item
 */

import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify, roleGuard, forceResetGuard } from '../../middleware/auth';
import { sendMail, MailAttachment } from '../../lib/mailer';
import multer from 'multer';
import fs from 'fs';
import path from 'path';

const CC_ALWAYS = [
  'franchise@silveroakjuniors.in',
  'sushma.pavan@silveroakjuniors.in',
  'pavan.nagaraj@silveroakjuniors.in',
];

const UPLOAD_BASE = process.env.UPLOAD_DIR || './uploads';
const ATT_DIR = path.join(UPLOAD_BASE, 'action-attachments');
if (!fs.existsSync(ATT_DIR)) fs.mkdirSync(ATT_DIR, { recursive: true });

// ── AI-generated email body ───────────────────────────────────────────────────
function generateCompletionEmailBody(opts: {
  vendorName: string;
  companyName: string;
  projectName: string;
  actionTitle: string;
  actionDescription: string | null;
  notes: string;
  completedByName: string;
}): string {
  const { vendorName, companyName, projectName, actionTitle, actionDescription, notes, completedByName } = opts;

  // AI-style contextual summary based on title + description + notes
  const contextLines: string[] = [];
  if (actionDescription) contextLines.push(`The action was related to: ${actionDescription}.`);
  if (notes) contextLines.push(`Completion details: ${notes}`);
  const aiContext = contextLines.length
    ? contextLines.join(' ')
    : `The action "${actionTitle}" has been completed as part of the ongoing project work.`;

  return `Dear ${vendorName},

We are pleased to inform you that the following action item has been marked as completed on your project with Silver Oak Juniors.

Project: ${projectName}
Company: ${companyName}
Action: ${actionTitle}

${aiContext}

This milestone reflects the progress being made on your engagement with us. Please log in to your vendor portal to review the updated status and any associated documents.

If you have any questions or require further clarification regarding this action, please do not hesitate to reach out to us directly at franchise@silveroakjuniors.in.

We look forward to continuing our work together.

Warm regards,
Silver Oak Juniors Franchise Team`;
}

function completionEmailHtml(opts: {
  vendorName: string;
  companyName: string;
  projectName: string;
  actionTitle: string;
  bodyText: string;
  vendorPortalUrl: string;
}): string {
  const escaped = opts.bodyText.replace(/\n/g, '<br>');
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Action Completed</title></head>
<body style="margin:0;padding:0;font-family:'Segoe UI',Arial,sans-serif;background:#F7F8FA;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#F7F8FA;padding:32px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 2px 16px rgba(0,0,0,0.08);">
        <tr>
          <td style="background:#1B4332;padding:28px 36px;">
            <table width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td>
                  <div style="font-size:22px;font-weight:900;color:#fff;letter-spacing:-0.5px;">Silver Oak Juniors</div>
                  <div style="font-size:11px;color:rgba(255,255,255,0.5);margin-top:3px;font-weight:600;letter-spacing:1px;text-transform:uppercase;">Vendor Management</div>
                </td>
                <td align="right">
                  <div style="width:40px;height:40px;background:#E8960C;border-radius:10px;display:inline-block;"></div>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:36px;">
            <div style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:12px;padding:16px 20px;margin-bottom:24px;">
              <span style="display:inline-block;background:#16a34a;color:#fff;font-size:11px;font-weight:700;padding:3px 10px;border-radius:999px;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:10px;">Action Completed</span>
              <p style="margin:0;font-size:16px;font-weight:800;color:#111827;">${opts.actionTitle}</p>
              <p style="margin:6px 0 0;font-size:13px;color:#374151;">Project: <strong>${opts.projectName}</strong></p>
            </div>
            <p style="font-size:14px;color:#374151;line-height:1.75;margin:0 0 24px;"><!--BODY_START-->${escaped}<!--BODY_END--></p>
            <table cellpadding="0" cellspacing="0" style="margin-bottom:24px;">
              <tr>
                <td style="background:#1B4332;border-radius:10px;padding:12px 24px;">
                  <a href="${opts.vendorPortalUrl}" style="color:#fff;font-weight:700;font-size:13px;text-decoration:none;display:block;">View in Vendor Portal</a>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="background:#1B4332;padding:24px 36px;text-align:center;">
            <p style="margin:0 0 6px;font-size:11px;color:rgba(255,255,255,0.7);line-height:1.6;">
              This email was sent by Silver Oak Juniors Vendor Management.<br>
              For queries, contact <a href="mailto:franchise@silveroakjuniors.in" style="color:#E8960C;">franchise@silveroakjuniors.in</a>
            </p>
            <p style="margin:0;font-size:11px;color:rgba(255,255,255,0.45);">
              Powered by <a href="https://oakit.silveroakjuniors.in" style="color:#fff;font-weight:700;text-decoration:none;">oakit.ai</a>
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

const router = Router({ mergeParams: true });
router.use(jwtVerify, forceResetGuard, roleGuard('franchise_admin'));

// Memory storage so attachment files can be streamed straight into nodemailer
const attachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024, files: 5 }, // 25 MB per file, max 5 files
});

// Disk storage for files saved against an action item BEFORE completion
const diskUpload = multer({
  dest: ATT_DIR,
  limits: { fileSize: 25 * 1024 * 1024, files: 5 },
});

// Saved attachments for an action (as franchise_project_documents rows)
async function listActionAttachments(actionId: string) {
  const r = await pool.query(
    `SELECT id, file_name, mime_type, file_size_bytes, drive_file_id, created_at
     FROM franchise_project_documents
     WHERE action_id = $1 AND deleted_at IS NULL
     ORDER BY created_at DESC`,
    [actionId]
  );
  return r.rows;
}

// Build mail attachments for every saved doc that still has a local file
async function readSavedAttachments(actionId: string): Promise<MailAttachment[]> {
  const rows = await listActionAttachments(actionId);
  const out: MailAttachment[] = [];
  for (const row of rows) {
    try {
      const p = path.join(UPLOAD_BASE, row.drive_file_id);
      if (fs.existsSync(p)) {
        out.push({
          filename: row.file_name,
          content: fs.readFileSync(p),
          contentType: row.mime_type,
        });
      }
    } catch { /* skip unreadable */ }
  }
  return out;
}

function getFranchiseId(req: Request): string {
  return (req.user as any).franchise_id;
}

// Guard: project must belong to this franchise
async function ownedProject(franchiseId: string, projectId: string): Promise<boolean> {
  const r = await pool.query(
    `SELECT id FROM franchise_projects WHERE id=$1 AND franchise_id=$2 AND deleted_at IS NULL`,
    [projectId, franchiseId]
  );
  return r.rows.length > 0;
}

// ── MEETINGS ──────────────────────────────────────────────────────────────────

router.get('/', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    const { id: projectId } = req.params;
    if (!await ownedProject(franchiseId, projectId)) return res.status(404).json({ error: 'Project not found' });

    const r = await pool.query(
      `SELECT m.*,
              u.name AS recorded_by_name,
              (SELECT json_agg(a ORDER BY a.created_at)
               FROM franchise_project_actions a WHERE a.meeting_id = m.id) AS actions
       FROM franchise_project_meetings m
       LEFT JOIN users u ON u.id = m.recorded_by
       WHERE m.project_id = $1
       ORDER BY m.meeting_date DESC`,
      [projectId]
    );
    return res.json(r.rows);
  } catch (err) {
    console.error('[meetings GET]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    const { id: projectId } = req.params;
    const { user_id } = req.user!;
    if (!await ownedProject(franchiseId, projectId)) return res.status(404).json({ error: 'Project not found' });

    const { meeting_date, title, attendees, summary, decisions, next_steps, actions } = req.body;
    if (!meeting_date || !title?.trim() || !summary?.trim()) {
      return res.status(400).json({ error: 'meeting_date, title and summary are required' });
    }

    const meeting = await pool.query(
      `INSERT INTO franchise_project_meetings
         (project_id, franchise_id, meeting_date, title, attendees, summary, decisions, next_steps, recorded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [projectId, franchiseId, meeting_date, title.trim(),
       attendees || null, summary.trim(),
       decisions || null, next_steps || null, user_id]
    );
    const meetingId = meeting.rows[0].id;

    // Insert action items from this meeting if provided
    const insertedActions = [];
    if (Array.isArray(actions) && actions.length > 0) {
      for (const a of actions) {
        if (!a.title?.trim()) continue;
        const ar = await pool.query(
          `INSERT INTO franchise_project_actions
             (project_id, meeting_id, franchise_id, title, description, assigned_to, priority, due_date, created_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
          [projectId, meetingId, franchiseId, a.title.trim(), a.description || null,
           a.assigned_to || 'franchisor', a.priority || 'medium', a.due_date || null, user_id]
        );
        insertedActions.push(ar.rows[0]);
      }
    }

    // Activity log
    pool.query(
      `INSERT INTO franchise_project_activity (project_id, actor_user_id, action, entity_type, entity_id, details)
       VALUES ($1,$2,'MEETING_RECORDED','meeting',$3,$4)`,
      [projectId, user_id, meetingId, JSON.stringify({ title: title.trim(), meeting_date })]
    ).catch(() => {});

    return res.status(201).json({ ...meeting.rows[0], actions: insertedActions });
  } catch (err) {
    console.error('[meetings POST]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/:mid', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    const { id: projectId, mid } = req.params;
    if (!await ownedProject(franchiseId, projectId)) return res.status(404).json({ error: 'Project not found' });

    const { meeting_date, title, attendees, summary, decisions, next_steps } = req.body;
    const r = await pool.query(
      `UPDATE franchise_project_meetings SET
         meeting_date = COALESCE($1, meeting_date),
         title        = COALESCE($2, title),
         attendees    = COALESCE($3, attendees),
         summary      = COALESCE($4, summary),
         decisions    = COALESCE($5, decisions),
         next_steps   = COALESCE($6, next_steps),
         updated_at   = now()
       WHERE id=$7 AND project_id=$8 RETURNING *`,
      [meeting_date || null, title?.trim() || null, attendees || null,
       summary?.trim() || null, decisions || null, next_steps || null, mid, projectId]
    );
    if (r.rows.length === 0) return res.status(404).json({ error: 'Meeting not found' });
    return res.json(r.rows[0]);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/:mid', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    const { id: projectId, mid } = req.params;
    if (!await ownedProject(franchiseId, projectId)) return res.status(404).json({ error: 'Project not found' });
    await pool.query('DELETE FROM franchise_project_meetings WHERE id=$1 AND project_id=$2', [mid, projectId]);
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── ACTIONS ───────────────────────────────────────────────────────────────────

router.get('/actions-only', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    const { id: projectId } = req.params;
    if (!await ownedProject(franchiseId, projectId)) return res.status(404).json({ error: 'Project not found' });

    const r = await pool.query(
      `SELECT a.*, m.title AS meeting_title, m.meeting_date, u.name AS created_by_name
       FROM franchise_project_actions a
       LEFT JOIN franchise_project_meetings m ON m.id = a.meeting_id
       LEFT JOIN users u ON u.id = a.created_by
       WHERE a.project_id = $1
       ORDER BY
         CASE a.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'done' THEN 2 ELSE 3 END,
         CASE a.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
         a.due_date ASC NULLS LAST`,
      [projectId]
    );
    return res.json(r.rows);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/actions', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    const { id: projectId } = req.params;
    const { user_id } = req.user!;
    if (!await ownedProject(franchiseId, projectId)) return res.status(404).json({ error: 'Project not found' });

    const { title, description, assigned_to, priority, due_date, meeting_id } = req.body;
    if (!title?.trim()) return res.status(400).json({ error: 'Title is required' });

    const r = await pool.query(
      `INSERT INTO franchise_project_actions
         (project_id, meeting_id, franchise_id, title, description, assigned_to, priority, due_date, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [projectId, meeting_id || null, franchiseId, title.trim(), description || null,
       assigned_to || 'franchisor', priority || 'medium', due_date || null, user_id]
    );
    return res.status(201).json(r.rows[0]);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.patch('/actions/:aid', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    const { id: projectId, aid } = req.params;
    if (!await ownedProject(franchiseId, projectId)) return res.status(404).json({ error: 'Project not found' });

    const { title, description, assigned_to, priority, due_date, status } = req.body;
    const r = await pool.query(
      `UPDATE franchise_project_actions SET
         title       = COALESCE($1, title),
         description = COALESCE($2, description),
         assigned_to = COALESCE($3, assigned_to),
         priority    = COALESCE($4, priority),
         due_date    = COALESCE($5, due_date),
         status      = COALESCE($6, status),
         completed_at = CASE WHEN $6 = 'done' THEN now() ELSE completed_at END,
         updated_at  = now()
       WHERE id=$7 AND project_id=$8 RETURNING *`,
      [title?.trim() || null, description || null, assigned_to || null,
       priority || null, due_date || null, status || null, aid, projectId]
    );
    if (r.rows.length === 0) return res.status(404).json({ error: 'Action not found' });
    return res.json(r.rows[0]);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/actions/:aid', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    const { id: projectId, aid } = req.params;
    if (!await ownedProject(franchiseId, projectId)) return res.status(404).json({ error: 'Project not found' });
    await pool.query('DELETE FROM franchise_project_actions WHERE id=$1 AND project_id=$2', [aid, projectId]);
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── POST /actions/:aid/attachments — upload files saved against the action ────
router.post('/actions/:aid/attachments', diskUpload.array('files', 5), async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    const { id: projectId, aid } = req.params;
    const { user_id } = req.user!;
    if (!await ownedProject(franchiseId, projectId)) return res.status(404).json({ error: 'Project not found' });

    const act = await pool.query(
      `SELECT id, project_id, title FROM franchise_project_actions
       WHERE id=$1 AND project_id=$2 AND franchise_id=$3`,
      [aid, projectId, franchiseId]
    );
    if (act.rows.length === 0) return res.status(404).json({ error: 'Action not found' });

    const files = (req.files as Express.Multer.File[]) || [];
    if (files.length === 0) return res.status(400).json({ error: 'No files uploaded (field name: files)' });

    const saved = [];
    for (const f of files) {
      const relPath = path.relative(UPLOAD_BASE, f.path);
      const doc = await pool.query(
        `INSERT INTO franchise_project_documents
           (project_id, action_id, drive_file_id, file_name, mime_type,
            file_size_bytes, category, document_kind, uploaded_by_user_id, notes)
         VALUES ($1,$2,$3,$4,$5,$6,'action_attachment','upload',$7,$8)
         RETURNING id, file_name, mime_type, file_size_bytes, created_at`,
        [projectId, aid, relPath, f.originalname, f.mimetype, f.size, user_id,
         `Action attachment: ${act.rows[0].title}`]
      );
      saved.push(doc.rows[0]);
    }

    return res.status(201).json(saved);
  } catch (err) {
    console.error('[action attachments POST]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── GET /actions/:aid/attachments — list saved attachments ───────────────────
router.get('/actions/:aid/attachments', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    const { id: projectId, aid } = req.params;
    if (!await ownedProject(franchiseId, projectId)) return res.status(404).json({ error: 'Project not found' });
    return res.json(await listActionAttachments(aid));
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── GET /actions/:aid/attachments/:docId/download — download a saved file ─────
router.get('/actions/:aid/attachments/:docId/download', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    const { id: projectId, aid, docId } = req.params;
    if (!await ownedProject(franchiseId, projectId)) return res.status(404).json({ error: 'Project not found' });

    const doc = await pool.query(
      `SELECT d.file_name, d.mime_type, d.drive_file_id
       FROM franchise_project_documents d
       JOIN franchise_project_actions a ON a.id = d.action_id
       WHERE d.id=$1 AND d.action_id=$2 AND d.project_id=$3 AND d.deleted_at IS NULL`,
      [docId, aid, projectId]
    );
    if (doc.rows.length === 0) return res.status(404).json({ error: 'Attachment not found' });

    const p = path.join(UPLOAD_BASE, doc.rows[0].drive_file_id);
    if (!fs.existsSync(p)) return res.status(404).json({ error: 'File missing from storage' });
    return res.download(p, doc.rows[0].file_name);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── DELETE /actions/:aid/attachments/:docId — remove a saved attachment ──────
router.delete('/actions/:aid/attachments/:docId', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    const { id: projectId, aid, docId } = req.params;
    if (!await ownedProject(franchiseId, projectId)) return res.status(404).json({ error: 'Project not found' });

    const doc = await pool.query(
      `SELECT id, drive_file_id FROM franchise_project_documents
       WHERE id=$1 AND action_id=$2 AND project_id=$3 AND deleted_at IS NULL`,
      [docId, aid, projectId]
    );
    if (doc.rows.length === 0) return res.status(404).json({ error: 'Attachment not found' });

    await pool.query(`UPDATE franchise_project_documents SET deleted_at=now() WHERE id=$1`, [docId]);
    try {
      const p = path.join(UPLOAD_BASE, doc.rows[0].drive_file_id);
      if (fs.existsSync(p)) fs.unlink(p, () => {});
    } catch { /* non-critical */ }

    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── POST /actions/:aid/completion-preview ─────────────────────────────────────
// Generate email preview when franchisee marks an action as done.
// Does NOT save anything yet — just returns the draft email for review.
router.post('/actions/:aid/completion-preview', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    const { id: projectId, aid } = req.params;
    const { user_id } = req.user!;
    if (!await ownedProject(franchiseId, projectId)) return res.status(404).json({ error: 'Project not found' });

    const { notes } = req.body;

    // Load action + project + vendor info
    const aRow = await pool.query(
      `SELECT a.*, fp.name AS project_name, fp.franchise_partner_id,
              fv.name AS vendor_name, fv.email AS vendor_email, fv.company_name,
              u.name AS completed_by_name
       FROM franchise_project_actions a
       JOIN franchise_projects fp ON fp.id = a.project_id
       LEFT JOIN franchise_vendors fv ON fv.id = fp.franchise_vendor_id
       LEFT JOIN users u ON u.id = $3
       WHERE a.id=$1 AND a.project_id=$2`,
      [aid, projectId, user_id]
    );
    if (aRow.rows.length === 0) return res.status(404).json({ error: 'Action not found' });
    const a = aRow.rows[0];

    const FRONTEND_URL = process.env.FRONTEND_URL || 'https://oakit.silveroakjuniors.in';

    const bodyText = generateCompletionEmailBody({
      vendorName: a.vendor_name || 'Team',
      companyName: a.company_name || '',
      projectName: a.project_name,
      actionTitle: a.title,
      actionDescription: a.description,
      notes: notes || '',
      completedByName: a.completed_by_name || 'Silver Oak Juniors Team',
    });

    return res.json({
      to: a.vendor_email || 'vendor@example.com',
      cc: CC_ALWAYS,
      subject: `[${a.project_name}] Action Completed: ${a.title}`,
      body: bodyText,
      html: completionEmailHtml({
        vendorName: a.vendor_name || 'Team',
        companyName: a.company_name || '',
        projectName: a.project_name,
        actionTitle: a.title,
        bodyText,
        vendorPortalUrl: `${FRONTEND_URL}/vendor`,
      }),
      attachments: (await listActionAttachments(aid)).map((x: any) => ({
        id: x.id, file_name: x.file_name, mime_type: x.mime_type, file_size_bytes: x.file_size_bytes,
      })),
      vendor_portal_url: `${FRONTEND_URL}/vendor`,
    });
  } catch (err) {
    console.error('[completion-preview]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── POST /actions/:aid/complete-with-email ────────────────────────────────────
// Mark the action as done AND send the (possibly edited) email to vendor + CC.
// Accepts JSON or multipart/form-data (fields: subject, body, notes; files: attachments[]).
router.post('/actions/:aid/complete-with-email',
  (req: Request, res: Response, next: Function) => {
    if ((req.headers['content-type'] || '').includes('multipart/form-data')) {
      attachmentUpload.fields([{ name: 'attachments', maxCount: 5 }])(req, res, (err: any) => {
        if (err) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Each attachment must be under 25 MB' : err.message || 'Upload failed' });
        next();
      });
    } else next();
  },
  async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    const { id: projectId, aid } = req.params;
    const { user_id } = req.user!;
    if (!await ownedProject(franchiseId, projectId)) return res.status(404).json({ error: 'Project not found' });

    const { subject, body: emailBody, notes } = req.body;

    // Collect attachments: files newly picked at send time (multipart)...
    const files = (req.files as Record<string, Express.Multer.File[]> | undefined)?.attachments || [];
    const attachments: MailAttachment[] = files.map(f => ({
      filename: f.originalname,
      content: f.buffer,
      contentType: f.mimetype,
    }));
    // ...plus everything already saved against the action item (uploaded before completion)
    const savedAttachments = await readSavedAttachments(aid);
    for (const s of savedAttachments) {
      if (!attachments.some(a => a.filename === s.filename)) attachments.push(s);
    }
    const attachmentNames = attachments.map(x => x.filename);

    // Load action + project + vendor
    const aRow = await pool.query(
      `SELECT a.*, fp.name AS project_name,
              fv.name AS vendor_name, fv.email AS vendor_email, fv.company_name
       FROM franchise_project_actions a
       JOIN franchise_projects fp ON fp.id = a.project_id
       LEFT JOIN franchise_vendors fv ON fv.id = fp.franchise_vendor_id
       WHERE a.id=$1 AND a.project_id=$2`,
      [aid, projectId]
    );
    if (aRow.rows.length === 0) return res.status(404).json({ error: 'Action not found' });
    const a = aRow.rows[0];

    // Mark action as done
    const updated = await pool.query(
      `UPDATE franchise_project_actions
       SET status='done', completed_at=now(), description=COALESCE($1, description), updated_at=now()
       WHERE id=$2 RETURNING *`,
      [notes || null, aid]
    );

    // Send email (fire-and-forget)
    if (a.vendor_email && emailBody) {
      const FRONTEND_URL = process.env.FRONTEND_URL || 'https://oakit.silveroakjuniors.in';
      const html = completionEmailHtml({
        vendorName: a.vendor_name || 'Team',
        companyName: a.company_name || '',
        projectName: a.project_name,
        actionTitle: a.title,
        bodyText: emailBody,
        vendorPortalUrl: `${FRONTEND_URL}/vendor`,
      });

      sendMail({
        to: a.vendor_email,
        cc: CC_ALWAYS.join(', '),
        subject: subject || `[${a.project_name}] Action Completed: ${a.title}`,
        html,
        attachments,
      }).catch(err => console.error('[complete-with-email] send failed:', err));
    }

    // Activity log
    pool.query(
      `INSERT INTO franchise_project_activity (project_id, actor_user_id, action, entity_type, entity_id, details)
       VALUES ($1,$2,'ACTION_COMPLETED','action',$3,$4)`,
      [projectId, user_id, aid, JSON.stringify({ title: a.title, email_sent: !!a.vendor_email, attachments: attachmentNames })]
    ).catch(() => {});

    return res.json(updated.rows[0]);
  } catch (err) {
    console.error('[complete-with-email]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
