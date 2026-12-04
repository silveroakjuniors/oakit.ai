// Seed a school's notification email config (encrypted password)
// Usage: node scripts/seed-school-email.js <school_code> <email> <password>
require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');
const crypto = require('crypto');

function encrypt(plaintext) {
  const key = Buffer.from((process.env.CREDENTIAL_ENCRYPTION_KEY || '').trim(), 'hex');
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  return iv.toString('hex') + ':' + (cipher.update(plaintext, 'utf8', 'hex') + cipher.final('hex'));
}

const [schoolCode, email, smtpUser, smtpPassword] = process.argv.slice(2);

(async () => {
  if (!schoolCode || !email || !smtpUser || !smtpPassword) {
    console.error('Usage: node scripts/seed-school-email.js <school_code> <from_email> <smtp_user> <smtp_password>');
    console.error('Example — same mailbox: node scripts/seed-school-email.js soj info@silveroakjuniors.in info@silveroakjuniors.in "Dhwani@4883"');
    console.error('Example — franchise sends for school: node scripts/seed-school-email.js soj info@silveroakjuniors.in franchise@silveroakjuniors.in "Dhwani@4883"');
    process.exit(1);
  }
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();

  const school = await c.query(`SELECT id, name FROM schools WHERE subdomain = $1`, [schoolCode]);
  if (!school.rows[0]) { console.error('School not found: ' + schoolCode); process.exit(1); }
  const schoolId = school.rows[0].id;

  await c.query(`INSERT INTO school_settings (school_id) VALUES ($1) ON CONFLICT (school_id) DO NOTHING`, [schoolId]);

  await c.query(
    `UPDATE school_settings SET
       notification_email = $2,
       notification_smtp_host = 'smtp.hostinger.com',
       notification_smtp_port = 465,
       notification_smtp_secure = true,
       notification_smtp_user = $3,
       notification_smtp_pass = $4,
       email_notifications_enabled = true
     WHERE school_id = $1`,
    [schoolId, email, smtpUser, encrypt(smtpPassword)]
  );
  console.log(`Email config saved for ${school.rows[0].name} (${schoolCode})`);
  console.log(`  From: ${email} | SMTP user: ${smtpUser}`);
  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
