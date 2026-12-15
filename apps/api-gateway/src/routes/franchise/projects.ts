import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify, forceResetGuard, franchiseScope } from '../../middleware/auth';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { sendPartnerInvite, sendProjectAssigned } from '../../lib/mailer';

// NOTE: Public partner/vendor auth routes (accept-invite, login) live in
// ./publicAuth.ts, mounted BEFORE the other /api/v1/franchise routers.

const router = Router();
router.use(jwtVerify, forceResetGuard, franchiseScope);

function getFranchiseId(req: Request): string | null {
  if (req.user!.role === 'super_admin') return (req.query.franchise_id as string) || null;
  return (req.user as any).franchise_id || null;
}

// ── GET /partners ─────────────────────────────────────────────────────────────
router.get('/partners', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });
    const result = await pool.query(
      `SELECT id, name, email, mobile, company_name, city, is_active,
              invite_sent_at, invite_accepted_at, created_at
       FROM franchise_partners WHERE franchise_id = $1 ORDER BY created_at DESC`,
      [franchiseId]
    );
    return res.json(result.rows);
  } catch (err) { console.error('[franchise/partners GET]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── POST /partners — invite a new partner ─────────────────────────────────────
router.post('/partners', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });
    const { name, email, official_email, mobile, company_name, city, notes, partner_type } = req.body;
    if (!name?.trim() || !email?.trim()) return res.status(400).json({ error: 'name and email are required' });

    // official_email must be @silveroakjuniors.in for franchisees
    const type = partner_type || 'franchisee';
    if (type === 'franchisee' && official_email && !official_email.trim().toLowerCase().endsWith('@silveroakjuniors.in')) {
      return res.status(400).json({ error: 'Official email for franchisees must be a @silveroakjuniors.in address' });
    }

    const inviteToken = crypto.randomBytes(32).toString('hex');
    const FRONTEND_URL = process.env.FRONTEND_URL || 'https://oakit.silveroakjuniors.in';
    const inviteUrl = `${FRONTEND_URL}/partner/accept-invite?token=${inviteToken}`;

    const result = await pool.query(
      `INSERT INTO franchise_partners
         (franchise_id, name, email, official_email, mobile, company_name, city, notes, partner_type, invite_token, invite_sent_at, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now(),$11)
       RETURNING id, name, email, official_email, invite_token`,
      [franchiseId, name.trim(), email.trim().toLowerCase(),
       official_email?.trim().toLowerCase() || null,
       mobile||null, company_name||null, city||null, notes||null, type, inviteToken, req.user!.id]
    );

    const partner = result.rows[0];

    // Send invite email to official_email (franchisees) or personal email (others)
    const sendTo = partner.official_email || partner.email;
    sendPartnerInvite({
      toEmail: sendTo,
      partnerName: name.trim(),
      inviteUrl,
      officialEmail: partner.official_email || partner.email,
    }).catch(() => {}); // fire-and-forget

    return res.status(201).json({ ...partner, invite_url: inviteUrl });
  } catch (err: any) {
    if (err?.code === '23505') return res.status(409).json({ error: 'A partner with this email already exists' });
    console.error('[franchise/partners POST]', err); return res.status(500).json({ error: 'Internal server error' });
  }
});



