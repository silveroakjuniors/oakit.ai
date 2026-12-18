'use client';
import { useState, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { API_BASE } from '@/lib/api';
import OakitLogo from '@/components/OakitLogo';
import PasswordInput from '@/components/ui/PasswordInput';
import { CheckCircle2 } from 'lucide-react';

function AcceptInviteInner() {
  const sp = useSearchParams();
  const token = sp.get('token') || '';
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function submit() {
    if (password.length < 8) { setError('Password must be at least 8 characters'); return; }
    if (password !== confirm) { setError('Passwords do not match'); return; }
    setLoading(true); setError('');
    try {
      const r = await fetch(`${API_BASE}/api/v1/franchise/partners/accept-invite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password })
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setDone(true);
      setTimeout(() => router.push('/partner/login'), 2000);
    } catch (e: any) { setError(e.message || 'Failed'); }
    finally { setLoading(false); }
  }

  if (!token) return <div className='min-h-screen flex items-center justify-center'><p className='text-sm text-gray-400'>Invalid invite link.</p></div>;

  return (
    <div className='min-h-screen bg-gray-50 flex items-center justify-center p-4'>
      <div className='bg-white rounded-2xl shadow-lg w-full max-w-sm p-8'>
        <div className='text-center mb-6'>
          <div className='flex justify-center mb-3'><OakitLogo size='md' variant='dark' /></div>
          <h1 className='text-xl font-bold text-gray-900'>Welcome to Silver Oak</h1>
          <p className='text-xs text-gray-400 mt-1'>Set your password to activate your account</p>
        </div>
        {done ? (
          <div className='text-center'>
            <div className='w-14 h-14 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-3'>
              <CheckCircle2 size={28} className='text-green-600' />
            </div>
            <p className='text-sm font-semibold text-green-700 bg-green-50 rounded-xl p-3'>Account activated! Redirecting to login...</p>
          </div>
        ) : (
          <div className='space-y-4'>
            {error && <p className='text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2'>{error}</p>}
            <div>
              <label className='text-xs font-medium text-gray-600 block mb-1'>Password</label>
              <PasswordInput
                value={password}
                onChange={e => setPassword(e.target.value)}
                inputClassName="py-2.5 rounded-xl border-gray-200 focus:border-primary/40"
                placeholder='Minimum 8 characters'
              />
            </div>
            <div>
              <label className='text-xs font-medium text-gray-600 block mb-1'>Confirm Password</label>
              <PasswordInput
                value={confirm}
                onChange={e => setConfirm(e.target.value)}
                onKeyDown={(e: React.KeyboardEvent) => e.key === 'Enter' && submit()}
                inputClassName="py-2.5 rounded-xl border-gray-200 focus:border-primary/40"
                placeholder='Repeat password'
              />
            </div>
            <button onClick={submit} disabled={loading} className='w-full py-3 rounded-xl bg-primary text-white text-sm font-bold disabled:opacity-50'>{loading ? 'Activating...' : 'Activate Account'}</button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AcceptInvitePage() {
  return <Suspense><AcceptInviteInner /></Suspense>;
}
