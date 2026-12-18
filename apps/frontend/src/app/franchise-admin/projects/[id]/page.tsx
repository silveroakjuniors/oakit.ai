'use client';
import { useState, useEffect, useRef } from 'react';
import { getToken } from '@/lib/auth';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { API_BASE } from '@/lib/api';

interface ChecklistItem { id:string; category:string; title:string; description:string; owner:string; is_required:boolean; status:string; assigned_to_partner:boolean; due_date:string; completed_at:string; notes:string; sort_order:number; input_required:boolean; input_label?:string; input_value?:string; input_submitted_at?:string; signoff_required:boolean; digitally_signed_at?:string; physical_doc_required:boolean; physical_doc_received_at?:string; franchisor_approved_at?:string; }
interface Doc { id:string; file_name:string; mime_type:string; file_size_bytes:number; category:string; document_kind:string; notes:string; created_at:string; checklist_item_title?:string; approved_at?:string; }
interface CreativeRequest { id:string; creative_type:string; custom_type_label?:string; title:string; specifications:Record<string,string>; notes?:string; status:string; partner_name?:string; requested_at:string; delivered_at?:string; delivered_files:{id:string;file_name:string}[]; }
interface Project { id:string; name:string; city:string; status:string; priority:string; partner_name:string; partner_email:string; official_email:string; company_name:string; partner_mobile:string; expected_launch_date:string; budget:number; description:string; checklist:ChecklistItem[]; documents:Doc[]; comments:any[]; creatives?:CreativeRequest[]; }
interface ActionItem { id:string; title:string; description?:string; assigned_to:string; priority:string; status:string; due_date?:string; notes?:string; meeting_title?:string; meeting_date?:string; created_by_name?:string; }
interface Meeting { id:string; meeting_date:string; title:string; attendees?:string; summary:string; decisions?:string; next_steps?:string; recorded_by_name?:string; created_at:string; actions:ActionItem[]|null; }

const SC: Record<string,string> = { pending:'bg-gray-100 text-gray-500', in_progress:'bg-blue-100 text-blue-700', completed:'bg-green-100 text-green-700', blocked:'bg-red-100 text-red-600', not_applicable:'bg-gray-50 text-gray-300' };
const SL: Record<string,string> = { pending:'Pending', in_progress:'In Progress', completed:'Completed', blocked:'Changes Requested', not_applicable:'N/A' };
const OB: Record<string,string> = { franchisor:'bg-primary/10 text-primary', franchisee:'bg-amber-50 text-amber-700', both:'bg-purple-50 text-purple-700' };
const ASC: Record<string,string> = { open:'bg-gray-100 text-gray-600', in_progress:'bg-blue-100 text-blue-700', done:'bg-green-100 text-green-700', cancelled:'bg-red-50 text-red-500' };
const PC: Record<string,string> = { high:'bg-red-50 text-red-600', medium:'bg-amber-50 text-amber-700', low:'bg-gray-100 text-gray-500' };

