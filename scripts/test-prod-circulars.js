const PROD = 'https://oakit-api-gateway.onrender.com';

async function main() {
  const lr = await fetch(`${PROD}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ school_code: 'soj', mobile: '1111111111', password: 'aaaaaa' }),
  });
  const login = await lr.json();
  if (!login.token) { console.error('login failed'); return; }
  const H = { Authorization: `Bearer ${login.token}`, 'Content-Type': 'application/json' };

  const rr = await fetch(`${PROD}/api/v1/admin/communication/recipients`, { headers: H });
  const dir = await rr.json();
  const secId = dir.classes[0].section_id;
  console.log('target section:', dir.classes[0].display);

  // Create a circular on PROD
  const cr = await fetch(`${PROD}/api/v1/admin/communication/circulars`, {
    method: 'POST', headers: H,
    body: JSON.stringify({
      title: 'Prod test circular — teachers visibility',
      body_html: '<p>Test to verify teachers can see circulars.</p>',
      audience_classes: [secId],
      also_email: false,
    }),
  });
  const created = await cr.json();
  console.log('CREATE status:', cr.status);
  console.log('response:', JSON.stringify(created).slice(0, 300));
}

main().catch(e => { console.error('FATAL', e.message); process.exit(1); });
