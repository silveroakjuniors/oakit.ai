// Test SMTP email sending
// Usage: node scripts/test-email.js recipient@example.com
require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const nodemailer = require('nodemailer');

const to = process.argv[2] || process.env.SMTP_USER; // default: send to self

console.log('SMTP config:');
console.log('  HOST:', process.env.SMTP_HOST || '(not set)');
console.log('  PORT:', process.env.SMTP_PORT || '(not set)');
console.log('  USER:', process.env.SMTP_USER || '(not set)');
console.log('  PASS:', process.env.SMTP_PASS ? '***set***' : '(NOT SET)');
console.log('  Sending test email to:', to);
console.log('');

if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
  console.error('SMTP NOT CONFIGURED. Set SMTP_HOST, SMTP_USER, SMTP_PASS in apps/api-gateway/.env');
  process.exit(1);
}

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: parseInt(process.env.SMTP_PORT || '465', 10),
  secure: process.env.SMTP_SECURE === 'true',
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  tls: { rejectUnauthorized: false },
});

(async () => {
  try {
    const info = await transporter.sendMail({
      from: `"${process.env.SMTP_FROM_NAME || 'Silver Oak Juniors'}" <${process.env.FRANCHISE_EMAIL || process.env.SMTP_USER}>`,
      to,
      subject: 'Silver Oak Juniors - Email Test',
      html: `
        <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;border:1px solid #eee;border-radius:12px;overflow:hidden">
          <div style="background:#1B4332;padding:20px 24px">
            <h2 style="color:#fff;margin:0">Silver Oak Juniors</h2>
          </div>
          <div style="padding:24px">
            <p>This is a test email from the Oakit franchise module.</p>
            <p>If you received this, SMTP is configured correctly. Partner and vendor invite emails will now send automatically.</p>
          </div>
        </div>`,
    });
    console.log('SENT OK - message id:', info.messageId);
    console.log('Accepted by server for:', info.accepted && info.accepted.join(', '));
  } catch (err) {
    console.error('FAILED:', err.message);
    if (err.code) console.error('Code:', err.code);
    if (/auth/i.test(err.message)) console.error('This is an authentication error - check the mailbox password in SMTP_PASS');
    process.exit(1);
  }
})();
