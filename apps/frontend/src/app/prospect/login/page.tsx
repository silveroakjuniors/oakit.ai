'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { API_BASE } from '@/lib/api';
import { Lock, Mail, Eye, EyeOff } from 'lucide-react';

export default function ProspectLogin() {
  const router = useRouter();
  const [form, setForm] = useState({ email: '', password: '' });
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!form.email || !form.password) return setError('Email and password are required');
    setLoading(true);
    try {
      const r = await fetch(`${API_BASE}/api/v1/franchise/prospects/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Login failed');
      localStorage.setItem('prospect_token', data.token);
      localStorage.setItem('prospect_name', data.name);
      localStorage.setItem('prospect_email', data.email);
      router.push('/prospect');
    } catch (err: any) { setError(err.message); } finally { setLoading(false); }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#1B4332] via-[#2d6a4f] to-[#0f2d20] flex items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm">
        <div className="flex justify-center mb-[-48px] relative z-10">
          <img src="/pa.png" alt="Silver Oak Juniors Mascot" className="w-32 drop-shadow-2xl select-none" />
        </div>
        <div className="text-center mb-8">
          <div className="w-14 h-14 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center mx-auto mb-4 overflow-hidden">
            <img src="/school-log.png" alt="Silver Oak Juniors" className="w-full h-full object-contain" />
          </div>
          <h1 className="text-white font-extrabold text-2xl">Silver Oak Juniors</h1>
          <p className="text-white/60 text-sm mt-1">Franchise Portal</p>
        </div>

        <div className="bg-white rounded-3xl p-7 shadow-2xl">
          <h2 className="text-xl font-extrabold text-gray-900 mb-1">Sign In</h2>
          <p className="text-sm text-gray-400 mb-6">Access your personalised franchise information and ROI calculator.</p>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1.5">Email Address</label>
              <div className="relative">
                <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input type="email" value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))}
                  placeholder="you@example.com"
                  className="w-full pl-10 pr-4 py-3.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-green-100 focus:border-green-500" />
              </div>
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1.5">Password</label>
              <div className="relative">
                <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input type={show ? 'text' : 'password'} value={form.password} onChange={e => setForm(p => ({ ...p, password: e.target.value }))}
                  placeholder="Your password"
                  className="w-full pl-10 pr-10 py-3.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-green-100 focus:border-green-500" />
                <button type="button" onClick={() => setShow(s => !s)} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                  {show ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>
            {error && <div className="bg-red-50 border border-red-100 rounded-xl px-4 py-3 text-sm text-red-600">{error}</div>}
            <button type="submit" disabled={loading}
              className="w-full py-4 rounded-2xl font-bold text-white text-sm disabled:opacity-60 transition-all"
              style={{ background: 'linear-gradient(135deg,#1B4332,#2d6a4f)', boxShadow: '0 6px 20px rgba(27,67,50,0.3)' }}>
              {loading ? 'Signing in...' : 'Sign In to Portal'}
            </button>
          </form>
          <p className="text-center text-xs text-gray-400 mt-3">
            <a href="/auth/forgot-password" className="text-[#1B4332] font-semibold">Forgot your password?</a>
          </p>
          <p className="text-center text-xs text-gray-400 mt-5">
            New here? Scan the QR code or visit <a href="/franchise-enquiry" className="text-[#1B4332] font-semibold">franchise enquiry</a>
          </p>
          <p className="text-center text-xs text-gray-400 mt-2">
            Need help? <a href="mailto:franchise@silveroakjuniors.in" className="text-[#1B4332] font-semibold">franchise@silveroakjuniors.in</a>
          </p>
        </div>
      </div>
    </div>
  );
}