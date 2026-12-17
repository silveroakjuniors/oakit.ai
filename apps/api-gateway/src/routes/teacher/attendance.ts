import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify, schoolScope, roleGuard, forceResetGuard } from '../../middleware/auth';
import { getTeacherSections } from '../../lib/teacherSection';
import { getToday, getNowIST } from '../../lib/today';

const router = Router();
router.use(jwtVerify, forceResetGuard, schoolScope, roleGuard('teacher', 'class teacher', 'supporting teacher'));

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

// GET /api/v1/teacher/attendance/today
router.get('/today', async (req: Request, res: Response) => {
  try {
    const { user_id, school_id } = req.user!;
    const today = await getToday(school_id);

    const sections = await getTeacherSections(user_id, school_id);
    const resolved = await resolveSection(sections, req.query.section_id as string | undefined);
    if ('error' in resolved) return res.status(resolved.status).json({ error: resolved.error });
    const { section_id } = resolved;

    const students = await pool.query(
      `SELECT s.id, s.name, s.father_name,
              ar.status        AS attendance_status,
              ar.submitted_at,
              ar.first_submitted_at,
              ar.is_late,
              ar.arrived_at,
              ar.edited_at,
              editor.name      AS edited_by_name
       FROM students s
       LEFT JOIN attendance_records ar ON ar.student_id = s.id AND ar.attend_date = $1
       LEFT JOIN users editor ON editor.id = ar.edited_by
       WHERE s.section_id = $2 AND s.is_active = true
       ORDER BY s.name`,
      [today, section_id]
    );

    // Check if marking is late (>90 mins after school start)
    const classRow = await pool.query(
      'SELECT day_start_time FROM classes WHERE id = (SELECT class_id FROM sections WHERE id = $1) LIMIT 1',
      [section_id]
    );
    const startTime = classRow.rows[0]?.day_start_time || '09:30:00';
    const [sh, sm] = startTime.split(':').map(Number);
    const now = getNowIST();
    const schoolStartMinutes = sh * 60 + sm;
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const minutesLate = nowMinutes - schoolStartMinutes;
    const late_marking_warning = minutesLate > 90
      ? `You are marking attendance ${minutesLate - 90} minutes after the recommended time. Please mark attendance at the start of class.`
      : null;

    return res.json({ date: today, section_id, students: students.rows, late_marking_warning });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/v1/teacher/attendance/today — initial submission
router.post('/today', async (req: Request, res: Response) => {
  try {
    const { user_id, school_id } = req.user!;
    const today = await getToday(school_id);
    const now = getNowIST();

    const sections = await getTeacherSections(user_id, school_id);
    const resolved = await resolveSection(sections, req.query.section_id as string | undefined);
    if ('error' in resolved) return res.status(resolved.status).json({ error: resolved.error });
    const { section_id } = resolved;

    const { records, confirm_holiday } = req.body;
    if (!Array.isArray(records)) return res.status(400).json({ error: 'records array is required' });

    // ── Validate against school calendar ──
    const [calRow, classRow] = await Promise.all([
      pool.query(
        `SELECT sc.working_days, sc.start_date, sc.end_date, sc.holidays, sc.academic_year
         FROM school_calendar sc
         WHERE sc.school_id = $1 AND sc.start_date <= $2 AND sc.end_date >= $2 LIMIT 1`,
        [school_id, today]
      ),
      pool.query(
        'SELECT day_start_time FROM classes WHERE id = (SELECT class_id FROM sections WHERE id = $1) LIMIT 1',
        [section_id]
      ),
    ]);

    if (calRow.rows.length > 0) {
      const cal = calRow.rows[0];
      const todayDate = new Date(today + 'T12:00:00');
      const dayOfWeek = todayDate.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat

      // Check if today is a working day (working_days is an array like [1,2,3,4,5])
      const workingDays: number[] = cal.working_days || [1, 2, 3, 4, 5];
      if (!workingDays.includes(dayOfWeek)) {
        return res.status(400).json({
          error: 'Today is not a working day. Attendance cannot be marked on weekends/off days.',
          reason: 'non_working_day',
          day: dayOfWeek,
        });
      }

      // Check if today is a holiday
      const holidays: string[] = (cal.holidays || []).map((h: any) => typeof h === 'string' ? h.split('T')[0] : '');
      if (holidays.includes(today)) {
        // Allow if teacher explicitly confirms (confirm_holiday flag)
        if (!confirm_holiday) {
          // Check holidays table for the name
          const holidayRow = await pool.query(
            'SELECT event_name FROM holidays WHERE school_id = $1 AND academic_year = $2 AND holiday_date = $3',
            [school_id, cal.academic_year, today]
          );
          const holidayName = holidayRow.rows[0]?.event_name || 'a scheduled holiday';
          return res.status(400).json({
            error: `Today is ${holidayName}. Are you sure you want to mark attendance?`,
            reason: 'holiday',
            holiday_name: holidayName,
            confirm_required: true,
          });
        }
      }
    } else {
      // No calendar found — check if today is before any academic year starts
      const anyCalRow = await pool.query(
        `SELECT start_date, end_date FROM school_calendar WHERE school_id = $1 ORDER BY start_date DESC LIMIT 1`,
        [school_id]
      );
      if (anyCalRow.rows.length > 0) {
        const { start_date, end_date } = anyCalRow.rows[0];
        if (today < start_date) {
          return res.status(400).json({
            error: `Academic year hasn't started yet. It begins on ${start_date}.`,
            reason: 'before_academic_year',
          });
        }
        if (today > end_date) {
          return res.status(400).json({
            error: `Academic year has ended (${end_date}). Please contact admin to update the calendar.`,
            reason: 'after_academic_year',
          });
        }
      }
    }

    // Check if today is a holiday (informational note for confirmed submissions)
    let holiday_note: string | null = null;
    if (calRow.rows.length > 0 && confirm_holiday) {
      const holidayRow = await pool.query(
        'SELECT event_name FROM holidays WHERE school_id = $1 AND academic_year = $2 AND holiday_date = $3',
        [school_id, calRow.rows[0].academic_year, today]
      );
      if (holidayRow.rows.length > 0) {
        holiday_note = `Today is ${holidayRow.rows[0].event_name}. Attendance recorded as requested.`;
      }
    }

    // Check late marking warning (classRow fetched above in Promise.all)
    const startTime = classRow.rows[0]?.day_start_time || '09:30:00';
    const [sh, sm] = startTime.split(':').map(Number);
    const schoolStartMinutes = sh * 60 + sm;
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const minutesLate = nowMinutes - schoolStartMinutes;
    const late_marking_warning = minutesLate > 90
      ? `Attendance marked ${minutesLate} minutes after school start. Please mark attendance at the beginning of class.`
      : null;

    // ── Bulk upsert attendance records (one round-trip for the whole class) ──
    // Rule: once a student is marked present, they cannot be moved back to absent.
    // The CASE in the DO UPDATE enforces this at the DB level.
    const validRecords = records.filter(
      (rec: any) => rec.student_id && ['present', 'absent'].includes(rec.status)
    );
    if (validRecords.length > 0) {
      const studentIds: string[] = validRecords.map((r: any) => r.student_id);
      const statuses: string[]   = validRecords.map((r: any) => r.status);
      await pool.query(
        `INSERT INTO attendance_records
           (school_id, section_id, student_id, teacher_id, attend_date, status, submitted_at, first_submitted_at)
         SELECT $1, $2, u.student_id, $4, $5, u.status, now(), now()
         FROM unnest($3::uuid[], $6::text[]) AS u(student_id, status)
         ON CONFLICT (section_id, student_id, attend_date) DO UPDATE
           SET status = CASE
                 WHEN attendance_records.status = 'present' THEN 'present'
                 ELSE EXCLUDED.status
               END,
               submitted_at = now()`,
        [school_id, section_id, studentIds, user_id, today, statuses]
      );
    }

    // ── Fire-and-forget: absence digest email (only if admin enabled auto-send) ──
    const absentIds = records.filter((r: any) => r.status === 'absent').map((r: any) => r.student_id);
    if (absentIds.length > 0) {
      setImmediate(async () => {
        try {
          // Check if auto-send is enabled for this school (default: OFF)
          const autoSendRow = await pool.query(
            `SELECT email_notifications_enabled, email_auto_send FROM school_settings WHERE school_id = $1`,
            [school_id]
          );
          const settings = autoSendRow.rows[0];
          if (!settings?.email_notifications_enabled || !settings?.email_auto_send) return;

          const { sendClassAbsenceDigest } = await import('../../lib/schoolMailer');

          // Absent children + their parents' emails
          const info = await pool.query(
            `SELECT DISTINCT pu.id AS parent_id, pu.email, st.name AS child_name
             FROM students st
             JOIN parent_student_links psl ON psl.student_id = st.id
             JOIN parent_users pu ON pu.id = psl.parent_id
             WHERE st.id = ANY($1::uuid[]) AND st.school_id = $2
               AND pu.is_active = true
               AND pu.email IS NOT NULL AND pu.email_notifications_enabled = true`,
            [absentIds, school_id]
          );
          if (info.rows.length === 0) return;

          // Class name
          const cls = await pool.query(
            `SELECT c.name AS class_name, s.label
             FROM sections s JOIN classes c ON c.id = s.class_id WHERE s.id = $1`,
            [section_id]
          );
          const className = cls.rows[0]
            ? `${cls.rows[0].class_name} ${cls.rows[0].label || ''}`.trim() : 'Class';

          // What was covered today in this class — fetch raw content too
          const topics = await pool.query(
            `SELECT DISTINCT cc.topic_label, cc.content
             FROM day_plans dp
             JOIN curriculum_chunks cc ON cc.id = ANY(dp.chunk_ids)
             WHERE dp.section_id = $1 AND dp.plan_date = $2`,
            [section_id, today]
          );
          const topicsCovered = topics.rows.map((t: any) => ({
            subject: 'Classwork',
            topic: t.topic_label || 'Daily activity',
          }));
          const topicContents: string[] = topics.rows.map((t: any) => t.content || '').filter(Boolean);

          // Homework for today
          const hw = await pool.query(
            `SELECT formatted_text, raw_text FROM teacher_homework
             WHERE section_id = $1 AND homework_date::date = $2::date
             ORDER BY created_at DESC`,
            [section_id, today]
          );
          const homeworkItems = hw.rows.map((h: any) => ({
            subject: 'Homework',
            description: (h.formatted_text || h.raw_text || '').slice(0, 400),
          }));

          // Build help tips from real topic content (no AI)
          const topicNames: string[] = [];
          for (const raw of topicContents) {
            const lines = raw.split(/\n|---/).map((l: string) => l.trim()).filter(Boolean);
            for (const line of lines) {
              const colonIdx = line.indexOf(':');
              if (colonIdx < 1 || colonIdx > 25) continue;
              const subject = line.slice(0, colonIdx).trim();
              const detail = line.slice(colonIdx + 1).trim().replace(/^Pg\s*[\d–\-]+\s*[–\-]\s*/i, '').trim();
              if (subject && detail) topicNames.push(`${subject} — ${detail}`);
            }
          }
          const helpTips = topicNames.length > 0
            ? `Spend 10–15 minutes at home going through these with your child: ${topicNames.slice(0, 4).join('; ')}. Use simple questions like "Can you show me?" — that's all it takes to help them catch up.`
            : `A gentle conversation about their day and some quiet activity time will help them settle back in tomorrow.`;

          await sendClassAbsenceDigest({
            schoolId: school_id, className, date: today, sectionId: section_id,
            absentChildNames: [...new Set(info.rows.map((r: any) => r.child_name))],
            parentEmails: [...new Set(info.rows.map((r: any) => r.email))],
            parentIds: [...new Set(info.rows.map((r: any) => r.parent_id))],
            topicsCovered, topicContents, homeworkItems, helpTips,
          });
        } catch (err) {
          console.error('[attendance email]', err);
        }
      });
    }

    return res.json({ message: 'Attendance submitted', date: today, late_marking_warning, holiday_note });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /api/v1/teacher/attendance/today/:student_id — mark late arrival
// Used when a student arrives late and teacher updates from absent → present
router.patch('/today/:student_id', async (req: Request, res: Response) => {
  try {
    const { user_id, school_id } = req.user!;
    const today = await getToday(school_id);
    const { student_id } = req.params;
    const { status } = req.body; // 'present' (late arrival) or 'absent'

    if (!['present', 'absent'].includes(status)) {
      return res.status(400).json({ error: 'status must be present or absent' });
    }

    const sections = await getTeacherSections(user_id, school_id);
    const resolved = await resolveSection(sections, req.query.section_id as string | undefined);
    if ('error' in resolved) return res.status(resolved.status).json({ error: resolved.error });
    const { section_id } = resolved;

    // Rule: once a student is marked present, they cannot be moved back to absent
    if (status === 'absent') {
      const currentRow = await pool.query(
        'SELECT status FROM attendance_records WHERE student_id = $1 AND attend_date = $2 AND section_id = $3',
        [student_id, today, section_id]
      );
      if (currentRow.rows[0]?.status === 'present') {
        return res.status(400).json({
          error: 'Cannot mark a present student as absent. Attendance can only be updated from absent to present (late arrival).',
        });
      }
    }

    // Verify student belongs to this section
    const studentRow = await pool.query(
      'SELECT id FROM students WHERE id = $1 AND section_id = $2 AND school_id = $3',
      [student_id, section_id, school_id]
    );
    if (studentRow.rows.length === 0) return res.status(403).json({ error: 'Student not in your section' });

    // Check if original record exists
    const existing = await pool.query(
      'SELECT id, status, first_submitted_at FROM attendance_records WHERE student_id = $1 AND attend_date = $2 AND section_id = $3',
      [student_id, today, section_id]
    );

    const isLateArrival = status === 'present' && existing.rows[0]?.status === 'absent';
    const arrivedAt = isLateArrival ? new Date() : null;

    if (existing.rows.length > 0) {
      await pool.query(
        `UPDATE attendance_records
         SET status = $1,
             submitted_at = now(),
             edited_by = $2,
             edited_at = now(),
             is_late = $3,
             arrived_at = COALESCE($4, arrived_at)
         WHERE student_id = $5 AND attend_date = $6 AND section_id = $7`,
        [status, user_id, isLateArrival, arrivedAt, student_id, today, section_id]
      );
    } else {
      await pool.query(
        `INSERT INTO attendance_records
           (school_id, section_id, student_id, teacher_id, attend_date, status,
            submitted_at, first_submitted_at, is_late, arrived_at)
         VALUES ($1, $2, $3, $4, $5, $6, now(), now(), $7, $8)`,
        [school_id, section_id, student_id, user_id, today, status, isLateArrival, arrivedAt]
      );
    }

    return res.json({
      message: isLateArrival ? 'Student marked as late arrival' : 'Attendance updated',
      is_late: isLateArrival,
      arrived_at: arrivedAt,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/v1/teacher/attendance/stats?from=&to=&section_id=
router.get('/stats', async (req: Request, res: Response) => {
  try {
    const { user_id, school_id } = req.user!;
    const today = await getToday(school_id);

    const toDate   = (req.query.to   as string) || today;
    const fromDate = (req.query.from as string) || (() => {
      const d = new Date(toDate + 'T12:00:00');
      d.setDate(d.getDate() - 29);
      return d.toISOString().split('T')[0];
    })();

    const sections = await getTeacherSections(user_id, school_id);
    const resolved = await resolveSection(sections, req.query.section_id as string | undefined);
    if ('error' in resolved) return res.status(resolved.status).json({ error: resolved.error });
    const { section_id } = resolved;

    // Daily attendance % for the range
    const dailyResult = await pool.query(
      `SELECT
         ar.attend_date::text AS date,
         COUNT(*) FILTER (WHERE ar.status = 'present')::int AS present,
         COUNT(*) FILTER (WHERE ar.status = 'absent')::int  AS absent,
         COUNT(*)::int AS total
       FROM attendance_records ar
       WHERE ar.section_id = $1
         AND ar.attend_date BETWEEN $2::date AND $3::date
       GROUP BY ar.attend_date
       ORDER BY ar.attend_date`,
      [section_id, fromDate, toDate]
    );

    // Summary: today, this week, this month
    const summaryResult = await pool.query(
      `SELECT
         ROUND(COUNT(*) FILTER (WHERE ar.status = 'present' AND ar.attend_date = $2) * 100.0 /
           NULLIF(COUNT(*) FILTER (WHERE ar.attend_date = $2), 0), 1)::float AS today_pct,
         ROUND(COUNT(*) FILTER (WHERE ar.status = 'present' AND ar.attend_date >= date_trunc('week', $2::date)) * 100.0 /
           NULLIF(COUNT(*) FILTER (WHERE ar.attend_date >= date_trunc('week', $2::date)), 0), 1)::float AS week_pct,
         ROUND(COUNT(*) FILTER (WHERE ar.status = 'present' AND ar.attend_date >= date_trunc('month', $2::date)) * 100.0 /
           NULLIF(COUNT(*) FILTER (WHERE ar.attend_date >= date_trunc('month', $2::date)), 0), 1)::float AS month_pct,
         COUNT(*) FILTER (WHERE ar.status = 'absent' AND ar.attend_date = $2)::int AS absent_today,
         COUNT(*) FILTER (WHERE ar.status = 'present' AND ar.attend_date = $2)::int AS present_today
       FROM attendance_records ar
       WHERE ar.section_id = $1`,
      [section_id, today]
    );

    // Range-level avg
    const rangeTotal = dailyResult.rows.reduce((s: number, r: any) => s + r.total, 0);
    const rangePresent = dailyResult.rows.reduce((s: number, r: any) => s + r.present, 0);
    const range_pct = rangeTotal > 0 ? Math.round((rangePresent / rangeTotal) * 100) : null;

    return res.json({
      today,
      from: fromDate,
      to: toDate,
      range_pct,
      summary: summaryResult.rows[0] || { today_pct: 0, week_pct: 0, month_pct: 0, absent_today: 0, present_today: 0 },
      daily: dailyResult.rows,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/v1/teacher/attendance/:date
router.get('/:date', async (req: Request, res: Response) => {
  try {
    const { user_id, school_id } = req.user!;
    const { date } = req.params;

    const sections = await getTeacherSections(user_id, school_id);
    const resolved = await resolveSection(sections, req.query.section_id as string | undefined);
    if ('error' in resolved) return res.status(resolved.status).json({ error: resolved.error });
    const { section_id } = resolved;

    const students = await pool.query(
      `SELECT s.id, s.name,
              ar.status AS attendance_status,
              ar.is_late,
              ar.arrived_at,
              ar.submitted_at
       FROM students s
       LEFT JOIN attendance_records ar ON ar.student_id = s.id AND ar.attend_date = $1
       WHERE s.section_id = $2 AND s.is_active = true
       ORDER BY s.name`,
      [date, section_id]
    );

    const today = await getToday(school_id);
    const editable = date === today;

    return res.json({ date, section_id, students: students.rows, editable });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/v1/teacher/attendance/student/:student_id/absences
// Returns all absent dates for a specific student in the current academic year.
// ─────────────────────────────────────────────────────────────────────────────
router.get('/student/:student_id/absences', async (req: Request, res: Response) => {
  try {
    const { user_id, school_id } = req.user!;
    const { student_id } = req.params;

    // Verify the student belongs to one of the teacher's sections
    const sections = await getTeacherSections(user_id, school_id);
    const sectionIds = sections.map((s: any) => s.section_id);
    if (!sectionIds.length) return res.status(403).json({ error: 'No sections assigned' });

    const studentCheck = await pool.query(
      `SELECT s.id, s.name, s.section_id, sec.label AS section_label, c.name AS class_name
       FROM students s
       JOIN sections sec ON sec.id = s.section_id
       JOIN classes c ON c.id = sec.class_id
       WHERE s.id = $1 AND s.section_id = ANY($2::uuid[]) AND s.is_active = true`,
      [student_id, sectionIds]
    );
    if (!studentCheck.rows.length) return res.status(403).json({ error: 'Student not in your section' });

    const student = studentCheck.rows[0];

    // Get academic year date range
    const calRow = await pool.query(
      `SELECT start_date, end_date FROM school_calendar WHERE school_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [school_id]
    );
    const startDate = calRow.rows[0]?.start_date || new Date(new Date().getFullYear(), 5, 1).toISOString().split('T')[0];
    const today = await getToday(school_id);

    const absences = await pool.query(
      `SELECT attend_date::text AS date, is_late, arrived_at, submitted_at
       FROM attendance_records
       WHERE student_id = $1
         AND school_id = $2
         AND status = 'absent'
         AND attend_date BETWEEN $3::date AND $4::date
       ORDER BY attend_date DESC`,
      [student_id, school_id, startDate, today]
    );

    const totalDays = await pool.query(
      `SELECT COUNT(DISTINCT attend_date)::int AS school_days,
              COUNT(*) FILTER (WHERE status = 'present')::int AS present_count,
              COUNT(*) FILTER (WHERE status = 'absent')::int AS absent_count
       FROM attendance_records
       WHERE student_id = $1 AND school_id = $2
         AND attend_date BETWEEN $3::date AND $4::date`,
      [student_id, school_id, startDate, today]
    );

    const { school_days, present_count, absent_count } = totalDays.rows[0];
    const attendance_pct = school_days > 0 ? Math.round((present_count / school_days) * 100) : null;

    return res.json({
      student: {
        id: student.id,
        name: student.name,
        class_name: student.class_name,
        section_label: student.section_label,
      },
      school_days,
      present_count,
      absent_count,
      attendance_pct,
      absences: absences.rows,
    });
  } catch (err) {
    console.error('[attendance absences]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
