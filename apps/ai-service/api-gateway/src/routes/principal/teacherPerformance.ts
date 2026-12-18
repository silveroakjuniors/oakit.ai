import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify, schoolScope, roleGuard, forceResetGuard } from '../../middleware/auth';
import { getToday } from '../../lib/today';

const router = Router();
router.use(jwtVerify, forceResetGuard, schoolScope, roleGuard('principal', 'admin'));

// GET /api/v1/principal/teacher-performance
// Returns school-wide leaderboard grouped by section (class + teacher)
// Optional ?teacher_id=... for individual drilldown
router.get('/', async (req: Request, res: Response) => {
  try {
    const { school_id } = req.user!;
    const { teacher_id } = req.query;
    const today = await getToday(school_id);
    const monthStr = today.slice(0, 7); // YYYY-MM

    // Get calendar school days for this month
    let schoolDaysMonth = 20;
    try {
      const calRow = await pool.query(
        `SELECT working_days FROM school_calendar
         WHERE school_id = $1 AND start_date <= $2 AND end_date >= $2 LIMIT 1`,
        [school_id, today]
      );
      const workingDays: number[] = calRow.rows[0]?.working_days || [1, 2, 3, 4, 5];
      const year = parseInt(today.slice(0, 4));
      const month = parseInt(today.slice(5, 7));
      const daysInMonth = new Date(year, month, 0).getDate();
      let count = 0;
      for (let d = 1; d <= daysInMonth; d++) {
        const dow = new Date(year, month - 1, d).getDay();
        if (workingDays.includes(dow)) count++;
      }
      schoolDaysMonth = Math.max(count, 1);
    } catch { /* use default */ }

    // Fetch all sections with class teacher + completions this month
    const sectionsResult = await pool.query(
      `SELECT
         s.id as section_id,
         c.name as class_name,
         s.section_label,
         u.id as teacher_id,
         u.name as teacher_name,
         -- Completions this month for this teacher
         (SELECT COUNT(DISTINCT dc.completion_date)
          FROM daily_completions dc
          WHERE dc.teacher_id = u.id
            AND dc.school_id = $1
            AND TO_CHAR(dc.completion_date::date, 'YYYY-MM') = $3
         )::int as completions_month,
         -- Current streak
         COALESCE(ts.current_streak, 0) as current_streak,
         COALESCE(ts.best_streak, 0) as best_streak,
         ts.last_completed_date
       FROM sections s
       JOIN classes c ON c.id = s.class_id
       LEFT JOIN users u ON u.id = s.class_teacher_id AND u.school_id = $1
       LEFT JOIN teacher_streaks ts ON ts.teacher_id = u.id AND ts.school_id = $1
       WHERE s.school_id = $1
       ORDER BY c.name, s.section_label`,
      [school_id, today, monthStr]
    );

    // Build leaderboard grouped by class+section
    const leaderboard = sectionsResult.rows
      .filter((r: any) => r.teacher_id) // only sections with a teacher
      .map((r: any, i: number) => {
        const rate = Math.round((r.completions_month / schoolDaysMonth) * 100);
        const streakBonus = Math.min(r.current_streak * 2, 20);
        const score = Math.min(Math.round(rate * 0.8 + streakBonus), 100);
        return {
          rank: 0, // will be assigned after sort
          name: `${r.class_name} ${r.section_label}`,
          class_teacher: r.teacher_id,
          teacher_name: r.teacher_name,
          supporting_teachers: null,
          initials: r.teacher_name ? r.teacher_name.split(' ').map((n: string) => n[0]).join('').slice(0, 2) : '?',
          score,
          rate,
          completions: r.completions_month,
          streak: r.current_streak,
          is_me: false,
          section_id: r.section_id,
          last_completed_date: r.last_completed_date,
        };
      })
      .sort((a: any, b: any) => b.score - a.score)
      .map((r: any, i: number) => ({ ...r, rank: i + 1 }));

    // If teacher_id requested, build individual drilldown
    if (teacher_id) {
      const teacher = leaderboard.find((r: any) => r.class_teacher === teacher_id);
      if (!teacher) return res.status(404).json({ error: 'Teacher not found' });

      const rate = teacher.rate;
      const reasons = [
        {
          factor: 'Monthly Plan Completion',
          your_value: `${teacher.completions}/${schoolDaysMonth} days (${rate}%)`,
          impact: 'high' as const,
          status: rate >= 80 ? 'good' : rate >= 50 ? 'warn' : 'bad' as any,
        },
        {
          factor: 'Current Streak',
          your_value: `${teacher.streak} consecutive days`,
          impact: 'medium' as const,
          status: teacher.streak >= 5 ? 'good' : teacher.streak >= 2 ? 'warn' : 'bad' as any,
        },
        {
          factor: 'Last Completion',
          your_value: teacher.last_completed_date
            ? new Date(teacher.last_completed_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
            : 'No completions yet',
          impact: 'low' as const,
          status: teacher.last_completed_date
            ? (new Date(today).getTime() - new Date(teacher.last_completed_date).getTime()) < 3 * 86400000 ? 'good' : 'warn'
            : 'bad' as any,
        },
      ];

      const tips: string[] = [];
      if (rate < 80) tips.push('Complete daily lesson plans before 5 PM to maintain a healthy streak.');
      if (teacher.streak < 3) tips.push('Aim for at least 3 consecutive completion days to build momentum.');
      if (rate < 50) tips.push('Focus on completing plans for at least 4 days per week to reach a healthy rate.');

      return res.json({
        name: teacher.teacher_name || teacher.name,
        month: monthStr,
        is_supporting: false,
        completion_rate_month: rate,
        completions_month: teacher.completions,
        school_days_month: schoolDaysMonth,
        total_score: teacher.score,
        current_streak: teacher.streak,
        best_streak: teacher.streak, // best streak not separately tracked here
        rank: teacher.rank,
        total_teachers: leaderboard.length,
        leaderboard,
        reasons,
        tips,
      });
    }

    return res.json({
      month: monthStr,
      school_days_month: schoolDaysMonth,
      leaderboard,
    });
  } catch (err) {
    console.error('[teacher-performance]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
