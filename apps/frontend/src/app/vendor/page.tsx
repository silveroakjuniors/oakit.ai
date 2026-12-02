'use client';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { API_BASE } from '@/lib/api';

interface Project {
  id: string; name: string; city: string; status: string;
  expected_launch_date: string; total_tasks: number; completed_tasks: number;
  checklist?: ChecklistItem[];
}
interface ChecklistItem {
  id: string; category: string; title: string; description: string;
  status: string; assigned_to_vendor: boolean; due_date: string;
  signoff_required?: boolean; pct_complete?: number;
}
interface VendorDoc {
  id: string; file_name: string; mime_type: string; file_size_bytes: number;
  category: string; notes: string; created_at: string; checklist_item_title: string | null;
}
interface ProgressEntry {
  id: string; comment: string; by_name: string; by_role: string;
  status_snapshot?: string; pct_complete?: number; created_at: string;
}

const STATUS_COLOR: Record<string, string> = {
  pending: 'bg-gray-100 text-gray-500',
  in_progress: 'bg-blue-100 text-blue-700',
  completed: 'bg-green-100 text-green-700',
  blocked: 'bg-red-100 text-red-600',
  not_applicable: 'bg-gray-50 text-gray-300',
};
const STATUS_LABELS: Record<string, string> = {
  pending: 'Pending', in_progress: 'In Progress', completed: 'Completed',
  blocked: 'Blocked', not_applicable: 'N/A',
};
const DOC_CATEGORIES = ['deliverable', 'receipt', 'invoice', 'contract', 'agreement', 'proposal', 'photo', 'other'];

