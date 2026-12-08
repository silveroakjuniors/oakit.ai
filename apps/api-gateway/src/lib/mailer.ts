/**
 * Oakit Mailer — SMTP email service for Silver Oak Juniors franchise communications
 *
 * All franchise / partner / vendor emails send FROM:
 *   franchise@silveroakjuniors.in
 *
 * Configure these env vars in api-gateway/.env (and Render dashboard):
 *   SMTP_HOST          e.g. smtp.zoho.com  or  smtp.gmail.com
 *   SMTP_PORT          e.g. 465 (SSL) or 587 (TLS/STARTTLS)
 *   SMTP_SECURE        true for port 465, false for port 587
 *   SMTP_USER          franchise@silveroakjuniors.in
 *   SMTP_PASS          App password / Zoho password
 *   SMTP_FROM_NAME     Silver Oak Juniors (optional display name)
 *   FRANCHISE_EMAIL    franchise@silveroakjuniors.in (the from address)
 *   FRONTEND_URL       https://oakit.silveroakjuniors.in
 */

import nodemailer, { Transporter } from 'nodemailer';

// ── Transporter (lazy singleton) ──────────────────────────────────────────────
let _transporter: Transporter | null = null;

function getTransporter(): Transporter {
  if (_transporter) return _transporter;

  const host     = process.env.SMTP_HOST;
  const port     = parseInt(process.env.SMTP_PORT || '587', 10);
  const secure   = process.env.SMTP_SECURE === 'true';
  const user     = process.env.SMTP_USER;
  const pass     = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    console.warn('[mailer] SMTP not configured — emails will not be sent. Set SMTP_HOST, SMTP_USER, SMTP_PASS in .env');
    // Return a no-op transporter so callers don't crash
    _transporter = nodemailer.createTransport({ jsonTransport: true });
    return _transporter;
  }

  _transporter = nodemailer.createTransport({ host, port, secure, auth: { user, pass },
    // Hostinger requires TLS on port 465
    tls: { rejectUnauthorized: false }
  });
  return _transporter;
}

const FROM_ADDRESS = process.env.FRANCHISE_EMAIL || 'franchise@silveroakjuniors.in';
const FROM_NAME    = process.env.SMTP_FROM_NAME  || 'Silver Oak Juniors';
const FROM         = `"${FROM_NAME}" <${FROM_ADDRESS}>`;
const FRONTEND_URL = process.env.FRONTEND_URL    || 'https://oakit.silveroakjuniors.in';

// ── Helper ────────────────────────────────────────────────────────────────────
export interface MailAttachment { filename: string; content: Buffer; contentType?: string; }

export async function sendMail(opts: {
  to: string; cc?: string; subject: string; html: string; attachments?: MailAttachment[];
}): Promise<void> {
  try {
    const transporter = getTransporter();
    await transporter.sendMail({
      from: FROM, to: opts.to, cc: opts.cc, subject: opts.subject, html: opts.html,
      ...(opts.attachments?.length ? { attachments: opts.attachments } : {}),
    });
    console.log(`[mailer] Sent "${opts.subject}" to ${opts.to}${opts.cc ? ' cc:'+opts.cc : ''}${opts.attachments?.length ? ' with '+opts.attachments.length+' attachment(s)' : ''}`);
  } catch (err) {
    console.error(`[mailer] Failed to send "${opts.subject}" to ${opts.to}:`, err);
  }
}

async function send(to: string, subject: string, html: string): Promise<void> {
  return sendMail({ to, subject, html });
}

