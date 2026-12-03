'use client';
import { useState, useEffect } from 'react';
import { apiGet, apiPost, getApiBase } from '@/lib/api';
import { getToken } from '@/lib/auth';
import RichTextEditor from '@/components/RichTextEditor';
import {
  Send, Users, X, Paperclip, Trash2, ChevronDown, Info,
  CheckCircle2, AlertCircle, RefreshCw, UserPlus, GraduationCap,
  Eye, CalendarDays, Zap,
} from 'lucide-react';

interface TeacherOption { id: string; name: string; email: string; role: string; }
interface ClassOption {
  section_id: string; class_name: string; label: string; display: string; emails: string[];
}
interface Section { id: string; label: string; class_name: string; }
interface QuickPreview {
  type: 'absence' | 'summary';
  className: string;
  date: string;
  recipient_count: number;
  emails: string[];
  absent_children?: string[];
  subject: string;
  html: string;
  note?: string;
}

type RecipientField = 'to' | 'cc' | 'bcc';

export default function SendEmailPage() {
  const token = getToken() || '';
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [loadingDir, setLoadingDir] = useState(true);

  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [attachments, setAttachments] = useState<File[]>([]);

  // Recipient sets per field
  const [to, setTo] = useState<string[]>([]);
  const [cc, setCc] = useState<string[]>([]);
  const [bcc, setBcc] = useState<string[]>([]);
  const [manualEntry, setManualEntry] = useState<RecipientField>('to');
  const [manualAddr, setManualAddr] = useState('');

  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState('');
  const [msgType, setMsgType] = useState<'ok' | 'err'>('ok');

  // Preview modal
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);

  // Quick sends (absence / daily summary) — moved from Email Settings page
  const [sections, setSections] = useState<Section[]>([]);
  const [manualDate, setManualDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [manualSection, setManualSection] = useState('');
  const [quickPreview, setQuickPreview] = useState<QuickPreview | null>(null);
  const [quickLoading, setQuickLoading] = useState<'absence' | 'summary' | null>(null);
  const [quickSending, setQuickSending] = useState(false);

  // Picker dropdowns
  const [showTeacherPick, setShowTeacherPick] = useState<RecipientField | null>(null);
  const [showClassPick, setShowClassPick] = useState<RecipientField | null>(null);

  // Load directory
  useEffect(() => {
    (async () => {
      try {
        const d = await apiGet<{ teachers: TeacherOption[]; classes: ClassOption[] }>(
          '/api/v1/admin/communication/recipients', token);
        setTeachers(d.teachers || []);
        setClasses(d.classes || []);
      } catch (e: any) {
        setMsg(e?.message || 'Failed to load recipient directory'); setMsgType('err');
      } finally { setLoadingDir(false); }
    })();
  }, []);

  // Load sections for quick sends
  useEffect(() => {
    (async () => {
      try {
        const resp = await apiGet<{ sections: any[] }>('/api/v1/admin/dashboard/today-sections', token);
        const list = (resp.sections || []).map((s: any) => ({
          id: s.section_id, label: s.section_label || '', class_name: s.class_name || '',
        }));
        setSections(list);
        if (list.length > 0) setManualSection(list[0].id);
      } catch {}
    })();
  }, []);

  async function openQuickPreview(type: 'absence' | 'summary') {
    if (!manualSection) { setMsg('Select a class section'); setMsgType('err'); return; }
    setQuickLoading(type); setMsg('');
    try {
      const p = await apiGet<QuickPreview>(
        `/api/v1/admin/email-config/preview?type=${type}&date=${manualDate}&section_id=${manualSection}`, token);
      setQuickPreview(p);
    } catch (e: any) {
      setMsg(e?.message || 'Failed to build preview'); setMsgType('err');
    } finally { setQuickLoading(null); }
  }

  async function confirmQuickSend() {
    if (!quickPreview || !manualSection) return;
    setQuickSending(true); setMsg('');
    try {
      const endpoint = quickPreview.type === 'absence' ? 'send-absence' : 'send-summary';
      const r = await apiPost<{ message: string }>(`/api/v1/admin/email-config/${endpoint}`,
        { date: manualDate, section_id: manualSection }, token);
      setMsg(r.message || 'Sent'); setMsgType('ok');
      setQuickPreview(null);
    } catch (e: any) {
      setMsg(e?.message || 'Failed to send'); setMsgType('err');
    } finally { setQuickSending(false); }
  }

  const setters: Record<RecipientField, (v: string[]) => void> = { to: setTo, cc: setCc, bcc: setBcc };
  const getters: Record<RecipientField, string[]> = { to, cc, bcc };
  const fieldLabels: Record<RecipientField, string> = { to: 'To', cc: 'CC', bcc: 'BCC' };

  function addEmails(field: RecipientField, emails: string[]) {
    const set = new Set(getters[field]);
    let added = 0;
    for (const e of emails) { if (e && !set.has(e)) { set.add(e); added++; } }
    setters[field]([...set]);
    return added;
  }

  function removeEmail(field: RecipientField, email: string) {
    setters[field](getters[field].filter(e => e !== email));
  }

  function addManual() {
    const raw = manualAddr.trim();
    if (!raw) return;
    // Allow comma/semicolon separated
    const parts = raw.split(/[,;]+/).map(p => p.trim()).filter(Boolean);
    const valid = parts.filter(p => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p));
    const invalid = parts.filter(p => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p));
    if (valid.length > 0) addEmails(manualEntry, valid);
    if (invalid.length > 0) {
      setMsg(`Skipped invalid address${invalid.length > 1 ? 'es' : ''}: ${invalid.join(', ')}`);
      setMsgType('err');
    } else {
      setMsg('');
    }
    setManualAddr('');
  }

  function toggleAttachments(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    const merged = [...attachments];
    for (const f of files) {
      if (f.size > 10 * 1024 * 1024) {
        setMsg(`${f.name} is larger than 10 MB — skipped`); setMsgType('err');
        continue;
      }
      if (merged.length >= 10) { setMsg('Maximum 10 attachments'); setMsgType('err'); break; }
      merged.push(f);
    }
    setAttachments(merged);
    e.target.value = '';
  }

  function buildPreview(): string {
    return `<!DOCTYPE html><html><body style="margin:0;padding:16px;background:#F7F8FA;font-family:'Segoe UI',Arial,sans-serif">
<div style="max-width:600px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,0.07)">
<div style="background:#1B4332;padding:20px 28px">
  <span style="font-size:18px;font-weight:900;color:#fff">${subject || '(no subject)'}</span>
</div>
<div style="padding:24px 28px">${body || '<p style="color:#999">(empty body)</p>'}</div>
<div style="background:#F7F8FA;padding:14px 28px;border-top:1px solid #eee;font-size:11px;color:#9CA3AF">
  ${attachments.length > 0 ? `Attachments: ${attachments.map(a => a.name).join(', ')}` : ''}
</div>
</div></body></html>`;
  }

  async function doSend() {
    if (!subject.trim()) { setMsg('Enter a subject'); setMsgType('err'); return; }
    if (!body.trim() || body === '<p></p>') { setMsg('Write the email body'); setMsgType('err'); return; }
    if (to.length + cc.length + bcc.length === 0) { setMsg('Add at least one recipient'); setMsgType('err'); return; }

    setSending(true); setMsg('');
    try {
      const fd = new FormData();
      fd.append('subject', subject.trim());
      fd.append('html', body);
      fd.append('to', JSON.stringify(to));
      fd.append('cc', JSON.stringify(cc));
      fd.append('bcc', JSON.stringify(bcc));
      for (const f of attachments) fd.append('attachments', f);

      const res = await fetch(`${getApiBase()}/api/v1/admin/communication/send-email`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Send failed');

      setMsg(data.message + (data.invalid ? ` (skipped invalid: ${data.invalid.join(', ')})` : ''));
      setMsgType('ok');
      setSubject(''); setBody(''); setAttachments([]);
      setTo([]); setCc([]); setBcc([]);
      setPreviewHtml(null);
    } catch (e: any) {
      setMsg(e?.message || 'Send failed'); setMsgType('err');
    } finally { setSending(false); }
  }

  const totalRecipients = to.length + cc.length + bcc.length;

  // ── Recipient chip row for a field ──────────────────────────────────────────
  // Multi-select state for the teacher picker
  const [teacherSel, setTeacherSel] = useState<Set<string>>(new Set());

  function toggleTeacherSel(id: string) {
    setTeacherSel(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleAllTeachers() {
    setTeacherSel(prev =>
      prev.size === teachers.length ? new Set() : new Set(teachers.map(t => t.id))
    );
  }

  function addSelectedTeachers(field: RecipientField) {
    const emails = teachers.filter(t => teacherSel.has(t.id)).map(t => t.email);
    if (emails.length === 0) return;
    addEmails(field, emails);
    setMsg(`Added ${emails.length} teacher email(s)`); setMsgType('ok');
    setTeacherSel(new Set());
    setShowTeacherPick(null);
  }

  function ChipField({ field }: { field: RecipientField }) {
    const list = getters[field];
    return (
      <div>
        <label className='text-xs font-semibold text-gray-600 mb-1 flex items-center justify-between'>
          <span>{fieldLabels[field]} <span className='text-gray-400 font-normal'>({list.length})</span></span>
          <span className='flex gap-1'>
            <button type='button' onClick={() => { setShowTeacherPick(showTeacherPick === field ? null : field); setShowClassPick(null); setTeacherSel(new Set()); }}
              title='Add teachers'
              className='flex items-center gap-1 text-[10px] font-semibold text-primary hover:underline'>
              <UserPlus size={11}/> Teachers
            </button>
            <button type='button' onClick={() => { setShowClassPick(showClassPick === field ? null : field); setShowTeacherPick(null); }}
              title='Add a class (all parents)'
              className='flex items-center gap-1 text-[10px] font-semibold text-primary hover:underline'>
              <GraduationCap size={11}/> Class
            </button>
          </span>
        </label>

        {/* Teacher multi-select picker */}
        {showTeacherPick === field && (
          <div className='mb-2 border border-gray-200 rounded-xl overflow-hidden'>
            <div className='flex items-center justify-between px-3 py-2 bg-gray-50 border-b border-gray-100'>
              <button type='button' onClick={toggleAllTeachers}
                className='flex items-center gap-1.5 text-[11px] font-semibold text-primary hover:underline'>
                <input type='checkbox' checked={teacherSel.size === teachers.length && teachers.length > 0}
                  onChange={toggleAllTeachers} className='w-3 h-3 accent-primary'/>
                Select all ({teachers.length})
              </button>
              <span className='text-[10px] text-gray-400'>{teacherSel.size} selected</span>
            </div>
            <div className='max-h-44 overflow-y-auto'>
              {teachers.length === 0 ? (
                <p className='text-xs text-gray-400 p-3'>No teachers have registered an email yet</p>
              ) : teachers.map(t => {
                const on = teacherSel.has(t.id);
                const alreadyAdded = list.includes(t.email);
                return (
                  <label key={t.id}
                    className={`w-full flex items-center gap-2 px-3 py-2 cursor-pointer border-b border-gray-50 last:border-0
                                ${alreadyAdded ? 'opacity-40 cursor-not-allowed' : on ? 'bg-primary/5' : 'hover:bg-gray-50'}`}>
                    <input type='checkbox' checked={on} disabled={alreadyAdded}
                      onChange={() => toggleTeacherSel(t.id)} className='w-3.5 h-3.5 accent-primary shrink-0'/>
                    <span className='flex-1 flex items-center justify-between gap-2 min-w-0'>
                      <span className='text-xs font-medium text-gray-800 truncate'>
                        {t.name} <span className='text-gray-400 capitalize'>({t.role})</span>
                      </span>
                      <span className='text-[10px] text-gray-400 truncate shrink-0'>{alreadyAdded ? 'already added' : t.email}</span>
                    </span>
                  </label>
                );
              })}
            </div>
            <div className='flex items-center justify-between gap-2 px-3 py-2 bg-gray-50 border-t border-gray-100'>
              <button type='button' onClick={() => { setShowTeacherPick(null); setTeacherSel(new Set()); }}
                className='text-[11px] font-semibold text-gray-400 hover:text-gray-600'>
                Cancel
              </button>
              <button type='button' onClick={() => addSelectedTeachers(field)} disabled={teacherSel.size === 0}
                className='px-3 py-1.5 rounded-lg bg-primary text-white text-[11px] font-semibold disabled:opacity-40'>
                Add {teacherSel.size} teacher{teacherSel.size !== 1 ? 's' : ''}
              </button>
            </div>
          </div>
        )}

        {/* Class picker */}
        {showClassPick === field && (
          <div className='mb-2 border border-gray-200 rounded-xl overflow-hidden'>
            <div className='flex items-center justify-between px-3 py-2 bg-gray-50 border-b border-gray-100'>
              <p className='text-[11px] font-semibold text-gray-600'>Pick a class — adds all its parents' emails</p>
              <button type='button'
                onClick={() => {
                  const allEmails = classes.flatMap(c => c.emails);
                  if (allEmails.length === 0) {
                    setMsg('No parents with registered emails in any class'); setMsgType('err');
                    return;
                  }
                  addEmails(field, allEmails);
                  setMsg(`Added ${allEmails.length} parent email(s) from all classes`); setMsgType('ok');
                  setShowClassPick(null);
                }}
                className='text-[10px] font-semibold text-primary hover:underline'>
                Add ALL parents
              </button>
            </div>
            <div className='max-h-44 overflow-y-auto'>
              {classes.map(c => (
                <button key={c.section_id} type='button'
                  onClick={() => {
                    if (c.emails.length === 0) {
                      setMsg(`No parents with registered emails in ${c.display}`); setMsgType('err');
                      return;
                    }
                    addEmails(field, c.emails);
                    setMsg(`Added ${c.emails.length} parent email(s) from ${c.display}`); setMsgType('ok');
                    setShowClassPick(null);
                  }}
                  className='w-full flex items-center justify-between px-3 py-2 text-left hover:bg-gray-50 border-b border-gray-50 last:border-0'>
                  <span className='text-xs font-medium text-gray-800'>{c.display}</span>
                  <span className='text-[10px] text-gray-400'>{c.emails.length} parent email(s)</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Chips */}
        <div className='flex flex-wrap gap-1.5 mb-1.5 min-h-[34px] p-1.5 border border-gray-200 rounded-lg bg-gray-50/50'>
          {list.length === 0 && (
            <span className='text-[11px] text-gray-400 self-center px-1'>No recipients — add teachers, a class, or type an address below</span>
          )}
          {list.map(e => (
            <span key={e} className='flex items-center gap-1 bg-white border border-gray-200 rounded-full pl-2.5 pr-1 py-0.5 text-[11px] text-gray-700'>
              {e}
              <button type='button' onClick={() => removeEmail(field, e)} className='text-gray-300 hover:text-red-500'>
                <X size={11}/>
              </button>
            </span>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className='p-6 max-w-3xl'>
      {/* Header */}
      <div className='mb-6'>
        <div className='flex items-center gap-3 mb-1'>
          <Send size={20} className='text-primary'/>
          <h1 className='text-xl font-bold text-gray-900'>Send Email</h1>
        </div>
        <p className='text-sm text-gray-400 ml-9'>
          Compose a rich email to teachers and parents — with images, attachments, CC/BCC.
        </p>
      </div>

      {msg && (
        <div className={`flex items-center gap-2 px-4 py-3 rounded-xl mb-4 text-sm ${
          msgType === 'ok' ? 'bg-green-50 text-green-700 border border-green-100' : 'bg-red-50 text-red-600 border border-red-100'
        }`}>
          {msgType === 'ok' ? <CheckCircle2 size={15}/> : <AlertCircle size={15}/>}
          {msg}
        </div>
      )}

      <div className='bg-white border border-gray-100 rounded-2xl p-6 space-y-5'>

        {loadingDir ? (
          <div className='space-y-3 animate-pulse'>
            {[...Array(4)].map((_, i) => <div key={i} className='h-8 bg-gray-100 rounded'/>)}
          </div>
        ) : (
          <>
            {/* Subject */}
            <div>
              <label className='text-xs font-semibold text-gray-600 block mb-1'>Subject</label>
              <input value={subject} onChange={e => setSubject(e.target.value)}
                className='w-full px-3 py-2.5 rounded-lg border border-gray-200 text-sm font-medium'
                placeholder='e.g. Annual Day rehearsal schedule' />
            </div>

            {/* Recipients */}
            <div className='grid grid-cols-1 gap-4'>
              <ChipField field='to'/>
              <ChipField field='cc'/>
              <ChipField field='bcc'/>
            </div>

            {/* Manual address entry */}
            <div className='flex gap-2 items-end'>
              <div className='flex-1'>
                <label className='text-xs font-semibold text-gray-600 block mb-1'>
                  Type an address manually
                </label>
                <input value={manualAddr} onChange={e => setManualAddr(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addManual(); } }}
                  className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'
                  placeholder='name@email.com, another@email.com' />
              </div>
              <div className='relative'>
                <select value={manualEntry} onChange={e => setManualEntry(e.target.value as RecipientField)}
                  className='appearance-none px-3 py-2 pr-8 rounded-lg border border-gray-200 text-sm bg-white h-[38px]'>
                  <option value='to'>Add to To</option>
                  <option value='cc'>Add to CC</option>
                  <option value='bcc'>Add to BCC</option>
                </select>
                <ChevronDown size={13} className='absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none'/>
              </div>
              <button type='button' onClick={addManual}
                className='px-4 py-2 rounded-lg border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50 h-[38px]'>
                Add
              </button>
            </div>

            {/* Body */}
            <div>
              <label className='text-xs font-semibold text-gray-600 block mb-1.5'>Message</label>
              <RichTextEditor value={body} onChange={setBody}
                placeholder='Write your message — use the toolbar for formatting, colors and images'
                minHeight='240px'/>
            </div>

            {/* Attachments */}
            <div>
              <label className='text-xs font-semibold text-gray-600 block mb-1.5'>
                Attachments ({attachments.length}/10, max 10 MB each)
              </label>
              <label className='flex items-center justify-center gap-2 border-2 border-dashed border-gray-200 rounded-xl py-5 cursor-pointer hover:border-primary/40 hover:bg-primary/[0.02] transition-colors'>
                <Paperclip size={15} className='text-gray-400'/>
                <span className='text-xs text-gray-500 font-medium'>Click to attach files (PDF, images, documents)</span>
                <input type='file' multiple className='hidden' onChange={toggleAttachments}/>
              </label>
              {attachments.length > 0 && (
                <div className='mt-2 space-y-1.5'>
                  {attachments.map((f, i) => (
                    <div key={i} className='flex items-center justify-between bg-gray-50 border border-gray-100 rounded-lg px-3 py-2'>
                      <div className='flex items-center gap-2 min-w-0'>
                        <Paperclip size={12} className='text-gray-400 shrink-0'/>
                        <span className='text-xs text-gray-700 truncate'>{f.name}</span>
                      </div>
                      <div className='flex items-center gap-2 shrink-0'>
                        <span className='text-[10px] text-gray-400'>{(f.size / 1024).toFixed(0)} KB</span>
                        <button type='button' onClick={() => setAttachments(a => a.filter((_, j) => j !== i))}
                          className='text-gray-300 hover:text-red-500'>
                          <Trash2 size={13}/>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Info + send */}
            <div className='flex items-start gap-2 bg-blue-50 border border-blue-100 rounded-xl px-3 py-2.5'>
              <Info size={13} className='text-blue-500 mt-0.5 shrink-0'/>
              <p className='text-[11px] text-blue-700 leading-relaxed'>
                Sending to <strong>{totalRecipients} recipient{totalRecipients !== 1 ? 's' : ''}</strong> from the school mailbox.
                100 emails/day limit applies. BCC recipients are hidden from each other.
              </p>
            </div>

            <div className='flex gap-3'>
              <button type='button' onClick={() => setPreviewHtml(buildPreview())}
                disabled={!body || body === '<p></p>'}
                className='flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40 transition-colors'>
                Preview
              </button>
              <button type='button' onClick={doSend}
                disabled={sending || totalRecipients === 0 || !subject.trim() || !body || body === '<p></p>'}
                className='flex-1 py-2.5 rounded-xl bg-primary text-white text-sm font-semibold disabled:opacity-40 transition-colors flex items-center justify-center gap-2'>
                <Send size={13}/>
                {sending ? 'Sending...' : `Send to ${totalRecipients} recipient${totalRecipients !== 1 ? 's' : ''}`}
              </button>
            </div>
          </>
        )}
      </div>

      {/* Quick Sends — automated absence and daily summary emails (moved from Email Settings) */}
      <div className='bg-white border border-gray-100 rounded-2xl p-6 mt-5'>
        <div className='flex items-center gap-2 mb-1'>
          <Zap size={15} className='text-primary'/>
          <p className='text-sm font-semibold text-gray-700'>Quick Sends</p>
        </div>
        <p className='text-xs text-gray-400 mb-5'>
          Send the auto-generated absence notice or daily class summary for a class — preview first, then send.
        </p>

        <div className='grid grid-cols-2 gap-3 mb-3'>
          <div>
            <label className='text-xs font-medium text-gray-600 mb-1 flex items-center gap-1'>
              <CalendarDays size={11}/> Date
            </label>
            <input type='date' value={manualDate} onChange={e => setManualDate(e.target.value)}
              className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'/>
          </div>
          <div>
            <label className='text-xs font-medium text-gray-600 block mb-1'>Class Section</label>
            <div className='relative'>
              <select value={manualSection} onChange={e => setManualSection(e.target.value)}
                className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm appearance-none pr-8 bg-white'>
                {sections.map(s => (
                  <option key={s.id} value={s.id}>{s.class_name} {s.label}</option>
                ))}
              </select>
              <ChevronDown size={13} className='absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none'/>
            </div>
          </div>
        </div>

        <div className='grid grid-cols-2 gap-3'>
          <button onClick={() => openQuickPreview('absence')} disabled={!!quickLoading || !manualSection}
            className='py-2.5 px-3 rounded-xl border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40 transition-colors flex items-center justify-center gap-1.5'>
            <Eye size={13}/>
            {quickLoading === 'absence' ? 'Loading...' : 'Absence Notice'}
          </button>
          <button onClick={() => openQuickPreview('summary')} disabled={!!quickLoading || !manualSection}
            className='py-2.5 px-3 rounded-xl border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40 transition-colors flex items-center justify-center gap-1.5'>
            <Eye size={13}/>
            {quickLoading === 'summary' ? 'Loading...' : 'Class Summary'}
          </button>
        </div>
        <p className='text-[10px] text-gray-400 mt-2'>
          Absence notice goes to parents of absent children only. Class summary goes to all parents in the section.
          Recipients need a registered email address.
        </p>
      </div>

      {/* Quick send preview modal (absence/summary) */}
      {quickPreview && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4'>
          <div className='bg-white rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col max-h-[90vh]'>
            <div className='flex items-center justify-between px-5 py-4 border-b border-gray-100 shrink-0'>
              <div className='flex items-center gap-2'>
                <Eye size={16} className='text-primary'/>
                <div>
                  <p className='text-sm font-bold text-gray-900'>
                    {quickPreview.type === 'absence' ? 'Absence Notice Preview' : 'Class Summary Preview'}
                  </p>
                  {quickPreview && (
                    <p className='text-[11px] text-gray-400'>
                      {quickPreview.className} &bull; {new Date(quickPreview.date + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </p>
                  )}
                </div>
              </div>
              <button onClick={() => setQuickPreview(null)} className='text-gray-400 hover:text-gray-600'>
                <X size={18}/>
              </button>
            </div>

            <div className='flex-1 overflow-y-auto min-h-0 p-5 space-y-4'>
              {quickPreview.note ? (
                <div className='flex items-start gap-2 bg-amber-50 border border-amber-100 rounded-xl px-4 py-3'>
                  <Info size={14} className='text-amber-500 mt-0.5 shrink-0'/>
                  <p className='text-xs text-amber-700'>{quickPreview.note}</p>
                </div>
              ) : (
                <>
                  <div className='flex items-center justify-between bg-gray-50 border border-gray-100 rounded-xl px-4 py-3'>
                    <div>
                      <p className='text-xs text-gray-400 uppercase tracking-wide font-bold'>Recipients (BCC)</p>
                      <p className='text-sm font-semibold text-gray-800 mt-0.5'>{quickPreview.recipient_count} email(s)</p>
                    </div>
                    {quickPreview.absent_children && quickPreview.absent_children.length > 0 && (
                      <p className='text-[11px] text-gray-500 max-w-[50%] truncate'>
                        Absent: {quickPreview.absent_children.join(', ')}
                      </p>
                    )}
                  </div>
                  <div className='bg-blue-50 border border-blue-100 rounded-xl px-4 py-3'>
                    <p className='text-[10px] text-blue-400 uppercase tracking-wide font-bold mb-1'>Subject</p>
                    <p className='text-xs text-blue-800 font-medium'>{quickPreview.subject}</p>
                  </div>
                  <div>
                    <p className='text-[10px] text-gray-400 uppercase tracking-wide font-bold mb-2'>
                      Email body (as parents will see it)
                    </p>
                    <iframe srcDoc={quickPreview.html} title='Preview' sandbox='allow-popups allow-popups-to-escape-sandbox'
                      className='w-full h-[400px] border border-gray-200 rounded-xl bg-white'/>
                  </div>
                </>
              )}
            </div>

            <div className='px-5 py-4 border-t border-gray-100 shrink-0 flex items-center justify-between gap-3'>
              <button onClick={() => setQuickPreview(null)}
                className='px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50 transition-colors'>
                Cancel
              </button>
              <button onClick={confirmQuickSend}
                disabled={quickSending || quickPreview.recipient_count === 0}
                className='px-6 py-2.5 rounded-xl bg-primary text-white text-sm font-semibold disabled:opacity-40 transition-colors flex items-center gap-2'>
                <Send size={13}/>
                {quickSending ? 'Sending...' : quickPreview.recipient_count === 0
                  ? 'No recipients'
                  : `Send to ${quickPreview.recipient_count} email(s)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Preview modal */}
      {previewHtml !== null && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4'>
          <div className='bg-white rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col max-h-[90vh]'>
            <div className='flex items-center justify-between px-5 py-4 border-b border-gray-100 shrink-0'>
              <p className='text-sm font-bold text-gray-900'>Email Preview</p>
              <button onClick={() => setPreviewHtml(null)} className='text-gray-400 hover:text-gray-600'>
                <X size={18}/>
              </button>
            </div>
            <div className='flex-1 overflow-y-auto p-4'>
              <iframe srcDoc={previewHtml} title='Preview' sandbox='allow-popups allow-popups-to-escape-sandbox'
                className='w-full h-[500px] border border-gray-200 rounded-xl bg-white'/>
            </div>
            <div className='px-5 py-4 border-t border-gray-100 shrink-0 flex items-center justify-between'>
              <p className='text-xs text-gray-400'>
                {totalRecipients} recipient{totalRecipients !== 1 ? 's' : ''} &bull; {attachments.length} attachment{attachments.length !== 1 ? 's' : ''}
              </p>
              <div className='flex gap-2'>
                <button onClick={() => setPreviewHtml(null)}
                  className='px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50'>
                  Back to edit
                </button>
                <button onClick={() => { setPreviewHtml(null); doSend(); }} disabled={sending}
                  className='px-6 py-2.5 rounded-xl bg-primary text-white text-sm font-semibold disabled:opacity-40 flex items-center gap-2'>
                  <Send size={13}/> Send now
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
