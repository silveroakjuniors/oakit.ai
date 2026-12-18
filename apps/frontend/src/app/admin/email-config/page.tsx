'use client';
import { useState, useEffect, useCallback } from 'react';
import { apiGet, apiPut, apiPost } from '@/lib/api';
import { getToken } from '@/lib/auth';
import {
  Mail, CheckCircle2, AlertCircle, Send, BarChart2, Info, X, Users,
  Zap, ZapOff, CalendarDays, ChevronDown, RefreshCw, Eye, MailCheck,
} from 'lucide-react';

interface EmailConfig {
  email_notifications_enabled: boolean;
  email_auto_send: boolean;
  notification_email: string | null;
  notification_smtp_host: string | null;
  notification_smtp_port: number | null;
  notification_smtp_secure: boolean;
  notification_smtp_user: string | null;
  has_password: boolean;
}
interface BudgetStats {
  used_today: number;
  daily_limit: number;
  remaining: number;
  parents: { with_email: number; without_email: number; total: number };
  teachers: { with_email: number; without_email: number; total: number };
}
interface PendingParent { name: string; mobile: string; children: string; }
interface PendingTeacher { name: string; mobile: string; role: string; }
interface RegisteredParent { name: string; mobile: string; email: string; father_email: string | null; mother_email: string | null; children: string; }
interface RegisteredTeacher { name: string; mobile: string; email: string; role: string; }
interface Section { id: string; label: string; class_name: string; }

interface PreviewData {
  type: 'absence' | 'summary';
  className: string;
  date: string;
  recipient_count: number;
  emails: string[];
  recipients?: { name: string; emails: string[] }[];
  absent_children?: string[];
  subject: string;
  html: string;
  note?: string;
}