// ── Base template wrapper ─────────────────────────────────────────────────────
function wrap(title: string, body: string, section: string = 'Franchise Management'): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title}</title>
</head>
<body style="margin:0;padding:0;font-family:'Segoe UI',Arial,sans-serif;background:#F7F8FA;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#F7F8FA;padding:32px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 2px 16px rgba(0,0,0,0.08);">

        <!-- Header -->
        <tr>
          <td style="background:#1B4332;padding:28px 36px;">
            <table width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td>
                  <div style="font-size:22px;font-weight:900;color:#fff;letter-spacing:-0.5px;">Silver Oak Juniors</div>
                  <div style="font-size:11px;color:rgba(255,255,255,0.5);margin-top:3px;font-weight:600;letter-spacing:1px;text-transform:uppercase;">${section}</div>
                </td>
                <td align="right">
                  <div style="width:40px;height:40px;background:#E8960C;border-radius:10px;display:inline-block;"></div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Body -->
        <tr>
          <td style="padding:36px;">
            ${body}
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="background:#1B4332;padding:24px 36px;text-align:center;">
            <p style="margin:0 0 6px;font-size:11px;color:rgba(255,255,255,0.7);line-height:1.6;">
              This email was sent by Silver Oak Juniors ${section}.<br>
              For queries, reply to this email or contact
              <a href="mailto:${FROM_ADDRESS}" style="color:#E8960C;">${FROM_ADDRESS}</a>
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

// ── Email: Partner (franchisee) invite ────────────────────────────────────────
export async function sendPartnerInvite(opts: {
  toEmail: string;      // official @silveroakjuniors.in email assigned to them
  partnerName: string;
  inviteUrl: string;
  projectName?: string;
  officialEmail: string;
}): Promise<void> {
  const body = `
    <h2 style="margin:0 0 8px;font-size:22px;color:#111827;font-weight:900;">Welcome to Silver Oak Juniors</h2>
    <p style="margin:0 0 20px;font-size:14px;color:#6B7280;">You have been invited as a franchise partner.</p>

    <div style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:12px;padding:20px;margin-bottom:24px;">
      <p style="margin:0 0 6px;font-size:12px;font-weight:700;color:#065F46;text-transform:uppercase;letter-spacing:0.5px;">Hello, ${opts.partnerName}</p>
      ${opts.projectName ? `<p style="margin:0 0 8px;font-size:14px;color:#374151;">You have been assigned to the project: <strong>${opts.projectName}</strong></p>` : ''}
      <p style="margin:0;font-size:14px;color:#374151;">
        Your official Silver Oak Juniors communication email is:<br>
        <strong style="font-size:16px;color:#1B4332;">${opts.officialEmail}</strong>
      </p>
      <p style="margin:8px 0 0;font-size:12px;color:#6B7280;">All future communications from Silver Oak Juniors will be sent to this address only. Please check this inbox regularly.</p>
    </div>

    <p style="margin:0 0 20px;font-size:14px;color:#374151;">
      Click the button below to set your password and access your partner portal where you can view your onboarding tasks.
    </p>

    <table cellpadding="0" cellspacing="0" style="margin-bottom:28px;">
      <tr>
        <td style="background:#1B4332;border-radius:10px;padding:14px 28px;">
          <a href="${opts.inviteUrl}" style="color:#fff;font-weight:700;font-size:14px;text-decoration:none;display:block;">
            Set Password and Get Started
          </a>
        </td>
      </tr>
    </table>

    <p style="margin:0;font-size:12px;color:#9CA3AF;">If the button doesn't work, copy and paste this link:<br>
      <a href="${opts.inviteUrl}" style="color:#1B4332;word-break:break-all;">${opts.inviteUrl}</a>
    </p>
    <p style="margin:16px 0 0;font-size:12px;color:#9CA3AF;">This invite link expires in 7 days.</p>
  `;
  await send(opts.toEmail, 'You have been invited as a Silver Oak Juniors Franchise Partner', wrap('Partner Invite', body));
}

// ── Email: Vendor invite ───────────────────────────────────────────────────────
export async function sendVendorInvite(opts: {
  toEmail: string;
  vendorName: string;
  companyName: string;
  inviteUrl: string;
  projectName?: string;
  vendorCategory?: string;
  isPasswordReset?: boolean;   // when true, the link lets an active vendor set a new password
}): Promise<void> {
  const r = renderVendorInvite(opts);
  await send(opts.toEmail, r.subject, r.html);
}

