/**
 * School Notification Mailer — BATCH architecture
 *
 * Email rules (Hostinger limits):
 *   - Max 100 recipients per message → use BCC (parents never see each other's addresses)
 *   - Max 100 messages per day per school → hard budget enforced in Redis
 *
 * Sending patterns:
 *   - Absence digest: ONE email per class/day, all absent-children's parents in BCC,
 *     includes what was covered + at-home help tips
 *   - Daily class summary: ONE email per class on completion, all parents BCC'd,
 *     with a note that content is in the Oakit portal
 *   - Announcements: ONE email per announcement, recipients BCC'd in chunks of 100
 *
 * Per-school SMTP config comes from school_settings (migration 136),
 * encrypted with CREDENTIAL_ENCRYPTION_KEY. Falls back to SCHOOL_SMTP_* env vars.
 */

import nodemailer, { Transporter } from 'nodemailer';
import { pool } from './db';
import { redis } from './redis';
import { decryptCredential } from './credentialEncryption';

const FRONTEND_URL = process.env.FRONTEND_URL || 'https://oakit.silveroakjuniors.in';
const DAILY_MESSAGE_LIMIT = 100;
const RECIPIENTS_PER_MESSAGE = 100;

// ── Transporter cache (per SMTP user) ────────────────────────────────────────
const _transporters = new Map<string, Transporter>();

interface SmtpConfig { host: string; port: number; secure: boolean; user: string; pass: string; }

async function getSchoolSmtp(schoolId: string): Promise<{ smtp: SmtpConfig | null; from: string; schoolName: string; enabled: boolean }> {
  try {
    const r = await pool.query(
      `SELECT s.name,
              ss.email_notifications_enabled,
              ss.notification_email, ss.notification_smtp_host, ss.notification_smtp_port,
              ss.notification_smtp_secure, ss.notification_smtp_user, ss.notification_smtp_pass,
              ss.school_email
       FROM schools s
       LEFT JOIN school_settings ss ON ss.school_id = s.id
       WHERE s.id = $1`,
      [schoolId]
    );
    const row = r.rows[0];
    if (!row) return { smtp: null, from: '', schoolName: 'School', enabled: false };
    if (row.email_notifications_enabled === false) {
      return { smtp: null, from: '', schoolName: row.name, enabled: false };
    }

    // Per-school config first
    if (row.notification_smtp_user && row.notification_smtp_pass) {
      return {
        smtp: {
          host: row.notification_smtp_host || 'smtp.hostinger.com',
          port: row.notification_smtp_port || 465,
          secure: row.notification_smtp_secure !== false,
          user: row.notification_smtp_user,
          pass: decryptCredential(row.notification_smtp_pass),
        },
        from: row.notification_email || row.school_email || row.notification_smtp_user,
        schoolName: row.name, enabled: true,
      };
    }

    // Env fallback (shared platform mailbox)
    const envUser = process.env.SCHOOL_SMTP_USER || process.env.SMTP_USER;
    const envPass = process.env.SCHOOL_SMTP_PASS || process.env.SMTP_PASS;
    const host = process.env.SMTP_HOST;
    if (host && envUser && envPass) {
      return {
        smtp: { host, port: parseInt(process.env.SMTP_PORT || '465', 10), secure: process.env.SMTP_SECURE !== 'false', user: envUser, pass: envPass },
        from: envUser, schoolName: row.name, enabled: true,
      };
    }
    return { smtp: null, from: '', schoolName: row.name, enabled: false };
  } catch (err) {
    console.error('[schoolMailer] config load failed:', (err as any).message);
    return { smtp: null, from: '', schoolName: 'School', enabled: false };
  }
}

function getTransporter(smtp: SmtpConfig): Transporter | null {
  const key = `${smtp.user}@${smtp.host}`;
  if (_transporters.has(key)) return _transporters.get(key)!;
  try {
    const t = nodemailer.createTransport({
      host: smtp.host, port: smtp.port, secure: smtp.secure,
      auth: { user: smtp.user, pass: smtp.pass },
      tls: { rejectUnauthorized: false },
    });
    _transporters.set(key, t);
    return t;
  } catch (err) {
    console.error('[schoolMailer] transporter failed:', (err as any).message);
    return null;
  }
}

