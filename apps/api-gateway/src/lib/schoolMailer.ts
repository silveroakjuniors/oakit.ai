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
    if (!n) console.warn('[schoolMailer] budget increment returned null — Redis incrby may not be available');
  } catch (err) {
    console.error('[schoolMailer] budgetConsume failed:', (err as any).message);
  }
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
           VALUES ($1, $2, 'parent', '(bcc)', $3)`,
          [opts.schoolId, rid, opts.eventType]
        );
      }
    } catch (err) {
      console.error('[schoolMailer] log insert failed:', (err as any).message);
    }
  }
  return sent;
}

// ── Template wrapper ───────────────────────────────────────────────────────────
function wrap(schoolName: string, body: string, fromAddress?: string): string {
  const unmonitoredNote = fromAddress
    ? `<p style="margin:4px 0 0;font-size:10px;color:#9CA3AF;font-style:italic">This mailbox (${fromAddress}) is not monitored — replies to this email may not be responded to.</p>`
    : '';
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;font-family:'Segoe UI',Arial,sans-serif;background:#F7F8FA">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#F7F8FA;padding:24px 16px">
<tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,0.07)">
<tr><td style="background:linear-gradient(135deg,#1B4332 0%,#2d6a4f 100%);padding:22px 30px">
  <span style="font-size:20px;font-weight:900;color:#fff;letter-spacing:-0.5px">${schoolName}</span>
  <span style="display:block;font-size:10px;color:rgba(255,255,255,0.5);margin-top:3px;letter-spacing:1.5px;text-transform:uppercase">Class Update from Oakit</span>
</td></tr>
<tr><td style="padding:30px">${body}</td></tr>
<tr><td style="background:#F7F8FA;padding:16px 30px;border-top:2px solid #E8960C20">
  <p style="margin:0 0 4px;font-size:11px;color:#6B7280;line-height:1.5;font-style:italic">
    All parents receiving this email are hidden from each other (BCC).
  </p>
  <p style="margin:0 0 4px;font-size:11px;color:#9CA3AF;line-height:1.5">
    This is an automated message from <strong>${schoolName}</strong> via <strong>Oakit</strong>. You receive this because your child studies with us.
  </p>
  ${unmonitoredNote}
</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
}

function dateLabel(d: string): string {
  return new Date(d + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

/**
 * Parse a curriculum chunk's raw content field into subject → topic pairs.
 * Content format: "English: Pg 2 – Alphabet A\nMaths: Big & Small\n---"
 * Returns e.g. [{ subject: 'English', topic: 'Alphabet A (Pg 2)' }, ...]
 */
function parseChunkContent(rawContent: string): { subject: string; topic: string }[] {
  if (!rawContent) return [];
  const lines = rawContent.split(/\n|---/).map(l => l.trim()).filter(Boolean);
  const result: { subject: string; topic: string }[] = [];
  for (const line of lines) {
    const colonIdx = line.indexOf(':');
    if (colonIdx < 1 || colonIdx > 25) continue; // skip non-subject lines
    const subject = line.slice(0, colonIdx).trim();
    let detail = line.slice(colonIdx + 1).trim();
    // Strip page numbers like "Pg 2 – " prefix, keep the concept
    detail = detail.replace(/^Pg\s*[\d–\-]+\s*[–\-]\s*/i, '').trim();
    if (subject && detail) result.push({ subject, topic: detail });
  }
  return result;
}

/**
 * Generate a human-friendly summary of what was taught using AI.
 * Falls back to the raw parsed topics if AI is unavailable.
 */
async function aiSummariseTopics(
  topics: { subject: string; topic: string }[],
  className: string,
  schoolName: string
): Promise<string> {
  if (topics.length === 0) return '';
  const topicList = topics.map(t => `${t.subject}: ${t.topic}`).join(', ');
  try {
    const AI_URL = process.env.AI_SERVICE_URL || 'http://localhost:8000';
    const prompt = `You are summarising a preschool class update for parents of ${className} at ${schoolName}.
Write a friendly 2–3 sentence summary of what the children worked on today, based on these topics: ${topicList}.
Keep it warm, parent-friendly and specific. No headings, no bullet points. Just flowing sentences.`;
    const res = await (await import('node-fetch')).default(`${AI_URL}/internal/generate-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, student_name: className, structured: false }),
      signal: AbortSignal.timeout(8000),
    });
    const data = await (res as any).json() as any;
    const text = (data?.response || '').trim();
    if (text && text.length > 20) return text;
  } catch {}
  // Fallback: compose a simple sentence
  return `Today in ${className}, the children worked on ${topics.map(t => t.topic).join(', ')}.`;
}

