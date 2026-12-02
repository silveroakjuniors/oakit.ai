/**
 * Shared Circulars — teacher and parent read access
 *
 * GET  /circulars        — circulars for my class(es) / children
 * POST /circulars/:id/read — mark as read
 */

import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify, schoolScope, forceResetGuard } from '../../middleware/auth';
import { getTeacherSections } from '../../lib/teacherSection';

const router = Router();
router.use(jwtVerify, forceResetGuard, schoolScope);

// GET / — circulars visible to the logged-in teacher or parent
router.get('/', async (req: Request, res: Response) => {
  try {
    const { user_id, school_id, role } = req.user!;

    let sectionIds: string[] = [];

    if (role === 'teacher' || role === 'class teacher' || role === 'supporting teacher') {
      const sections = await getTeacherSections(user_id, school_id);
      sectionIds = sections.map((s: any) => s.section_id);
    } else if (role === 'parent') {
      // Sections of the parent's children
      const r = await pool.query(
        `SELECT DISTINCT st.section_id
         FROM parent_student_links psl
         JOIN students st ON st.id = psl.student_id
         WHERE psl.parent_id = $1 AND st.school_id = $2 AND st.is_active = true`,
        [user_id, school_id]
      );
      sectionIds = r.rows.map((row: any) => row.section_id);
    } else if (role === 'principal' || role === 'admin' || role === 'Center Head') {
      // Staff see all circulars for the school
      const all = await pool.query(
        `SELECT c.id, c.title, c.body_html, c.audience_classes, c.created_at, c.also_email,
                u.name AS created_by_name,
                EXISTS (SELECT 1 FROM circular_reads cr WHERE cr.circular_id = c.id AND cr.user_id = $2) AS is_read
         FROM circulars c
         LEFT JOIN users u ON u.id = c.created_by
         WHERE c.school_id = $1
         ORDER BY c.created_at DESC LIMIT 50`,
        [school_id, user_id]
      );
      return res.json(all.rows);
    }

    if (sectionIds.length === 0) return res.json([]);

    // Circulars targeted at any of my sections
    const r = await pool.query(
      `SELECT c.id, c.title, c.body_html, c.audience_classes, c.created_at, c.also_email,
              u.name AS created_by_name,
              EXISTS (SELECT 1 FROM circular_reads cr WHERE cr.circular_id = c.id AND cr.user_id = $2) AS is_read
       FROM circulars c
       LEFT JOIN users u ON u.id = c.created_by
       WHERE c.school_id = $1 AND c.audience_classes && $3::uuid[]
       ORDER BY c.created_at DESC LIMIT 50`,
      [school_id, user_id, sectionIds]
    );
    return res.json(r.rows);
  } catch (err) {
    console.error('[shared/circulars GET]', err);
    return res.status(500).json({ error: 'Failed to load circulars' });
  }
});

// POST /:id/read — mark circular as read
router.post('/:id/read', async (req: Request, res: Response) => {
  try {
    const { user_id, school_id } = req.user!;
    await pool.query(
      `INSERT INTO circular_reads (circular_id, user_id)
       SELECT $1, $2 WHERE EXISTS (SELECT 1 FROM circulars WHERE id = $1 AND school_id = $3)
       ON CONFLICT DO NOTHING`,
      [req.params.id, user_id, school_id]
    );
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to mark as read' });
  }
});

export default router;
