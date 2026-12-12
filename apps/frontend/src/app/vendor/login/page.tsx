'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { API_BASE } from '@/lib/api';
import OakitLogo from '@/components/OakitLogo';
import PasswordInput from '@/components/ui/PasswordInput';

export default function VendorLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function login() {
    if (!email || !password) { setError('Email and password are required'); return; }
    setLoading(true); setError('');
    try {
      const r = await fetch(`${API_BASE}/api/v1/franchise/vendors/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Login failed');
      localStorage.setItem('vendor_token', d.token);
      localStorage.setItem('vendor_name', d.name);
      localStorage.setItem('vendor_company', d.company_name || '');
      if (d.last_login_at) {
        localStorage.setItem('vendor_last_login', d.last_login_at);
      } else {
        localStorage.removeItem('vendor_last_login');
      }
      router.push('/vendor');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-lg w-full max-w-sm p-8">
        <div className="text-center mb-6">
          <div className="flex justify-center mb-3"><OakitLogo size='md' variant='dark' /></div>
          <h1 className="text-xl font-bold text-gray-900">Vendor Portal</h1>
          <p className="text-xs text-gray-400 mt-1">Silver Oak Juniors</p>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-100 rounded-xl px-3 py-2 mb-4">
            <p className="text-xs text-red-600">{error}</p>
          </div>
        )}

        <div className="space-y-4">
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Email</label>
            <input
              type="email" value={email}
              onChange={e => setEmail(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && login()}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-amber-400"
              placeholder="your@company.com"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Password</label>
            <PasswordInput
              value={password}
              onChange={e => setPassword(e.target.value)}
              onKeyDown={(e: React.KeyboardEvent) => e.key === 'Enter' && login()}
              inputClassName="py-2.5 rounded-xl border-gray-200 focus:border-amber-400"
              placeholder="Password"
            />
            <div className="text-right mt-1.5">
              <a href="/auth/forgot-password" className="text-xs text-gray-400 hover:text-gray-600">Forgot password?</a>
            </div>
          </div>
          <button
            onClick={login} disabled={loading}
            className="w-full py-3 rounded-xl text-white text-sm font-bold disabled:opacity-50 transition-opacity"
            style={{ background: '#E8960C' }}
          >
            {loading ? 'Logging in...' : 'Log In'}
          </button>
        </div>
      </div>
    </div>
  );
}
