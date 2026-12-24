import { Router, Request, Response } from 'express';
import multer from 'multer';
import axios from 'axios';
import FormData from 'form-data';
import { pool } from '../../lib/db';
import { jwtVerify, schoolScope, roleGuard, forceResetGuard } from '../../middleware/auth';
import { getTeacherSections } from '../../lib/teacherSection';
import { getToday } from '../../lib/today';

const router = Router();
router.use(jwtVerify, forceResetGuard, schoolScope, roleGuard('teacher', 'class teacher', 'supporting teacher'));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const AI = () => process.env.AI_SERVICE_URL || 'http://localhost:8000';

// ── POST /api/v1/teacher/face-attendance/enroll ───────────────────────────────
// Enroll a student's face: upload photo → extract embedding → store in DB
router.post('/enroll', upload.single('photo'), async (req: Request, res: Response) => {
  try {
    const { user_id, school_id } = req.user!;
    const { student_id } = req.body;

    if (!student_id) return res.status(400).json({ error: 'student_id required' });
    if (!req.file) return res.status(400).json({ error: 'photo required' });

    // Verify teacher owns this student's section
    const sections = await getTeacherSections(user_id, school_id);
    const sectionIds = sections.map((s: any) => s.section_id);
    const check = await pool.query(
      `SELECT s.id, s.name FROM students s WHERE s.id=$1 AND s.section_id=ANY($2::uuid[]) AND s.school_id=$3`,
      [student_id, sectionIds, school_id]
    );
    if (!check.rows.length) return res.status(403).json({ error: 'Student not in your class' });

    // Send photo to AI service for embedding extraction
    const form = new FormData();
    form.append('student_id', student_id);
    form.append('school_id', school_id);
    form.append('photo', req.file.buffer, { filename: 'photo.jpg', contentType: req.file.mimetype });

    const aiResp = await axios.post(`${AI()}/internal/face/enroll`, form, {
      headers: form.getHeaders(),
      timeout: 30000,
    });

    const { embedding } = aiResp.data;
    if (!embedding?.length) return res.status(422).json({ error: 'No face detected in photo' });

    // Store embedding in DB (upsert — one enrollment per student)
    await pool.query(
      `INSERT INTO face_embeddings (school_id, student_id, embedding, enrolled_by)
       VALUES ($1, $2, $3::vector, $4)
       ON CONFLICT (student_id, school_id)
       DO UPDATE SET embedding = EXCLUDED.embedding, enrolled_by = EXCLUDED.enrolled_by, enrolled_at = now(), is_active = true`,
      [school_id, student_id, JSON.stringify(embedding), user_id]
    );

    return res.json({ message: 'Face enrolled', student_name: check.rows[0].name });
  } catch (err: any) {
    if (err?.response?.data?.detail) return res.status(422).json({ error: err.response.data.detail });
    console.error('[face enroll]', err?.message);
    return res.status(500).json({ error: 'Enrollment failed' });
  }
});

