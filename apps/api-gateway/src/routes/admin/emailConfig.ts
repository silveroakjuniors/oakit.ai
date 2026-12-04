/**
 * Admin Email Notification Configuration (per school)
 *
 * GET  /api/v1/admin/email-config              — current config (password masked)
 * PUT  /api/v1/admin/email-config              — save config (password AES-encrypted)
 * POST /api/v1/admin/email-config/test         — send a test email
 * GET  /api/v1/admin/email-config/stats        — today's send budget usage
 * GET  /api/v1/admin/email-config/pending      — parents/teachers without email
 * POST /api/v1/admin/email-config/send-absence — manually send absence digest
 * POST /api/v1/admin/email-config/send-summary — manually send daily class summary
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
      `SELECT email_notifications_enabled, email_auto_send,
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
      email_notifications_enabled, email_auto_send,
      notification_email, smtp_host, smtp_port, smtp_secure, smtp_user, smtp_pass,
    } = req.body;

    if (smtp_user && !smtp_pass) {
      // Keep existing password if not re-entered
      await pool.query(
        `UPDATE school_settings SET
           email_notifications_enabled = COALESCE($1, email_notifications_enabled),
           email_auto_send = COALESCE($2, email_auto_send),
           notification_email  = COALESCE($3, notification_email),
           notification_smtp_host = COALESCE($4, notification_smtp_host),
           notification_smtp_port = COALESCE($5, notification_smtp_port),
           notification_smtp_secure = COALESCE($6, notification_smtp_secure),
           notification_smtp_user = COALESCE($7, notification_smtp_user)
         WHERE school_id = $8`,
        [email_notifications_enabled ?? null, email_auto_send ?? null,
         notification_email || null, smtp_host || null,
         smtp_port || null, smtp_secure ?? null, smtp_user || null, school_id]
      );
    } else {
      await pool.query(
        `UPDATE school_settings SET
           email_notifications_enabled = COALESCE($1, email_notifications_enabled),
           email_auto_send = COALESCE($2, email_auto_send),
           notification_email  = COALESCE($3, notification_email),
           notification_smtp_host = COALESCE($4, notification_smtp_host),
           notification_smtp_port = COALESCE($5, notification_smtp_port),
           notification_smtp_secure = COALESCE($6, notification_smtp_secure),
           notification_smtp_user = COALESCE($7, notification_smtp_user),
           notification_smtp_pass = CASE WHEN $8 IS NULL OR $8 = '' THEN notification_smtp_pass
                                          ELSE $9 END
         WHERE school_id = $10`,
        [email_notifications_enabled ?? null, email_auto_send ?? null,
         notification_email || null, smtp_host || null,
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

// ═══════════════════════════════════════════════════════════════════════════════
// SHARED DATA GATHERING — used by both preview and send for each email type
// ═══════════════════════════════════════════════════════════════════════════════

async function gatherAbsenceData(schoolId: string, sectionId: string, date: string) {
  // Absent students' parents (with emails)
  const absentRows = await pool.query(
    `SELECT DISTINCT pu.id AS parent_id, pu.email, st.name AS child_name
     FROM attendance_records ar
     JOIN students st ON st.id = ar.student_id
     JOIN parent_student_links psl ON psl.student_id = st.id
     JOIN parent_users pu ON pu.id = psl.parent_id
     WHERE ar.section_id = $1 AND ar.attend_date = $2 AND ar.school_id = $3
       AND ar.status = 'absent'
       AND pu.is_active = true
       AND pu.email IS NOT NULL AND pu.email_notifications_enabled = true`,
    [sectionId, date, schoolId]
  );

  // Class name
  const cls = await pool.query(
    `SELECT c.name AS class_name, s.label
     FROM sections s JOIN classes c ON c.id = s.class_id WHERE s.id = $1`,
    [sectionId]
  );
  const className = cls.rows[0]
    ? `${cls.rows[0].class_name} ${cls.rows[0].label || ''}`.trim() : 'Class';

  // Topics covered that day — fetch both label AND raw content
  const topics = await pool.query(
    `SELECT DISTINCT cc.topic_label, cc.content
     FROM day_plans dp
     JOIN curriculum_chunks cc ON cc.id = ANY(dp.chunk_ids)
     WHERE dp.section_id = $1 AND dp.plan_date = $2`,
    [sectionId, date]
  );
  const topicsCovered = topics.rows.map((t: any) => ({
    subject: 'Classwork',
    topic: t.topic_label || 'Daily activity',
  }));
  const topicContents: string[] = topics.rows.map((t: any) => t.content || '').filter(Boolean);

  // Homework for today
  const hw = await pool.query(
    `SELECT formatted_text, raw_text FROM teacher_homework
     WHERE section_id = $1 AND homework_date::date = $2::date
     ORDER BY created_at DESC`,
    [sectionId, date]
  );
  const homeworkItems = hw.rows.map((h: any) => ({
    subject: 'Homework',
    description: (h.formatted_text || h.raw_text || '').slice(0, 400),
  }));

  // Build specific help tips from the parsed content — no AI, just factual
  const topicNames: string[] = [];
  for (const raw of topicContents) {
    const lines = raw.split(/\n|---/).map((l: string) => l.trim()).filter(Boolean);
    for (const line of lines) {
      const colonIdx = line.indexOf(':');
      if (colonIdx < 1 || colonIdx > 25) continue;
      const subject = line.slice(0, colonIdx).trim();
      let detail = line.slice(colonIdx + 1).trim().replace(/^Pg\s*[\d–\-]+\s*[–\-]\s*/i, '').trim();
      if (subject && detail) topicNames.push(`${subject} — ${detail}`);
    }
  }
  if (topicNames.length === 0) {
    topicsCovered.forEach(t => { if (!t.topic.match(/week\s*\d+/i)) topicNames.push(t.topic); });
  }

  const helpTips = topicNames.length > 0
    ? `Spend 10–15 minutes at home going through these with your child: ${topicNames.slice(0, 4).join('; ')}. Use simple questions like "Can you show me?" or "What do you remember about this?" — that's all it takes to help them catch up.`
    : 'A gentle conversation about what their classmates did today and a quick look at today\'s homework will help your child settle back in tomorrow.';

  const parentEmails = [...new Set(absentRows.rows.map((r: any) => r.email))];
  const parentIds = [...new Set(absentRows.rows.map((r: any) => r.parent_id))];
  const absentChildNames = [...new Set(absentRows.rows.map((r: any) => r.child_name))];

  return {
    className, topicsCovered, topicContents, homeworkItems, helpTips,
    absentChildNames, parentEmails, parentIds,
    absentCount: absentRows.rows.length,
  };
}

