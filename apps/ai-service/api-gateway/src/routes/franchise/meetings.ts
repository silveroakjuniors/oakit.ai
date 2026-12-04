/**
 * Franchise Project Meetings & Action Items
 *
 * GET  /api/v1/franchise/projects/:id/meetings        — list meetings
 * POST /api/v1/franchise/projects/:id/meetings        — record a meeting
 * PUT  /api/v1/franchise/projects/:id/meetings/:mid   — edit a meeting
 * DELETE /api/v1/franchise/projects/:id/meetings/:mid — delete a meeting
 *
 * GET  /api/v1/franchise/projects/:id/actions         — list action items
 * POST /api/v1/franchise/projects/:id/actions         — add action item
 * PATCH /api/v1/franchise/projects/:id/actions/:aid   — update action status/fields
 * DELETE /api/v1/franchise/projects/:id/actions/:aid  — delete action item
 */

import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify, roleGuard, forceResetGuard } from '../../middleware/auth';

const router = Router({ mergeParams: true });
router.use(jwtVerify, forceResetGuard, roleGuard('franchise_admin'));

function getFranchiseId(req: Request): string {
  return (req.user as any).franchise_id;
}

// Guard: project must belong to this franchise
async function ownedProject(franchiseId: string, projectId: string): Promise<boolean> {
  const r = await pool.query(
    `SELECT id FROM franchise_projects WHERE id=$1 AND franchise_id=$2 AND deleted_at IS NULL`,
    [projectId, franchiseId]
  );
  return r.rows.length > 0;
}

// ── MEETINGS ──────────────────────────────────────────────────────────────────

