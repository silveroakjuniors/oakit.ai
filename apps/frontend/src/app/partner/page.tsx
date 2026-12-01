'use client';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { API_BASE } from '@/lib/api';

interface ChecklistItem {
  id: string; category: string; title: string; description: string;
  owner: string; is_required: boolean; status: string; assigned_to_partner: boolean;
  due_date: string;
  input_required: boolean; input_label?: string; input_value?: string; input_submitted_at?: string;
  signoff_required: boolean; digitally_signed_at?: string;
  physical_doc_required: boolean; physical_doc_received_at?: string;
  franchisor_approved_at?: string;
}
interface Project {
  id: string; name: string; city: string; status: string;
  expected_launch_date: string; franchise_id: string; checklist: ChecklistItem[];
}
interface Doc {
  id: string; file_name: string; file_size_bytes: number; document_kind: string;
  created_at: string; checklist_item_title?: string; stored_in_drive?: boolean; drive_link?: string;
}

const STATUS_COLOR: Record<string,string> = {
  pending:'bg-gray-100 text-gray-500', in_progress:'bg-blue-100 text-blue-700',
  completed:'bg-green-100 text-green-700', blocked:'bg-red-100 text-red-600',
  not_applicable:'bg-gray-50 text-gray-300',
};
const DOC_KINDS = [
  { value: 'upload', label: 'Document' },
  { value: 'creative', label: 'Creative / Asset' },
  { value: 'physical_signed', label: 'Physically Signed Doc (after digital sign-off)' },
];

