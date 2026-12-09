import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { pool } from '../../lib/db';
import { jwtVerify, permissionGuard } from '../../middleware/auth';
import { sendMail } from '../../lib/mailer';

const router = Router();

// All routes require authentication
router.use(jwtVerify);

const VALID_STATUSES = ['open', 'converted', 'closed'] as const;
type EnquiryStatus = typeof VALID_STATUSES[number];

// ── Enquiry confirmation email HTML (shared with admin/enquiries.ts) ─────────
function enquiryConfirmationHtml(opts: {
  schoolName: string; parentName: string; studentName: string;
  classOfInterest: string; childAge?: string; contactNumber: string;
  email: string; notes?: string; enquiryDate: string;
}): string {
  const rows: [string, string][] = [
    ['Child\'s Name',    opts.studentName],
    ['Class Interested', opts.classOfInterest || '—'],
    ['Child\'s Age',     opts.childAge || '—'],
    ['Parent Name',      opts.parentName],
    ['Contact Number',   opts.contactNumber],
    ['Email',            opts.email],
    ['Enquiry Date',     opts.enquiryDate],
    ...(opts.notes ? [['Notes', opts.notes] as [string, string]] : []),
  ];
  const tableRows = rows.map(([label, value]) => `
    <tr>
      <td style="padding:10px 16px;font-size:13px;font-weight:600;color:#6B7280;white-space:nowrap;width:40%;border-bottom:1px solid #F3F4F6;">${label}</td>
      <td style="padding:10px 16px;font-size:13px;color:#111827;border-bottom:1px solid #F3F4F6;">${value}</td>
    </tr>`).join('');

  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>Enquiry Confirmation</title></head>
<body style="margin:0;padding:0;font-family:'Segoe UI',Arial,sans-serif;background:#F7F8FA;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#F7F8FA;padding:32px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 2px 16px rgba(0,0,0,0.08);">
        <tr><td style="background:#1B4332;padding:28px 36px;">
          <div style="font-size:22px;font-weight:900;color:#fff;">${opts.schoolName}</div>
          <div style="font-size:11px;color:rgba(255,255,255,0.5);margin-top:3px;font-weight:600;letter-spacing:1px;text-transform:uppercase;">Admissions Enquiry</div>
        </td></tr>
        <tr><td style="padding:36px 36px 24px;">
          <h2 style="margin:0 0 8px;font-size:22px;color:#111827;font-weight:900;">Thank You for Your Enquiry</h2>
          <p style="margin:0 0 24px;font-size:14px;color:#6B7280;line-height:1.6;">
            Dear ${opts.parentName}, thank you for enquiring about admission at <strong>${opts.schoolName}</strong>.
            Our admissions team will be in touch with you shortly.
          </p>
          <div style="border:1px solid #E5E7EB;border-radius:12px;overflow:hidden;margin-bottom:28px;">
            <div style="background:#F9FAFB;padding:12px 16px;border-bottom:1px solid #E5E7EB;">
              <p style="margin:0;font-size:11px;font-weight:700;color:#374151;text-transform:uppercase;letter-spacing:0.8px;">Enquiry Details</p>
            </div>
            <table width="100%" cellpadding="0" cellspacing="0">${tableRows}</table>
          </div>
          <div style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:12px;padding:16px 20px;margin-bottom:28px;">
            <p style="margin:0;font-size:13px;color:#065F46;line-height:1.6;">
              Our team will contact you on <strong>${opts.contactNumber}</strong> within 1–2 working days to schedule a school visit.
            </p>
          </div>
          <p style="margin:0;font-size:12px;color:#9CA3AF;">For urgent queries, please reply to this email or contact us directly.</p>
        </td></tr>
        <tr><td style="background:#1B4332;padding:24px 36px;text-align:center;">
          <p style="margin:0;font-size:11px;color:rgba(255,255,255,0.7);">
            ${opts.schoolName} · Admissions Team &nbsp;·&nbsp;
            Powered by <a href="https://oakit.silveroakjuniors.in" style="color:#E8960C;font-weight:700;text-decoration:none;">oakit.ai</a>
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

// ── GET /api/v1/financial/enquiries/email-preview ────────────────────────────
router.get('/email-preview', permissionGuard('VIEW_FEES'), async (req, res) => {
  try {
    const schoolId = req.user!.school_id;
    const { parentName, studentName, classOfInterest, childAge, contactNumber, email, notes, enquiryDate } = req.query as Record<string, string>;
    if (!parentName || !studentName || !email || !contactNumber)
      return res.status(400).json({ error: 'parentName, studentName, email and contactNumber are required' });
    const schoolResult = await pool.query('SELECT name FROM schools WHERE id = $1', [schoolId]);
    const schoolName = schoolResult.rows[0]?.name || 'Our School';
    const html = enquiryConfirmationHtml({
      schoolName, parentName, studentName,
      classOfInterest: classOfInterest || '', childAge, contactNumber, email, notes,
      enquiryDate: enquiryDate || new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }),
    });
    return res.json({ html, to: email, subject: `Enquiry Confirmation — ${schoolName}` });
  } catch (err) {
    console.error('[enquiries GET /email-preview]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── POST /api/v1/financial/enquiries ─────────────────────────────────────────
// Creates a new enquiry for the school.
router.post(
  '/',
  permissionGuard('VIEW_FEES'),
  async (req, res) => {
    try {
      const schoolId = req.user!.school_id;
      const createdBy = req.user!.id;
      const {
        student_name, parent_name, contact_number, email,
        class_of_interest, child_age, enquiry_date, notes, send_email,
      } = req.body as {
        student_name: string; parent_name: string; contact_number: string;
        email: string; class_of_interest?: string; child_age?: string;
        enquiry_date?: string; notes?: string; send_email?: boolean;
      };

      // Required field validation
      if (!student_name?.trim()) return res.status(400).json({ error: 'Child\'s name is required' });
      if (!parent_name?.trim())  return res.status(400).json({ error: 'Parent name is required' });
      if (!email?.trim())        return res.status(400).json({ error: 'Email is required' });
      if (!contact_number)       return res.status(400).json({ error: 'Contact number is required' });

      // Email format
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
        return res.status(400).json({ error: 'Please enter a valid email address' });

      // Contact: exactly 10 digits
      const cleaned = String(contact_number).replace(/\D/g, '');
      if (cleaned.length !== 10)
        return res.status(400).json({ error: 'Contact number must be exactly 10 digits' });

      const schoolResult = await pool.query('SELECT name FROM schools WHERE id = $1', [schoolId]);
      const schoolName = schoolResult.rows[0]?.name || 'Our School';

      const result = await pool.query(
        `INSERT INTO enquiries (
           school_id, student_name, parent_name, contact_number, email,
           class_of_interest, child_age, enquiry_date, status, notes, created_by
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'open', $9, $10)
         RETURNING *`,
        [
          schoolId, student_name.trim(), parent_name.trim(), cleaned,
          email.trim().toLowerCase(), class_of_interest?.trim() ?? null,
          child_age?.trim() ?? null, enquiry_date ?? null,
          notes?.trim() ?? null, createdBy,
        ]
      );

      const enquiry = result.rows[0];
      let emailSent = false;

      if (send_email && email) {
        try {
          const html = enquiryConfirmationHtml({
            schoolName, parentName: parent_name.trim(), studentName: student_name.trim(),
            classOfInterest: class_of_interest || '', childAge: child_age,
            contactNumber: cleaned, email: email.trim().toLowerCase(), notes,
            enquiryDate: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }),
          });
          await sendMail({ to: email.trim().toLowerCase(), subject: `Enquiry Confirmation — ${schoolName}`, html });
          await pool.query(`UPDATE enquiries SET email_sent_at = now() WHERE id = $1`, [enquiry.id]);
          emailSent = true;
        } catch (mailErr) {
          console.error('[enquiries POST /] email send failed:', mailErr);
        }
      }

      return res.status(201).json({ ...enquiry, email_sent: emailSent });
    } catch (err) {
      console.error('[enquiries POST /]', err);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// ── GET /api/v1/financial/enquiries ──────────────────────────────────────────
// Lists enquiries for the school, with optional status filter + serial numbers.
router.get(
  '/',
  permissionGuard('VIEW_FEES'),
  async (req, res) => {
    try {
      const schoolId = req.user!.school_id;
      const { status } = req.query as { status?: string };

      if (status && !VALID_STATUSES.includes(status as EnquiryStatus)) {
        return res.status(400).json({
          error: `status must be one of: ${VALID_STATUSES.join(', ')}`,
        });
      }

      const params: any[] = [schoolId];
      let filter = '';
      if (status) { filter = ` AND status = $2`; params.push(status); }

      const result = await pool.query(
        `SELECT
           ROW_NUMBER() OVER (ORDER BY created_at DESC) AS sl_no,
           *
         FROM enquiries
         WHERE school_id = $1${filter}
         ORDER BY created_at DESC`,
        params
      );
      return res.json(result.rows);
    } catch (err) {
      console.error('[enquiries GET /]', err);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// ── GET /api/v1/financial/enquiries/:id ───────────────────────────────────────
// Get a single enquiry by ID.
router.get(
  '/:id',
  permissionGuard('VIEW_FEES'),
  async (req, res) => {
    try {
      const schoolId = req.user!.school_id;
      const { id } = req.params;
      const result = await pool.query(
        `SELECT * FROM enquiries WHERE id = $1 AND school_id = $2`,
        [id, schoolId]
      );
      if (result.rows.length === 0)
        return res.status(404).json({ error: 'Enquiry not found' });
      return res.json(result.rows[0]);
    } catch (err) {
      console.error('[enquiries GET /:id]', err);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// ── PUT /api/v1/financial/enquiries/:id ───────────────────────────────────────
// Updates status and/or notes on an enquiry.
router.put(
  '/:id',
  permissionGuard('VIEW_FEES'),
  async (req, res) => {
    try {
      const schoolId = req.user!.school_id;
      const { id } = req.params;
      const { status, notes } = req.body as {
        status?: string;
        notes?: string;
      };

      if (status && !VALID_STATUSES.includes(status as EnquiryStatus)) {
        return res.status(400).json({
          error: `status must be one of: ${VALID_STATUSES.join(', ')}`,
        });
      }

      // Verify ownership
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

      if (status !== undefined) {
        updates.push(`status = $${idx++}`);
        values.push(status);
      }
      if (notes !== undefined) {
        updates.push(`notes = $${idx++}`);
        values.push(notes);
      }

      if (updates.length === 0) {
        return res.status(400).json({ error: 'No fields to update' });
      }

      values.push(id, schoolId);

      const result = await pool.query(
        `UPDATE enquiries SET ${updates.join(', ')}
         WHERE id = $${idx++} AND school_id = $${idx}
         RETURNING *`,
        values
      );

      return res.json(result.rows[0]);
    } catch (err) {
      console.error('[enquiries PUT /:id]', err);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// ── POST /api/v1/financial/enquiries/:id/convert ─────────────────────────────
// Converts an enquiry to an admission.
// Steps (all in a transaction):
//   1. Fetch enquiry, verify it belongs to this school and is status = 'open'
//   2. Create student record
//   3. Link or create parent account
//   4. Find active fee structure for the class
//   5. Bulk-insert student_fee_accounts if fee structure exists
//   6. Update enquiry to 'converted'
//   7. Return { student_id, parent_id, fee_accounts_created }
router.post(
  '/:id/convert',
  permissionGuard('VIEW_FEES'),
  async (req, res) => {
    const client = await pool.connect();
    try {
      const schoolId = req.user!.school_id;
      const { id } = req.params;
      const { class_id, section_id, admission_date } = req.body as {
        class_id: string;
        section_id?: string;
        admission_date?: string;
      };

      if (!class_id) {
        return res.status(400).json({ error: 'class_id is required' });
      }

      await client.query('BEGIN');

      // Step 1: Fetch enquiry, verify ownership and open status
      const enquiryResult = await client.query(
        `SELECT * FROM enquiries WHERE id = $1 AND school_id = $2`,
        [id, schoolId]
      );
      if (enquiryResult.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Enquiry not found' });
      }
      const enquiry = enquiryResult.rows[0];
      if (enquiry.status !== 'open') {
        await client.query('ROLLBACK');
        return res.status(400).json({
          error: `Enquiry is not open (current status: ${enquiry.status})`,
        });
      }

      // Step 2: Create student record
      const studentResult = await client.query(
        `INSERT INTO students (school_id, name, class_id, section_id, status, created_at)
         VALUES ($1, $2, $3, $4, 'active', now())
         RETURNING id`,
        [schoolId, enquiry.student_name, class_id, section_id ?? null]
      );
      const studentId: string = studentResult.rows[0].id;

      // Step 3: Check if parent account exists with matching mobile
      const existingParentResult = await client.query(
        `SELECT id FROM users WHERE mobile = $1 AND school_id = $2 LIMIT 1`,
        [enquiry.contact_number, schoolId]
      );

      let parentId: string;

      if (existingParentResult.rows.length > 0) {
        // Link existing parent
        parentId = existingParentResult.rows[0].id;
        await client.query(
          `INSERT INTO student_parents (student_id, parent_id)
           VALUES ($1, $2)
           ON CONFLICT DO NOTHING`,
          [studentId, parentId]
        );
      } else {
        // Create new parent user — initial password is the contact number itself
        const passwordHash = await bcrypt.hash(enquiry.contact_number, 10);
        const newParentResult = await client.query(
          `INSERT INTO users (school_id, name, mobile, role, password_hash)
           VALUES ($1, $2, $3, 'parent', $4)
           RETURNING id`,
          [schoolId, enquiry.parent_name, enquiry.contact_number, passwordHash]
        );
        parentId = newParentResult.rows[0].id;

        await client.query(
          `INSERT INTO student_parents (student_id, parent_id)
           VALUES ($1, $2)
           ON CONFLICT DO NOTHING`,
          [studentId, parentId]
        );
      }

      // Step 4: Find active fee structure for the class
      const feeStructureResult = await client.query(
        `SELECT * FROM fee_structures
         WHERE class_id = $1 AND school_id = $2 AND is_active = true
         LIMIT 1`,
        [class_id, schoolId]
      );

      let feeAccountsCreated = 0;

      if (feeStructureResult.rows.length > 0) {
        const feeStructure = feeStructureResult.rows[0];

        // Step 5: Fetch fee heads and bulk-insert student_fee_accounts
        const headsResult = await client.query(
          `SELECT * FROM fee_heads
           WHERE fee_structure_id = $1 AND school_id = $2 AND deleted_at IS NULL`,
          [feeStructure.id, schoolId]
        );
        const feeHeads = headsResult.rows;

        for (const head of feeHeads) {
          const assignedAmount =
            head.rounded_monthly_fee ??
            head.calculated_monthly_fee ??
            head.amount ??
            0;

          await client.query(
            `INSERT INTO student_fee_accounts (
               student_id, school_id, fee_head_id,
               assigned_amount, outstanding_balance,
               status, admission_date
             ) VALUES ($1, $2, $3, $4, $5, 'pending', $6)
             ON CONFLICT DO NOTHING`,
            [
              studentId,
              schoolId,
              head.id,
              assignedAmount,
              assignedAmount,
              admission_date ?? null,
            ]
          );
          feeAccountsCreated++;
        }
      }

      // Step 6: Update enquiry to 'converted'
      await client.query(
        `UPDATE enquiries
         SET status = 'converted', converted_student_id = $1
         WHERE id = $2 AND school_id = $3`,
        [studentId, id, schoolId]
      );

      await client.query('COMMIT');

      // Step 7: Return result
      return res.status(201).json({
        student_id: studentId,
        parent_id: parentId,
        fee_accounts_created: feeAccountsCreated,
      });
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('[enquiries POST /:id/convert]', err);
      return res.status(500).json({ error: 'Internal server error' });
    } finally {
      client.release();
    }
  }
);

// ── POST /api/v1/financial/enquiries/:id/onboarding-fee-assignment ────────────
// Preview endpoint — computes effective amounts for selected fee components.
// Does NOT save anything.
router.post(
  '/:id/onboarding-fee-assignment',
  permissionGuard('VIEW_FEES'),
  async (req, res) => {
    try {
      const schoolId = req.user!.school_id;
      const { id } = req.params;
      const { fee_components } = req.body as {
        fee_components: Array<{
          fee_head_id: string;
          custom_amount?: number;
          hours_per_day?: number;
          days_per_week?: number;
          transport_route?: string;
          transport_stop?: string;
          selected_activities?: string[];
        }>;
      };

      if (!Array.isArray(fee_components) || fee_components.length === 0) {
        return res.status(400).json({ error: 'fee_components array is required' });
      }

      // Verify enquiry belongs to this school
      const enquiryResult = await pool.query(
        `SELECT id FROM enquiries WHERE id = $1 AND school_id = $2`,
        [id, schoolId]
      );
      if (enquiryResult.rows.length === 0) {
        return res.status(404).json({ error: 'Enquiry not found' });
      }

      const lineItems: Array<{
        fee_head_id: string;
        fee_head_name: string;
        effective_amount: number;
        custom_amount?: number;
        transport_route?: string;
        transport_stop?: string;
        selected_activities?: string[];
      }> = [];

      let total = 0;

      for (const component of fee_components) {
        const headResult = await pool.query(
          `SELECT * FROM fee_heads WHERE id = $1 AND school_id = $2 AND deleted_at IS NULL`,
          [component.fee_head_id, schoolId]
        );

        if (headResult.rows.length === 0) {
          return res.status(404).json({
            error: `Fee head not found: ${component.fee_head_id}`,
          });
        }

        const head = headResult.rows[0];

        // Effective amount: custom_amount if provided, else rounded_monthly_fee ?? calculated_monthly_fee ?? amount
        const effectiveAmount =
          component.custom_amount !== undefined
            ? component.custom_amount
            : (head.rounded_monthly_fee ??
               head.calculated_monthly_fee ??
               head.amount ??
               0);

        total += effectiveAmount;

        lineItems.push({
          fee_head_id: head.id,
          fee_head_name: head.name,
          effective_amount: effectiveAmount,
          ...(component.custom_amount !== undefined && { custom_amount: component.custom_amount }),
          ...(component.transport_route && { transport_route: component.transport_route }),
          ...(component.transport_stop && { transport_stop: component.transport_stop }),
          ...(component.selected_activities && { selected_activities: component.selected_activities }),
        });
      }

      return res.json({ line_items: lineItems, total });
    } catch (err) {
      console.error('[enquiries POST /:id/onboarding-fee-assignment]', err);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// ── POST /api/v1/financial/enquiries/:id/onboarding-fee-assignment/confirm ────
// Saves the fee assignment for the student linked to this enquiry.
router.post(
  '/:id/onboarding-fee-assignment/confirm',
  permissionGuard('VIEW_FEES'),
  async (req, res) => {
    const client = await pool.connect();
    try {
      const schoolId = req.user!.school_id;
      const { id } = req.params;
      const { fee_components } = req.body as {
        fee_components: Array<{
          fee_head_id: string;
          custom_amount?: number;
          hours_per_day?: number;
          days_per_week?: number;
          transport_route?: string;
          transport_stop?: string;
          selected_activities?: string[];
        }>;
      };

      if (!Array.isArray(fee_components) || fee_components.length === 0) {
        return res.status(400).json({ error: 'fee_components array is required' });
      }

      // Fetch enquiry and verify it belongs to this school and has been converted
      const enquiryResult = await client.query(
        `SELECT * FROM enquiries WHERE id = $1 AND school_id = $2`,
        [id, schoolId]
      );
      if (enquiryResult.rows.length === 0) {
        return res.status(404).json({ error: 'Enquiry not found' });
      }
      const enquiry = enquiryResult.rows[0];

      if (!enquiry.converted_student_id) {
        return res.status(400).json({
          error: 'Enquiry has not been converted to an admission yet',
        });
      }

      const studentId: string = enquiry.converted_student_id;

      await client.query('BEGIN');

      let accountsCreated = 0;

      for (const component of fee_components) {
        const headResult = await client.query(
          `SELECT * FROM fee_heads WHERE id = $1 AND school_id = $2 AND deleted_at IS NULL`,
          [component.fee_head_id, schoolId]
        );

        if (headResult.rows.length === 0) {
          await client.query('ROLLBACK');
          return res.status(404).json({
            error: `Fee head not found: ${component.fee_head_id}`,
          });
        }

        const head = headResult.rows[0];

        const assignedAmount =
          component.custom_amount !== undefined
            ? component.custom_amount
            : (head.rounded_monthly_fee ??
               head.calculated_monthly_fee ??
               head.amount ??
               0);

        const insertResult = await client.query(
          `INSERT INTO student_fee_accounts (
             student_id, school_id, fee_head_id,
             assigned_amount, outstanding_balance,
             status, admission_date
           ) VALUES ($1, $2, $3, $4, $5, 'pending', CURRENT_DATE)
           ON CONFLICT DO NOTHING
           RETURNING id`,
          [studentId, schoolId, head.id, assignedAmount, assignedAmount]
        );

        if (insertResult.rowCount && insertResult.rowCount > 0) {
          accountsCreated++;
        }
      }

      await client.query('COMMIT');

      return res.json({ success: true, accounts_created: accountsCreated });
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('[enquiries POST /:id/onboarding-fee-assignment/confirm]', err);
      return res.status(500).json({ error: 'Internal server error' });
    } finally {
      client.release();
    }
  }
);

export default router;
