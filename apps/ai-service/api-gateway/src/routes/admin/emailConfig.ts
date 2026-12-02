/**
 * Admin Email Notification Configuration (per school)
 *
 * GET  /api/v1/admin/email-config        — current config (password masked)
 * PUT  /api/v1/admin/email-config        — save config (password AES-encrypted)
 * POST /api/v1/admin/email-config/test   — send a test email
 * GET  /api/v1/admin/email-config/stats  — today's send budget usage
 */

import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify, schoolScope, roleGuard, forceResetGuard } from '../../middleware/auth';
import { encryptCredential, maskCredential } from '../../lib/credentialEncryption';
import nodemailer from 'nodemailer';
import { redis } from '../../lib/redis';

const router = Router();
router.use(jwtVerify, forceResetGuard, schoolScope, roleGuard('admin', 'principal'));

const DAILY_LIMIT = 100;

// ── GET config ────────────────────────────────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    const { school_id } = req.user!;
    await pool.query(`INSERT INTO school_settings (school_id) VALUES ($1) ON CONFLICT DO NOTHING`, [school_id]);
    const r = await pool.query(
      `SELECT email_notifications_enabled,
              notification_email, notification_smtp_host, notification_smtp_port,
              notification_smtp_secure, notification_smtp_user,
              (notification_smtp_pass IS NOT NULL AND notification_smtp_pass != '') AS has_password
       FROM school_settings WHERE school_id = $1`,
      [school_id]
    );
    return res.json(r.rows[0] || {});
  } catch (err) {
    console.error('[email-config GET]', err);
    return res.status(500).json({ error: 'Failed to load email configuration' });
  }
});

// ── PUT config ────────────────────────────────────────────────────────────────
router.put('/', async (req: Request, res: Response) => {
  try {
    const { school_id } = req.user!;
    const {
      email_notifications_enabled,
      notification_email, smtp_host, smtp_port, smtp_secure, smtp_user, smtp_pass,
    } = req.body;

    if (smtp_user && !smtp_pass) {
      // Keep existing password if not re-entered
      await pool.query(
        `UPDATE school_settings SET
           email_notifications_enabled = COALESCE($1, email_notifications_enabled),
           notification_email  = COALESCE($2, notification_email),
           notification_smtp_host = COALESCE($3, notification_smtp_host),
           notification_smtp_port = COALESCE($4, notification_smtp_port),
           notification_smtp_secure = COALESCE($5, notification_smtp_secure),
           notification_smtp_user = COALESCE($6, notification_smtp_user)
         WHERE school_id = $7`,
        [email_notifications_enabled ?? null, notification_email || null, smtp_host || null,
         smtp_port || null, smtp_secure ?? null, smtp_user || null, school_id]
      );
    } else {
      await pool.query(
        `UPDATE school_settings SET
           email_notifications_enabled = COALESCE($1, email_notifications_enabled),
           notification_email  = COALESCE($2, notification_email),
           notification_smtp_host = COALESCE($3, notification_smtp_host),
           notification_smtp_port = COALESCE($4, notification_smtp_port),
           notification_smtp_secure = COALESCE($5, notification_smtp_secure),
           notification_smtp_user = COALESCE($6, notification_smtp_user),
           notification_smtp_pass = CASE WHEN $7 IS NULL OR $7 = '' THEN notification_smtp_pass
                                          ELSE $8 END
         WHERE school_id = $9`,
        [email_notifications_enabled ?? null, notification_email || null, smtp_host || null,
         smtp_port || null, smtp_secure ?? null, smtp_user || null, smtp_pass || null,
         smtp_pass ? encryptCredential(smtp_pass) : null, school_id]
      );
    }

    return res.json({ success: true, message: 'Email configuration saved' });
  } catch (err) {
    console.error('[email-config PUT]', err);
    return res.status(500).json({ error: 'Failed to save email configuration' });
  }
});

