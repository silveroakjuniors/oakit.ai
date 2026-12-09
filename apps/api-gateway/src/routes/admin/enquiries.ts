import { Router } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify, forceResetGuard, roleGuard } from '../../middleware/auth';
import { sendMail } from '../../lib/mailer';

const router = Router();
router.use(jwtVerify, forceResetGuard, roleGuard('admin', 'principal', 'super_admin'));

// ── Enquiry confirmation email HTML ──────────────────────────────────────────
function enquiryConfirmationHtml(opts: {
  schoolName: string;
  parentName: string;
  studentName: string;
  classOfInterest: string;
  childAge?: string;
  contactNumber: string;
  email: string;
  notes?: string;
  enquiryDate: string;
}): string {
  const rows = [
    ['Child\'s Name',   opts.studentName],
    ['Class Interested', opts.classOfInterest || '—'],
    ['Child\'s Age',    opts.childAge || '—'],
    ['Parent Name',     opts.parentName],
    ['Contact Number',  opts.contactNumber],
    ['Email',           opts.email],
    ['Enquiry Date',    opts.enquiryDate],
    ...(opts.notes ? [['Notes', opts.notes] as [string, string]] : []),
  ];

  const tableRows = rows.map(([label, value]) => `
    <tr>
      <td style="padding:10px 16px;font-size:13px;font-weight:600;color:#6B7280;white-space:nowrap;width:40%;border-bottom:1px solid #F3F4F6;">${label}</td>
      <td style="padding:10px 16px;font-size:13px;color:#111827;border-bottom:1px solid #F3F4F6;">${value}</td>
    </tr>`).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Enquiry Confirmation — ${opts.schoolName}</title>
</head>
<body style="margin:0;padding:0;font-family:'Segoe UI',Arial,sans-serif;background:#F7F8FA;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#F7F8FA;padding:32px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 2px 16px rgba(0,0,0,0.08);">

        <!-- Header -->
        <tr>
          <td style="background:#1B4332;padding:28px 36px;">
            <div style="font-size:22px;font-weight:900;color:#fff;letter-spacing:-0.5px;">${opts.schoolName}</div>
            <div style="font-size:11px;color:rgba(255,255,255,0.5);margin-top:3px;font-weight:600;letter-spacing:1px;text-transform:uppercase;">Admissions Enquiry</div>
          </td>
        </tr>

        <!-- Body -->
        <tr>
          <td style="padding:36px 36px 24px;">
            <h2 style="margin:0 0 8px;font-size:22px;color:#111827;font-weight:900;">Thank You for Your Enquiry</h2>
            <p style="margin:0 0 24px;font-size:14px;color:#6B7280;line-height:1.6;">
              Dear ${opts.parentName}, thank you for enquiring about admission at <strong>${opts.schoolName}</strong>.
              We have received your details and our admissions team will be in touch with you shortly.
            </p>

            <!-- Details table -->
            <div style="border:1px solid #E5E7EB;border-radius:12px;overflow:hidden;margin-bottom:28px;">
              <div style="background:#F9FAFB;padding:12px 16px;border-bottom:1px solid #E5E7EB;">
                <p style="margin:0;font-size:11px;font-weight:700;color:#374151;text-transform:uppercase;letter-spacing:0.8px;">Enquiry Details</p>
              </div>
              <table width="100%" cellpadding="0" cellspacing="0">
                ${tableRows}
              </table>
            </div>

            <div style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:12px;padding:16px 20px;margin-bottom:28px;">
              <p style="margin:0;font-size:13px;color:#065F46;line-height:1.6;">
                Our team will contact you on <strong>${opts.contactNumber}</strong> within 1–2 working days to schedule a school visit and answer any questions you may have.
              </p>
            </div>

            <p style="margin:0;font-size:12px;color:#9CA3AF;line-height:1.6;">
              For any urgent queries, please reply to this email or contact us directly.
            </p>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="background:#1B4332;padding:24px 36px;text-align:center;">
            <p style="margin:0 0 6px;font-size:11px;color:rgba(255,255,255,0.7);line-height:1.6;">
              ${opts.schoolName} · Admissions Team<br>
              Powered by <a href="https://oakit.silveroakjuniors.in" style="color:#E8960C;font-weight:700;text-decoration:none;">oakit.ai</a>
            </p>
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// ── GET /api/v1/admin/enquiries ───────────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const schoolId = req.user!.school_id;
    const { status } = req.query as { status?: string };

    let query = `SELECT * FROM enquiries WHERE school_id = $1`;
    const params: any[] = [schoolId];

    if (status && ['open', 'converted', 'closed'].includes(status)) {
      query += ` AND status = $2`;
      params.push(status);
    }

    query += ` ORDER BY created_at DESC`;

    const result = await pool.query(query, params);
    return res.json(result.rows);
  } catch (err) {
    console.error('[admin enquiries GET /]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── GET /api/v1/admin/enquiries/email-preview ────────────────────────────────
// Returns the HTML that will be emailed to the parent — used for the preview modal.
router.get('/email-preview', async (req, res) => {
  try {
    const schoolId = req.user!.school_id;
    const {
      parentName, studentName, classOfInterest, childAge,
      contactNumber, email, notes, enquiryDate,
    } = req.query as Record<string, string>;

    if (!parentName || !studentName || !email || !contactNumber) {
      return res.status(400).json({ error: 'parentName, studentName, email and contactNumber are required' });
    }

    const schoolResult = await pool.query('SELECT name FROM schools WHERE id = $1', [schoolId]);
    const schoolName = schoolResult.rows[0]?.name || 'Our School';

    const html = enquiryConfirmationHtml({
      schoolName,
      parentName,
      studentName,
      classOfInterest: classOfInterest || '',
      childAge,
      contactNumber,
      email,
      notes,
      enquiryDate: enquiryDate || new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }),
    });

    return res.json({ html, to: email, subject: `Enquiry Confirmation — ${schoolName}` });
  } catch (err) {
    console.error('[admin enquiries GET /email-preview]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── POST /api/v1/admin/enquiries ─────────────────────────────────────────────
router.post('/', async (req, res) => {
  try {
    const schoolId = req.user!.school_id;
    const createdBy = req.user!.id;

    const {
      student_name,
      parent_name,
      contact_number,
      email,
      class_of_interest,
      child_age,
      notes,
      send_email,
    } = req.body as {
      student_name: string;
      parent_name: string;
      contact_number: string;
      email: string;
      class_of_interest?: string;
      child_age?: string;
      notes?: string;
      send_email?: boolean;
    };

    // Required field validation
    if (!student_name?.trim()) return res.status(400).json({ error: 'Child\'s name is required' });
    if (!parent_name?.trim())  return res.status(400).json({ error: 'Parent name is required' });
    if (!email?.trim())        return res.status(400).json({ error: 'Email is required' });
    if (!contact_number)       return res.status(400).json({ error: 'Contact number is required' });

    // Email format validation
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }

    // Contact number: exactly 10 digits
    const cleaned = String(contact_number).replace(/\D/g, '');
    if (cleaned.length !== 10) {
      return res.status(400).json({ error: 'Contact number must be exactly 10 digits' });
    }

    const schoolResult = await pool.query('SELECT name FROM schools WHERE id = $1', [schoolId]);
    const schoolName = schoolResult.rows[0]?.name || 'Our School';

    // Insert enquiry
    const result = await pool.query(
      `INSERT INTO enquiries
         (school_id, student_name, parent_name, contact_number, email,
          class_of_interest, child_age, notes, status, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'open', $9)
       RETURNING *`,
      [
        schoolId,
        student_name.trim(),
        parent_name.trim(),
        cleaned,
        email.trim().toLowerCase(),
        class_of_interest?.trim() || null,
        child_age?.trim() || null,
        notes?.trim() || null,
        createdBy,
      ]
    );

    const enquiry = result.rows[0];
    let emailSent = false;

    // Send confirmation email if requested
    if (send_email && email) {
      try {
        const html = enquiryConfirmationHtml({
          schoolName,
          parentName: parent_name.trim(),
          studentName: student_name.trim(),
          classOfInterest: class_of_interest || '',
          childAge: child_age,
          contactNumber: cleaned,
          email: email.trim().toLowerCase(),
          notes,
          enquiryDate: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }),
        });

        await sendMail({
          to: email.trim().toLowerCase(),
          subject: `Enquiry Confirmation — ${schoolName}`,
          html,
        });

        // Mark email sent
        await pool.query(
          `UPDATE enquiries SET email_sent_at = now() WHERE id = $1`,
          [enquiry.id]
        );
        emailSent = true;
      } catch (mailErr) {
        console.error('[admin enquiries POST /] email send failed:', mailErr);
        // Don't fail the whole request — enquiry is saved, email just didn't go
      }
    }

    return res.status(201).json({ ...enquiry, email_sent: emailSent });
  } catch (err) {
    console.error('[admin enquiries POST /]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── PUT /api/v1/admin/enquiries/:id ──────────────────────────────────────────
router.put('/:id', async (req, res) => {
  try {
    const schoolId = req.user!.school_id;
    const { id } = req.params;
    const { status, notes } = req.body as { status?: string; notes?: string };

    const existing = await pool.query(
      `SELECT id FROM enquiries WHERE id = $1 AND school_id = $2`,
      [id, schoolId]
    );
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Enquiry not found' });
    }

    const updates: string[] = [];
    const values: any[] = [];
    let idx = 1;

    if (status && ['open', 'converted', 'closed'].includes(status)) {
      updates.push(`status = $${idx++}`);
      values.push(status);
    }
    if (notes !== undefined) {
      updates.push(`notes = $${idx++}`);
      values.push(notes);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'Nothing to update' });
    }

    values.push(id, schoolId);
    const result = await pool.query(
      `UPDATE enquiries SET ${updates.join(', ')} WHERE id = $${idx++} AND school_id = $${idx} RETURNING *`,
      values
    );
    return res.json(result.rows[0]);
  } catch (err) {
    console.error('[admin enquiries PUT /:id]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
