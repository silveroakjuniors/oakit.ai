'use client';
import { useState, useEffect, useRef } from 'react';
import { getToken } from '@/lib/auth';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { API_BASE } from '@/lib/api';

interface ChecklistItem {
  id: string; category: string; title: string; description: string; owner: string;
  is_required: boolean; status: string; assigned_to_partner: boolean;
  due_date: string; completed_at: string; notes: string; sort_order: number;
  input_required: boolean; input_label?: string; input_value?: string; input_submitted_at?: string;
  signoff_required: boolean; digitally_signed_at?: string;
  physical_doc_required: boolean; physical_doc_received_at?: string;
  franchisor_approved_at?: string;
}
interface Doc {
  id: string; file_name: string; mime_type: string; file_size_bytes: number;
  category: string; document_kind: string; notes: string; created_at: string;
  checklist_item_title?: string; approved_at?: string;
}
interface CreativeRequest {
  id: string; creative_type: string; custom_type_label?: string; title: string;
  specifications: Record<string,string>; notes?: string; status: string;
  partner_name?: string; requested_at: string; delivered_at?: string;
  delivered_files: { id: string; file_name: string }[];
}
interface Project {
  id: string; name: string; city: string; status: string; priority: string;
  partner_name: string; partner_email: string; official_email: string;
  company_name: string; partner_mobile: string; expected_launch_date: string;
  budget: number; description: string; checklist: ChecklistItem[];
  documents: Doc[]; comments: any[]; creatives?: CreativeRequest[];
}

interface ActionItem {
  id: string; title: string; description?: string; assigned_to: string;
  priority: string; status: string; due_date?: string;
  meeting_title?: string; meeting_date?: string; created_by_name?: string;
}
interface Meeting {
  id: string; meeting_date: string; title: string; attendees?: string;
  summary: string; decisions?: string; next_steps?: string;
  recorded_by_name?: string; created_at: string;
  actions: ActionItem[] | null;
}

const STATUS_COLOR: Record<string,string> = { pending:'bg-gray-100 text-gray-500', in_progress:'bg-blue-100 text-blue-700', completed:'bg-green-100 text-green-700', blocked:'bg-red-100 text-red-600', not_applicable:'bg-gray-50 text-gray-300' };
const STATUS_LABELS: Record<string,string> = { pending:'Pending', in_progress:'In Progress', completed:'Completed', blocked:'Changes Requested', not_applicable:'N/A' };
const OWNER_BADGE: Record<string,string> = { franchisor:'bg-primary/10 text-primary', franchisee:'bg-amber-50 text-amber-700', both:'bg-purple-50 text-purple-700' };

const ACTION_STATUS_CYCLE: Record<string,string> = { open:'in_progress', in_progress:'done', done:'open' };
const ACTION_STATUS_COLOR: Record<string,string> = { open:'bg-gray-100 text-gray-600', in_progress:'bg-blue-100 text-blue-700', done:'bg-green-100 text-green-700' };
const PRIORITY_COLOR: Record<string,string> = { high:'bg-red-50 text-red-600', medium:'bg-amber-50 text-amber-700', low:'bg-gray-100 text-gray-500' };