// Renders the vendor invite / set-password email (always the branded template)
export function renderVendorInvite(opts: {
  vendorName: string;
  companyName: string;
  inviteUrl: string;
  projectName?: string;
  vendorCategory?: string;
  isPasswordReset?: boolean;
}): { subject: string; html: string } {
  const reset = !!opts.isPasswordReset;
  const heading = reset ? 'Set a New Password' : 'Vendor Onboarding Invitation';
  const subline = reset
    ? 'Use the link below to set a new password for your vendor portal account.'
    : 'Silver Oak Juniors is pleased to partner with you.';
  const cta = reset ? 'Set New Password' : 'Activate Vendor Account';
  const intro = reset
    ? `<p style="margin:0 0 20px;font-size:14px;color:#374151;">
        A password reset was requested for your vendor portal account with Silver Oak Juniors.
        If you did not expect this, you can safely ignore this email - your current password keeps working.
      </p>`
    : `<p style="margin:0 0 20px;font-size:14px;color:#374151;">
        You can access your vendor portal to view assigned tasks, upload documents and track deliverables.
        Click below to activate your account.
      </p>`;

  const body = `
    <h2 style="margin:0 0 8px;font-size:22px;color:#111827;font-weight:900;">${heading}</h2>
    <p style="margin:0 0 20px;font-size:14px;color:#6B7280;">${subline}</p>

    <div style="background:#FFF7ED;border:1px solid #FED7AA;border-radius:12px;padding:20px;margin-bottom:24px;">
      <p style="margin:0 0 6px;font-size:12px;font-weight:700;color:#92400E;text-transform:uppercase;letter-spacing:0.5px;">Hello, ${opts.vendorName}</p>
      <p style="margin:0 0 8px;font-size:14px;color:#374151;">
        <strong>${opts.companyName}</strong> has been onboarded as a vendor partner with Silver Oak Juniors.
      </p>
      ${opts.vendorCategory ? `<p style="margin:0 0 8px;font-size:14px;color:#374151;">Category: <strong>${opts.vendorCategory}</strong></p>` : ''}
      ${opts.projectName ? `<p style="margin:0;font-size:14px;color:#374151;">Associated project: <strong>${opts.projectName}</strong></p>` : ''}
    </div>

    ${intro}

    <table cellpadding="0" cellspacing="0" style="margin-bottom:28px;">
      <tr>
        <td style="background:#E8960C;border-radius:10px;padding:14px 28px;">
          <a href="${opts.inviteUrl}" style="color:#fff;font-weight:700;font-size:14px;text-decoration:none;display:block;">
            ${cta}
          </a>
        </td>
      </tr>
    </table>

    <p style="margin:0;font-size:12px;color:#9CA3AF;">Link: <a href="${opts.inviteUrl}" style="color:#1B4332;word-break:break-all;">${opts.inviteUrl}</a></p>
    <p style="margin:8px 0 0;font-size:12px;color:#9CA3AF;">This link expires in 7 days.</p>
  `;
  const subject = reset
    ? `Silver Oak Juniors — Set a New Password: ${opts.companyName}`
    : `Silver Oak Juniors — Vendor Portal Access: ${opts.companyName}`;
  return { subject, html: wrap(reset ? 'Set Password' : 'Vendor Invite', body, 'Vendor Management') };
}