async function gatherSummaryData(schoolId: string, sectionId: string, date: string) {
  // Topics from daily_completions on this date — fetch both topic_label AND raw content
  const completion = await pool.query(
    `SELECT covered_chunk_ids FROM daily_completions
     WHERE section_id = $1 AND completion_date = $2 AND school_id = $3`,
    [sectionId, date, schoolId]
  );

  const chunkIds: string[] = completion.rows[0]?.covered_chunk_ids || [];

  // Fetch both topic_label and content so we can parse real subject names
  const topics = chunkIds.length > 0 ? await pool.query(
    `SELECT topic_label, content FROM curriculum_chunks WHERE id = ANY($1::uuid[])`,
    [chunkIds]
  ) : { rows: [] };

  const topicsCovered = topics.rows.map((t: any) => ({
    subject: 'Classwork',
    topic: t.topic_label || 'Activity completed',
  }));
  // Raw content fields for AI parsing (strip "Week X Day Y" labels)
  const topicContents: string[] = topics.rows.map((t: any) => t.content || '').filter(Boolean);

  // Homework for the section that day (free text; homework_date is a timestamp)
  const hw = await pool.query(
    `SELECT formatted_text, raw_text FROM teacher_homework
     WHERE section_id = $1 AND homework_date::date = $2::date
     ORDER BY created_at DESC`,
    [sectionId, date]
  );
  const homeworkItems = hw.rows.map((h: any) => ({
    subject: 'Homework',
    description: (h.formatted_text || h.raw_text || '').slice(0, 400),
  }));

  // Class name (sections has `label`, not `section_label`)
  const classInfo = await pool.query(
    `SELECT c.name AS class_name, s.label
     FROM sections s JOIN classes c ON c.id = s.class_id WHERE s.id = $1`,
    [sectionId]
  );
  const className = classInfo.rows[0]
    ? `${classInfo.rows[0].class_name} ${classInfo.rows[0].label || ''}`.trim() : 'Class';

  // All parents with emails in this section
  const parents = await pool.query(
    `SELECT DISTINCT pu.id AS parent_id, pu.email, pu.father_email, pu.mother_email, pu.name AS parent_name
     FROM students st
     JOIN parent_student_links psl ON psl.student_id = st.id
     JOIN parent_users pu ON pu.id = psl.parent_id
     WHERE st.section_id = $1 AND st.school_id = $2
       AND pu.is_active = true AND pu.email_notifications_enabled = true
       AND (pu.email IS NOT NULL OR pu.father_email IS NOT NULL OR pu.mother_email IS NOT NULL)`,
    [sectionId, schoolId]
  );

  const emailSet = new Set<string>();
  const idSet = new Set<string>();
  const recipients: { name: string; emails: string[] }[] = [];
  for (const row of parents.rows) {
    const emails: string[] = [];
    if (row.email) { emailSet.add(row.email); emails.push(row.email); }
    if (row.father_email) { emailSet.add(row.father_email); emails.push(row.father_email); }
    if (row.mother_email) { emailSet.add(row.mother_email); emails.push(row.mother_email); }
    idSet.add(row.parent_id);
    recipients.push({ name: row.parent_name, emails });
  }

  return {
    className, topicsCovered, topicContents, homeworkItems, sectionId,
    parentEmails: [...emailSet], parentIds: [...idSet], recipients,
  };
}

