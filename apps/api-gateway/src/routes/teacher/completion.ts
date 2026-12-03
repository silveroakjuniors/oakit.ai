import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify, schoolScope, roleGuard, forceResetGuard } from '../../middleware/auth';
import { getTeacherSections } from '../../lib/teacherSection';
import { getToday } from '../../lib/today';

const router = Router();
router.use(jwtVerify, forceResetGuard, schoolScope, roleGuard('teacher', 'class teacher', 'supporting teacher'));

/** Update a teacher's streak — called for both the submitting teacher and all co-assigned teachers */
async function updateTeacherStreak(teacherId: string, schoolId: string, today: string) {
  const existing = await pool.query(
    `SELECT current_streak, best_streak, last_completed_date FROM teacher_streaks WHERE teacher_id = $1 AND school_id = $2`,
    [teacherId, schoolId]
  );
  const prev = existing.rows[0];
  if (prev) {
    if (prev.last_completed_date === today) return; // already counted today
    const lastDate = prev.last_completed_date ? new Date(prev.last_completed_date) : null;
    const todayDate = new Date(today);
    const diffDays = lastDate ? Math.floor((todayDate.getTime() - lastDate.getTime()) / 86400000) : 999;
    const current = diffDays <= 3 ? prev.current_streak + 1 : 1;
    const best = Math.max(prev.best_streak, current);
    await pool.query(
      `INSERT INTO teacher_streaks (teacher_id, school_id, current_streak, best_streak, last_completed_date, updated_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (teacher_id, school_id) DO UPDATE
       SET current_streak = $3, best_streak = $4, last_completed_date = $5, updated_at = now()`,
      [teacherId, schoolId, current, best, today]
    );
  } else {
    await pool.query(
      `INSERT INTO teacher_streaks (teacher_id, school_id, current_streak, best_streak, last_completed_date, updated_at)
       VALUES ($1, $2, 1, 1, $3, now()) ON CONFLICT DO NOTHING`,
      [teacherId, schoolId, today]
    );
  }
  try {
    const { redis } = await import('../../lib/redis');
    await redis.del(`streak:${teacherId}`);
  } catch { /* ignore */ }
}

async function resolveSection(
  sections: { section_id: string }[],
  querySectionId?: string
): Promise<{ section_id: string } | { error: string; status: number }> {
  if (sections.length === 0) return { error: 'No section assigned', status: 404 };
  if (sections.length === 1) return { section_id: sections[0].section_id };
  if (!querySectionId) return { error: 'section_id required — you are assigned to multiple sections', status: 400 };
  const found = sections.find(s => s.section_id === querySectionId);
  if (!found) return { error: 'Not authorized for this section', status: 403 };
  return { section_id: found.section_id };
}

