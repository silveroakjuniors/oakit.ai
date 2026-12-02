const { Pool } = require('pg');
require('dotenv').config({ path: './apps/api-gateway/.env' });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 3 });
const PROD = 'https://oakit-api-gateway.onrender.com';

async function main() {
  const SCHOOL = 'eea3411f-70e0-485b-a5cd-a7c29abfce10';

  // Priyanka's sections
  const r = await pool.query(
    `SELECT s.id, s.label, c.name FROM sections s JOIN classes c ON c.id = s.class_id
     WHERE s.class_teacher_id = (SELECT id FROM users WHERE mobile = '8884400892' AND school_id = $1)
        OR s.id IN (SELECT section_id FROM teacher_sections
                    WHERE teacher_id = (SELECT id FROM users WHERE mobile = '8884400892' AND school_id = $1))`,
    [SCHOOL]);
  console.log('Priyanka sections:', r.rows.map(x => `${x.name} ${x.label} (${x.id})`).join(', '));

  if (r.rows.length === 0) { console.log('no sections'); await pool.end(); return; }
  const target = r.rows[0];

  // Admin login
  const alr = await fetch(`${PROD}/api/v1/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ school_code: 'soj', mobile: '1111111111', password: 'aaaaaa' }),
  });
  const admin = (await alr.json());
  const H = { Authorization: `Bearer ${admin.token}`, 'Content-Type': 'application/json' };

  // Publish a circular for Priyanka's section
  const cr = await fetch(`${PROD}/api/v1/admin/communication/circulars`, {
    method: 'POST', headers: H,
    body: JSON.stringify({
      title: `Teacher visibility test — ${target.name} ${target.label}`,
      body_html: '<p>Testing teacher circular visibility.</p>',
      audience_classes: [target.id],
      also_email: false,
    }),
  });
  const created = await cr.json();
  console.log('created:', cr.status, created.title);

  // Priyanka login + view
  const plr = await fetch(`${PROD}/api/v1/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ school_code: 'soj', mobile: '8884400892', password: 'aaaaaa' }),
  });
  const priyanka = await plr.json();
  if (!priyanka.token) { console.log('Priyanka login failed:', plr.status); await pool.end(); return; }
  const cv = await fetch(`${PROD}/api/v1/circulars`, { headers: { Authorization: `Bearer ${priyanka.token}` } });
  const list = await cv.json();
  console.log('Priyanka sees:', Array.isArray(list) ? list.length : 'ERR', 'circular(s)');
  if (Array.isArray(list)) list.forEach(c => console.log('  -', c.title));

  await pool.end();
}

main().catch(e => { console.error('FATAL', e.message); process.exit(1); });
