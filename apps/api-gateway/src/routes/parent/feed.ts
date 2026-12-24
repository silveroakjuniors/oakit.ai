import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify, forceResetGuard, schoolScope, roleGuard } from '../../middleware/auth';
import { getToday } from '../../lib/today';

const router = Router();
router.use(jwtVerify, forceResetGuard, schoolScope, roleGuard('parent'));

// GET / — daily feed for linked children
router.get('/', async (req: Request, res: Response) => {
  try {
    const { user_id, school_id } = req.user!;
    const date = req.query.date as string | undefined;

    // Determine date
    let feedDate: string;
    if (date) {
      feedDate = date;
    } else {
      feedDate = await getToday(school_id!);
    }

    // Get linked children with their sections
    const links = await pool.query(
      `SELECT psl.student_id, st.name AS student_name, st.section_id
       FROM parent_student_links psl
       JOIN students st ON st.id = psl.student_id
       WHERE psl.parent_id = $1`,
      [user_id]
    );

    if (links.rows.length === 0) return res.json([]);

    const sectionIds: string[] = [...new Set(links.rows.map((l: any) => l.section_id))];

    // Single query: completions + chunk labels + special day for ALL children at once
    const bulk = await pool.query(
      `WITH
        -- Completions for all relevant sections on this date
        comps AS (
          SELECT dc.section_id,
                 dc.covered_chunk_ids,
                 dc.settling_day_note,
                 COALESCE(
                   (SELECT array_agg(cc.topic_label ORDER BY cc.chunk_index)
                    FROM curriculum_chunks cc
                    WHERE cc.id = ANY(dc.covered_chunk_ids)),
                   ARRAY[]::text[]
                 ) AS topic_labels
          FROM daily_completions dc
          WHERE dc.section_id = ANY($1::uuid[])
            AND dc.completion_date = $2
        ),
        -- Special day for the school (same for every child — query once)
        special AS (
          SELECT label, day_type
          FROM special_days
          WHERE school_id = $3 AND day_date = $2
          LIMIT 1
        )
      SELECT
        comps.section_id,
        comps.covered_chunk_ids,
        comps.topic_labels,
        comps.settling_day_note,
        special.label    AS special_label,
        special.day_type AS special_day_type
      FROM comps
      FULL OUTER JOIN special ON true`,
      [sectionIds, feedDate, school_id]
    );

    // Index results by section_id for O(1) lookup
    const compsBySection = new Map<string, any>();
    let specialDay: { label: string; day_type: string } | null = null;

    for (const row of bulk.rows) {
      if (row.section_id) compsBySection.set(row.section_id, row);
      if (row.special_label && !specialDay) {
        specialDay = { label: row.special_label, day_type: row.special_day_type };
      }
    }

    // If the special day came back but no completion row joined it, check the special columns from any row
    if (!specialDay && bulk.rows.length > 0 && bulk.rows[0].special_label) {
      specialDay = { label: bulk.rows[0].special_label, day_type: bulk.rows[0].special_day_type };
    }

    // Build the feed response — no more per-child DB calls
    const feed = links.rows.map((link: any) => {
      const { student_id, student_name, section_id } = link;
      const comp = compsBySection.get(section_id);

      if (comp) {
        return {
          student_id,
          student_name,
          type: 'curriculum',
          topic_labels: comp.topic_labels ?? [],
          settling_day_note: comp.settling_day_note ?? null,
        };
      }

      if (specialDay) {
        return {
          student_id,
          student_name,
          type: 'special_day',
          label: specialDay.label,
          day_type: specialDay.day_type,
        };
      }

      return { student_id, student_name, type: 'empty' };
    });

    return res.json(feed);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
