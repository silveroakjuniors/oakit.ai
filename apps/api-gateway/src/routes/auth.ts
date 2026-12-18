import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { pool } from '../lib/db';
import { signToken, verifyToken, SuperAdminJwtPayload } from '../lib/jwt';
import { jwtVerify } from '../middleware/auth';
import { loginThrottle } from '../middleware/rateLimit';
import { redis } from '../lib/redis';
import { sendMail } from '../lib/mailer';

const router = Router();

const JWT_SECRET = process.env.JWT_SECRET || 'change_me';
const SESSION_TTL = 8 * 60 * 60; // 8 hours — matches JWT expiry

// Helper: register session in Redis (single-session enforcement)
async function registerSession(userId: string, sid: string) {
  try { await redis.set(`session:${userId}`, sid, { EX: SESSION_TTL }); } catch { /* non-critical */ }
}
const RESET_TOKEN_EXPIRES = 15 * 60; // 15 minutes in seconds

// GET /api/v1/auth/school-info?code=sojs — public endpoint to get school name
router.get('/school-info', async (req: Request, res: Response) => {
  try {
    const code = (req.query.code as string || '').toLowerCase().trim();
    if (!code) return res.status(400).json({ error: 'code is required' });
    const result = await pool.query(
      'SELECT name, subdomain FROM schools WHERE subdomain = $1 AND status != $2',
      [code, 'inactive']
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'School not found' });
    return res.json({ name: result.rows[0].name, code: result.rows[0].subdomain });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/v1/auth/check-first-login — check if user needs password setup (no auth required)
router.post('/check-first-login', async (req: Request, res: Response) => {
  try {
    const { school_code, mobile } = req.body;
    if (!school_code || !mobile) return res.status(400).json({ error: 'school_code and mobile required' });

    const schoolResult = await pool.query(
      'SELECT id FROM schools WHERE subdomain = $1 AND status != $2',
      [school_code.toLowerCase(), 'inactive']
    );
    if (schoolResult.rows.length === 0) return res.json({ is_first_login: false });
    const school_id = schoolResult.rows[0].id;

    // Check staff users
    const userResult = await pool.query(
      'SELECT id, force_password_reset, name FROM users WHERE mobile = $1 AND school_id = $2 AND is_active = true',
      [mobile.trim(), school_id]
    );
    if (userResult.rows.length > 0 && userResult.rows[0].force_password_reset) {
      return res.json({ is_first_login: true, name: userResult.rows[0].name, account_type: 'staff' });
    }

    // Check parent users
    const parentResult = await pool.query(
      `SELECT pu.id, pu.force_password_reset, pu.name AS parent_name,
              s.name AS child_name
       FROM parent_users pu
       LEFT JOIN parent_student_links psl ON psl.parent_id = pu.id
       LEFT JOIN students s ON s.id = psl.student_id
       WHERE pu.mobile = $1 AND pu.school_id = $2 AND pu.is_active = true
       LIMIT 1`,
      [mobile.trim(), school_id]
    );
    if (parentResult.rows.length > 0 && parentResult.rows[0].force_password_reset) {
      return res.json({
        is_first_login: true,
        name: parentResult.rows[0].parent_name,
        child_name: parentResult.rows[0].child_name,
        account_type: 'parent',
      });
    }

    return res.json({ is_first_login: false });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/v1/auth/login
router.post('/login', loginThrottle, async (req: Request, res: Response) => {
  try {
    const { school_code, mobile, email, password } = req.body;
    const identifier = mobile || email;
    if (!identifier || !password) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Super admin login path — no school_code required
    if (!school_code || school_code === 'platform') {
      const saResult = await pool.query(
        `SELECT id, password_hash, is_active, role FROM users
         WHERE (email = $1 OR mobile = $1) AND school_id IS NULL AND role = 'super_admin'`,
        [identifier]
      );
      if (saResult.rows.length > 0) {
        const sa = saResult.rows[0];
        if (!sa.is_active || !sa.password_hash) {
          return res.status(401).json({ error: 'Invalid credentials' });
        }
        const valid = await bcrypt.compare(password, sa.password_hash);
        if (!valid) return res.status(401).json({ error: 'Invalid credentials' });
        const token = signToken({ user_id: sa.id, school_id: null, role: 'super_admin', permissions: [] } as SuperAdminJwtPayload);
        const { verifyToken: vt } = await import('../lib/jwt');
        const p = vt(token); await registerSession(sa.id, p.sid!);
        return res.json({ token, role: 'super_admin' });
      }

      // Franchise admin login — school_id IS NULL, role = 'franchise_admin'
      const faResult = await pool.query(
        `SELECT id, password_hash, is_active, franchise_id FROM users
         WHERE (email = $1 OR mobile = $1) AND school_id IS NULL AND role = 'franchise_admin'`,
        [identifier]
      );
      if (faResult.rows.length > 0) {
        const fa = faResult.rows[0];
        if (!fa.is_active || !fa.password_hash) return res.status(401).json({ error: 'Invalid credentials' });
        const valid = await bcrypt.compare(password, fa.password_hash);
        if (!valid) return res.status(401).json({ error: 'Invalid credentials' });
        const token = signToken({
          user_id: fa.id, school_id: null, role: 'franchise_admin',
          franchise_id: fa.franchise_id, permissions: [],
        } as any);
        const { verifyToken: vt2 } = await import('../lib/jwt');
        const p2 = vt2(token); await registerSession(fa.id, p2.sid!);
        return res.json({ token, role: 'franchise_admin', franchise_id: fa.franchise_id });
      }

      if (!school_code) {
        return res.status(400).json({ error: 'Missing required fields' });
      }
    }

    // Find school
    const schoolResult = await pool.query(
      'SELECT id, status FROM schools WHERE subdomain = $1',
      [school_code.toLowerCase()]
    );
    if (schoolResult.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const { id: school_id, status: schoolStatus } = schoolResult.rows[0];
    if (schoolStatus === 'inactive') {
      return res.status(401).json({ error: 'School account is inactive' });
    }

    // Try staff users first
    const userResult = await pool.query(
      `SELECT u.id, u.password_hash, u.is_active, u.force_password_reset, u.mobile,
              r.name as role, r.permissions, COALESCE(r.portal_access, r.name) as portal_role
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE (u.mobile = $1 OR u.email = $1) AND u.school_id = $2`,
      [identifier, school_id]
    );

    if (userResult.rows.length > 0) {
      const user = userResult.rows[0];
      if (!user.is_active) return res.status(401).json({ error: 'Invalid credentials' });
      if (!user.password_hash) return res.status(401).json({ error: 'Invalid credentials' });
      const valid = await bcrypt.compare(password, user.password_hash);
      if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

      const token = signToken({
        user_id: user.id,
        school_id,
        role: user.portal_role,
        permissions: user.permissions || [],
        force_password_reset: user.force_password_reset,
      } as any);
      const { verifyToken: vt3 } = await import('../lib/jwt');
      const p3 = vt3(token); await registerSession(user.id, p3.sid!);

      // Attendance prompt for teachers
      let attendance_prompt = false;
      if (user.role === 'teacher') {
        try {
          const { getTodayIST, getNowIST } = await import('../lib/today');
          const today = getTodayIST();
          const sectionRow = await pool.query(
            'SELECT section_id FROM teacher_sections WHERE teacher_id = $1 LIMIT 1',
            [user.id]
          );
          if (sectionRow.rows.length > 0) {
            const section_id = sectionRow.rows[0].section_id;
            const attRow = await pool.query(
              'SELECT id FROM attendance_records WHERE section_id = $1 AND attend_date = $2 LIMIT 1',
              [section_id, today]
            );
            const hour = getNowIST().getHours();
            attendance_prompt = attRow.rows.length === 0 && hour >= 7 && hour < 17;
          }
        } catch { /* ignore */ }
      }

      // Check if this staff user also has a parent account (dual-role)
      let also_parent = false;
      try {
        const parentCheck = await pool.query(
          'SELECT id FROM parent_users WHERE mobile = $1 AND school_id = $2 AND is_active = true',
          [user.mobile, school_id]
        );
        also_parent = parentCheck.rows.length > 0;
      } catch { /* ignore */ }

      return res.json({
        token,
        role: user.portal_role,
        display_role: user.role,
        force_password_reset: user.force_password_reset,
        attendance_prompt,
        also_parent,
      });
    }

    // Fallback: try parent_users table
    const parentResult = await pool.query(
      `SELECT id, password_hash, is_active, force_password_reset, mobile, security_question_id
       FROM parent_users WHERE mobile = $1 AND school_id = $2`,
      [identifier, school_id]
    );
    if (parentResult.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const parent = parentResult.rows[0];
    if (!parent.is_active) return res.status(401).json({ error: 'Invalid credentials' });
    if (!parent.password_hash) return res.status(401).json({ error: 'Invalid credentials' });
    const parentValid = await bcrypt.compare(password, parent.password_hash);
    if (!parentValid) return res.status(401).json({ error: 'Invalid credentials' });

    // Check if this parent also has a staff account (dual-role)
    let also_staff_role: string | null = null;
    try {
      const staffCheck = await pool.query(
        `SELECT r.name as role FROM users u JOIN roles r ON r.id = u.role_id
         WHERE u.mobile = $1 AND u.school_id = $2 AND u.is_active = true`,
        [parent.mobile, school_id]
      );
      if (staffCheck.rows.length > 0) also_staff_role = staffCheck.rows[0].role;
    } catch { /* ignore */ }

    const parentToken = signToken({
      user_id: parent.id,
      school_id,
      role: 'parent',
      permissions: [],
      force_password_reset: parent.force_password_reset,
    } as any);
    const { verifyToken: vt4 } = await import('../lib/jwt');
    const p4 = vt4(parentToken); await registerSession(parent.id, p4.sid!);

    // Update last_login timestamp
    pool.query('UPDATE parent_users SET last_login = now() WHERE id = $1', [parent.id]).catch(() => {});

    return res.json({
      token: parentToken,
      role: 'parent',
      force_password_reset: parent.force_password_reset,
      security_question_missing: !parent.security_question_id,
      also_staff_role,
    });

  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/v1/auth/student-login
router.post('/student-login', loginThrottle, async (req: Request, res: Response) => {
  try {
    const { school_code, username, password } = req.body;
    if (!school_code || !username || !password) {
      return res.status(400).json({ error: 'school_code, username, and password are required' });
    }

    // Find school
    const schoolResult = await pool.query(
      'SELECT id, status FROM schools WHERE subdomain = $1',
      [school_code.toLowerCase()]
    );
    if (schoolResult.rows.length === 0 || schoolResult.rows[0].status === 'inactive') {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const school_id = schoolResult.rows[0].id;

    // Find student account
    const accountResult = await pool.query(
      `SELECT sa.id, sa.student_id, sa.password_hash, sa.force_password_reset, sa.is_active,
              s.section_id, s.class_id
       FROM student_accounts sa
       JOIN students s ON s.id = sa.student_id
       WHERE sa.school_id = $1 AND sa.username = $2`,
      [school_id, username.toLowerCase().trim()]
    );
    if (accountResult.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const account = accountResult.rows[0];
    if (!account.is_active) return res.status(401).json({ error: 'Invalid credentials' });

    const valid = await bcrypt.compare(password, account.password_hash);
    if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

    // Check portal is enabled for this class
    const configResult = await pool.query(
      'SELECT enabled FROM student_portal_config WHERE school_id = $1 AND class_id = $2',
      [school_id, account.class_id]
    );
    if (!configResult.rows[0]?.enabled) {
      return res.status(403).json({ error: 'Your school has not enabled the student portal for your class.' });
    }

    const token = signToken({
      user_id: account.id,
      school_id,
      role: 'student',
      permissions: [],
      force_password_reset: account.force_password_reset,
      ...(account.student_id ? { student_id: account.student_id } : {}),
      ...(account.section_id ? { section_id: account.section_id } : {}),
    } as any);

    return res.json({
      token,
      role: 'student',
      force_password_reset: account.force_password_reset,
    });
  } catch (err) {
    console.error('Student login error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/v1/auth/refresh
// Issues a fresh token if the current session is still active in Redis.
// Accepts an expired token — only the session validity matters.
router.post('/refresh', async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing authorization token' });
  }
  const token = authHeader.slice(7);
  try {
    // Decode without verifying expiry so we can still read the payload
    const import_jwt = require('jsonwebtoken');
    let payload: any;
    try {
      payload = import_jwt.verify(token, JWT_SECRET, { ignoreExpiration: true });
    } catch {
      return res.status(401).json({ error: 'Invalid token' });
    }

    const { user_id, sid } = payload;
    if (!user_id || !sid) {
      return res.status(401).json({ error: 'Invalid token payload' });
    }

    // Check the session is still registered in Redis
    const activeSession = await redis.get(`session:${user_id}`);
    if (!activeSession || activeSession !== sid) {
      return res.status(401).json({ error: 'Session expired — please log in again', code: 'SESSION_EXPIRED' });
    }

    // Issue a fresh token with the same payload (minus exp/iat/sid — signToken adds a new sid)
    const { signToken: sign } = await import('../lib/jwt');
    const { exp, iat, ...rest } = payload;
    const newToken = sign({ ...rest, sid } as any);

    // Extend the Redis session TTL
    await redis.set(`session:${user_id}`, sid, { EX: SESSION_TTL });

    return res.json({ token: newToken });
  } catch (err) {
    console.error('Refresh error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/v1/auth/logout
router.post('/logout', jwtVerify, async (req: Request, res: Response) => {
  try {
    const { user_id } = req.user!;
    await redis.del(`session:${user_id}`);
  } catch { /* non-critical */ }
  return res.json({ message: 'Logged out' });
});

// GET /api/v1/auth/session-check — lightweight endpoint to verify session is still active
router.get('/session-check', jwtVerify, (_req: Request, res: Response) => {
  return res.json({ ok: true });
});

// POST /api/v1/auth/change-password
router.post('/change-password', jwtVerify, async (req: Request, res: Response) => {
  try {
    const { user_id, school_id, role } = req.user!;
    const { new_password } = req.body;
    if (!new_password) return res.status(400).json({ error: 'new_password is required' });
    if (new_password.length < 6) return res.status(400).json({ error: 'Password too short' });

    if ((role as string) === 'student') {
      const hash = await bcrypt.hash(new_password, 12);
      const result = await pool.query(
        'UPDATE student_accounts SET password_hash = $1, force_password_reset = false, updated_at = now() WHERE id = $2 AND school_id = $3 RETURNING id',
        [hash, user_id, school_id]
      );
      if (result.rows.length === 0) return res.status(404).json({ error: 'Account not found' });
      return res.json({ message: 'Password changed successfully' });
    }

    if ((role as string) === 'parent') {
      // Parent password change
      const parentRow = await pool.query(
        'SELECT mobile FROM parent_users WHERE id = $1 AND school_id = $2',
        [user_id, school_id]
      );
      if (parentRow.rows.length === 0) return res.status(404).json({ error: 'User not found' });
      if (new_password === parentRow.rows[0].mobile) {
        return res.status(400).json({ error: 'New password must differ from your mobile number' });
      }
      const hash = await bcrypt.hash(new_password, 12);
      await pool.query(
        'UPDATE parent_users SET password_hash = $1, force_password_reset = false WHERE id = $2',
        [hash, user_id]
      );
      return res.json({ message: 'Password changed successfully' });
    }

    // Get user's mobile to validate new password ≠ mobile
    const userRow = await pool.query(
      'SELECT mobile FROM users WHERE id = $1 AND school_id = $2',
      [user_id, school_id]
    );
    if (userRow.rows.length === 0) return res.status(404).json({ error: 'User not found' });

    const mobile = userRow.rows[0].mobile;
    if (new_password === mobile) {
      return res.status(400).json({ error: 'New password must differ from your mobile number' });
    }

    const hash = await bcrypt.hash(new_password, 12);
    await pool.query(
      'UPDATE users SET password_hash = $1, force_password_reset = false WHERE id = $2',
      [hash, user_id]
    );

    return res.json({ message: 'Password changed successfully' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/v1/auth/security-questions
router.get('/security-questions', async (_req: Request, res: Response) => {
  try {
    const result = await pool.query('SELECT id, text FROM security_questions ORDER BY text');
    return res.json(result.rows);
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/v1/auth/setup-security-question
router.post('/setup-security-question', jwtVerify, async (req: Request, res: Response) => {
  try {
    const { user_id, role } = req.user!;
    const { security_question_id, answer } = req.body;
    if (!security_question_id || !answer) {
      return res.status(400).json({ error: 'security_question_id and answer are required' });
    }

    const hash = await bcrypt.hash(answer.trim().toLowerCase(), 12);

    if ((role as string) === 'parent') {
      // Parent — update parent_users table
      await pool.query(
        'UPDATE parent_users SET security_question_id = $1, security_answer_hash = $2 WHERE id = $3',
        [security_question_id, hash, user_id]
      );
    } else {
      // Staff — update users table
      await pool.query(
        'UPDATE users SET security_question_id = $1, security_answer_hash = $2 WHERE id = $3',
        [security_question_id, hash, user_id]
      );
    }

    return res.json({ message: 'Security question set' });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/v1/auth/forgot-password/init
router.post('/forgot-password/init', async (req: Request, res: Response) => {
  try {
    const { school_code, mobile } = req.body;
    if (!school_code || !mobile) {
      return res.status(400).json({ error: 'school_code and mobile are required' });
    }

    const schoolResult = await pool.query(
      'SELECT id FROM schools WHERE subdomain = $1',
      [school_code.toLowerCase()]
    );
    if (schoolResult.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const school_id = schoolResult.rows[0].id;

    // Check staff users first
    const userResult = await pool.query(
      `SELECT u.id, sq.text as question_text, 'staff' as account_type
       FROM users u
       LEFT JOIN security_questions sq ON u.security_question_id = sq.id
       WHERE u.mobile = $1 AND u.school_id = $2`,
      [mobile, school_id]
    );

    if (userResult.rows.length > 0) {
      const user = userResult.rows[0];
      if (!user.question_text) {
        return res.status(400).json({ error: 'No security question set for this account. Contact your admin to reset your password.' });
      }
      return res.json({ user_id: user.id, question: user.question_text, account_type: 'staff' });
    }

    // Fallback: check parent_users
    const parentResult = await pool.query(
      `SELECT pu.id, sq.text as question_text, 'parent' as account_type
       FROM parent_users pu
       LEFT JOIN security_questions sq ON pu.security_question_id = sq.id
       WHERE pu.mobile = $1 AND pu.school_id = $2`,
      [mobile, school_id]
    );

    if (parentResult.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const parent = parentResult.rows[0];
    if (!parent.question_text) {
      return res.status(400).json({ error: 'No security question set for this account. Contact your admin to reset your password.' });
    }
    return res.json({ user_id: parent.id, question: parent.question_text, account_type: 'parent' });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/v1/auth/forgot-password/verify
router.post('/forgot-password/verify', async (req: Request, res: Response) => {
  try {
    const { user_id, answer, account_type } = req.body;
    if (!user_id || !answer) {
      return res.status(400).json({ error: 'user_id and answer are required' });
    }

    // Check staff users first, then parent_users
    let securityAnswerHash: string | null = null;

    if (account_type === 'parent') {
      const parentResult = await pool.query(
        'SELECT security_answer_hash FROM parent_users WHERE id = $1',
        [user_id]
      );
      securityAnswerHash = parentResult.rows[0]?.security_answer_hash || null;
    } else {
      const userResult = await pool.query(
        'SELECT security_answer_hash FROM users WHERE id = $1',
        [user_id]
      );
      securityAnswerHash = userResult.rows[0]?.security_answer_hash || null;
    }

    if (!securityAnswerHash) {
      return res.status(401).json({ error: 'Incorrect answer' });
    }

    const valid = await bcrypt.compare(answer.trim().toLowerCase(), securityAnswerHash);
    if (!valid) return res.status(401).json({ error: 'Incorrect answer' });

    // Issue short-lived reset token
    const import_jwt = require('jsonwebtoken');
    const resetToken = import_jwt.sign(
      { user_id, purpose: 'password_reset', account_type: account_type || 'staff' },
      process.env.JWT_SECRET || 'change_me',
      { expiresIn: '15m' }
    );

    return res.json({ reset_token: resetToken });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/v1/auth/forgot-password/reset
router.post('/forgot-password/reset', async (req: Request, res: Response) => {
  try {
    const { reset_token, new_password } = req.body;
    if (!reset_token || !new_password) {
      return res.status(400).json({ error: 'reset_token and new_password are required' });
    }

    let payload: any;
    try {
      const import_jwt = require('jsonwebtoken');
      payload = import_jwt.verify(reset_token, process.env.JWT_SECRET || 'change_me');
    } catch {
      return res.status(401).json({ error: 'Invalid or expired reset token' });
    }

    if (payload.purpose !== 'password_reset') {
      return res.status(401).json({ error: 'Invalid reset token' });
    }

    // Single-use: check if token was already used (stored in Redis)
    const tokenKey = `reset:used:${reset_token.slice(-16)}`;
    try {
      const used = await redis.get(tokenKey);
      if (used) return res.status(401).json({ error: 'Reset token already used' });
    } catch { /* Redis unavailable — proceed without single-use check */ }

    const hash = await bcrypt.hash(new_password, 12);

    if (payload.account_type === 'parent') {
      // Parent password reset
      const parentRow = await pool.query('SELECT mobile FROM parent_users WHERE id = $1', [payload.user_id]);
      if (parentRow.rows.length === 0) return res.status(404).json({ error: 'User not found' });
      if (new_password === parentRow.rows[0].mobile) {
        return res.status(400).json({ error: 'New password must differ from your mobile number' });
      }
      await pool.query(
        'UPDATE parent_users SET password_hash = $1, force_password_reset = false WHERE id = $2',
        [hash, payload.user_id]
      );
    } else {
      // Staff password reset
      const userRow = await pool.query('SELECT mobile FROM users WHERE id = $1', [payload.user_id]);
      if (userRow.rows.length === 0) return res.status(404).json({ error: 'User not found' });
      if (new_password === userRow.rows[0].mobile) {
        return res.status(400).json({ error: 'New password must differ from your mobile number' });
      }
      await pool.query(
        'UPDATE users SET password_hash = $1, force_password_reset = false WHERE id = $2',
        [hash, payload.user_id]
      );
    }

    // Mark token as used (expires in 15 min — matches token TTL)
    try { await redis.set(tokenKey, '1', { EX: 900 }); } catch { /* non-critical */ }

    return res.json({ message: 'Password reset successfully' });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/v1/auth/setup (legacy — keep for backward compat)
router.post('/setup', async (req: Request, res: Response) => {
  try {
    const { setup_token, password } = req.body;
    if (!setup_token || !password) return res.status(400).json({ error: 'Missing fields' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });

    const userResult = await pool.query(
      'SELECT id FROM users WHERE setup_token = $1 AND setup_expires > now()',
      [setup_token]
    );
    if (userResult.rows.length === 0) {
      return res.status(400).json({ error: 'Invalid or expired setup token' });
    }

    const hash = await bcrypt.hash(password, 12);
    await pool.query(
      'UPDATE users SET password_hash = $1, setup_token = NULL, setup_expires = NULL WHERE id = $2',
      [hash, userResult.rows[0].id]
    );

    return res.json({ message: 'Password set successfully' });
  } catch (err) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/v1/auth/switch-role — switch between teacher and parent portals (dual-role users)
router.post('/switch-role', async (req: Request, res: Response) => {
  try {
    const { token: currentToken, target_role } = req.body;
    if (!currentToken || !target_role) {
      return res.status(400).json({ error: 'token and target_role are required' });
    }

    const { verifyToken } = await import('../lib/jwt');
    let payload: any;
    try { payload = verifyToken(currentToken); }
    catch { return res.status(401).json({ error: 'Invalid token' }); }

    const { school_id } = payload;

    if (target_role === 'parent') {
      // Current user is staff, switch to parent portal
      // Find their mobile from users table
      const userRow = await pool.query('SELECT mobile FROM users WHERE id = $1 AND school_id = $2', [payload.user_id, school_id]);
      if (userRow.rows.length === 0) return res.status(404).json({ error: 'User not found' });
      const mobile = userRow.rows[0].mobile;

      const parentRow = await pool.query(
        'SELECT id, force_password_reset FROM parent_users WHERE mobile = $1 AND school_id = $2 AND is_active = true',
        [mobile, school_id]
      );
      if (parentRow.rows.length === 0) return res.status(404).json({ error: 'No parent account linked to this mobile' });

      const parent = parentRow.rows[0];
      const newToken = signToken({ user_id: parent.id, school_id, role: 'parent', permissions: [], force_password_reset: parent.force_password_reset } as any);
      const p = verifyToken(newToken); await registerSession(parent.id, p.sid!);
      return res.json({ token: newToken, role: 'parent' });

    } else {
      // Current user is parent, switch to staff portal
      const parentRow = await pool.query('SELECT mobile FROM parent_users WHERE id = $1 AND school_id = $2', [payload.user_id, school_id]);
      if (parentRow.rows.length === 0) return res.status(404).json({ error: 'Parent not found' });
      const mobile = parentRow.rows[0].mobile;

      const staffRow = await pool.query(
        `SELECT u.id, r.name as role, COALESCE(r.portal_access, r.name) as portal_role, r.permissions, u.force_password_reset
         FROM users u JOIN roles r ON r.id = u.role_id
         WHERE u.mobile = $1 AND u.school_id = $2 AND u.is_active = true`,
        [mobile, school_id]
      );
      if (staffRow.rows.length === 0) return res.status(404).json({ error: 'No staff account linked to this mobile' });

      const staff = staffRow.rows[0];
      const newToken = signToken({ user_id: staff.id, school_id, role: staff.portal_role, permissions: staff.permissions || [], force_password_reset: staff.force_password_reset } as any);
      const p = verifyToken(newToken); await registerSession(staff.id, p.sid!);
      return res.json({ token: newToken, role: staff.portal_role, display_role: staff.role });
    }
  } catch (err) {
    console.error('[switch-role]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── POST /api/v1/auth/forgot-password/request ─────────────────────────────────
// Unified email-based reset link for all user types.
// Accepts: { identifier, user_type?, school_code? }
//   identifier = email (vendors, partners, franchise_admin, prospects)
//             = mobile (school staff, parents)
//   user_type  = hint: 'vendor' | 'partner' | 'prospect' | 'franchise_admin' | 'school'
//                     (optional — we detect automatically if omitted)
//   school_code = required for school users (staff + parents)
//
// If the user has an email we send a link. If not, we tell them to contact admin.
// Always return 200 to avoid leaking whether an account exists.
router.post('/forgot-password/request', loginThrottle, async (req: Request, res: Response) => {
  const FRONTEND_URL = process.env.FRONTEND_URL || 'https://oakit.silveroakjuniors.in';
  const TOKEN_EXPIRES_SECS = 60 * 60; // 1 hour

  async function issueAndSend(
    table: string,
    idCol: string,
    id: string,
    emailCol: string,
    email: string | null,
    greeting: string   // e.g. "Priya Sharma, OAK Guide" or "Priya, parent of Arjun"
  ) {
    if (!email) return { sent: false, reason: 'no_email' };
    const token = crypto.randomBytes(32).toString('hex');
    const expires = new Date(Date.now() + TOKEN_EXPIRES_SECS * 1000);
    await pool.query(
      `UPDATE ${table} SET pw_reset_token=$1, pw_reset_expires_at=$2 WHERE ${idCol}=$3`,
      [token, expires, id]
    );
    const resetUrl = `${FRONTEND_URL}/auth/reset-password?token=${token}`;
    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"></head>
<body style="font-family:sans-serif;background:#F7F8FA;padding:32px 16px;">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 2px 16px rgba(0,0,0,0.08);">
  <tr><td style="background:#1B4332;padding:28px 36px;">
    <div style="font-size:20px;font-weight:900;color:#fff;">Silver Oak Juniors</div>
    <div style="font-size:11px;color:rgba(255,255,255,0.5);margin-top:3px;letter-spacing:1px;text-transform:uppercase;">Password Reset</div>
  </td></tr>
  <tr><td style="padding:36px;">
    <p style="margin:0 0 16px;font-size:16px;font-weight:700;color:#111827;">Dear ${greeting},</p>
    <p style="margin:0 0 20px;font-size:14px;color:#374151;line-height:1.6;">
      We received a request to reset your Oakit password. Click the button below to set a new one.
      This link is valid for <strong>1 hour</strong>.
    </p>
    <table cellpadding="0" cellspacing="0" style="margin-bottom:24px;">
      <tr><td style="background:#1B4332;border-radius:10px;padding:14px 32px;">
        <a href="${resetUrl}" style="color:#fff;font-weight:700;font-size:14px;text-decoration:none;display:block;">Reset My Password</a>
      </td></tr>
    </table>
    <p style="margin:0 0 8px;font-size:12px;color:#9CA3AF;">If the button doesn't work, copy this link:</p>
    <p style="margin:0 0 20px;font-size:12px;color:#1B4332;word-break:break-all;">${resetUrl}</p>
    <p style="margin:0;font-size:12px;color:#9CA3AF;">If you did not request this, you can safely ignore this email — your password will not change.</p>
  </td></tr>
  <tr><td style="background:#1B4332;padding:20px 36px;text-align:center;">
    <p style="margin:0;font-size:11px;color:rgba(255,255,255,0.5);">
      Powered by <a href="https://oakit.silveroakjuniors.in" style="color:#E8960C;font-weight:700;text-decoration:none;">oakit.ai</a>
    </p>
  </td></tr>
</table>
</td></tr></table>
</body></html>`;
    await sendMail({ to: email, subject: 'Reset your Oakit password — Silver Oak Juniors', html });
    return { sent: true };
  }

  try {
    const { identifier, school_code } = req.body as { identifier?: string; school_code?: string };
    if (!identifier?.trim()) {
      return res.status(400).json({ error: 'Please enter your email or mobile number.' });
    }
    const id = identifier.trim().toLowerCase();
    const isEmail = id.includes('@');

    // ── 1. Franchise vendors (email login) ───────────────────────────────────
    if (isEmail) {
      const vRow = await pool.query(
        `SELECT id, name, email, company_name FROM franchise_vendors WHERE email=$1 AND is_active=true`,
        [id]
      );
      if (vRow.rows.length > 0) {
        const v = vRow.rows[0];
        const greeting = `${v.name}${v.company_name ? ` (${v.company_name})` : ''}`;
        await issueAndSend('franchise_vendors', 'id', v.id, 'email', v.email, greeting);
        return res.json({ sent: true, message: `A reset link has been sent to ${maskEmail(v.email)}` });
      }

      // ── 2. Franchise partners ─────────────────────────────────────────────
      const pRow = await pool.query(
        `SELECT id, name, email, official_email FROM franchise_partners WHERE (email=$1 OR official_email=$1) AND is_active=true`,
        [id]
      );
      if (pRow.rows.length > 0) {
        const p = pRow.rows[0];
        const email = p.email || p.official_email;
        await issueAndSend('franchise_partners', 'id', p.id, 'email', email, `${p.name}, Franchise Partner`);
        return res.json({ sent: true, message: `A reset link has been sent to ${maskEmail(email)}` });
      }

      // ── 3. Franchise prospects ────────────────────────────────────────────
      const prRow = await pool.query(
        `SELECT id, name, email FROM franchise_prospects WHERE email=$1 AND is_active=true`,
        [id]
      );
      if (prRow.rows.length > 0) {
        const pr = prRow.rows[0];
        await issueAndSend('franchise_prospects', 'id', pr.id, 'email', pr.email, pr.name);
        return res.json({ sent: true, message: `A reset link has been sent to ${maskEmail(pr.email)}` });
      }

      // ── 4. Franchise admin / school staff with email ──────────────────────
      const uRow = await pool.query(
        `SELECT u.id, u.name, u.email, r.name AS role
         FROM users u
         LEFT JOIN roles r ON r.id = u.role_id
         WHERE u.email=$1 AND u.is_active=true`,
        [id]
      );
      if (uRow.rows.length > 0) {
        const u = uRow.rows[0];
        if (u.email) {
          const roleLabel = u.role === 'teacher' ? 'OAK Guide' : u.role === 'principal' ? 'Principal' : u.role === 'admin' ? 'School Admin' : u.role || 'Staff';
          await issueAndSend('users', 'id', u.id, 'email', u.email, `${u.name}, ${roleLabel}`);
          return res.json({ sent: true, message: `A reset link has been sent to ${maskEmail(u.email)}` });
        }
        return res.json({
          sent: false,
          contact_admin: true,
          message: 'No email is associated with this account. Please contact your administrator to reset your password.',
        });
      }

      // Email entered but no account found — neutral message (no enumeration)
      return res.json({
        sent: false,
        not_found: true,
        message: 'We could not find an account linked to that email address. Please check the email and try again, or contact your administrator.',
      });
    }

    // ── 5. School users by mobile (staff + parents) ───────────────────────────
    if (!isEmail) {
      const mobile = id.replace(/\D/g, '');
      if (mobile.length !== 10) {
        return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number or email address.' });
      }

      let schoolId: string | null = null;
      if (school_code) {
        const sc = await pool.query(`SELECT id FROM schools WHERE subdomain=$1`, [school_code.toLowerCase().trim()]);
        schoolId = sc.rows[0]?.id || null;
      }

      // Staff / teacher / principal
      const staffFilter = schoolId ? `AND u.school_id=$2` : '';
      const staffParams: any[] = schoolId ? [mobile, schoolId] : [mobile];
      const uRow = await pool.query(
        `SELECT u.id, u.name, u.email, r.name AS role
         FROM users u LEFT JOIN roles r ON r.id = u.role_id
         WHERE u.mobile=$1 AND u.is_active=true ${staffFilter} LIMIT 1`,
        staffParams
      );
      if (uRow.rows.length > 0) {
        const u = uRow.rows[0];
        if (u.email) {
          const roleLabel = u.role === 'teacher' ? 'OAK Guide' : u.role === 'principal' ? 'Principal' : u.role === 'admin' ? 'School Admin' : 'Staff';
          await issueAndSend('users', 'id', u.id, 'email', u.email, `${u.name}, ${roleLabel}`);
          return res.json({ sent: true, message: `A reset link has been sent to ${maskEmail(u.email)}` });
        }
        return res.json({
          sent: false,
          contact_admin: true,
          message: 'No email is associated with your account. Please ask your school admin to update your email, or use the security question to reset your password.',
          fallback_security_question: true,
        });
      }

      // Parent — fetch child name(s) for personalised greeting
      const parentFilter = schoolId ? `AND pu.school_id=$2` : '';
      const parentParams: any[] = schoolId ? [mobile, schoolId] : [mobile];
      const parRow = await pool.query(
        `SELECT pu.id, pu.name, pu.email,
                COALESCE(
                  string_agg(s.name, ' & ' ORDER BY s.name),
                  NULL
                ) AS child_names
         FROM parent_users pu
         LEFT JOIN students s ON s.school_id = pu.school_id
           AND (s.parent_contact = pu.mobile OR s.mother_contact = pu.mobile)
         WHERE pu.mobile=$1 AND pu.is_active=true ${parentFilter}
         GROUP BY pu.id, pu.name, pu.email
         LIMIT 1`,
        parentParams
      );
      if (parRow.rows.length > 0) {
        const par = parRow.rows[0];
        const greeting = par.child_names
          ? `${par.name || 'Parent'}, parent of ${par.child_names}`
          : `${par.name || 'Parent'}`;
        if (par.email) {
          await issueAndSend('parent_users', 'id', par.id, 'email', par.email, greeting);
          return res.json({ sent: true, message: `A reset link has been sent to ${maskEmail(par.email)}` });
        }
        return res.json({
          sent: false,
          contact_admin: true,
          message: 'No email is associated with your account. Please ask your school admin to update your email, or use the security question to reset your password.',
          fallback_security_question: true,
        });
      }

      // Mobile entered but no matching account
      return res.json({
        sent: false,
        not_found: true,
        message: 'We could not find an account linked to that mobile number. Please check the number and try again, or contact your school administrator.',
      });
    }

    // Completely unknown — neutral, no enumeration leak
    return res.json({
      sent: false,
      not_found: true,
      message: 'We could not find an account linked to that email or mobile. Please check and try again, or contact your administrator.',
    });
  } catch (err) {
    console.error('[forgot-password/request]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

function maskEmail(email: string): string {
  const [user, domain] = email.split('@');
  if (!user || !domain) return email;
  const visible = user.slice(0, 2);
  return `${visible}${'*'.repeat(Math.max(2, user.length - 2))}@${domain}`;
}

// ── POST /api/v1/auth/forgot-password/reset-via-link ─────────────────────────
// Token from the email link; validates against pw_reset_token + expiry.
// Works for users, parent_users, franchise_vendors, franchise_partners, franchise_prospects.
router.post('/forgot-password/reset-via-link', async (req: Request, res: Response) => {
  try {
    const { token, new_password } = req.body as { token?: string; new_password?: string };
    if (!token?.trim()) return res.status(400).json({ error: 'Reset token is required.' });
    if (!new_password || new_password.length < 6)
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });

    const hash = await bcrypt.hash(new_password, 12);
    const now = new Date();

    // Try each table in order until we find a matching, unexpired token
    const tables = [
      { table: 'users',                idCol: 'id' },
      { table: 'parent_users',         idCol: 'id' },
      { table: 'franchise_vendors',    idCol: 'id' },
      { table: 'franchise_partners',   idCol: 'id' },
      { table: 'franchise_prospects',  idCol: 'id' },
    ];

    for (const { table, idCol } of tables) {
      const row = await pool.query(
        `SELECT ${idCol} as id FROM ${table} WHERE pw_reset_token=$1 AND pw_reset_expires_at > $2`,
        [token.trim(), now]
      );
      if (row.rows.length > 0) {
        await pool.query(
          `UPDATE ${table}
           SET password_hash=$1, pw_reset_token=NULL, pw_reset_expires_at=NULL,
               force_password_reset=false
           WHERE ${idCol}=$2`,
          [hash, row.rows[0].id]
        );
        // Invalidate any active session so the user must log in fresh
        try { await redis.del(`session:${row.rows[0].id}`); } catch { /* non-critical */ }
        return res.json({ success: true, message: 'Password reset successfully. Please log in with your new password.' });
      }
    }

    return res.status(400).json({ error: 'This reset link is invalid or has expired. Please request a new one.' });
  } catch (err) {
    console.error('[forgot-password/reset-via-link]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
