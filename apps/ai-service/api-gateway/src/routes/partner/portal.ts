import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify } from '../../middleware/auth';

const router = Router();

// Partner-only guard: JWT must have role === 'partner' with partner_id
router.use(jwtVerify, (req: any, res: Response, next: any) => {
  if (req.user?.role !== 'partner' || !req.user?.partner_id) {
    return res.status(403).json({ error: 'Partner access required' });
  }
  next();
});

function getPartnerId(req: Request): string {
  return (req.user as any).partner_id;
}

// ── GET /project — the partner's assigned project + visible checklist ────────
router.get('/project', async (req: Request, res: Response) => {
  try {
    const partnerId = getPartnerId(req);

    const proj = await pool.query(
      `SELECT fp.id, fp.name, fp.city, fp.status, fp.priority, fp.expected_launch_date, fp.start_date
       FROM franchise_projects fp
       WHERE fp.franchise_partner_id = $1 AND fp.deleted_at IS NULL
       ORDER BY fp.created_at DESC LIMIT 1`,
      [partnerId]
    );
    if (proj.rows.length === 0) return res.status(404).json({ error: 'No project assigned yet' });

    const items = await pool.query(
      `SELECT id, category, title, description, owner, is_required, status,
              assigned_to_partner, due_date
       FROM franchise_checklist_items
       WHERE project_id = $1
         AND (assigned_to_partner = true OR owner IN ('franchisee','both'))
       ORDER BY category, sort_order`,
      [proj.rows[0].id]
    );

    return res.json({ ...proj.rows[0], checklist: items.rows });
  } catch (err) { console.error('[partner/project GET]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── PATCH /checklist/:itemId — partner updates own item status ───────────────
router.patch('/checklist/:itemId', async (req: Request, res: Response) => {
  try {
    const partnerId = getPartnerId(req);
    const { itemId } = req.params;
    const { status, notes } = req.body;

    if (!status || !['pending','in_progress','completed','blocked','not_applicable'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    // Item must belong to a project assigned to this partner, and be visible to them
    const check = await pool.query(
      `SELECT fci.id, fci.project_id
       FROM franchise_checklist_items fci
       JOIN franchise_projects fp ON fp.id = fci.project_id
       WHERE fci.id = $1 AND fp.franchise_partner_id = $2 AND fp.deleted_at IS NULL
         AND (fci.assigned_to_partner = true OR fci.owner IN ('franchisee','both'))`,
      [itemId, partnerId]
    );
    if (check.rows.length === 0) return res.status(404).json({ error: 'Checklist item not found' });

    const result = await pool.query(
      `UPDATE franchise_checklist_items
       SET status = $1,
           completed_at = CASE WHEN $1 = 'completed' THEN now() ELSE completed_at END,
           completed_by_partner_id = CASE WHEN $1 = 'completed' THEN $2 ELSE completed_by_partner_id END,
           notes = COALESCE($3, notes),
           updated_at = now()
       WHERE id = $4 RETURNING id, status, notes`,
      [status, partnerId, notes || null, itemId]
    );

    // Activity log
    pool.query(
      `INSERT INTO franchise_project_activity (project_id, actor_partner_id, action, entity_type, entity_id, details)
       VALUES ($1,$2,'ITEM_STATUS_UPDATED','checklist_item',$3,$4)`,
      [check.rows[0].project_id, partnerId, itemId, JSON.stringify({ status })]
    ).catch(() => {});

    return res.json(result.rows[0]);
  } catch (err) { console.error('[partner/checklist PATCH]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

export default router;
