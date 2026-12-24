'use client';
import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { API_BASE, apiPatch, apiGet } from '@/lib/api';
import { getToken } from '@/lib/auth';
import OakitLogo from '@/components/OakitLogo';
import { Mail, ArrowRight, CheckCircle2 } from 'lucide-react';

function UpdateEmailInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const token = getToken() || '';
  const [fatherEmail, setFatherEmail] = useState('');
  const [motherEmail, setMotherEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  // Pre-fill if already set
  useEffect(() => {
    apiGet<{ email?: string; father_email?: string; mother_email?: string }>('/api/v1/parent/profile', token)
      .then(p => {
        if (p.father_email) setFatherEmail(p.father_email);
        if (p.mother_email) setMotherEmail(p.mother_email);
        if (!p.father_email && p.email) setFatherEmail(p.email); // map legacy email to father
      }).catch(() => {});
  }, []);

  function validate(e: string) {
    return !e || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
  }

  async function save() {
    const f = fatherEmail.trim().toLowerCase();
    const m = motherEmail.trim().toLowerCase();
    if (!f && !m) { setError("Add at least one email address (father's or mother's)"); return; }
    if (!validate(f) || !validate(m)) { setError('One of the email addresses looks invalid'); return; }

    setSaving(true); setError('');
    try {
      await apiPatch('/api/v1/parent/settings/email', {
        email: f || m,       // primary email = first one provided
        father_email: f || undefined,
        mother_email: m || undefined,
      }, token);
      setSaved(true);
      setTimeout(() => router.replace('/parent'), 1500);
    } catch (e: any) { setError(e?.message || 'Failed to save'); }
    finally { setSaving(false); }
  }

  function skip() {
    sessionStorage.setItem('email_gate_skipped', '1');
    router.replace('/parent');
  }

  if (saved) return (
    <div className='min-h-screen bg-gray-50 flex items-center justify-center p-4'>
      <div className='text-center'>
        <CheckCircle2 size={48} className='text-primary mx-auto mb-3'/>
        <p className='text-lg font-bold text-gray-900'>Email saved!</p>
        <p className='text-sm text-gray-400 mt-1'>You'll receive class updates at this address.</p>
      </div>
    </div>
  );

  return (
    <div className='min-h-screen bg-gray-50 flex items-center justify-center p-4'>
      <div className='bg-white rounded-2xl shadow-lg w-full max-w-sm p-8'>
        <div className='flex justify-center mb-5'><OakitLogo size='md' variant='dark' /></div>
        <div className='flex flex-col items-center mb-6'>
          <div className='w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center mb-3'>
            <Mail size={22} className='text-primary'/>
          </div>
          <h1 className='text-lg font-bold text-gray-900 text-center'>Add email address</h1>
          <p className='text-sm text-gray-500 text-center mt-1.5 leading-relaxed'>
            We send daily class updates and absence notices here.
            Add both parents' emails to make sure neither misses out.
          </p>
        </div>

        {error && <p className='text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2 mb-3'>{error}</p>}

        <div className='space-y-3'>
          <div>
            <label className='text-xs font-medium text-gray-600 block mb-1'>Father's Email</label>
            <input type='email' value={fatherEmail} onChange={e => setFatherEmail(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && save()}
              className='w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-primary/40'
              placeholder='father@example.com'/>
          </div>
          <div>
            <label className='text-xs font-medium text-gray-600 block mb-1'>Mother's Email</label>
            <input type='email' value={motherEmail} onChange={e => setMotherEmail(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && save()}
              className='w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-primary/40'
              placeholder='mother@example.com'/>
          </div>
          <p className='text-[10px] text-gray-400'>You can add one or both. Emails are sent to both when both are saved.</p>

          <button onClick={save} disabled={saving}
            className='w-full py-3 rounded-xl bg-primary text-white text-sm font-bold disabled:opacity-50 flex items-center justify-center gap-2'>
            {saving ? 'Saving...' : (<><span>Save and Continue</span><ArrowRight size={15}/></>)}
          </button>
          <button onClick={skip}
            className='w-full py-2.5 rounded-xl text-xs text-gray-400 hover:text-gray-600 transition-colors'>
            Skip for now
          </button>
        </div>
      </div>
    </div>
  );
}

export default function UpdateEmailPage() {
  return <Suspense><UpdateEmailInner /></Suspense>;
}
