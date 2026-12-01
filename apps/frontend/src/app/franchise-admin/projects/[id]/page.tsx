'use client';
import { useState, useEffect } from 'react';
import { getToken } from '@/lib/auth';
import { useParams, useRouter } from 'next/navigation';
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

const STATUS_COLOR: Record<string,string> = { pending:'bg-gray-100 text-gray-500', in_progress:'bg-blue-100 text-blue-700', completed:'bg-green-100 text-green-700', blocked:'bg-red-100 text-red-600', not_applicable:'bg-gray-50 text-gray-300' };
const STATUS_LABELS: Record<string,string> = { pending:'Pending', in_progress:'In Progress', completed:'Completed', blocked:'Changes Requested', not_applicable:'N/A' };
const OWNER_BADGE: Record<string,string> = { franchisor:'bg-primary/10 text-primary', franchisee:'bg-amber-50 text-amber-700', both:'bg-purple-50 text-purple-700' };

export default function ProjectDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const token = getToken() || '';
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState<string | null>(null);
  const [catFilter, setCatFilter] = useState('');
  const [tab, setTab] = useState<'checklist' | 'documents' | 'creatives' | 'activity'>('checklist');
  const [rejecting, setRejecting] = useState<ChecklistItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [activity, setActivity] = useState<any[]>([]);
  const [creatives, setCreatives] = useState<CreativeRequest[]>([]);
  const [updatingCreative, setUpdatingCreative] = useState<string | null>(null);

  useEffect(() => { load(); }, [id]);

  async function load() {
    setLoading(true);
    try {
      const r = await fetch(`${API_BASE}/api/v1/franchise/projects/${id}`, { headers: { Authorization: `Bearer ${token}` } });
      if (r.ok) setProject(await r.json());
      const a = await fetch(`${API_BASE}/api/v1/franchise/projects/${id}/activity`, { headers: { Authorization: `Bearer ${token}` } });
      if (a.ok) setActivity(await a.json());
      const cr = await fetch(`${API_BASE}/api/v1/franchise/creatives?project_id=${id}`, { headers: { Authorization: `Bearer ${token}` } });
      if (cr.ok) {
        const all = await cr.json();
        setCreatives(all.filter((c: CreativeRequest) => (project?.id || id)));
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
        {(['checklist','documents','creatives','activity'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-5 py-2.5 text-sm font-semibold capitalize border-b-2 -mb-px transition-colors
              ${tab === t ? 'border-primary text-primary' : 'border-transparent text-gray-400 hover:text-gray-600'}`}>
            {t === 'checklist' ? `Checklist (${total})` : t === 'documents' ? `Documents (${project.documents?.length || 0})` : t === 'creatives' ? `Creatives (${creatives.length})` : 'Activity'}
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
                            className='text-[10px] px-2 py-1 rounded-lg font-semibold border-0 outline-none cursor-pointer ' + (STATUS_COLOR[item.status] || 'bg-gray-100')}>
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
