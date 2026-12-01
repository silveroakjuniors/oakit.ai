'use client';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { API_BASE } from '@/lib/api';

// ── Types ─────────────────────────────────────────────────────────────────────
interface Project {
  id: string; name: string; city: string; status: string;
  expected_launch_date: string; total_tasks: number; completed_tasks: number;
  checklist?: ChecklistItem[];
}
interface ChecklistItem {
  id: string; category: string; title: string; description: string;
  status: string; assigned_to_vendor: boolean; due_date: string;
}
interface VendorDoc {
  id: string; file_name: string; mime_type: string; file_size_bytes: number;
  category: string; notes: string; created_at: string; checklist_item_title: string | null;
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
const DOC_CATEGORIES = ['receipt', 'invoice', 'contract', 'agreement', 'proposal', 'photo', 'other'];

function formatBytes(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function VendorDashboard() {
  const router = useRouter();
  const API = API_BASE;

  const [vendorName, setVendorName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProject, setActiveProject] = useState<Project | null>(null);
  const [docs, setDocs] = useState<VendorDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'tasks' | 'documents'>('tasks');
  const [updating, setUpdating] = useState<string | null>(null);

  // Upload state
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploadForm, setUploadForm] = useState({ category: 'receipt', notes: '', checklist_item_id: '' });
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploadSuccess, setUploadSuccess] = useState('');

  function token() { return localStorage.getItem('vendor_token') || ''; }

  function logout() {
    localStorage.removeItem('vendor_token');
    localStorage.removeItem('vendor_name');
    localStorage.removeItem('vendor_company');
    router.push('/vendor/login');
  }

  useEffect(() => {
    const t = token();
    if (!t) { router.push('/vendor/login'); return; }
    setVendorName(localStorage.getItem('vendor_name') || '');
    setCompanyName(localStorage.getItem('vendor_company') || '');
    loadProjects(t);
  }, []);

  async function loadProjects(t: string) {
    setLoading(true);
    try {
      const r = await fetch(`${API}/api/v1/vendor/projects`, { headers: { Authorization: `Bearer ${t}` } });
      if (r.status === 401) { logout(); return; }
      const data = await r.json();
      const list: Project[] = Array.isArray(data) ? data : [];
      setProjects(list);
      if (list.length > 0) loadProjectDetail(list[0].id, t);
    } catch {}
    finally { setLoading(false); }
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
    } catch {}
    finally { setUpdating(null); }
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
        method: 'POST',
        headers: { Authorization: `Bearer ${token()}` },
        body: fd,
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Upload failed');

