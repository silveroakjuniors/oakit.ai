/**
 * Partner creative request routes (role = 'partner')
 *
 * GET  /api/v1/partner/creatives/:projectId   — list requests for the project
 * POST /api/v1/partner/creatives/:projectId   — submit a new creative request
 */

import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify } from '../../middleware/auth';

const router = Router();

router.use(jwtVerify, (req: any, res: Response, next: any) => {
  if (req.user?.role !== 'partner' || !req.user?.partner_id) {
    return res.status(403).json({ error: 'Partner access required' });
  }
  next();
});

function getPartnerId(req: Request) { return (req.user as any).partner_id as string; }

// ── GET /creatives/:projectId ─────────────────────────────────────────────────
router.get('/creatives/:projectId', async (req: Request, res: Response) => {
  try {
    const partnerId = getPartnerId(req);
    const proj = await pool.query(
      `SELECT id FROM franchise_projects WHERE id=$1 AND franchise_partner_id=$2 AND deleted_at IS NULL`,
      [req.params.projectId, partnerId]
    );
    if (proj.rows.length === 0) return res.status(404).json({ error: 'Project not found' });

    const r = await pool.query(
      `SELECT cr.*,
              COALESCE(
                (SELECT json_agg(json_build_object(
                   'id', d.id, 'file_name', d.file_name, 'created_at', d.created_at
                 )) FROM franchise_project_documents d
                 WHERE d.creative_request_id = cr.id AND d.deleted_at IS NULL
                ), '[]'::json
              ) AS delivered_files
       FROM franchise_creative_requests cr
       WHERE cr.project_id = $1
       ORDER BY cr.requested_at DESC`,
      [req.params.projectId]
    );
    return res.json(r.rows);
  } catch (err) { console.error('[partner/creatives GET]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

// ── POST /creatives/:projectId — submit a creative request ───────────────────
router.post('/creatives/:projectId', async (req: Request, res: Response) => {
  try {
    const partnerId = getPartnerId(req);
    const proj = await pool.query(
      `SELECT id, franchise_id FROM franchise_projects WHERE id=$1 AND franchise_partner_id=$2 AND deleted_at IS NULL`,
      [req.params.projectId, partnerId]
    );
    if (proj.rows.length === 0) return res.status(404).json({ error: 'Project not found' });

    const {
      creative_type, custom_type_label, title,
      specifications, notes, reference_links,
    } = req.body;

    const VALID_TYPES = [
      'board_design','flyer_design','brochure_design','admission_open_flyer',
      'launching_soon_flyer','opening_invitation','welcome_letter_parents',
      'social_media_post','banner_design','custom',
    ];
    if (!creative_type || !VALID_TYPES.includes(creative_type)) {
      return res.status(400).json({ error: 'Invalid creative_type' });
    }
    if (!title?.trim()) return res.status(400).json({ error: 'title is required' });
    if (creative_type === 'custom' && !custom_type_label?.trim()) {
      return res.status(400).json({ error: 'custom_type_label is required for custom type' });
    }

    const result = await pool.query(
      `INSERT INTO franchise_creative_requests
         (project_id, franchise_id, partner_id, creative_type, custom_type_label,
          title, specifications, notes, reference_links)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING *`,
      [proj.rows[0].id, proj.rows[0].franchise_id, partnerId,
       creative_type, custom_type_label || null, title.trim(),
       specifications ? JSON.stringify(specifications) : '{}',
       notes || null,
       reference_links ? JSON.stringify(reference_links) : null]
    );

    // Activity log
    pool.query(
      `INSERT INTO franchise_project_activity
         (project_id, actor_partner_id, action, entity_type, entity_id, details)
       VALUES ($1,$2,'CREATIVE_REQUESTED','creative_request',$3,$4)`,
      [proj.rows[0].id, partnerId, result.rows[0].id,
       JSON.stringify({ creative_type, title: title.trim() })]
    ).catch(() => {});

    return res.status(201).json(result.rows[0]);
  } catch (err) { console.error('[partner/creatives POST]', err); return res.status(500).json({ error: 'Internal server error' }); }
});

export default router;