// ── Daily message budget (100 per school per day) ────────────────────────────
function budgetKey(schoolId: string): string {
  const d = new Date();
  const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  return `emailbudget:${schoolId}:${ymd}`;
}

async function budgetRemaining(schoolId: string): Promise<number> {
  try {
    const used = parseInt((await redis.get(budgetKey(schoolId))) || '0', 10);
    return Math.max(0, DAILY_MESSAGE_LIMIT - used);
  } catch { return DAILY_MESSAGE_LIMIT; }
}

async function budgetConsume(schoolId: string, count = 1): Promise<void> {
  try {
    const key = budgetKey(schoolId);
    const n = await redis.incrby(key, count);
    if (n === count) await redis.expire(key, 172800); // 48h TTL on first increment
  } catch {}
}

// ── Core batch send: one message, recipients in BCC (≤100) ───────────────────
async function sendBatch(opts: {
  schoolId: string; schoolName: string; from: string; smtp: SmtpConfig;
  bcc: string[]; subject: string; html: string; eventType: string;
  recipientIds?: string[]; // for the notification log
}): Promise<number> { // returns messages sent
  const t = getTransporter(opts.smtp);
  if (!t) return 0;

  // Chunk recipients — each message ≤ 100 BCC
  const chunks: string[][] = [];
  for (let i = 0; i < opts.bcc.length; i += RECIPIENTS_PER_MESSAGE) {
    chunks.push(opts.bcc.slice(i, i + RECIPIENTS_PER_MESSAGE));
  }

  let sent = 0;
  for (const chunk of chunks) {
    if (await budgetRemaining(opts.schoolId) <= 0) {
      console.warn(`[schoolMailer] daily limit reached for school ${opts.schoolId} — ${opts.bcc.length - (sent * RECIPIENTS_PER_MESSAGE)} recipients skipped`);
      break;
    }
    try {
      await t.sendMail({
        from: `"${opts.schoolName}" <${opts.from}>`,
        to: opts.from,            // sender as To; all parents in BCC
        bcc: chunk,
        subject: opts.subject,
        html: opts.html,
      });
      sent++;
      await budgetConsume(opts.schoolId);
    } catch (err) {
      console.error(`[schoolMailer] batch send failed (${opts.eventType}):`, (err as any).message);
    }
  }

  // Log recipients for audit
  if (opts.recipientIds && opts.recipientIds.length > 0) {
    try {
      for (const rid of opts.recipientIds) {
        await pool.query(
          `INSERT INTO email_notification_log (school_id, recipient_id, recipient_type, email, event_type)
           SELECT $1, $2, 'parent', '(bcc)', $3`,
          [opts.schoolId, rid, opts.eventType]
        ).catch(() => {});
      }
    } catch {}
  }
  return sent;
}

// ── Template wrapper ───────────────────────────────────────────────────────────
function wrap(schoolName: string, body: string): string {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;font-family:'Segoe UI',Arial,sans-serif;background:#F7F8FA">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#F7F8FA;padding:24px 16px">
<tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,0.07)">
<tr><td style="background:#1B4332;padding:22px 30px">
  <span style="font-size:19px;font-weight:900;color:#fff;letter-spacing:-0.5px">${schoolName}</span>
  <span style="display:block;font-size:10px;color:rgba(255,255,255,0.45);margin-top:3px;letter-spacing:1.5px;text-transform:uppercase">Class Update</span>
</td></tr>
<tr><td style="padding:30px">${body}</td></tr>
<tr><td style="background:#F7F8FA;padding:16px 30px;border-top:1px solid #EEEEEE">
  <p style="margin:0;font-size:11px;color:#9CA3AF;line-height:1.5">This is an automated update from ${schoolName} via <strong>Oakit</strong>.
  You receive this because your child studies with us. All parents of this update are hidden from each other.</p>
</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
}

