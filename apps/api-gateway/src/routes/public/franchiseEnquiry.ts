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
    await sendMail({
      to: email,
      subject: 'Your exclusive access to the Silver Oak Juniors Franchise Portal',
      html: `
        <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;background:#fff;">
          <div style="background:linear-gradient(135deg,#1B4332 0%,#2d6a4f 100%);padding:40px 32px;text-align:center;border-radius:12px 12px 0 0;">
            <h1 style="color:#E8960C;font-size:28px;margin:0;font-weight:800;">Silver Oak Juniors</h1>
            <p style="color:rgba(255,255,255,0.8);margin:8px 0 0;font-size:14px;">Franchise Opportunity Portal</p>
          </div>
          <div style="padding:36px 32px;">
            <h2 style="color:#1a1a1a;font-size:22px;margin:0 0 12px;font-weight:700;">Welcome, ${name}!</h2>
            <p style="color:#555;line-height:1.7;font-size:15px;margin:0 0 20px;">
              Thank you for your interest in partnering with Silver Oak Juniors. We have created your exclusive access to our Franchise Information Portal where you can explore ROI projections, investment details, and the complete journey to owning your centre.
            </p>
            <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;padding:20px;margin:0 0 24px;">
              <p style="color:#374151;font-size:14px;margin:0 0 12px;font-weight:600;">What you will find inside:</p>
              <ul style="color:#555;font-size:14px;line-height:2;padding-left:20px;margin:0;">
                <li>Interactive ROI Calculator — see your 3-year returns</li>
                <li>Complete investment breakdown</li>
                <li>Your franchise onboarding journey</li>
                <li>Direct channel to express your interest</li>
              </ul>
            </div>
            <a href="${link}" style="display:block;background:linear-gradient(135deg,#1B4332,#2d6a4f);color:#fff;text-decoration:none;padding:16px 32px;border-radius:10px;font-weight:700;font-size:16px;text-align:center;">
              Access Your Franchise Portal
            </a>
            <p style="color:#9ca3af;font-size:12px;margin:20px 0 0;text-align:center;">
              This link is personal to you and expires in 7 days.
            </p>
          </div>
          <div style="background:#f9fafb;border-top:1px solid #e5e7eb;padding:20px 32px;text-align:center;border-radius:0 0 12px 12px;">
            <p style="color:#9ca3af;font-size:12px;margin:0;">Silver Oak Juniors · franchise@silveroakjuniors.in</p>
          </div>
        </div>`,
    });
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