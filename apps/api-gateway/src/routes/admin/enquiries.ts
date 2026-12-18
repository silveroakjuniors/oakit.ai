import { Router } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify, forceResetGuard, roleGuard } from '../../middleware/auth';
import { sendMail } from '../../lib/mailer';

const router = Router();
router.use(jwtVerify, forceResetGuard, roleGuard('admin', 'principal', 'super_admin'));

// ── Enquiry confirmation email HTML ──────────────────────────────────────────
function enquiryConfirmationHtml(opts: {
  schoolName: string; parentName: string; studentName: string;
  classOfInterest: string; childAge?: string; contactNumber: string;
  email: string; notes?: string; enquiryDate: string; schoolPhone?: string;
}): string {
  const phone = opts.schoolPhone || '';

  const detailRows: [string, string][] = [
    ["Child's Name",    opts.studentName],
    ['Class Interested', opts.classOfInterest || '—'],
    ["Child's Age",     opts.childAge || '—'],
    ['Parent Name',     opts.parentName],
    ['Contact Number',  opts.contactNumber],
    ['Enquiry Date',    opts.enquiryDate],
    ...(opts.notes ? [['Notes', opts.notes] as [string, string]] : []),
  ];
  const tableRows = detailRows.map(([label, value]) => `
    <tr>
      <td style="padding:9px 16px;font-size:12px;font-weight:600;color:#6B7280;white-space:nowrap;width:38%;border-bottom:1px solid #F3F4F6;">${label}</td>
      <td style="padding:9px 16px;font-size:12px;color:#111827;border-bottom:1px solid #F3F4F6;">${value}</td>
    </tr>`).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Thank You — Silver Oak Juniors</title>
</head>
<body style="margin:0;padding:0;font-family:'Segoe UI',Helvetica,Arial,sans-serif;background:#F7F8FA;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#F7F8FA;padding:32px 16px;">
<tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 2px 24px rgba(0,0,0,0.09);">
  <tr><td style="background:#1B4332;padding:32px 40px 28px;">
    <div style="font-size:24px;font-weight:900;color:#ffffff;letter-spacing:-0.5px;">Silver Oak Juniors</div>
    <div style="font-size:11px;color:rgba(255,255,255,0.5);margin-top:4px;font-weight:600;letter-spacing:2px;text-transform:uppercase;">Seegehalli, Bengaluru</div>
  </td></tr>
  <tr><td style="background:#E8960C;padding:14px 40px;">
    <p style="margin:0;font-size:13px;font-weight:700;color:#ffffff;">Beyond Marks. Beyond Milestones. We nurture the human being.</p>
  </td></tr>
  <tr><td style="padding:36px 40px 0;">
    <p style="margin:0 0 6px;font-size:18px;font-weight:800;color:#1B4332;">Dear ${opts.parentName},</p>
    <p style="margin:0 0 24px;font-size:14px;color:#374151;line-height:1.75;">
      Thank you for visiting Silver Oak Juniors, Seegehalli. Choosing a first school is one of the most thoughtful decisions a parent makes, and we are grateful you considered us.
    </p>
    <p style="margin:0 0 28px;font-size:14px;color:#374151;line-height:1.75;">Before anything else, we would like you to know what we stand for.</p>

    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:32px;">
      <tr><td style="background:#F0FDF4;border-left:4px solid #1B4332;border-radius:0 10px 10px 0;padding:18px 22px;">
        <p style="margin:0;font-size:14px;font-style:italic;color:#1B4332;line-height:1.75;font-weight:500;">
          "Childhood is not a race. Every child deserves to be valued for who they are, not just measured by what they achieve."
        </p>
      </td></tr>
    </table>

    <p style="margin:0 0 14px;font-size:16px;font-weight:800;color:#111827;">What makes us different</p>

    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:16px;"><tr>
      <td valign="top" style="width:36px;"><div style="width:28px;height:28px;background:#1B4332;border-radius:8px;text-align:center;line-height:28px;"><span style="font-size:13px;font-weight:900;color:#E8960C;">O</span></div></td>
      <td style="padding-left:12px;">
        <p style="margin:0 0 2px;font-size:13px;font-weight:700;color:#111827;">We grow the whole child.</p>
        <p style="margin:0;font-size:13px;color:#4B5563;line-height:1.65;">Our OAKS framework nurtures four things that matter far beyond the next grade: <strong>Own Self, Active Mind, Kindness &amp; Connection</strong> and <strong>Skills for Life</strong>. It lives in everyday moments — circle time, stories, play and snack time — not in worksheets or rankings.</p>
      </td>
    </tr></table>

    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:16px;"><tr>
      <td valign="top" style="width:36px;"><div style="width:28px;height:28px;background:#1B4332;border-radius:8px;text-align:center;line-height:28px;"><span style="font-size:13px;font-weight:900;color:#E8960C;">A</span></div></td>
      <td style="padding-left:12px;">
        <p style="margin:0 0 2px;font-size:13px;font-weight:700;color:#111827;">AI-powered, with people at the heart.</p>
        <p style="margin:0;font-size:13px;color:#4B5563;line-height:1.65;">Technology supports our OAK Guides (teachers) in planning every class, so each child gets a well-prepared, consistent experience, and our Guides can give their full attention to your child. It never replaces them.</p>
      </td>
    </tr></table>

    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:32px;"><tr>
      <td valign="top" style="width:36px;"><div style="width:28px;height:28px;background:#1B4332;border-radius:8px;text-align:center;line-height:28px;"><span style="font-size:13px;font-weight:900;color:#E8960C;">K</span></div></td>
      <td style="padding-left:12px;">
        <p style="margin:0 0 2px;font-size:13px;font-weight:700;color:#111827;">We see every child.</p>
        <p style="margin:0;font-size:13px;color:#4B5563;line-height:1.65;">Each class has two OAK Guides — roughly one for every 10 to 12 children — so your child is known, not just counted.</p>
      </td>
    </tr></table>

    <p style="margin:0 0 14px;font-size:16px;font-weight:800;color:#111827;">What you can expect as a parent</p>
    <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #E5E7EB;border-radius:12px;overflow:hidden;margin-bottom:32px;">
      <tr style="background:#F9FAFB;">
        <td style="padding:11px 16px;font-size:12px;font-weight:700;color:#1B4332;border-bottom:1px solid #E5E7EB;width:28%;">Every day</td>
        <td style="padding:11px 16px;font-size:12px;color:#374151;border-bottom:1px solid #E5E7EB;">Photos and notes from the classroom, so you see your child's day and know what was learnt. No more guessing what happened at school.</td>
      </tr>
      <tr>
        <td style="padding:11px 16px;font-size:12px;font-weight:700;color:#1B4332;border-bottom:1px solid #E5E7EB;">Over time</td>
        <td style="padding:11px 16px;font-size:12px;color:#374151;border-bottom:1px solid #E5E7EB;">Your child's growth visible as it happens, not only at report time, recorded in a portfolio — never ranked or compared with other children.</td>
      </tr>
      <tr style="background:#F9FAFB;">
        <td style="padding:11px 16px;font-size:12px;font-weight:700;color:#1B4332;border-bottom:1px solid #E5E7EB;">At home</td>
        <td style="padding:11px 16px;font-size:12px;color:#374151;border-bottom:1px solid #E5E7EB;">Simple guidance on how to support your child's learning and confidence beyond school hours.</td>
      </tr>
      <tr>
        <td style="padding:11px 16px;font-size:12px;font-weight:700;color:#1B4332;">Always</td>
        <td style="padding:11px 16px;font-size:12px;color:#374151;">A direct line to your child's OAK Guide. You are a partner in your child's learning, not someone waiting for a report card.</td>
      </tr>
    </table>

    <p style="margin:0 0 20px;font-size:14px;color:#374151;line-height:1.75;">
      If this is the kind of childhood you want for your little one, we would love to continue the conversation, answer any questions, and welcome you back whenever you are ready.
    </p>
    <table cellpadding="0" cellspacing="0" style="margin-bottom:12px;"><tr>
      <td style="background:#1B4332;border-radius:10px;padding:14px 32px;">
        <a href="tel:+918884151721" style="color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;display:block;">Let's Continue the Conversation</a>
      </td>
    </tr></table>
    <p style="margin:0 0 32px;font-size:13px;color:#6B7280;">Or call us on <a href="tel:${phone || '+918884151721'}" style="color:#1B4332;font-weight:600;">${phone || '+91 88841 51721'}</a></p>

    <p style="margin:0 0 4px;font-size:14px;color:#374151;">With warm regards,</p>
    <p style="margin:0 0 4px;font-size:14px;font-weight:700;color:#1B4332;">Team Silver Oak Juniors</p>
    <p style="margin:0 0 32px;font-size:13px;color:#9CA3AF;">Seegehalli, Bengaluru</p>

    <div style="border-top:1px solid #F3F4F6;margin-bottom:24px;"></div>
    <p style="margin:0 0 10px;font-size:11px;font-weight:700;color:#9CA3AF;text-transform:uppercase;letter-spacing:0.8px;">Your Enquiry Reference</p>
    <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #E5E7EB;border-radius:10px;overflow:hidden;margin-bottom:32px;">
      ${tableRows}
    </table>
  </td></tr>

  <tr><td style="background:#1B4332;padding:28px 40px;">
    <p style="margin:0 0 10px;font-size:12px;font-weight:700;color:rgba(255,255,255,0.8);text-align:center;">Follow our journey</p>
    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:16px;"><tr><td align="center">
      <a href="https://www.instagram.com/silveroakjuniors_seegehalli" style="display:inline-block;background:rgba(255,255,255,0.12);border:1px solid rgba(255,255,255,0.2);border-radius:8px;padding:8px 20px;color:#ffffff;font-size:12px;font-weight:600;text-decoration:none;margin:0 6px;">Instagram</a>
      <a href="https://www.linkedin.com/company/silver-oak-juniors" style="display:inline-block;background:rgba(255,255,255,0.12);border:1px solid rgba(255,255,255,0.2);border-radius:8px;padding:8px 20px;color:#ffffff;font-size:12px;font-weight:600;text-decoration:none;margin:0 6px;">LinkedIn</a>
    </td></tr></table>
    <p style="margin:0 0 6px;font-size:11px;color:rgba(255,255,255,0.4);text-align:center;">
      Instagram: @silveroakjuniors_seegehalli &nbsp;|&nbsp; LinkedIn: silver_oak_juniors
    </p>
    <p style="margin:0;font-size:11px;color:rgba(255,255,255,0.35);text-align:center;line-height:1.6;">
      You are receiving this email because you visited Silver Oak Juniors, Seegehalli, to enquire about admission.<br>
      Powered by <a href="https://oakit.silveroakjuniors.in" style="color:#E8960C;font-weight:700;text-decoration:none;">oakit.ai</a>
    </p>
  </td></tr>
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

// ── GET /api/v1/admin/enquiries/academic-years — available year options ───────
// Returns the current year, next year, and any configured academic_years for the school.
router.get('/academic-years', async (req, res) => {
  try {
    const schoolId = req.user!.school_id;
    // Get configured academic years
    const rows = await pool.query(
      `SELECT label, is_current, start_date, end_date FROM academic_years
       WHERE school_id = $1 ORDER BY start_date DESC`,
      [schoolId]
    );
    // Always generate at least current + next 2 years as options even if not configured
    const now = new Date();
    const yr = now.getFullYear();
    const mo = now.getMonth() + 1; // 1-12
    // Academic year label: "YYYY-(YY+1)" where year starts in June
    function label(y: number) { return `${y}-${String(y + 1).slice(-2)}`; }
    const currentCalYear = mo >= 6 ? yr : yr - 1;
    const generated = [
      { label: label(currentCalYear - 1), is_current: false },
      { label: label(currentCalYear),     is_current: true  },
      { label: label(currentCalYear + 1), is_current: false },
    ];
    // Merge configured + generated, dedupe by label, configured rows win for is_current
    const configuredLabels = new Set(rows.rows.map((r: any) => r.label));
    const merged = [...rows.rows, ...generated.filter(g => !configuredLabels.has(g.label))];
    merged.sort((a: any, b: any) => b.label.localeCompare(a.label));
    // Suggest the "default" year for a new enquiry (next year if Nov-Dec, else current)
    const defaultYear = mo >= 11 ? label(currentCalYear + 1) : label(currentCalYear);
    return res.json({ years: merged, default: defaultYear });
  } catch (err) {
    console.error('[admin enquiries GET /academic-years]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── GET /api/v1/admin/enquiries/fee-check?class_id=&academic_year= ───────────
// Called by the convert wizard to tell admin if fees are set up for the target year.
router.get('/fee-check', async (req, res) => {
  try {
    const schoolId = req.user!.school_id;
    const { class_id, academic_year } = req.query as { class_id?: string; academic_year?: string };
    if (!class_id) return res.status(400).json({ error: 'class_id is required' });
    const q = await pool.query(
      `SELECT fs.id, fs.name, fs.academic_year,
              COUNT(fh.id)::int AS fee_head_count
       FROM fee_structures fs
       JOIN fee_heads fh ON fh.fee_structure_id = fs.id AND fh.deleted_at IS NULL
       WHERE fs.school_id = $1 AND fs.class_id = $2 AND fs.is_active = true
         ${academic_year ? `AND fs.academic_year = $3` : ''}
       GROUP BY fs.id, fs.name, fs.academic_year
       LIMIT 1`,
      academic_year ? [schoolId, class_id, academic_year] : [schoolId, class_id]
    );
    const available = q.rows.length > 0;
    return res.json({
      available,
      fee_structure: available ? q.rows[0] : null,
      message: available
        ? `Fee structure found for ${academic_year || 'this class'} (${q.rows[0].fee_head_count} fee heads).`
        : academic_year
          ? `No fee structure set up for ${academic_year} yet. The student will be admitted without fee assignment — you can assign fees later.`
          : 'No fee structure set up for this class.',
    });
  } catch (err) {
    console.error('[admin enquiries GET /fee-check]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── GET /api/v1/admin/enquiries/check-phone ───────────────────────────────────
// Called onBlur of the contact number field — returns any existing open enquiry
// for that number so the form can warn before the user fills everything else in.
router.get('/check-phone', async (req, res) => {
  try {
    const schoolId = req.user!.school_id;
    const { phone } = req.query as { phone?: string };
    if (!phone) return res.json({ exists: false });
    const cleaned = String(phone).replace(/\D/g, '');
    if (cleaned.length !== 10) return res.json({ exists: false });
    const result = await pool.query(
      `SELECT id, student_name, parent_name, status, created_at
       FROM enquiries
       WHERE school_id = $1 AND contact_number = $2
       ORDER BY created_at DESC LIMIT 1`,
      [schoolId, cleaned]
    );
    if (result.rows.length === 0) return res.json({ exists: false });
    const enq = result.rows[0];
    return res.json({ exists: true, enquiry: enq });
  } catch (err) {
    console.error('[admin enquiries GET /check-phone]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── GET /api/v1/admin/enquiries/email-preview ────────────────────────────────
router.get('/email-preview', async (req, res) => {
  try {
    const schoolId = req.user!.school_id;
    const { parentName, studentName, classOfInterest, childAge, contactNumber, email, notes, enquiryDate } = req.query as Record<string, string>;
    if (!parentName || !studentName || !email || !contactNumber)
      return res.status(400).json({ error: 'parentName, studentName, email and contactNumber are required' });
    const schoolResult = await pool.query('SELECT name, contact FROM schools WHERE id = $1', [schoolId]);
    const schoolName = schoolResult.rows[0]?.name || 'Our School';
    const schoolPhone = schoolResult.rows[0]?.contact?.phone || schoolResult.rows[0]?.contact?.mobile || '';
    const html = enquiryConfirmationHtml({
      schoolName, parentName, studentName,
      classOfInterest: classOfInterest || '', childAge, contactNumber, email, notes,
      schoolPhone,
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
    const { student_name, parent_name, contact_number, email, class_of_interest, child_age, notes, send_email, academic_year } = req.body as {
      student_name: string; parent_name: string; contact_number: string; email: string;
      class_of_interest?: string; child_age?: string; notes?: string; send_email?: boolean;
      academic_year?: string;
    };

    if (!student_name?.trim()) return res.status(400).json({ error: "Child's name is required" });
    if (!parent_name?.trim())  return res.status(400).json({ error: 'Parent name is required' });
    if (!email?.trim())        return res.status(400).json({ error: 'Email is required' });
    if (!contact_number)       return res.status(400).json({ error: 'Contact number is required' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
      return res.status(400).json({ error: 'Please enter a valid email address' });

    const cleaned = String(contact_number).replace(/\D/g, '');
    if (cleaned.length !== 10)
      return res.status(400).json({ error: 'Contact number must be exactly 10 digits' });

    const schoolResult = await pool.query('SELECT name, contact FROM schools WHERE id = $1', [schoolId]);
    const schoolName = schoolResult.rows[0]?.name || 'Our School';
    const schoolPhone = schoolResult.rows[0]?.contact?.phone || schoolResult.rows[0]?.contact?.mobile || '';

    const result = await pool.query(
      `INSERT INTO enquiries
         (school_id, student_name, parent_name, contact_number, email,
          class_of_interest, child_age, notes, academic_year, status, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'open', $10)
       RETURNING *`,
      [schoolId, student_name.trim(), parent_name.trim(), cleaned,
       email.trim().toLowerCase(), class_of_interest?.trim() || null,
       child_age?.trim() || null, notes?.trim() || null,
       academic_year?.trim() || null, createdBy]
    );

    const enquiry = result.rows[0];
    let emailSent = false;

    if (send_email && email) {
      try {
        const html = enquiryConfirmationHtml({
          schoolName, parentName: parent_name.trim(), studentName: student_name.trim(),
          classOfInterest: class_of_interest || '', childAge: child_age,
          contactNumber: cleaned, email: email.trim().toLowerCase(), notes,
          schoolPhone,
          enquiryDate: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }),
        });
        await sendMail({ to: email.trim().toLowerCase(), subject: `Enquiry Confirmation — ${schoolName}`, html });
        await pool.query(`UPDATE enquiries SET email_sent_at = now() WHERE id = $1`, [enquiry.id]);
        emailSent = true;
      } catch (mailErr) {
        console.error('[admin enquiries POST /] email send failed:', mailErr);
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
    const { status, notes, converted_student_id, academic_year } = req.body as {
      status?: string; notes?: string; converted_student_id?: string; academic_year?: string;
    };
    const existing = await pool.query(
      `SELECT id FROM enquiries WHERE id = $1 AND school_id = $2`, [id, schoolId]
    );
    if (existing.rows.length === 0) return res.status(404).json({ error: 'Enquiry not found' });

    const updates: string[] = [];
    const values: any[] = [];
    let idx = 1;
    if (status && ['open', 'converted', 'closed'].includes(status)) { updates.push(`status = $${idx++}`); values.push(status); }
    if (notes !== undefined) { updates.push(`notes = $${idx++}`); values.push(notes); }
    if (converted_student_id) { updates.push(`converted_student_id = $${idx++}`); values.push(converted_student_id); }
    if (academic_year !== undefined) { updates.push(`academic_year = $${idx++}`); values.push(academic_year || null); }
    if (updates.length === 0) return res.status(400).json({ error: 'Nothing to update' });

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