// ── GET /api/v1/teacher/face-attendance/enrolled?section_id= ─────────────────
// List students in section with enrollment status
router.get('/enrolled', async (req: Request, res: Response) => {
  try {
    const { user_id, school_id } = req.user!;
    const { section_id } = req.query as Record<string, string>;

    const sections = await getTeacherSections(user_id, school_id);
    const sectionIds = section_id
      ? sections.filter((s: any) => s.section_id === section_id).map((s: any) => s.section_id)
      : sections.map((s: any) => s.section_id);

    if (!sectionIds.length) return res.json([]);

    const rows = await pool.query(
      `SELECT s.id, s.name, s.photo_url,
              fe.id AS face_id,
              fe.enrolled_at::text AS enrolled_at,
              fe.is_active AS face_enrolled
       FROM students s
       LEFT JOIN face_embeddings fe ON fe.student_id = s.id AND fe.school_id = $2 AND fe.is_active = true
       WHERE s.section_id = ANY($1::uuid[]) AND s.school_id = $2 AND s.is_active = true
       ORDER BY s.name`,
      [sectionIds, school_id]
    );
    return res.json(rows.rows);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── POST /api/v1/teacher/face-attendance/recognize ───────────────────────────
// Upload a classroom photo → detect faces → return matched students
router.post('/recognize', upload.single('photo'), async (req: Request, res: Response) => {
  try {
    const { user_id, school_id } = req.user!;
    const { section_id, threshold } = req.body;

    if (!section_id) return res.status(400).json({ error: 'section_id required' });
    if (!req.file) return res.status(400).json({ error: 'photo required' });

    // Verify teacher owns this section
    const sections = await getTeacherSections(user_id, school_id);
    if (!sections.some((s: any) => s.section_id === section_id)) {
      return res.status(403).json({ error: 'Section not yours' });
    }

    // Load all enrolled face embeddings for this section
    const embRows = await pool.query(
      `SELECT fe.student_id, s.name AS student_name, fe.embedding::text AS embedding_str
       FROM face_embeddings fe
       JOIN students s ON s.id = fe.student_id
       WHERE s.section_id = $1 AND fe.school_id = $2 AND fe.is_active = true AND s.is_active = true`,
      [section_id, school_id]
    );

    if (!embRows.rows.length) {
      return res.status(422).json({ error: 'No enrolled faces for this section. Enroll students first.' });
    }

    // Parse pgvector text format "[0.1,0.2,...]" → float array
    const knownFaces = embRows.rows.map((r: any) => ({
      student_id: r.student_id,
      student_name: r.student_name,
      embedding: JSON.parse(r.embedding_str),
    }));

    // Send to AI service
    const form = new FormData();
    form.append('school_id', school_id);
    form.append('section_id', section_id);
    form.append('known_faces_json', JSON.stringify(knownFaces.map(k => ({ student_id: k.student_id, embedding: k.embedding }))));
    form.append('threshold', String(threshold || '0.45'));
    form.append('photo', req.file.buffer, { filename: 'classroom.jpg', contentType: req.file.mimetype });

    const aiResp = await axios.post(`${AI()}/internal/face/recognize`, form, {
      headers: form.getHeaders(),
      timeout: 60000,
    });

    const { matched } = aiResp.data;

    // Enrich matches with student names
    const nameMap = Object.fromEntries(knownFaces.map(k => [k.student_id, k.student_name]));
    const enriched = (matched || []).map((m: any) => ({
      ...m,
      student_name: nameMap[m.student_id] || 'Unknown',
    }));

    const totalInSection = embRows.rows.length;
    const matchedIds = new Set(enriched.map((m: any) => m.student_id));

    return res.json({
      matched: enriched,
      total_enrolled: totalInSection,
      recognized_count: enriched.length,
      unrecognized_count: totalInSection - matchedIds.size,
    });
  } catch (err: any) {
    if (err?.response?.data?.detail) return res.status(422).json({ error: err.response.data.detail });
    console.error('[face recognize]', err?.message);
    return res.status(500).json({ error: 'Recognition failed' });
  }
});

// ── POST /api/v1/teacher/face-attendance/mark ────────────────────────────────
// Confirm recognized faces and write attendance_records
router.post('/mark', async (req: Request, res: Response) => {
  try {
    const { user_id, school_id } = req.user!;
    const { section_id, present_student_ids, photo_url, matched_data } = req.body;

    if (!section_id || !Array.isArray(present_student_ids)) {
      return res.status(400).json({ error: 'section_id and present_student_ids required' });
    }

    const sections = await getTeacherSections(user_id, school_id);
    if (!sections.some((s: any) => s.section_id === section_id)) {
      return res.status(403).json({ error: 'Section not yours' });
    }

    const today = await getToday(school_id);

    // Get all active students in section
    const allStudents = await pool.query(
      `SELECT id FROM students WHERE section_id=$1 AND school_id=$2 AND is_active=true`,
      [section_id, school_id]
    );
    const presentSet = new Set(present_student_ids);

    // Upsert attendance for all students
    for (const s of allStudents.rows) {
      const status = presentSet.has(s.id) ? 'present' : 'absent';
      await pool.query(
        `INSERT INTO attendance_records (school_id, section_id, student_id, teacher_id, attend_date, status)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (section_id, student_id, attend_date)
         DO UPDATE SET status=EXCLUDED.status, submitted_at=now()`,
        [school_id, section_id, s.id, user_id, today, status]
      );
    }

    // Log the face attendance session
    await pool.query(
      `INSERT INTO face_attendance_logs (school_id, section_id, teacher_id, attend_date, photo_url, matched, unmatched)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7)`,
      [
        school_id, section_id, user_id, today,
        photo_url || null,
        JSON.stringify(matched_data || []),
        allStudents.rows.length - present_student_ids.length,
      ]
    );

    return res.json({
      message: `Attendance marked for ${today}`,
      present: present_student_ids.length,
      absent: allStudents.rows.length - present_student_ids.length,
      total: allStudents.rows.length,
    });
  } catch (err) {
    console.error('[face mark]', err);
    return res.status(500).json({ error: 'Failed to mark attendance' });
  }
});

export default router;