// ── Email: Project assigned ───────────────────────────────────────────────────
export async function sendProjectAssigned(opts: {
  toEmail: string;
  recipientName: string;
  projectName: string;
  projectUrl: string;
  totalTasks: number;
}): Promise<void> {
  const body = `
    <h2 style="margin:0 0 8px;font-size:22px;color:#111827;font-weight:900;">Project Assigned</h2>
    <p style="margin:0 0 20px;font-size:14px;color:#6B7280;">You have been assigned to a new project.</p>

    <div style="background:#EFF6FF;border:1px solid #BFDBFE;border-radius:12px;padding:20px;margin-bottom:24px;">
      <p style="margin:0 0 4px;font-size:12px;font-weight:700;color:#1D4ED8;text-transform:uppercase;letter-spacing:0.5px;">Hello, ${opts.recipientName}</p>
      <p style="margin:0 0 8px;font-size:18px;font-weight:900;color:#111827;">${opts.projectName}</p>
      <p style="margin:0;font-size:14px;color:#374151;">${opts.totalTasks} task${opts.totalTasks !== 1 ? 's' : ''} are waiting for your action.</p>
    </div>

    <table cellpadding="0" cellspacing="0" style="margin-bottom:28px;">
      <tr>
        <td style="background:#1B4332;border-radius:10px;padding:14px 28px;">
          <a href="${opts.projectUrl}" style="color:#fff;font-weight:700;font-size:14px;text-decoration:none;display:block;">
            View Project Tasks
          </a>
        </td>
      </tr>
    </table>
  `;
  await send(opts.toEmail, `Project Assigned: ${opts.projectName}`, wrap('Project Assigned', body));
}

// ── Email: Task status update (notify franchisor) ─────────────────────────────
export async function sendTaskUpdate(opts: {
  projectName: string;
  taskTitle: string;
  newStatus: string;
  updatedBy: string;
  projectUrl: string;
}): Promise<void> {
  const statusColor: Record<string, string> = {
    completed:  '#065F46',
    in_progress: '#1D4ED8',
    blocked:    '#991B1B',
    pending:    '#6B7280',
  };
  const color = statusColor[opts.newStatus] || '#6B7280';
  const label = opts.newStatus.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

  const body = `
    <h2 style="margin:0 0 8px;font-size:22px;color:#111827;font-weight:900;">Task Update</h2>
    <p style="margin:0 0 20px;font-size:14px;color:#6B7280;">A project task has been updated.</p>

    <div style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:12px;padding:20px;margin-bottom:24px;">
      <p style="margin:0 0 4px;font-size:12px;color:#9CA3AF;font-weight:600;text-transform:uppercase;">Project</p>
      <p style="margin:0 0 16px;font-size:16px;font-weight:700;color:#111827;">${opts.projectName}</p>
      <p style="margin:0 0 4px;font-size:12px;color:#9CA3AF;font-weight:600;text-transform:uppercase;">Task</p>
      <p style="margin:0 0 16px;font-size:15px;color:#374151;">${opts.taskTitle}</p>
      <p style="margin:0 0 4px;font-size:12px;color:#9CA3AF;font-weight:600;text-transform:uppercase;">New Status</p>
      <span style="display:inline-block;background:${color}20;color:${color};font-weight:700;font-size:13px;padding:4px 12px;border-radius:999px;">${label}</span>
      <p style="margin:16px 0 0;font-size:13px;color:#6B7280;">Updated by: <strong>${opts.updatedBy}</strong></p>
    </div>

    <table cellpadding="0" cellspacing="0">
      <tr>
        <td style="background:#1B4332;border-radius:10px;padding:12px 24px;">
          <a href="${opts.projectUrl}" style="color:#fff;font-weight:700;font-size:13px;text-decoration:none;display:block;">
            View Project
          </a>
        </td>
      </tr>
    </table>
  `;
  // Notify the franchisor inbox
  await send(FROM_ADDRESS, `[${opts.projectName}] Task Updated: ${opts.taskTitle}`, wrap('Task Update', body));
}

