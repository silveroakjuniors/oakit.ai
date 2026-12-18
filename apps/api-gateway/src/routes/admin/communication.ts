/**
 * Admin Communication — Send Email (compose) + Circulars
 *
 * GET  /api/v1/admin/communication/recipients   — teacher + class-parent email directory
 * POST /api/v1/admin/communication/send-email   — send a composed email (multipart, attachments)
 * GET  /api/v1/admin/communication/circulars     — list circulars
 * POST /api/v1/admin/communication/circulars     — publish a circular (optionally also email it)
 * DELETE /api/v1/admin/communication/circulars/:id
 */

import { Router, Request, Response } from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { pool } from '../../lib/db';
import { jwtVerify, schoolScope, roleGuard, forceResetGuard } from '../../middleware/auth';
import { getToday } from '../../lib/today';

const router = Router();
router.use(jwtVerify, forceResetGuard, schoolScope, roleGuard('admin', 'principal'));

// Attachment uploads — temp dir, cleaned after send
const ATTACH_DIR = path.resolve('./uploads/email-tmp');
if (!fs.existsSync(ATTACH_DIR)) fs.mkdirSync(ATTACH_DIR, { recursive: true });
const attachUpload = multer({
  dest: ATTACH_DIR,
  limits: { fileSize: 10 * 1024 * 1024, files: 10 },
});

// ── GET /recipients — directory for the compose dropdowns ─────────────────────
router.get('/recipients', async (req: Request, res: Response) => {
  try {
    const { school_id } = req.user!;

    // Teachers / principal / center heads with email
    const teachers = await pool.query(
      `SELECT u.id, u.name, u.email, r.name AS role
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.school_id = $1 AND u.is_active = true
         AND u.email IS NOT NULL AND u.email != ''
         AND r.name IN ('teacher','class teacher','supporting teacher','Center Head','principal')
       ORDER BY u.name`,
      [school_id]
    );

    // Classes with parent emails (from any of primary/father/mother)
    const classes = await pool.query(
      `SELECT s.id AS section_id,
              c.name AS class_name,
              s.label,
              COUNT(DISTINCT pu.id)::int AS parents_with_email
       FROM sections s
       JOIN classes c ON c.id = s.class_id
       LEFT JOIN students st ON st.section_id = s.id AND st.is_active = true
       LEFT JOIN parent_student_links psl ON psl.student_id = st.id
       LEFT JOIN parent_users pu ON pu.id = psl.parent_id
         AND pu.is_active = true AND pu.email_notifications_enabled != false
         AND (pu.email IS NOT NULL OR pu.father_email IS NOT NULL OR pu.mother_email IS NOT NULL)
       WHERE s.school_id = $1
       GROUP BY s.id, c.name, s.label
       ORDER BY c.name, s.label`,
      [school_id]
    );

    // Resolve actual emails per section (returned in a parallel map)
    const sectionEmails = await pool.query(
      `SELECT DISTINCT st.section_id,
              COALESCE(pu.email, pu.father_email, pu.mother_email) AS email
       FROM students st
       JOIN parent_student_links psl ON psl.student_id = st.id
       JOIN parent_users pu ON pu.id = psl.parent_id
       WHERE st.school_id = $1 AND pu.is_active = true
         AND pu.email_notifications_enabled != false
         AND (pu.email IS NOT NULL OR pu.father_email IS NOT NULL OR pu.mother_email IS NOT NULL)`,
      [school_id]
    );
    const bySection: Record<string, string[]> = {};
    for (const row of sectionEmails.rows) {
      (bySection[row.section_id] = bySection[row.section_id] || []).push(row.email);
    }

    return res.json({
      teachers: teachers.rows.map((t: any) => ({
        id: t.id, name: t.name, email: t.email, role: t.role,
      })),
      classes: classes.rows.map((c: any) => ({
        section_id: c.section_id,
        class_name: c.class_name,
        label: c.label || '',
        display: `${c.class_name} ${c.label || ''}`.trim(),
        emails: bySection[c.section_id] || [],
      })),
    });
  } catch (err) {
    console.error('[communication/recipients]', err);
    return res.status(500).json({ error: 'Failed to load recipient directory' });
  }
});

