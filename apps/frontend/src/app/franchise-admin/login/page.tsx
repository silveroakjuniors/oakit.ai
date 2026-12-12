'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getToken, getRole, setToken, setRole } from '@/lib/auth';
import { getApiBase } from '@/lib/api';
import OakitLogo from '@/components/OakitLogo';
import PasswordInput from '@/components/ui/PasswordInput';

export default function FranchiseAdminLogin() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Already logged in as franchise_admin → go to dashboard
  useEffect(() => {
    const token = getToken();
    const role = getRole();
    if (token && role?.toLowerCase() === 'franchise_admin') {
      router.replace('/franchise-admin');
    }
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!identifier.trim() || !password.trim()) return;
    setLoading(true); setError('');
    try {
      const r = await fetch(`${getApiBase()}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile: identifier.trim(), email: identifier.trim(), password }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Login failed');
      if (data.role !== 'franchise_admin') {
        throw new Error('This login is for franchise administrators only.');
      }
      // Store using the same helpers all other portal pages use
      setToken(data.token);
      setRole(data.role);
      if (data.franchise_id && typeof localStorage !== 'undefined') {
        localStorage.setItem('franchise_id', data.franchise_id);
      }
      router.replace('/franchise-admin');
    } catch (e: any) {
      setError(e.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4"
      style={{ background: 'linear-gradient(135deg, #0d2b1d 0%, #1B4332 50%, #0d2b1d 100%)' }}>
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="flex justify-center mb-8">
          <OakitLogo size="sm" variant="light" showTagline />
        </div>

        <div className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-2xl p-7 shadow-2xl">
          <div className="mb-6 text-center">
            <h1 className="text-lg font-bold text-white">Franchise Admin</h1>
            <p className="text-xs text-white/50 mt-1">Silver Oak Juniors Franchise Portal</p>
          </div>

          {error && (
            <div className="bg-red-500/20 border border-red-400/30 rounded-xl px-4 py-3 mb-4">
              <p className="text-xs text-red-200">{error}</p>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="text-xs font-medium text-white/60 block mb-1.5">Email or Mobile</label>
              <input
                type="text"
                value={identifier}
                onChange={e => setIdentifier(e.target.value)}
                autoComplete="username"
                autoFocus
                className="w-full px-4 py-2.5 rounded-xl bg-white/10 border border-white/20 text-white placeholder-white/30 text-sm focus:outline-none focus:border-white/50"
                placeholder="admin@silveroakjuniors.in"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-white/60 block mb-1.5">Password</label>
              <PasswordInput
                value={password}
                onChange={e => setPassword(e.target.value)}
                autoComplete="current-password"
                inputClassName="py-2.5 rounded-xl bg-white/10 border-white/20 text-white placeholder-white/30 focus:border-white/50"
                placeholder="••••••••"
              />
              <div className="text-right mt-1.5">
                <a href="/auth/forgot-password" className="text-xs text-white/40 hover:text-white/70">Forgot password?</a>
              </div>
            </div>
            <button
              type="submit"
              disabled={loading || !identifier.trim() || !password.trim()}
              className="w-full py-3 rounded-xl text-white font-semibold text-sm mt-2 disabled:opacity-50 transition-opacity"
              style={{ background: '#E8960C' }}
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        </div>

        <p className="text-center text-xs text-white/30 mt-6">
          School admin? Use the <a href="/login" className="text-white/50 hover:text-white underline">school login</a>
        </p>
      </div>
    </div>
  );
}
