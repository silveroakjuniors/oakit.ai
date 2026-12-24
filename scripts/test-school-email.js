// Quick test: send one email via the school's configured mailbox
require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');
const nodemailer = require('nodemailer');
const crypto = require('crypto');

function decrypt(encrypted) {
  const [ivHex, data] = encrypted.split(':');
  if (!ivHex || !data) return '';
  const key = Buffer.from((process.env.CREDENTIAL_ENCRYPTION_KEY || '').trim(), 'hex');
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, Buffer.from(ivHex, 'hex'));
  return decipher.update(data, 'hex', 'utf8') + decipher.final('utf8');
}

const toEmail = process.argv[2] || process.env.SCHOOL_SMTP_USER;
console.log('Sending test to:', toEmail);

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  const r = await c.query(`
    SELECT s.name AS school_name,
           ss.notification_email, ss.notification_smtp_host, ss.notification_smtp_port,
           ss.notification_smtp_secure, ss.notification_smtp_user, ss.notification_smtp_pass
    FROM schools s JOIN school_settings ss ON ss.school_id = s.id
    WHERE s.subdomain = 'soj'`);
  await c.end();

  const row = r.rows[0];
  if (!row?.notification_smtp_pass) { console.error('No email config found for soj'); process.exit(1); }

  const pass = decrypt(row.notification_smtp_pass);
  const t = nodemailer.createTransport({
    host: row.notification_smtp_host, port: row.notification_smtp_port,
    secure: row.notification_smtp_secure,
    auth: { user: row.notification_smtp_user, pass },
    tls: { rejectUnauthorized: false },
  });

  const info = await t.sendMail({
    from: `"${row.school_name}" <${row.notification_email}>`,
    to: row.notification_email,
    bcc: [toEmail],
    subject: `${row.school_name} — email system test`,
    html: `<div style="font-family:Arial,sans-serif;padding:24px;background:#F7F8FA">
      <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.07)">
        <div style="background:#1B4332;padding:20px 28px"><h2 style="margin:0;color:#fff;font-size:18px">${row.school_name}</h2><p style="margin:4px 0 0;color:rgba(255,255,255,.5);font-size:11px;text-transform:uppercase;letter-spacing:1px">Class Update</p></div>
        <div style="padding:28px">
          <h3 style="margin:0 0 8px;color:#1B4332">Email notifications are configured</h3>
          <p style="margin:0;font-size:14px;color:#374151">Parents and teachers will receive class updates, absence notices and announcements from this mailbox.</p>
        </div>
      </div>
    </div>`,
  });
  console.log('SENT OK:', info.messageId);
})().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