function topicsTable(topics: { subject: string; topic: string; notes?: string }[]): string {
  if (!topics.length) return `<p style="margin:0;font-size:14px;color:#6B7280">No specific topics were recorded for today.</p>`;
  return `
  <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #E5E7EB;border-radius:12px;border-collapse:separate;overflow:hidden">
    <tr style="background:linear-gradient(135deg,#1B4332,#2d6a4f)">
      <th style="padding:10px 14px;font-size:11px;font-weight:700;color:#fff;text-align:left;text-transform:uppercase;letter-spacing:0.5px;width:35%">Subject</th>
      <th style="padding:10px 14px;font-size:11px;font-weight:700;color:#fff;text-align:left;text-transform:uppercase;letter-spacing:0.5px">What we covered today</th>
    </tr>
    ${topics.map((t, i) => `
    <tr style="background:${i % 2 ? '#F9FAFB' : '#fff'}">
      <td style="padding:10px 14px;font-size:13px;font-weight:700;color:#1B4332;border-bottom:1px solid #F3F4F6">${t.subject}</td>
      <td style="padding:10px 14px;font-size:13px;color:#374151;border-bottom:1px solid #F3F4F6">${t.topic}</td>
    </tr>`).join('')}
  </table>`;
}

/** Build the feed/photos link for a section on a given date */
async function getDriveFolderUrl(sectionId: string, schoolId: string, date: string): Promise<string> {
  try {
    // Get the Drive file IDs for feed images uploaded for this section on this date
    const r = await pool.query(
      `SELECT DISTINCT
              al.metadata->>'drive_url' AS drive_url,
              al.metadata->>'folder_path' AS folder_path
       FROM audit_logs al
       WHERE al.school_id = $1
         AND al.action = 'upload_photo'
         AND al.storage_path LIKE 'google_drive:%'
         AND al.metadata->>'folder_path' NOT LIKE 'Social%'
         AND DATE(al.created_at AT TIME ZONE 'Asia/Kolkata') = $2::date
         AND al.actor_id IN (
           SELECT DISTINCT u.id FROM users u
           WHERE u.id = (SELECT class_teacher_id FROM sections WHERE id = $3)
              OR u.id IN (SELECT teacher_id FROM teacher_sections WHERE section_id = $3)
         )
       LIMIT 1`,
      [schoolId, date, sectionId]
    );

    if (r.rows.length > 0 && r.rows[0].folder_path) {
      // Construct a Drive search URL for the folder path pattern
      const folderPath = r.rows[0].folder_path;
      // The folder_path is like "Oaklets_Nursery_C/2026-12-03/Photos"
      // We want the parent folder: "Oaklets_Nursery_C/2026-12-03"
      const parentPath = folderPath.replace(/\/(Photos|Videos)$/, '');
      // Can't get folder URL directly without the folder ID — return a Drive search
      // Instead, return the first file's direct URL and suggest viewing in Drive
      if (r.rows[0].drive_url) return r.rows[0].drive_url;
    }

    // Fallback: query feed_post_images for the first image of today's post
    const img = await pool.query(
      `SELECT fpi.storage_path
       FROM feed_post_images fpi
       JOIN feed_posts fp ON fp.id = fpi.post_id
       WHERE fp.section_id = $1 AND fp.school_id = $2
         AND DATE(fp.created_at AT TIME ZONE 'Asia/Kolkata') = $3::date
         AND fpi.media_type = 'image'
       LIMIT 1`,
      [sectionId, schoolId, date]
    );

    if (img.rows.length > 0) {
      const fileId = img.rows[0].storage_path?.replace('google_drive:', '');
      if (fileId) return `https://drive.google.com/file/d/${fileId}/view?usp=sharing`;
    }
  } catch {}
  return '';
}

/** Build the feed/photos link for a section on a given date */
function feedLink(sectionId: string, date: string): string {
  return `${FRONTEND_URL}/parent?tab=feed&section=${sectionId}&date=${date}`;
}

// ═══════════════════════════════════════════════════════════════════════════════
// RENDERERS — build subject + html without sending (used by preview and send)
// ═══════════════════════════════════════════════════════════════════════════════

