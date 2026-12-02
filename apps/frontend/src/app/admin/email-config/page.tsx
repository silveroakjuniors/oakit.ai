'use client';
import { useState, useEffect } from 'react';
import { API_BASE, apiGet, apiPut, apiPost } from '@/lib/api';
import { getToken } from '@/lib/auth';
import { Mail, CheckCircle2, AlertCircle, Send, BarChart2, Info, X, Users } from 'lucide-react';

interface EmailConfig {
  email_notifications_enabled: boolean;
  notification_email: string | null;
  notification_smtp_host: string | null;
  notification_smtp_port: number | null;
  notification_smtp_secure: boolean;
  notification_smtp_user: string | null;
  has_password: boolean;
}
interface BudgetStats {
  used_today: number; daily_limit: number; remaining: number;
  parents?: { with_email: number; without_email: number; total: number };
  teachers?: { with_email: number; without_email: number; total: number };
}
interface PendingParent { name: string; mobile: string; children: string; }
interface PendingTeacher { name: string; mobile: string; role: string; }

export default function EmailConfigPage() {
  const token = getToken() || '';
  const [config, setConfig] = useState<EmailConfig | null>(null);
  const [form, setForm] = useState({
    email_notifications_enabled: true,
    notification_email: '',
    smtp_host: 'smtp.hostinger.com',
    smtp_port: 465,
    smtp_secure: true,
    smtp_user: '',
    smtp_pass: '',
  });
  const [stats, setStats] = useState<BudgetStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testTo, setTestTo] = useState('');
  const [msg, setMsg] = useState('');
  const [msgType, setMsgType] = useState<'ok' | 'err'>('ok');

  // Drill-down modal
  const [pendingModal, setPendingModal] = useState<'parents' | 'teachers' | null>(null);
  const [pendingParents, setPendingParents] = useState<PendingParent[]>([]);
  const [pendingTeachers, setPendingTeachers] = useState<PendingTeacher[]>([]);
  const [pendingLoading, setPendingLoading] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [cfg, st] = await Promise.all([
          apiGet<EmailConfig>('/api/v1/admin/email-config', token),
          apiGet<BudgetStats>('/api/v1/admin/email-config/stats', token),
        ]);
        setConfig(cfg); setStats(st);
        setForm(f => ({
          ...f,
          email_notifications_enabled: cfg.email_notifications_enabled ?? true,
          notification_email: cfg.notification_email || '',
          smtp_host: cfg.notification_smtp_host || 'smtp.hostinger.com',
          smtp_port: cfg.notification_smtp_port || 465,
          smtp_secure: cfg.notification_smtp_secure ?? true,
          smtp_user: cfg.notification_smtp_user || '',
        }));
      } catch {}
      finally { setLoading(false); }
    })();
  }, []);

  async function openPending(type: 'parents' | 'teachers') {
    setPendingModal(type); setPendingLoading(true);
    try {
      const data = await apiGet<PendingParent[] | PendingTeacher[]>(
        `/api/v1/admin/email-config/pending?type=${type}`, token);
      if (type === 'parents') setPendingParents(data as PendingParent[]);
      else setPendingTeachers(data as PendingTeacher[]);
    } catch {} finally { setPendingLoading(false); }
  }

  async function save() {
    setSaving(true); setMsg('');
    try {
      await apiPut('/api/v1/admin/email-config', {
        email_notifications_enabled: form.email_notifications_enabled,
        notification_email: form.notification_email.trim() || undefined,
        smtp_host: form.smtp_host.trim() || undefined,
        smtp_port: form.smtp_port || undefined,
        smtp_secure: form.smtp_secure,
        smtp_user: form.smtp_user.trim() || undefined,
        smtp_pass: form.smtp_pass || undefined,
      }, token);
      setMsg('Email configuration saved'); setMsgType('ok');
      setForm(f => ({ ...f, smtp_pass: '' }));
      const cfg = await apiGet<EmailConfig>('/api/v1/admin/email-config', token);
      setConfig(cfg);
    } catch (e: any) { setMsg(e?.message || 'Failed to save'); setMsgType('err'); }
    finally { setSaving(false); }
  }

  async function sendTest() {
    if (!testTo.trim()) { setMsg('Enter a destination email address'); setMsgType('err'); return; }
    setTesting(true); setMsg('');
    try {
      const r = await apiPost<{ message: string }>('/api/v1/admin/email-config/test', { to: testTo.trim() }, token);
      setMsg(r.message || 'Test email sent'); setMsgType('ok');
    } catch (e: any) { setMsg(e?.message || 'Test failed'); setMsgType('err'); }
    finally { setTesting(false); }
  }

  if (loading) return (
    <div className='flex justify-center py-16'>
      <div className='w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin'/>
    </div>
  );

  const budgetPct = stats ? Math.round((stats.used_today / stats.daily_limit) * 100) : 0;

  const AdoptionCard = ({ type, data }: { type: 'parents' | 'teachers'; data: { with_email: number; without_email: number; total: number } }) => {
    const pct = data.total > 0 ? Math.round((data.with_email / data.total) * 100) : 0;
    return (
      <div className='rounded-xl bg-gray-50 border border-gray-100 p-3'>
        <p className='text-[10px] font-bold text-gray-500 uppercase tracking-wide mb-2 capitalize'>{type}</p>
        <div className='flex items-end justify-between mb-1'>
          <span className='text-xs text-gray-500'>{data.with_email} of {data.total} have email</span>
          <span className='text-sm font-bold text-primary'>{pct}%</span>
        </div>
        <div className='h-1.5 bg-gray-200 rounded-full overflow-hidden mb-1.5'>
          <div className='h-full bg-primary rounded-full' style={{ width: `${pct}%` }}/>
        </div>
        {data.without_email > 0 ? (
          <button onClick={() => openPending(type)}
            className='flex items-center gap-1 text-[10px] text-amber-600 font-semibold hover:text-amber-700 transition-colors'>
            <Users size={10}/> {data.without_email} pending — view list
          </button>
        ) : (
          <p className='text-[10px] text-green-600 font-medium flex items-center gap-1'>
            <CheckCircle2 size={10}/> All {type} have email
          </p>
        )}
      </div>
    );
  };

  return (
    <div className='p-6 max-w-2xl'>
      <div className='mb-6'>
        <div className='flex items-center gap-3 mb-1'>
          <Mail size={20} className='text-primary'/>
          <h1 className='text-xl font-bold text-gray-900'>Email Notifications</h1>
        </div>
        <p className='text-sm text-gray-400 ml-9'>Configure the mailbox used to send class updates, absence notices and announcements.</p>
      </div>

      {/* Budget + adoption */}
      {stats && (
        <div className='bg-white border border-gray-100 rounded-2xl p-5 mb-5'>
          <div className='flex items-center gap-2 mb-3'>
            <BarChart2 size={15} className='text-primary'/>
            <p className='text-sm font-semibold text-gray-700'>Today's Send Budget</p>
          </div>
          <div className='flex items-center justify-between text-xs text-gray-500 mb-2'>
            <span>{stats.used_today} used</span>
            <span className='font-semibold text-gray-700'>{stats.remaining} remaining of {stats.daily_limit}</span>
          </div>
          <div className='h-2 bg-gray-100 rounded-full overflow-hidden'>
            <div className={`h-full rounded-full transition-all ${budgetPct > 80 ? 'bg-red-500' : budgetPct > 60 ? 'bg-amber-500' : 'bg-primary'}`}
              style={{ width: `${budgetPct}%` }}/>
          </div>
          <p className='text-[10px] text-gray-400 mt-1.5'>100 messages/day. Each class = 1 batched email (parents hidden in BCC).</p>

          {(stats.parents || stats.teachers) && (
            <div className='mt-4 pt-4 border-t border-gray-100 grid grid-cols-2 gap-3'>
              {stats.parents && <AdoptionCard type='parents' data={stats.parents}/>}
              {stats.teachers && <AdoptionCard type='teachers' data={stats.teachers}/>}
            </div>
          )}
        </div>
      )}

      {msg && (
        <div className={`flex items-center gap-2 px-4 py-3 rounded-xl mb-4 text-sm ${msgType === 'ok' ? 'bg-green-50 text-green-700 border border-green-100' : 'bg-red-50 text-red-600 border border-red-100'}`}>
          {msgType === 'ok' ? <CheckCircle2 size={15}/> : <AlertCircle size={15}/>}
          {msg}
        </div>
      )}

      {/* Config form */}
      <div className='bg-white border border-gray-100 rounded-2xl p-6 space-y-4'>
        <div className='flex items-center justify-between'>
          <div>
            <p className='text-sm font-semibold text-gray-800'>Email Notifications</p>
            <p className='text-xs text-gray-400 mt-0.5'>Send absence and class-summary emails to parents</p>
          </div>
          <button onClick={() => setForm(f => ({ ...f, email_notifications_enabled: !f.email_notifications_enabled }))}
            className={`w-11 h-6 rounded-full transition-colors relative ${form.email_notifications_enabled ? 'bg-primary' : 'bg-gray-200'}`}>
            <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-all ${form.email_notifications_enabled ? 'left-5' : 'left-0.5'}`}/>
          </button>
        </div>
        <hr className='border-gray-100'/>
        <div>
          <label className='text-xs font-medium text-gray-600 block mb-1'>From Address</label>
          <input value={form.notification_email} onChange={e => setForm(f => ({...f, notification_email: e.target.value}))}
            className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm' placeholder='info@silveroakjuniors.in'/>
        </div>
        <div className='grid grid-cols-2 gap-3'>
          <div>
            <label className='text-xs font-medium text-gray-600 block mb-1'>SMTP Host</label>
            <input value={form.smtp_host} onChange={e => setForm(f => ({...f, smtp_host: e.target.value}))}
              className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'/>
          </div>
          <div>
            <label className='text-xs font-medium text-gray-600 block mb-1'>Port</label>
            <input type='number' value={form.smtp_port} onChange={e => setForm(f => ({...f, smtp_port: parseInt(e.target.value)}))}
              className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'/>
          </div>
        </div>
        <div className='flex items-center gap-3'>
          <input type='checkbox' id='smtp_secure' checked={form.smtp_secure}
            onChange={e => setForm(f => ({...f, smtp_secure: e.target.checked}))} className='w-4 h-4 accent-primary'/>
          <label htmlFor='smtp_secure' className='text-xs text-gray-600'>Use SSL (port 465) — uncheck for TLS (port 587)</label>
        </div>
        <div>
          <label className='text-xs font-medium text-gray-600 block mb-1'>Mailbox Login</label>
          <input value={form.smtp_user} onChange={e => setForm(f => ({...f, smtp_user: e.target.value}))}
            className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm' placeholder='info@silveroakjuniors.in'/>
        </div>
        <div>
          <label className='text-xs font-medium text-gray-600 block mb-1'>
            Password {config?.has_password && <span className='text-green-600 font-normal ml-1'>(saved — leave blank to keep)</span>}
          </label>
          <input type='password' value={form.smtp_pass} onChange={e => setForm(f => ({...f, smtp_pass: e.target.value}))}
            className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm' placeholder={config?.has_password ? '••••••••' : 'Enter password'}/>
        </div>
        <div className='flex items-start gap-2 bg-blue-50 border border-blue-100 rounded-xl px-3 py-2.5'>
          <Info size={13} className='text-blue-500 mt-0.5 shrink-0'/>
          <p className='text-[11px] text-blue-700'>One BCC email per class — parents never see each other. Absence notices include class coverage and home-help tips. Class summaries send when a teacher marks completion.</p>
        </div>
        <button onClick={save} disabled={saving} className='w-full py-2.5 rounded-xl bg-primary text-white text-sm font-semibold disabled:opacity-50'>
          {saving ? 'Saving...' : 'Save Configuration'}
        </button>
      </div>

      {/* Test send */}
      {config?.has_password && (
        <div className='bg-white border border-gray-100 rounded-2xl p-6 mt-4'>
          <div className='flex items-center gap-2 mb-3'>
            <Send size={15} className='text-primary'/>
            <p className='text-sm font-semibold text-gray-700'>Send a Test Email</p>
          </div>
          <div className='flex gap-2'>
            <input value={testTo} onChange={e => setTestTo(e.target.value)}
              className='flex-1 px-3 py-2 rounded-lg border border-gray-200 text-sm'
              placeholder='your-email@example.com' onKeyDown={e => e.key === 'Enter' && sendTest()}/>
            <button onClick={sendTest} disabled={testing}
              className='px-4 py-2 rounded-xl bg-primary text-white text-sm font-semibold disabled:opacity-50'>
              {testing ? 'Sending...' : 'Send Test'}
            </button>
          </div>
        </div>
      )}

      {/* Pending drill-down modal */}
      {pendingModal && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4'>
          <div className='bg-white rounded-2xl shadow-2xl w-full max-w-md flex flex-col max-h-[80vh]'>
            <div className='flex items-center justify-between px-5 py-4 border-b border-gray-100 shrink-0'>
              <div className='flex items-center gap-2'>
                <Users size={16} className='text-primary'/>
                <p className='text-sm font-bold text-gray-900'>
                  {pendingModal === 'parents' ? 'Parents' : 'Teachers'} without email
                </p>
              </div>
              <button onClick={() => setPendingModal(null)} className='text-gray-400 hover:text-gray-600'>
                <X size={18}/>
              </button>
            </div>
            <div className='flex-1 overflow-y-auto px-5 py-3'>
              {pendingLoading ? (
                <div className='flex justify-center py-10'>
                  <div className='w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin'/>
                </div>
              ) : pendingModal === 'parents' && pendingParents.length === 0 ? (
                <p className='text-sm text-gray-400 text-center py-10'>All parents have email addresses</p>
              ) : pendingModal === 'teachers' && pendingTeachers.length === 0 ? (
                <p className='text-sm text-gray-400 text-center py-10'>All teachers have email addresses</p>
              ) : pendingModal === 'parents' ? (
                <div className='space-y-2'>
                  {pendingParents.map((p, i) => (
                    <div key={i} className='flex items-start justify-between py-2.5 border-b border-gray-50 last:border-0'>
                      <div className='min-w-0'>
                        <p className='text-sm font-medium text-gray-800'>{p.name}</p>
                        <p className='text-xs text-gray-400 truncate'>{p.children}</p>
                      </div>
                      <span className='text-xs text-gray-400 shrink-0 ml-3'>{p.mobile}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className='space-y-2'>
                  {pendingTeachers.map((t, i) => (
                    <div key={i} className='flex items-center justify-between py-2.5 border-b border-gray-50 last:border-0'>
                      <div>
                        <p className='text-sm font-medium text-gray-800'>{t.name}</p>
                        <p className='text-xs text-gray-400 capitalize'>{t.role}</p>
                      </div>
                      <span className='text-xs text-gray-400'>{t.mobile}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className='px-5 py-3 border-t border-gray-100 shrink-0'>
              <p className='text-[10px] text-gray-400'>
                {pendingModal === 'parents'
                  ? `These ${pendingParents.length} parents will not receive email notifications until they add an email via the parent portal.`
                  : `These ${pendingTeachers.length} teachers won't receive announcements until they add an email.`}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