// ── GET /preview — render email HTML without sending ─────────────────────────
router.get('/preview', async (req: Request, res: Response) => {
  try {
    const { school_id } = req.user!;
    const type = req.query.type as string;       // 'absence' | 'summary'
    const date = req.query.date as string;
    const section_id = req.query.section_id as string;

    if (!['absence', 'summary'].includes(type || '')) {
      return res.status(400).json({ error: 'type must be absence or summary' });
    }
    if (!date || !section_id) return res.status(400).json({ error: 'date and section_id are required' });

    const { renderAbsenceDigest, renderDailySummary, getSchoolName } = await import('../../lib/schoolMailer');
    const schoolName = await getSchoolName(school_id);

    if (type === 'absence') {
      const data = await gatherAbsenceData(school_id, section_id, date);
      if (data.parentEmails.length === 0) {
        return res.json({
          className: data.className, recipient_count: 0, subject: '', html: '',
          note: 'No absent children with registered parent emails for this date — nothing would be sent.',
        });
      }
      const rendered = await renderAbsenceDigest({
        schoolName, className: data.className, date,
        absentChildNames: data.absentChildNames,
        topicsCovered: data.topicsCovered, topicContents: data.topicContents,
        homeworkItems: data.homeworkItems, helpTips: data.helpTips,
        sectionId: section_id,
      });
      return res.json({
        type, className: data.className, date,
        recipient_count: data.parentEmails.length,
        emails: data.parentEmails,
        absent_children: data.absentChildNames,
        subject: rendered.subject, html: rendered.html,
      });
    }

    // summary
    const data = await gatherSummaryData(school_id, section_id, date);
    if (data.parentEmails.length === 0) {
      return res.json({
        className: data.className, recipient_count: 0, subject: '', html: '',
        note: 'No parents with registered emails in this section — nothing would be sent.',
      });
    }
    const rendered = await renderDailySummary({
      schoolName, className: data.className, date,
      topicsCovered: data.topicsCovered, topicContents: data.topicContents,
      homeworkItems: data.homeworkItems, fromAddress: undefined, sectionId: section_id,
    });
    return res.json({
      type, className: data.className, date,
      recipient_count: data.parentEmails.length,
      emails: data.parentEmails,
      recipients: data.recipients,
      subject: rendered.subject, html: rendered.html,
    });
  } catch (err: any) {
    console.error('[email-config preview]', err);
    return res.status(500).json({ error: err.message || 'Failed to build preview' });
  }
});