export async function renderAbsenceDigest(opts: {
  schoolName: string; className: string; date: string;
  absentChildNames: string[];
  topicsCovered: { subject: string; topic: string }[];
  topicContents?: string[];
  homeworkItems?: { subject: string; description: string }[];
  helpTips: string; fromAddress?: string; sectionId?: string; driveUrl?: string;
}): Promise<{ subject: string; html: string }> {
  const feedUrl = opts.driveUrl || (opts.sectionId ? feedLink(opts.sectionId, opts.date) : `${FRONTEND_URL}/parent`);
  const feedButtonLabel = opts.driveUrl ? 'View Class Photos on Google Drive' : 'View Today\'s Class Photos';

  // Parse raw content to get real subject names (same logic as summary)
  let parsedTopics = opts.topicsCovered;
  if (opts.topicContents && opts.topicContents.length > 0) {
    const fromContent: { subject: string; topic: string }[] = [];
    for (const raw of opts.topicContents) {
      const parsed = parseChunkContent(raw);
      fromContent.push(...parsed);
    }
    if (fromContent.length > 0) parsedTopics = fromContent;
  }
  const seen = new Set<string>();
  parsedTopics = parsedTopics.filter(t => {
    const key = `${t.subject}:${t.topic}`;
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });

  const hwHtml = (opts.homeworkItems || []).length > 0 ? `
    <div style="background:#FFF7ED;border-left:4px solid #E8960C;border-radius:0 10px 10px 0;padding:16px 18px;margin-top:20px">
      <p style="margin:0 0 10px;font-size:11px;font-weight:700;color:#E8960C;text-transform:uppercase;letter-spacing:0.5px">Today's Homework — your child will need to complete this</p>
      ${(opts.homeworkItems || []).map(h => `
        <p style="margin:0 0 6px;font-size:13px;color:#374151"><strong style="color:#1B4332">${h.subject}:</strong> ${h.description}</p>`).join('')}
    </div>` : '';

  const body = `
    <h2 style="margin:0 0 6px;font-size:19px;color:#1B4332;font-weight:900">Your ward was absent today</h2>
    <p style="margin:0 0 20px;font-size:13px;color:#6B7280">${dateLabel(opts.date)} &bull; <strong style="color:#1B4332">${opts.className}</strong></p>

    <div style="background:#FEF2F2;border-left:4px solid #DC2626;border-radius:0 10px 10px 0;padding:16px 18px;margin-bottom:24px">
      <p style="margin:0 0 8px;font-size:14px;color:#991B1B;font-weight:700">
        Your child was marked absent for class today. We missed having them with us!
      </p>
      <p style="margin:0;font-size:12px;color:#DC2626;font-style:italic">
        This notice has been shared with the parents of all absent children. All recipients are hidden from each other.
      </p>
    </div>

    <h3 style="margin:0 0 10px;font-size:13px;color:#1B4332;font-weight:800;text-transform:uppercase;letter-spacing:0.5px">Topics your child missed today</h3>
    ${topicsTable(parsedTopics)}

    ${hwHtml}

    ${parsedTopics.length > 0 ? `
    <div style="background:#F0FDF4;border-left:4px solid #E8960C;border-radius:0 10px 10px 0;padding:16px 18px;margin-top:20px">
      <p style="margin:0 0 6px;font-size:11px;font-weight:700;color:#E8960C;text-transform:uppercase;letter-spacing:0.5px">How you can help at home</p>
      <p style="margin:0;font-size:13px;color:#374151;line-height:1.7">${opts.helpTips}</p>
    </div>` : ''}

    <div style="background:#F7F8FA;border:1px solid #E5E7EB;border-radius:12px;padding:16px 18px;margin-top:20px">
      <p style="margin:0 0 8px;font-size:13px;color:#374151;">
        Photos and activities from today's class are available on Google Drive.
      </p>
      <p style="margin:0 0 12px;font-size:11px;color:#9CA3AF;font-style:italic;">
        Please download photos you wish to keep — they are periodically removed to manage storage.
      </p>
      <a href="${feedUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#1B4332;color:#fff;font-size:12px;font-weight:700;padding:10px 20px;border-radius:8px;text-decoration:none;margin-right:8px;">
        ${feedButtonLabel}
      </a>
      <a href="${FRONTEND_URL}/parent" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#E8960C;color:#fff;font-size:12px;font-weight:700;padding:10px 20px;border-radius:8px;text-decoration:none;">
        Open Parent Portal
      </a>
    </div>
  `;

  return {
    subject: `Absence notice — ${opts.className} | ${new Date(opts.date + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} | ${opts.schoolName}`,
    html: wrap(opts.schoolName, body, opts.fromAddress),
  };
}