router.get('/', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    const { id: projectId } = req.params;
    if (!await ownedProject(franchiseId, projectId)) return res.status(404).json({ error: 'Project not found' });

    const r = await pool.query(
      `SELECT m.*,
              u.name AS recorded_by_name,
              (SELECT json_agg(a ORDER BY a.created_at)
               FROM franchise_project_actions a WHERE a.meeting_id = m.id) AS actions
       FROM franchise_project_meetings m
       LEFT JOIN users u ON u.id = m.recorded_by
       WHERE m.project_id = $1
       ORDER BY m.meeting_date DESC`,
      [projectId]
    );
    return res.json(r.rows);
  } catch (err) {
    console.error('[meetings GET]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    const { id: projectId } = req.params;
    const { user_id } = req.user!;
    if (!await ownedProject(franchiseId, projectId)) return res.status(404).json({ error: 'Project not found' });

    const { meeting_date, title, attendees, summary, decisions, next_steps, actions } = req.body;
    if (!meeting_date || !title?.trim() || !summary?.trim()) {
      return res.status(400).json({ error: 'meeting_date, title and summary are required' });
    }

    const meeting = await pool.query(
      `INSERT INTO franchise_project_meetings
         (project_id, franchise_id, meeting_date, title, attendees, summary, decisions, next_steps, recorded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [projectId, franchiseId, meeting_date, title.trim(),
       attendees || null, summary.trim(),
       decisions || null, next_steps || null, user_id]
    );
    const meetingId = meeting.rows[0].id;

    // Insert action items from this meeting if provided
    const insertedActions = [];
    if (Array.isArray(actions) && actions.length > 0) {
      for (const a of actions) {
        if (!a.title?.trim()) continue;
        const ar = await pool.query(
          `INSERT INTO franchise_project_actions
             (project_id, meeting_id, franchise_id, title, description, assigned_to, priority, due_date, created_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
          [projectId, meetingId, franchiseId, a.title.trim(), a.description || null,
           a.assigned_to || 'franchisor', a.priority || 'medium', a.due_date || null, user_id]
        );
        insertedActions.push(ar.rows[0]);
      }
    }

    // Activity log
    pool.query(
      `INSERT INTO franchise_project_activity (project_id, actor_user_id, action, entity_type, entity_id, details)
       VALUES ($1,$2,'MEETING_RECORDED','meeting',$3,$4)`,
      [projectId, user_id, meetingId, JSON.stringify({ title: title.trim(), meeting_date })]
    ).catch(() => {});

    return res.status(201).json({ ...meeting.rows[0], actions: insertedActions });
  } catch (err) {
    console.error('[meetings POST]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/:mid', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    const { id: projectId, mid } = req.params;
    if (!await ownedProject(franchiseId, projectId)) return res.status(404).json({ error: 'Project not found' });

    const { meeting_date, title, attendees, summary, decisions, next_steps } = req.body;
    const r = await pool.query(
      `UPDATE franchise_project_meetings SET
         meeting_date = COALESCE($1, meeting_date),
         title        = COALESCE($2, title),
         attendees    = COALESCE($3, attendees),
         summary      = COALESCE($4, summary),
         decisions    = COALESCE($5, decisions),
         next_steps   = COALESCE($6, next_steps),
         updated_at   = now()
       WHERE id=$7 AND project_id=$8 RETURNING *`,
      [meeting_date || null, title?.trim() || null, attendees || null,
       summary?.trim() || null, decisions || null, next_steps || null, mid, projectId]
    );
    if (r.rows.length === 0) return res.status(404).json({ error: 'Meeting not found' });
    return res.json(r.rows[0]);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/:mid', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    const { id: projectId, mid } = req.params;
    if (!await ownedProject(franchiseId, projectId)) return res.status(404).json({ error: 'Project not found' });
    await pool.query('DELETE FROM franchise_project_meetings WHERE id=$1 AND project_id=$2', [mid, projectId]);
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── ACTIONS ───────────────────────────────────────────────────────────────────

router.get('/actions-only', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    const { id: projectId } = req.params;
    if (!await ownedProject(franchiseId, projectId)) return res.status(404).json({ error: 'Project not found' });

    const r = await pool.query(
      `SELECT a.*, m.title AS meeting_title, m.meeting_date, u.name AS created_by_name
       FROM franchise_project_actions a
       LEFT JOIN franchise_project_meetings m ON m.id = a.meeting_id
       LEFT JOIN users u ON u.id = a.created_by
       WHERE a.project_id = $1
       ORDER BY
         CASE a.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'done' THEN 2 ELSE 3 END,
         CASE a.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
         a.due_date ASC NULLS LAST`,
      [projectId]
    );
    return res.json(r.rows);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/actions', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    const { id: projectId } = req.params;
    const { user_id } = req.user!;
    if (!await ownedProject(franchiseId, projectId)) return res.status(404).json({ error: 'Project not found' });

    const { title, description, assigned_to, priority, due_date, meeting_id } = req.body;
    if (!title?.trim()) return res.status(400).json({ error: 'Title is required' });

    const r = await pool.query(
      `INSERT INTO franchise_project_actions
         (project_id, meeting_id, franchise_id, title, description, assigned_to, priority, due_date, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [projectId, meeting_id || null, franchiseId, title.trim(), description || null,
       assigned_to || 'franchisor', priority || 'medium', due_date || null, user_id]
    );
    return res.status(201).json(r.rows[0]);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.patch('/actions/:aid', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    const { id: projectId, aid } = req.params;
    if (!await ownedProject(franchiseId, projectId)) return res.status(404).json({ error: 'Project not found' });

    const { title, description, assigned_to, priority, due_date, status } = req.body;
    const r = await pool.query(
      `UPDATE franchise_project_actions SET
         title       = COALESCE($1, title),
         description = COALESCE($2, description),
         assigned_to = COALESCE($3, assigned_to),
         priority    = COALESCE($4, priority),
         due_date    = COALESCE($5, due_date),
         status      = COALESCE($6, status),
         completed_at = CASE WHEN $6 = 'done' THEN now() ELSE completed_at END,
         updated_at  = now()
       WHERE id=$7 AND project_id=$8 RETURNING *`,
      [title?.trim() || null, description || null, assigned_to || null,
       priority || null, due_date || null, status || null, aid, projectId]
    );
    if (r.rows.length === 0) return res.status(404).json({ error: 'Action not found' });
    return res.json(r.rows[0]);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/actions/:aid', async (req: Request, res: Response) => {
  try {
    const franchiseId = getFranchiseId(req);
    const { id: projectId, aid } = req.params;
    if (!await ownedProject(franchiseId, projectId)) return res.status(404).json({ error: 'Project not found' });
    await pool.query('DELETE FROM franchise_project_actions WHERE id=$1 AND project_id=$2', [aid, projectId]);
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