export default function ProjectDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const token = getToken() || '';
  const fileRef = useRef<HTMLInputElement>(null);
  const [project, setProject] = useState<Project|null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState<string|null>(null);
  const [catFilter, setCatFilter] = useState('');
  const [tab, setTab] = useState<'checklist'|'documents'|'creatives'|'activity'|'meetings'>('checklist');
  const [rejecting, setRejecting] = useState<ChecklistItem|null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [activity, setActivity] = useState<any[]>([]);
  const [creatives, setCreatives] = useState<CreativeRequest[]>([]);
  const [updatingCreative, setUpdatingCreative] = useState<string|null>(null);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [actions, setActions] = useState<ActionItem[]>([]);
  const [expandedMeeting, setExpandedMeeting] = useState<string|null>(null);
  const [showMeetingModal, setShowMeetingModal] = useState(false);
  const [meetingLoading, setMeetingLoading] = useState(false);
  const [meetingForm, setMeetingForm] = useState({ meeting_date:new Date().toISOString().slice(0,10), title:'', attendees:'', summary:'', decisions:'', next_steps:'' });
  const [meetingActionRows, setMeetingActionRows] = useState<{title:string;assigned_to:string;priority:string;due_date:string}[]>([]);
  const [meetingError, setMeetingError] = useState('');
  const [savingMeeting, setSavingMeeting] = useState(false);
  const [showAddAction, setShowAddAction] = useState(false);
  const [addActionForm, setAddActionForm] = useState({ title:'', description:'', assigned_to:'franchisor', priority:'medium', due_date:'' });
  const [savingAction, setSavingAction] = useState(false);
  const [showDoneActions, setShowDoneActions] = useState(false);
  const [actionDetail, setActionDetail] = useState<ActionItem|null>(null);
  const [actionDetailStatus, setActionDetailStatus] = useState('');
  const [actionDetailNotes, setActionDetailNotes] = useState('');
  const [savingActionDetail, setSavingActionDetail] = useState(false);
  const [emailPreview, setEmailPreview] = useState<{to:string;cc:string[];subject:string;body:string;html:string;attachments?:{id:string;file_name:string;mime_type:string;file_size_bytes:number}[]} | null>(null);
  const [emailFiles, setEmailFiles] = useState<File[]>([]);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [actionAttachments, setActionAttachments] = useState<{id:string;file_name:string;mime_type:string;file_size_bytes:number}[]>([]);
  const [uploadingAttachments, setUploadingAttachments] = useState(false);
  const [pendingCompleteId, setPendingCompleteId] = useState<string|null>(null);

  useEffect(() => { load(); }, [id]);
  useEffect(() => { if (tab === 'meetings') loadMeetingsTab(); }, [tab]);

  async function load() {
    setLoading(true);
    try {
      const r = await fetch(API_BASE+'/api/v1/franchise/projects/'+id, { headers:{ Authorization:'Bearer '+token } });
      if (r.ok) setProject(await r.json());
      const a = await fetch(API_BASE+'/api/v1/franchise/projects/'+id+'/activity', { headers:{ Authorization:'Bearer '+token } });
      if (a.ok) setActivity(await a.json());
      const cr = await fetch(API_BASE+'/api/v1/franchise/creatives?project_id='+id, { headers:{ Authorization:'Bearer '+token } });
      if (cr.ok) setCreatives(await cr.json());
    } catch {} finally { setLoading(false); }
  }

  async function updateItem(itemId:string, patch:Record<string,unknown>) {
    setUpdating(itemId);
    try { const r = await fetch(API_BASE+'/api/v1/franchise/projects/'+id+'/checklist/'+itemId,{method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(patch)}); if(r.ok) await load(); }
    catch {} finally { setUpdating(null); }
  }

  async function approveItem(itemId:string) {
    setUpdating(itemId); setActionMsg('');
    try { const r = await fetch(API_BASE+'/api/v1/franchise/projects/'+id+'/checklist/'+itemId+'/approve',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'}); const d=await r.json(); if(!r.ok) setActionMsg(d.error||'Failed'); else { setActionMsg('Approved'); await load(); } }
    catch {} finally { setUpdating(null); }
  }

  async function rejectItem() {
    if(!rejecting||!rejectReason.trim()) return; setUpdating(rejecting.id);
    try { const r = await fetch(API_BASE+'/api/v1/franchise/projects/'+id+'/checklist/'+rejecting.id+'/reject',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({reason:rejectReason})}); if(r.ok){setRejecting(null);setRejectReason('');await load();} }
    catch {} finally { setUpdating(null); }
  }

  async function markPhysicalReceived(itemId:string) {
    setUpdating(itemId);
    try { const r = await fetch(API_BASE+'/api/v1/franchise/projects/'+id+'/checklist/'+itemId+'/physical-received',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'}); const d=await r.json(); if(!r.ok) setActionMsg(d.error||'Failed'); else await load(); }
    catch {} finally { setUpdating(null); }
  }

  async function loadMeetingsTab() {
    setMeetingLoading(true);
    try {
      const [mR,aR] = await Promise.all([
        fetch(API_BASE+'/api/v1/franchise/projects/'+id+'/meetings',{headers:{Authorization:'Bearer '+token}}),
        fetch(API_BASE+'/api/v1/franchise/projects/'+id+'/actions-only',{headers:{Authorization:'Bearer '+token}}),
      ]);
      if(mR.ok) setMeetings(await mR.json());
      if(aR.ok) setActions(await aR.json());
    } catch {} finally { setMeetingLoading(false); }
  }

  async function updateActionDetail() {
    if(!actionDetail) return;
    if(actionDetailStatus==='done') {
      setSavingActionDetail(true);
      try {
        const r = await fetch(API_BASE+'/api/v1/franchise/projects/'+id+'/actions/'+actionDetail.id+'/completion-preview',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({notes:actionDetailNotes})});
        if(r.ok) { const pv=await r.json(); setPendingCompleteId(actionDetail.id); setEmailPreview({to:pv.to,cc:pv.cc,subject:pv.subject,body:pv.body,html:pv.html||'',attachments:pv.attachments||[]}); setActionDetail(null); }
      } catch {} finally { setSavingActionDetail(false); }
      return;
    }
    setSavingActionDetail(true);
    try {
      const r = await fetch(API_BASE+'/api/v1/franchise/projects/'+id+'/actions/'+actionDetail.id,{method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({status:actionDetailStatus,notes:actionDetailNotes||undefined})});
      if(r.ok) { const u=await r.json(); setActions(prev=>prev.map(a=>a.id===actionDetail.id?{...a,...u}:a)); setActionDetail(null); }
    } catch {} finally { setSavingActionDetail(false); }
  }

  // ── Action attachments (saved against the action item BEFORE completion) ────
  async function loadActionAttachments(aid: string) {
    setActionAttachments([]);
    try {
      const r = await fetch(API_BASE+'/api/v1/franchise/projects/'+id+'/actions/'+aid+'/attachments',{headers:{Authorization:'Bearer '+token}});
      if (r.ok) setActionAttachments(await r.json());
    } catch {}
  }

  async function uploadActionAttachments(aid: string, fl: FileList | null) {
    if (!fl || fl.length === 0) return;
    setUploadingAttachments(true);
    try {
      const fd = new FormData();
      for (const f of Array.from(fl).slice(0, 5)) fd.append('files', f, f.name);
      const r = await fetch(API_BASE+'/api/v1/franchise/projects/'+id+'/actions/'+aid+'/attachments',{method:'POST',headers:{Authorization:'Bearer '+token},body:fd});
      if (r.ok) { const saved = await r.json(); setActionAttachments(prev => [...saved, ...prev]); }
    } catch {}
    finally { setUploadingAttachments(false); }
  }

  async function deleteActionAttachment(aid: string, docId: string) {
    try {
      const r = await fetch(API_BASE+'/api/v1/franchise/projects/'+id+'/actions/'+aid+'/attachments/'+docId,{method:'DELETE',headers:{Authorization:'Bearer '+token}});
      if (r.ok) setActionAttachments(prev => prev.filter(x => x.id !== docId));
    } catch {}
  }

  async function sendCompletionEmail() {
    if(!emailPreview||!pendingCompleteId) return; setSendingEmail(true);
    try {
      const fd = new FormData();
      fd.append('subject', emailPreview.subject);
      fd.append('body', emailPreview.body);
      for(const f of emailFiles) fd.append('attachments', f, f.name);
      const r = await fetch(API_BASE+'/api/v1/franchise/projects/'+id+'/actions/'+pendingCompleteId+'/complete-with-email',{method:'POST',headers:{Authorization:'Bearer '+token},body:fd});
      if(r.ok) { const u=await r.json(); setActions(prev=>prev.map(a=>a.id===pendingCompleteId?{...a,...u}:a)); setEmailPreview(null); setPendingCompleteId(null); setEmailFiles([]); }
    } catch {} finally { setSendingEmail(false); }
  }

  async function saveAction() {
    if(!addActionForm.title.trim()) return; setSavingAction(true);
    try { const r=await fetch(API_BASE+'/api/v1/franchise/projects/'+id+'/actions',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(addActionForm)}); if(r.ok){const a=await r.json();setActions(prev=>[a,...prev]);setAddActionForm({title:'',description:'',assigned_to:'franchisor',priority:'medium',due_date:''});setShowAddAction(false);} }
    catch {} finally { setSavingAction(false); }
  }

  async function saveMeeting() {
    if(!meetingForm.title.trim()||!meetingForm.summary.trim()){setMeetingError('Title and summary required');return;}
    setSavingMeeting(true); setMeetingError('');
    try {
      const r=await fetch(API_BASE+'/api/v1/franchise/projects/'+id+'/meetings',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({...meetingForm,actions:meetingActionRows.filter(r=>r.title.trim())})});
      const d=await r.json();
      if(!r.ok){setMeetingError(d.error||'Failed');return;}
      setMeetings(prev=>[d,...prev]);
      if(d.actions?.length) setActions(prev=>[...d.actions,...prev]);
      setShowMeetingModal(false);
      setMeetingForm({meeting_date:new Date().toISOString().slice(0,10),title:'',attendees:'',summary:'',decisions:'',next_steps:''});
      setMeetingActionRows([]);
    } catch(e){ setMeetingError('Failed'); }
    finally { setSavingMeeting(false); }
  }

  // Rebuild the branded email preview with the (possibly edited) body text.
  // (split/join instead of regex — a '</' inside a regex literal breaks the TSX parser)
  function renderPreviewHtml() {
    if(!emailPreview) return '';
    const escaped = emailPreview.body
      .split('&').join('&amp;')
      .split('<').join('&lt;')
      .split('>').join('&gt;')
      .split('\n').join('<br>');
    const html = emailPreview.html || '';
    const startTag = '<!--BODY_START-->';
    const endTag = '<!--BODY_END-->';
    const s = html.indexOf(startTag);
    const e = html.indexOf(endTag);
    if (s === -1 || e === -1 || e < s) return html;
    return html.slice(0, s + startTag.length) + escaped + html.slice(e);
  }

  if(loading) return <div className='flex justify-center py-16'><div className='w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin'/></div>;
  if(!project) return <div className='p-6 text-sm text-gray-400'>Project not found</div>;

  const total = project.checklist.length;
  const done = project.checklist.filter((i:ChecklistItem)=>i.status==='completed').length;
  const pct = total>0?Math.round(done/total*100):0;
  const pendingSignoff = project.checklist.filter((i:ChecklistItem)=>i.signoff_required&&!i.franchisor_approved_at).length;
  const pendingInput = project.checklist.filter((i:ChecklistItem)=>i.input_required&&!i.input_submitted_at).length;
  const categories = [...new Set(project.checklist.map((i:ChecklistItem)=>i.category))];

  return (
    <div className='p-6 max-w-5xl'>
      <div className='mb-5'>
        <Link href='/franchise-admin/projects' className='text-xs text-gray-400 hover:text-primary'>{String.fromCharCode(8592)} All Projects</Link>
        <h1 className='text-xl font-bold text-gray-900 mt-2'>{project.name}</h1>
        {project.city && <p className='text-sm text-gray-400'>{project.city}</p>}
      </div>
      <div className='grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4'>
        <div className='bg-white border border-gray-100 rounded-2xl p-4'><p className='text-xs text-gray-400 font-medium'>Progress</p><p className='text-2xl font-bold text-primary mt-0.5'>{pct}%</p><div className='h-1.5 bg-gray-100 rounded-full mt-2 overflow-hidden'><div className='h-full bg-primary rounded-full' style={{width:pct+'%'}}/></div><p className='text-[10px] text-gray-400 mt-1'>{done}/{total} items</p></div>
        <div className='bg-white border border-gray-100 rounded-2xl p-4'><p className='text-xs text-gray-400 font-medium'>Partner</p><p className='text-sm font-bold text-gray-800 mt-0.5 truncate'>{project.partner_name||'Not assigned'}</p>{project.official_email&&<p className='text-[10px] text-gray-400 truncate'>{project.official_email}</p>}</div>
        <div className='bg-white border border-gray-100 rounded-2xl p-4'><p className='text-xs text-gray-400 font-medium'>Awaiting Action</p><p className='text-2xl font-bold text-amber-600 mt-0.5'>{pendingSignoff+pendingInput}</p><p className='text-[10px] text-gray-400 mt-1'>{pendingSignoff} sign-off, {pendingInput} input</p></div>
        <div className='bg-white border border-gray-100 rounded-2xl p-4'><p className='text-xs text-gray-400 font-medium'>Status</p><p className='text-sm font-bold text-gray-800 mt-0.5 capitalize'>{project.status.replace('_',' ')}</p><p className='text-[10px] text-gray-400 mt-1'>{project.documents?.length||0} documents</p></div>
      </div>
      {actionMsg&&<div className='mb-4 text-xs px-4 py-2 rounded-xl bg-blue-50 text-blue-700 border border-blue-100'>{actionMsg}</div>}
      <div className='flex border-b border-gray-100 mb-4 overflow-x-auto'>
        {(['checklist','documents','creatives','activity','meetings'] as const).map(t=>(
          <button key={t} onClick={()=>setTab(t)} className={'px-5 py-2.5 text-sm font-semibold capitalize border-b-2 -mb-px transition-colors whitespace-nowrap '+(tab===t?'border-primary text-primary':'border-transparent text-gray-400 hover:text-gray-600')}>
            {t==='checklist'?'Checklist ('+total+')':t==='documents'?'Documents ('+(project.documents?.length||0)+')':t==='creatives'?'Creatives ('+creatives.length+')':t==='meetings'?'Meetings + Actions':'Activity'}
          </button>
        ))}
      </div>

      {tab==='checklist'&&(
        <>
          <div className='flex flex-wrap gap-2 mb-4'>
            <select className='px-3 py-1.5 rounded-lg border border-gray-200 text-xs' value={catFilter} onChange={e=>setCatFilter(e.target.value)}>
              <option value=''>All Categories</option>{categories.map((c:string)=><option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className='space-y-5'>
            {Object.entries(project.checklist.filter((i:ChecklistItem)=>!catFilter||i.category===catFilter).reduce((g:Record<string,ChecklistItem[]>,i:ChecklistItem)=>{(g[i.category]=g[i.category]||[]).push(i);return g;},{})).map(([cat,items])=>(
              <div key={cat} className='bg-white border border-gray-100 rounded-2xl overflow-hidden'>
                <div className='px-4 py-3 bg-gray-50 border-b border-gray-100 flex items-center justify-between'>
                  <h3 className='text-xs font-bold text-gray-700 uppercase tracking-wide'>{cat}</h3>
                  <span className='text-[10px] text-gray-400'>{(items as ChecklistItem[]).filter(i=>i.status==='completed').length}/{(items as ChecklistItem[]).length} done</span>
                </div>
                <div className='divide-y divide-gray-50'>
                  {(items as ChecklistItem[]).map((item:ChecklistItem)=>(
                    <div key={item.id} className={'px-4 py-3 '+(item.franchisor_approved_at?'bg-green-50/40':'')}>
                      <div className='flex items-start gap-3'>
                        <div className='flex-1 min-w-0'>
                          <div className='flex items-center gap-2 flex-wrap'>
                            <span className={'text-sm font-medium '+(item.status==='completed'?'text-gray-500':'text-gray-800')}>{item.title}</span>
                            {item.is_required&&<span className='text-[9px] text-red-400 font-semibold'>REQ</span>}
                            <span className={'text-[10px] px-1.5 py-0.5 rounded-full font-semibold capitalize '+(OB[item.owner]||'')}>{item.owner}</span>
                            {item.franchisor_approved_at&&<span className='text-[10px] px-1.5 py-0.5 rounded-full font-semibold bg-green-100 text-green-700'>Approved</span>}
                          </div>
                          {item.description&&<p className='text-xs text-gray-400 mt-0.5'>{item.description}</p>}
                          {item.input_required&&(
                            <div className='mt-2 rounded-lg bg-indigo-50/60 border border-indigo-100 px-3 py-2'>
                              <p className='text-[10px] font-semibold text-indigo-600 uppercase'>{item.input_label||'Partner Input'}</p>
                              {item.input_value?<p className='text-xs text-gray-700 mt-0.5 whitespace-pre-wrap'>{item.input_value}</p>:<p className='text-[10px] text-gray-400 mt-0.5'>Waiting for partner</p>}
                            </div>
                          )}
                        </div>
                        <div className='flex flex-col items-end gap-1.5 shrink-0'>
                          <span className={'text-[10px] px-1.5 py-0.5 rounded-full font-semibold '+(SC[item.status]||'')}>{SL[item.status]||item.status}</span>
                          {!item.franchisor_approved_at&&(
                            <div className='flex gap-1'>
                              <button onClick={()=>approveItem(item.id)} disabled={updating===item.id} className='text-[10px] px-2 py-1 rounded-lg font-semibold bg-green-600 text-white disabled:opacity-50'>Approve</button>
                              <button onClick={()=>{setRejecting(item);setRejectReason('');}} className='text-[10px] px-2 py-1 rounded-lg font-semibold bg-red-50 text-red-600 border border-red-200'>Reject</button>
                            </div>
                          )}
                          <select value={item.status} disabled={updating===item.id} onChange={e=>updateItem(item.id,{status:e.target.value})} className={'text-[10px] px-2 py-1 rounded-lg font-semibold border-0 outline-none cursor-pointer '+(SC[item.status]||'bg-gray-100')}>
                            {Object.entries(SL).map(([v,l])=><option key={v} value={v}>{l}</option>)}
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

      {tab==='documents'&&(
        <div className='bg-white border border-gray-100 rounded-2xl overflow-hidden'>
          {(project.documents||[]).length===0?<p className='text-sm text-gray-400 text-center py-10'>No documents uploaded yet</p>:(
            <div className='divide-y divide-gray-50'>
              {project.documents.map((doc:Doc)=>(
                <div key={doc.id} className='flex items-center gap-3 px-4 py-3'>
                  <div className='flex-1 min-w-0'><p className='text-sm font-medium text-gray-800 truncate'>{doc.file_name}</p><div className='flex items-center gap-2 mt-0.5'><span className='text-[10px] px-1.5 py-0.5 rounded-full font-semibold bg-amber-50 text-amber-700 capitalize'>{doc.document_kind}</span>{doc.checklist_item_title&&<span className='text-[10px] text-gray-400 truncate'>{doc.checklist_item_title}</span>}<span className='text-[10px] text-gray-400'>{(doc.file_size_bytes/1024).toFixed(0)} KB</span></div></div>
                  {doc.approved_at&&<span className='text-[10px] px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-semibold'>Approved</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab==='creatives'&&(
        <div className='bg-white border border-gray-100 rounded-2xl overflow-hidden'>
          {creatives.length===0?<p className='text-sm text-gray-400 text-center py-10'>No creative requests yet</p>:(
            <div className='divide-y divide-gray-50'>
              {creatives.map((cr:CreativeRequest)=>(
                <div key={cr.id} className='px-4 py-4 flex items-start justify-between gap-3'>
                  <div><p className='text-sm font-semibold text-gray-800'>{cr.title}</p><p className='text-xs text-gray-400'>{cr.creative_type.replace(/_/g,' ')}{cr.custom_type_label?' - '+cr.custom_type_label:''}</p>{cr.notes&&<p className='text-xs text-gray-400 mt-1'>{cr.notes}</p>}</div>
                  <div className='flex flex-col items-end gap-1.5 shrink-0'>
                    <span className={'text-[10px] px-2 py-0.5 rounded-full font-semibold capitalize '+(cr.status==='delivered'?'bg-green-100 text-green-700':cr.status==='requested'?'bg-amber-50 text-amber-700':'bg-blue-50 text-blue-700')}>{cr.status.replace(/_/g,' ')}</span>
                    {cr.status!=='delivered'&&cr.status!=='closed'&&(<select disabled={updatingCreative===cr.id} onChange={async e=>{setUpdatingCreative(cr.id);await fetch(API_BASE+'/api/v1/franchise/creatives/'+cr.id,{method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({status:e.target.value})});await load();setUpdatingCreative(null);}} className='text-[10px] px-2 py-1 rounded-lg border border-gray-200 cursor-pointer' defaultValue=''><option value='' disabled>Update status</option>{['acknowledged','in_progress','review','delivered','revision_needed'].map(s=><option key={s} value={s}>{s.replace(/_/g,' ')}</option>)}</select>)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab==='activity'&&(
        <div className='bg-white border border-gray-100 rounded-2xl overflow-hidden'>
          {activity.length===0?<p className='text-sm text-gray-400 text-center py-10'>No activity yet</p>:(
            <div className='divide-y divide-gray-50'>
              {activity.map((a:any)=>(
                <div key={a.id} className='px-4 py-3 flex items-start gap-3'>
                  <div className='w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0'/>
                  <div className='flex-1 min-w-0'><p className='text-xs font-medium text-gray-700'>{a.action.replace(/_/g,' ').toLowerCase()}{a.entity_type==='checklist_item'&&a.details?.title?' - '+a.details.title:''}</p><p className='text-[10px] text-gray-400'>{a.actor_name||a.partner_name||'System'} {new Date(a.created_at).toLocaleString('en-IN')}</p></div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab==='meetings'&&(
        <div className='space-y-5'>
          {meetingLoading?<div className='flex justify-center py-10'><div className='w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin'/></div>:(
            <>
              <div className='bg-white border border-gray-100 rounded-2xl overflow-hidden'>
                <div className='px-4 py-3 bg-gray-50 border-b border-gray-100 flex items-center justify-between flex-wrap gap-2'>
                  <div className='flex items-center gap-3'>
                    <h3 className='text-sm font-bold text-gray-800'>Action Items</h3>
                    <span className='text-[10px] px-2 py-0.5 rounded-full bg-gray-200 text-gray-600 font-semibold'>{actions.filter(a=>a.status!=='done'&&a.status!=='cancelled').length} open</span>
                    <button onClick={()=>setShowDoneActions(v=>!v)} className='text-[10px] text-gray-400 hover:text-gray-600 underline'>{showDoneActions?'Hide completed':'Show completed ('+actions.filter(a=>a.status==='done').length+')'}</button>
                  </div>
                  <button onClick={()=>setShowAddAction(v=>!v)} className='text-xs px-3 py-1.5 rounded-lg font-semibold text-white' style={{background:'#E8960C'}}>+ Add Action</button>
                </div>
                {showAddAction&&(
                  <div className='px-4 py-4 border-b border-gray-100 bg-amber-50/40'>
                    <div className='grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3'>
                      <div className='sm:col-span-2'><label className='text-xs font-medium text-gray-600 block mb-1'>Title</label><input value={addActionForm.title} onChange={e=>setAddActionForm(f=>({...f,title:e.target.value}))} className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm' placeholder='Action title'/></div>
                      <div className='sm:col-span-2'><label className='text-xs font-medium text-gray-600 block mb-1'>Description</label><input value={addActionForm.description} onChange={e=>setAddActionForm(f=>({...f,description:e.target.value}))} className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm' placeholder='Optional details'/></div>
                      <div><label className='text-xs font-medium text-gray-600 block mb-1'>Assigned to</label><select value={addActionForm.assigned_to} onChange={e=>setAddActionForm(f=>({...f,assigned_to:e.target.value}))} className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'><option value='franchisor'>Franchisor</option><option value='vendor'>Vendor</option></select></div>
                      <div><label className='text-xs font-medium text-gray-600 block mb-1'>Priority</label><select value={addActionForm.priority} onChange={e=>setAddActionForm(f=>({...f,priority:e.target.value}))} className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'><option value='low'>Low</option><option value='medium'>Medium</option><option value='high'>High</option></select></div>
                      <div><label className='text-xs font-medium text-gray-600 block mb-1'>Due date</label><input type='date' value={addActionForm.due_date} onChange={e=>setAddActionForm(f=>({...f,due_date:e.target.value}))} className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'/></div>
                    </div>
                    <div className='flex gap-2'>
                      <button onClick={()=>{setShowAddAction(false);setAddActionForm({title:'',description:'',assigned_to:'franchisor',priority:'medium',due_date:''}); }} className='px-4 py-1.5 rounded-lg border border-gray-200 text-sm text-gray-600'>Cancel</button>
                      <button onClick={saveAction} disabled={savingAction||!addActionForm.title.trim()} className='px-4 py-1.5 rounded-lg text-white text-sm font-semibold disabled:opacity-50' style={{background:'#E8960C'}}>{savingAction?'Saving...':'Save Action'}</button>
                    </div>
                  </div>
                )}
                {actions.length===0?(
                  <p className='text-sm text-gray-400 text-center py-8'>No action items yet. Click + Add Action to create one.</p>
                ):(
                  (['franchisor','vendor'] as const).map(group=>{
                    const ga = actions.filter(a=>a.assigned_to===group&&(showDoneActions?true:a.status!=='done'&&a.status!=='cancelled'));
                    if(!ga.length) return null;
                    return (
                      <div key={group}>
                        <div className='px-4 py-2 bg-gray-50/70 border-b border-gray-100'><span className='text-[10px] font-bold uppercase tracking-wide text-gray-500'>{group==='franchisor'?'Franchisor':'Vendor'}</span></div>
                        <div className='divide-y divide-gray-50'>
                          {ga.map((a:ActionItem)=>(
                            <div key={a.id} className={'px-4 py-3 flex items-start gap-3 cursor-pointer hover:bg-gray-50 transition-colors '+(a.status==='done'?'opacity-60':'')} onClick={()=>{setActionDetail(a);setActionDetailStatus(a.status);setActionDetailNotes(a.notes||'');loadActionAttachments(a.id);}}>
                              <div className='flex-1 min-w-0'>
                                <p className={'text-sm font-medium '+(a.status==='done'?'line-through text-gray-400':'text-gray-800')}>{a.title}</p>
                                {a.description&&<p className='text-xs text-gray-400 mt-0.5'>{a.description}</p>}
                                <div className='flex flex-wrap items-center gap-2 mt-1'>
                                  {a.due_date&&<p className={'text-[10px] font-medium '+(new Date(a.due_date)<new Date()&&a.status!=='done'?'text-red-500':'text-amber-600')}>Due {new Date(a.due_date).toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</p>}
                                  {a.meeting_title&&<span className='text-[10px] text-gray-400'>from: {a.meeting_title}</span>}
                                  {a.notes&&<span className='text-[10px] text-gray-400 italic truncate max-w-xs'>{a.notes}</span>}
                                </div>
                              </div>
                              <div className='flex items-center gap-1.5 shrink-0'>
                                <span className={'text-[10px] px-1.5 py-0.5 rounded-full font-semibold capitalize '+(PC[a.priority]||'bg-gray-100 text-gray-500')}>{a.priority}</span>
                                <span className={'text-[10px] px-2 py-1 rounded-lg font-semibold capitalize '+(ASC[a.status]||'bg-gray-100 text-gray-600')}>{a.status.replace('_',' ')}</span>
                                <svg className='w-3.5 h-3.5 text-gray-300' fill='none' viewBox='0 0 24 24' stroke='currentColor' strokeWidth='2'><path strokeLinecap='round' strokeLinejoin='round' d='M9 5l7 7-7 7'/></svg>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
              <div className='flex justify-end'>
                <button onClick={()=>setShowMeetingModal(true)} className='px-5 py-2.5 rounded-xl text-white text-sm font-semibold' style={{background:'#E8960C'}}>+ Record a Meeting</button>
              </div>
              {meetings.length===0?(
                <div className='bg-white border border-gray-100 rounded-2xl p-8 text-center'><p className='text-sm text-gray-400'>No meetings recorded yet.</p></div>
              ):(
                <div className='space-y-3'>
                  {meetings.map((m:Meeting)=>(
                    <div key={m.id} className='bg-white border border-gray-100 rounded-2xl overflow-hidden'>
                      <button onClick={()=>setExpandedMeeting(e=>e===m.id?null:m.id)} className='w-full text-left px-4 py-3.5 flex items-start justify-between gap-3 hover:bg-gray-50 transition-colors'>
                        <div className='flex-1 min-w-0'><p className='text-sm font-semibold text-gray-900'>{m.title}</p><p className='text-xs text-gray-400 mt-0.5'>{new Date(m.meeting_date).toLocaleDateString('en-IN',{day:'numeric',month:'long',year:'numeric'})}{m.attendees?' - '+m.attendees:''}</p></div>
                        <svg className={'w-4 h-4 text-gray-400 mt-0.5 shrink-0 transition-transform '+(expandedMeeting===m.id?'rotate-180':'')} fill='none' viewBox='0 0 24 24' stroke='currentColor' strokeWidth='2'><path strokeLinecap='round' strokeLinejoin='round' d='M19 9l-7 7-7-7'/></svg>
                      </button>
                      {expandedMeeting===m.id&&(
                        <div className='px-4 pb-4 space-y-3 border-t border-gray-100'>
                          {m.summary&&<div className='pt-3'><p className='text-[10px] font-bold uppercase tracking-wide text-gray-500 mb-1'>Summary</p><p className='text-sm text-gray-700 whitespace-pre-wrap'>{m.summary}</p></div>}
                          {m.decisions&&<div><p className='text-[10px] font-bold uppercase tracking-wide text-gray-500 mb-1'>Decisions</p><p className='text-sm text-gray-700 whitespace-pre-wrap'>{m.decisions}</p></div>}
                          {m.next_steps&&<div><p className='text-[10px] font-bold uppercase tracking-wide text-gray-500 mb-1'>Next Steps</p><p className='text-sm text-gray-700 whitespace-pre-wrap'>{m.next_steps}</p></div>}
                          {m.actions&&m.actions.length>0&&(
                            <div><p className='text-[10px] font-bold uppercase tracking-wide text-gray-500 mb-2'>Actions from this meeting</p>
                              <div className='space-y-1.5'>{m.actions.map((a:ActionItem)=>(<div key={a.id} className='flex items-center gap-2 px-3 py-2 rounded-lg bg-gray-50'><span className={'text-[10px] px-1.5 py-0.5 rounded-full font-semibold capitalize '+(PC[a.priority]||'bg-gray-100')}>{a.priority}</span><span className='text-xs text-gray-800 flex-1'>{a.title}</span><span className='text-[10px] text-gray-500 capitalize'>{a.assigned_to}</span><span className={'text-[10px] px-1.5 py-0.5 rounded-full font-semibold '+(ASC[a.status]||'bg-gray-100 text-gray-600')}>{a.status.replace('_',' ')}</span></div>))}</div>
                            </div>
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

      {actionDetail&&(
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4'>
          <div className='bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto'>
            <div className='px-5 py-4 border-b border-gray-100 flex items-center justify-between'><h3 className='text-sm font-bold text-gray-900'>Update Action</h3><button onClick={()=>setActionDetail(null)} className='w-7 h-7 rounded-full flex items-center justify-center hover:bg-gray-100 text-gray-400'><svg className='w-4 h-4' fill='none' viewBox='0 0 24 24' stroke='currentColor' strokeWidth='2'><path strokeLinecap='round' strokeLinejoin='round' d='M6 18L18 6M6 6l12 12'/></svg></button></div>
            <div className='px-5 py-4 space-y-4'>
              <div>
                <p className='text-sm font-semibold text-gray-800'>{actionDetail.title}</p>
                {actionDetail.description&&<p className='text-xs text-gray-500 mt-0.5'>{actionDetail.description}</p>}
                <div className='flex flex-wrap gap-2 mt-2'>
                  <span className={'text-[10px] px-2 py-0.5 rounded-full font-semibold capitalize '+(PC[actionDetail.priority]||'bg-gray-100')}>{actionDetail.priority}</span>
                  <span className='text-[10px] px-2 py-0.5 rounded-full font-semibold bg-gray-100 text-gray-600 capitalize'>{actionDetail.assigned_to}</span>
                  {actionDetail.due_date&&<span className={'text-[10px] px-2 py-0.5 rounded-full font-semibold '+(new Date(actionDetail.due_date)<new Date()&&actionDetail.status!=='done'?'bg-red-50 text-red-600':'bg-amber-50 text-amber-700')}>Due {new Date(actionDetail.due_date).toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</span>}
                </div>
              </div>
              <div>
                <label className='text-xs font-semibold text-gray-700 block mb-2'>Status</label>
                <div className='grid grid-cols-4 gap-1.5'>
                  {(['open','in_progress','done','cancelled'] as const).map(s=>(
                    <button key={s} onClick={()=>setActionDetailStatus(s)} className={'py-2 rounded-xl text-xs font-bold capitalize transition-all border '+(actionDetailStatus===s?(s==='done'?'bg-green-600 text-white border-green-600':s==='in_progress'?'bg-blue-600 text-white border-blue-600':s==='cancelled'?'bg-red-500 text-white border-red-500':'bg-gray-700 text-white border-gray-700'):'bg-white text-gray-500 border-gray-200 hover:border-gray-400')}>{s.replace('_',' ')}</button>
                  ))}
                </div>
              </div>
              <div>
                <label className='text-xs font-semibold text-gray-700 block mb-1.5'>Notes{actionDetailStatus==='done'&&<span className='text-gray-400 font-normal ml-1'>(included in vendor email)</span>}</label>
                <textarea rows={3} value={actionDetailNotes} onChange={e=>setActionDetailNotes(e.target.value)} placeholder={actionDetailStatus==='done'?'Describe what was completed...':'Add a comment or update...'} className='w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm resize-none focus:outline-none focus:border-gray-400'/>
              </div>
              <div>
                <label className='text-xs font-semibold text-gray-700 block mb-1.5'>Documents</label>
                <label className='flex items-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-gray-300 text-sm text-gray-500 cursor-pointer hover:border-primary hover:text-primary'>
                  <svg className='w-4 h-4' fill='none' viewBox='0 0 24 24' stroke='currentColor' strokeWidth='2'><path strokeLinecap='round' strokeLinejoin='round' d='M12 4v16m8-8H4'/></svg>
                  <span>{uploadingAttachments?'Uploading...':'Attach documents (saved to this action item)'}</span>
                  <input type='file' multiple className='hidden' disabled={uploadingAttachments} onChange={e=>{uploadActionAttachments(actionDetail.id, e.target.files); e.target.value='';}}/>
                </label>
                {actionAttachments.length>0&&(
                  <div className='mt-2 space-y-1.5'>
                    {actionAttachments.map(x=>(
                      <div key={x.id} className='flex items-center justify-between gap-2 bg-gray-50 rounded-lg px-3 py-2'>
                        <a href={API_BASE+'/api/v1/franchise/projects/'+id+'/actions/'+actionDetail.id+'/attachments/'+x.id+'/download'} target='_blank' rel='noreferrer' className='text-xs text-gray-700 hover:text-primary truncate'>{x.file_name}</a>
                        <span className='text-[10px] text-gray-400 shrink-0'>{(x.file_size_bytes/1024).toFixed(0)} KB</span>
                        <button onClick={()=>deleteActionAttachment(actionDetail.id, x.id)} className='text-gray-400 hover:text-red-500 shrink-0'><svg className='w-4 h-4' fill='none' viewBox='0 0 24 24' stroke='currentColor' strokeWidth='2'><path strokeLinecap='round' strokeLinejoin='round' d='M6 18L18 6M6 6l12 12'/></svg></button>
                      </div>
                    ))}
                  </div>
                )}
                <p className='text-[10px] text-gray-400 mt-1'>Attach before completing - these go out with the completion email and stay saved on the action item.</p>
              </div>
              {actionDetailStatus==='done'&&<div className='bg-blue-50 border border-blue-100 rounded-xl p-3'><p className='text-xs font-semibold text-blue-700 mb-1'>Email preview</p><p className='text-xs text-blue-600'>Click Complete + Preview Email to review before sending to vendor. Attached documents above are included in the email.</p></div>}
            </div>
            <div className='px-5 py-4 border-t border-gray-100 flex gap-2'>
              <button onClick={()=>setActionDetail(null)} className='flex-1 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-600 font-semibold'>Cancel</button>
              {actionDetailStatus==='done'?(
                <button onClick={updateActionDetail} disabled={savingActionDetail} className='flex-1 py-2.5 rounded-xl text-white text-sm font-bold disabled:opacity-50 bg-green-600'>{savingActionDetail?'Generating...':'Complete + Preview Email'}</button>
              ):(
                <button onClick={updateActionDetail} disabled={savingActionDetail} className='flex-1 py-2.5 rounded-xl text-white text-sm font-bold disabled:opacity-50' style={{background:actionDetailStatus==='cancelled'?'#dc2626':'#1B4332'}}>{savingActionDetail?'Saving...':actionDetailStatus==='cancelled'?'Cancel Action':'Save Update'}</button>
              )}
            </div>
          </div>
        </div>
      )}

      {emailPreview&&(
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4'>
          <div className='bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col'>
            <div className='px-5 py-4 border-b border-gray-100 flex items-center justify-between shrink-0'><div><h3 className='text-sm font-bold text-gray-900'>Email Preview</h3><p className='text-xs text-gray-400 mt-0.5'>Review and edit before sending to vendor</p></div><button onClick={()=>setEmailPreview(null)} className='w-7 h-7 rounded-full flex items-center justify-center hover:bg-gray-100 text-gray-400'><svg className='w-4 h-4' fill='none' viewBox='0 0 24 24' stroke='currentColor' strokeWidth='2'><path strokeLinecap='round' strokeLinejoin='round' d='M6 18L18 6M6 6l12 12'/></svg></button></div>
            <div className='px-5 py-4 space-y-3 overflow-y-auto flex-1'>
              <div className='grid grid-cols-2 gap-3 text-xs'>
                <div className='bg-gray-50 rounded-xl p-3'><p className='text-gray-400 font-semibold uppercase tracking-wide mb-1'>To</p><p className='text-gray-800 font-semibold'>{emailPreview.to}</p></div>
                <div className='bg-gray-50 rounded-xl p-3'><p className='text-gray-400 font-semibold uppercase tracking-wide mb-1'>CC</p><p className='text-gray-600 text-[10px] leading-relaxed'>{emailPreview.cc.join(', ')}</p></div>
              </div>
              <div><label className='text-xs font-semibold text-gray-700 block mb-1.5'>Subject</label><input value={emailPreview.subject} onChange={e=>setEmailPreview(p=>p?{...p,subject:e.target.value}:p)} className='w-full px-3 py-2 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-gray-400'/></div>
              <div>
                <label className='text-xs font-semibold text-gray-700 block mb-1.5'>Preview (with branding)</label>
                <div className='border border-gray-200 rounded-xl overflow-hidden bg-gray-50'>
                  <iframe title='Email preview' srcDoc={renderPreviewHtml()} className='w-full h-72 bg-white' sandbox=''/>
                </div>
                <p className='text-[10px] text-gray-400 mt-1'>Header, footer and layout are applied automatically. Body edits below reflect in the sent email.</p>
              </div>
              <div><label className='text-xs font-semibold text-gray-700 block mb-1.5'>Email Body</label><textarea rows={8} value={emailPreview.body} onChange={e=>setEmailPreview(p=>p?{...p,body:e.target.value}:p)} className='w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm resize-none focus:outline-none focus:border-gray-400'/></div>
              <div>
                <label className='text-xs font-semibold text-gray-700 block mb-1.5'>Attachments</label>
                {emailPreview.attachments&&emailPreview.attachments.length>0&&(
                  <div className='mb-2 space-y-1.5'>
                    <p className='text-[10px] font-semibold text-green-700 uppercase tracking-wide'>Saved on the action item (included automatically)</p>
                    {emailPreview.attachments.map(x=>(
                      <div key={x.id} className='flex items-center gap-2 bg-green-50 rounded-lg px-3 py-2'>
                        <svg className='w-3.5 h-3.5 text-green-600 shrink-0' fill='none' viewBox='0 0 24 24' stroke='currentColor' strokeWidth='1.8'><path strokeLinecap='round' strokeLinejoin='round' d='M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z'/></svg>
                        <span className='text-xs text-gray-700 truncate flex-1'>{x.file_name}</span>
                        <span className='text-[10px] text-gray-400 shrink-0'>{(x.file_size_bytes/1024).toFixed(0)} KB</span>
                      </div>
                    ))}
                  </div>
                )}
                <label className='flex items-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-gray-300 text-sm text-gray-500 cursor-pointer hover:border-primary hover:text-primary'>
                  <svg className='w-4 h-4' fill='none' viewBox='0 0 24 24' stroke='currentColor' strokeWidth='2'><path strokeLinecap='round' strokeLinejoin='round' d='M18.375 12.739l-7.693 7.693a4.5 4.5 0 01-6.364-6.364l10.94-10.94A3 3 0 1119.5 7.372L8.552 18.32m.009-.01l-.01.01m5.699-9.941l-7.81 7.81a1.5 1.5 0 002.112 2.13'/></svg>
                  <span>Add more files (PDF, images, docs - up to 5, 25 MB each)</span>
                  <input type='file' multiple className='hidden' onChange={e=>{const fl=Array.from(e.target.files||[]).slice(0,5); setEmailFiles(fl);}}/>
                </label>
                {emailFiles.length>0&&(
                  <div className='mt-2 space-y-1.5'>
                    {emailFiles.map((f,i)=>(
                      <div key={f.name+i} className='flex items-center justify-between gap-2 bg-gray-50 rounded-lg px-3 py-2'>
                        <span className='text-xs text-gray-700 truncate'>{f.name}</span>
                        <span className='text-[10px] text-gray-400 shrink-0'>{(f.size/1024/1024).toFixed(2)} MB</span>
                        <button onClick={()=>setEmailFiles(prev=>prev.filter((_,j)=>j!==i))} className='text-gray-400 hover:text-red-500 shrink-0'><svg className='w-4 h-4' fill='none' viewBox='0 0 24 24' stroke='currentColor' strokeWidth='2'><path strokeLinecap='round' strokeLinejoin='round' d='M6 18L18 6M6 6l12 12'/></svg></button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className='px-5 py-4 border-t border-gray-100 flex gap-2 shrink-0'>
              <button onClick={()=>{setEmailPreview(null);setEmailFiles([]);}} className='flex-1 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-600 font-semibold'>Cancel</button>
              <button onClick={sendCompletionEmail} disabled={sendingEmail} className='flex-1 py-2.5 rounded-xl text-white text-sm font-bold disabled:opacity-50 bg-green-600'>{sendingEmail?'Sending...':'Send Email + '+(emailFiles.length+(emailPreview.attachments?.length||0)>0?(emailFiles.length+(emailPreview.attachments?.length||0))+' Attachment(s) + ':'')+'Complete'}</button>
            </div>
          </div>
        </div>
      )}

      {rejecting&&(
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4'>
          <div className='bg-white rounded-2xl shadow-2xl w-full max-w-sm p-5'>
            <h3 className='text-sm font-bold text-gray-900 mb-1'>Reject Task</h3>
            <p className='text-xs text-gray-400 mb-3'>{rejecting.title}</p>
            <textarea rows={3} value={rejectReason} onChange={e=>setRejectReason(e.target.value)} placeholder='Reason for rejection...' className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm resize-none mb-3'/>
            <div className='flex gap-2'>
              <button onClick={()=>setRejecting(null)} className='flex-1 py-2 rounded-xl border border-gray-200 text-sm text-gray-600'>Cancel</button>
              <button onClick={rejectItem} disabled={!rejectReason.trim()||updating===rejecting.id} className='flex-1 py-2 rounded-xl bg-red-600 text-white text-sm font-semibold disabled:opacity-50'>{updating===rejecting.id?'Rejecting...':'Reject'}</button>
            </div>
          </div>
        </div>
      )}

      {showMeetingModal&&(
        <div className='fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 overflow-y-auto'>
          <div className='bg-white rounded-2xl shadow-2xl w-full max-w-lg my-6'>
            <div className='px-5 py-4 border-b border-gray-100 flex items-center justify-between'><h3 className='text-sm font-bold text-gray-900'>Record a Meeting</h3><button onClick={()=>{setShowMeetingModal(false);setMeetingError('');}} className='w-7 h-7 rounded-full flex items-center justify-center hover:bg-gray-100 text-gray-400'><svg className='w-4 h-4' fill='none' viewBox='0 0 24 24' stroke='currentColor' strokeWidth='2'><path strokeLinecap='round' strokeLinejoin='round' d='M6 18L18 6M6 6l12 12'/></svg></button></div>
            <div className='px-5 py-4 space-y-4 max-h-[70vh] overflow-y-auto'>
              {meetingError&&<div className='bg-red-50 border border-red-100 rounded-xl px-3 py-2 text-xs text-red-600'>{meetingError}</div>}
              <div className='grid grid-cols-2 gap-3'>
                <div><label className='text-xs font-medium text-gray-600 block mb-1'>Date</label><input type='date' value={meetingForm.meeting_date} onChange={e=>setMeetingForm(f=>({...f,meeting_date:e.target.value}))} className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'/></div>
                <div><label className='text-xs font-medium text-gray-600 block mb-1'>Title</label><input value={meetingForm.title} onChange={e=>setMeetingForm(f=>({...f,title:e.target.value}))} placeholder='Week 1 Connect' className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'/></div>
              </div>
              <div><label className='text-xs font-medium text-gray-600 block mb-1'>Attendees</label><input value={meetingForm.attendees} onChange={e=>setMeetingForm(f=>({...f,attendees:e.target.value}))} placeholder='Kenneth Mark, Pavan Nagaraj' className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm'/></div>
              <div><label className='text-xs font-medium text-gray-600 block mb-1'>Summary</label><textarea rows={3} value={meetingForm.summary} onChange={e=>setMeetingForm(f=>({...f,summary:e.target.value}))} placeholder='What was discussed...' className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm resize-none'/></div>
              <div><label className='text-xs font-medium text-gray-600 block mb-1'>Decisions</label><textarea rows={2} value={meetingForm.decisions} onChange={e=>setMeetingForm(f=>({...f,decisions:e.target.value}))} placeholder='Decisions made...' className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm resize-none'/></div>
              <div><label className='text-xs font-medium text-gray-600 block mb-1'>Next steps</label><textarea rows={2} value={meetingForm.next_steps} onChange={e=>setMeetingForm(f=>({...f,next_steps:e.target.value}))} placeholder='Next steps...' className='w-full px-3 py-2 rounded-lg border border-gray-200 text-sm resize-none'/></div>
              <div>
                <div className='flex items-center justify-between mb-2'><label className='text-xs font-medium text-gray-600'>Actions from this meeting</label><button onClick={()=>setMeetingActionRows(r=>[...r,{title:'',assigned_to:'franchisor',priority:'medium',due_date:''}])} className='text-xs px-2 py-1 rounded-lg border border-amber-300 text-amber-700 font-semibold'>+ Add</button></div>
                {meetingActionRows.map((row,i)=>(
                  <div key={i} className='flex items-start gap-2 p-3 bg-gray-50 rounded-xl mb-2'>
                    <div className='flex-1 grid grid-cols-2 gap-2'>
                      <input value={row.title} onChange={e=>setMeetingActionRows(rows=>rows.map((r,j)=>j===i?{...r,title:e.target.value}:r))} placeholder='Action title' className='col-span-2 px-2 py-1.5 rounded-lg border border-gray-200 text-xs'/>
                      <select value={row.assigned_to} onChange={e=>setMeetingActionRows(rows=>rows.map((r,j)=>j===i?{...r,assigned_to:e.target.value}:r))} className='px-2 py-1.5 rounded-lg border border-gray-200 text-xs'><option value='franchisor'>Franchisor</option><option value='vendor'>Vendor</option></select>
                      <select value={row.priority} onChange={e=>setMeetingActionRows(rows=>rows.map((r,j)=>j===i?{...r,priority:e.target.value}:r))} className='px-2 py-1.5 rounded-lg border border-gray-200 text-xs'><option value='low'>Low</option><option value='medium'>Medium</option><option value='high'>High</option></select>
                      <input type='date' value={row.due_date} onChange={e=>setMeetingActionRows(rows=>rows.map((r,j)=>j===i?{...r,due_date:e.target.value}:r))} className='col-span-2 px-2 py-1.5 rounded-lg border border-gray-200 text-xs'/>
                    </div>
                    <button onClick={()=>setMeetingActionRows(rows=>rows.filter((_,j)=>j!==i))} className='w-7 h-7 rounded-lg flex items-center justify-center hover:bg-red-50 text-gray-400 hover:text-red-500 mt-0.5 shrink-0'><svg className='w-4 h-4' fill='none' viewBox='0 0 24 24' stroke='currentColor' strokeWidth='1.8'><path strokeLinecap='round' strokeLinejoin='round' d='M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16'/></svg></button>
                  </div>
                ))}
              </div>
            </div>
            <div className='px-5 py-4 border-t border-gray-100 flex gap-2'>
              <button onClick={()=>{setShowMeetingModal(false);setMeetingError('');}} className='flex-1 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-600 font-semibold'>Cancel</button>
              <button onClick={saveMeeting} disabled={savingMeeting} className='flex-1 py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50' style={{background:'#E8960C'}}>{savingMeeting?'Saving...':'Save Meeting'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