export async function renderDailySummary(opts: {
  schoolName: string; className: string; date: string;
  topicsCovered: { subject: string; topic: string }[];
  topicContents?: string[];
  homeworkItems: { subject: string; description: string }[];
  fromAddress?: string; sectionId?: string; driveUrl?: string;
}): Promise<{ subject: string; html: string }> {
  // Parse raw content to get real subject names (not "Week X Day Y")
  let parsedTopics = opts.topicsCovered;
  if (opts.topicContents && opts.topicContents.length > 0) {
    const fromContent: { subject: string; topic: string }[] = [];
    for (const raw of opts.topicContents) {
      const parsed = parseChunkContent(raw);
      fromContent.push(...parsed);
    }
    if (fromContent.length > 0) parsedTopics = fromContent;
  }

  // Deduplicate subjects
  const seen = new Set<string>();
  parsedTopics = parsedTopics.filter(t => {
    const key = `${t.subject}:${t.topic}`;
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });

  // AI-generated summary paragraph
  const aiSummary = await aiSummariseTopics(parsedTopics, opts.className, opts.schoolName);

  const feedUrl = opts.driveUrl || (opts.sectionId ? feedLink(opts.sectionId, opts.date) : `${FRONTEND_URL}/parent`);
  const feedButtonLabel = opts.driveUrl ? 'View Class Photos on Google Drive' : 'View Today\'s Photos';

  const hwHtml = opts.homeworkItems.length > 0 ? `
    <div style="background:#FFF7ED;border-left:4px solid #E8960C;border-radius:0 10px 10px 0;padding:16px 18px;margin-top:20px">
      <p style="margin:0 0 10px;font-size:11px;font-weight:700;color:#E8960C;text-transform:uppercase;letter-spacing:0.5px">Today's Homework</p>
      ${opts.homeworkItems.map(h => `
        <p style="margin:0 0 6px;font-size:13px;color:#374151"><strong style="color:#1B4332">${h.subject}:</strong> ${h.description}</p>`).join('')}
    </div>` : '';

  const body = `
    <h2 style="margin:0 0 6px;font-size:19px;color:#1B4332;font-weight:900">Today in class</h2>
    <p style="margin:0 0 20px;font-size:13px;color:#6B7280">${dateLabel(opts.date)} &bull; <strong style="color:#1B4332">${opts.className}</strong></p>

    ${aiSummary ? `
    <div style="background:#F0FDF4;border-left:4px solid #1B4332;border-radius:0 10px 10px 0;padding:16px 18px;margin-bottom:20px">
      <p style="margin:0 0 4px;font-size:11px;font-weight:700;color:#1B4332;text-transform:uppercase;letter-spacing:0.5px">Class summary</p>
      <p style="margin:0;font-size:14px;color:#374151;line-height:1.7">${aiSummary}</p>
    </div>` : ''}

    <h3 style="margin:0 0 10px;font-size:13px;color:#1B4332;font-weight:800;text-transform:uppercase;letter-spacing:0.5px">Topics covered</h3>
    ${topicsTable(parsedTopics)}
    ${hwHtml}

    <div style="background:#F7F8FA;border:1px solid #E5E7EB;border-radius:12px;padding:16px 18px;margin-top:20px">
      <p style="margin:0 0 8px;font-size:13px;color:#374151;">
        Photos and activities from today's class are available in the <strong>Oakit Parent Portal</strong>. Log in anytime to see everything in detail.
      </p>
      <p style="margin:0 0 12px;font-size:11px;color:#9CA3AF;font-style:italic;">
        Please download any photos you wish to keep — they are periodically removed to manage storage.
      </p>
      <a href="${feedUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#1B4332;color:#fff;font-size:12px;font-weight:700;padding:10px 20px;border-radius:8px;text-decoration:none;margin-right:8px;">
        ${feedButtonLabel}
      </a>
      <a href="${FRONTEND_URL}/parent" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#E8960C;color:#fff;font-size:12px;font-weight:700;padding:10px 20px;border-radius:8px;text-decoration:none;">
        Open Parent Portal
      </a>
    </div>
  `;

  return {
    subject: `Today in ${opts.className} — ${new Date(opts.date + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} | ${opts.schoolName}`,
    html: wrap(opts.schoolName, body, opts.fromAddress),
  };
}

