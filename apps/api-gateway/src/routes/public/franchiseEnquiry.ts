/**
 * Public franchise enquiry — NO JWT required
 * POST /api/v1/public/franchise-enquiry
 */
import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import crypto from 'crypto';

const router = Router();

async function getSojFranchiseId(): Promise<string | null> {
  const r = await pool.query(`SELECT id FROM franchises WHERE name ILIKE '%silver oak%' LIMIT 1`);
  return r.rows[0]?.id ?? null;
}

async function sendInviteEmail(email: string, name: string, token: string) {
  try {
    const { sendMail } = await import('../../lib/mailer');
    const baseUrl = process.env.FRONTEND_URL || 'https://oakit.silveroakjuniors.in';
    const link = `${baseUrl}/prospect/accept-invite?token=${token}`;
    const loginUrl = `${baseUrl}/prospect/login`;

    const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Welcome to Silver Oak Juniors Franchise Portal</title></head>
<body style="margin:0;padding:0;font-family:'Segoe UI',Arial,sans-serif;background:#F7F8FA;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#F7F8FA;padding:32px 16px;">
<tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 2px 24px rgba(0,0,0,0.09);">

  <!-- Header -->
  <tr><td style="background:#1B4332;padding:32px 40px 28px;">
    <div style="font-size:24px;font-weight:900;color:#fff;letter-spacing:-0.5px;">Silver Oak Juniors</div>
    <div style="font-size:11px;color:rgba(255,255,255,0.5);margin-top:4px;font-weight:600;letter-spacing:2px;text-transform:uppercase;">Franchise Partner Portal</div>
  </td></tr>

  <!-- Amber band -->
  <tr><td style="background:#E8960C;padding:14px 40px;">
    <p style="margin:0;font-size:13px;font-weight:700;color:#fff;">Welcome to India's first AI-powered preschool franchise.</p>
  </td></tr>

  <!-- Body -->
  <tr><td style="padding:36px 40px 28px;">
    <p style="margin:0 0 6px;font-size:18px;font-weight:800;color:#1B4332;">Dear ${name},</p>
    <p style="margin:0 0 20px;font-size:14px;color:#374151;line-height:1.75;">
      Thank you for your enquiry about the Silver Oak Juniors franchise opportunity. We have created your exclusive access to our Franchise Information Portal where you can explore everything — from your personalised ROI projections to the step-by-step journey of opening your own centre.
    </p>

    <!-- CTA -->
    <table cellpadding="0" cellspacing="0" style="margin-bottom:12px;">
      <tr><td style="background:#1B4332;border-radius:10px;padding:14px 32px;">
        <a href="${link}" style="color:#fff;font-weight:700;font-size:14px;text-decoration:none;display:block;">Activate Your Portal Access</a>
      </td></tr>
    </table>
    <p style="margin:0 0 28px;font-size:12px;color:#9CA3AF;">This activation link is valid for 7 days. After activating, you can log in anytime at: <a href="${loginUrl}" style="color:#1B4332;font-weight:600;">${loginUrl}</a></p>

    <!-- What's inside -->
    <div style="border:1px solid #E5E7EB;border-radius:12px;overflow:hidden;margin-bottom:28px;">
      <div style="background:#F9FAFB;padding:12px 20px;border-bottom:1px solid #E5E7EB;">
        <p style="margin:0;font-size:11px;font-weight:700;color:#374151;text-transform:uppercase;letter-spacing:0.8px;">What's Inside Your Portal</p>
      </div>
      <table width="100%" cellpadding="0" cellspacing="0">
        <tr>
          <td style="padding:12px 20px;font-size:13px;font-weight:600;color:#1B4332;border-bottom:1px solid #F3F4F6;width:36%;">Overview</td>
          <td style="padding:12px 20px;font-size:13px;color:#374151;border-bottom:1px solid #F3F4F6;">Brand story, why Silver Oak Juniors, what makes us different</td>
        </tr>
        <tr>
          <td style="padding:12px 20px;font-size:13px;font-weight:600;color:#1B4332;border-bottom:1px solid #F3F4F6;">ROI Calculator</td>
          <td style="padding:12px 20px;font-size:13px;color:#374151;border-bottom:1px solid #F3F4F6;">Interactive, real-time 3-year financial projections for 40 and 60-student scenarios — adjust every variable to match your location</td>
        </tr>
        <tr>
          <td style="padding:12px 20px;font-size:13px;font-weight:600;color:#1B4332;border-bottom:1px solid #F3F4F6;">Investment</td>
          <td style="padding:12px 20px;font-size:13px;color:#374151;border-bottom:1px solid #F3F4F6;">Complete breakdown of the Rs 12,50,000 setup cost — item by item</td>
        </tr>
        <tr>
          <td style="padding:12px 20px;font-size:13px;font-weight:600;color:#1B4332;">Journey</td>
          <td style="padding:12px 20px;font-size:13px;color:#374151;">7-step visual timeline from EOI to Grand Opening — so you know exactly what to expect</td>
        </tr>
      </table>
    </div>

    <!-- Key numbers -->
    <div style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:12px;padding:20px;margin-bottom:28px;">
      <p style="margin:0 0 14px;font-size:12px;font-weight:700;color:#065F46;text-transform:uppercase;letter-spacing:0.8px;">Quick Numbers</p>
      <table width="100%" cellpadding="0" cellspacing="0">
        <tr>
          <td style="font-size:12px;color:#374151;padding:4px 0;width:50%;"><strong style="color:#1B4332;">Total Setup Cost:</strong> Rs 12,50,000</td>
          <td style="font-size:12px;color:#374151;padding:4px 0;"><strong style="color:#1B4332;">Year 1 ROI:</strong> 74%+ (60 students)</td>
        </tr>
        <tr>
          <td style="font-size:12px;color:#374151;padding:4px 0;"><strong style="color:#1B4332;">EOI to Begin:</strong> Rs 50,000 (adjusted later)</td>
          <td style="font-size:12px;color:#374151;padding:4px 0;"><strong style="color:#1B4332;">Payback:</strong> ~14 months</td>
        </tr>
        <tr>
          <td style="font-size:12px;color:#374151;padding:4px 0;"><strong style="color:#1B4332;">Royalty:</strong> 10% of tuition + 18% GST</td>
          <td style="font-size:12px;color:#374151;padding:4px 0;"><strong style="color:#1B4332;">Territory:</strong> Exclusive rights for your area</td>
        </tr>
      </table>
    </div>

    <p style="margin:0 0 4px;font-size:14px;color:#374151;">With warm regards,</p>
    <p style="margin:0 0 4px;font-size:14px;font-weight:700;color:#1B4332;">The Silver Oak Juniors Franchise Team</p>
    <p style="margin:0 0 28px;font-size:13px;color:#9CA3AF;">Seegehalli, Bengaluru</p>

    <div style="border-top:1px solid #F3F4F6;padding-top:16px;">
      <p style="margin:0;font-size:12px;color:#9CA3AF;">For any questions: <a href="mailto:franchise@silveroakjuniors.in" style="color:#1B4332;font-weight:600;">franchise@silveroakjuniors.in</a> · <a href="tel:+918884151721" style="color:#1B4332;font-weight:600;">+91 88841 51721</a></p>
    </div>
  </td></tr>

  <!-- Footer -->
  <tr><td style="background:#1B4332;padding:24px 40px;text-align:center;">
    <p style="margin:0 0 6px;font-size:11px;color:rgba(255,255,255,0.7);">Silver Oak Juniors · Franchise Team · Bengaluru</p>
    <p style="margin:0;font-size:11px;color:rgba(255,255,255,0.4);">
      Powered by <a href="https://oakit.silveroakjuniors.in" style="color:#E8960C;font-weight:700;text-decoration:none;">oakit.ai</a>
    </p>
  </td></tr>

</table>
</td></tr>
</table>
</body></html>`;

    await sendMail({
      to: email,
      subject: 'Your exclusive Silver Oak Juniors Franchise Portal access is ready',
      html,
      cc: 'pavan.kumar@silveroakjuniors.in',
      attachments: [],
    });

    // BCC via separate sends
    const bccList = ['info@silveroakjuniors.in', 'sushma.pavan@silveroakjuniors.in', 'pavan1.tn@gmail.com'];
    const { sendMail: sm } = await import('../../lib/mailer');
    for (const bcc of bccList) {
      sm({ to: bcc, subject: `[FYI] New franchise enquiry: ${name} (${email})`, html }).catch(() => {});
    }
  } catch (err) {
    console.error('[franchise-enquiry] email failed:', err);
  }
}

router.post('/', async (req: Request, res: Response) => {
  try {
    const { name, phone, email, city, message } = req.body;
    if (!name?.trim() || !phone?.trim() || !email?.trim() || !city?.trim()) {
      return res.status(400).json({ error: 'name, phone, email and city are required' });
    }
    if (!/^\d{10}$/.test(phone.replace(/\D/g, ''))) {
      return res.status(400).json({ error: 'Enter a valid 10-digit phone number' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Enter a valid email address' });
    }

    const franchiseId = await getSojFranchiseId();
    if (!franchiseId) return res.status(500).json({ error: 'Franchise not configured' });

    const existing = await pool.query(
      `SELECT id FROM franchise_prospects WHERE franchise_id=$1 AND email=$2`,
      [franchiseId, email.trim().toLowerCase()]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({ duplicate: true, message: 'An enquiry with this email already exists. Check your inbox for the invite link.' });
    }

    const token = crypto.randomBytes(32).toString('hex');
    const r = await pool.query(
      `INSERT INTO franchise_prospects (franchise_id, name, phone, email, city, message, status, invite_token, invite_sent_at)
       VALUES ($1,$2,$3,$4,$5,$6,'invited',$7,now()) RETURNING id`,
      [franchiseId, name.trim(), phone.replace(/\D/g, ''), email.trim().toLowerCase(), city.trim(), message?.trim() || null, token]
    );
    const prospectId = r.rows[0].id;
    await pool.query(
      `INSERT INTO franchise_prospect_activity (prospect_id, action, details) VALUES ($1,'lead_captured',$2)`,
      [prospectId, JSON.stringify({ city, source: 'qr_landing' })]
    );

    sendInviteEmail(email.trim().toLowerCase(), name.trim(), token);
    return res.json({ success: true, message: 'Enquiry received. Check your email for portal access.' });
  } catch (err) {
    console.error('[franchise-enquiry]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;