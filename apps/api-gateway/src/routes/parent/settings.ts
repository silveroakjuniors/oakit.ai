import { Router, Request, Response } from 'express';
import { pool } from '../../lib/db';
import { jwtVerify, forceResetGuard, schoolScope, roleGuard } from '../../middleware/auth';

const router = Router();
router.use(jwtVerify, forceResetGuard, schoolScope, roleGuard('parent'));

// GET / — return settings for authenticated parent
router.get('/', async (req: Request, res: Response) => {
  try {
    const { user_id } = req.user!;
    const result = await pool.query('SELECT notification_prefs, calendar_sync, assistant_reminders, translation_settings FROM parent_settings WHERE parent_id = $1', [user_id]);
    if (result.rows.length === 0) {
      return res.json({ notification_prefs: {}, calendar_sync: false, assistant_reminders: false, translation_settings: {} });
    }
    return res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT / — upsert settings for authenticated parent
router.put('/', async (req: Request, res: Response) => {
  try {
    const { user_id } = req.user!;
    const { notification_prefs, calendar_sync, assistant_reminders, translation_settings } = req.body;
    const result = await pool.query(
      `INSERT INTO parent_settings (parent_id, notification_prefs, calendar_sync, assistant_reminders, translation_settings)
       VALUES ($1, $2::jsonb, $3, $4, $5::jsonb)
       ON CONFLICT (parent_id) DO UPDATE SET
         notification_prefs = COALESCE($2::jsonb, parent_settings.notification_prefs),
         calendar_sync = COALESCE($3, parent_settings.calendar_sync),
         assistant_reminders = COALESCE($4, parent_settings.assistant_reminders),
         translation_settings = COALESCE($5::jsonb, parent_settings.translation_settings),
         updated_at = now()
       RETURNING notification_prefs, calendar_sync, assistant_reminders, translation_settings`,
      [user_id, notification_prefs || null, calendar_sync ?? null, assistant_reminders ?? null, translation_settings || null]
    );
    return res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /email — save parent email address(es)
router.patch('/email', async (req: Request, res: Response) => {
  try {
    const { user_id, school_id } = req.user!;
    const { email, father_email, mother_email } = req.body;

    // At least one email must be provided
    const primary = (email || father_email || mother_email || '').trim().toLowerCase();
    if (!primary) return res.status(400).json({ error: 'At least one email address is required' });

    // Validate all provided
    const validate = (e?: string) => !e || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
    if (!validate(email) || !validate(father_email) || !validate(mother_email)) {
      return res.status(400).json({ error: 'One or more email addresses are invalid' });
    }

    await pool.query(
      `UPDATE parent_users
       SET email          = COALESCE($1, email),
           father_email   = COALESCE($2, father_email),
           mother_email   = COALESCE($3, mother_email),
           email_notifications_enabled = true
       WHERE id = $4 AND school_id = $5`,
      [
        email?.trim().toLowerCase() || null,
        father_email?.trim().toLowerCase() || null,
        mother_email?.trim().toLowerCase() || null,
        user_id, school_id,
      ]
    );
    return res.json({ success: true, email: email || father_email || mother_email });
  } catch (err) {
    console.error('[parent/settings/email]', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
