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
async function send(to: string, subject: string, html: string): Promise<void> {
  try {
    const transporter = getTransporter();
    await transporter.sendMail({ from: FROM, to, subject, html });
    console.log(`[mailer] Sent "${subject}" to ${to}`);
  } catch (err) {
    // Email failures must never crash the API — log and continue
    console.error(`[mailer] Failed to send "${subject}" to ${to}:`, err);
  }
}

// ── Base template wrapper ─────────────────────────────────────────────────────
function wrap(title: string, body: string): string {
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
                  <div style="font-size:11px;color:rgba(255,255,255,0.5);margin-top:3px;font-weight:600;letter-spacing:1px;text-transform:uppercase;">Franchise Management</div>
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
          <td style="background:#F7F8FA;padding:20px 36px;border-top:1px solid #EEEEEE;">
            <p style="margin:0;font-size:11px;color:#9CA3AF;line-height:1.6;">
              This email was sent by Silver Oak Juniors Franchise Management.<br>
              For queries, reply to this email or contact
              <a href="mailto:${FROM_ADDRESS}" style="color:#1B4332;">${FROM_ADDRESS}</a>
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
}): Promise<void> {
  const body = `
    <h2 style="margin:0 0 8px;font-size:22px;color:#111827;font-weight:900;">Vendor Onboarding Invitation</h2>
    <p style="margin:0 0 20px;font-size:14px;color:#6B7280;">Silver Oak Juniors is pleased to partner with you.</p>

    <div style="background:#FFF7ED;border:1px solid #FED7AA;border-radius:12px;padding:20px;margin-bottom:24px;">
      <p style="margin:0 0 6px;font-size:12px;font-weight:700;color:#92400E;text-transform:uppercase;letter-spacing:0.5px;">Hello, ${opts.vendorName}</p>
      <p style="margin:0 0 8px;font-size:14px;color:#374151;">
        <strong>${opts.companyName}</strong> has been onboarded as a vendor partner with Silver Oak Juniors.
      </p>
      ${opts.vendorCategory ? `<p style="margin:0 0 8px;font-size:14px;color:#374151;">Category: <strong>${opts.vendorCategory}</strong></p>` : ''}
      ${opts.projectName ? `<p style="margin:0;font-size:14px;color:#374151;">Associated project: <strong>${opts.projectName}</strong></p>` : ''}
    </div>

    <p style="margin:0 0 20px;font-size:14px;color:#374151;">
      You can access your vendor portal to view assigned tasks, upload documents and track deliverables.
      Click below to activate your account.
    </p>

    <table cellpadding="0" cellspacing="0" style="margin-bottom:28px;">
      <tr>
        <td style="background:#E8960C;border-radius:10px;padding:14px 28px;">
          <a href="${opts.inviteUrl}" style="color:#fff;font-weight:700;font-size:14px;text-decoration:none;display:block;">
            Activate Vendor Account
          </a>
        </td>
      </tr>
    </table>

    <p style="margin:0;font-size:12px;color:#9CA3AF;">Link: <a href="${opts.inviteUrl}" style="color:#1B4332;word-break:break-all;">${opts.inviteUrl}</a></p>
    <p style="margin:8px 0 0;font-size:12px;color:#9CA3AF;">This invite link expires in 7 days.</p>
  `;
  await send(opts.toEmail, `Silver Oak Juniors — Vendor Portal Access: ${opts.companyName}`, wrap('Vendor Invite', body));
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

// ── Email: Welcome — new franchisee official email created ────────────────────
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
