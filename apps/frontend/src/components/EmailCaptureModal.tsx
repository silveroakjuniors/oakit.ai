'use client';
import { useState, useEffect } from 'react';
import { API_BASE, apiPatch, apiGet } from '@/lib/api';
import { Mail, X, CheckCircle2 } from 'lucide-react';

/**
 * EmailCaptureModal — shows once per session when a teacher/staff has no email set.
 * Saves to /api/v1/teacher/hr/email (teacher) or /api/v1/parent/settings/email (parent).
 * Dismissed with "Skip" sets sessionStorage key so it doesn't re-appear this session.
 */
interface Props {
  token: string;
  role: 'teacher' | 'parent';
  onClose: () => void;
}

export default function EmailCaptureModal({ token, role, onClose }: Props) {
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  async function save() {
    const val = email.trim().toLowerCase();
    if (!val) { setError('Enter your email address'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) { setError('Enter a valid email address'); return; }
    setSaving(true); setError('');
    try {
      const endpoint = role === 'teacher'
        ? '/api/v1/teacher/hr/email'
        : '/api/v1/parent/settings/email';
      await apiPatch(endpoint, { email: val }, token);
      setSaved(true);
      setTimeout(onClose, 1500);
    } catch (e: any) { setError(e?.message || 'Failed to save'); }
    finally { setSaving(false); }
  }

  function skip() {
    sessionStorage.setItem('email_capture_dismissed', '1');
    onClose();
  }

  if (saved) return (
    <div className='fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-4'>
      <div className='bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 text-center'>
        <CheckCircle2 size={40} className='text-primary mx-auto mb-3'/>
        <p className='text-base font-bold text-gray-900'>Email saved!</p>
        <p className='text-sm text-gray-400 mt-1'>You'll receive important school updates here.</p>
      </div>
    </div>
  );

  return (
    <div className='fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-4'
      onClick={e => e.target === e.currentTarget && skip()}>
      <div className='bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6'>
        {/* Close */}
        <div className='flex items-start justify-between mb-4'>
          <div className='flex items-center gap-2'>
            <div className='w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0'>
              <Mail size={17} className='text-primary'/>
            </div>
            <div>
              <p className='text-sm font-bold text-gray-900'>Add your email</p>
              <p className='text-xs text-gray-400'>Get school updates in your inbox</p>
            </div>
          </div>
          <button onClick={skip} className='text-gray-400 hover:text-gray-600 p-1'>
            <X size={16}/>
          </button>
        </div>

        <p className='text-xs text-gray-500 mb-3 leading-relaxed'>
          {role === 'teacher'
            ? 'Receive announcements, leave approvals and payslip notifications directly.'
            : 'Get daily class updates and absence notices for your child.'}
        </p>

        {error && <p className='text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2 mb-3'>{error}</p>}

        <div className='flex gap-2'>
          <input
            type='email' value={email} onChange={e => setEmail(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && save()}
            className='flex-1 px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-primary/40'
            placeholder='your@email.com'
            autoFocus
          />
          <button onClick={save} disabled={saving}
            className='px-4 py-2.5 rounded-xl bg-primary text-white text-sm font-bold disabled:opacity-50 shrink-0'>
            {saving ? '...' : 'Save'}
          </button>
        </div>

        <button onClick={skip} className='w-full mt-2 py-2 text-xs text-gray-400 hover:text-gray-600 transition-colors'>
          Skip for now
        </button>
      </div>
    </div>
  );
}