export default function EmailConfigPage() {
  const token = getToken() || '';

  // Config state
  const [config, setConfig] = useState<EmailConfig | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [configError, setConfigError] = useState('');

  // Stats state — loaded independently so a stats error doesn't hide the config
  const [stats, setStats] = useState<BudgetStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState('');

  const [form, setForm] = useState({
    email_notifications_enabled: true,
    email_auto_send: false,
    notification_email: '',
    smtp_host: 'smtp.hostinger.com',
    smtp_port: 465,
    smtp_secure: true,
    smtp_user: '',
    smtp_pass: '',
  });

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testTo, setTestTo] = useState('');
  const [msg, setMsg] = useState('');
  const [msgType, setMsgType] = useState<'ok' | 'err'>('ok');

  // Drill-down modal
  const [pendingModal, setPendingModal] = useState<'parents' | 'teachers' | null>(null);
  const [pendingData, setPendingData] = useState<(PendingParent | PendingTeacher)[]>([]);
  const [registeredData, setRegisteredData] = useState<(RegisteredParent | RegisteredTeacher)[]>([]);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [detailsTab, setDetailsTab] = useState<'registered' | 'pending'>('registered');

  // Preview modal
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [previewType, setPreviewType] = useState<'absence' | 'summary' | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');

  // Manual send
  const [sections, setSections] = useState<Section[]>([]);
  const [manualDate, setManualDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [manualSection, setManualSection] = useState('');
  const [sendingAbsence, setSendingAbsence] = useState(false);
  const [sendingSummary, setSendingSummary] = useState(false);
  const [previewMobile, setPreviewMobile] = useState(false);

  // ── Load config ─────────────────────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      setConfigLoading(true); setConfigError('');
      try {
        const cfg = await apiGet<EmailConfig>('/api/v1/admin/email-config', token);
        setConfig(cfg);
        setForm(f => ({
          ...f,
          email_notifications_enabled: cfg.email_notifications_enabled ?? true,
          email_auto_send: cfg.email_auto_send ?? false,
          notification_email: cfg.notification_email || '',
          smtp_host: cfg.notification_smtp_host || 'smtp.hostinger.com',
          smtp_port: cfg.notification_smtp_port || 465,
          smtp_secure: cfg.notification_smtp_secure ?? true,
          smtp_user: cfg.notification_smtp_user || '',
        }));
      } catch (e: any) {
        setConfigError(e?.message || 'Failed to load configuration');
      } finally {
        setConfigLoading(false);
      }
    })();
  }, []);

  // ── Load stats (independent) ─────────────────────────────────────────────────
  const loadStats = useCallback(async () => {
    setStatsLoading(true); setStatsError('');
    try {
      const st = await apiGet<BudgetStats>('/api/v1/admin/email-config/stats', token);
      setStats(st);
    } catch (e: any) {
      setStatsError(e?.message || 'Failed to load stats');
    } finally {
      setStatsLoading(false);
    }
  }, [token]);

  useEffect(() => { loadStats(); }, [loadStats]);

  // ── Load sections for manual send ───────────────────────────────────────────
  useEffect(() => {
    (async () => {
      try {
        const resp = await apiGet<{ sections: any[] }>('/api/v1/admin/dashboard/today-sections', token);
        const list = resp.sections || [];
        const mapped = list.map((s: any) => ({
          id: s.section_id,
          label: s.section_label || '',
          class_name: s.class_name || '',
        }));
        setSections(mapped);
        if (mapped.length > 0) setManualSection(mapped[0].id);
      } catch {}
    })();
  }, []);

  // ── Open stats drill-down modal (registered + pending tabs) ──────────────────
  async function openDetails(type: 'parents' | 'teachers') {
    setPendingModal(type);
    setDetailsTab('registered');
    setPendingLoading(true);
    setRegisteredData([]); setPendingData([]);
    try {
      const [reg, pend] = await Promise.all([
        apiGet<RegisteredParent[] | RegisteredTeacher[]>(
          `/api/v1/admin/email-config/registered?type=${type}`, token),
        apiGet<PendingParent[] | PendingTeacher[]>(
          `/api/v1/admin/email-config/pending?type=${type}`, token),
      ]);
      setRegisteredData(reg || []);
      setPendingData(pend || []);
    } catch {} finally { setPendingLoading(false); }
  }

  // ── Fetch email preview (rendered HTML, no send) ────────────────────────────
  async function fetchPreview(type: 'absence' | 'summary') {
    if (!manualSection) { setMsg('Select a class section first'); setMsgType('err'); return; }
    setPreviewType(type);
    setPreviewLoading(true); setPreviewError('');
    try {
      const p = await apiGet<PreviewData>(
        `/api/v1/admin/email-config/preview?type=${type}&date=${manualDate}&section_id=${manualSection}`, token);
      setPreview(p);
    } catch (e: any) {
      setPreviewError(e?.message || 'Failed to build preview');
    } finally { setPreviewLoading(false); }
  }

  function closePreview() {
    setPreview(null); setPreviewType(null); setPreviewError('');
  }

  // ── Save config ──────────────────────────────────────────────────────────────
  async function save() {
    setSaving(true); setMsg('');
    try {
      await apiPut('/api/v1/admin/email-config', {
        email_notifications_enabled: form.email_notifications_enabled,
        email_auto_send: form.email_auto_send,
        notification_email: form.notification_email.trim() || undefined,
        smtp_host: form.smtp_host.trim() || undefined,
        smtp_port: form.smtp_port || undefined,
        smtp_secure: form.smtp_secure,
        smtp_user: form.smtp_user.trim() || undefined,
        smtp_pass: form.smtp_pass || undefined,
      }, token);
      setMsg('Configuration saved'); setMsgType('ok');
      setForm(f => ({ ...f, smtp_pass: '' }));
      const cfg = await apiGet<EmailConfig>('/api/v1/admin/email-config', token);
      setConfig(cfg);
    } catch (e: any) { setMsg(e?.message || 'Failed to save'); setMsgType('err'); }
    finally { setSaving(false); }
  }

  // ── Test send ────────────────────────────────────────────────────────────────
  async function sendTest() {
    if (!testTo.trim()) { setMsg('Enter a destination email address'); setMsgType('err'); return; }
    setTesting(true); setMsg('');
    try {
      const r = await apiPost<{ message: string }>('/api/v1/admin/email-config/test', { to: testTo.trim() }, token);
      setMsg(r.message || 'Test email sent'); setMsgType('ok');
    } catch (e: any) { setMsg(e?.message || 'Test failed'); setMsgType('err'); }
    finally { setTesting(false); }
  }

  // ── Manual sends (called from the preview modal's Send button) ───────────────
  async function confirmSendAbsence() {
    if (!manualSection) return;
    setSendingAbsence(true); setMsg('');
    try {
      const r = await apiPost<{ message: string }>('/api/v1/admin/email-config/send-absence',
        { date: manualDate, section_id: manualSection }, token);
      setMsg(r.message || 'Absence digest sent'); setMsgType('ok');
      closePreview();
      loadStats();
    } catch (e: any) { setMsg(e?.message || 'Failed to send'); setMsgType('err'); }
    finally { setSendingAbsence(false); }
  }

  async function confirmSendSummary() {
    if (!manualSection) return;
    setSendingSummary(true); setMsg('');
    try {
      const r = await apiPost<{ message: string }>('/api/v1/admin/email-config/send-summary',
        { date: manualDate, section_id: manualSection }, token);
      setMsg(r.message || 'Daily summary sent'); setMsgType('ok');
      closePreview();
      loadStats();
    } catch (e: any) { setMsg(e?.message || 'Failed to send'); setMsgType('err'); }
    finally { setSendingSummary(false); }
  }

  // ── Sub-components ────────────────────────────────────────────────────────────
  const Toggle = ({ on, onToggle }: { on: boolean; onToggle: () => void }) => (
    <button onClick={onToggle}
      className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${on ? 'bg-primary' : 'bg-gray-200'}`}>
      <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-all ${on ? 'left-5' : 'left-0.5'}`}/>
    </button>
  );

  const AdoptionBar = ({ type, data }: {
    type: 'parents' | 'teachers';
    data: { with_email: number; without_email: number; total: number };
  }) => {
    const pct = data.total > 0 ? Math.round((data.with_email / data.total) * 100) : 0;
    return (
      <button
        onClick={() => openDetails(type)}
        className='rounded-xl bg-gray-50 border border-gray-100 p-3 text-left w-full
                   hover:border-primary/40 hover:bg-primary/[0.02] transition-colors cursor-pointer group'
      >
        <div className='flex items-center justify-between mb-2'>
          <p className='text-[10px] font-bold text-gray-500 uppercase tracking-wide capitalize'>{type}</p>
          <span className={`text-sm font-bold ${pct === 100 ? 'text-green-600' : pct >= 50 ? 'text-primary' : 'text-amber-600'}`}>
            {pct}%
          </span>
        </div>
        <div className='h-1.5 bg-gray-200 rounded-full overflow-hidden mb-2'>
          <div
            className={`h-full rounded-full transition-all ${pct === 100 ? 'bg-green-500' : pct >= 50 ? 'bg-primary' : 'bg-amber-500'}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className='flex items-center justify-between'>
          <span className='text-[11px] text-gray-500'>
            {data.with_email} of {data.total} have email
          </span>
          <span className='flex items-center gap-1 text-[10px] font-semibold text-gray-400
                           group-hover:text-primary transition-colors'>
            <Users size={10}/> View
          </span>
        </div>
      </button>
    );
  };

  const selectedSection = sections.find(s => s.id === manualSection);
  const budgetPct = stats ? Math.round((stats.used_today / stats.daily_limit) * 100) : 0;

  // ── Render ────────────────────────────────────────────────────────────────────
  return (
    <div className='p-6 max-w-2xl space-y-5'>

      {/* Header */}
      <div>
        <div className='flex items-center gap-3 mb-1'>
          <Mail size={20} className='text-primary'/>
          <h1 className='text-xl font-bold text-gray-900'>Email Notifications</h1>
        </div>
        <p className='text-sm text-gray-400 ml-9'>
          Configure the mailbox, track email adoption, and send updates to parents and teachers.
        </p>
      </div>

      {/* ── Stats block — always rendered, shows skeleton/error states ─────────── */}
      <div className='bg-white border border-gray-100 rounded-2xl p-5'>
        <div className='flex items-center justify-between mb-4'>
          <div className='flex items-center gap-2'>
            <BarChart2 size={15} className='text-primary'/>
            <p className='text-sm font-semibold text-gray-700'>Email Adoption & Budget</p>
          </div>
          <button onClick={loadStats} disabled={statsLoading}
            className='flex items-center gap-1.5 text-xs text-gray-400 hover:text-primary transition-colors disabled:opacity-40'>
            <RefreshCw size={12} className={statsLoading ? 'animate-spin' : ''}/>
            Refresh
          </button>
        </div>

        {statsError ? (
          <div className='flex items-center justify-between bg-red-50 border border-red-100 rounded-xl px-4 py-3'>
            <div className='flex items-center gap-2'>
              <AlertCircle size={14} className='text-red-500'/>
              <span className='text-xs text-red-600'>{statsError}</span>
            </div>
            <button onClick={loadStats} className='text-xs font-semibold text-red-600 hover:underline'>Retry</button>
          </div>
        ) : statsLoading ? (
          <div className='space-y-3 animate-pulse'>
            <div className='h-4 bg-gray-100 rounded w-3/4'/>
            <div className='h-2 bg-gray-100 rounded'/>
            <div className='grid grid-cols-2 gap-3 mt-3'>
              <div className='h-20 bg-gray-100 rounded-xl'/>
              <div className='h-20 bg-gray-100 rounded-xl'/>
            </div>
          </div>
        ) : stats ? (
          <>
            {/* Budget bar */}
            <div className='mb-4'>
              <div className='flex items-center justify-between text-xs mb-1.5'>
                <span className='text-gray-500'>Today's sends</span>
                <span className='font-semibold text-gray-700'>
                  {stats.used_today} / {stats.daily_limit}
                  <span className='font-normal text-gray-400 ml-1'>({stats.remaining} remaining)</span>
                </span>
              </div>
              <div className='h-2 bg-gray-100 rounded-full overflow-hidden'>
                <div
                  className={`h-full rounded-full transition-all ${budgetPct > 80 ? 'bg-red-500' : budgetPct > 60 ? 'bg-amber-500' : 'bg-primary'}`}
                  style={{ width: `${Math.max(budgetPct, stats.used_today > 0 ? 3 : 0)}%` }}
                />
              </div>
              <p className='text-[10px] text-gray-400 mt-1'>
                100 messages/day limit. Each class = 1 batched email, all parent emails in BCC.
              </p>
            </div>

            {/* Adoption cards */}
            <div className='grid grid-cols-2 gap-3'>
              <AdoptionBar type='parents' data={stats.parents}/>
              <AdoptionBar type='teachers' data={stats.teachers}/>
            </div>
          </>
        ) : null}
      </div>

      {/* ── Feedback message ───────────────────────────────────────────────────── */}
      {msg && (
        <div className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm ${
          msgType === 'ok'
            ? 'bg-green-50 text-green-700 border border-green-100'
            : 'bg-red-50 text-red-600 border border-red-100'
        }`}>
          {msgType === 'ok' ? <CheckCircle2 size={15}/> : <AlertCircle size={15}/>}
          {msg}
        </div>
      )}

      {/* ── Config form ────────────────────────────────────────────────────────── */}
      <div className='bg-white border border-gray-100 rounded-2xl p-6'>
        {configLoading ? (
          <div className='space-y-3 animate-pulse'>
            {[...Array(5)].map((_, i) => <div key={i} className='h-4 bg-gray-100 rounded'/>)}
          </div>
        ) : configError ? (
          <div className='flex items-center gap-2 text-sm text-red-600'>
            <AlertCircle size={15}/> {configError}
          </div>
        ) : (
          <div className='space-y-4'>
            {/* Master enable toggle */}
            <div className='flex items-center justify-between'>
              <div>
                <p className='text-sm font-semibold text-gray-800'>Email Notifications</p>
                <p className='text-xs text-gray-400 mt-0.5'>Master switch — sends absence and class-summary emails</p>
              </div>
              <Toggle
                on={form.email_notifications_enabled}
                onToggle={() => setForm(f => ({ ...f, email_notifications_enabled: !f.email_notifications_enabled }))}
              />
            </div>

            {/* Auto-send toggle */}
            {form.email_notifications_enabled && (
              <div className={`flex items-start justify-between rounded-xl p-3 border gap-3 ${
                form.email_auto_send ? 'bg-amber-50 border-amber-200' : 'bg-gray-50 border-gray-100'
              }`}>
                <div className='flex items-start gap-2 min-w-0'>
                  {form.email_auto_send
                    ? <Zap size={14} className='text-amber-600 mt-0.5 shrink-0'/>
                    : <ZapOff size={14} className='text-gray-400 mt-0.5 shrink-0'/>}
                  <div className='min-w-0'>
                    <p className='text-xs font-semibold text-gray-800'>Auto-Send on Teacher Actions</p>
                    <p className='text-[11px] text-gray-500 mt-0.5 leading-relaxed'>
                      {form.email_auto_send
                        ? 'Emails fire automatically when a teacher marks attendance or completion.'
                        : 'Off — use the Manual Send panel below to trigger emails after reviewing.'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setForm(f => ({ ...f, email_auto_send: !f.email_auto_send }))}
                  className={`w-10 h-5 rounded-full transition-colors relative shrink-0 ${form.email_auto_send ? 'bg-amber-500' : 'bg-gray-300'}`}>
                  <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-all ${form.email_auto_send ? 'left-5' : 'left-0.5'}`}/>
                </button>
              </div>
            )}

            <hr className='border-gray-100'/>

            <div>
              <label className='text-xs font-medium text-gray-600 block mb-1'>From Address (displayed to parents)</label>
              <input
                value={form.notification_email}
                onChange={e => setForm(f => ({ ...f, notification_email: e.target.value }))}
                className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'
                placeholder='info@silveroakjuniors.in'
              />
            </div>

            <div className='grid grid-cols-2 gap-3'>
              <div>
                <label className='text-xs font-medium text-gray-600 block mb-1'>SMTP Host</label>
                <input
                  value={form.smtp_host}
                  onChange={e => setForm(f => ({ ...f, smtp_host: e.target.value }))}
                  className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'
                />
              </div>
              <div>
                <label className='text-xs font-medium text-gray-600 block mb-1'>Port</label>
                <input
                  type='number'
                  value={form.smtp_port}
                  onChange={e => setForm(f => ({ ...f, smtp_port: parseInt(e.target.value) }))}
                  className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'
                />
              </div>
            </div>

            <div className='flex items-center gap-3'>
              <input
                type='checkbox' id='smtp_secure' checked={form.smtp_secure}
                onChange={e => setForm(f => ({ ...f, smtp_secure: e.target.checked }))}
                className='w-4 h-4 accent-primary'
              />
              <label htmlFor='smtp_secure' className='text-xs text-gray-600'>
                Use SSL (port 465) — uncheck for TLS (port 587)
              </label>
            </div>

            <div>
              <label className='text-xs font-medium text-gray-600 block mb-1'>Mailbox Username</label>
              <input
                value={form.smtp_user}
                onChange={e => setForm(f => ({ ...f, smtp_user: e.target.value }))}
                className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'
                placeholder='info@silveroakjuniors.in'
              />
            </div>

            <div>
              <label className='text-xs font-medium text-gray-600 block mb-1'>
                Password
                {config?.has_password && (
                  <span className='text-green-600 font-normal ml-1'>(saved — leave blank to keep)</span>
                )}
              </label>
              <input
                type='password' value={form.smtp_pass}
                onChange={e => setForm(f => ({ ...f, smtp_pass: e.target.value }))}
                className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'
                placeholder={config?.has_password ? '••••••••' : 'Enter mailbox password'}
              />
            </div>

            <div className='flex items-start gap-2 bg-blue-50 border border-blue-100 rounded-xl px-3 py-2.5'>
              <Info size={13} className='text-blue-500 mt-0.5 shrink-0'/>
              <p className='text-[11px] text-blue-700 leading-relaxed'>
                All parents in a class receive a single BCC email — no parent sees another's address.
                Absence notices include what was covered and home-help tips. Class summaries show topics taught.
              </p>
            </div>

            <button
              onClick={save} disabled={saving}
              className='w-full py-2.5 rounded-xl bg-primary text-white text-sm font-semibold disabled:opacity-50'
            >
              {saving ? 'Saving...' : 'Save Configuration'}
            </button>
          </div>
        )}
      </div>

      {/* ── Test Send ──────────────────────────────────────────────────────────── */}
      {config?.has_password && (
        <div className='bg-white border border-gray-100 rounded-2xl p-6'>
          <div className='flex items-center gap-2 mb-3'>
            <Mail size={15} className='text-primary'/>
            <p className='text-sm font-semibold text-gray-700'>Send a Test Email</p>
          </div>
          <div className='flex gap-2'>
            <input
              value={testTo} onChange={e => setTestTo(e.target.value)}
              className='flex-1 px-3 py-2 rounded-lg border border-gray-200 text-sm'
              placeholder='your@email.com'
              onKeyDown={e => e.key === 'Enter' && sendTest()}
            />
            <button
              onClick={sendTest} disabled={testing}
              className='px-4 py-2 rounded-xl bg-primary text-white text-sm font-semibold disabled:opacity-50'
            >
              {testing ? 'Sending...' : 'Send Test'}
            </button>
          </div>
        </div>
      )}

      {/* ── Stats Drill-down Modal (registered / pending tabs) ──────────────────── */}
      {pendingModal && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4'>
          <div className='bg-white rounded-2xl shadow-2xl w-full max-w-md flex flex-col max-h-[80vh]'>

            {/* Header */}
            <div className='flex items-center justify-between px-5 py-4 border-b border-gray-100 shrink-0'>
              <div className='flex items-center gap-2'>
                <Users size={16} className='text-primary'/>
                <p className='text-sm font-bold text-gray-900 capitalize'>
                  {pendingModal === 'parents' ? 'Parent' : 'Teacher'} Email Status
                </p>
              </div>
              <button onClick={() => setPendingModal(null)} className='text-gray-400 hover:text-gray-600'>
                <X size={18}/>
              </button>
            </div>

            {/* Tabs */}
            <div className='flex border-b border-gray-100 shrink-0'>
              <button
                onClick={() => setDetailsTab('registered')}
                className={`flex-1 py-2.5 text-xs font-semibold transition-colors relative ${
                  detailsTab === 'registered' ? 'text-primary' : 'text-gray-400 hover:text-gray-600'
                }`}
              >
                <span className='flex items-center justify-center gap-1.5'>
                  <MailCheck size={13}/> Registered ({registeredData.length})
                </span>
                {detailsTab === 'registered' && <span className='absolute bottom-0 left-1/4 right-1/4 h-0.5 bg-primary rounded-full'/>}
              </button>
              <button
                onClick={() => setDetailsTab('pending')}
                className={`flex-1 py-2.5 text-xs font-semibold transition-colors relative ${
                  detailsTab === 'pending' ? 'text-amber-600' : 'text-gray-400 hover:text-gray-600'
                }`}
              >
                <span className='flex items-center justify-center gap-1.5'>
                  <AlertCircle size={13}/> Pending ({pendingData.length})
                </span>
                {detailsTab === 'pending' && <span className='absolute bottom-0 left-1/4 right-1/4 h-0.5 bg-amber-500 rounded-full'/>}
              </button>
            </div>

            {/* Body */}
            <div className='flex-1 overflow-y-auto px-5 py-3 min-h-0'>
              {pendingLoading ? (
                <div className='flex justify-center py-10'>
                  <div className='w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin'/>
                </div>
              ) : detailsTab === 'registered' ? (
                registeredData.length === 0 ? (
                  <div className='flex flex-col items-center py-10 gap-2'>
                    <AlertCircle size={28} className='text-amber-300'/>
                    <p className='text-sm text-gray-400'>No {pendingModal} have registered an email yet</p>
                  </div>
                ) : pendingModal === 'parents' ? (
                  <div className='divide-y divide-gray-50'>
                    {(registeredData as RegisteredParent[]).map((p, i) => (
                      <div key={i} className='py-3'>
                        <div className='flex items-start justify-between'>
                          <p className='text-sm font-medium text-gray-800'>{p.name}</p>
                          <span className='text-xs text-gray-400 shrink-0 ml-3'>{p.mobile}</span>
                        </div>
                        <p className='text-xs text-gray-400 truncate'>{p.children}</p>
                        <p className='text-xs text-green-600 truncate mt-0.5'>{p.email}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className='divide-y divide-gray-50'>
                    {(registeredData as RegisteredTeacher[]).map((t, i) => (
                      <div key={i} className='py-3'>
                        <div className='flex items-start justify-between'>
                          <div>
                            <p className='text-sm font-medium text-gray-800'>{t.name}</p>
                            <p className='text-xs text-gray-400 capitalize'>{t.role}</p>
                          </div>
                          <span className='text-xs text-gray-400 shrink-0 ml-3'>{t.mobile}</span>
                        </div>
                        <p className='text-xs text-green-600 truncate mt-0.5'>{t.email}</p>
                      </div>
                    ))}
                  </div>
                )
              ) : (
                pendingData.length === 0 ? (
                  <div className='flex flex-col items-center py-10 gap-2'>
                    <CheckCircle2 size={28} className='text-green-400'/>
                    <p className='text-sm text-gray-400'>All {pendingModal} have email addresses</p>
                  </div>
                ) : pendingModal === 'parents' ? (
                  <div className='divide-y divide-gray-50'>
                    {(pendingData as PendingParent[]).map((p, i) => (
                      <div key={i} className='flex items-start justify-between py-3'>
                        <div className='min-w-0 mr-3'>
                          <p className='text-sm font-medium text-gray-800'>{p.name}</p>
                          <p className='text-xs text-gray-400 truncate'>{p.children}</p>
                        </div>
                        <span className='text-xs text-gray-400 shrink-0'>{p.mobile}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className='divide-y divide-gray-50'>
                    {(pendingData as PendingTeacher[]).map((t, i) => (
                      <div key={i} className='flex items-center justify-between py-3'>
                        <div>
                          <p className='text-sm font-medium text-gray-800'>{t.name}</p>
                          <p className='text-xs text-gray-400 capitalize'>{t.role}</p>
                        </div>
                        <span className='text-xs text-gray-400'>{t.mobile}</span>
                      </div>
                    ))}
                  </div>
                )
              )}
            </div>

            {/* Footer */}
            <div className='px-5 py-3 border-t border-gray-100 shrink-0'>
              <p className='text-[10px] text-gray-400'>
                {detailsTab === 'registered'
                  ? `These ${registeredData.length} ${pendingModal} will receive email notifications.`
                  : pendingModal === 'parents'
                    ? `${pendingData.length} parent${pendingData.length !== 1 ? 's' : ''} will not receive emails until they add an address via the parent portal.`
                    : `${pendingData.length} teacher${pendingData.length !== 1 ? 's' : ''} will not receive announcements until they add an email.`}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ── Email Preview Modal ─────────────────────────────────────────────────── */}
      {(preview || previewLoading || previewError) && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4'>
          <div className='bg-white rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col max-h-[90vh]'>

            {/* Header */}
            <div className='flex items-center justify-between px-5 py-4 border-b border-gray-100 shrink-0'>
              <div className='flex items-center gap-2'>
                <Eye size={16} className='text-primary'/>
                <div>
                  <p className='text-sm font-bold text-gray-900'>
                    {previewType === 'absence' ? 'Absence Notice Preview' : 'Class Summary Preview'}
                  </p>
                  {preview && (
                    <p className='text-[11px] text-gray-400'>
                      {preview.className} &bull; {new Date(preview.date + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </p>
                  )}
                </div>
              </div>
              <button onClick={closePreview} className='text-gray-400 hover:text-gray-600'>
                <X size={18}/>
              </button>
            </div>

            {/* Body */}
            <div className='flex-1 overflow-y-auto min-h-0'>
              {previewLoading ? (
                <div className='flex justify-center py-16'>
                  <div className='w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin'/>
                </div>
              ) : previewError ? (
                <div className='flex items-center gap-2 px-5 py-8 text-sm text-red-600'>
                  <AlertCircle size={16}/> {previewError}
                </div>
              ) : preview ? (
                <div className='p-5 space-y-4'>
                  {/* Recipient summary */}
                  <div className='flex items-center justify-between bg-gray-50 border border-gray-100 rounded-xl px-4 py-3'>
                    <div>
                      <p className='text-xs text-gray-400 uppercase tracking-wide font-bold'>Recipients</p>
                      <p className='text-sm font-semibold text-gray-800 mt-0.5'>
                        {preview.recipient_count} email address{preview.recipient_count !== 1 ? 'es' : ''} (BCC)
                      </p>
                    </div>
                    {preview.recipient_count > 0 && (
                      <button
                        onClick={() => setPreviewMobile(!previewMobile)}
                        className='flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline shrink-0'
                      >
                        <Users size={11}/> {previewMobile ? 'Hide list' : 'View list'}
                      </button>
                    )}
                  </div>

                  {/* Collapsible recipient list */}
                  {previewMobile && preview.recipient_count > 0 && (
                    <div className='bg-gray-50 border border-gray-100 rounded-xl px-4 py-3 max-h-36 overflow-y-auto'>
                      {preview.type === 'absence' && preview.absent_children && (
                        <p className='text-[11px] text-gray-500 mb-2'>
                          Absent: {preview.absent_children.join(', ')}
                        </p>
                      )}
                      <div className='space-y-0.5'>
                        {preview.emails.map((e, i) => (
                          <p key={i} className='text-xs text-gray-600'>{e}</p>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Nothing to send note */}
                  {preview.note && (
                    <div className='flex items-start gap-2 bg-amber-50 border border-amber-100 rounded-xl px-4 py-3'>
                      <Info size={14} className='text-amber-500 mt-0.5 shrink-0'/>
                      <p className='text-xs text-amber-700'>{preview.note}</p>
                    </div>
                  )}

                  {/* Subject line */}
                  {preview.subject && (
                    <div className='bg-blue-50 border border-blue-100 rounded-xl px-4 py-3'>
                      <p className='text-[10px] text-blue-400 uppercase tracking-wide font-bold mb-1'>Subject</p>
                      <p className='text-xs text-blue-800 font-medium'>{preview.subject}</p>
                    </div>
                  )}

                  {/* Email HTML in an iframe — exactly as parents will see it */}
                  {preview.html && (
                    <div>
                      <p className='text-[10px] text-gray-400 uppercase tracking-wide font-bold mb-2'>
                        Email body (as parents will see it)
                      </p>
                      <iframe
                        srcDoc={preview.html}
                        title='Email preview'
                        sandbox='allow-popups allow-popups-to-escape-sandbox'
                        className='w-full h-[420px] border border-gray-200 rounded-xl bg-white'
                      />
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            {/* Footer — send action */}
            {preview && !previewLoading && (
              <div className='px-5 py-4 border-t border-gray-100 shrink-0 flex items-center justify-between gap-3'>
                <button onClick={closePreview}
                  className='px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50 transition-colors'>
                  Cancel
                </button>
                <button
                  onClick={previewType === 'absence' ? confirmSendAbsence : confirmSendSummary}
                  disabled={preview.recipient_count === 0 ||
                    (previewType === 'absence' ? sendingAbsence : sendingSummary)}
                  className='px-6 py-2.5 rounded-xl bg-primary text-white text-sm font-semibold
                             disabled:opacity-40 transition-colors flex items-center gap-2'
                >
                  <Send size={13}/>
                  {preview.recipient_count === 0
                    ? 'No recipients'
                    : (previewType === 'absence' ? sendingAbsence : sendingSummary)
                      ? 'Sending...'
                      : `Send to ${preview.recipient_count} ${preview.recipient_count !== 1 ? 'addresses' : 'address'}`}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
