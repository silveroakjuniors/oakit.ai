'use client';

import { useState, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import OakitLogo from '@/components/OakitLogo';
import { PasswordInput } from '@/components/ui';
import { API_BASE } from '@/lib/api';
import { CheckCircle2, Loader2, AlertCircle } from 'lucide-react';

function ResetPasswordForm() {
  const params = useSearchParams();
  const router = useRouter();
  const token = params.get('token') || '';

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  if (!token) {
    return (
      <div className="text-center py-8">
        <AlertCircle size={36} className="text-red-400 mx-auto mb-3" />
        <p className="text-sm font-semibold text-gray-700 mb-1">Invalid link</p>
        <p className="text-xs text-gray-400 mb-4">This reset link is missing or malformed.</p>
        <Link href="/auth/forgot-password" className="text-sm text-primary font-medium hover:underline">
          Request a new reset link
        </Link>
      </div>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (password.length < 6) { setError('Password must be at least 6 characters.'); return; }
    if (password !== confirm) { setError('Passwords do not match.'); return; }
    setLoading(true);
    try {
      const r = await fetch(`${API_BASE}/api/v1/auth/forgot-password/reset-via-link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, new_password: password }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Reset failed');
      setDone(true);
      setTimeout(() => router.push('/login'), 3000);
    } catch (err: any) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <div className="text-center py-6">
        <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-4">
          <CheckCircle2 size={30} className="text-emerald-600" />
        </div>
        <p className="text-base font-bold text-gray-900 mb-2">Password reset successfully</p>
        <p className="text-sm text-gray-500 mb-1">Redirecting you to login...</p>
        <Link href="/login" className="text-sm text-primary font-medium hover:underline">
          Go to login now
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <PasswordInput
        label="New Password"
        placeholder="At least 6 characters"
        value={password}
        onChange={e => setPassword(e.target.value)}
        required
      />
      <PasswordInput
        label="Confirm Password"
        placeholder="Repeat your new password"
        value={confirm}
        onChange={e => setConfirm(e.target.value)}
        required
      />
      {error && (
        <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700">
          <AlertCircle size={15} className="mt-0.5 shrink-0" />
          {error}
        </div>
      )}
      <button
        type="submit"
        disabled={loading}
        className="w-full py-3 rounded-2xl text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
        style={{ background: 'linear-gradient(135deg,#1a4a2e,#1F7A5A)' }}
      >
        {loading && <Loader2 size={15} className="animate-spin" />}
        {loading ? 'Resetting...' : 'Set New Password'}
      </button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 size={24} className="animate-spin text-primary" />
      </div>
    }>
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-sm">
          <div className="text-center mb-6">
            <OakitLogo size="sm" variant="dark" />
          </div>
          <div className="bg-white rounded-3xl shadow-xl border border-gray-100 p-8">
            <h1 className="text-xl font-bold text-gray-900 mb-1">Set New Password</h1>
            <p className="text-sm text-gray-500 mb-6">Choose a new password for your account.</p>
            <ResetPasswordForm />
            <div className="text-center mt-5">
              <Link href="/login" className="text-xs text-gray-400 hover:text-gray-600">
                Back to login
              </Link>
            </div>
          </div>
        </div>
      </div>
    </Suspense>
  );
}