export default function ProjectDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const token = getToken() || '';
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState<string | null>(null);
  const [catFilter, setCatFilter] = useState('');
  const [tab, setTab] = useState<'checklist' | 'documents' | 'creatives' | 'activity' | 'meetings'>('checklist');
  const [rejecting, setRejecting] = useState<ChecklistItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [activity, setActivity] = useState<any[]>([]);
  const [creatives, setCreatives] = useState<CreativeRequest[]>([]);
  const [updatingCreative, setUpdatingCreative] = useState<string | null>(null);

  // Meetings tab state
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [actions, setActions] = useState<ActionItem[]>([]);
  const [expandedMeeting, setExpandedMeeting] = useState<string | null>(null);
  const [showMeetingModal, setShowMeetingModal] = useState(false);
  const [meetingLoading, setMeetingLoading] = useState(false);
  const [meetingForm, setMeetingForm] = useState({
    meeting_date: new Date().toISOString().slice(0, 10),
    title: '',
    attendees: '',
    summary: '',
    decisions: '',
    next_steps: '',
  });
  const [meetingActionRows, setMeetingActionRows] = useState<{ title: string; assigned_to: string; priority: string; due_date: string }[]>([]);
  const [meetingError, setMeetingError] = useState('');
  const [savingMeeting, setSavingMeeting] = useState(false);
  // Standalone add action form
  const [showAddAction, setShowAddAction] = useState(false);
  const [addActionForm, setAddActionForm] = useState({ title: '', description: '', assigned_to: 'franchisor', priority: 'medium', due_date: '' });
  const [savingAction, setSavingAction] = useState(false);
  const [updatingAction, setUpdatingAction] = useState<string | null>(null);

  useEffect(() => { load(); }, [id]);
  useEffect(() => { if (tab === 'meetings') loadMeetingsTab(); }, [tab]);

  async function load() {
    setLoading(true);
    try {
      const r = await fetch(`${API_BASE}/api/v1/franchise/projects/${id}`, { headers: { Authorization: `Bearer ${token}` } });
      if (r.ok) setProject(await r.json());
      const a = await fetch(`${API_BASE}/api/v1/franchise/projects/${id}/activity`, { headers: { Authorization: `Bearer ${token}` } });
      if (a.ok) setActivity(await a.json());
      const cr = await fetch(`${API_BASE}/api/v1/franchise/creatives?project_id=${id}`, { headers: { Authorization: `Bearer ${token}` } });
      if (cr.ok) {
        const all: CreativeRequest[] = await cr.json();
        setCreatives(all);
      }
    } catch {} finally { setLoading(false); }
  }

  async function updateItem(itemId: string, patch: Record<string,unknown>) {
    setUpdating(itemId);
    try {
      const r = await fetch(`${API_BASE}/api/v1/franchise/projects/${id}/checklist/${itemId}`, {
        method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(patch)
      });
      if (r.ok) await load();
    } catch {} finally { setUpdating(null); }
  }

  async function approveItem(itemId: string) {
    setUpdating(itemId); setActionMsg('');
    try {
      const r = await fetch(`${API_BASE}/api/v1/franchise/projects/${id}/checklist/${itemId}/approve`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}'
      });
      const d = await r.json();
      if (!r.ok) setActionMsg(d.error || 'Approval failed');
      else { setActionMsg('Item approved and completed'); await load(); }
    } catch {} finally { setUpdating(null); }
  }

  async function rejectItem() {
    if (!rejecting || !rejectReason.trim()) return;
    setUpdating(rejecting.id);
    try {
      const r = await fetch(`${API_BASE}/api/v1/franchise/projects/${id}/checklist/${rejecting.id}/reject`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: rejectReason })
      });
      if (r.ok) { setRejecting(null); setRejectReason(''); await load(); }
    } catch {} finally { setUpdating(null); }
  }

  async function markPhysicalReceived(itemId: string) {
    setUpdating(itemId);
    try {
      const r = await fetch(`${API_BASE}/api/v1/franchise/projects/${id}/checklist/${itemId}/physical-received`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}'
      });
      const d = await r.json();
      if (!r.ok) setActionMsg(d.error || 'Failed');
      else await load();
    } catch {} finally { setUpdating(null); }
  }

  async function loadMeetingsTab() {
    setMeetingLoading(true);
    try {
      const [mR, aR] = await Promise.all([
        fetch(`${API_BASE}/api/v1/franchise/projects/${id}/meetings`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_BASE}/api/v1/franchise/projects/${id}/actions-only`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (mR.ok) setMeetings(await mR.json());
      if (aR.ok) setActions(await aR.json());
    } catch {} finally { setMeetingLoading(false); }
  }

  async function cycleActionStatus(actionId: string, currentStatus: string) {
    setUpdatingAction(actionId);
    const nextStatus = ACTION_STATUS_CYCLE[currentStatus] || 'open';
    try {
      const r = await fetch(`${API_BASE}/api/v1/franchise/projects/${id}/actions/${actionId}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (r.ok) {
        const updated = await r.json();
        setActions(prev => prev.map(a => a.id === actionId ? { ...a, status: updated.status } : a));
      }
    } catch {} finally { setUpdatingAction(null); }
  }

  async function saveAction() {
    if (!addActionForm.title.trim()) return;
    setSavingAction(true);
    try {
      const r = await fetch(`${API_BASE}/api/v1/franchise/projects/${id}/actions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(addActionForm),
      });
      if (r.ok) {
        const a = await r.json();
        setActions(prev => [a, ...prev]);
        setAddActionForm({ title: '', description: '', assigned_to: 'franchisor', priority: 'medium', due_date: '' });
        setShowAddAction(false);
      }
    } catch {} finally { setSavingAction(false); }
  }

  async function saveMeeting() {
    if (!meetingForm.title.trim() || !meetingForm.summary.trim()) {
      setMeetingError('Title and summary are required');
      return;
    }
    setSavingMeeting(true); setMeetingError('');
    try {
      const payload = {
        ...meetingForm,
        actions: meetingActionRows.filter(r => r.title.trim()),
      };
      const r = await fetch(`${API_BASE}/api/v1/franchise/projects/${id}/meetings`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const d = await r.json();
      if (!r.ok) { setMeetingError(d.error || 'Failed to save meeting'); return; }
      setMeetings(prev => [d, ...prev]);
      // Add any actions from this meeting to our actions list
      if (d.actions?.length) setActions(prev => [...d.actions, ...prev]);
      setShowMeetingModal(false);
      setMeetingForm({ meeting_date: new Date().toISOString().slice(0, 10), title: '', attendees: '', summary: '', decisions: '', next_steps: '' });
      setMeetingActionRows([]);
    } catch (e: any) {
      setMeetingError(e.message || 'Failed');
    } finally { setSavingMeeting(false); }
  }

  if (loading) return <div className='flex justify-center py-16'><div className='w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin'/></div>;
  if (!project) return <div className='p-6 text-sm text-gray-400'>Project not found</div>;

  const total = project.checklist.length;
  const done = project.checklist.filter(i => i.status === 'completed').length;
  const pct = total > 0 ? Math.round(done / total * 100) : 0;
  const pendingSignoff = project.checklist.filter(i => i.signoff_required && !i.franchisor_approved_at).length;
  const pendingInput = project.checklist.filter(i => i.input_required && !i.input_submitted_at).length;
  const categories = [...new Set(project.checklist.map(i => i.category))];

  return (
    <div className='p-6 max-w-5xl'>
      <div className='mb-5'>
        <Link href='/franchise-admin/projects' className='text-xs text-gray-400 hover:text-primary'>&larr; All Projects</Link>
        <h1 className='text-xl font-bold text-gray-900 mt-2'>{project.name}</h1>
        {project.city && <p className='text-sm text-gray-400'>{project.city}</p>}
      </div>

      <div className='grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4'>
        <div className='bg-white border border-gray-100 rounded-2xl p-4'>
          <p className='text-xs text-gray-400 font-medium'>Progress</p>
          <p className='text-2xl font-bold text-primary mt-0.5'>{pct}%</p>
          <div className='h-1.5 bg-gray-100 rounded-full mt-2 overflow-hidden'><div className='h-full bg-primary rounded-full' style={{width:pct+'%'}}/></div>
          <p className='text-[10px] text-gray-400 mt-1'>{done}/{total} items</p>
        </div>
        <div className='bg-white border border-gray-100 rounded-2xl p-4'>
          <p className='text-xs text-gray-400 font-medium'>Partner</p>
          <p className='text-sm font-bold text-gray-800 mt-0.5 truncate'>{project.partner_name || 'Not assigned'}</p>
          {project.official_email && <p className='text-[10px] text-gray-400 truncate'>{project.official_email}</p>}
        </div>
        <div className='bg-white border border-gray-100 rounded-2xl p-4'>
          <p className='text-xs text-gray-400 font-medium'>Awaiting Action</p>
          <p className='text-2xl font-bold text-amber-600 mt-0.5'>{pendingSignoff + pendingInput}</p>
          <p className='text-[10px] text-gray-400 mt-1'>{pendingSignoff} sign-off · {pendingInput} input</p>
        </div>
        <div className='bg-white border border-gray-100 rounded-2xl p-4'>
          <p className='text-xs text-gray-400 font-medium'>Status</p>
          <p className='text-sm font-bold text-gray-800 mt-0.5 capitalize'>{project.status.replace('_',' ')}</p>
          <p className='text-[10px] text-gray-400 mt-1'>{project.documents?.length || 0} documents</p>
        </div>
      </div>

      {actionMsg && <div className='mb-4 text-xs px-4 py-2 rounded-xl bg-blue-50 text-blue-700 border border-blue-100'>{actionMsg}</div>}

      <div className='flex border-b border-gray-100 mb-4'>
        {(['checklist','documents','creatives','activity','meetings'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-5 py-2.5 text-sm font-semibold capitalize border-b-2 -mb-px transition-colors
              ${tab === t ? 'border-primary text-primary' : 'border-transparent text-gray-400 hover:text-gray-600'}`}>
            {t === 'checklist' ? `Checklist (${total})` : t === 'documents' ? `Documents (${project.documents?.length || 0})` : t === 'creatives' ? `Creatives (${creatives.length})` : t === 'meetings' ? 'Meetings' : 'Activity'}
          </button>
        ))}
      </div>

      {tab === 'checklist' && (
        <>
          <div className='flex flex-wrap gap-2 mb-4'>
            <select className='px-3 py-1.5 rounded-lg border border-gray-200 text-xs' value={catFilter} onChange={e => setCatFilter(e.target.value)}>
              <option value=''>All Categories</option>{categories.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className='space-y-5'>
            {Object.entries(project.checklist.filter(i => !catFilter || i.category === catFilter).reduce((g: Record<string,ChecklistItem[]>, i) => {
              (g[i.category] = g[i.category] || []).push(i); return g;
            }, {})).map(([cat, items]) => (
              <div key={cat} className='bg-white border border-gray-100 rounded-2xl overflow-hidden'>
                <div className='px-4 py-3 bg-gray-50 border-b border-gray-100 flex items-center justify-between'>
                  <h3 className='text-xs font-bold text-gray-700 uppercase tracking-wide'>{cat}</h3>
                  <span className='text-[10px] text-gray-400'>{items.filter((i:ChecklistItem)=>i.status==='completed').length}/{items.length} done</span>
                </div>
                <div className='divide-y divide-gray-50'>
                  {items.map((item: ChecklistItem) => (
                    <div key={item.id} className={'px-4 py-3 ' + (item.franchisor_approved_at ? 'bg-green-50/40' : '')}>
                      <div className='flex items-start gap-3'>
                        <div className='flex-1 min-w-0'>
                          <div className='flex items-center gap-2 flex-wrap'>
                            <span className={'text-sm font-medium ' + (item.status === 'completed' ? 'text-gray-500' : 'text-gray-800')}>{item.title}</span>
                            {item.is_required && <span className='text-[9px] text-red-400 font-semibold'>REQUIRED</span>}
                            <span className={'text-[10px] px-1.5 py-0.5 rounded-full font-semibold capitalize ' + (OWNER_BADGE[item.owner] || '')}>{item.owner}</span>
                            {item.input_required && <span className='text-[10px] px-1.5 py-0.5 rounded-full font-semibold bg-indigo-50 text-indigo-700'>Input</span>}
                            {item.signoff_required && <span className='text-[10px] px-1.5 py-0.5 rounded-full font-semibold bg-purple-50 text-purple-700'>Sign-off</span>}
                            {item.physical_doc_required && <span className='text-[10px] px-1.5 py-0.5 rounded-full font-semibold bg-orange-50 text-orange-700'>Physical</span>}
                            {item.franchisor_approved_at && <span className='text-[10px] px-1.5 py-0.5 rounded-full font-semibold bg-green-100 text-green-700'>Approved</span>}
                          </div>
                          {item.description && <p className='text-xs text-gray-400 mt-0.5'>{item.description}</p>}

                          {/* Partner input display */}
                          {item.input_required && (
                            <div className='mt-2 rounded-lg bg-indigo-50/60 border border-indigo-100 px-3 py-2'>
                              <p className='text-[10px] font-semibold text-indigo-600 uppercase'>{item.input_label || 'Partner Input'}</p>
                              {item.input_value
                                ? <p className='text-xs text-gray-700 mt-0.5 whitespace-pre-wrap'>{item.input_value}</p>
                                : <p className='text-[10px] text-gray-400 mt-0.5'>Waiting for partner to submit</p>}
                              {item.input_submitted_at && <p className='text-[9px] text-gray-400 mt-0.5'>Submitted {new Date(item.input_submitted_at).toLocaleString('en-IN')}</p>}
                            </div>
                          )}

                          {/* Sign-off state */}
                          {item.signoff_required && (
                            <div className='mt-1.5 flex flex-wrap gap-2'>
                              <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${item.digitally_signed_at ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                                {item.digitally_signed_at ? `Digitally signed ${new Date(item.digitally_signed_at).toLocaleDateString('en-IN')}` : 'Awaiting digital sign-off'}
                              </span>
                              {item.physical_doc_required && (
                                <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${item.physical_doc_received_at ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                                  {item.physical_doc_received_at ? 'Physical doc received' : 'Physical doc pending'}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        <div className='flex flex-col items-end gap-1.5 shrink-0'>
                          <span className={'text-[10px] px-1.5 py-0.5 rounded-full font-semibold ' + (STATUS_COLOR[item.status] || '')}>{STATUS_LABELS[item.status] || item.status}</span>
                          {!item.franchisor_approved_at && (
                            <div className='flex gap-1'>
                              <button onClick={() => approveItem(item.id)} disabled={updating === item.id}
                                className='text-[10px] px-2 py-1 rounded-lg font-semibold bg-green-600 text-white hover:bg-green-700 disabled:opacity-50'>Approve</button>
                              <button onClick={() => { setRejecting(item); setRejectReason(''); }}
                                className='text-[10px] px-2 py-1 rounded-lg font-semibold bg-red-50 text-red-600 border border-red-200 hover:bg-red-100'>Reject</button>
                              {item.physical_doc_required && item.digitally_signed_at && !item.physical_doc_received_at && (
                                <button onClick={() => markPhysicalReceived(item.id)} disabled={updating === item.id}
                                  className='text-[10px] px-2 py-1 rounded-lg font-semibold bg-orange-50 text-orange-700 border border-orange-200 hover:bg-orange-100 w-full'>Physical Received</button>
                              )}
                            </div>
                          )}
                          <select value={item.status} disabled={updating === item.id} onChange={e => updateItem(item.id, { status: e.target.value })}
                            className={`text-[10px] px-2 py-1 rounded-lg font-semibold border-0 outline-none cursor-pointer ${STATUS_COLOR[item.status] || 'bg-gray-100'}`}>
                            {Object.entries(STATUS_LABELS).map(([v,l]) => <option key={v} value={v}>{l}</option>)}
                          </select>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {tab === 'documents' && (
        <div className='bg-white border border-gray-100 rounded-2xl overflow-hidden'>
          {(project.documents || []).length === 0 ? (
            <p className='text-sm text-gray-400 text-center py-10'>No documents uploaded yet</p>
          ) : (
            <div className='divide-y divide-gray-50'>
              {project.documents.map(doc => (
                <div key={doc.id} className='flex items-center gap-3 px-4 py-3'>
                  <div className='w-9 h-9 rounded-lg bg-gray-100 flex items-center justify-center shrink-0'>
                    <svg className='w-5 h-5 text-gray-500' fill='none' viewBox='0 0 24 24' stroke='currentColor' strokeWidth='1.5'><path strokeLinecap='round' strokeLinejoin='round' d='M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z'/></svg>
                  </div>
                  <div className='flex-1 min-w-0'>
                    <p className='text-sm font-medium text-gray-800 truncate'>{doc.file_name}</p>
                    <div className='flex items-center gap-2 mt-0.5'>
                      <span className='text-[10px] px-1.5 py-0.5 rounded-full font-semibold bg-amber-50 text-amber-700 capitalize'>{doc.document_kind}</span>
                      {doc.checklist_item_title && <span className='text-[10px] text-gray-400 truncate'>{doc.checklist_item_title}</span>}
                      <span className='text-[10px] text-gray-400'>{(doc.file_size_bytes/1024).toFixed(0)} KB</span>
                      <span className='text-[10px] text-gray-400'>{new Date(doc.created_at).toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</span>
                    </div>
                  </div>
                  {doc.approved_at && <span className='text-[10px] px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-semibold'>Approved</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'creatives' && (
        <div className='bg-white border border-gray-100 rounded-2xl overflow-hidden'>
          {creatives.length === 0 ? (
            <p className='text-sm text-gray-400 text-center py-10'>No creative requests yet from this partner</p>
          ) : (
            <div className='divide-y divide-gray-50'>
              {creatives.map(cr => (
                <div key={cr.id} className='px-4 py-4'>
                  <div className='flex items-start justify-between gap-3 mb-2'>
                    <div>
                      <p className='text-sm font-semibold text-gray-800'>{cr.title}</p>
                      <p className='text-xs text-gray-400'>{cr.creative_type.replace(/_/g,' ')}{cr.custom_type_label ? ` — ${cr.custom_type_label}` : ''}</p>
                      {Object.keys(cr.specifications || {}).length > 0 && (
                        <div className='flex flex-wrap gap-1.5 mt-1'>
                          {Object.entries(cr.specifications).map(([k,v]) => (
                            <span key={k} className='text-[10px] px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-600'>{k}: {v}</span>
                          ))}
                        </div>
                      )}
                      {cr.notes && <p className='text-xs text-gray-400 mt-1'>{cr.notes}</p>}
                      <p className='text-[10px] text-gray-400 mt-1'>
                        Requested {new Date(cr.requested_at).toLocaleDateString('en-IN',{day:'numeric',month:'short'})}
                        {cr.delivered_at && ` · Delivered ${new Date(cr.delivered_at).toLocaleDateString('en-IN',{day:'numeric',month:'short'})}`}
                      </p>
                    </div>
                    <div className='flex flex-col items-end gap-1.5 shrink-0'>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold capitalize ${
                        cr.status === 'delivered' ? 'bg-green-100 text-green-700' :
                        cr.status === 'requested' ? 'bg-amber-50 text-amber-700' :
                        'bg-blue-50 text-blue-700'}`}>
                        {cr.status.replace(/_/g,' ')}
                      </span>
                      {cr.status !== 'delivered' && cr.status !== 'closed' && (
                        <select
                          disabled={updatingCreative === cr.id}
                          onChange={async e => {
                            setUpdatingCreative(cr.id);
                            await fetch(`${API_BASE}/api/v1/franchise/creatives/${cr.id}`, {
                              method: 'PATCH',
                              headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                              body: JSON.stringify({ status: e.target.value }),
                            });
                            await load();
                            setUpdatingCreative(null);
                          }}
                          className='text-[10px] px-2 py-1 rounded-lg border border-gray-200 cursor-pointer'
                          defaultValue=''>
                          <option value='' disabled>Update status</option>
                          {['acknowledged','in_progress','review','delivered','revision_needed'].map(s => (
                            <option key={s} value={s}>{s.replace(/_/g,' ')}</option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                  {cr.delivered_files?.length > 0 && (
                    <div className='mt-2 pt-2 border-t border-gray-50'>
                      <p className='text-[10px] font-semibold text-gray-500 uppercase mb-1'>Delivered</p>
                      {cr.delivered_files.map(f => (
                        <p key={f.id} className='text-xs text-primary font-medium'>{f.file_name}</p>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'activity' && (
        <div className='bg-white border border-gray-100 rounded-2xl overflow-hidden'>
          {activity.length === 0 ? <p className='text-sm text-gray-400 text-center py-10'>No activity yet</p> : (
            <div className='divide-y divide-gray-50'>
              {activity.map((a: any) => (
                <div key={a.id} className='px-4 py-3 flex items-start gap-3'>
                  <div className='w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0'/>
                  <div className='flex-1 min-w-0'>
                    <p className='text-xs font-medium text-gray-700'>
                      {a.action.replace(/_/g,' ').toLowerCase()}
                      {a.entity_type === 'checklist_item' && a.details?.title ? ` — ${a.details.title}` : ''}
                    </p>
                    <p className='text-[10px] text-gray-400'>
                      {a.actor_name || a.partner_name || 'System'} · {new Date(a.created_at).toLocaleString('en-IN')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'meetings' && (
        <div className='space-y-5'>
          {meetingLoading ? (
            <div className='flex justify-center py-10'><div className='w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin'/></div>
          ) : (
            <>
              {/* Action Items panel */}
              <div className='bg-white border border-gray-100 rounded-2xl overflow-hidden'>
                <div className='px-4 py-3 bg-gray-50 border-b border-gray-100 flex items-center justify-between'>
                  <h3 className='text-sm font-bold text-gray-800'>Action Items</h3>
                  <button onClick={() => setShowAddAction(v => !v)}
                    className='text-xs px-3 py-1.5 rounded-lg font-semibold text-white'
                    style={{ background: '#E8960C' }}>
                    + Add Action
                  </button>
                </div>

                {/* Inline add-action form */}
                {showAddAction && (
                  <div className='px-4 py-4 border-b border-gray-100 bg-amber-50/40'>
                    <div className='grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3'>
                      <div className='sm:col-span-2'>
                        <label className='text-xs font-medium text-gray-600 block mb-1'>Title *</label>
                        <input value={addActionForm.title} onChange={e => setAddActionForm(f => ({ ...f, title: e.target.value }))}
                          className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm' placeholder='Action title'/>
                      </div>
                      <div className='sm:col-span-2'>
                        <label className='text-xs font-medium text-gray-600 block mb-1'>Description</label>
                        <input value={addActionForm.description} onChange={e => setAddActionForm(f => ({ ...f, description: e.target.value }))}
                          className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm' placeholder='Optional details'/>
                      </div>
                      <div>
                        <label className='text-xs font-medium text-gray-600 block mb-1'>Assigned to</label>
                        <select value={addActionForm.assigned_to} onChange={e => setAddActionForm(f => ({ ...f, assigned_to: e.target.value }))}
                          className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'>
                          <option value='franchisor'>Franchisor</option>
                          <option value='vendor'>Vendor</option>
                        </select>
                      </div>
                      <div>
                        <label className='text-xs font-medium text-gray-600 block mb-1'>Priority</label>
                        <select value={addActionForm.priority} onChange={e => setAddActionForm(f => ({ ...f, priority: e.target.value }))}
                          className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'>
                          <option value='low'>Low</option>
                          <option value='medium'>Medium</option>
                          <option value='high'>High</option>
                        </select>
                      </div>
                      <div>
                        <label className='text-xs font-medium text-gray-600 block mb-1'>Due date</label>
                        <input type='date' value={addActionForm.due_date} onChange={e => setAddActionForm(f => ({ ...f, due_date: e.target.value }))}
                          className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'/>
                      </div>
                    </div>
                    <div className='flex gap-2'>
                      <button onClick={() => { setShowAddAction(false); setAddActionForm({ title: '', description: '', assigned_to: 'franchisor', priority: 'medium', due_date: '' }); }}
                        className='px-4 py-1.5 rounded-lg border border-gray-200 text-sm text-gray-600'>Cancel</button>
                      <button onClick={saveAction} disabled={savingAction || !addActionForm.title.trim()}
                        className='px-4 py-1.5 rounded-lg text-white text-sm font-semibold disabled:opacity-50'
                        style={{ background: '#E8960C' }}>
                        {savingAction ? 'Saving...' : 'Save Action'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Grouped action list */}
                {actions.filter(a => a.status !== 'done').length === 0 ? (
                  <p className='text-sm text-gray-400 text-center py-8'>No open actions.</p>
                ) : (
                  (['franchisor', 'vendor'] as const).map(group => {
                    const groupActions = actions.filter(a => a.assigned_to === group && a.status !== 'done');
                    if (groupActions.length === 0) return null;
                    return (
                      <div key={group}>
                        <div className='px-4 py-2 bg-gray-50/70 border-b border-gray-100'>
                          <span className='text-[10px] font-bold uppercase tracking-wide text-gray-500'>
                            {group === 'franchisor' ? 'Franchisor' : 'Vendor'}
                          </span>
                        </div>
                        <div className='divide-y divide-gray-50'>
                          {groupActions.map(a => (
                            <div key={a.id} className='px-4 py-3 flex items-start gap-3'>
                              <div className='flex-1 min-w-0'>
                                <p className='text-sm font-medium text-gray-800'>{a.title}</p>
                                {a.due_date && (
                                  <p className='text-[10px] text-amber-600 mt-0.5 font-medium'>
                                    Due: {new Date(a.due_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                                  </p>
                                )}
                              </div>
                              <div className='flex items-center gap-1.5 shrink-0'>
                                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold capitalize ${PRIORITY_COLOR[a.priority] || 'bg-gray-100 text-gray-500'}`}>
                                  {a.priority}
                                </span>
                                <button
                                  onClick={() => cycleActionStatus(a.id, a.status)}
                                  disabled={updatingAction === a.id}
                                  className={`text-[10px] px-2 py-1 rounded-lg font-semibold cursor-pointer disabled:opacity-50 ${ACTION_STATUS_COLOR[a.status] || 'bg-gray-100 text-gray-600'}`}>
                                  {a.status.replace('_', ' ')}
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Record meeting button */}
              <div className='flex justify-end'>
                <button onClick={() => setShowMeetingModal(true)}
                  className='px-5 py-2.5 rounded-xl text-white text-sm font-semibold'
                  style={{ background: '#E8960C' }}>
                  + Record a Meeting
                </button>
              </div>

              {/* Meeting history */}
              {meetings.length === 0 ? (
                <div className='bg-white border border-gray-100 rounded-2xl p-8 text-center'>
                  <p className='text-sm text-gray-400'>No meetings recorded yet.</p>
                </div>
              ) : (
                <div className='space-y-3'>
                  {meetings.map(m => (
                    <div key={m.id} className='bg-white border border-gray-100 rounded-2xl overflow-hidden'>
                      <button
                        onClick={() => setExpandedMeeting(e => e === m.id ? null : m.id)}
                        className='w-full text-left px-4 py-3.5 flex items-start justify-between gap-3 hover:bg-gray-50 transition-colors'>
                        <div className='flex-1 min-w-0'>
                          <p className='text-sm font-semibold text-gray-900'>{m.title}</p>
                          <p className='text-xs text-gray-400 mt-0.5'>
                            {new Date(m.meeting_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}
                            {m.attendees && ` · ${m.attendees}`}
                          </p>
                        </div>
                        <svg className={`w-4 h-4 text-gray-400 mt-0.5 shrink-0 transition-transform ${expandedMeeting === m.id ? 'rotate-180' : ''}`}
                          fill='none' viewBox='0 0 24 24' stroke='currentColor' strokeWidth='2'>
                          <path strokeLinecap='round' strokeLinejoin='round' d='M19 9l-7 7-7-7'/>
                        </svg>
                      </button>

                      {expandedMeeting === m.id && (
                        <div className='px-4 pb-4 space-y-3 border-t border-gray-100'>
                          {m.summary && (
                            <div className='pt-3'>
                              <p className='text-[10px] font-bold uppercase tracking-wide text-gray-500 mb-1'>Summary</p>
                              <p className='text-sm text-gray-700 whitespace-pre-wrap'>{m.summary}</p>
                            </div>
                          )}
                          {m.decisions && (
                            <div>
                              <p className='text-[10px] font-bold uppercase tracking-wide text-gray-500 mb-1'>Decisions</p>
                              <p className='text-sm text-gray-700 whitespace-pre-wrap'>{m.decisions}</p>
                            </div>
                          )}
                          {m.next_steps && (
                            <div>
                              <p className='text-[10px] font-bold uppercase tracking-wide text-gray-500 mb-1'>Next Steps</p>
                              <p className='text-sm text-gray-700 whitespace-pre-wrap'>{m.next_steps}</p>
                            </div>
                          )}
                          {m.actions && m.actions.length > 0 && (
                            <div>
                              <p className='text-[10px] font-bold uppercase tracking-wide text-gray-500 mb-2'>Actions from this meeting</p>
                              <div className='space-y-1.5'>
                                {m.actions.map(a => (
                                  <div key={a.id} className='flex items-center gap-2 px-3 py-2 rounded-lg bg-gray-50'>
                                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold capitalize ${PRIORITY_COLOR[a.priority] || 'bg-gray-100'}`}>
                                      {a.priority}
                                    </span>
                                    <span className='text-xs text-gray-800 flex-1'>{a.title}</span>
                                    <span className='text-[10px] text-gray-500 capitalize'>{a.assigned_to}</span>
                                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${ACTION_STATUS_COLOR[a.status] || 'bg-gray-100 text-gray-600'}`}>
                                      {a.status.replace('_', ' ')}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                          {m.recorded_by_name && (
                            <p className='text-[10px] text-gray-400 pt-1'>
                              Recorded by {m.recorded_by_name} &middot; {new Date(m.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Record Meeting modal */}
      {showMeetingModal && (
        <div className='fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 overflow-y-auto'>
          <div className='bg-white rounded-2xl shadow-2xl w-full max-w-lg my-6'>
            <div className='px-5 py-4 border-b border-gray-100 flex items-center justify-between'>
              <h3 className='text-sm font-bold text-gray-900'>Record a Meeting</h3>
              <button onClick={() => { setShowMeetingModal(false); setMeetingError(''); }}
                className='w-7 h-7 rounded-full flex items-center justify-center hover:bg-gray-100 text-gray-400'>
                <svg className='w-4 h-4' fill='none' viewBox='0 0 24 24' stroke='currentColor' strokeWidth='2'><path strokeLinecap='round' strokeLinejoin='round' d='M6 18L18 6M6 6l12 12'/></svg>
              </button>
            </div>
            <div className='px-5 py-4 space-y-4 max-h-[70vh] overflow-y-auto'>
              {meetingError && (
                <div className='bg-red-50 border border-red-100 rounded-xl px-3 py-2'>
                  <p className='text-xs text-red-600'>{meetingError}</p>
                </div>
              )}
              <div className='grid grid-cols-2 gap-3'>
                <div>
                  <label className='text-xs font-medium text-gray-600 block mb-1'>Meeting date *</label>
                  <input type='date' value={meetingForm.meeting_date}
                    onChange={e => setMeetingForm(f => ({ ...f, meeting_date: e.target.value }))}
                    className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'/>
                </div>
                <div>
                  <label className='text-xs font-medium text-gray-600 block mb-1'>Title *</label>
                  <input value={meetingForm.title} onChange={e => setMeetingForm(f => ({ ...f, title: e.target.value }))}
                    placeholder='Week 1 Status Connect'
                    className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'/>
                </div>
              </div>
              <div>
                <label className='text-xs font-medium text-gray-600 block mb-1'>Attendees</label>
                <input value={meetingForm.attendees} onChange={e => setMeetingForm(f => ({ ...f, attendees: e.target.value }))}
                  placeholder='Dr. Kenneth Mark, Pavan Nagaraj'
                  className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'/>
              </div>
              <div>
                <label className='text-xs font-medium text-gray-600 block mb-1'>Summary *</label>
                <textarea rows={3} value={meetingForm.summary} onChange={e => setMeetingForm(f => ({ ...f, summary: e.target.value }))}
                  placeholder='What was discussed...'
                  className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm resize-none'/>
              </div>
              <div>
                <label className='text-xs font-medium text-gray-600 block mb-1'>Decisions</label>
                <textarea rows={2} value={meetingForm.decisions} onChange={e => setMeetingForm(f => ({ ...f, decisions: e.target.value }))}
                  placeholder='Decisions made...'
                  className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm resize-none'/>
              </div>
              <div>
                <label className='text-xs font-medium text-gray-600 block mb-1'>Next steps</label>
                <textarea rows={2} value={meetingForm.next_steps} onChange={e => setMeetingForm(f => ({ ...f, next_steps: e.target.value }))}
                  placeholder='Next steps agreed...'
                  className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm resize-none'/>
              </div>

              {/* Action items repeater */}
              <div>
                <div className='flex items-center justify-between mb-2'>
                  <label className='text-xs font-medium text-gray-600'>Action items from this meeting</label>
                  <button onClick={() => setMeetingActionRows(r => [...r, { title: '', assigned_to: 'franchisor', priority: 'medium', due_date: '' }])}
                    className='text-xs px-2 py-1 rounded-lg border border-amber-300 text-amber-700 font-semibold hover:bg-amber-50'>
                    + Add Another Action
                  </button>
                </div>
                {meetingActionRows.length === 0 && (
                  <p className='text-xs text-gray-400'>No action items yet — click "+ Add Another Action" to add one.</p>
                )}
                <div className='space-y-2'>
                  {meetingActionRows.map((row, i) => (
                    <div key={i} className='flex items-start gap-2 p-3 bg-gray-50 rounded-xl'>
                      <div className='flex-1 grid grid-cols-2 gap-2'>
                        <input value={row.title} onChange={e => setMeetingActionRows(rows => rows.map((r, j) => j === i ? { ...r, title: e.target.value } : r))}
                          placeholder='Action title' className='col-span-2 px-2 py-1.5 rounded-lg border border-gray-200 text-xs'/>
                        <select value={row.assigned_to} onChange={e => setMeetingActionRows(rows => rows.map((r, j) => j === i ? { ...r, assigned_to: e.target.value } : r))}
                          className='px-2 py-1.5 rounded-lg border border-gray-200 text-xs'>
                          <option value='franchisor'>Franchisor</option>
                          <option value='vendor'>Vendor</option>
                        </select>
                        <select value={row.priority} onChange={e => setMeetingActionRows(rows => rows.map((r, j) => j === i ? { ...r, priority: e.target.value } : r))}
                          className='px-2 py-1.5 rounded-lg border border-gray-200 text-xs'>
                          <option value='low'>Low</option>
                          <option value='medium'>Medium</option>
                          <option value='high'>High</option>
                        </select>
                        <input type='date' value={row.due_date} onChange={e => setMeetingActionRows(rows => rows.map((r, j) => j === i ? { ...r, due_date: e.target.value } : r))}
                          className='col-span-2 px-2 py-1.5 rounded-lg border border-gray-200 text-xs'/>
                      </div>
                      <button onClick={() => setMeetingActionRows(rows => rows.filter((_, j) => j !== i))}
                        className='w-7 h-7 rounded-lg flex items-center justify-center hover:bg-red-50 text-gray-400 hover:text-red-500 mt-0.5 shrink-0'>
                        <svg className='w-4 h-4' fill='none' viewBox='0 0 24 24' stroke='currentColor' strokeWidth='1.8'>
                          <path strokeLinecap='round' strokeLinejoin='round' d='M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16'/>
                        </svg>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className='px-5 py-4 border-t border-gray-100 flex gap-2'>
              <button onClick={() => { setShowMeetingModal(false); setMeetingError(''); }}
                className='flex-1 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-600 font-semibold'>Cancel</button>
              <button onClick={saveMeeting} disabled={savingMeeting}
                className='flex-1 py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50'
                style={{ background: '#E8960C' }}>
                {savingMeeting ? 'Saving...' : 'Save Meeting'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject modal */}
      {rejecting && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4'>
          <div className='bg-white rounded-2xl shadow-2xl w-full max-w-sm p-5'>
            <h3 className='text-sm font-bold text-gray-900 mb-1'>Request Changes</h3>
            <p className='text-xs text-gray-400 mb-3'>{rejecting.title}</p>
            <textarea value={rejectReason} onChange={e => setRejectReason(e.target.value)} rows={3}
              className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm resize-none'
              placeholder='What needs to change?'/>
            <div className='flex gap-2 mt-3'>
              <button onClick={() => setRejecting(null)} className='flex-1 py-2 rounded-xl border border-gray-200 text-sm text-gray-600'>Cancel</button>
              <button onClick={rejectItem} disabled={!rejectReason.trim()} className='flex-1 py-2 rounded-xl bg-red-600 text-white text-sm font-semibold disabled:opacity-50'>Send to Partner</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