// ── POST test ─────────────────────────────────────────────────────────────────
router.post('/test', async (req: Request, res: Response) => {
  try {
    const { school_id } = req.user!;
    const { to } = req.body;
    if (!to) return res.status(400).json({ error: 'A destination email (to) is required' });

    const cfg = await pool.query(
      `SELECT s.name AS school_name,
              ss.notification_email, ss.notification_smtp_host, ss.notification_smtp_port,
              ss.notification_smtp_secure, ss.notification_smtp_user, ss.notification_smtp_pass,
              ss.email_notifications_enabled
       FROM schools s LEFT JOIN school_settings ss ON ss.school_id = s.id
       WHERE s.id = $1`,
      [school_id]
    );
    const row = cfg.rows[0];
    if (!row?.notification_smtp_user || !row?.notification_smtp_pass) {
      return res.status(400).json({ error: 'SMTP not configured yet — save the mailbox settings first' });
    }

    const { decryptCredential } = await import('../../lib/credentialEncryption');
    const transporter = nodemailer.createTransport({
      host: row.notification_smtp_host || 'smtp.hostinger.com',
      port: row.notification_smtp_port || 465,
      secure: row.notification_smtp_secure !== false,
      auth: { user: row.notification_smtp_user, pass: decryptCredential(row.notification_smtp_pass) },
      tls: { rejectUnauthorized: false },
    });

    await transporter.sendMail({
      from: `"${row.school_name}" <${row.notification_email || row.notification_smtp_user}>`,
      to,
      subject: `${row.school_name} — test email from Oakit`,
      html: `<div style="font-family:Arial,sans-serif;padding:24px">
        <h2 style="color:#1B4332;margin:0 0 8px">Email configuration works</h2>
        <p style="color:#374151;margin:0">This is a test message. Parent and teacher notifications will now send from this mailbox.</p>
      </div>`,
    });
    return res.json({ success: true, message: `Test email sent to ${to}` });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Test send failed' });
  }
});

// ── GET /stats — budget usage + parent/teacher email adoption ─────────────────
router.get('/stats', async (req: Request, res: Response) => {
  try {
    const { school_id } = req.user!;
    const d = new Date();
    const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
    const key = `emailbudget:${school_id}:${ymd}`;
    let used = 0;
    try { used = parseInt((await redis.get(key)) || '0', 10); } catch {}

    // Parent email adoption
    const parents = await pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE email IS NOT NULL OR father_email IS NOT NULL OR mother_email IS NOT NULL)::int AS with_email,
         COUNT(*) FILTER (WHERE email IS NULL AND father_email IS NULL AND mother_email IS NULL)::int AS without_email,
         COUNT(*)::int AS total
       FROM parent_users WHERE school_id = $1 AND is_active = true`,
      [school_id]
    );

    // Teacher email adoption (teachers + principals)
    const teachers = await pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE u.email IS NOT NULL AND u.email != '')::int AS with_email,
         COUNT(*) FILTER (WHERE u.email IS NULL OR u.email = '')::int AS without_email,
         COUNT(*)::int AS total
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.school_id = $1 AND u.is_active = true
         AND r.name IN ('teacher','class teacher','supporting teacher','Center Head','principal')`,
      [school_id]
    );

    return res.json({
      used_today: used,
      daily_limit: DAILY_LIMIT,
      remaining: DAILY_LIMIT - used,
      parents: parents.rows[0],
      teachers: teachers.rows[0],
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load stats' });
  }
});

// ── GET /pending — parents and teachers with no email ─────────────────────────
router.get('/pending', async (req: Request, res: Response) => {
  try {
    const { school_id } = req.user!;
    const type = req.query.type as string; // 'parents' | 'teachers'

    if (type === 'teachers') {
      const r = await pool.query(
        `SELECT u.name, u.mobile, r.name AS role
         FROM users u JOIN roles r ON r.id = u.role_id
         WHERE u.school_id = $1 AND u.is_active = true
           AND (u.email IS NULL OR u.email = '')
           AND r.name IN ('teacher','class teacher','supporting teacher','Center Head','principal')
         ORDER BY r.name, u.name`,
        [school_id]
      );
      return res.json(r.rows);
    }

    // Parents (default)
    const r = await pool.query(
      `SELECT pu.name, pu.mobile,
              STRING_AGG(DISTINCT s.name, ', ') AS children
       FROM parent_users pu
       JOIN parent_student_links psl ON psl.parent_id = pu.id
       JOIN students s ON s.id = psl.student_id
       WHERE pu.school_id = $1 AND pu.is_active = true
         AND pu.email IS NULL AND pu.father_email IS NULL AND pu.mother_email IS NULL
       GROUP BY pu.id, pu.name, pu.mobile
       ORDER BY pu.name`,
      [school_id]
    );
    return res.json(r.rows);
  } catch (err) {
    console.error('[email-config/pending]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