// ── GET /partners/:id — used by resend + detail ──────────────────────────────
// ── POST /partners/:id/resend-invite — regenerate token and email again ─────
router.post('/partners/:id/resend-invite', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });

    const row = await pool.query(
      `SELECT id, name, email, official_email, invite_accepted_at
       FROM franchise_partners WHERE id = $1 AND franchise_id = $2`,
      [req.params.id, franchiseId]
    );
    if (row.rows.length === 0) return res.status(404).json({ error: 'Partner not found' });
    if (row.rows[0].invite_accepted_at) {
      return res.status(400).json({ error: 'This partner has already activated their account' });
    }

    const partner = row.rows[0];
    const inviteToken = crypto.randomBytes(32).toString('hex');
    const FRONTEND_URL = process.env.FRONTEND_URL || 'https://oakit.silveroakjuniors.in';
    const inviteUrl = `${FRONTEND_URL}/partner/accept-invite?token=${inviteToken}`;

    await pool.query(
      `UPDATE franchise_partners SET invite_token=$1, invite_sent_at=now() WHERE id=$2`,
      [inviteToken, partner.id]
    );

    const { sendPartnerInvite } = await import('../../lib/mailer');
    sendPartnerInvite({
      toEmail: partner.official_email || partner.email,
      partnerName: partner.name,
      inviteUrl,
      officialEmail: partner.official_email || partner.email,
    }).catch(() => {});

    return res.json({ success: true, invite_url: inviteUrl, sent_to: partner.official_email || partner.email });
  } catch (err) { console.error('[resend-invite]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── PATCH /partners/:id — edit partner ────────────────────────────────────────
router.patch('/partners/:id', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });

    const { name, email, official_email, mobile, company_name, city, notes, is_active } = req.body;
    if (official_email && !String(official_email).trim().toLowerCase().endsWith('@silveroakjuniors.in')) {
      return res.status(400).json({ error: 'Official email must be a @silveroakjuniors.in address' });
    }

    const result = await pool.query(
      `UPDATE franchise_partners SET
         name          = COALESCE($1, name),
         email         = COALESCE($2, email),
         official_email = COALESCE($3, official_email),
         mobile        = COALESCE($4, mobile),
         company_name  = COALESCE($5, company_name),
         city          = COALESCE($6, city),
         notes         = COALESCE($7, notes),
         is_active     = COALESCE($8, is_active)
       WHERE id = $9 AND franchise_id = $10
       RETURNING id, name, email, official_email, mobile, company_name, city, notes, is_active, invite_accepted_at`,
      [name?.trim() || null,
       email?.trim().toLowerCase() || null,
       official_email?.trim().toLowerCase() || null,
       mobile || null, company_name || null, city || null, notes || null,
       is_active !== undefined ? is_active : null,
       req.params.id, franchiseId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Partner not found' });
    return res.json(result.rows[0]);
  } catch (err: any) {
    if (err?.code === '23505') return res.status(409).json({ error: 'A partner with this email already exists' });
    console.error('[partners PATCH]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── DELETE /partners/:id — delete partner ─────────────────────────────────────
router.delete('/partners/:id', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });

    const partner = await pool.query(
      `SELECT id FROM franchise_partners WHERE id=$1 AND franchise_id=$2`,
      [req.params.id, franchiseId]
    );
    if (partner.rows.length === 0) return res.status(404).json({ error: 'Partner not found' });

    // Check for assigned projects
    const projects = await pool.query(
      `SELECT name FROM franchise_projects WHERE franchise_partner_id=$1 AND deleted_at IS NULL`,
      [req.params.id]
    );
    if (projects.rows.length > 0) {
      const names = projects.rows.map((r: any) => r.name).join(', ');
      return res.status(409).json({ error: `Partner is assigned to project(s): ${names}. Remove the assignment first.` });
    }

    await pool.query(`DELETE FROM franchise_partners WHERE id=$1`, [req.params.id]);
    return res.json({ success: true });
  } catch (err) {
    console.error('[partners DELETE]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── GET /projects ──────────────────────────────────────────────────────────────
router.get('/projects', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });
    const result = await pool.query(
      `SELECT fp.*, fp2.name AS partner_name, fp2.email AS partner_email, fp2.company_name,
              s.name AS linked_school_name,
              (SELECT COUNT(*)::int FROM franchise_checklist_items fci WHERE fci.project_id = fp.id) AS total_items,
              (SELECT COUNT(*)::int FROM franchise_checklist_items fci WHERE fci.project_id = fp.id AND fci.status = 'completed') AS completed_items
       FROM franchise_projects fp
       LEFT JOIN franchise_partners fp2 ON fp2.id = fp.franchise_partner_id
       LEFT JOIN schools s ON s.id = fp.linked_school_id
       WHERE fp.franchise_id = $1 AND fp.deleted_at IS NULL
       ORDER BY fp.created_at DESC`,
      [franchiseId]
    );
    return res.json(result.rows);
  } catch (err) { console.error('[franchise/projects GET]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── POST /projects — create project + instantiate checklist ───────────────────
router.post('/projects', async (req: Request, res: Response) => {
  const client = await pool.connect();
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });
    const { name, description, city, franchise_partner_id, linked_school_id, start_date, expected_launch_date, budget, notes, priority } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: 'name is required' });

    await client.query('BEGIN');

    const proj = await client.query(
      `INSERT INTO franchise_projects (franchise_id, franchise_partner_id, linked_school_id, name, description, city, start_date, expected_launch_date, budget, notes, priority, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [franchiseId, franchise_partner_id||null, linked_school_id||null, name.trim(), description||null, city||null, start_date||null, expected_launch_date||null, budget||null, notes||null, priority||'high', req.user!.id]
    );
    const projectId = proj.rows[0].id;

    // Instantiate checklist from global template
    const templates = await client.query(
      `SELECT * FROM franchise_checklist_templates WHERE franchise_id IS NULL OR franchise_id = $1 ORDER BY sort_category, sort_order`,
      [franchiseId]
    );

    if (templates.rows.length > 0) {
      const vals = templates.rows.map((t: any, i: number) =>
        `($1, '${t.id}', '${t.category.replace(/'/g,"''")}', '${t.title.replace(/'/g,"''")}', ${t.description ? `'${t.description.replace(/'/g,"''")}'` : 'NULL'}, '${t.owner}', ${t.is_required}, ${i}, now())`
      ).join(',');
      await client.query(`INSERT INTO franchise_checklist_items (project_id,template_item_id,category,title,description,owner,is_required,sort_order,assigned_at) VALUES ${vals}`, [projectId]);
    }

    // Activity log
    await client.query(
      `INSERT INTO franchise_project_activity (project_id,actor_user_id,action,entity_type,entity_id,details) VALUES ($1,$2,'PROJECT_CREATED','project',$1,$3)`,
      [projectId, req.user!.id, JSON.stringify({ name: name.trim() })]
    );

    await client.query('COMMIT');

    // If partner assigned, email them about the project
    if (franchise_partner_id) {
      const partnerRow = await pool.query(
        `SELECT name, official_email, email FROM franchise_partners WHERE id = $1`,
        [franchise_partner_id]
      );
      if (partnerRow.rows.length > 0) {
        const p = partnerRow.rows[0];
        const sendTo = p.official_email || p.email;
        const FRONTEND_URL = process.env.FRONTEND_URL || 'https://oakit.silveroakjuniors.in';
        sendProjectAssigned({
          toEmail: sendTo,
          recipientName: p.name,
          projectName: name.trim(),
          projectUrl: `${FRONTEND_URL}/partner`,
          totalTasks: templates.rows.length,
        }).catch(() => {});
      }
    }

    return res.status(201).json(proj.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[franchise/projects POST]', err); return res.status(500).json({ error: 'Internal server error' });
  } finally { client.release(); }
});

// ── GET /projects/:id — with full progress, docs, sign-off state ───────────────
router.get('/projects/:id', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });
    const { id } = req.params;

    const proj = await pool.query(
      `SELECT fp.*, fp2.name AS partner_name, fp2.email AS partner_email, fp2.official_email, fp2.company_name, fp2.mobile AS partner_mobile,
              s.name AS linked_school_name
       FROM franchise_projects fp
       LEFT JOIN franchise_partners fp2 ON fp2.id = fp.franchise_partner_id
       LEFT JOIN schools s ON s.id = fp.linked_school_id
       WHERE fp.id = $1 AND fp.franchise_id = $2 AND fp.deleted_at IS NULL`,
      [id, franchiseId]
    );
    if (proj.rows.length === 0) return res.status(404).json({ error: 'Project not found' });

    const items = await pool.query(
      `SELECT * FROM franchise_checklist_items WHERE project_id = $1 ORDER BY category, sort_order`,
      [id]
    );

    const docs = await pool.query(
      `SELECT d.id, d.file_name, d.mime_type, d.file_size_bytes, d.category,
              d.document_kind, d.notes, d.created_at, d.drive_file_id,
              fci.title AS checklist_item_title,
              CASE
                WHEN d.uploaded_by_vendor_id IS NOT NULL THEN 'vendor'
                WHEN d.uploaded_by_partner_id IS NOT NULL THEN 'partner'
                ELSE 'franchisor'
              END AS uploaded_by
       FROM franchise_project_documents d
       LEFT JOIN franchise_checklist_items fci ON fci.id = d.checklist_item_id
       WHERE d.project_id = $1 AND d.deleted_at IS NULL
       ORDER BY d.created_at DESC`,
      [id]
    );
    // Attach view_url — resolve gdrive: prefix to a Drive URL
    const docsWithUrl = docs.rows.map((d: any) => {
      let view_url: string | null = null;
      const stored: string = d.drive_file_id || '';
      if (stored.startsWith('gdrive:')) view_url = `https://drive.google.com/file/d/${stored.replace('gdrive:', '')}/view`;
      else if (stored.startsWith('http')) view_url = stored;
      return { ...d, view_url, drive_file_id: undefined };
    });

    const comments = await pool.query(
      `SELECT c.*, u.name AS user_name, fp2.name AS partner_name
       FROM franchise_project_comments c
       LEFT JOIN users u ON u.id = c.author_user_id
       LEFT JOIN franchise_partners fp2 ON fp2.id = c.author_partner_id
       WHERE c.project_id = $1 AND c.deleted_at IS NULL
       ORDER BY c.created_at ASC`,
      [id]
    );

    return res.json({ ...proj.rows[0], checklist: items.rows, documents: docsWithUrl, comments: comments.rows });
  } catch (err) { console.error('[franchise/projects/:id GET]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── POST /projects/:id/checklist/:itemId/approve — franchisor approval ────────
router.post('/projects/:id/checklist/:itemId/approve', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });
    const { id, itemId } = req.params;

    const proj = await pool.query(
      `SELECT id FROM franchise_projects WHERE id=$1 AND franchise_id=$2 AND deleted_at IS NULL`,
      [id, franchiseId]
    );
    if (proj.rows.length === 0) return res.status(404).json({ error: 'Project not found' });

    const item = await pool.query(
      `SELECT id, title, signoff_required, digitally_signed_at, physical_doc_required, physical_doc_received_at, input_required, input_submitted_at
       FROM franchise_checklist_items WHERE id=$1 AND project_id=$2`,
      [itemId, id]
    );
    if (item.rows.length === 0) return res.status(404).json({ error: 'Checklist item not found' });
    const it = item.rows[0];

    // Approval rules
    if (it.signoff_required && !it.digitally_signed_at) {
      return res.status(400).json({ error: 'Partner digital sign-off is required before approval' });
    }
    if (it.physical_doc_required && !it.physical_doc_received_at) {
      return res.status(400).json({ error: 'Mark the physical signed document as received before final approval' });
    }
    if (it.input_required && !it.input_submitted_at) {
      return res.status(400).json({ error: 'Partner has not submitted the required input yet' });
    }

    const result = await pool.query(
      `UPDATE franchise_checklist_items
       SET franchisor_approved_at = now(),
           franchisor_approved_by = $1,
           status = 'completed',
           completed_at = now(),
           completed_by_user_id = $1,
           updated_at = now()
       WHERE id = $2
       RETURNING id, status, franchisor_approved_at`,
      [req.user!.id, itemId]
    );

    pool.query(
      `INSERT INTO franchise_project_activity (project_id, actor_user_id, action, entity_type, entity_id, details)
       VALUES ($1,$2,'FRANCHISOR_APPROVED','checklist_item',$3,$4)`,
      [id, req.user!.id, itemId, JSON.stringify({ title: it.title })]
    ).catch(() => {});

    return res.json(result.rows[0]);
  } catch (err) { console.error('[approve POST]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── POST /projects/:id/checklist/:itemId/reject — request changes ──────────────
router.post('/projects/:id/checklist/:itemId/reject', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });
    const { id, itemId } = req.params;
    const { reason } = req.body;
    if (!reason?.trim()) return res.status(400).json({ error: 'reason is required' });

    const result = await pool.query(
      `UPDATE franchise_checklist_items
       SET status = 'blocked', notes = $1, updated_at = now()
       WHERE id = $2 AND project_id = $3
       RETURNING id, status, notes`,
      [reason.trim(), itemId, id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Item not found' });

    pool.query(
      `INSERT INTO franchise_project_activity (project_id, actor_user_id, action, entity_type, entity_id, details)
       VALUES ($1,$2,'CHANGES_REQUESTED','checklist_item',$3,$4)`,
      [id, req.user!.id, itemId, JSON.stringify({ reason: reason.trim() })]
    ).catch(() => {});

    return res.json(result.rows[0]);
  } catch (err) { console.error('[reject POST]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── POST /projects/:id/checklist/:itemId/physical-received ───────────────────
router.post('/projects/:id/checklist/:itemId/physical-received', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });
    const { id, itemId } = req.params;

    const item = await pool.query(
      `SELECT id, physical_doc_required, digitally_signed_at
       FROM franchise_checklist_items WHERE id=$1 AND project_id=$2`,
      [itemId, id]
    );
    if (item.rows.length === 0) return res.status(404).json({ error: 'Item not found' });
    if (!item.rows[0].physical_doc_required) {
      return res.status(400).json({ error: 'This item does not track physical documents' });
    }
    if (!item.rows[0].digitally_signed_at) {
      return res.status(400).json({ error: 'Digital sign-off must be completed first' });
    }

    const result = await pool.query(
      `UPDATE franchise_checklist_items SET physical_doc_received_at = now(), updated_at = now()
       WHERE id = $1 RETURNING id, physical_doc_received_at`,
      [itemId]
    );

    pool.query(
      `INSERT INTO franchise_project_activity (project_id, actor_user_id, action, entity_type, entity_id, details)
       VALUES ($1,$2,'PHYSICAL_DOC_RECEIVED','checklist_item',$3,'{}')`,
      [id, req.user!.id, itemId]
    ).catch(() => {});

    return res.json(result.rows[0]);
  } catch (err) { console.error('[physical-received POST]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── PATCH /projects/:id/checklist/:itemId — update checklist item status ──────
router.patch('/projects/:id/checklist/:itemId', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });
    const { id, itemId } = req.params;
    const { status, notes, due_date, assigned_to_partner } = req.body;

    // Verify project belongs to franchise
    const proj = await pool.query(`SELECT id FROM franchise_projects WHERE id=$1 AND franchise_id=$2 AND deleted_at IS NULL`, [id, franchiseId]);
    if (proj.rows.length === 0) return res.status(404).json({ error: 'Project not found' });

    const updates: string[] = ['updated_at = now()'];
    const values: any[] = [];
    let idx = 1;

    if (status !== undefined) {
      updates.push(`status = $${idx++}`); values.push(status);
      if (status === 'in_progress') updates.push(`started_at = COALESCE(started_at, now())`);
      if (status === 'completed') { updates.push(`completed_at = now()`); updates.push(`completed_by_user_id = $${idx++}`); values.push(req.user!.id); }
    }
    if (notes !== undefined) { updates.push(`notes = $${idx++}`); values.push(notes); }
    if (due_date !== undefined) { updates.push(`due_date = $${idx++}`); values.push(due_date); }
    if (assigned_to_partner !== undefined) { updates.push(`assigned_to_partner = $${idx++}`); values.push(assigned_to_partner); }

    values.push(itemId, id);
    const result = await pool.query(
      `UPDATE franchise_checklist_items SET ${updates.join(', ')} WHERE id = $${idx++} AND project_id = $${idx} RETURNING *`,
      values
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Checklist item not found' });

    // Activity log
    pool.query(
      `INSERT INTO franchise_project_activity (project_id,actor_user_id,action,entity_type,entity_id,details) VALUES ($1,$2,'ITEM_UPDATED','checklist_item',$3,$4)`,
      [id, req.user!.id, itemId, JSON.stringify({ status, notes })]
    ).catch(() => {});

    return res.json(result.rows[0]);
  } catch (err) { console.error('[checklist PATCH]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── POST /projects/:id/checklist/:itemId/comment — franchisor comment ───────
router.post('/projects/:id/checklist/:itemId/comment', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });
    const { id, itemId } = req.params;
    const { body, is_internal } = req.body;
    if (!body?.trim()) return res.status(400).json({ error: 'comment body is required' });

    const proj = await pool.query(
      `SELECT id FROM franchise_projects WHERE id=$1 AND franchise_id=$2 AND deleted_at IS NULL`,
      [id, franchiseId]
    );
    if (proj.rows.length === 0) return res.status(404).json({ error: 'Project not found' });

    const result = await pool.query(
      `INSERT INTO franchise_project_comments
         (project_id, checklist_item_id, author_user_id, body, is_internal)
       VALUES ($1,$2,$3,$4,$5) RETURNING id, body, is_internal, created_at`,
      [id, itemId, req.user!.id, body.trim(), is_internal === true]
    );

    return res.status(201).json(result.rows[0]);
  } catch (err) { console.error('[comment POST]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── GET /projects/:id/activity ────────────────────────────────────────────────
router.get('/projects/:id/activity', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });
    const { id } = req.params;

    const proj = await pool.query(`SELECT id FROM franchise_projects WHERE id=$1 AND franchise_id=$2 AND deleted_at IS NULL`, [id, franchiseId]);
    if (proj.rows.length === 0) return res.status(404).json({ error: 'Project not found' });

    const result = await pool.query(
      `SELECT a.*, u.name AS actor_name, fp.name AS partner_name
       FROM franchise_project_activity a
       LEFT JOIN users u ON u.id = a.actor_user_id
       LEFT JOIN franchise_partners fp ON fp.id = a.actor_partner_id
       WHERE a.project_id = $1 ORDER BY a.created_at DESC LIMIT 100`,
      [id]
    );
    return res.json(result.rows);
  } catch (err) { console.error('[activity GET]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── Progress comments per checklist item ─────────────────────────────────────

// GET /projects/:projectId/checklist/:itemId/progress
router.get('/projects/:projectId/checklist/:itemId/progress', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });
    const { projectId, itemId } = req.params;
    const r = await pool.query(
      `SELECT p.*, u.name AS user_name
       FROM franchise_item_progress p
       LEFT JOIN users u ON u.id = p.by_user_id
       WHERE p.item_id = $1 AND p.project_id = $2
       ORDER BY p.created_at ASC`,
      [itemId, projectId]
    );
    return res.json(r.rows);
  } catch (err) {
    console.error('[checklist progress GET]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /projects/:projectId/checklist/:itemId/progress — add a progress comment
router.post('/projects/:projectId/checklist/:itemId/progress', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });
    const { projectId, itemId } = req.params;
    const { user_id } = req.user!;
    const { comment, pct_complete } = req.body;
    if (!comment?.trim()) return res.status(400).json({ error: 'comment is required' });

    // Verify item belongs to this franchise's project
    const check = await pool.query(
      `SELECT fci.id, fci.status FROM franchise_checklist_items fci
       JOIN franchise_projects fp ON fp.id = fci.project_id
       WHERE fci.id = $1 AND fp.id = $2 AND fp.franchise_id = $3 AND fp.deleted_at IS NULL`,
      [itemId, projectId, franchiseId]
    );
    if (check.rows.length === 0) return res.status(404).json({ error: 'Item not found' });

    const userRow = await pool.query('SELECT name FROM users WHERE id = $1', [user_id]);
    const byName = userRow.rows[0]?.name || 'Franchisor';

    // Update pct_complete on the item if provided
    if (typeof pct_complete === 'number') {
      await pool.query(
        `UPDATE franchise_checklist_items SET pct_complete = $1, updated_at = now() WHERE id = $2`,
        [Math.max(0, Math.min(100, pct_complete)), itemId]
      );
    }

    const r = await pool.query(
      `INSERT INTO franchise_item_progress
         (item_id, project_id, comment, by_user_id, by_name, by_role, status_snapshot, pct_complete)
       VALUES ($1, $2, $3, $4, $5, 'franchisor', $6, $7)
       RETURNING *`,
      [itemId, projectId, comment.trim(), user_id, byName,
       check.rows[0].status, typeof pct_complete === 'number' ? pct_complete : null]
    );
    return res.status(201).json(r.rows[0]);
  } catch (err) {
    console.error('[checklist progress POST]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── GET /activity-since?since=ISO_DATE — recent activity across all projects ──
// Used for the "since last login" popup on the franchise admin dashboard.
router.get('/activity-since', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });

    const since = req.query.since as string;

    const r = await pool.query(
      `SELECT a.id, a.project_id, a.action, a.entity_type, a.details, a.created_at,
              fp.name AS project_name,
              u.name AS actor_user_name,
              v.name AS actor_vendor_name
       FROM franchise_project_activity a
       JOIN franchise_projects fp ON fp.id = a.project_id AND fp.franchise_id = $1 AND fp.deleted_at IS NULL
       LEFT JOIN users u ON u.id = a.actor_user_id
       LEFT JOIN franchise_vendors v ON v.id = a.actor_vendor_id
       WHERE ${since ? 'a.created_at > $2' : 'TRUE'}
         AND a.action IN ('ACTION_COMPLETED','TASK_STATUS_UPDATED','DOCUMENT_UPLOADED',
                          'AGREEMENT_SIGNED','MEETING_RECORDED','FRANCHISOR_APPROVED','CHANGES_REQUESTED')
       ORDER BY a.created_at DESC
       LIMIT 50`,
      since ? [franchiseId, since] : [franchiseId]
    );
    return res.json(r.rows);
  } catch (err) {
    console.error('[activity-since]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;