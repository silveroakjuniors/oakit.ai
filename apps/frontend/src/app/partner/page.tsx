'use client';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { API_BASE } from '@/lib/api';
import OakitLogo from '@/components/OakitLogo';
import { Paperclip, X, CheckCircle2, AlertCircle, PenLine, FileText, Palette, Plus } from 'lucide-react';

// ── Types ─────────────────────────────────────────────────────────────────────
interface ChecklistItem {
  id: string; category: string; title: string; description: string;
  owner: string; is_required: boolean; status: string; assigned_to_partner: boolean;
  due_date: string; assigned_at: string; started_at?: string;
  input_required: boolean; input_label?: string; input_value?: string; input_submitted_at?: string;
  signoff_required: boolean; digitally_signed_at?: string;
  physical_doc_required: boolean; physical_doc_received_at?: string;
  franchisor_approved_at?: string;
}
interface Project {
  id: string; name: string; city: string; status: string;
  expected_launch_date: string; franchise_id: string;
  checklist: ChecklistItem[];
}
interface Doc {
  id: string; file_name: string; file_size_bytes: number; document_kind: string;
  created_at: string; checklist_item_id?: string;
}
interface CreativeRequest {
  id: string; creative_type: string; custom_type_label?: string; title: string;
  specifications: Record<string,string>; notes?: string; status: string;
  requested_at: string; delivered_at?: string;
  delivered_files: { id: string; file_name: string }[];
}

const STATUS_COLOR: Record<string,string> = {
  pending: 'bg-gray-100 text-gray-500',
  in_progress: 'bg-blue-100 text-blue-700',
  completed: 'bg-green-100 text-green-700',
  blocked: 'bg-red-100 text-red-600',
  not_applicable: 'bg-gray-50 text-gray-300',
};
const STATUS_LABELS: Record<string,string> = {
  pending: 'Not Started', in_progress: 'In Progress',
  completed: 'Completed', blocked: 'Changes Needed', not_applicable: 'N/A',
};
const OWNER_LABEL: Record<string,string> = {
  franchisor: 'Silver Oak Juniors', franchisee: 'Your responsibility', both: 'Both parties',
};
const OWNER_COLOR: Record<string,string> = {
  franchisor: 'text-primary', franchisee: 'text-amber-700', both: 'text-purple-700',
};

// Creative type catalogue
const CREATIVE_TYPES = [
  { value: 'board_design',           label: 'Board Design' },
  { value: 'flyer_design',           label: 'Flyer Design' },
  { value: 'brochure_design',        label: 'Brochure Design' },
  { value: 'admission_open_flyer',   label: 'Admission Open Flyer' },
  { value: 'launching_soon_flyer',   label: 'Launching Soon Flyer' },
  { value: 'opening_invitation',     label: 'Opening Invitation Card' },
  { value: 'welcome_letter_parents', label: 'Welcome Letter for Parents' },
  { value: 'social_media_post',      label: 'Social Media Post' },
  { value: 'banner_design',          label: 'Banner Design' },
  { value: 'custom',                 label: 'Custom Design Request' },
];

const CREATIVE_STATUS_COLOR: Record<string,string> = {
  requested:        'bg-amber-50 text-amber-700',
  acknowledged:     'bg-blue-50 text-blue-700',
  in_progress:      'bg-indigo-50 text-indigo-700',
  review:           'bg-purple-50 text-purple-700',
  delivered:        'bg-green-100 text-green-700',
  revision_needed:  'bg-red-50 text-red-600',
  closed:           'bg-gray-100 text-gray-500',
};