// ── POST /send-email — compose and send with attachments ──────────────────────
router.post('/send-email', attachUpload.array('attachments', 10), async (req: Request, res: Response) => {
  const files = (req as any).files as Express.Multer.File[] | undefined;
  try {
    const { school_id, user_id } = req.user!;
    const { subject, html, to, cc, bcc } = req.body;

    if (!subject?.trim()) {
      if (files) files.forEach(f => fs.unlink(f.path, () => {}));
      return res.status(400).json({ error: 'Subject is required' });
    }
    if (!html?.trim() || html === '<p></p>') {
      if (files) files.forEach(f => fs.unlink(f.path, () => {}));
      return res.status(400).json({ error: 'Email body is empty' });
    }

    let toList: string[] = [];
    let ccList: string[] = [];
    let bccList: string[] = [];
    try { toList = JSON.parse(to || '[]'); } catch { toList = []; }
    try { ccList = JSON.parse(cc || '[]'); } catch { ccList = []; }
    try { bccList = JSON.parse(bcc || '[]'); } catch { bccList = []; }

    // Basic email validation
    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const all = [...toList, ...ccList, ...bccList].filter(e => emailRe.test(e));
    const invalid = [...toList, ...ccList, ...bccList].filter(e => !emailRe.test(e));
    if (all.length === 0) {
      if (files) files.forEach(f => fs.unlink(f.path, () => {}));
      return res.status(400).json({ error: 'No valid recipients' });
    }

    const { sendCustomEmail, getSchoolName } = await import('../../lib/schoolMailer');
    const schoolName = await getSchoolName(school_id);

    const attachments = (files || []).map(f => ({
      filename: f.originalname,
      path: f.path,
    }));

    // Wrap the admin's HTML in the branded shell
    const wrappedHtml = `<!DOCTYPE html><html><body style="margin:0;padding:0;font-family:'Segoe UI',Arial,sans-serif;background:#F7F8FA">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#F7F8FA;padding:24px 16px"><tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,0.07)">
<tr><td style="background:#1B4332;padding:22px 30px">
  <span style="font-size:19px;font-weight:900;color:#fff;letter-spacing:-0.5px">${schoolName}</span>
  <span style="display:block;font-size:10px;color:rgba(255,255,255,0.45);margin-top:3px;letter-spacing:1.5px;text-transform:uppercase">Message from school</span>
</td></tr>
<tr><td style="padding:30px">${html}</td></tr>
<tr><td style="background:#F7F8FA;padding:16px 30px;border-top:1px solid #EEEEEE">
  <p style="margin:0;font-size:11px;color:#9CA3AF;line-height:1.5">This message was sent via <strong>Oakit</strong> on behalf of ${schoolName}.</p>
</td></tr>
</table></td></tr></table></body></html>`;

    const result = await sendCustomEmail({
      schoolId: school_id,
      subject: subject.trim(),
      html: wrappedHtml,
      to: toList.filter(e => emailRe.test(e)),
      cc: ccList.filter(e => emailRe.test(e)),
      bcc: bccList.filter(e => emailRe.test(e)),
      attachments,
    });

    // Log to audit
    await pool.query(
      `INSERT INTO audit_logs (school_id, actor_id, action, entity_type, metadata)
       VALUES ($1, $2, 'email_sent', 'communication', $3)`,
      [school_id, user_id, JSON.stringify({
        subject: subject.trim(),
        to_count: toList.length, cc_count: ccList.length, bcc_count: bccList.length,
        attachments: attachments.length,
      })]
    ).catch(() => {});

    return res.json({
      success: true,
      sent: result.sent,
      recipients: result.totalRecipients,
      invalid: invalid.length > 0 ? invalid : undefined,
      message: `Email sent to ${result.totalRecipients} recipient(s)`,
    });
  } catch (err: any) {
    console.error('[communication/send-email]', err);
    return res.status(400).json({ error: err.message || 'Failed to send email' });
  } finally {
    // Always clean up temp attachment files
    if (files) files.forEach(f => { try { fs.unlink(f.path, () => {}); } catch {} });
  }
});

// ── Circulars ─────────────────────────────────────────────────────────────────