// ── School display name (for previews) ───────────────────────────────────────
export async function getSchoolName(schoolId: string): Promise<string> {
  try {
    const r = await pool.query('SELECT name FROM schools WHERE id = $1', [schoolId]);
    return r.rows[0]?.name || 'School';
  } catch { return 'School'; }
}

/** Get emails of class teacher + all supporting teachers for a section */
async function getTeacherEmailsForSection(sectionId: string, schoolId: string): Promise<string[]> {
  try {
    const r = await pool.query(
      `SELECT DISTINCT u.email FROM users u
       WHERE u.is_active = true AND u.email IS NOT NULL AND u.email != ''
         AND u.school_id = $2
         AND (
           u.id = (SELECT class_teacher_id FROM sections WHERE id = $1)
           OR u.id IN (SELECT teacher_id FROM teacher_sections WHERE section_id = $1)
         )`,
      [sectionId, schoolId]
    );
    return r.rows.map((row: any) => row.email);
  } catch { return []; }
}

// ═══════════════════════════════════════════════════════════════════════════════
// 1. ABSENCE DIGEST — one email per class, all absent children's parents + teachers BCC'd
// ═══════════════════════════════════════════════════════════════════════════════
export async function sendClassAbsenceDigest(opts: {
  schoolId: string; className: string; date: string; sectionId?: string;
  absentChildNames: string[]; parentEmails: string[]; parentIds: string[];
  topicsCovered: { subject: string; topic: string }[];
  topicContents?: string[];
  homeworkItems?: { subject: string; description: string }[];
  helpTips: string;
}): Promise<void> {
  const cfg = await getSchoolSmtp(opts.schoolId);
  if (!cfg.enabled || !cfg.smtp || opts.parentEmails.length === 0) return;

  const teacherEmails = opts.sectionId
    ? await getTeacherEmailsForSection(opts.sectionId, opts.schoolId)
    : [];
  const allBcc = [...new Set([...opts.parentEmails, ...teacherEmails])];

  // Try to get a direct Drive URL for today's class photos
  const driveUrl = opts.sectionId
    ? await getDriveFolderUrl(opts.sectionId, opts.schoolId, opts.date)
    : '';

  const rendered = await renderAbsenceDigest({
    schoolName: cfg.schoolName, className: opts.className, date: opts.date,
    absentChildNames: opts.absentChildNames,
    topicsCovered: opts.topicsCovered, topicContents: opts.topicContents,
    homeworkItems: opts.homeworkItems, helpTips: opts.helpTips,
    fromAddress: cfg.from, sectionId: opts.sectionId,
    driveUrl: driveUrl || undefined,
  });

  await sendBatch({
    schoolId: opts.schoolId, schoolName: cfg.schoolName, from: cfg.from, smtp: cfg.smtp,
    bcc: allBcc, recipientIds: opts.parentIds,
    subject: rendered.subject, html: rendered.html,
    eventType: 'attendance_absence',
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
// 2. DAILY CLASS SUMMARY — one email per class on completion, all parents + teachers BCC'd
// ═══════════════════════════════════════════════════════════════════════════════
export async function sendClassDailySummary(opts: {
  schoolId: string; className: string; date: string; sectionId?: string;
  topicsCovered: { subject: string; topic: string }[];
  topicContents?: string[];
  homeworkItems: { subject: string; description: string }[];
  parentEmails: string[]; parentIds: string[];
}): Promise<void> {
  if (opts.parentEmails.length === 0) return;
  const cfg = await getSchoolSmtp(opts.schoolId);
  if (!cfg.enabled || !cfg.smtp) return;

  const teacherEmails = opts.sectionId
    ? await getTeacherEmailsForSection(opts.sectionId, opts.schoolId)
    : [];
  const allBcc = [...new Set([...opts.parentEmails, ...teacherEmails])];

  // Try to get a direct Drive URL for today's class photos
  const driveUrl = opts.sectionId
    ? await getDriveFolderUrl(opts.sectionId, opts.schoolId, opts.date)
    : '';

  const rendered = await renderDailySummary({
    schoolName: cfg.schoolName, className: opts.className, date: opts.date,
    topicsCovered: opts.topicsCovered, topicContents: opts.topicContents,
    homeworkItems: opts.homeworkItems, fromAddress: cfg.from, sectionId: opts.sectionId,
    driveUrl: driveUrl || undefined,
  });

  await sendBatch({
    schoolId: opts.schoolId, schoolName: cfg.schoolName, from: cfg.from, smtp: cfg.smtp,
    bcc: allBcc, recipientIds: opts.parentIds,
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
