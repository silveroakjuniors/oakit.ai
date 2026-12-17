'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { API_BASE } from '@/lib/api';
import { Bus, AlertCircle, Loader2 } from 'lucide-react';

export default function DriverLoginPage() {
  const router = useRouter();
  const [form, setForm] = useState({ school_code: '', mobile: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function login() {
    if (!form.school_code || !form.mobile || !form.password) {
      setError('All fields are required'); return;
    }
    setLoading(true); setError('');
    try {
      const r = await fetch(`${API_BASE}/api/v1/transport/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Login failed');
      localStorage.setItem('driver_token', d.token);
      localStorage.setItem('driver_name', d.name);
      localStorage.setItem('driver_id', d.driver_id);
      router.push('/transport/driver');
    } catch (e: any) { setError(e.message); } finally { setLoading(false); }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4" style={{ background: '#1B4332' }}>
            <Bus size={28} className="text-white" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Driver Portal</h1>
          <p className="text-sm text-gray-500 mt-1">Oakit Transportation</p>
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
          {error && (
            <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-600">
              <AlertCircle size={15} className="shrink-0" /> {error}
            </div>
          )}

          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1.5">School Code</label>
            <input
              type="text"
              value={form.school_code}
              onChange={e => setForm(f => ({ ...f, school_code: e.target.value.trim() }))}
              placeholder="e.g. sojs"
              className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-green-100"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1.5">Mobile Number</label>
            <input
              type="tel"
              inputMode="numeric"
              value={form.mobile}
              onChange={e => setForm(f => ({ ...f, mobile: e.target.value.replace(/\D/g,'').slice(0,10) }))}
              placeholder="10-digit mobile"
              className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-green-100"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1.5">Password</label>
            <input
              type="password"
              value={form.password}
              onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
              placeholder="Your password"
              onKeyDown={e => { if (e.key === 'Enter') login(); }}
              className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-green-100"
            />
          </div>

          <button
            onClick={login}
            disabled={loading}
            className="w-full py-3 rounded-xl text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60 mt-2"
            style={{ background: '#1B4332' }}
          >
            {loading ? <><Loader2 size={16} className="animate-spin" /> Signing in...</> : 'Sign In'}
          </button>
        </div>

        <p className="text-center text-xs text-gray-400 mt-4">
          Default password is your mobile number. Contact admin if you have trouble logging in.
        </p>
      </div>
    </div>
  );
}
