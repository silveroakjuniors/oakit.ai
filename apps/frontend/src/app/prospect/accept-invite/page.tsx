'use client';
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { API_BASE } from '@/lib/api';
import { CheckCircle2, Eye, EyeOff, Lock } from 'lucide-react';

export default function ProspectAcceptInvite() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-gradient-to-br from-[#1B4332] to-[#0f2d20] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-white/30 border-t-white rounded-full animate-spin" />
      </div>
    }>
      <AcceptInviteForm />
    </Suspense>
  );
}

function AcceptInviteForm() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (password.length < 8) return setError('Password must be at least 8 characters');
    if (password !== confirm) return setError('Passwords do not match');
    if (!token) return setError('Invalid invite link');
    setLoading(true);
    try {
      const r = await fetch(`${API_BASE}/api/v1/franchise/prospects/accept-invite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Failed to activate account');
      setDone(true);
      setTimeout(() => router.push('/prospect/login'), 2500);
    } catch (err: any) { setError(err.message); } finally { setLoading(false); }
  }

  if (!token) return (
    <div className="min-h-screen bg-gradient-to-br from-[#1B4332] to-[#0f2d20] flex items-center justify-center px-4">
      <div className="bg-white rounded-3xl p-8 max-w-sm w-full text-center">
        <p className="text-gray-500 text-sm">Invalid or expired invite link. Please contact <a href="mailto:franchise@silveroakjuniors.in" className="text-[#1B4332] font-semibold">franchise@silveroakjuniors.in</a></p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#1B4332] via-[#2d6a4f] to-[#0f2d20] flex items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="w-14 h-14 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center mx-auto mb-4 overflow-hidden">
            <img src="/school-log.png" alt="Silver Oak Juniors" className="w-full h-full object-contain" />
          </div>
          <h1 className="text-white font-extrabold text-2xl">Silver Oak Juniors</h1>
          <p className="text-white/60 text-sm mt-1">Franchise Portal</p>
        </div>

        <div className="bg-white rounded-3xl p-7 shadow-2xl">
          {done ? (
            <div className="text-center py-4">
              <div className="w-14 h-14 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 size={28} className="text-[#1B4332]" />
              </div>
              <h2 className="text-lg font-bold text-gray-900 mb-2">Account Activated!</h2>
              <p className="text-sm text-gray-500">Redirecting you to login...</p>
            </div>
          ) : (
            <>
              <h2 className="text-xl font-extrabold text-gray-900 mb-1">Set Your Password</h2>
              <p className="text-sm text-gray-400 mb-6">Create a secure password to access your Franchise Portal.</p>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1.5">Password</label>
                  <div className="relative">
                    <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input type={show ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="w-full pl-10 pr-10 py-3.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-green-100 focus:border-green-500" />
                    <button type="button" onClick={() => setShow(s => !s)} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                      {show ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1.5">Confirm Password</label>
                  <div className="relative">
                    <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input type={show ? 'text' : 'password'} value={confirm} onChange={e => setConfirm(e.target.value)}
                      placeholder="Repeat your password"
                      className="w-full pl-10 pr-10 py-3.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-green-100 focus:border-green-500" />
                  </div>
                </div>
                {error && <div className="bg-red-50 border border-red-100 rounded-xl px-4 py-3 text-sm text-red-600">{error}</div>}
                <button type="submit" disabled={loading}
                  className="w-full py-4 rounded-2xl font-bold text-white text-sm disabled:opacity-60 transition-all"
                  style={{ background: 'linear-gradient(135deg,#1B4332,#2d6a4f)', boxShadow: '0 6px 20px rgba(27,67,50,0.3)' }}>
                  {loading ? 'Activating...' : 'Activate My Account'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}