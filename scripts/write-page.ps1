$p = 'd:\Silveroak Juniors Enquiry\SOJ Curriculum\oakit\apps\frontend\src\app\franchise-admin\projects\[id]\page.tsx'

function W([string]$s) { 
  $existing = [System.IO.File]::ReadAllText($p, [System.Text.Encoding]::UTF8)
  [System.IO.File]::WriteAllText($p, $existing + $s, [System.Text.Encoding]::UTF8)
}

# --- RESET ---
[System.IO.File]::WriteAllText($p, "", [System.Text.Encoding]::UTF8)

W @"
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
  const [emailPreview, setEmailPreview] = useState<{to:string;cc:string[];subject:string;body:string}|null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [pendingCompleteId, setPendingCompleteId] = useState<string|null>(null);
"@

W @"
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
    try { const r = await fetch(API_BASE+'/api/v1/franchise/projects/'+id+'/checklist/'+itemId+'/approve',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'}); const d = await r.json(); if(!r.ok) setActionMsg(d.error||'Failed'); else { setActionMsg('Approved'); await load(); } }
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
        if(r.ok) { const pv=await r.json(); setPendingCompleteId(actionDetail.id); setEmailPreview({to:pv.to,cc:pv.cc,subject:pv.subject,body:pv.body}); setActionDetail(null); }
      } catch {} finally { setSavingActionDetail(false); }
      return;
    }
    setSavingActionDetail(true);
    try {
      const r = await fetch(API_BASE+'/api/v1/franchise/projects/'+id+'/actions/'+actionDetail.id,{method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({status:actionDetailStatus,notes:actionDetailNotes||undefined})});
      if(r.ok) { const u=await r.json(); setActions(prev=>prev.map(a=>a.id===actionDetail.id?{...a,...u}:a)); setActionDetail(null); }
    } catch {} finally { setSavingActionDetail(false); }
  }

  async function sendCompletionEmail() {
    if(!emailPreview||!pendingCompleteId) return;
    setSendingEmail(true);
    try {
      const r = await fetch(API_BASE+'/api/v1/franchise/projects/'+id+'/actions/'+pendingCompleteId+'/complete-with-email',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({subject:emailPreview.subject,body:emailPreview.body})});
      if(r.ok) { const u=await r.json(); setActions(prev=>prev.map(a=>a.id===pendingCompleteId?{...a,...u}:a)); setEmailPreview(null); setPendingCompleteId(null); }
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
    } catch(e:any){setMeetingError(e.message||'Failed');}
    finally{setSavingMeeting(false);}
  }
"@

Write-Host "Functions written: $((Get-Item -LiteralPath $p).Length) bytes"
