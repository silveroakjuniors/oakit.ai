'use client';
import { useState, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { API_BASE } from '@/lib/api';
import OakitLogo from '@/components/OakitLogo';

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
      const r = await fetch(`${API_BASE}/api/v1/franchise/vendors/accept-invite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Failed');
      setDone(true);
      setTimeout(() => router.push('/vendor/login'), 2500);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  if (!token) return (
    <div className="min-h-screen flex items-center justify-center">
      <p className="text-sm text-gray-400">Invalid invite link.</p>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-lg w-full max-w-sm p-8">
        <div className="text-center mb-6">
          <div className="flex justify-center mb-3"><OakitLogo size='md' variant='dark' /></div>
          <h1 className="text-xl font-bold text-gray-900">Activate Vendor Account</h1>
          <p className="text-xs text-gray-400 mt-1">Silver Oak Juniors — Vendor Portal</p>
        </div>

        {done ? (
          <div className="text-center bg-green-50 border border-green-100 rounded-xl p-4">
            <p className="text-sm font-semibold text-green-700">Account activated.</p>
            <p className="text-xs text-green-600 mt-1">Redirecting to login...</p>
          </div>
        ) : (
          <div className="space-y-4">
            {error && (
              <div className="bg-red-50 border border-red-100 rounded-xl px-3 py-2">
                <p className="text-xs text-red-600">{error}</p>
              </div>
            )}
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">New Password</label>
              <input
                type="password" value={password}
                onChange={e => setPassword(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-amber-400"
                placeholder="Minimum 8 characters"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Confirm Password</label>
              <input
                type="password" value={confirm}
                onChange={e => setConfirm(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && submit()}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-amber-400"
                placeholder="Repeat password"
              />
            </div>
            <button
              onClick={submit} disabled={loading}
              className="w-full py-3 rounded-xl text-white text-sm font-bold disabled:opacity-50"
              style={{ background: '#E8960C' }}
            >
              {loading ? 'Activating...' : 'Activate Account'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AcceptInvitePage() {
  return <Suspense><AcceptInviteInner /></Suspense>;
}