function dateLabel(d: string): string {
  return new Date(d + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function topicsTable(topics: { subject: string; topic: string; notes?: string }[]): string {
  if (!topics.length) return `<p style="margin:0;font-size:14px;color:#6B7280">No specific topics were recorded for today.</p>`;
  return `
  <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #E5E7EB;border-radius:12px;border-collapse:separate;overflow:hidden">
    <tr style="background:#1B4332">
      <th style="padding:10px 14px;font-size:11px;font-weight:700;color:#fff;text-align:left;text-transform:uppercase;letter-spacing:0.5px">Subject</th>
      <th style="padding:10px 14px;font-size:11px;font-weight:700;color:#fff;text-align:left;text-transform:uppercase;letter-spacing:0.5px">What we covered</th>
    </tr>
    ${topics.map((t, i) => `
    <tr style="background:${i % 2 ? '#F9FAFB' : '#fff'}">
      <td style="padding:10px 14px;font-size:13px;font-weight:600;color:#374151;border-bottom:1px solid #F3F4F6">${t.subject}</td>
      <td style="padding:10px 14px;font-size:13px;color:#6B7280;border-bottom:1px solid #F3F4F6">${t.topic}</td>
    </tr>`).join('')}
  </table>`;
}

// ═══════════════════════════════════════════════════════════════════════════════
// RENDERERS — build subject + html without sending (used by preview and send)
// ═══════════════════════════════════════════════════════════════════════════════

export function renderAbsenceDigest(opts: {
  schoolName: string; className: string; date: string;
  absentChildNames: string[]; topicsCovered: { subject: string; topic: string }[];
  helpTips: string;
}): { subject: string; html: string } {
  const body = `
    <h2 style="margin:0 0 6px;font-size:19px;color:#111827;font-weight:900">Your ward was absent today</h2>
    <p style="margin:0 0 22px;font-size:13px;color:#6B7280">${dateLabel(opts.date)} &bull; Class <strong>${opts.className}</strong></p>

    <div style="background:#FEF2F2;border:1px solid #FECACA;border-radius:12px;padding:18px;margin-bottom:24px">
      <p style="margin:0 0 10px;font-size:14px;color:#991B1B;font-weight:600">
        We noticed your child was marked <strong>absent</strong> for class today.
        We missed having them with us!
      </p>
      <p style="margin:0;font-size:13px;color:#6B7280">
        ${opts.absentChildNames.length} child${opts.absentChildNames.length > 1 ? 'ren were' : ' was'} absent from ${opts.className} today.
        This notice has been sent to all parents of absent children.
      </p>
    </div>

    <h3 style="margin:0 0 10px;font-size:15px;color:#111827;font-weight:800">What we did in class today</h3>
    ${topicsTable(opts.topicsCovered)}

    ${opts.topicsCovered.length > 0 ? `
    <div style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:12px;padding:18px;margin-top:20px">
      <p style="margin:0 0 6px;font-size:11px;font-weight:700;color:#065F46;text-transform:uppercase;letter-spacing:0.5px">How you can help at home</p>
      <p style="margin:0;font-size:13px;color:#374151;line-height:1.6">${opts.helpTips}</p>
    </div>` : ''}

    <div style="margin-top:24px">
      <a href="${FRONTEND_URL}/parent" style="display:inline-block;background:#1B4332;color:#fff;font-size:13px;font-weight:700;padding:11px 22px;border-radius:10px;text-decoration:none">See full details in the Parent Portal</a>
    </div>
  `;

  return {
    subject: `Absence notice - ${opts.className} - ${new Date(opts.date + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} | ${opts.schoolName}`,
    html: wrap(opts.schoolName, body),
  };
}

export function renderDailySummary(opts: {
  schoolName: string; className: string; date: string;
  topicsCovered: { subject: string; topic: string }[];
  homeworkItems: { subject: string; description: string }[];
}): { subject: string; html: string } {
  const hwHtml = opts.homeworkItems.length > 0 ? `
    <div style="background:#FFF7ED;border:1px solid #FED7AA;border-radius:12px;padding:18px;margin-top:20px">
      <p style="margin:0 0 10px;font-size:11px;font-weight:700;color:#92400E;text-transform:uppercase;letter-spacing:0.5px">Today's Homework</p>
      ${opts.homeworkItems.map(h => `
        <p style="margin:0 0 8px;font-size:13px;color:#374151"><strong>${h.subject}:</strong> ${h.description}</p>`).join('')}
    </div>` : '';

  const body = `
    <h2 style="margin:0 0 6px;font-size:19px;color:#111827;font-weight:900">Today in class</h2>
    <p style="margin:0 0 22px;font-size:13px;color:#6B7280">${dateLabel(opts.date)} &bull; Class <strong>${opts.className}</strong></p>

    ${topicsTable(opts.topicsCovered)}
    ${hwHtml}

    <div style="background:#EFF6FF;border:1px solid #BFDBFE;border-radius:12px;padding:16px;margin-top:20px">
      <p style="margin:0;font-size:13px;color:#1E40AF">
        The full content, photos and activities from today's class are available in the
        <strong>Oakit parent portal</strong> — log in anytime to see everything in detail.
      </p>
    </div>

    <div style="margin-top:24px">
      <a href="${FRONTEND_URL}/parent" style="display:inline-block;background:#1B4332;color:#fff;font-size:13px;font-weight:700;padding:11px 22px;border-radius:10px;text-decoration:none">Open Parent Portal</a>
    </div>
  `;

  return {
    subject: `What we did today - ${opts.className} | ${opts.schoolName}`,
    html: wrap(opts.schoolName, body),
  };
}

// ── School display name (for previews) ───────────────────────────────────────
export async function getSchoolName(schoolId: string): Promise<string> {
  try {
    const r = await pool.query('SELECT name FROM schools WHERE id = $1', [schoolId]);
    return r.rows[0]?.name || 'School';
  } catch { return 'School'; }
}

// ═══════════════════════════════════════════════════════════════════════════════
// 1. ABSENCE DIGEST — one email per class, all absent children's parents BCC'd
// ═══════════════════════════════════════════════════════════════════════════════
export async function sendClassAbsenceDigest(opts: {
  schoolId: string; className: string; date: string;
  absentChildNames: string[]; parentEmails: string[]; parentIds: string[];
  topicsCovered: { subject: string; topic: string }[];
  helpTips: string;
}): Promise<void> {
  const cfg = await getSchoolSmtp(opts.schoolId);
  if (!cfg.enabled || !cfg.smtp || opts.parentEmails.length === 0) return;

  const rendered = renderAbsenceDigest({
    schoolName: cfg.schoolName, className: opts.className, date: opts.date,
    absentChildNames: opts.absentChildNames, topicsCovered: opts.topicsCovered, helpTips: opts.helpTips,
  });

  await sendBatch({
    schoolId: opts.schoolId, schoolName: cfg.schoolName, from: cfg.from, smtp: cfg.smtp,
    bcc: opts.parentEmails, recipientIds: opts.parentIds,
    subject: rendered.subject, html: rendered.html,
    eventType: 'attendance_absence',
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
// 2. DAILY CLASS SUMMARY — one email per class on completion, all parents BCC'd
// ═══════════════════════════════════════════════════════════════════════════════
export async function sendClassDailySummary(opts: {
  schoolId: string; className: string; date: string;
  topicsCovered: { subject: string; topic: string }[];
  homeworkItems: { subject: string; description: string }[];
  parentEmails: string[]; parentIds: string[];
}): Promise<void> {
  if (opts.parentEmails.length === 0) return;
  const cfg = await getSchoolSmtp(opts.schoolId);
  if (!cfg.enabled || !cfg.smtp) return;

  const rendered = renderDailySummary({
    schoolName: cfg.schoolName, className: opts.className, date: opts.date,
    topicsCovered: opts.topicsCovered, homeworkItems: opts.homeworkItems,
  });

  await sendBatch({
    schoolId: opts.schoolId, schoolName: cfg.schoolName, from: cfg.from, smtp: cfg.smtp,
    bcc: opts.parentEmails, recipientIds: opts.parentIds,
    subject: rendered.subject, html: rendered.html,
    eventType: 'daily_summary',
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
// 3. SCHOOL ANNOUNCEMENT — one email, recipients BCC'd in chunks of 100
// ═══════════════════════════════════════════════════════════════════════════════
export async function sendAnnouncementBatch(opts: {
  schoolId: string; title: string; body: string; postedBy: string;
  recipients: { email: string; id: string; type: 'parent' | 'teacher' }[];
}): Promise<void> {
  const cfg = await getSchoolSmtp(opts.schoolId);
  if (!cfg.enabled || !cfg.smtp || opts.recipients.length === 0) return;

  const body_html = `
    <h2 style="margin:0 0 6px;font-size:19px;color:#111827;font-weight:900">${opts.title}</h2>
    <p style="margin:0 0 20px;font-size:13px;color:#6B7280">From: ${opts.postedBy}</p>
    <div style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:12px;padding:20px">
      <p style="margin:0;font-size:14px;color:#374151;line-height:1.7">${opts.body}</p>
    </div>
  `;

  // Group by type so the log records correctly
  const emails = opts.recipients.map(r => r.email);
  const sent = await sendBatch({
    schoolId: opts.schoolId, schoolName: cfg.schoolName, from: cfg.from, smtp: cfg.smtp,
    bcc: emails,
    subject: `${cfg.schoolName}: ${opts.title}`,
    html: wrap(cfg.schoolName, body_html),
    eventType: 'announcement',
    recipientIds: opts.recipients.filter(r => r.type === 'parent').map(r => r.id),
  });
  console.log(`[schoolMailer] announcement "${opts.title}" delivered to ${sent} message batch(es), ${emails.length} recipients`);
}

// ═══════════════════════════════════════════════════════════════════════════════
// 4. CUSTOM COMPOSED EMAIL — admin-written email with attachments
// ═══════════════════════════════════════════════════════════════════════════════
export async function sendCustomEmail(opts: {
  schoolId: string;
  subject: string;
  html: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  attachments?: { filename: string; path: string }[];
}): Promise<{ sent: number; totalRecipients: number }> {
  const cfg = await getSchoolSmtp(opts.schoolId);
  const t = cfg.enabled && cfg.smtp ? getTransporter(cfg.smtp) : null;
  if (!t) throw new Error('School email is not configured — save the mailbox settings first.');

  const to = (opts.to || []).filter(Boolean);
  const cc = (opts.cc || []).filter(Boolean);
  const bcc = (opts.bcc || []).filter(Boolean);
  const totalRecipients = to.length + cc.length + bcc.length;
  if (totalRecipients === 0) throw new Error('No recipients selected');

  // Hostinger: max 100 recipients per message. Split BCC into chunks.
  const BCC_CHUNK = Math.max(1, 100 - to.length - cc.length);
  const bccChunks: string[][] = [];
  for (let i = 0; i < bcc.length; i += BCC_CHUNK) {
    bccChunks.push(bcc.slice(i, i + BCC_CHUNK));
  }
  if (bccChunks.length === 0) bccChunks.push([]);

  let sent = 0;
  for (let i = 0; i < bccChunks.length; i++) {
    if (await budgetRemaining(opts.schoolId) <= 0) {
      throw new Error(`Daily send limit reached (100 messages). ${sent} message(s) were sent before the limit hit.`);
    }
    try {
      await t.sendMail({
        from: `"${cfg.schoolName}" <${cfg.from}>`,
        to: i === 0 && to.length > 0 ? to : [cfg.from],   // first message carries the real To
        cc: i === 0 && cc.length > 0 ? cc : undefined,
        bcc: bccChunks[i],
        subject: opts.subject,
        html: opts.html,
        attachments: opts.attachments,
      });
      sent++;
      await budgetConsume(opts.schoolId);
    } catch (err: any) {
      throw new Error(`SMTP send failed: ${err.message}`);
    }
  }
  return { sent, totalRecipients };
}