// POST /api/v1/teacher/completion
router.post('/', async (req: Request, res: Response) => {
  try {
    const { user_id, school_id } = req.user!;
    const today = await getToday(school_id);

    const { covered_chunk_ids, completion_date, settling_day_note } = req.body;
    const date = completion_date || today;

    // Reject future dates — can only mark completion for today or past days
    if (date > today) {
      return res.status(400).json({ error: 'Cannot mark completion for a future date' });
    }

    // Reject dates more than 7 days in the past
    const dateDiff = (new Date(today).getTime() - new Date(date).getTime()) / (1000 * 60 * 60 * 24);
    if (dateDiff > 7) {
      return res.status(400).json({ error: 'Cannot mark completion for dates more than 7 days in the past. Please contact your admin.' });
    }

    if (!Array.isArray(covered_chunk_ids)) {
      return res.status(400).json({ error: 'covered_chunk_ids array is required' });
    }

    // Resolve section — if section_id provided, verify ownership directly
    let section_id: string | null = null;
    if (req.body.section_id) {
      // Verify teacher has access to this section (class teacher or supporting)
      const check = await pool.query(
        `SELECT s.id FROM sections s
         LEFT JOIN teacher_sections ts ON ts.section_id = s.id AND ts.teacher_id = $1
         WHERE s.id = $2 AND s.school_id = $3
           AND (s.class_teacher_id = $1 OR ts.teacher_id = $1)`,
        [user_id, req.body.section_id, school_id]
      );
      if (check.rows.length === 0) return res.status(403).json({ error: 'Not authorized for this section' });
      section_id = req.body.section_id;
    } else {
      // Auto-resolve from teacher's sections
      const sections = await getTeacherSections(user_id, school_id);
      const resolved = await resolveSection(sections, undefined);
      if ('error' in resolved) return res.status(resolved.status).json({ error: resolved.error });
      section_id = resolved.section_id;
    }

    const result = await pool.query(
      `INSERT INTO daily_completions (school_id, section_id, teacher_id, completion_date, covered_chunk_ids, settling_day_note)
       VALUES ($1, $2, $3, $4, $5::uuid[], $6)
       ON CONFLICT (section_id, completion_date) DO UPDATE
       SET covered_chunk_ids = EXCLUDED.covered_chunk_ids, settling_day_note = EXCLUDED.settling_day_note, edited_at = now()
       RETURNING *`,
      [school_id, section_id, user_id, date, covered_chunk_ids, settling_day_note || null]
    );

    // Create parent notifications for all parents linked to students in this section (idempotent)
    try {
      await pool.query(
        `INSERT INTO parent_notifications (parent_id, completion_id, section_id, completion_date, chunks_covered)
         SELECT DISTINCT
           psl.parent_id,
           $1::uuid,
           $2::uuid,
           $3::date,
           $4::int
         FROM parent_student_links psl
         JOIN students st ON st.id = psl.student_id AND st.section_id = $2::uuid
         ON CONFLICT (parent_id, completion_id) DO NOTHING`,
        [result.rows[0].id, section_id, date, covered_chunk_ids.length]
      );
    } catch { /* non-critical — don't fail the completion */ }

    // Update teacher streak (fire-and-forget — non-critical)
    if (date === today) {
      // Update streak for the submitting teacher
      try {
        await updateTeacherStreak(user_id, school_id, today);
      } catch { /* non-critical */ }

      // Also update streaks for supporting teachers (and class teacher if submitted by supporting)
      try {
        // Get all teachers assigned to this section
        const allTeachers = await pool.query(
          `SELECT DISTINCT teacher_id FROM (
            SELECT class_teacher_id AS teacher_id FROM sections WHERE id = $1 AND class_teacher_id IS NOT NULL
            UNION
            SELECT teacher_id FROM teacher_sections WHERE section_id = $1
          ) t WHERE teacher_id != $2`,
          [section_id, user_id]
        );
        for (const row of allTeachers.rows) {
          await updateTeacherStreak(row.teacher_id, school_id, today);
        }
      } catch { /* non-critical */ }
    }

    // ── Fire-and-forget: ONE daily summary email per class (only if admin enabled auto-send) ──
    if (covered_chunk_ids.length > 0) {
      setImmediate(async () => {
        try {
          // Check if auto-send is enabled for this school (default: OFF)
          const autoSendRow = await pool.query(
            `SELECT email_notifications_enabled, email_auto_send FROM school_settings WHERE school_id = $1`,
            [school_id]
          );
          const settings = autoSendRow.rows[0];
          if (!settings?.email_notifications_enabled || !settings?.email_auto_send) return;

          const { sendClassDailySummary } = await import('../../lib/schoolMailer');

          // Topic details for covered chunks — fetch raw content too for AI summary
          const topics = await pool.query(
            `SELECT topic_label, content FROM curriculum_chunks WHERE id = ANY($1::uuid[])`,
            [covered_chunk_ids]
          );
          const topicsCovered = topics.rows.map((t: any) => ({
            subject: 'Classwork',
            topic: t.topic_label || 'Activity completed',
          }));
          const topicContents: string[] = topics.rows.map((t: any) => t.content || '').filter(Boolean);

          // Class name
          const classInfo = await pool.query(
            `SELECT c.name AS class_name, s.label
             FROM sections s JOIN classes c ON c.id = s.class_id
             WHERE s.id = $1`,
            [section_id]
          );
          const className = classInfo.rows[0]
            ? `${classInfo.rows[0].class_name} ${classInfo.rows[0].label || ''}`.trim()
            : 'Class';

          // Today's homework for the section (free text; homework_date is a timestamp)
          const hw = await pool.query(
            `SELECT formatted_text, raw_text FROM teacher_homework
             WHERE section_id = $1 AND homework_date::date = $2::date
             ORDER BY created_at DESC`,
            [section_id, date]
          );
          const homeworkItems = hw.rows.map((h: any) => ({
            subject: 'Homework',
            description: (h.formatted_text || h.raw_text || '').slice(0, 400),
          }));

          // All parents with emails in this class (one BCC batch)
          const parents = await pool.query(
            `SELECT DISTINCT pu.id AS parent_id,
                    pu.email, pu.father_email, pu.mother_email
             FROM students st
             JOIN parent_student_links psl ON psl.student_id = st.id
             JOIN parent_users pu ON pu.id = psl.parent_id
             WHERE st.section_id = $1 AND st.school_id = $2
               AND pu.is_active = true
               AND pu.email_notifications_enabled = true
               AND (pu.email IS NOT NULL OR pu.father_email IS NOT NULL OR pu.mother_email IS NOT NULL)`,
            [section_id, school_id]
          );

          if (parents.rows.length > 0) {
            // Collect all unique emails across email/father_email/mother_email
            const emailSet = new Set<string>();
            const idSet = new Set<string>();
            for (const row of parents.rows) {
              if (row.email) emailSet.add(row.email);
              if (row.father_email) emailSet.add(row.father_email);
              if (row.mother_email) emailSet.add(row.mother_email);
              idSet.add(row.parent_id);
            }
            await sendClassDailySummary({
              schoolId: school_id, className, date, sectionId: section_id,
              topicsCovered, topicContents, homeworkItems,
              parentEmails: [...emailSet],
              parentIds: [...idSet],
            });
          }
        } catch (err) {
          console.error('[completion email]', err);
        }
      });
    }

    return res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/v1/teacher/completion/:id
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const { user_id, school_id } = req.user!;
    const { covered_chunk_ids } = req.body;
    if (!Array.isArray(covered_chunk_ids)) {
      return res.status(400).json({ error: 'covered_chunk_ids array is required' });
    }

    const existing = await pool.query(
      'SELECT id, submitted_at, teacher_id FROM daily_completions WHERE id = $1 AND school_id = $2',
      [req.params.id, school_id]
    );
    if (existing.rows.length === 0) return res.status(404).json({ error: 'Completion not found' });

    const rec = existing.rows[0];
    if (rec.teacher_id !== user_id) return res.status(403).json({ error: 'Not your completion' });

    const submittedAt = new Date(rec.submitted_at);
    const now = new Date();
    const diffHours = (now.getTime() - submittedAt.getTime()) / (1000 * 60 * 60);
    if (diffHours > 24) {
      return res.status(403).json({ error: 'Edit window has closed' });
    }

    const result = await pool.query(
      'UPDATE daily_completions SET covered_chunk_ids = $1::uuid[], edited_at = now() WHERE id = $2 RETURNING *',
      [covered_chunk_ids, req.params.id]
    );

    return res.json(result.rows[0]);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/v1/teacher/completion/pending
router.get('/pending', async (req: Request, res: Response) => {
  try {
    const { user_id, school_id } = req.user!;
    const today = await getToday(school_id);

    const sections = await getTeacherSections(user_id, school_id);
    if (sections.length === 0) return res.json([]); // no section — return empty, not error

    const resolved = await resolveSection(sections, req.query.section_id as string | undefined);
    if ('error' in resolved) {
      // No section or multi-section without specifier — return empty pending list
      if (resolved.status === 404 || resolved.status === 400) return res.json([]);
      return res.status(resolved.status).json({ error: resolved.error });
    }
    const { section_id } = resolved;

    // Get all past day plans (including special days without chunks)
    const plans = await pool.query(
      `SELECT dp.id, dp.plan_date::text AS plan_date, dp.chunk_ids, dp.status,
              sd.label as special_day_label, sd.day_type as special_day_type
       FROM day_plans dp
       LEFT JOIN special_days sd ON sd.school_id = $3 AND sd.day_date = dp.plan_date
       WHERE dp.section_id = $1 AND dp.plan_date < $2::date
         AND dp.status NOT IN ('holiday', 'weekend', 'settling', 'completed', 'event')
       ORDER BY dp.plan_date ASC`,
      [section_id, today, school_id]
    );

    if (plans.rows.length === 0) return res.json([]);

    // Get all completed chunk IDs for this section, plus dates that have a completion record
    const completions = await pool.query(
      'SELECT completion_date::text, covered_chunk_ids FROM daily_completions WHERE section_id = $1',
      [section_id]
    );
    const coveredIds = new Set<string>(
      completions.rows.flatMap((r: any) => Array.isArray(r.covered_chunk_ids) ? r.covered_chunk_ids : [])
    );
    const completedDates = new Set<string>(
      completions.rows.map((r: any) => (r.completion_date || '').split('T')[0])
    );

    const pending = [];
    for (const plan of plans.rows) {
      const planDate = (plan.plan_date || '').split('T')[0];
      if (completedDates.has(planDate)) continue;

      const chunkIds: string[] = Array.isArray(plan.chunk_ids) ? plan.chunk_ids.filter(Boolean) : [];

      if (chunkIds.length > 0) {
        // Normal day with curriculum chunks — show uncovered chunks
        const uncovered = chunkIds.filter((id: string) => !coveredIds.has(id));
        if (uncovered.length === 0) continue;

        const chunks = await pool.query(
          'SELECT id, topic_label, content FROM curriculum_chunks WHERE id = ANY($1::uuid[]) ORDER BY chunk_index',
          [uncovered]
        );
        if (chunks.rows.length > 0) {
          pending.push({ plan_date: planDate, chunks: chunks.rows });
        }
      }
      // Days with no chunks (settling/event that slipped filter) are skipped — not pending
    }

    return res.json(pending);
  } catch (err) {
    console.error('[completion/pending]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