// ── Inline upload component per task ──────────────────────────────────────────
function TaskUploadPanel({
  item, projectId, onUploaded,
}: {
  item: ChecklistItem; projectId: string; onUploaded: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState(() => {
    if (item.physical_doc_required && item.digitally_signed_at) return 'physical_signed';
    return 'upload';
  });

  function token() { return localStorage.getItem('partner_token') || ''; }

  async function upload() {
    const file = fileRef.current?.files?.[0];
    if (!file) { setMsg('Select a file first'); return; }
    setUploading(true); setMsg('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('document_kind', kind);
      fd.append('checklist_item_id', item.id);
      const r = await fetch(`${API_BASE}/api/v1/partner/documents/${projectId}`, {
        method: 'POST', headers: { Authorization: `Bearer ${token()}` }, body: fd,
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Upload failed');
      setMsg(file.name + (d.stored_in_drive ? ' saved to Drive' : ' uploaded'));
      if (fileRef.current) fileRef.current.value = '';
      setOpen(false);
      onUploaded();
    } catch (e: any) { setMsg(e.message); }
    finally { setUploading(false); }
  }

  return (
    <div className='mt-2'>
      {!open ? (
        <button onClick={() => setOpen(true)}
          className='flex items-center gap-1.5 text-xs text-gray-500 hover:text-primary font-medium transition-colors'>
          <Paperclip size={12} />
          Attach document
          {item.physical_doc_required && item.digitally_signed_at && !item.physical_doc_received_at && (
            <span className='text-[10px] px-1.5 py-0.5 rounded-full bg-orange-50 text-orange-600 font-semibold ml-1'>Physical required</span>
          )}
        </button>
      ) : (
        <div className='mt-2 bg-gray-50 border border-gray-200 rounded-xl p-3 space-y-2'>
          <div className='flex items-center justify-between'>
            <p className='text-xs font-semibold text-gray-700'>Attach to: {item.title}</p>
            <button onClick={() => { setOpen(false); setMsg(''); }} className='text-gray-400 hover:text-gray-600'>
              <X size={14} />
            </button>
          </div>
          {msg && (
            <p className={`text-[10px] px-2 py-1 rounded-lg ${msg.includes('uploaded') || msg.includes('Drive') ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'}`}>
              {msg}
            </p>
          )}
          <input ref={fileRef} type='file'
            accept='.pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp,.mp4'
            className='w-full text-xs text-gray-600 file:mr-2 file:text-xs file:py-1 file:px-3 file:rounded-lg file:border-0 file:bg-primary file:text-white file:font-semibold cursor-pointer'/>
          {item.physical_doc_required && item.digitally_signed_at && (
            <select value={kind} onChange={e => setKind(e.target.value)}
              className='w-full text-xs px-2 py-1.5 rounded-lg border border-gray-200'>
              <option value='upload'>Supporting Document</option>
              <option value='physical_signed'>Physically Signed Document</option>
              <option value='creative'>Creative / Asset</option>
            </select>
          )}
          <button onClick={upload} disabled={uploading}
            className='w-full py-1.5 rounded-lg bg-primary text-white text-xs font-semibold disabled:opacity-50'>
            {uploading ? 'Uploading...' : 'Upload'}
          </button>
        </div>
      )}
    </div>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────────
export default function PartnerDashboard() {
  const router = useRouter();
  const [partnerName, setPartnerName] = useState('');
  const [project, setProject] = useState<Project | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [creatives, setCreatives] = useState<CreativeRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState<string | null>(null);
  const [tab, setTab] = useState<'tasks' | 'creatives'>('tasks');
  const [msg, setMsg] = useState('');
  const [inputItem, setInputItem] = useState<ChecklistItem | null>(null);
  const [inputValue, setInputValue] = useState('');
  const [signing, setSigning] = useState<ChecklistItem | null>(null);

  // Creative request form
  const [showCreativeForm, setShowCreativeForm] = useState(false);
  const [cForm, setCForm] = useState({
    creative_type: 'flyer_design', custom_type_label: '',
    title: '', size: '', quantity: '', language: '', notes: '',
  });
  const [submittingCreative, setSubmittingCreative] = useState(false);
  const [creativeMsg, setCreativeMsg] = useState('');

  function token() { return localStorage.getItem('partner_token') || ''; }
  function logout() {
    localStorage.removeItem('partner_token');
    localStorage.removeItem('partner_name');
    router.push('/partner/login');
  }

  async function refresh() {
    const t = token();
    try {
      const [pr, dr] = await Promise.all([
        fetch(`${API_BASE}/api/v1/partner/project`, { headers: { Authorization: `Bearer ${t}` } }),
        project ? fetch(`${API_BASE}/api/v1/partner/documents/${project.id}`, { headers: { Authorization: `Bearer ${t}` } }) : Promise.resolve(null),
      ]);
      if (pr.ok) setProject(await pr.json());
      if (dr?.ok) setDocs(await dr.json());
    } catch {}
  }
    const t = token();
    const n = localStorage.getItem('partner_name') || '';
    setPartnerName(n);
    if (!t) { router.push('/partner/login'); return; }
    (async () => {
      try {
        const r = await fetch(`${API_BASE}/api/v1/partner/project`, { headers: { Authorization: `Bearer ${t}` } });
        if (r.status === 401) { router.push('/partner/login'); return; }
        if (r.ok) {
          const p = await r.json();
          setProject(p);
          const dr = await fetch(`${API_BASE}/api/v1/partner/documents/${p.id}`, { headers: { Authorization: `Bearer ${t}` } });
          if (dr.ok) setDocs(await dr.json());
        }
      } catch {} finally { setLoading(false); }
    })();
  }, []);

  async function updateTask(itemId: string, status: string) {
    setUpdating(itemId); setMsg('');
    try {
      const r = await fetch(`${API_BASE}/api/v1/partner/checklist/${itemId}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const d = await r.json();
      if (!r.ok) setMsg(d.error || 'Failed');
      else await refresh();
    } catch {} finally { setUpdating(null); }
  }

  async function callItem(itemId: string, action: string, body: any = {}) {
    setUpdating(itemId); setMsg('');
    try {
      const r = await fetch(`${API_BASE}/api/v1/partner/checklist/${itemId}/${action}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const d = await r.json();
      if (!r.ok) setMsg(d.error || 'Failed');
      else { setMsg(d.message || 'Done'); await refresh(); }
    } catch {} finally { setUpdating(null); }
  }

  if (loading) return (
    <div className='min-h-screen flex items-center justify-center bg-gray-50'>
      <div className='w-6 h-6 border-2 border-t-transparent rounded-full animate-spin' style={{ borderColor: '#1B4332', borderTopColor: 'transparent' }}/>
    </div>
  );

  const myItems = project?.checklist?.filter(i => i.assigned_to_partner || i.owner === 'franchisee' || i.owner === 'both') || [];
  const done = myItems.filter(i => i.status === 'completed').length;
  const pct = myItems.length > 0 ? Math.round(done / myItems.length * 100) : 0;
  const grouped: Record<string, ChecklistItem[]> = {};
  myItems.forEach(i => { (grouped[i.category] = grouped[i.category] || []).push(i); });
  const needsAction = myItems.filter(i => (i.signoff_required && !i.digitally_signed_at) || (i.input_required && !i.input_value));

  if (!project) return (
    <div className='min-h-screen bg-gray-50'>
      <header className='bg-white border-b border-gray-100 px-4 py-3 flex items-center justify-between sticky top-0 z-10'>
        <OakitLogo size='xs' variant='dark' />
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
      {/* Header */}
      <header className='bg-white border-b border-gray-100 px-4 py-3 sticky top-0 z-10 flex items-center justify-between'>
        <OakitLogo size='xs' variant='dark' />
        <div className='flex items-center gap-3'>
          <span className='text-xs text-gray-500 hidden sm:block'>{partnerName}</span>
          <button onClick={logout} className='text-xs text-gray-400 hover:text-gray-600 px-3 py-1.5 rounded-lg hover:bg-gray-100'>Sign out</button>
        </div>
      </header>

      <div className='p-4 max-w-3xl mx-auto space-y-4'>
        {/* Project info */}
        <div>
          <h1 className='text-lg font-bold text-gray-900'>{project.name}</h1>
          {project.city && <p className='text-xs text-gray-400'>{project.city}</p>}
        </div>

        {/* Alerts */}
        {needsAction.length > 0 && (
          <div className='bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-800 flex items-center gap-2'>
            <AlertCircle size={14} className='shrink-0' />
            {needsAction.length} task{needsAction.length > 1 ? 's' : ''} need your action (input or sign-off).
          </div>
        )}
        {msg && (
          <div className='bg-blue-50 border border-blue-100 rounded-xl px-4 py-2 text-xs text-blue-700'>{msg}</div>
        )}

        {/* Progress card */}
        <div className='bg-white border border-gray-100 rounded-2xl p-4'>
          <div className='flex items-center justify-between mb-2'>
            <p className='text-xs font-semibold text-gray-600'>Your Progress</p>
            <span className='text-sm font-bold text-primary'>{pct}%</span>
          </div>
          <div className='h-2 bg-gray-100 rounded-full overflow-hidden'>
            <div className='h-full bg-primary rounded-full transition-all' style={{ width: pct + '%' }}/>
          </div>
          <p className='text-xs text-gray-400 mt-1.5'>{done} of {myItems.length} tasks completed</p>
        </div>

        {/* Task list — no tabs, inline uploads per item */}
        <div className='space-y-4'>
          {Object.entries(grouped).map(([cat, items]) => (
            <div key={cat} className='bg-white border border-gray-100 rounded-2xl overflow-hidden'>
              <div className='px-4 py-3 bg-gray-50 border-b border-gray-100 flex items-center justify-between'>
                <h3 className='text-xs font-bold text-gray-700 uppercase tracking-wide'>{cat}</h3>
                <span className='text-[10px] text-gray-400'>
                  {items.filter(i => i.status === 'completed').length}/{items.length}
                </span>
              </div>
              <div className='divide-y divide-gray-50'>
                {items.map(item => {
                  const itemDocs = docs.filter(d => d.checklist_item_id === item.id);
                  return (
                    <div key={item.id} className={'px-4 py-3.5 ' + (item.franchisor_approved_at ? 'bg-green-50/30' : '')}>

                      {/* Row: checkbox + title + status */}
                      <div className='flex items-start gap-3'>
                        <button
                          onClick={() => updateTask(item.id, item.status === 'completed' ? 'in_progress' : 'completed')}
                          disabled={updating === item.id || !!item.franchisor_approved_at}
                          className={'mt-0.5 w-5 h-5 rounded-full border-2 shrink-0 flex items-center justify-center transition-all '
                            + (item.status === 'completed' ? 'bg-primary border-primary' : 'border-gray-300 hover:border-primary')
                            + (item.franchisor_approved_at ? ' cursor-default' : '')}>
                          {item.status === 'completed' && (
                            <svg className='w-3 h-3 text-white' fill='none' viewBox='0 0 12 12'>
                              <path d='M2 6l3 3 5-5' stroke='currentColor' strokeWidth='1.8' strokeLinecap='round' strokeLinejoin='round'/>
                            </svg>
                          )}
                        </button>

                        <div className='flex-1 min-w-0'>
                          <div className='flex items-center gap-2 flex-wrap'>
                            <p className={'text-sm font-medium ' + (item.status === 'completed' ? 'line-through text-gray-400' : 'text-gray-800')}>
                              {item.title}
                            </p>
                            {item.signoff_required && (
                              <span className={'text-[10px] px-1.5 py-0.5 rounded-full font-semibold ' + (item.digitally_signed_at ? 'bg-green-100 text-green-700' : 'bg-purple-50 text-purple-700')}>
                                {item.digitally_signed_at ? 'Signed' : 'Sign-off'}
                              </span>
                            )}
                            {item.input_required && (
                              <span className={'text-[10px] px-1.5 py-0.5 rounded-full font-semibold ' + (item.input_value ? 'bg-green-100 text-green-700' : 'bg-indigo-50 text-indigo-700')}>
                                {item.input_value ? 'Input done' : 'Input needed'}
                              </span>
                            )}
                            {item.franchisor_approved_at && (
                              <span className='text-[10px] px-1.5 py-0.5 rounded-full font-semibold bg-green-100 text-green-700 flex items-center gap-1'>
                                <CheckCircle2 size={9}/> Approved
                              </span>
                            )}
                          </div>

                          {item.description && (
                            <p className='text-xs text-gray-400 mt-0.5'>{item.description}</p>
                          )}

                          {/* Assigned on */}
                          {item.assigned_at && (
                            <p className='text-[10px] text-gray-400 mt-0.5'>
                              Assigned {new Date(item.assigned_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                              {item.started_at && ` · Started ${new Date(item.started_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`}
                              {item.franchisor_approved_at && ` · Approved ${new Date(item.franchisor_approved_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`}
                            </p>
                          )}

                          {/* Input section */}
                          {item.input_required && (
                            <div className='mt-2'>
                              {item.input_value ? (
                                <div className='rounded-lg bg-indigo-50/60 border border-indigo-100 px-3 py-2'>
                                  <p className='text-[10px] font-semibold text-indigo-600 uppercase'>{item.input_label || 'Your Input'}</p>
                                  <p className='text-xs text-gray-700 mt-0.5 whitespace-pre-wrap'>{item.input_value}</p>
                                  <p className='text-[9px] text-gray-400 mt-0.5'>Submitted — awaiting franchisor review</p>
                                </div>
                              ) : (
                                <button onClick={() => { setInputItem(item); setInputValue(''); }}
                                  className='flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700'>
                                  <PenLine size={11}/> {item.input_label ? `Provide: ${item.input_label}` : 'Provide Input'}
                                </button>
                              )}
                            </div>
                          )}

                          {/* Digital sign-off */}
                          {item.signoff_required && !item.digitally_signed_at && (
                            <button onClick={() => setSigning(item)} disabled={updating === item.id}
                              className='mt-2 flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-purple-600 text-white font-semibold hover:bg-purple-700'>
                              <PenLine size={11}/> Sign Off Digitally
                            </button>
                          )}
                          {item.signoff_required && item.digitally_signed_at && (
                            <p className='text-[10px] text-green-700 mt-1 font-medium'>
                              Signed {new Date(item.digitally_signed_at).toLocaleDateString('en-IN')}
                              {item.physical_doc_required && !item.physical_doc_received_at && (
                                <span className='text-orange-600 ml-1'>— attach the physically signed document below</span>
                              )}
                            </p>
                          )}

                          {/* Inline upload */}
                          <TaskUploadPanel item={item} projectId={project.id} onUploaded={refresh} />

                          {/* Uploaded docs for this item */}
                          {itemDocs.length > 0 && (
                            <div className='mt-2 space-y-1'>
                              {itemDocs.map(d => (
                                <div key={d.id} className='flex items-center gap-2 text-[10px] text-gray-500'>
                                  <FileText size={10} className='shrink-0'/>
                                  <span className='truncate'>{d.file_name}</span>
                                  <span className='text-gray-400 capitalize shrink-0'>{d.document_kind}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <span className={'text-[10px] px-1.5 py-0.5 rounded-full font-semibold capitalize shrink-0 ' + (STATUS_COLOR[item.status] || 'bg-gray-100')}>
                          {STATUS_LABELS[item.status] || item.status.replace('_', ' ')}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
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
              <button onClick={() => { callItem(inputItem.id, 'input', { input_value: inputValue }); setInputItem(null); }}
                disabled={!inputValue.trim()}
                className='flex-1 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold disabled:opacity-50'>Submit</button>
            </div>
          </div>
        </div>
      )}

      {/* Sign-off modal */}
      {signing && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4'>
          <div className='bg-white rounded-2xl shadow-2xl w-full max-w-sm p-5'>
            <h3 className='text-sm font-bold text-gray-900 mb-1'>Digital Sign-Off</h3>
            <p className='text-xs font-medium text-gray-700 mb-1'>{signing.title}</p>
            <p className='text-[11px] text-gray-400 mb-4'>
              By signing off you confirm the information and documents for this item are accurate and complete.
              {signing.physical_doc_required ? ' After signing, attach the physically signed document directly on this task.' : ''}
              {' '}Your sign-off is timestamped and cannot be undone.
            </p>
            <div className='flex gap-2'>
              <button onClick={() => setSigning(null)} className='flex-1 py-2 rounded-xl border border-gray-200 text-sm text-gray-600'>Cancel</button>
              <button onClick={() => { callItem(signing.id, 'signoff'); setSigning(null); }}
                className='flex-1 py-2 rounded-xl bg-purple-600 text-white text-sm font-semibold'>Sign Off</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

  const [inputItem, setInputItem] = useState<ChecklistItem | null>(null);
  const [inputValue, setInputValue] = useState('');
  const [signing, setSigning] = useState<ChecklistItem | null>(null);
  const [showCreativeForm, setShowCreativeForm] = useState(false);
  const [cForm, setCForm] = useState({ creative_type: 'flyer_design', custom_type_label: '', title: '', size: '', quantity: '', language: '', notes: '' });
  const [submittingCreative, setSubmittingCreative] = useState(false);
  const [creativeMsg, setCreativeMsg] = useState('');

  function token() { return localStorage.getItem('partner_token') || ''; }
  function logout() { localStorage.removeItem('partner_token'); localStorage.removeItem('partner_name'); router.push('/partner/login'); }

  async function refresh(p?: Project) {
    const proj = p || project;
    if (!proj) return;
    const t = token();
    const [pr, dr, cr] = await Promise.all([
      fetch(`${API_BASE}/api/v1/partner/project`, { headers: { Authorization: `Bearer ${t}` } }),
      fetch(`${API_BASE}/api/v1/partner/documents/${proj.id}`, { headers: { Authorization: `Bearer ${t}` } }),
      fetch(`${API_BASE}/api/v1/partner/creatives/${proj.id}`, { headers: { Authorization: `Bearer ${t}` } }),
    ]);
    if (pr.ok) setProject(await pr.json());
    if (dr.ok) setDocs(await dr.json());
    if (cr.ok) setCreatives(await cr.json());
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
        if (r.ok) {
          const p = await r.json();
          setProject(p);
          const [dr, cr] = await Promise.all([
            fetch(`${API_BASE}/api/v1/partner/documents/${p.id}`, { headers: { Authorization: `Bearer ${t}` } }),
            fetch(`${API_BASE}/api/v1/partner/creatives/${p.id}`, { headers: { Authorization: `Bearer ${t}` } }),
          ]);
          if (dr.ok) setDocs(await dr.json());
          if (cr.ok) setCreatives(await cr.json());
        }
      } catch {} finally { setLoading(false); }
    })();
  }, []);

  async function updateTask(itemId: string, status: string) {
    setUpdating(itemId); setMsg('');
    const r = await fetch(`${API_BASE}/api/v1/partner/checklist/${itemId}`, {
      method: 'PATCH', headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const d = await r.json();
    if (!r.ok) setMsg(d.error || 'Failed');
    else await refresh();
    setUpdating(null);
  }

  async function callItem(itemId: string, action: string, body: any = {}) {
    setUpdating(itemId); setMsg('');
    const r = await fetch(`${API_BASE}/api/v1/partner/checklist/${itemId}/${action}`, {
      method: 'POST', headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const d = await r.json();
    if (!r.ok) setMsg(d.error || 'Failed');
    else { setMsg(d.message || 'Done'); await refresh(); }
    setUpdating(null);
  }

  async function submitCreative() {
    if (!project || !cForm.title.trim()) return;
    setSubmittingCreative(true); setCreativeMsg('');
    try {
      const specs: Record<string,string> = {};
      if (cForm.size)     specs.size     = cForm.size;
      if (cForm.quantity) specs.quantity = cForm.quantity;
      if (cForm.language) specs.language = cForm.language;
      const r = await fetch(`${API_BASE}/api/v1/partner/creatives/${project.id}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          creative_type: cForm.creative_type,
          custom_type_label: cForm.custom_type_label || undefined,
          title: cForm.title.trim(),
          specifications: specs,
          notes: cForm.notes || undefined,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Failed');
      setCreativeMsg('Request submitted. Silver Oak Juniors will be notified.');
      setShowCreativeForm(false);
      setCForm({ creative_type: 'flyer_design', custom_type_label: '', title: '', size: '', quantity: '', language: '', notes: '' });
      await refresh();
    } catch (e: any) { setCreativeMsg(e.message); }
    finally { setSubmittingCreative(false); }
  }

  if (loading) return (
    <div className='min-h-screen flex items-center justify-center bg-gray-50'>
      <div className='w-6 h-6 border-2 border-t-transparent rounded-full animate-spin' style={{ borderColor: '#1B4332', borderTopColor: 'transparent' }}/>
    </div>
  );

  const myItems = project?.checklist?.filter(i => i.assigned_to_partner || i.owner === 'franchisee' || i.owner === 'both') || [];
  const done = myItems.filter(i => i.status === 'completed').length;
  const pct = myItems.length > 0 ? Math.round(done / myItems.length * 100) : 0;
  const grouped: Record<string, ChecklistItem[]> = {};
  myItems.forEach(i => { (grouped[i.category] = grouped[i.category] || []).push(i); });
  const needsAction = myItems.filter(i => (i.signoff_required && !i.digitally_signed_at) || (i.input_required && !i.input_value));

  if (!project) return (
    <div className='min-h-screen bg-gray-50'>
      <header className='bg-white border-b border-gray-100 px-4 py-3 flex items-center justify-between sticky top-0 z-10'>
        <OakitLogo size='xs' variant='dark' />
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
        <OakitLogo size='xs' variant='dark' />
        <div className='flex items-center gap-3'>
          <span className='text-xs text-gray-500 hidden sm:block'>{partnerName}</span>
          <button onClick={logout} className='text-xs text-gray-400 hover:text-gray-600 px-3 py-1.5 rounded-lg hover:bg-gray-100'>Sign out</button>
        </div>
      </header>

      <div className='p-4 max-w-3xl mx-auto space-y-4'>
        <div>
          <h1 className='text-lg font-bold text-gray-900'>{project.name}</h1>
          {project.city && <p className='text-xs text-gray-400'>{project.city}</p>}
        </div>

        {needsAction.length > 0 && (
          <div className='bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-800 flex items-center gap-2'>
            <AlertCircle size={14} className='shrink-0'/>
            {needsAction.length} task{needsAction.length > 1 ? 's' : ''} need your action.
          </div>
        )}
        {msg && <div className='bg-blue-50 border border-blue-100 rounded-xl px-4 py-2 text-xs text-blue-700'>{msg}</div>}

        {/* Progress */}
        <div className='bg-white border border-gray-100 rounded-2xl p-4'>
          <div className='flex items-center justify-between mb-2'>
            <p className='text-xs font-semibold text-gray-600'>Your Progress</p>
            <span className='text-sm font-bold text-primary'>{pct}%</span>
          </div>
          <div className='h-2 bg-gray-100 rounded-full overflow-hidden'>
            <div className='h-full bg-primary rounded-full' style={{ width: pct + '%' }}/>
          </div>
          <p className='text-xs text-gray-400 mt-1.5'>{done} of {myItems.length} tasks completed</p>
        </div>

        {/* Tabs */}
        <div className='flex border-b border-gray-100'>
          <button onClick={() => setTab('tasks')} className={`px-5 py-2.5 text-sm font-semibold border-b-2 -mb-px ${tab==='tasks'?'border-primary text-primary':'border-transparent text-gray-400'}`}>Tasks ({myItems.length})</button>
          <button onClick={() => setTab('creatives')} className={`px-5 py-2.5 text-sm font-semibold border-b-2 -mb-px flex items-center gap-1.5 ${tab==='creatives'?'border-primary text-primary':'border-transparent text-gray-400'}`}>
            <Palette size={13}/> Creatives ({creatives.length})
          </button>
        </div>

        {/* ── TASKS TAB ── */}
        {tab === 'tasks' && (
          <div className='space-y-4'>
            {Object.entries(grouped).map(([cat, items]) => (
              <div key={cat} className='bg-white border border-gray-100 rounded-2xl overflow-hidden'>
                <div className='px-4 py-3 bg-gray-50 border-b border-gray-100 flex items-center justify-between'>
                  <h3 className='text-xs font-bold text-gray-700 uppercase tracking-wide'>{cat}</h3>
                  <span className='text-[10px] text-gray-400'>{items.filter(i => i.status === 'completed').length}/{items.length}</span>
                </div>
                <div className='divide-y divide-gray-50'>
                  {items.map(item => {
                    const itemDocs = docs.filter(d => d.checklist_item_id === item.id);
                    return (
                      <div key={item.id} className={'px-4 py-3.5 ' + (item.franchisor_approved_at ? 'bg-green-50/30' : '')}>
                        <div className='flex items-start gap-3'>
                          <button
                            onClick={() => updateTask(item.id, item.status === 'completed' ? 'in_progress' : 'completed')}
                            disabled={updating === item.id || !!item.franchisor_approved_at}
                            className={'mt-0.5 w-5 h-5 rounded-full border-2 shrink-0 flex items-center justify-center transition-all '
                              + (item.status === 'completed' ? 'bg-primary border-primary' : 'border-gray-300 hover:border-primary')}>
                            {item.status === 'completed' && <svg className='w-3 h-3 text-white' fill='none' viewBox='0 0 12 12'><path d='M2 6l3 3 5-5' stroke='currentColor' strokeWidth='1.8' strokeLinecap='round' strokeLinejoin='round'/></svg>}
                          </button>
                          <div className='flex-1 min-w-0'>
                            {/* Title + badges */}
                            <div className='flex items-center gap-2 flex-wrap'>
                              <p className={'text-sm font-medium ' + (item.status === 'completed' ? 'line-through text-gray-400' : 'text-gray-800')}>{item.title}</p>
                              {item.franchisor_approved_at && <span className='text-[10px] px-1.5 py-0.5 rounded-full font-semibold bg-green-100 text-green-700 flex items-center gap-1'><CheckCircle2 size={9}/> Approved</span>}
                              {item.signoff_required && <span className={'text-[10px] px-1.5 py-0.5 rounded-full font-semibold ' + (item.digitally_signed_at ? 'bg-green-100 text-green-700' : 'bg-purple-50 text-purple-700')}>{item.digitally_signed_at ? 'Signed' : 'Sign-off'}</span>}
                              {item.input_required && <span className={'text-[10px] px-1.5 py-0.5 rounded-full font-semibold ' + (item.input_value ? 'bg-green-100 text-green-700' : 'bg-indigo-50 text-indigo-700')}>{item.input_value ? 'Input done' : 'Input needed'}</span>}
                            </div>

                            {/* Assigned to + dates */}
                            <div className='flex items-center gap-2 mt-0.5 flex-wrap'>
                              <span className={'text-[10px] font-semibold ' + (OWNER_COLOR[item.owner] || 'text-gray-500')}>
                                {OWNER_LABEL[item.owner] || item.owner}
                              </span>
                              {item.assigned_at && (
                                <span className='text-[10px] text-gray-400'>
                                  Assigned {new Date(item.assigned_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                                  {item.started_at && ` · Started ${new Date(item.started_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`}
                                </span>
                              )}
                            </div>

                            {item.description && <p className='text-xs text-gray-400 mt-0.5'>{item.description}</p>}

                            {/* Input */}
                            {item.input_required && (
                              <div className='mt-2'>
                                {item.input_value ? (
                                  <div className='rounded-lg bg-indigo-50/60 border border-indigo-100 px-3 py-2'>
                                    <p className='text-[10px] font-semibold text-indigo-600 uppercase'>{item.input_label || 'Your Input'}</p>
                                    <p className='text-xs text-gray-700 mt-0.5 whitespace-pre-wrap'>{item.input_value}</p>
                                    <p className='text-[9px] text-gray-400 mt-0.5'>Submitted — awaiting review</p>
                                  </div>
                                ) : (
                                  <button onClick={() => { setInputItem(item); setInputValue(''); }}
                                    className='flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700'>
                                    <PenLine size={11}/> {item.input_label ? `Provide: ${item.input_label}` : 'Provide Input'}
                                  </button>
                                )}
                              </div>
                            )}

                            {/* Sign-off */}
                            {item.signoff_required && !item.digitally_signed_at && (
                              <button onClick={() => setSigning(item)} disabled={updating === item.id}
                                className='mt-2 flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-purple-600 text-white font-semibold hover:bg-purple-700'>
                                <PenLine size={11}/> Sign Off Digitally
                              </button>
                            )}
                            {item.signoff_required && item.digitally_signed_at && (
                              <p className='text-[10px] text-green-700 mt-1 font-medium'>
                                Signed {new Date(item.digitally_signed_at).toLocaleDateString('en-IN')}
                                {item.physical_doc_required && !item.physical_doc_received_at && <span className='text-orange-600 ml-1'>— attach physical signed doc below</span>}
                              </p>
                            )}

                            {/* Inline upload */}
                            <TaskUploadPanel item={item} projectId={project.id} onUploaded={() => refresh()} />

                            {/* Docs for this item */}
                            {itemDocs.length > 0 && (
                              <div className='mt-2 space-y-1'>
                                {itemDocs.map(d => (
                                  <div key={d.id} className='flex items-center gap-2 text-[10px] text-gray-500'>
                                    <FileText size={10} className='shrink-0'/>
                                    <span className='truncate'>{d.file_name}</span>
                                    <span className='text-gray-400 capitalize shrink-0'>{d.document_kind}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          <span className={'text-[10px] px-1.5 py-0.5 rounded-full font-semibold capitalize shrink-0 ' + (STATUS_COLOR[item.status] || 'bg-gray-100')}>
                            {STATUS_LABELS[item.status] || item.status.replace('_',' ')}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── CREATIVES TAB ── */}
        {tab === 'creatives' && (
          <div className='space-y-4'>
            {/* Request button */}
            <div className='flex items-center justify-between'>
              <p className='text-sm text-gray-500'>Request branding creatives from Silver Oak Juniors</p>
              <button onClick={() => { setShowCreativeForm(true); setCreativeMsg(''); }}
                className='flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-sm font-semibold hover:opacity-90'
                style={{ background: '#1B4332' }}>
                <Plus size={14}/> New Request
              </button>
            </div>

            {creativeMsg && <div className='bg-green-50 border border-green-100 rounded-xl px-4 py-2 text-xs text-green-700'>{creativeMsg}</div>}

            {creatives.length === 0 ? (
              <div className='text-center py-10 bg-white border border-gray-100 rounded-2xl'>
                <Palette size={28} className='text-gray-300 mx-auto mb-2'/>
                <p className='text-sm text-gray-400'>No creative requests yet</p>
                <p className='text-xs text-gray-300 mt-0.5'>Request boards, flyers, brochures and more from Silver Oak Juniors</p>
              </div>
            ) : (
              <div className='space-y-3'>
                {creatives.map(cr => (
                  <div key={cr.id} className='bg-white border border-gray-100 rounded-2xl p-4'>
                    <div className='flex items-start justify-between gap-3'>
                      <div className='min-w-0'>
                        <p className='text-sm font-semibold text-gray-800'>{cr.title}</p>
                        <p className='text-xs text-gray-400 mt-0.5'>
                          {CREATIVE_TYPES.find(t => t.value === cr.creative_type)?.label || cr.custom_type_label || cr.creative_type}
                        </p>
                        {Object.keys(cr.specifications || {}).length > 0 && (
                          <div className='flex flex-wrap gap-1.5 mt-1.5'>
                            {Object.entries(cr.specifications).map(([k,v]) => (
                              <span key={k} className='text-[10px] px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-600'>
                                {k}: {v}
                              </span>
                            ))}
                          </div>
                        )}
                        {cr.notes && <p className='text-xs text-gray-400 mt-1'>{cr.notes}</p>}
                        <p className='text-[10px] text-gray-400 mt-1.5'>
                          Requested {new Date(cr.requested_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                          {cr.delivered_at && ` · Delivered ${new Date(cr.delivered_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`}
                        </p>
                      </div>
                      <span className={'text-[10px] px-2 py-0.5 rounded-full font-semibold capitalize shrink-0 ' + (CREATIVE_STATUS_COLOR[cr.status] || 'bg-gray-100 text-gray-500')}>
                        {cr.status.replace('_',' ')}
                      </span>
                    </div>
                    {cr.delivered_files?.length > 0 && (
                      <div className='mt-3 pt-3 border-t border-gray-50 space-y-1'>
                        <p className='text-[10px] font-semibold text-gray-500 uppercase'>Delivered Files</p>
                        {cr.delivered_files.map(f => (
                          <div key={f.id} className='flex items-center gap-2 text-xs text-primary font-medium'>
                            <FileText size={11}/>
                            <span>{f.file_name}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Input modal ── */}
      {inputItem && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4'>
          <div className='bg-white rounded-2xl shadow-2xl w-full max-w-sm p-5'>
            <h3 className='text-sm font-bold text-gray-900 mb-1'>{inputItem.input_label || 'Provide Input'}</h3>
            <p className='text-xs text-gray-400 mb-3'>{inputItem.title}</p>
            <textarea value={inputValue} onChange={e => setInputValue(e.target.value)} rows={4}
              className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm resize-none' placeholder='Enter details...'/>
            <div className='flex gap-2 mt-3'>
              <button onClick={() => setInputItem(null)} className='flex-1 py-2 rounded-xl border border-gray-200 text-sm text-gray-600'>Cancel</button>
              <button onClick={() => { callItem(inputItem.id, 'input', { input_value: inputValue }); setInputItem(null); }}
                disabled={!inputValue.trim()} className='flex-1 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold disabled:opacity-50'>Submit</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Sign-off modal ── */}
      {signing && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4'>
          <div className='bg-white rounded-2xl shadow-2xl w-full max-w-sm p-5'>
            <h3 className='text-sm font-bold text-gray-900 mb-1'>Digital Sign-Off</h3>
            <p className='text-xs font-medium text-gray-700 mb-1'>{signing.title}</p>
            <p className='text-[11px] text-gray-400 mb-4'>
              By signing off you confirm the information and documents for this item are accurate.
              {signing.physical_doc_required ? ' After signing, attach the physically signed document on this task.' : ''}
              {' '}Your sign-off is timestamped and cannot be undone.
            </p>
            <div className='flex gap-2'>
              <button onClick={() => setSigning(null)} className='flex-1 py-2 rounded-xl border border-gray-200 text-sm text-gray-600'>Cancel</button>
              <button onClick={() => { callItem(signing.id, 'signoff'); setSigning(null); }}
                className='flex-1 py-2 rounded-xl bg-purple-600 text-white text-sm font-semibold'>Sign Off</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Creative request form modal ── */}
      {showCreativeForm && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4'>
          <div className='bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 max-h-[90vh] overflow-y-auto'>
            <div className='flex items-center justify-between mb-4'>
              <h2 className='text-base font-bold text-gray-900'>Request a Creative</h2>
              <button onClick={() => setShowCreativeForm(false)} className='text-gray-400 hover:text-gray-600'><X size={18}/></button>
            </div>
            {creativeMsg && <div className='text-xs px-3 py-2 rounded-lg bg-red-50 text-red-600 mb-3'>{creativeMsg}</div>}
            <div className='space-y-3'>
              <div>
                <label className='text-xs font-medium text-gray-600 block mb-1'>Type of Creative</label>
                <select value={cForm.creative_type} onChange={e => setCForm(f => ({...f, creative_type: e.target.value}))}
                  className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'>
                  {CREATIVE_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>
              {cForm.creative_type === 'custom' && (
                <div>
                  <label className='text-xs font-medium text-gray-600 block mb-1'>Describe the custom design</label>
                  <input value={cForm.custom_type_label} onChange={e => setCForm(f => ({...f, custom_type_label: e.target.value}))}
                    className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm' placeholder='e.g. Birthday invitation banner'/>
                </div>
              )}
              <div>
                <label className='text-xs font-medium text-gray-600 block mb-1'>Title / Label *</label>
                <input value={cForm.title} onChange={e => setCForm(f => ({...f, title: e.target.value}))}
                  className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm' placeholder='e.g. Admission Open Flyer - A4 Portrait'/>
                <p className='text-[10px] text-gray-400 mt-0.5'>Give it a descriptive name so we know exactly what you need</p>
              </div>
              <div className='grid grid-cols-2 gap-3'>
                <div>
                  <label className='text-xs font-medium text-gray-600 block mb-1'>Size / Dimensions</label>
                  <input value={cForm.size} onChange={e => setCForm(f => ({...f, size: e.target.value}))}
                    className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm' placeholder='e.g. A4, 4x6ft, 1080x1080'/>
                </div>
                <div>
                  <label className='text-xs font-medium text-gray-600 block mb-1'>Quantity</label>
                  <input value={cForm.quantity} onChange={e => setCForm(f => ({...f, quantity: e.target.value}))}
                    className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm' placeholder='e.g. 500 prints'/>
                </div>
              </div>
              <div>
                <label className='text-xs font-medium text-gray-600 block mb-1'>Language</label>
                <input value={cForm.language} onChange={e => setCForm(f => ({...f, language: e.target.value}))}
                  className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm' placeholder='e.g. English, Kannada+English'/>
              </div>
              <div>
                <label className='text-xs font-medium text-gray-600 block mb-1'>Additional Notes</label>
                <textarea value={cForm.notes} onChange={e => setCForm(f => ({...f, notes: e.target.value}))} rows={3}
                  className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm resize-none'
                  placeholder='Any specific requirements, text to include, reference images, etc.'/>
              </div>
            </div>
            <div className='flex gap-2 mt-5'>
              <button onClick={() => setShowCreativeForm(false)} className='flex-1 py-2 rounded-xl border border-gray-200 text-sm text-gray-600'>Cancel</button>
              <button onClick={submitCreative} disabled={submittingCreative || !cForm.title.trim()}
                className='flex-1 py-2 rounded-xl text-white text-sm font-semibold disabled:opacity-50'
                style={{ background: '#1B4332' }}>
                {submittingCreative ? 'Submitting...' : 'Submit Request'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