// ── GET /registered — parents/teachers WITH email (stats drill-down) ─────────
router.get('/registered', async (req: Request, res: Response) => {
  try {
    const { school_id } = req.user!;
    const type = req.query.type as string; // 'parents' | 'teachers'

    if (type === 'teachers') {
      const r = await pool.query(
        `SELECT u.name, u.mobile, u.email, r.name AS role
         FROM users u JOIN roles r ON r.id = u.role_id
         WHERE u.school_id = $1 AND u.is_active = true
           AND u.email IS NOT NULL AND u.email != ''
           AND r.name IN ('teacher','class teacher','supporting teacher','Center Head','principal')
         ORDER BY r.name, u.name`,
        [school_id]
      );
      return res.json(r.rows);
    }

    // Parents with email (any of primary/father/mother)
    const r = await pool.query(
      `SELECT pu.name, pu.mobile,
              COALESCE(pu.email, pu.father_email, pu.mother_email) AS email,
              pu.father_email, pu.mother_email,
              STRING_AGG(DISTINCT s.name, ', ') AS children
       FROM parent_users pu
       JOIN parent_student_links psl ON psl.parent_id = pu.id
       JOIN students s ON s.id = psl.student_id
       WHERE pu.school_id = $1 AND pu.is_active = true
         AND (pu.email IS NOT NULL OR pu.father_email IS NOT NULL OR pu.mother_email IS NOT NULL)
       GROUP BY pu.id, pu.name, pu.mobile, pu.email, pu.father_email, pu.mother_email
       ORDER BY pu.name`,
      [school_id]
    );
    return res.json(r.rows);
  } catch (err) {
    console.error('[email-config/registered]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── POST /send-absence — manually trigger absence digest for a date/section ──
router.post('/send-absence', async (req: Request, res: Response) => {
  try {
    const { school_id } = req.user!;
    const { date, section_id } = req.body;
    if (!date || !section_id) return res.status(400).json({ error: 'date and section_id are required' });

    const data = await gatherAbsenceData(school_id, section_id, date);

    if (data.parentEmails.length === 0) {
      return res.json({ success: true, message: 'No absent children with registered emails — nothing to send' });
    }

    const { sendClassAbsenceDigest } = await import('../../lib/schoolMailer');
    await sendClassAbsenceDigest({
      schoolId: school_id, className: data.className, date, sectionId: section_id,
      absentChildNames: data.absentChildNames,
      parentEmails: data.parentEmails, parentIds: data.parentIds,
      topicsCovered: data.topicsCovered, topicContents: data.topicContents,
      homeworkItems: data.homeworkItems, helpTips: data.helpTips,
    });

    return res.json({
      success: true,
      message: `Absence digest sent for ${data.className} on ${date} to ${data.parentEmails.length} email address(es)`,
    });
  } catch (err: any) {
    console.error('[send-absence]', err);
    return res.status(500).json({ error: err.message || 'Failed to send absence digest' });
  }
});

// ── POST /send-summary — manually trigger daily class summary for a date/section ──
router.post('/send-summary', async (req: Request, res: Response) => {
  try {
    const { school_id } = req.user!;
    const { date, section_id } = req.body;
    if (!date || !section_id) return res.status(400).json({ error: 'date and section_id are required' });

    const data = await gatherSummaryData(school_id, section_id, date);

    if (data.parentEmails.length === 0) {
      return res.json({ success: true, message: 'No parents with registered emails in this section' });
    }

    const { sendClassDailySummary } = await import('../../lib/schoolMailer');
    await sendClassDailySummary({
      schoolId: school_id, className: data.className, date, sectionId: section_id,
      topicsCovered: data.topicsCovered, topicContents: data.topicContents,
      homeworkItems: data.homeworkItems,
      parentEmails: data.parentEmails, parentIds: data.parentIds,
    });

    return res.json({
      success: true,
      message: `Daily summary sent for ${data.className} on ${date} to ${data.parentEmails.length} email address(es)`,
    });
  } catch (err: any) {
    console.error('[send-summary]', err);
    return res.status(500).json({ error: err.message || 'Failed to send daily summary' });
  }
});

export default router;
