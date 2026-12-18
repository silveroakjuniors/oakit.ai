// Reuse the school's Google Drive service account for the franchise module:
// 1. Copy google_drive_auth from school_settings (sojs) to franchises.drive_auth
// 2. Create a "SilverOakFranchise" root folder
// 3. Create per-project folder named SilverOakFranchise_<official email>
require('dotenv').config({ path: require('path').join(__dirname, '../apps/api-gateway/.env') });
const { Client } = require('pg');
const axios = require('axios');

async function getAccessToken(auth) {
  const { JWT } = require(require('path').join(__dirname, '../node_modules/google-auth-library'));
  const jwtClient = new JWT({
    key: auth.private_key.replace(/\\n/g, '\n'),
    email: auth.client_email,
    scopes: ['https://www.googleapis.com/auth/drive'],
  });
  const { access_token } = await jwtClient.authorize();
  return access_token;
}

async function findOrCreateFolder(accessToken, name, parentId) {
  const q = encodeURIComponent(`name = '${name.replace(/'/g, "\\'")}' and mimeType = 'application/vnd.google-apps.folder' and '${parentId}' in parents and trashed = false`);
  const list = await axios.get(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${accessToken}` } });
  if (list.data.files?.length > 0) return list.data.files[0].id;
  const created = await axios.post('https://www.googleapis.com/drive/v3/files',
    { name, mimeType: 'application/vnd.google-apps.folder', parents: [parentId] },
    { headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' } });
  return created.data.id;
}

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();

  // 1. School's Drive config (reusing Silver Oak Juniors' service account)
  const school = await c.query(
    `SELECT ss.google_drive_auth, ss.google_drive_folder_id, s.name
     FROM school_settings ss JOIN schools s ON s.id = ss.school_id
     WHERE s.subdomain = 'sojs' AND ss.google_drive_auth IS NOT NULL
     LIMIT 1`);
  if (school.rows.length === 0) {
    console.error('No google_drive_auth found for school sojs. Configure it in admin settings first.');
    process.exit(1);
  }
  const auth = typeof school.rows[0].google_drive_auth === 'string'
    ? JSON.parse(school.rows[0].google_drive_auth)
    : school.rows[0].google_drive_auth;
  console.log('Reusing service account:', auth.client_email);

  const accessToken = await getAccessToken(auth);

  // 2. Root folder for all franchise docs — created under the school's shared folder
  const schoolFolderId = school.rows[0].google_drive_folder_id;
  if (!schoolFolderId) {
    console.error('School has no google_drive_folder_id set. Set it in admin settings first.');
    process.exit(1);
  }
  const rootId = await findOrCreateFolder(accessToken, 'SilverOakFranchise', schoolFolderId);
  console.log('Root folder SilverOakFranchise:', rootId);

  // 3. Save to the franchise
  const franchise = await c.query(`SELECT id, name FROM franchises ORDER BY created_at LIMIT 1`);
  const f = franchise.rows[0];
  await c.query(
    `UPDATE franchises SET drive_folder_id = $1, drive_auth = $2 WHERE id = $3`,
    [rootId, JSON.stringify(auth), f.id]);
  console.log(`Franchise "${f.name}" Drive configured. Root: ${rootId}`);

  // 4. Create the project folder for each existing project, named by official email
  const projects = await c.query(
    `SELECT fp.id, fp.name, fp.drive_folder_id,
            fpo.official_email, fpo.email, fpo.name AS partner_name
     FROM franchise_projects fp
     LEFT JOIN franchise_partners fpo ON fpo.id = fp.franchise_partner_id
     WHERE fp.deleted_at IS NULL`);
  for (const p of projects.rows) {
    const slug = (p.official_email || p.email || p.name || 'project')
      .replace(/@.*$/, '').replace(/[^a-zA-Z0-9_-]/g, '_');
    const folderName = `SilverOakFranchise_${slug}`;
    const folderId = await findOrCreateFolder(accessToken, folderName, rootId);
    await c.query(`UPDATE franchise_projects SET drive_folder_id = $1 WHERE id = $2`, [folderId, p.id]);
    console.log(`Project "${p.name}" folder: ${folderName} (${folderId})`);
  }

  await c.end();
  console.log('DONE');
})().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