function formatBytes(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}
function formatDate(d: string) {
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
function formatDateTime(d: string) {
  return new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function VendorDashboard() {
  const router = useRouter();
  const API = API_BASE;

  const [vendorName, setVendorName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProject, setActiveProject] = useState<Project | null>(null);
  const [docs, setDocs] = useState<VendorDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'tasks' | 'progress' | 'documents'>('tasks');
  const [updating, setUpdating] = useState<string | null>(null);

  // Documents tab upload state
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploadForm, setUploadForm] = useState({ category: 'deliverable', notes: '', checklist_item_id: '' });
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploadSuccess, setUploadSuccess] = useState('');

  // Per-item quick upload
  const itemFileRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [itemUploading, setItemUploading] = useState<string | null>(null);
  const [itemUploadOk, setItemUploadOk] = useState<Record<string, boolean>>({});

  // Progress drawer state
  const [progressItem, setProgressItem] = useState<ChecklistItem | null>(null);
  const [progressEntries, setProgressEntries] = useState<ProgressEntry[]>([]);
  const [progressLoading, setProgressLoading] = useState(false);
  const [progressComment, setProgressComment] = useState('');
  const [progressPct, setProgressPct] = useState<number | ''>('');
  const [savingProgress, setSavingProgress] = useState(false);

  // Due-date edit per item
  const [editingDue, setEditingDue] = useState<string | null>(null);
  const [dueDateVal, setDueDateVal] = useState('');
  const [savingDue, setSavingDue] = useState<string | null>(null);

  // Progress tab: all progress across all items
  const [allProgress, setAllProgress] = useState<(ProgressEntry & { item_title?: string })[]>([]);
  const [allProgressLoading, setAllProgressLoading] = useState(false);

  function token() { return localStorage.getItem('vendor_token') || ''; }
  function logout() {
    ['vendor_token', 'vendor_name', 'vendor_company'].forEach(k => localStorage.removeItem(k));
    router.push('/vendor/login');
  }

  useEffect(() => {
    const t = token();
    if (!t) { router.push('/vendor/login'); return; }
    setVendorName(localStorage.getItem('vendor_name') || '');
    setCompanyName(localStorage.getItem('vendor_company') || '');
    loadProjects(t);
  }, []);

  useEffect(() => {
    if (tab === 'progress' && activeProject) loadAllProgress(activeProject.id);
  }, [tab, activeProject?.id]);

  async function loadProjects(t: string) {
    setLoading(true);
    try {
      const r = await fetch(`${API}/api/v1/vendor/projects`, { headers: { Authorization: `Bearer ${t}` } });
      if (r.status === 401) { logout(); return; }
      const data = await r.json();
      const list: Project[] = Array.isArray(data) ? data : [];
      setProjects(list);
      if (list.length > 0) loadProjectDetail(list[0].id, t);
    } catch {} finally { setLoading(false); }
  }

  async function loadProjectDetail(id: string, t?: string) {
    const tok = t || token();
    try {
      const [projR, docsR] = await Promise.all([
        fetch(`${API}/api/v1/vendor/projects/${id}`, { headers: { Authorization: `Bearer ${tok}` } }),
        fetch(`${API}/api/v1/vendor/documents/${id}`, { headers: { Authorization: `Bearer ${tok}` } }),
      ]);
      if (projR.ok) setActiveProject(await projR.json());
      if (docsR.ok) setDocs(await docsR.json());
    } catch {}
  }

  async function loadAllProgress(projectId: string) {
    setAllProgressLoading(true);
    try {
      // Collect all progress entries for items in this project by fetching each
      const proj = activeProject;
      if (!proj?.checklist) return;
      const allEntries: (ProgressEntry & { item_title?: string })[] = [];
      await Promise.all(
        (proj.checklist || []).filter(i => i.assigned_to_vendor).map(async item => {
          const r = await fetch(`${API}/api/v1/vendor/checklist/${item.id}/progress`, {
            headers: { Authorization: `Bearer ${token()}` }
          });
          if (r.ok) {
            const entries: ProgressEntry[] = await r.json();
            entries.forEach(e => allEntries.push({ ...e, item_title: item.title }));
          }
        })
      );
      allEntries.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      setAllProgress(allEntries);
    } catch {} finally { setAllProgressLoading(false); }
  }

  async function updateTask(itemId: string, status: string) {
    setUpdating(itemId);
    try {
      const r = await fetch(`${API}/api/v1/vendor/checklist/${itemId}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (r.ok && activeProject) {
        const updated = await r.json();
        setActiveProject(p => p ? {
          ...p,
          checklist: p.checklist?.map(i => i.id === itemId ? { ...i, status: updated.status } : i),
        } : p);
      }
    } catch {} finally { setUpdating(null); }
  }

  async function openProgress(item: ChecklistItem) {
    setProgressItem(item);
    setProgressComment('');
    setProgressPct(item.pct_complete ?? '');
    setProgressLoading(true);
    try {
      const r = await fetch(`${API}/api/v1/vendor/checklist/${item.id}/progress`, {
        headers: { Authorization: `Bearer ${token()}` }
      });
      if (r.ok) setProgressEntries(await r.json());
    } catch {} finally { setProgressLoading(false); }
  }

  async function saveProgress() {
    if (!progressItem || !progressComment.trim()) return;
    setSavingProgress(true);
    try {
      const payload: any = { comment: progressComment.trim() };
      if (progressPct !== '') payload.pct_complete = Number(progressPct);

      const r = await fetch(`${API}/api/v1/vendor/checklist/${progressItem.id}/progress`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (r.ok) {
        const entry = await r.json();
        setProgressEntries(prev => [...prev, entry]);
        setProgressComment('');
        // Update pct on item
        if (progressPct !== '') {
          setActiveProject(p => p ? {
            ...p,
            checklist: p.checklist?.map(i =>
              i.id === progressItem.id ? { ...i, pct_complete: Number(progressPct) } : i
            ),
          } : p);
        }
      }
    } catch {} finally { setSavingProgress(false); }
  }

  async function saveDueDate(itemId: string) {
    if (!dueDateVal) return;
    setSavingDue(itemId);
    try {
      const r = await fetch(`${API}/api/v1/vendor/checklist/${itemId}/due-date`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ due_date: dueDateVal }),
      });
      if (r.ok) {
        setActiveProject(p => p ? {
          ...p,
          checklist: p.checklist?.map(i =>
            i.id === itemId ? { ...i, due_date: dueDateVal } : i
          ),
        } : p);
        setEditingDue(null);
      }
    } catch {} finally { setSavingDue(null); }
  }

  async function uploadDoc() {
    const file = fileRef.current?.files?.[0];
    if (!file || !activeProject) { setUploadError('Please select a file'); return; }
    setUploading(true); setUploadError(''); setUploadSuccess('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('category', uploadForm.category);
      if (uploadForm.notes) fd.append('notes', uploadForm.notes);
      if (uploadForm.checklist_item_id) fd.append('checklist_item_id', uploadForm.checklist_item_id);
      const r = await fetch(`${API}/api/v1/vendor/documents/${activeProject.id}`, {
        method: 'POST', headers: { Authorization: `Bearer ${token()}` }, body: fd,
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Upload failed');
      setUploadSuccess(`${file.name} uploaded`);
      if (fileRef.current) fileRef.current.value = '';
      setUploadForm({ category: 'deliverable', notes: '', checklist_item_id: '' });
      const docsR = await fetch(`${API}/api/v1/vendor/documents/${activeProject.id}`, {
        headers: { Authorization: `Bearer ${token()}` },
      });
      if (docsR.ok) setDocs(await docsR.json());
    } catch (e: any) { setUploadError(e.message); } finally { setUploading(false); }
  }

  async function uploadItemDoc(item: ChecklistItem, file: File) {
    if (!activeProject) return;
    setItemUploading(item.id);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('category', 'deliverable');
      fd.append('checklist_item_id', item.id);
      const r = await fetch(`${API}/api/v1/vendor/documents/${activeProject.id}`, {
        method: 'POST', headers: { Authorization: `Bearer ${token()}` }, body: fd,
      });
      if (r.ok) {
        const docsR = await fetch(`${API}/api/v1/vendor/documents/${activeProject.id}`, {
          headers: { Authorization: `Bearer ${token()}` },
        });
        if (docsR.ok) setDocs(await docsR.json());
        setItemUploadOk(prev => ({ ...prev, [item.id]: true }));
        setTimeout(() => setItemUploadOk(prev => ({ ...prev, [item.id]: false })), 3000);
      }
    } catch {} finally { setItemUploading(null); }
  }

  async function deleteDoc(docId: string) {
    if (!activeProject) return;
    try {
      await fetch(`${API}/api/v1/vendor/documents/${docId}`, {
        method: 'DELETE', headers: { Authorization: `Bearer ${token()}` },
      });
      setDocs(d => d.filter(x => x.id !== docId));
    } catch {}
  }

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="w-7 h-7 rounded-full border-2 border-t-transparent animate-spin"
        style={{ borderColor: '#E8960C', borderTopColor: 'transparent' }}/>
    </div>
  );

  const myTasks = activeProject?.checklist?.filter(i => i.assigned_to_vendor) || [];
  const doneTasks = myTasks.filter(i => i.status === 'completed').length;
  const pct = myTasks.length > 0 ? Math.round(doneTasks / myTasks.length * 100) : 0;
  const grouped: Record<string, ChecklistItem[]> = {};
  myTasks.forEach(i => { if (!grouped[i.category]) grouped[i.category] = []; grouped[i.category].push(i); });

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-100 sticky top-0 z-20">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: '#FFF7ED', border: '1px solid #FED7AA' }}>
              <svg className="w-4 h-4" style={{ color: '#E8960C' }} fill="none" viewBox="0 0 24 24"
                stroke="currentColor" strokeWidth="1.8">
                <path strokeLinecap="round" strokeLinejoin="round"
                  d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5"/>
              </svg>
            </div>
            <div>
              <p className="text-sm font-bold text-gray-900 leading-tight">{companyName || vendorName}</p>
              <p className="text-[10px] text-gray-400">Vendor Portal · Silver Oak Juniors</p>
            </div>
          </div>
          <button onClick={logout} className="text-xs text-gray-400 hover:text-gray-600 px-3 py-1.5 rounded-lg hover:bg-gray-100">
            Sign out
          </button>
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 py-5 space-y-4">
        {projects.length > 1 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {projects.map(p => (
              <button key={p.id} onClick={() => { setActiveProject(null); loadProjectDetail(p.id); }}
                className={`shrink-0 px-4 py-2 rounded-xl text-xs font-semibold border transition-all
                  ${activeProject?.id === p.id ? 'text-white border-transparent' : 'bg-white border-gray-200 text-gray-600 hover:border-amber-300'}`}
                style={activeProject?.id === p.id ? { background: '#E8960C', border: '1px solid #E8960C' } : {}}>
                {p.name}
              </button>
            ))}
          </div>
        )}

        {!activeProject ? (
          <div className="text-center py-16"><p className="text-sm text-gray-400">No projects assigned yet.</p></div>
        ) : (
          <>
            {/* Summary card */}
            <div className="bg-white border border-gray-100 rounded-2xl p-5">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <h1 className="text-lg font-bold text-gray-900">{activeProject.name}</h1>
                  {activeProject.city && <p className="text-xs text-gray-400">{activeProject.city}</p>}
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold capitalize bg-amber-50 text-amber-700">
                  {activeProject.status?.replace(/_/g,' ')}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-gray-500 mb-2">
                <span>Deliverable progress</span>
                <span className="font-bold text-gray-700">{pct}%</span>
              </div>
              <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: '#E8960C' }}/>
              </div>
              <p className="text-xs text-gray-400 mt-1.5">{doneTasks} of {myTasks.length} deliverables completed</p>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-gray-100">
              {(['tasks', 'progress', 'documents'] as const).map(t => (
                <button key={t} onClick={() => setTab(t)}
                  className={`px-5 py-2.5 text-sm font-semibold capitalize transition-colors border-b-2 -mb-px
                    ${tab === t ? 'border-amber-500 text-amber-700' : 'border-transparent text-gray-400 hover:text-gray-600'}`}>
                  {t === 'tasks' ? `Tasks (${myTasks.length})` : t === 'progress' ? 'View Progress' : `Documents (${docs.length})`}
                </button>
              ))}
            </div>

            {/* ── TASKS TAB ── */}
            {tab === 'tasks' && (
              <div className="space-y-4">
                {myTasks.length === 0 ? (
                  <div className="text-center py-10 bg-white rounded-2xl border border-gray-100">
                    <p className="text-sm text-gray-400">No tasks assigned to you yet.</p>
                  </div>
                ) : (
                  Object.entries(grouped).map(([cat, items]) => (
                    <div key={cat} className="bg-white border border-gray-100 rounded-2xl overflow-hidden">
                      <div className="px-4 py-3 bg-gray-50 border-b border-gray-100 flex items-center justify-between">
                        <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wide">{cat}</h3>
                        <span className="text-[10px] text-gray-400">
                          {items.filter(i => i.status === 'completed').length}/{items.length}
                        </span>
                      </div>
                      <div className="divide-y divide-gray-50">
                        {items.map(item => {
                          const docCount = docs.filter(d => d.checklist_item_title === item.title).length;
                          const pctVal = item.pct_complete ?? 0;
                          return (
                            <div key={item.id} className="px-4 py-3.5">
                              {/* Row 1: circle toggle + title + doc badge + actions */}
                              <div className="flex items-start gap-3">
                                <button
                                  onClick={() => updateTask(item.id, item.status === 'completed' ? 'in_progress' : 'completed')}
                                  disabled={updating === item.id}
                                  className={`mt-0.5 w-5 h-5 rounded-full border-2 shrink-0 flex items-center justify-center transition-all
                                    ${item.status === 'completed' ? 'border-amber-400' : 'border-gray-300 hover:border-amber-400'}`}
                                  style={item.status === 'completed' ? { background: '#E8960C', borderColor: '#E8960C' } : {}}>
                                  {item.status === 'completed' && (
                                    <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 12 12">
                                      <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                                    </svg>
                                  )}
                                </button>

                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <p className={`text-sm font-medium ${item.status === 'completed' ? 'line-through text-gray-400' : 'text-gray-800'}`}>
                                      {item.title}
                                    </p>
                                    {docCount > 0 && (
                                      <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-green-100 text-green-700 font-bold">
                                        {docCount} doc{docCount > 1 ? 's' : ''}
                                      </span>
                                    )}
                                  </div>

                                  {/* Due date — view or edit */}
                                  {editingDue === item.id ? (
                                    <div className="flex items-center gap-1.5 mt-1.5">
                                      <input type="date" value={dueDateVal}
                                        onChange={e => setDueDateVal(e.target.value)}
                                        className="px-2 py-1 rounded-lg border border-gray-200 text-xs"
                                        autoFocus/>
                                      <button onClick={() => saveDueDate(item.id)} disabled={savingDue === item.id}
                                        className="text-[10px] px-2 py-1 rounded-lg font-semibold text-white disabled:opacity-50"
                                        style={{ background: '#E8960C' }}>
                                        {savingDue === item.id ? '...' : 'Save'}
                                      </button>
                                      <button onClick={() => setEditingDue(null)}
                                        className="text-[10px] text-gray-400 hover:text-gray-600">Cancel</button>
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-1.5 mt-0.5">
                                      {item.due_date ? (
                                        <p className="text-[10px] text-amber-600 font-medium">
                                          Due: {formatDate(item.due_date)}
                                        </p>
                                      ) : (
                                        <p className="text-[10px] text-gray-300">No due date</p>
                                      )}
                                      <button onClick={() => { setEditingDue(item.id); setDueDateVal(item.due_date || ''); }}
                                        className="text-[9px] text-gray-400 hover:text-amber-600 underline">
                                        edit
                                      </button>
                                    </div>
                                  )}

                                  {itemUploadOk[item.id] && (
                                    <p className="text-[10px] text-green-600 font-semibold mt-0.5">Uploaded</p>
                                  )}
                                </div>

                                {/* Right side controls */}
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <input type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp"
                                    className="hidden"
                                    ref={el => { itemFileRefs.current[item.id] = el; }}
                                    onChange={e => {
                                      const file = e.target.files?.[0];
                                      if (file) uploadItemDoc(item, file);
                                      if (e.target) e.target.value = '';
                                    }}/>
                                  <button onClick={() => itemFileRefs.current[item.id]?.click()}
                                    disabled={itemUploading === item.id}
                                    className="text-[10px] px-2 py-1 rounded-lg font-semibold border border-gray-200 text-gray-600 hover:border-amber-300 hover:text-amber-700 disabled:opacity-50 transition-colors">
                                    {itemUploading === item.id ? '...' : 'Upload'}
                                  </button>
                                  <button onClick={() => openProgress(item)}
                                    className="text-[10px] px-2 py-1 rounded-lg font-semibold border border-gray-200 text-gray-600 hover:border-blue-300 hover:text-blue-600 transition-colors">
                                    Progress
                                  </button>
                                  <select value={item.status} disabled={updating === item.id}
                                    onChange={e => updateTask(item.id, e.target.value)}
                                    className={`text-[10px] px-2 py-1 rounded-lg font-semibold border-0 outline-none cursor-pointer
                                      ${STATUS_COLOR[item.status] || 'bg-gray-100 text-gray-500'}`}>
                                    {Object.entries(STATUS_LABELS).map(([v, l]) => (
                                      <option key={v} value={v}>{l}</option>
                                    ))}
                                  </select>
                                </div>
                              </div>

                              {/* Progress bar for this item */}
                              {pctVal > 0 && (
                                <div className="mt-2 ml-8">
                                  <div className="flex items-center justify-between text-[9px] text-gray-400 mb-0.5">
                                    <span>Progress</span><span>{pctVal}%</span>
                                  </div>
                                  <div className="h-1 bg-gray-100 rounded-full overflow-hidden">
                                    <div className="h-full rounded-full" style={{ width: `${pctVal}%`, background: '#E8960C' }}/>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* ── PROGRESS TAB ── */}
            {tab === 'progress' && (
              <div className="space-y-3">
                {allProgressLoading ? (
                  <div className="flex justify-center py-10">
                    <div className="w-5 h-5 rounded-full border-2 border-t-transparent animate-spin" style={{ borderColor: '#E8960C', borderTopColor: 'transparent' }}/>
                  </div>
                ) : allProgress.length === 0 ? (
                  <div className="bg-white border border-gray-100 rounded-2xl p-10 text-center">
                    <p className="text-sm text-gray-400">No progress updates yet. Use the Progress button on each task to add updates.</p>
                  </div>
                ) : (
                  allProgress.map((e, i) => (
                    <div key={e.id || i} className="bg-white border border-gray-100 rounded-2xl px-4 py-3.5">
                      <div className="flex items-start gap-2.5">
                        <div className={`mt-0.5 w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-[10px] font-bold ${
                          e.by_role === 'vendor' ? 'bg-amber-50 text-amber-700' : 'bg-primary/10 text-primary'
                        }`}>
                          {e.by_name.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-0.5">
                            <span className="text-xs font-semibold text-gray-800">{e.by_name}</span>
                            <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-semibold capitalize ${
                              e.by_role === 'vendor' ? 'bg-amber-50 text-amber-700' : 'bg-primary/10 text-primary'
                            }`}>{e.by_role}</span>
                            {e.pct_complete != null && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-blue-50 text-blue-600 font-semibold">
                                {e.pct_complete}% complete
                              </span>
                            )}
                          </div>
                          {e.item_title && (
                            <p className="text-[10px] text-gray-400 mb-1 truncate">{e.item_title}</p>
                          )}
                          <p className="text-sm text-gray-700 leading-relaxed">{e.comment}</p>
                          <p className="text-[10px] text-gray-400 mt-1">{formatDateTime(e.created_at)}</p>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* ── DOCUMENTS TAB ── */}
            {tab === 'documents' && (
              <div className="space-y-4">
                <div className="bg-white border border-gray-100 rounded-2xl p-5">
                  <h3 className="text-sm font-bold text-gray-800 mb-1">Upload Document</h3>
                  <p className="text-xs text-gray-400 mb-4">PDF, Word, Excel, JPG, PNG accepted. Max 20 MB.</p>
                  {uploadError && <div className="bg-red-50 border border-red-100 rounded-xl px-3 py-2 mb-3"><p className="text-xs text-red-600">{uploadError}</p></div>}
                  {uploadSuccess && <div className="bg-green-50 border border-green-100 rounded-xl px-3 py-2 mb-3"><p className="text-xs text-green-700">{uploadSuccess}</p></div>}
                  <div className="space-y-3">
                    <div>
                      <label className="text-xs font-medium text-gray-600 block mb-1">File *</label>
                      <input ref={fileRef} type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp"
                        className="w-full text-xs text-gray-600 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:text-white cursor-pointer"
                        style={{ '--file-bg': '#E8960C' } as any}/>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-gray-600 block mb-1">Type</label>
                      <select value={uploadForm.category} onChange={e => setUploadForm(f => ({ ...f, category: e.target.value }))}
                        className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm capitalize">
                        {DOC_CATEGORIES.map(c => <option key={c} value={c} className="capitalize">{c.charAt(0).toUpperCase() + c.slice(1)}</option>)}
                      </select>
                    </div>
                    {myTasks.length > 0 && (
                      <div>
                        <label className="text-xs font-medium text-gray-600 block mb-1">Related Task (optional)</label>
                        <select value={uploadForm.checklist_item_id} onChange={e => setUploadForm(f => ({ ...f, checklist_item_id: e.target.value }))}
                          className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm">
                          <option value="">Not linked</option>
                          {myTasks.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
                        </select>
                      </div>
                    )}
                    <div>
                      <label className="text-xs font-medium text-gray-600 block mb-1">Notes (optional)</label>
                      <textarea rows={2} value={uploadForm.notes} onChange={e => setUploadForm(f => ({ ...f, notes: e.target.value }))}
                        className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm resize-none" placeholder="Notes..."/>
                    </div>
                    <button onClick={uploadDoc} disabled={uploading}
                      className="w-full py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50"
                      style={{ background: '#E8960C' }}>
                      {uploading ? 'Uploading...' : 'Upload Document'}
                    </button>
                  </div>
                </div>

                {docs.length === 0 ? (
                  <div className="text-center py-8 bg-white rounded-2xl border border-gray-100">
                    <p className="text-sm text-gray-400">No documents uploaded yet.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {docs.map(doc => (
                      <div key={doc.id} className="bg-white border border-gray-100 rounded-xl px-4 py-3 flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 bg-gray-100">
                          <svg className="w-5 h-5 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
                          </svg>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-800 truncate">{doc.file_name}</p>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-[10px] text-gray-400">{formatBytes(doc.file_size_bytes)}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 font-semibold capitalize">{doc.category}</span>
                            {doc.checklist_item_title && <span className="text-[10px] text-gray-400 truncate max-w-[120px]">{doc.checklist_item_title}</span>}
                          </div>
                          {doc.notes && <p className="text-[10px] text-gray-400 mt-0.5 truncate">{doc.notes}</p>}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[10px] text-gray-400">{formatDate(doc.created_at)}</span>
                          <button onClick={() => deleteDoc(doc.id)} className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors">
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/>
                            </svg>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* ── Progress Drawer ── */}
      {progressItem && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg flex flex-col max-h-[85vh]">
            {/* Header */}
            <div className="flex items-start justify-between px-5 py-4 border-b border-gray-100 shrink-0">
              <div className="flex-1 min-w-0 mr-3">
                <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-0.5">Progress Update</p>
                <p className="text-sm font-bold text-gray-900 leading-snug">{progressItem.title}</p>
                <div className="flex items-center gap-2 mt-1 flex-wrap">
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${STATUS_COLOR[progressItem.status] || 'bg-gray-100 text-gray-500'}`}>
                    {STATUS_LABELS[progressItem.status] || progressItem.status}
                  </span>
                  {(progressItem.pct_complete ?? 0) > 0 && (
                    <span className="text-[10px] text-amber-600 font-semibold">{progressItem.pct_complete}% complete</span>
                  )}
                </div>
              </div>
              <button onClick={() => setProgressItem(null)} className="text-gray-400 hover:text-gray-600 shrink-0">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/>
                </svg>
              </button>
            </div>

            {/* Progress history */}
            <div className="flex-1 overflow-y-auto px-5 py-4 min-h-0">
              {progressLoading ? (
                <div className="flex justify-center py-8">
                  <div className="w-5 h-5 rounded-full border-2 border-t-transparent animate-spin" style={{ borderColor: '#E8960C', borderTopColor: 'transparent' }}/>
                </div>
              ) : progressEntries.length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-6">No progress updates yet. Add the first one below.</p>
              ) : (
                <div className="space-y-3">
                  {progressEntries.map((e, i) => (
                    <div key={e.id || i} className="flex items-start gap-2.5">
                      <div className={`mt-0.5 w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-[10px] font-bold ${
                        e.by_role === 'vendor' ? 'bg-amber-50 text-amber-700' : 'bg-blue-50 text-blue-700'
                      }`}>
                        {e.by_name.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0 bg-gray-50 rounded-xl px-3 py-2.5">
                        <div className="flex items-center gap-1.5 mb-0.5 flex-wrap">
                          <span className="text-[11px] font-semibold text-gray-800">{e.by_name}</span>
                          <span className={`text-[9px] px-1 py-0.5 rounded font-semibold capitalize ${
                            e.by_role === 'vendor' ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-blue-700'
                          }`}>{e.by_role}</span>
                          {e.pct_complete != null && (
                            <span className="text-[9px] px-1 py-0.5 rounded bg-green-100 text-green-700 font-semibold">
                              {e.pct_complete}%
                            </span>
                          )}
                          {e.status_snapshot && (
                            <span className={`text-[9px] px-1 py-0.5 rounded font-semibold ${STATUS_COLOR[e.status_snapshot] || 'bg-gray-100 text-gray-500'}`}>
                              {STATUS_LABELS[e.status_snapshot] || e.status_snapshot}
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-gray-700 leading-relaxed">{e.comment}</p>
                        <p className="text-[10px] text-gray-400 mt-1">{formatDateTime(e.created_at)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Add comment */}
            <div className="px-5 py-4 border-t border-gray-100 shrink-0 space-y-3">
              <div className="flex items-center gap-3">
                <div className="flex-1">
                  <label className="text-xs font-medium text-gray-600 block mb-1">% Complete</label>
                  <input type="number" min="0" max="100" value={progressPct}
                    onChange={e => setProgressPct(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm"
                    placeholder="0 – 100"/>
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600 block mb-1">Progress comment *</label>
                <textarea rows={3} value={progressComment} onChange={e => setProgressComment(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm resize-none"
                  placeholder="What has been done? What is in progress? Any blockers?"/>
              </div>
              <div className="flex gap-2">
                <button onClick={() => setProgressItem(null)}
                  className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-600 font-semibold">
                  Close
                </button>
                <button onClick={saveProgress} disabled={savingProgress || !progressComment.trim()}
                  className="flex-1 py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50"
                  style={{ background: '#E8960C' }}>
                  {savingProgress ? 'Saving...' : 'Save Update'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