// ── Email: Document submitted (notify franchisor for review) ──────────────────
export async function sendDocumentSubmitted(opts: {
  projectName: string;
  deliverableName: string;
  submittedBy: string;
  fileName: string;
  projectUrl: string;
}): Promise<void> {
  const body = `
    <h2 style="margin:0 0 8px;font-size:22px;color:#111827;font-weight:900;">Document Submitted for Review</h2>
    <p style="margin:0 0 20px;font-size:14px;color:#6B7280;">A new document has been uploaded and is awaiting your review.</p>

    <div style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:12px;padding:20px;margin-bottom:24px;">
      <p style="margin:0 0 4px;font-size:12px;color:#9CA3AF;font-weight:600;text-transform:uppercase;">Project</p>
      <p style="margin:0 0 12px;font-size:15px;font-weight:700;color:#111827;">${opts.projectName}</p>
      <p style="margin:0 0 4px;font-size:12px;color:#9CA3AF;font-weight:600;text-transform:uppercase;">Deliverable</p>
      <p style="margin:0 0 12px;font-size:15px;color:#374151;">${opts.deliverableName}</p>
      <p style="margin:0 0 4px;font-size:12px;color:#9CA3AF;font-weight:600;text-transform:uppercase;">File</p>
      <p style="margin:0 0 12px;font-size:14px;color:#374151;font-family:monospace;">${opts.fileName}</p>
      <p style="margin:0;font-size:13px;color:#6B7280;">Submitted by: <strong>${opts.submittedBy}</strong></p>
    </div>

    <table cellpadding="0" cellspacing="0">
      <tr>
        <td style="background:#1B4332;border-radius:10px;padding:12px 24px;">
          <a href="${opts.projectUrl}" style="color:#fff;font-weight:700;font-size:13px;text-decoration:none;display:block;">
            Review Document
          </a>
        </td>
      </tr>
    </table>
  `;
  await send(FROM_ADDRESS, `[${opts.projectName}] Document Submitted: ${opts.deliverableName}`, wrap('Document Submitted', body));
}

// ── Email: Vendor document sent ───────────────────────────────────────────────
export async function sendVendorDocument(opts: {
  toEmail: string;
  vendorName: string;
  companyName: string;
  projectName: string;
  docTitle: string;
  docDescription: string;
  aiSummary: string;
  uploadedByName: string;
  attachment?: { filename: string; content: Buffer; contentType: string };
}): Promise<void> {
  const CC_ALWAYS = [
    'franchise@silveroakjuniors.in',
    'sushma.pavan@silveroakjuniors.in',
    'pavan.nagaraj@silveroakjuniors.in',
  ];

  const body = `
    <h2 style="margin:0 0 8px;font-size:22px;color:#111827;font-weight:900;">Document Shared With You</h2>
    <p style="margin:0 0 20px;font-size:14px;color:#6B7280;">Silver Oak Juniors has shared a document for your project.</p>

    <div style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:12px;padding:20px;margin-bottom:24px;">
      <p style="margin:0 0 4px;font-size:12px;font-weight:700;color:#065F46;text-transform:uppercase;letter-spacing:0.5px;">Hello, ${opts.vendorName}</p>
      <p style="margin:0;font-size:14px;color:#374151;">A document has been uploaded for your review and action on project <strong>${opts.projectName}</strong>.</p>
    </div>

    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;">
      <tr>
        <td style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:12px;padding:20px;">
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td style="padding-bottom:12px;border-bottom:1px solid #E5E7EB;">
                <p style="margin:0 0 2px;font-size:11px;font-weight:700;color:#9CA3AF;text-transform:uppercase;letter-spacing:0.5px;">Document Title</p>
                <p style="margin:0;font-size:16px;font-weight:800;color:#111827;">${opts.docTitle}</p>
              </td>
            </tr>
            <tr>
              <td style="padding:12px 0;border-bottom:1px solid #E5E7EB;">
                <p style="margin:0 0 2px;font-size:11px;font-weight:700;color:#9CA3AF;text-transform:uppercase;letter-spacing:0.5px;">Description</p>
                <p style="margin:0;font-size:14px;color:#374151;">${opts.docDescription || 'No description provided.'}</p>
              </td>
            </tr>
            <tr>
              <td style="padding-top:12px;">
                <p style="margin:0 0 6px;font-size:11px;font-weight:700;color:#9CA3AF;text-transform:uppercase;letter-spacing:0.5px;">What This Document Is About</p>
                <p style="margin:0;font-size:14px;color:#374151;line-height:1.7;">${opts.aiSummary}</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;">
      <tr>
        <td style="background:#FFF7ED;border:1px solid #FED7AA;border-radius:10px;padding:14px 18px;">
          <p style="margin:0;font-size:13px;color:#92400E;">
            The document is attached to this email. Please review it at your earliest convenience and confirm receipt by logging into your vendor portal.
          </p>
        </td>
      </tr>
    </table>

    <table cellpadding="0" cellspacing="0" style="margin-bottom:16px;">
      <tr>
        <td style="background:#1B4332;border-radius:10px;padding:12px 24px;">
          <a href="${FRONTEND_URL}/vendor" style="color:#fff;font-weight:700;font-size:13px;text-decoration:none;display:block;">
            View in Vendor Portal
          </a>
        </td>
      </tr>
    </table>

    <p style="margin:0;font-size:12px;color:#9CA3AF;">
      Shared by <strong>${opts.uploadedByName}</strong> from Silver Oak Juniors<br>
      Project: <strong>${opts.projectName}</strong>
    </p>
  `;

  const html = wrap('Document Shared', body, 'Vendor Management');

  try {
    const transporter = getTransporter();
    await transporter.sendMail({
      from: FROM,
      to: opts.toEmail,
      cc: CC_ALWAYS.join(', '),
      subject: `[${opts.projectName}] Document: ${opts.docTitle}`,
      html,
      ...(opts.attachment ? {
        attachments: [{
          filename: opts.attachment.filename,
          content: opts.attachment.content,
          contentType: opts.attachment.contentType,
        }]
      } : {}),
    });
    console.log(`[mailer] Vendor doc email sent to ${opts.toEmail}, cc: ${CC_ALWAYS.join(', ')}`);
  } catch (err) {
    console.error('[mailer] sendVendorDocument failed:', err);
  }
}


