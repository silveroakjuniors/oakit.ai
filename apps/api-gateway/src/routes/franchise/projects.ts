import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify, forceResetGuard, franchiseScope } from '../../middleware/auth';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { sendPartnerInvite, sendProjectAssigned } from '../../lib/mailer';

const router = Router();

// ── Public routes (no JWT) — partner accept-invite + login ───────────────────
// These MUST be registered before the jwtVerify middleware is applied.

router.post('/partners/accept-invite', async (_req: Request, res: Response) => {
  const req = _req as any;
  try {
    const { token, password } = req.body;
    if (!token || !password) return res.status(400).json({ error: 'token and password are required' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });

    const row = await pool.query(
      `SELECT id, franchise_id, name, email, is_active FROM franchise_partners
       WHERE invite_token = $1 AND invite_accepted_at IS NULL`,
      [token]
    );
    if (row.rows.length === 0) return res.status(404).json({ error: 'Invalid or already used invite link' });

    const hash = await bcrypt.hash(password, 12);
    await pool.query(
      `UPDATE franchise_partners SET password_hash=$1, is_active=true, invite_accepted_at=now(), invite_token=NULL WHERE id=$2`,
      [hash, row.rows[0].id]
    );
    return res.json({ success: true, message: 'Account activated. You can now log in.' });
  } catch (err) { console.error('[accept-invite]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

router.post('/partners/login', async (_req: Request, res: Response) => {
  const req = _req as any;
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'email and password required' });

    const row = await pool.query(
      `SELECT id, franchise_id, name, email, password_hash, is_active FROM franchise_partners WHERE email=$1`,
      [email.trim().toLowerCase()]
    );
    if (row.rows.length === 0 || !row.rows[0].is_active) return res.status(401).json({ error: 'Invalid credentials or account not activated' });

    const valid = await bcrypt.compare(password, row.rows[0].password_hash);
    if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

    const { signToken } = await import('../../lib/jwt');
    const token = signToken({
      user_id: row.rows[0].id,
      id: row.rows[0].id,
      role: 'partner',
      franchise_id: row.rows[0].franchise_id,
      partner_id: row.rows[0].id,
      name: row.rows[0].name,
      email: row.rows[0].email,
    } as any);
    return res.json({ token, name: row.rows[0].name, email: row.rows[0].email, role: 'partner' });
  } catch (err) { console.error('[partner login]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── All routes below require franchise_admin or super_admin JWT ───────────────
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
        `($1, '${t.id}', '${t.category.replace(/'/g,"''")}', '${t.title.replace(/'/g,"''")}', ${t.description ? `'${t.description.replace(/'/g,"''")}'` : 'NULL'}, '${t.owner}', ${t.is_required}, ${i})`
      ).join(',');
      await client.query(`INSERT INTO franchise_checklist_items (project_id,template_item_id,category,title,description,owner,is_required,sort_order) VALUES ${vals}`, [projectId]);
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

// ── GET /projects/:id ─────────────────────────────────────────────────────────
router.get('/projects/:id', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    if (!franchiseId) return res.status(400).json({ error: 'franchise_id required' });
    const { id } = req.params;

    const proj = await pool.query(
      `SELECT fp.*, fp2.name AS partner_name, fp2.email AS partner_email, fp2.company_name, fp2.mobile AS partner_mobile,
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

    return res.json({ ...proj.rows[0], checklist: items.rows });
  } catch (err) { console.error('[franchise/projects/:id GET]', err); return res.status(500).json({ error: 'Internal server error' }); }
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

export default router;