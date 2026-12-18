'use client';
import { useState, useEffect } from 'react';
import { apiGet, apiPost, apiPatch, apiDelete } from '@/lib/api';
import { getToken } from '@/lib/auth';
import Link from 'next/link';

interface Project {
  id: string; name: string; city: string; status: string; priority: string;
  partner_name: string; partner_email: string; company_name: string;
  expected_launch_date: string; total_items: number; completed_items: number;
  created_at: string;
}
interface Partner { id: string; name: string; email: string; official_email?: string; company_name: string; is_active: boolean; invite_accepted_at: string | null; }

const STATUS_COLOR: Record<string,string> = { active:'bg-green-100 text-green-700', draft:'bg-gray-100 text-gray-500', on_hold:'bg-amber-100 text-amber-700', completed:'bg-blue-100 text-blue-700', cancelled:'bg-red-100 text-red-500' };
const PRI_COLOR: Record<string,string> = { critical:'bg-red-100 text-red-700', high:'bg-orange-100 text-orange-700', medium:'bg-yellow-100 text-yellow-700', low:'bg-gray-100 text-gray-500' };

export default function ProjectsPage() {
  const token = getToken() || '';
  const [projects, setProjects] = useState<Project[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [showPartners, setShowPartners] = useState(false);
  const [resending, setResending] = useState<string | null>(null);
  const [resendMsg, setResendMsg] = useState('');
  const [editing, setEditing] = useState<Partner | null>(null);
  const [editForm, setEditForm] = useState({ name: '', email: '', official_email: '', mobile: '', company_name: '', city: '' });
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');
  const [form, setForm] = useState({ name:'', city:'', franchise_partner_id:'', expected_launch_date:'', priority:'high', description:'', budget:'' });
  const [inviteForm, setInviteForm] = useState({ name:'', email:'', official_email:'', mobile:'', company_name:'', city:'' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [inviteResult, setInviteResult] = useState('');

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    try {
      const [p, pt] = await Promise.all([
        apiGet<Project[]>('/api/v1/franchise/projects', token),
        apiGet<Partner[]>('/api/v1/franchise/partners', token),
      ]);
      setProjects(Array.isArray(p) ? p : []);
      setPartners(Array.isArray(pt) ? pt : []);
    } catch {}
    finally { setLoading(false); }
  }

  async function createProject() {
    if (!form.name.trim()) { setError('Project name is required'); return; }
    setSaving(true); setError('');
    try {
      await apiPost('/api/v1/franchise/projects', { ...form, budget: form.budget ? parseFloat(form.budget) : undefined }, token);
      setShowCreate(false); setForm({ name:'', city:'', franchise_partner_id:'', expected_launch_date:'', priority:'high', description:'', budget:'' });
      await load();
    } catch (e: any) { setError(e?.message || 'Failed to create'); }
    finally { setSaving(false); }
  }

  async function invitePartner() {
    if (!inviteForm.name.trim() || !inviteForm.email.trim()) { setError('Name and email are required'); return; }
    setSaving(true); setError('');
    try {
      const r = await apiPost<{ invite_url: string; official_email?: string; email?: string }>('/api/v1/franchise/partners', inviteForm, token);
      setInviteResult('Partner invited. Invite email sent to ' + (r.official_email || r.email || 'partner'));
      setInviteForm({ name:'', email:'', official_email:'', mobile:'', company_name:'', city:'' });
      await load();
    } catch (e: any) { setError(e?.message || 'Failed to invite'); }
    finally { setSaving(false); }
  }

  async function resendInvite(partnerId: string) {
    setResending(partnerId); setResendMsg('');
    try {
      const r = await apiPost<{ sent_to: string }>('/api/v1/franchise/partners/' + partnerId + '/resend-invite', {}, token);
      setResendMsg('Invite re-sent to ' + r.sent_to);
      await load();
    } catch (e: any) { setResendMsg(e?.message || 'Failed to resend'); }
    finally { setResending(null); }
  }

  function startEdit(p: Partner) {
    setEditing(p);
    setEditError('');
    setEditForm({
      name: p.name, email: p.email, official_email: p.official_email || '',
      mobile: '', company_name: p.company_name || '', city: '',
    });
  }

  async function saveEdit() {
    if (!editing) return;
    if (!editForm.name.trim()) { setEditError('Name is required'); return; }
    setSavingEdit(true); setEditError('');
    try {
      const patch: Record<string, unknown> = { name: editForm.name.trim() };
      if (editForm.email.trim()) patch.email = editForm.email.trim();
      if (editForm.official_email.trim()) patch.official_email = editForm.official_email.trim();
      if (editForm.mobile.trim()) patch.mobile = editForm.mobile.trim();
      if (editForm.company_name.trim()) patch.company_name = editForm.company_name.trim();
      await apiPatch('/api/v1/franchise/partners/' + editing.id, patch, token);
      setEditing(null);
      setResendMsg('Partner updated');
      await load();
    } catch (e: any) { setEditError(e?.message || 'Failed to update'); }
    finally { setSavingEdit(false); }
  }

  async function deletePartner(p: Partner) {
    if (!confirm(`Delete partner "${p.name}"? This cannot be undone.`)) return;
    try {
      await apiDelete('/api/v1/franchise/partners/' + p.id, token);
      setResendMsg('Partner deleted');
      await load();
    } catch (e: any) { setResendMsg(e?.message || 'Failed to delete'); }
  }

  const pct = (p: Project) => p.total_items > 0 ? Math.round((p.completed_items / p.total_items) * 100) : 0;

  return (
    <div className="p-6 max-w-6xl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Franchise Projects</h1>
          <p className="text-sm text-gray-400 mt-0.5">Manage franchise onboarding projects and partner checklists</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => { setShowPartners(true); setResendMsg(''); }} className="px-4 py-2 rounded-xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50">Partners</button>
          <button onClick={() => { setShowInvite(true); setError(''); setInviteResult(''); }} className="px-4 py-2 rounded-xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50">+ Invite Partner</button>
          <button onClick={() => { setShowCreate(true); setError(''); }} className="px-4 py-2 rounded-xl bg-primary text-white text-sm font-semibold hover:opacity-90">+ New Project</button>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin"/></div>
      ) : projects.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-2xl border border-gray-100">
          <div className="w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-3">
            <svg className="w-6 h-6 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"/></svg>
          </div>
          <p className="text-sm font-semibold text-gray-700">No onboarding projects yet</p>
          <p className="text-xs text-gray-400 mt-1">Create a project to start tracking a new franchise onboarding</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map(p => (
            <Link key={p.id} href={"/franchise-admin/projects/" + p.id}
              className="bg-white border border-gray-100 rounded-2xl p-5 hover:shadow-md transition-all block">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <p className="text-sm font-bold text-gray-900">{p.name}</p>
                  {p.city && <p className="text-xs text-gray-400 mt-0.5">{p.city}</p>}
                </div>
                <span className={"text-[10px] px-2 py-0.5 rounded-full font-semibold capitalize " + (STATUS_COLOR[p.status] || 'bg-gray-100 text-gray-500')}>{p.status.replace('_',' ')}</span>
              </div>
              {p.partner_name && <p className="text-xs text-gray-500 mb-3">Partner: <span className="font-medium text-gray-700">{p.partner_name}</span>{p.company_name ? ' · ' + p.company_name : ''}</p>}
              <div className="mb-3">
                <div className="flex justify-between text-xs text-gray-400 mb-1">
                  <span>Progress</span><span className="font-semibold text-gray-700">{pct(p)}%</span>
                </div>
                <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                  <div className="h-full bg-primary rounded-full" style={{ width: pct(p) + '%' }}/>
                </div>
                <p className="text-[10px] text-gray-400 mt-1">{p.completed_items} / {p.total_items} items completed</p>
              </div>
              <div className="flex items-center justify-between">
                <span className={"text-[10px] px-1.5 py-0.5 rounded-full font-semibold capitalize " + (PRI_COLOR[p.priority] || '')}>{p.priority}</span>
                {p.expected_launch_date && <span className="text-[10px] text-gray-400">Launch: {new Date(p.expected_launch_date).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'2-digit'})}</span>}
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Partners management modal */}
      {showPartners && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-bold text-gray-900">Franchise Partners</h2>
                <p className="text-xs text-gray-400 mt-0.5">{partners.length} partner{partners.length !== 1 ? 's' : ''}</p>
              </div>
              <button onClick={() => setShowPartners(false)} className="w-7 h-7 rounded-lg hover:bg-gray-100 text-gray-400 text-lg">&times;</button>
            </div>

            {resendMsg && <div className="bg-blue-50 border border-blue-100 rounded-lg px-3 py-2 mb-3 text-xs text-blue-700">{resendMsg}</div>}

            {editing ? (
              <div className="space-y-3 border border-gray-200 rounded-xl p-4 bg-gray-50">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold text-gray-800">Edit Partner</p>
                  <button onClick={() => setEditing(null)} className="w-6 h-6 rounded-lg hover:bg-gray-200 text-gray-400">&times;</button>
                </div>
                {editError && <p className="text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2">{editError}</p>}
                <div><label className="text-xs font-medium text-gray-600">Name</label><input className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm" value={editForm.name} onChange={e => setEditForm(f => ({...f, name: e.target.value}))}/></div>
                <div><label className="text-xs font-medium text-gray-600">Email</label><input type="email" className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm" value={editForm.email} onChange={e => setEditForm(f => ({...f, email: e.target.value}))}/></div>
                <div><label className="text-xs font-medium text-gray-600">Official Email</label><input className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm font-mono" value={editForm.official_email} onChange={e => setEditForm(f => ({...f, official_email: e.target.value}))}/></div>
                <div><label className="text-xs font-medium text-gray-600">Mobile</label><input className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm" placeholder="Leave blank to keep" value={editForm.mobile} onChange={e => setEditForm(f => ({...f, mobile: e.target.value}))}/></div>
                <div><label className="text-xs font-medium text-gray-600">Company</label><input className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm" value={editForm.company_name} onChange={e => setEditForm(f => ({...f, company_name: e.target.value}))}/></div>
                <div className="flex gap-2 pt-1">
                  <button onClick={() => setEditing(null)} className="flex-1 py-2 rounded-xl border border-gray-200 text-sm text-gray-600">Cancel</button>
                  <button onClick={saveEdit} disabled={savingEdit} className="flex-1 py-2 rounded-xl bg-primary text-white text-sm font-semibold disabled:opacity-50">{savingEdit ? 'Saving...' : 'Save Changes'}</button>
                </div>
              </div>
            ) : partners.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-8">No partners invited yet</p>
            ) : (
              <div className="space-y-2">
                {partners.map(p => (
                  <div key={p.id} className="border border-gray-100 rounded-xl px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-800">{p.name}</p>
                        <p className="text-xs text-gray-400 truncate">{p.official_email || p.email}</p>
                        {p.company_name && <p className="text-[10px] text-gray-400">{p.company_name}</p>}
                      </div>
                      <span className={`shrink-0 text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                        p.is_active ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700'
                      }`}>
                        {p.is_active ? 'Active' : 'Invite Pending'}
                      </span>
                    </div>
                    {!p.is_active && (
                      <button
                        onClick={() => resendInvite(p.id)}
                        disabled={resending === p.id}
                        className="mt-2 w-full py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-700 text-xs font-semibold hover:bg-amber-100 disabled:opacity-50"
                      >
                        {resending === p.id ? 'Sending...' : 'Resend Invite Email'}
                      </button>
                    )}
                    <div className="mt-2 flex gap-2">
                      <button
                        onClick={() => startEdit(p)}
                        className="flex-1 py-1.5 rounded-lg border border-gray-200 bg-white text-gray-600 text-xs font-semibold hover:bg-gray-50"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => deletePartner(p)}
                        className="flex-1 py-1.5 rounded-lg border border-red-200 bg-red-50 text-red-600 text-xs font-semibold hover:bg-red-100"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button onClick={() => { setShowPartners(false); setShowInvite(true); }} className="mt-4 w-full py-2 rounded-xl bg-primary text-white text-sm font-semibold">
              + Invite New Partner
            </button>
          </div>
        </div>
      )}

      {/* Create project modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <h2 className="text-base font-bold text-gray-900 mb-4">New Onboarding Project</h2>
            {error && <p className="text-xs text-red-600 mb-3">{error}</p>}
            <div className="space-y-3">
              <div><label className="text-xs font-medium text-gray-600">Project Name *</label><input className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm" placeholder="e.g. Silver Oak Juniors – Whitefield" value={form.name} onChange={e => setForm(f => ({...f,name:e.target.value}))}/></div>
              <div><label className="text-xs font-medium text-gray-600">City</label><input className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm" placeholder="City name" value={form.city} onChange={e => setForm(f => ({...f,city:e.target.value}))}/></div>
              <div><label className="text-xs font-medium text-gray-600">Assign Partner</label>
                <select className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm" value={form.franchise_partner_id} onChange={e => setForm(f => ({...f,franchise_partner_id:e.target.value}))}>
                  <option value="">No partner yet</option>
                  {partners.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.company_name || p.email}{!p.is_active ? ' (invite pending)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div><label className="text-xs font-medium text-gray-600">Expected Launch Date</label><input type="date" className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm" value={form.expected_launch_date} onChange={e => setForm(f => ({...f,expected_launch_date:e.target.value}))}/></div>
              <div><label className="text-xs font-medium text-gray-600">Priority</label>
                <select className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm" value={form.priority} onChange={e => setForm(f => ({...f,priority:e.target.value}))}>
                  <option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
                </select>
              </div>
              <div><label className="text-xs font-medium text-gray-600">Notes</label><textarea className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm resize-none" rows={2} value={form.description} onChange={e => setForm(f => ({...f,description:e.target.value}))}/></div>
            </div>
            <div className="flex gap-2 mt-5">
              <button onClick={() => setShowCreate(false)} className="flex-1 py-2 rounded-xl border border-gray-200 text-sm text-gray-600">Cancel</button>
              <button onClick={createProject} disabled={saving} className="flex-1 py-2 rounded-xl bg-primary text-white text-sm font-semibold disabled:opacity-50">{saving ? 'Creating...' : 'Create Project'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Invite partner modal */}
      {showInvite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <h2 className="text-base font-bold text-gray-900 mb-4">Invite Franchise Partner</h2>
            {error && <p className="text-xs text-red-600 mb-3">{error}</p>}
            {inviteResult && <div className="bg-green-50 border border-green-200 rounded-lg p-3 mb-3 text-xs text-green-700 break-all">{inviteResult}</div>}
            <div className="space-y-3">
              <div><label className="text-xs font-medium text-gray-600">Partner Name *</label><input className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm" placeholder="Full name" value={inviteForm.name} onChange={e => setInviteForm(f => ({...f,name:e.target.value}))}/></div>
              <div><label className="text-xs font-medium text-gray-600">Email *</label><input type="email" className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm" placeholder="partner@email.com" value={inviteForm.email} onChange={e => setInviteForm(f => ({...f,email:e.target.value}))}/></div>
              <div>
                <label className="text-xs font-medium text-gray-600">Official Email (silveroakjuniors.in)</label>
                <input className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm font-mono" placeholder="whitefield@silveroakjuniors.in" value={inviteForm.official_email} onChange={e => setInviteForm(f => ({...f,official_email:e.target.value}))}/>
                <p className="text-[10px] text-gray-400 mt-0.5">All automated emails will be sent to this address. Must end in @silveroakjuniors.in</p>
              </div>
              <div><label className="text-xs font-medium text-gray-600">Mobile</label><input className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm" placeholder="10-digit mobile" value={inviteForm.mobile} onChange={e => setInviteForm(f => ({...f,mobile:e.target.value}))}/></div>
              <div><label className="text-xs font-medium text-gray-600">Company / Business Name</label><input className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm" value={inviteForm.company_name} onChange={e => setInviteForm(f => ({...f,company_name:e.target.value}))}/></div>
              <div><label className="text-xs font-medium text-gray-600">City</label><input className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm" value={inviteForm.city} onChange={e => setInviteForm(f => ({...f,city:e.target.value}))}/></div>
            </div>
            <div className="flex gap-2 mt-5">
              <button onClick={() => { setShowInvite(false); setInviteResult(''); setError(''); }} className="flex-1 py-2 rounded-xl border border-gray-200 text-sm text-gray-600">Close</button>
              {!inviteResult && <button onClick={invitePartner} disabled={saving} className="flex-1 py-2 rounded-xl bg-primary text-white text-sm font-semibold disabled:opacity-50">{saving ? 'Inviting...' : 'Send Invite'}</button>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}