export async function sendFranchiseeWelcome(opts: {
  officialEmail: string;    // the new @silveroakjuniors.in email
  franchiseeName: string;
  city: string;
  loginUrl: string;
}): Promise<void> {
  const body = `
    <h2 style="margin:0 0 8px;font-size:22px;color:#111827;font-weight:900;">Welcome to the Silver Oak Juniors Family</h2>
    <p style="margin:0 0 20px;font-size:14px;color:#6B7280;">Your franchise account has been set up.</p>

    <div style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:12px;padding:20px;margin-bottom:24px;">
      <p style="margin:0 0 8px;font-size:14px;color:#374151;">
        Hello, <strong>${opts.franchiseeName}</strong><br>
        Your Silver Oak Juniors franchise in <strong>${opts.city}</strong> is now registered.
      </p>
      <p style="margin:16px 0 4px;font-size:12px;font-weight:700;color:#065F46;text-transform:uppercase;letter-spacing:0.5px;">Your Official Email Address</p>
      <p style="margin:0;font-size:18px;font-weight:900;color:#1B4332;">${opts.officialEmail}</p>
      <p style="margin:8px 0 0;font-size:12px;color:#6B7280;">
        All Silver Oak Juniors communications will be sent to this address.<br>
        Please ensure you have access to this mailbox.
      </p>
    </div>

    <table cellpadding="0" cellspacing="0" style="margin-bottom:28px;">
      <tr>
        <td style="background:#1B4332;border-radius:10px;padding:14px 28px;">
          <a href="${opts.loginUrl}" style="color:#fff;font-weight:700;font-size:14px;text-decoration:none;display:block;">
            Log In to Your Portal
          </a>
        </td>
      </tr>
    </table>
  `;
  await send(opts.officialEmail, 'Welcome to Silver Oak Juniors — Your Franchise is Registered', wrap('Welcome', body));
}
