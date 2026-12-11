'use client';

import { useState, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import OakitLogo from '@/components/OakitLogo';
import { Button, Card, Input, PasswordInput } from '@/components/ui';
import { apiPost, API_BASE } from '@/lib/api';
import { Mail, Phone, CheckCircle2, AlertCircle, ArrowLeft, Loader2 } from 'lucide-react';

type Step = 'request' | 'sent' | 'no_email' | 'security_question' | 'sq_verify' | 'sq_reset' | 'done';

export default function ForgotPasswordPage() {
  const router = useRouter();

  // Step state
  const [step, setStep] = useState<Step>('request');
  const [hasSqFallback, setHasSqFallback] = useState(false);

  // Request form
  const [identifier, setIdentifier] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sentMessage, setSentMessage] = useState('');

  // Security question fallback (school users without email)
  const [sqUserId, setSqUserId] = useState('');
  const [sqQuestion, setSqQuestion] = useState('');
  const [sqAccountType, setSqAccountType] = useState('');
  const [sqAnswer, setSqAnswer] = useState('');
  const [sqToken, setSqToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const isEmail = identifier.includes('@');
  const needsSchoolCode = !isEmail && identifier.replace(/\D/g, '').length >= 1;

  async function handleRequest(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!identifier.trim()) { setError('Please enter your email or mobile number.'); return; }
    setLoading(true);
    try {
      const payload: any = { identifier: identifier.trim() };
      if (!isEmail && schoolCode.trim()) payload.school_code = schoolCode.trim();

      const r = await fetch(`${API_BASE}/api/v1/auth/forgot-password/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await r.json();

      if (!r.ok) { setError(data.error || 'Something went wrong.'); return; }

      if (data.sent) {
        setSentMessage(data.message);
        setStep('sent');
        return;
      }

      if (data.not_found) {
        setError(data.message);
        return;
      }

      if (data.contact_admin) {
        setHasSqFallback(!!data.fallback_security_question);
        setStep('no_email');
      }
    } catch (err: any) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function initSecurityQuestion() {
    setLoading(true); setError('');
    try {
      const initData = await apiPost<{ user_id: string; question: string; account_type: string }>(
        '/api/v1/auth/forgot-password/init',
        { school_code: schoolCode.trim().toLowerCase(), mobile: identifier.replace(/\D/g, '') }
      );
      setSqUserId(initData.user_id);
      setSqQuestion(initData.question);
      setSqAccountType(initData.account_type || 'staff');
      setStep('security_question');
    } catch (err: any) {
      setError(err.message || 'Could not load security question. Please contact your admin.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSqVerify(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiPost<{ reset_token: string }>(
        '/api/v1/auth/forgot-password/verify',
        { user_id: sqUserId, answer: sqAnswer.trim(), account_type: sqAccountType }
      );
      setSqToken(data.reset_token);
      setStep('sq_reset');
    } catch (err: any) {
      setError(err.message || 'Incorrect answer. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSqReset(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) { setError('Passwords do not match.'); return; }
    if (newPassword.length < 6) { setError('Password must be at least 6 characters.'); return; }
    setLoading(true);
    try {
      await apiPost('/api/v1/auth/forgot-password/reset', {
        reset_token: sqToken,
        new_password: newPassword,
      });
      setStep('done');
    } catch (err: any) {
      setError(err.message || 'Reset failed. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-sm">
        <div className="text-center mb-6">
          <OakitLogo size="sm" variant="dark" />
        </div>

        <div className="bg-white rounded-3xl shadow-xl border border-gray-100 p-8">

          {/* ── STEP: REQUEST ── */}
          {step === 'request' && (
            <>
              <h1 className="text-xl font-bold text-gray-900 mb-1">Forgot Password</h1>
              <p className="text-sm text-gray-500 mb-6">
                Enter your email address or mobile number and we will send you a reset link.
              </p>
              <form onSubmit={handleRequest} className="space-y-4">
                <div>
                  <label className="text-xs font-bold text-gray-400 uppercase tracking-widest block mb-1.5">
                    Email or Mobile Number
                  </label>
                  <div className="relative">
                    {isEmail
                      ? <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-300" />
                      : <Phone size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-300" />
                    }
                    <input
                      type="text"
                      value={identifier}
                      onChange={e => setIdentifier(e.target.value)}
                      placeholder="email@example.com or 9876543210"
                      autoFocus
                      className="w-full pl-10 pr-4 py-3 rounded-2xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                    />
                  </div>
                </div>

                {/* School code — only shown for mobile input */}
                {needsSchoolCode && (
                  <div>
                    <label className="text-xs font-bold text-gray-400 uppercase tracking-widest block mb-1.5">
                      School Code <span className="text-gray-300 font-normal normal-case">(optional — helps find your account faster)</span>
                    </label>
                    <input
                      type="text"
                      value={schoolCode}
                      onChange={e => setSchoolCode(e.target.value.toLowerCase())}
                      placeholder="e.g. sojs"
                      className="w-full px-4 py-3 rounded-2xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                    />
                  </div>
                )}

                {error && (
                  <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700">
                    <AlertCircle size={14} className="mt-0.5 shrink-0" />
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3.5 rounded-2xl text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
                  style={{ background: 'linear-gradient(135deg,#1a4a2e,#1F7A5A)' }}
                >
                  {loading && <Loader2 size={15} className="animate-spin" />}
                  {loading ? 'Sending...' : 'Send Reset Link'}
                </button>
              </form>
            </>
          )}

          {/* ── STEP: SENT ── */}
          {step === 'sent' && (
            <div className="text-center py-4">
              <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-4">
                <Mail size={28} className="text-emerald-600" />
              </div>
              <h2 className="text-lg font-bold text-gray-900 mb-2">Check your email</h2>
              <p className="text-sm text-gray-500 mb-6 leading-relaxed">{sentMessage}</p>
              <p className="text-xs text-gray-400 mb-4">
                Didn't receive it? Check your spam folder or{' '}
                <button onClick={() => { setStep('request'); setError(''); }} className="text-primary font-medium hover:underline">
                  try again
                </button>.
              </p>
              <Link href="/login" className="text-sm text-primary font-medium hover:underline">
                Back to login
              </Link>
            </div>
          )}

          {/* ── STEP: NO EMAIL (contact admin) ── */}
          {step === 'no_email' && (
            <div className="text-center py-4">
              <div className="w-16 h-16 rounded-full bg-amber-100 flex items-center justify-center mx-auto mb-4">
                <AlertCircle size={28} className="text-amber-600" />
              </div>
              <h2 className="text-lg font-bold text-gray-900 mb-3">No email address on file</h2>
              <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-4 mb-5 text-left">
                <p className="text-sm text-amber-800 font-semibold mb-1">Your account does not have an email address saved.</p>
                <p className="text-sm text-amber-700 leading-relaxed">
                  Without an email address, we cannot send you a password reset link.
                  Please contact your school administrator and ask them to update your email address.
                  Once your email is added, you can use the forgot password option to receive a reset link directly.
                </p>
              </div>

              {hasSqFallback && (
                <div className="mb-5">
                  <div className="border-t border-gray-100 pt-4 mt-2">
                    <p className="text-xs text-gray-400 mb-3">
                      Alternatively, if you have set a security question, you can use that to reset your password now.
                    </p>
                    <button
                      onClick={initSecurityQuestion}
                      disabled={loading}
                      className="w-full py-3 rounded-2xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50 flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      {loading && <Loader2 size={14} className="animate-spin" />}
                      Use security question instead
                    </button>
                    {error && (
                      <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700 mt-3">
                        <AlertCircle size={14} className="mt-0.5 shrink-0" />{error}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <Link href="/login" className="text-sm text-primary font-medium hover:underline">
                Back to login
              </Link>
            </div>
          )}

          {/* ── STEP: SECURITY QUESTION FALLBACK ── */}
          {step === 'security_question' && (
            <>
              <button onClick={() => setStep('request')} className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 mb-5">
                <ArrowLeft size={13} /> Back
              </button>
              <h2 className="text-lg font-bold text-gray-900 mb-1">Security Question</h2>
              <p className="text-sm text-gray-500 mb-4">Your account has no email saved. Answer your security question to reset your password.</p>
              <div className="bg-gray-50 rounded-xl px-4 py-3 mb-4 text-sm text-gray-700 font-medium">{sqQuestion}</div>
              <form onSubmit={handleSqVerify} className="space-y-4">
                <Input label="Your Answer" type="text" placeholder="Answer (not case-sensitive)"
                  value={sqAnswer} onChange={e => setSqAnswer(e.target.value)} required />
                {error && (
                  <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700">
                    <AlertCircle size={14} className="mt-0.5 shrink-0" />{error}
                  </div>
                )}
                <button type="submit" disabled={loading}
                  className="w-full py-3.5 rounded-2xl text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
                  style={{ background: 'linear-gradient(135deg,#1a4a2e,#1F7A5A)' }}>
                  {loading && <Loader2 size={15} className="animate-spin" />}
                  {loading ? 'Verifying...' : 'Verify Answer'}
                </button>
              </form>
            </>
          )}

          {/* ── STEP: SQ RESET ── */}
          {step === 'sq_reset' && (
            <>
              <h2 className="text-lg font-bold text-gray-900 mb-1">Set New Password</h2>
              <p className="text-sm text-gray-500 mb-5">Choose a new password for your account.</p>
              <form onSubmit={handleSqReset} className="space-y-4">
                <PasswordInput label="New Password" placeholder="At least 6 characters"
                  value={newPassword} onChange={e => setNewPassword(e.target.value)} required />
                <PasswordInput label="Confirm Password" placeholder="Repeat password"
                  value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required />
                {error && (
                  <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700">
                    <AlertCircle size={14} className="mt-0.5 shrink-0" />{error}
                  </div>
                )}
                <button type="submit" disabled={loading}
                  className="w-full py-3.5 rounded-2xl text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
                  style={{ background: 'linear-gradient(135deg,#1a4a2e,#1F7A5A)' }}>
                  {loading && <Loader2 size={15} className="animate-spin" />}
                  {loading ? 'Saving...' : 'Reset Password'}
                </button>
              </form>
            </>
          )}

          {/* ── STEP: DONE ── */}
          {step === 'done' && (
            <div className="text-center py-4">
              <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 size={30} className="text-emerald-600" />
              </div>
              <h2 className="text-lg font-bold text-gray-900 mb-2">Password Reset</h2>
              <p className="text-sm text-gray-500 mb-5">Your password has been updated. Please log in with your new password.</p>
              <button onClick={() => router.push('/login')}
                className="w-full py-3.5 rounded-2xl text-white font-bold text-sm"
                style={{ background: 'linear-gradient(135deg,#1a4a2e,#1F7A5A)' }}>
                Login Now
              </button>
            </div>
          )}

          {/* Back to login link on request step */}
          {step === 'request' && (
            <div className="text-center mt-5">
              <Link href="/login" className="text-xs text-gray-400 hover:text-gray-600 flex items-center justify-center gap-1">
                <ArrowLeft size={12} /> Back to login
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
