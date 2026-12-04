const PROD = 'https://oakit-api-gateway.onrender.com';

async function tryTeacher(mobile, name) {
  const lr = await fetch(`${PROD}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ school_code: 'soj', mobile, password: 'aaaaaa' }),
  });
  const login = await lr.json();
  if (!login.token) { console.log(`${name}: login failed (${lr.status})`); return; }
  const cr = await fetch(`${PROD}/api/v1/circulars`, { headers: { Authorization: `Bearer ${login.token}` } });
  console.log(`${name}: circulars status ${cr.status}`);
  const list = await cr.json();
  console.log(`  sees ${Array.isArray(list) ? list.length : 'ERR'} circular(s)`,
    Array.isArray(list) && list[0] ? `— first: "${list[0].title}"` : '');
}

async function main() {
  await tryTeacher('9885415290', 'Mahalakshmi (class teacher Jr KG A)');
  await tryTeacher('9741185304', 'Sindhu B (assigned Jr KG A)');
}

main().catch(e => { console.error('FATAL', e.message); process.exit(1); });
