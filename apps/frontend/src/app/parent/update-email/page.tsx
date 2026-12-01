'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { API_BASE, apiPatch } from '@/lib/api';
import { getToken } from '@/lib/auth';
import OakitLogo from '@/components/OakitLogo';
import { Mail, ArrowRight } from 'lucide-react';

export default function UpdateEmailPage() {
  const router = useRouter();
  const token = getToken() || '';
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    const val = email.trim().toLowerCase();
    if (!val || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
      setError('Enter a valid email address');
      return;
    }
    setSaving(true); setError('');
    try {
      await apiPatch('/api/v1/parent/settings/email', { email: val }, token);
      router.replace('/parent');
    } catch (e: any) { setError(e?.message || 'Failed to save'); }
    finally { setSaving(false); }
  }

  function skip() { sessionStorage.setItem('email_gate_skipped', '1'); router.replace('/parent'); }

  return (
    <div className='min-h-screen bg-gray-50 flex items-center justify-center p-4'>
      <div className='bg-white rounded-2xl shadow-lg w-full max-w-sm p-8'>
        <div className='flex justify-center mb-6'><OakitLogo size='md' variant='dark' /></div>
        <div className='flex flex-col items-center mb-6'>
          <div className='w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center mb-3'>
            <Mail size={22} className='text-primary'/>
          </div>
          <h1 className='text-lg font-bold text-gray-900 text-center'>Add your email address</h1>
          <p className='text-sm text-gray-500 text-center mt-1.5 leading-relaxed'>
            We'll send you your child's daily class updates and absence notices directly to your inbox.
          </p>
        </div>

        {error && <p className='text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2 mb-3'>{error}</p>}

        <div className='space-y-3'>
          <div>
            <label className='text-xs font-medium text-gray-600 block mb-1'>Email Address</label>
            <input
              type='email' value={email}
              onChange={e => setEmail(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && save()}
              className='w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-primary/40'
              placeholder='parent@example.com'
              autoFocus
            />
          </div>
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