// GET /circulars — list (with delivery stats)
router.get('/circulars', async (req: Request, res: Response) => {
  try {
    const { school_id } = req.user!;
    const r = await pool.query(
      `SELECT c.*, u.name AS created_by_name,
              (SELECT COUNT(*) FROM circular_reads cr WHERE cr.circular_id = c.id)::int AS read_count
       FROM circulars c
       LEFT JOIN users u ON u.id = c.created_by
       WHERE c.school_id = $1
       ORDER BY c.created_at DESC
       LIMIT 100`,
      [school_id]
    );
    return res.json(r.rows);
  } catch (err) {
    console.error('[circulars GET]', err);
    return res.status(500).json({ error: 'Failed to load circulars' });
  }
});

// POST /circulars — publish a circular
router.post('/circulars', async (req: Request, res: Response) => {
  try {
    const { school_id, user_id } = req.user!;
    const { title, body_html, audience_classes, audience_teachers, also_email } = req.body;

    if (!title?.trim() || !body_html?.trim()) {
      return res.status(400).json({ error: 'Title and body are required' });
    }
    if (!Array.isArray(audience_classes) || audience_classes.length === 0) {
      return res.status(400).json({ error: 'Select at least one class for the circular' });
    }

    const result = await pool.query(
      `INSERT INTO circulars (school_id, created_by, title, body_html, audience_classes, audience_teachers, also_email)
       VALUES ($1, $2, $3, $4, $5::uuid[], $6::uuid[], $7)
       RETURNING *`,
      [school_id, user_id, title.trim(), body_html,
       audience_classes, audience_teachers || [], also_email === true]
    );

    // If also_email, send to all parents in the selected classes
    let emailed = 0;
    if (also_email === true) {
      try {
        const { sendCustomEmail, getSchoolName } = await import('../../lib/schoolMailer');
        const schoolName = await getSchoolName(school_id);

        const parents = await pool.query(
          `SELECT DISTINCT COALESCE(pu.email, pu.father_email, pu.mother_email) AS email
           FROM students st
           JOIN parent_student_links psl ON psl.student_id = st.id
           JOIN parent_users pu ON pu.id = psl.parent_id
           WHERE st.section_id = ANY($1::uuid[]) AND st.school_id = $2
             AND pu.is_active = true AND pu.email_notifications_enabled != false
             AND (pu.email IS NOT NULL OR pu.father_email IS NOT NULL OR pu.mother_email IS NOT NULL)`,
          [audience_classes, school_id]
        );
        const emails = parents.rows.map((r: any) => r.email).filter(Boolean);
        if (emails.length > 0) {
          const wrapped = `<!DOCTYPE html><html><body style="margin:0;padding:0;font-family:'Segoe UI',Arial,sans-serif;background:#F7F8FA">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#F7F8FA;padding:24px 16px"><tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,0.07)">
<tr><td style="background:#1B4332;padding:22px 30px">
  <span style="font-size:19px;font-weight:900;color:#fff;letter-spacing:-0.5px">${schoolName}</span>
  <span style="display:block;font-size:10px;color:rgba(255,255,255,0.45);margin-top:3px;letter-spacing:1.5px;text-transform:uppercase">Circular</span>
</td></tr>
<tr><td style="padding:30px">
  <h2 style="margin:0 0 16px;font-size:19px;color:#111827;font-weight:900">${title.trim()}</h2>
  ${body_html}
</td></tr>
</table></td></tr></table></body></html>`;
          const r = await sendCustomEmail({
            schoolId: school_id,
            subject: `Circular: ${title.trim()} | ${schoolName}`,
            html: wrapped,
            to: [emails[0]], bcc: emails.slice(1),
          });
          emailed = r.totalRecipients;
        }
      } catch (e: any) {
        console.error('[circular email]', e.message);
      }
    }

    return res.status(201).json({ ...result.rows[0], emailed });
  } catch (err: any) {
    console.error('[circulars POST]', err);
    return res.status(500).json({ error: err.message || 'Failed to publish circular' });
  }
});

// DELETE /circulars/:id
router.delete('/circulars/:id', async (req: Request, res: Response) => {
  try {
    const { school_id } = req.user!;
    await pool.query('DELETE FROM circular_reads WHERE circular_id = $1', [req.params.id]);
    const r = await pool.query(
      'DELETE FROM circulars WHERE id = $1 AND school_id = $2 RETURNING id',
      [req.params.id, school_id]
    );
    if (r.rows.length === 0) return res.status(404).json({ error: 'Circular not found' });
    return res.json({ success: true });
  } catch (err) {
    console.error('[circulars DELETE]', err);
    return res.status(500).json({ error: 'Failed to delete circular' });
  }
});

export default router;
