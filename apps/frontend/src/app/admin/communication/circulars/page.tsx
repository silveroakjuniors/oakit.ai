'use client';
import { useState, useEffect } from 'react';
import { apiGet, apiPost, apiDelete } from '@/lib/api';
import { getToken } from '@/lib/auth';
import RichTextEditor from '@/components/RichTextEditor';
import {
  FileSpreadsheet, Plus, X, Trash2, CheckCircle2, AlertCircle,
  Mail, Eye, ChevronDown, Users,
} from 'lucide-react';

interface ClassOption {
  section_id: string; class_name: string; label: string; display: string; emails: string[];
}
interface Circular {
  id: string; title: string; body_html: string;
  audience_classes: string[]; also_email: boolean;
  created_at: string; created_by_name?: string;
  read_count?: number;
}

export default function CircularsPage() {
  const token = getToken() || '';
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [circulars, setCirculars] = useState<Circular[]>([]);
  const [loading, setLoading] = useState(true);

  // Compose state
  const [composing, setComposing] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]);
  const [allClasses, setAllClasses] = useState(true);
  const [alsoEmail, setAlsoEmail] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const [msg, setMsg] = useState('');
  const [msgType, setMsgType] = useState<'ok' | 'err'>('ok');

  // View modal
  const [viewing, setViewing] = useState<Circular | null>(null);

  async function load() {
    setLoading(true);
    try {
      const [d, c] = await Promise.all([
        apiGet<{ teachers: any[]; classes: ClassOption[] }>('/api/v1/admin/communication/recipients', token),
        apiGet<Circular[]>('/api/v1/admin/communication/circulars', token),
      ]);
      setClasses(d.classes || []);
      setCirculars(Array.isArray(c) ? c : []);
    } catch (e: any) {
      setMsg(e?.message || 'Failed to load'); setMsgType('err');
    } finally { setLoading(false); }
  }

  useEffect(() => { load(); }, []);

  function toggleClass(sectionId: string) {
    setSelectedClasses(prev =>
      prev.includes(sectionId) ? prev.filter(s => s !== sectionId) : [...prev, sectionId]
    );
  }

  async function publish() {
    if (!title.trim()) { setMsg('Enter a circular title'); setMsgType('err'); return; }
    if (!body.trim() || body === '<p></p>') { setMsg('Write the circular body'); setMsgType('err'); return; }
    const targets = allClasses ? classes.map(c => c.section_id) : selectedClasses;
    if (targets.length === 0) { setMsg('Select at least one class'); setMsgType('err'); return; }

    setPublishing(true); setMsg('');
    try {
      const r = await apiPost<Circular>('/api/v1/admin/communication/circulars', {
        title: title.trim(),
        body_html: body,
        audience_classes: targets,
        also_email: alsoEmail,
      }, token);
      setMsg(`Circular published${(r as any).emailed ? ` and emailed to ${(r as any).emailed} parent(s)` : ''}`);
      setMsgType('ok');
      setComposing(false); setTitle(''); setBody('');
      setSelectedClasses([]); setAllClasses(true); setAlsoEmail(false);
      load();
    } catch (e: any) {
      setMsg(e?.message || 'Failed to publish'); setMsgType('err');
    } finally { setPublishing(false); }
  }

  async function remove(id: string) {
    if (!confirm('Delete this circular? Parents and teachers will no longer see it.')) return;
    try {
      await apiDelete(`/api/v1/admin/communication/circulars/${id}`, token);
      setCirculars(c => c.filter(x => x.id !== id));
    } catch (e: any) { setMsg(e?.message || 'Delete failed'); setMsgType('err'); }
  }

  const classById = new Map(classes.map(c => [c.section_id, c]));

  return (
    <div className='p-6 max-w-3xl'>
      {/* Header */}
      <div className='mb-6 flex items-start justify-between'>
        <div>
          <div className='flex items-center gap-3 mb-1'>
            <FileSpreadsheet size={20} className='text-primary'/>
            <h1 className='text-xl font-bold text-gray-900'>Circulars</h1>
          </div>
          <p className='text-sm text-gray-400 ml-9'>
            Publish notices to parent and teacher portals, targeted by class.
          </p>
        </div>
        {!composing && (
          <button onClick={() => setComposing(true)}
            className='flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white text-sm font-semibold hover:opacity-90 transition-opacity'>
            <Plus size={14}/> New Circular
          </button>
        )}
      </div>

      {msg && (
        <div className={`flex items-center gap-2 px-4 py-3 rounded-xl mb-4 text-sm ${
          msgType === 'ok' ? 'bg-green-50 text-green-700 border border-green-100' : 'bg-red-50 text-red-600 border border-red-100'
        }`}>
          {msgType === 'ok' ? <CheckCircle2 size={15}/> : <AlertCircle size={15}/>}
          {msg}
        </div>
      )}

      {/* Compose panel */}
      {composing && (
        <div className='bg-white border border-gray-100 rounded-2xl p-6 space-y-4 mb-5'>
          <div className='flex items-center justify-between'>
            <p className='text-sm font-bold text-gray-800'>New Circular</p>
            <button onClick={() => setComposing(false)} className='text-gray-400 hover:text-gray-600'>
              <X size={18}/>
            </button>
          </div>

          <div>
            <label className='text-xs font-semibold text-gray-600 block mb-1'>Title</label>
            <input value={title} onChange={e => setTitle(e.target.value)}
              className='w-full px-3 py-2.5 rounded-lg border border-gray-200 text-sm font-medium'
              placeholder='e.g. Annual Day — Dec 20, dress code and timings' />
          </div>

          <div>
            <label className='text-xs font-semibold text-gray-600 block mb-1.5'>Body</label>
            <RichTextEditor value={body} onChange={setBody}
              placeholder='Write the circular — formatting, colors and images supported'
              minHeight='200px'/>
          </div>

          {/* Audience */}
          <div>
            <div className='flex items-center justify-between mb-2'>
              <label className='text-xs font-semibold text-gray-600'>Audience — classes</label>
              <label className='flex items-center gap-2 text-xs text-gray-600'>
                <input type='checkbox' checked={allClasses}
                  onChange={e => setAllClasses(e.target.checked)} className='w-3.5 h-3.5 accent-primary'/>
                All classes
              </label>
            </div>
            {!allClasses && (
              <div className='flex flex-wrap gap-2'>
                {classes.map(c => {
                  const on = selectedClasses.includes(c.section_id);
                  return (
                    <button key={c.section_id} type='button' onClick={() => toggleClass(c.section_id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                        on ? 'bg-primary text-white border-primary' : 'bg-white text-gray-600 border-gray-200 hover:border-primary/40'
                      }`}>
                      {c.display}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Also email */}
          <label className='flex items-start gap-3 bg-amber-50 border border-amber-100 rounded-xl px-4 py-3 cursor-pointer'>
            <input type='checkbox' checked={alsoEmail}
              onChange={e => setAlsoEmail(e.target.checked)} className='w-4 h-4 accent-amber-500 mt-0.5'/>
            <span>
              <span className='text-xs font-semibold text-gray-800 flex items-center gap-1.5'>
                <Mail size={12} className='text-amber-500'/> Also send by email
              </span>
              <span className='text-[11px] text-gray-500 block mt-0.5'>
                Emails the circular to all registered parents in the selected classes (uses the daily email budget).
              </span>
            </span>
          </label>

          <div className='flex gap-3'>
            <button onClick={() => setComposing(false)}
              className='flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50'>
              Cancel
            </button>
            <button onClick={publish} disabled={publishing}
              className='flex-1 py-2.5 rounded-xl bg-primary text-white text-sm font-semibold disabled:opacity-40'>
              {publishing ? 'Publishing...' : 'Publish Circular'}
            </button>
          </div>
        </div>
      )}

      {/* History list */}
      {loading ? (
        <div className='flex justify-center py-16'>
          <div className='w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin'/>
        </div>
      ) : circulars.length === 0 ? (
        <div className='bg-white border border-gray-100 rounded-2xl py-16 flex flex-col items-center gap-3'>
          <FileSpreadsheet size={32} className='text-gray-200'/>
          <p className='text-sm text-gray-400'>No circulars yet</p>
          <button onClick={() => setComposing(true)}
            className='text-xs font-semibold text-primary hover:underline'>
            Publish the first one
          </button>
        </div>
      ) : (
        <div className='space-y-3'>
          {circulars.map(c => (
            <div key={c.id} className='bg-white border border-gray-100 rounded-2xl p-5'>
              <div className='flex items-start justify-between gap-3'>
                <div className='min-w-0'>
                  <p className='text-sm font-bold text-gray-900'>{c.title}</p>
                  <p className='text-[11px] text-gray-400 mt-1'>
                    {new Date(c.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                    {c.created_by_name ? ` by ${c.created_by_name}` : ''}
                    {c.also_email ? ' • emailed' : ''}
                    {typeof c.read_count === 'number' ? ` • ${c.read_count} read` : ''}
                  </p>
                  <div className='flex flex-wrap gap-1 mt-2'>
                    {(c.audience_classes || []).slice(0, 6).map(sid => {
                      const cls = classById.get(sid);
                      if (!cls) return null;
                      return (
                        <span key={sid} className='text-[10px] bg-gray-100 text-gray-600 rounded-full px-2 py-0.5'>
                          {cls.display}
                        </span>
                      );
                    })}
                    {(c.audience_classes || []).length > 6 && (
                      <span className='text-[10px] text-gray-400'>+{c.audience_classes.length - 6} more</span>
                    )}
                  </div>
                </div>
                <div className='flex items-center gap-1 shrink-0'>
                  <button onClick={() => setViewing(c)} className='text-gray-300 hover:text-primary' title='View'>
                    <Eye size={15}/>
                  </button>
                  <button onClick={() => remove(c.id)} className='text-gray-300 hover:text-red-500' title='Delete'>
                    <Trash2 size={15}/>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* View modal */}
      {viewing && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4'>
          <div className='bg-white rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col max-h-[85vh]'>
            <div className='flex items-center justify-between px-5 py-4 border-b border-gray-100 shrink-0'>
              <div>
                <p className='text-sm font-bold text-gray-900'>{viewing.title}</p>
                <p className='text-[11px] text-gray-400'>
                  {new Date(viewing.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}
                </p>
              </div>
              <button onClick={() => setViewing(null)} className='text-gray-400 hover:text-gray-600'>
                <X size={18}/>
              </button>
            </div>
            <div className='flex-1 overflow-y-auto px-5 py-4'>
              <div className='prose prose-sm max-w-none' dangerouslySetInnerHTML={{ __html: viewing.body_html }}/>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