      setUploadSuccess(`${file.name} uploaded successfully`);
      if (fileRef.current) fileRef.current.value = '';
      setUploadForm({ category: 'receipt', notes: '', checklist_item_id: '' });
      // Refresh docs
      const docsR = await fetch(`${API}/api/v1/vendor/documents/${activeProject.id}`, {
        headers: { Authorization: `Bearer ${token()}` },
      });
      if (docsR.ok) setDocs(await docsR.json());
    } catch (e: any) {
      setUploadError(e.message);
    } finally {
      setUploading(false);
    }
  }

  async function deleteDoc(docId: string) {
    if (!activeProject) return;
    try {
      await fetch(`${API}/api/v1/vendor/documents/${docId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token()}` },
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
  const categories = [...new Set(myTasks.map(i => i.category))];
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

        {/* Project switcher — if multiple */}
        {projects.length > 1 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {projects.map(p => (
              <button key={p.id}
                onClick={() => { setActiveProject(null); loadProjectDetail(p.id); }}
                className={`shrink-0 px-4 py-2 rounded-xl text-xs font-semibold border transition-all
                  ${activeProject?.id === p.id
                    ? 'text-white border-transparent'
                    : 'bg-white border-gray-200 text-gray-600 hover:border-amber-300'}`}
                style={activeProject?.id === p.id ? { background: '#E8960C', border: '1px solid #E8960C' } : {}}
              >
                {p.name}
              </button>
            ))}
          </div>
        )}

        {!activeProject ? (
          <div className="text-center py-16">
            <p className="text-sm text-gray-400">No projects assigned yet.</p>
          </div>
        ) : (
          <>
            {/* Project summary card */}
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
                <span>Your task progress</span>
                <span className="font-bold text-gray-700">{pct}%</span>
              </div>
              <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                <div className="h-full rounded-full transition-all"
                  style={{ width: `${pct}%`, background: '#E8960C' }}/>
              </div>
              <p className="text-xs text-gray-400 mt-1.5">{doneTasks} of {myTasks.length} tasks done</p>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-gray-100">
              {(['tasks', 'documents'] as const).map(t => (
                <button key={t}
                  onClick={() => setTab(t)}
                  className={`px-5 py-2.5 text-sm font-semibold capitalize transition-colors border-b-2 -mb-px
                    ${tab === t
                      ? 'border-amber-500 text-amber-700'
                      : 'border-transparent text-gray-400 hover:text-gray-600'}`}
                >
                  {t === 'tasks' ? `Tasks (${myTasks.length})` : `Documents (${docs.length})`}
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
                        {items.map(item => (
                          <div key={item.id}
                            className={`flex items-start gap-3 px-4 py-3.5 ${item.status === 'completed' ? 'opacity-60' : ''}`}>
                            <button
                              onClick={() => updateTask(item.id, item.status === 'completed' ? 'in_progress' : 'completed')}
                              disabled={updating === item.id}
                              className={`mt-0.5 w-5 h-5 rounded-full border-2 shrink-0 flex items-center justify-center transition-all
                                ${item.status === 'completed'
                                  ? 'border-amber-400'
                                  : 'border-gray-300 hover:border-amber-400'}`}
                              style={item.status === 'completed' ? { background: '#E8960C', borderColor: '#E8960C' } : {}}
                            >
                              {item.status === 'completed' && (
                                <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 12 12">
                                  <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="1.8"
                                    strokeLinecap="round" strokeLinejoin="round"/>
                                </svg>
                              )}
                            </button>
                            <div className="flex-1 min-w-0">
                              <p className={`text-sm font-medium ${item.status === 'completed' ? 'line-through text-gray-400' : 'text-gray-800'}`}>
                                {item.title}
                              </p>
                              {item.description && (
                                <p className="text-xs text-gray-400 mt-0.5">{item.description}</p>
                              )}
                              {item.due_date && (
                                <p className="text-[10px] text-amber-600 mt-0.5 font-medium">
                                  Due: {new Date(item.due_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                                </p>
                              )}
                            </div>
                            <select
                              value={item.status}
                              disabled={updating === item.id}
                              onChange={e => updateTask(item.id, e.target.value)}
                              className={`text-[10px] px-2 py-1 rounded-lg font-semibold border-0 outline-none cursor-pointer shrink-0
                                ${STATUS_COLOR[item.status] || 'bg-gray-100 text-gray-500'}`}
                            >
                              {Object.entries(STATUS_LABELS).map(([v, l]) => (
                                <option key={v} value={v}>{l}</option>
                              ))}
                            </select>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* ── DOCUMENTS TAB ── */}
            {tab === 'documents' && (
              <div className="space-y-4">

                {/* Upload form */}
                <div className="bg-white border border-gray-100 rounded-2xl p-5">
                  <h3 className="text-sm font-bold text-gray-800 mb-4">Upload Document</h3>
                  <p className="text-xs text-gray-400 mb-4">
                    PDF, Word, Excel, JPG, PNG accepted. Max 20 MB.
                  </p>

                  {uploadError && (
                    <div className="bg-red-50 border border-red-100 rounded-xl px-3 py-2 mb-3">
                      <p className="text-xs text-red-600">{uploadError}</p>
                    </div>
                  )}
                  {uploadSuccess && (
                    <div className="bg-green-50 border border-green-100 rounded-xl px-3 py-2 mb-3">
                      <p className="text-xs text-green-700">{uploadSuccess}</p>
                    </div>
                  )}

                  <div className="space-y-3">
                    {/* File picker */}
                    <div>
                      <label className="text-xs font-medium text-gray-600 block mb-1">File *</label>
                      <input ref={fileRef} type="file"
                        accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp"
                        className="w-full text-xs text-gray-600 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0
                          file:text-xs file:font-semibold file:text-white cursor-pointer"
                        style={{ '--file-bg': '#E8960C' } as any}
                      />
                    </div>

                    {/* Category */}
                    <div>
                      <label className="text-xs font-medium text-gray-600 block mb-1">Document Type</label>
                      <select
                        value={uploadForm.category}
                        onChange={e => setUploadForm(f => ({ ...f, category: e.target.value }))}
                        className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm capitalize"
                      >
                        {DOC_CATEGORIES.map(c => (
                          <option key={c} value={c} className="capitalize">
                            {c.charAt(0).toUpperCase() + c.slice(1)}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Link to task (optional) */}
                    {myTasks.length > 0 && (
                      <div>
                        <label className="text-xs font-medium text-gray-600 block mb-1">Related Task (optional)</label>
                        <select
                          value={uploadForm.checklist_item_id}
                          onChange={e => setUploadForm(f => ({ ...f, checklist_item_id: e.target.value }))}
                          className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm"
                        >
                          <option value="">Not linked to a specific task</option>
                          {myTasks.map(t => (
                            <option key={t.id} value={t.id}>{t.title}</option>
                          ))}
                        </select>
                      </div>
                    )}

                    {/* Notes */}
                    <div>
                      <label className="text-xs font-medium text-gray-600 block mb-1">Notes (optional)</label>
                      <textarea
                        rows={2}
                        className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm resize-none"
                        placeholder="e.g. Invoice #1234 for uniform supply"
                        value={uploadForm.notes}
                        onChange={e => setUploadForm(f => ({ ...f, notes: e.target.value }))}
                      />
                    </div>

                    <button
                      onClick={uploadDoc} disabled={uploading}
                      className="w-full py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50"
                      style={{ background: '#E8960C' }}
                    >
                      {uploading ? 'Uploading...' : 'Upload Document'}
                    </button>
                  </div>
                </div>

                {/* Document list */}
                {docs.length === 0 ? (
                  <div className="text-center py-8 bg-white rounded-2xl border border-gray-100">
                    <p className="text-sm text-gray-400">No documents uploaded yet.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {docs.map(doc => (
                      <div key={doc.id}
                        className="bg-white border border-gray-100 rounded-xl px-4 py-3 flex items-center gap-3">
                        {/* Icon by type */}
                        <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                          style={{ background: '#F3F4F6' }}>
                          <svg className="w-5 h-5 text-gray-500" fill="none" viewBox="0 0 24 24"
                            stroke="currentColor" strokeWidth="1.5">
                            <path strokeLinecap="round" strokeLinejoin="round"
                              d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
                          </svg>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-800 truncate">{doc.file_name}</p>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-[10px] text-gray-400">{formatBytes(doc.file_size_bytes)}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 font-semibold capitalize">
                              {doc.category}
                            </span>
                            {doc.checklist_item_title && (
                              <span className="text-[10px] text-gray-400 truncate max-w-[120px]">
                                {doc.checklist_item_title}
                              </span>
                            )}
                          </div>
                          {doc.notes && <p className="text-[10px] text-gray-400 mt-0.5 truncate">{doc.notes}</p>}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[10px] text-gray-400">
                            {new Date(doc.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                          </span>
                          <button
                            onClick={() => deleteDoc(doc.id)}
                            className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors"
                          >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
                              <path strokeLinecap="round" strokeLinejoin="round"
                                d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/>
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
    </div>
  );
}