export default function PartnerDashboard() {
  const router = useRouter();
  const [partnerName, setPartnerName] = useState('');
  const [project, setProject] = useState<Project | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState<string | null>(null);
  const [tab, setTab] = useState<'tasks' | 'documents'>('tasks');
  const [msg, setMsg] = useState('');

  // upload state
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploadForm, setUploadForm] = useState({ kind: 'upload', checklist_item_id: '', notes: '' });
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState('');

  // per-item input / signoff state
  const [inputItem, setInputItem] = useState<ChecklistItem | null>(null);
  const [inputValue, setInputValue] = useState('');
  const [signing, setSigning] = useState<ChecklistItem | null>(null);

  function token() { return localStorage.getItem('partner_token') || ''; }

  function logout() {
    localStorage.removeItem('partner_token');
    localStorage.removeItem('partner_name');
    router.push('/partner/login');
  }

  useEffect(() => {
    const t = token();
    const n = localStorage.getItem('partner_name') || '';
    setPartnerName(n);
    if (!t) { router.push('/partner/login'); return; }
    (async () => {
      try {
        const r = await fetch(`${API_BASE}/api/v1/partner/project`, { headers: { Authorization: `Bearer ${t}` } });
        if (r.status === 401) { router.push('/partner/login'); return; }
        if (r.ok) setProject(await r.json());
      } catch {} finally { setLoading(false); }
    })();
  }, []);

  async function refreshProject() {
    const t = token();
    const r = await fetch(`${API_BASE}/api/v1/partner/project`, { headers: { Authorization: `Bearer ${t}` } });
    if (r.ok) setProject(await r.json());
    if (project) await loadDocs(project.id, t);
  }

  async function loadDocs(projectId: string, t?: string) {
    const tok = t || token();
    try {
      const r = await fetch(`${API_BASE}/api/v1/partner/documents/${projectId}`, { headers: { Authorization: `Bearer ${tok}` } });
      if (r.ok) setDocs(await r.json());
    } catch {}
  }

  useEffect(() => { if (project) loadDocs(project.id); }, [project?.id]);

  async function call(itemId: string, action: 'input' | 'signoff', body?: any) {
    setUpdating(itemId); setMsg('');
    try {
      const r = await fetch(`${API_BASE}/api/v1/partner/checklist/${itemId}/${action}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {}),
      });
      const d = await r.json();
      if (!r.ok) setMsg(d.error || 'Failed');
      else { setMsg(d.message || 'Done'); await refreshProject(); }
    } catch {} finally { setUpdating(null); }
  }

  async function updateTask(itemId: string, status: string) {
    setUpdating(itemId); setMsg('');
    try {
      const r = await fetch(`${API_BASE}/api/v1/partner/checklist/${itemId}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status })
      });
      const d = await r.json();
      if (!r.ok) setMsg(d.error || 'Failed');
      else await refreshProject();
    } catch {} finally { setUpdating(null); }
  }

  async function uploadDoc() {
    const file = fileRef.current?.files?.[0];
    if (!file || !project) { setUploadMsg('Please select a file'); return; }
    setUploading(true); setUploadMsg('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('document_kind', uploadForm.kind);
      if (uploadForm.notes) fd.append('notes', uploadForm.notes);
      if (uploadForm.checklist_item_id) fd.append('checklist_item_id', uploadForm.checklist_item_id);
      const r = await fetch(`${API_BASE}/api/v1/partner/documents/${project.id}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token()}` },
        body: fd,
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Upload failed');
      setUploadMsg(`${file.name} uploaded${d.stored_in_drive ? ' to Google Drive' : ''}`);
      if (fileRef.current) fileRef.current.value = '';
      await loadDocs(project.id);
      await refreshProject();
    } catch (e: any) { setUploadMsg(e.message); }
    finally { setUploading(false); }
  }

  if (loading) return <div className='min-h-screen flex items-center justify-center'><div className='w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin'/></div>;

  const myItems = project?.checklist?.filter(i => i.assigned_to_partner || i.owner === 'franchisee' || i.owner === 'both') || [];
  const done = myItems.filter(i => i.status === 'completed').length;
  const pct = myItems.length > 0 ? Math.round(done / myItems.length * 100) : 0;
  const categories = [...new Set(myItems.map(i => i.category))];
  const grouped: Record<string,ChecklistItem[]> = {};
  myItems.forEach(i => { (grouped[i.category] = grouped[i.category] || []).push(i); });
  const needsSignoff = myItems.filter(i => i.signoff_required && !i.digitally_signed_at);

  if (!project) return (
    <div className='min-h-screen bg-gray-50'>
      <header className='bg-white border-b border-gray-100 px-4 py-3 flex items-center justify-between'>
        <div><p className='text-sm font-bold text-gray-900'>Silver Oak Juniors</p><p className='text-[10px] text-gray-400'>Partner Portal</p></div>
        <button onClick={logout} className='text-xs text-gray-400 hover:text-gray-600 px-3 py-1.5 rounded-lg hover:bg-gray-100'>Sign out</button>
      </header>
      <div className='p-4 max-w-3xl mx-auto py-16 text-center'>
        <h2 className='text-lg font-bold text-gray-900'>No project assigned yet</h2>
        <p className='text-sm text-gray-400 mt-1'>You will see your onboarding tasks here once a project is assigned.</p>
      </div>
    </div>
  );

  return (
    <div className='min-h-screen bg-gray-50'>
      <header className='bg-white border-b border-gray-100 px-4 py-3 sticky top-0 z-10 flex items-center justify-between'>
        <div>
          <p className='text-sm font-bold text-gray-900'>Silver Oak Juniors</p>
          <p className='text-[10px] text-gray-400'>Partner Portal</p>
        </div>
        <div className='flex items-center gap-3'>
          <span className='text-xs text-gray-500 hidden sm:block'>{partnerName}</span>
          <button onClick={logout} className='text-xs text-gray-400 hover:text-gray-600 px-3 py-1.5 rounded-lg hover:bg-gray-100'>Sign out</button>
        </div>
      </header>

      <div className='p-4 max-w-3xl mx-auto'>
        <div className='mb-4'>
          <h1 className='text-lg font-bold text-gray-900'>{project.name}</h1>
          {project.city && <p className='text-xs text-gray-400'>{project.city}</p>}
        </div>

        {needsSignoff.length > 0 && (
          <div className='bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 mb-4 text-xs text-amber-800'>
            {needsSignoff.length} item{needsSignoff.length > 1 ? 's' : ''} await your digital sign-off.
          </div>
        )}
        {msg && <div className='bg-blue-50 border border-blue-100 rounded-xl px-4 py-2 mb-4 text-xs text-blue-700'>{msg}</div>}

        <div className='bg-white border border-gray-100 rounded-2xl p-4 mb-4'>
          <div className='flex items-center justify-between mb-2'>
            <p className='text-xs font-semibold text-gray-600'>Your Progress</p>
            <span className='text-sm font-bold text-primary'>{pct}%</span>
          </div>
          <div className='h-2 bg-gray-100 rounded-full overflow-hidden'>
            <div className='h-full bg-primary rounded-full transition-all' style={{width:pct+'%'}}/>
          </div>
          <p className='text-xs text-gray-400 mt-1.5'>{done} of {myItems.length} tasks completed</p>
        </div>

        <div className='flex border-b border-gray-100 mb-4'>
          <button onClick={() => setTab('tasks')} className={`px-5 py-2.5 text-sm font-semibold border-b-2 -mb-px ${tab==='tasks'?'border-primary text-primary':'border-transparent text-gray-400'}`}>Tasks ({myItems.length})</button>
          <button onClick={() => setTab('documents')} className={`px-5 py-2.5 text-sm font-semibold border-b-2 -mb-px ${tab==='documents'?'border-primary text-primary':'border-transparent text-gray-400'}`}>Documents ({docs.length})</button>
        </div>

        {tab === 'tasks' && (
          <div className='space-y-4'>
            {Object.entries(grouped).map(([cat, items]) => (
              <div key={cat} className='bg-white border border-gray-100 rounded-2xl overflow-hidden'>
                <div className='px-4 py-3 bg-gray-50 border-b border-gray-100 flex items-center justify-between'>
                  <h3 className='text-xs font-bold text-gray-700 uppercase tracking-wide'>{cat}</h3>
                  <span className='text-[10px] text-gray-400'>{items.filter(i=>i.status==='completed').length}/{items.length}</span>
                </div>
                <div className='divide-y divide-gray-50'>
                  {items.map(item => (
                    <div key={item.id} className={'px-4 py-3.5 ' + (item.franchisor_approved_at ? 'bg-green-50/30' : '')}>
                      <div className='flex items-start gap-3'>
                        <button
                          onClick={() => updateTask(item.id, item.status === 'completed' ? 'in_progress' : 'completed')}
                          disabled={updating === item.id}
                          className={'mt-0.5 w-5 h-5 rounded-full border-2 shrink-0 flex items-center justify-center transition-all '
                            + (item.status === 'completed' ? 'bg-primary border-primary' : 'border-gray-300 hover:border-primary')}>
                          {item.status === 'completed' && (
                            <svg className='w-3 h-3 text-white' fill='none' viewBox='0 0 12 12'><path d='M2 6l3 3 5-5' stroke='currentColor' strokeWidth='1.8' strokeLinecap='round' strokeLinejoin='round'/></svg>
                          )}
                        </button>
                        <div className='flex-1 min-w-0'>
                          <div className='flex items-center gap-2 flex-wrap'>
                            <p className={'text-sm font-medium ' + (item.status === 'completed' ? 'line-through text-gray-400' : 'text-gray-800')}>{item.title}</p>
                            {item.signoff_required && <span className='text-[10px] px-1.5 py-0.5 rounded-full font-semibold bg-purple-50 text-purple-700'>Sign-off</span>}
                            {item.input_required && <span className='text-[10px] px-1.5 py-0.5 rounded-full font-semibold bg-indigo-50 text-indigo-700'>Input</span>}
                            {item.physical_doc_required && <span className='text-[10px] px-1.5 py-0.5 rounded-full font-semibold bg-orange-50 text-orange-700'>Physical</span>}
                            {item.franchisor_approved_at && <span className='text-[10px] px-1.5 py-0.5 rounded-full font-semibold bg-green-100 text-green-700'>Approved</span>}
                          </div>
                          {item.description && <p className='text-xs text-gray-400 mt-0.5'>{item.description}</p>}

                          {/* Input box */}
                          {item.input_required && (
                            <div className='mt-2'>
                              {item.input_value ? (
                                <div className='rounded-lg bg-indigo-50/60 border border-indigo-100 px-3 py-2'>
                                  <p className='text-[10px] font-semibold text-indigo-600 uppercase'>{item.input_label || 'Your Input'}</p>
                                  <p className='text-xs text-gray-700 mt-0.5 whitespace-pre-wrap'>{item.input_value}</p>
                                  <p className='text-[9px] text-gray-400 mt-0.5'>Submitted — awaiting franchisor review</p>
                                </div>
                              ) : (
                                <button onClick={() => { setInputItem(item); setInputValue(item.input_value || ''); }}
                                  className='text-xs px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700'>
                                  Provide {item.input_label || 'Input'}
                                </button>
                              )}
                            </div>
                          )}

                          {/* Digital sign-off */}
                          {item.signoff_required && !item.digitally_signed_at && (
                            <button onClick={() => setSigning(item)} disabled={updating === item.id}
                              className='mt-2 text-xs px-3 py-1.5 rounded-lg bg-purple-600 text-white font-semibold hover:bg-purple-700'>
                              Sign Off Digitally
                            </button>
                          )}
                          {item.signoff_required && item.digitally_signed_at && (
                            <p className='text-[10px] text-green-700 mt-1.5 font-medium'>
                              Digitally signed on {new Date(item.digitally_signed_at).toLocaleDateString('en-IN')}
                              {item.physical_doc_required && !item.physical_doc_received_at && ' — upload the physical signed document in the Documents tab'}
                              {item.physical_doc_required && item.physical_doc_received_at && ' — physical copy received'}
                            </p>
                          )}
                        </div>
                        <span className={'text-[10px] px-1.5 py-0.5 rounded-full font-semibold capitalize shrink-0 ' + (STATUS_COLOR[item.status] || 'bg-gray-100')}>
                          {item.status.replace('_',' ')}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'documents' && (
          <div className='space-y-4'>
            <div className='bg-white border border-gray-100 rounded-2xl p-5'>
              <h3 className='text-sm font-bold text-gray-800 mb-3'>Upload Document or Creative</h3>
              {uploadMsg && <div className={`text-xs rounded-lg px-3 py-2 mb-3 ${uploadMsg.includes('uploaded') ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'}`}>{uploadMsg}</div>}
              <div className='space-y-3'>
                <input ref={fileRef} type='file'
                  accept='.pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp,.mp4'
                  className='w-full text-xs text-gray-600'/>
                <select value={uploadForm.kind} onChange={e => setUploadForm(f => ({...f, kind: e.target.value}))}
                  className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'>
                  {DOC_KINDS.map(k => <option key={k.value} value={k.value}>{k.label}</option>)}
                </select>
                <select value={uploadForm.checklist_item_id} onChange={e => setUploadForm(f => ({...f, checklist_item_id: e.target.value}))}
                  className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'>
                  <option value=''>Not linked to a task</option>
                  {myItems.map(i => <option key={i.id} value={i.id}>{i.title}</option>)}
                </select>
                <input value={uploadForm.notes} onChange={e => setUploadForm(f => ({...f, notes: e.target.value}))}
                  placeholder='Notes (optional)' className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'/>
                <button onClick={uploadDoc} disabled={uploading}
                  className='w-full py-2.5 rounded-xl bg-primary text-white text-sm font-semibold disabled:opacity-50'>
                  {uploading ? 'Uploading...' : 'Upload'}
                </button>
              </div>
            </div>

            {docs.length > 0 && (
              <div className='space-y-2'>
                {docs.map(doc => (
                  <div key={doc.id} className='bg-white border border-gray-100 rounded-xl px-4 py-3 flex items-center gap-3'>
                    <div className='w-9 h-9 rounded-lg bg-gray-100 flex items-center justify-center shrink-0'>
                      <svg className='w-5 h-5 text-gray-500' fill='none' viewBox='0 0 24 24' stroke='currentColor' strokeWidth='1.5'><path strokeLinecap='round' strokeLinejoin='round' d='M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z'/></svg>
                    </div>
                    <div className='flex-1 min-w-0'>
                      <p className='text-sm font-medium text-gray-800 truncate'>{doc.file_name}</p>
                      <div className='flex gap-2 items-center mt-0.5'>
                        <span className='text-[10px] px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 font-semibold capitalize'>{doc.document_kind}</span>
                        <span className='text-[10px] text-gray-400'>{new Date(doc.created_at).toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Input modal */}
      {inputItem && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4'>
          <div className='bg-white rounded-2xl shadow-2xl w-full max-w-sm p-5'>
            <h3 className='text-sm font-bold text-gray-900 mb-1'>{inputItem.input_label || 'Provide Input'}</h3>
            <p className='text-xs text-gray-400 mb-3'>{inputItem.title}</p>
            <textarea value={inputValue} onChange={e => setInputValue(e.target.value)} rows={4}
              className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm resize-none'
              placeholder='Enter details...'/>
            <div className='flex gap-2 mt-3'>
              <button onClick={() => setInputItem(null)} className='flex-1 py-2 rounded-xl border border-gray-200 text-sm text-gray-600'>Cancel</button>
              <button onClick={() => { call(inputItem.id, 'input', { input_value: inputValue }); setInputItem(null); }}
                disabled={!inputValue.trim()} className='flex-1 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold disabled:opacity-50'>Submit</button>
            </div>
          </div>
        </div>
      )}

      {/* Sign-off confirm modal */}
      {signing && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4'>
          <div className='bg-white rounded-2xl shadow-2xl w-full max-w-sm p-5'>
            <h3 className='text-sm font-bold text-gray-900 mb-1'>Digital Sign-Off</h3>
            <p className='text-xs text-gray-500 mb-1'>{signing.title}</p>
            <p className='text-[11px] text-gray-400 mb-4'>
              By signing off you confirm that the information and documents for this item are accurate.
              {signing.physical_doc_required ? ' After signing, you will be able to upload the physically signed document.' : ''}
              Your sign-off is recorded with your name, email and timestamp.
            </p>
            <div className='flex gap-2'>
              <button onClick={() => setSigning(null)} className='flex-1 py-2 rounded-xl border border-gray-200 text-sm text-gray-600'>Cancel</button>
              <button onClick={() => { call(signing.id, 'signoff'); setSigning(null); }}
                className='flex-1 py-2 rounded-xl bg-purple-600 text-white text-sm font-semibold'>Sign Off</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
