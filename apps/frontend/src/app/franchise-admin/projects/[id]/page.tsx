'use client';
import { useState, useEffect } from 'react';
import { getToken } from '@/lib/auth';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';

interface ChecklistItem { id: string; category: string; title: string; description: string; owner: string; is_required: boolean; status: string; assigned_to_partner: boolean; due_date: string; completed_at: string; notes: string; sort_order: number; }
interface Project { id: string; name: string; city: string; status: string; priority: string; partner_name: string; partner_email: string; company_name: string; partner_mobile: string; expected_launch_date: string; budget: number; description: string; checklist: ChecklistItem[]; }

const STATUS_COLOR: Record<string,string> = { pending:'bg-gray-100 text-gray-500', in_progress:'bg-blue-100 text-blue-700', completed:'bg-green-100 text-green-700', blocked:'bg-red-100 text-red-600', not_applicable:'bg-gray-50 text-gray-300' };
const STATUS_LABELS: Record<string,string> = { pending:'Pending', in_progress:'In Progress', completed:'Completed', blocked:'Blocked', not_applicable:'N/A' };
const OWNER_BADGE: Record<string,string> = { franchisor:'bg-primary/10 text-primary', franchisee:'bg-amber-50 text-amber-700', both:'bg-purple-50 text-purple-700' };

export default function ProjectDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const token = getToken() || '';
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState<string | null>(null);
  const [catFilter, setCatFilter] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  useEffect(() => { load(); }, [id]);

  async function load() {
    setLoading(true);
    try {
      const API = process.env.NEXT_PUBLIC_API_URL || '';
      const r = await fetch(API + '/api/v1/franchise/projects/' + id, { headers: { Authorization: 'Bearer ' + token } });
      if (r.ok) setProject(await r.json());
    } catch {} finally { setLoading(false); }
  }

  async function updateItem(itemId: string, patch: Record<string,unknown>) {
    setUpdating(itemId);
    try {
      const API = process.env.NEXT_PUBLIC_API_URL || '';
      const r = await fetch(API + '/api/v1/franchise/projects/' + id + '/checklist/' + itemId, {
        method: 'PATCH', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(patch)
      });
      if (r.ok) await load();
    } catch {} finally { setUpdating(null); }
  }

  if (loading) return <div className='flex justify-center py-16'><div className='w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin'/></div>;
  if (!project) return <div className='p-6 text-sm text-gray-400'>Project not found</div>;

  const total = project.checklist.length;
  const done = project.checklist.filter(i => i.status === 'completed').length;
  const pct = total > 0 ? Math.round(done / total * 100) : 0;
  const categories = [...new Set(project.checklist.map(i => i.category))];
  const filtered = project.checklist.filter(i => (!catFilter || i.category === catFilter) && (!ownerFilter || i.owner === ownerFilter) && (!statusFilter || i.status === statusFilter));
  const grouped: Record<string,ChecklistItem[]> = {};
  filtered.forEach(i => { if (!grouped[i.category]) grouped[i.category] = []; grouped[i.category].push(i); });

  return (
    <div className='p-6 max-w-5xl'>
      <div className='mb-5'>
        <Link href='/franchise-admin/projects' className='text-xs text-gray-400 hover:text-primary'>&larr; All Projects</Link>
        <h1 className='text-xl font-bold text-gray-900 mt-2'>{project.name}</h1>
        {project.city && <p className='text-sm text-gray-400'>{project.city}</p>}
      </div>
      <div className='grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6'>
        <div className='bg-white border border-gray-100 rounded-2xl p-4'><p className='text-xs text-gray-400 font-medium'>Progress</p><p className='text-2xl font-bold text-primary mt-0.5'>{pct}%</p><div className='h-1.5 bg-gray-100 rounded-full mt-2 overflow-hidden'><div className='h-full bg-primary rounded-full' style={{width:pct+'%'}}/></div><p className='text-[10px] text-gray-400 mt-1'>{done}/{total} items</p></div>
        <div className='bg-white border border-gray-100 rounded-2xl p-4'><p className='text-xs text-gray-400 font-medium'>Partner</p><p className='text-sm font-bold text-gray-800 mt-0.5 truncate'>{project.partner_name || 'Not assigned'}</p>{project.company_name && <p className='text-[10px] text-gray-400 truncate'>{project.company_name}</p>}</div>
        <div className='bg-white border border-gray-100 rounded-2xl p-4'><p className='text-xs text-gray-400 font-medium'>Expected Launch</p><p className='text-sm font-bold text-gray-800 mt-0.5'>{project.expected_launch_date ? new Date(project.expected_launch_date).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}) : '—'}</p></div>
        <div className='bg-white border border-gray-100 rounded-2xl p-4'><p className='text-xs text-gray-400 font-medium'>Status</p><p className='text-sm font-bold text-gray-800 mt-0.5 capitalize'>{project.status.replace('_',' ')}</p></div>
      </div>
      <div className='flex flex-wrap gap-2 mb-4'>
        <select className='px-3 py-1.5 rounded-lg border border-gray-200 text-xs' value={catFilter} onChange={e => setCatFilter(e.target.value)}><option value=''>All Categories</option>{categories.map(c => <option key={c} value={c}>{c}</option>)}</select>
        <select className='px-3 py-1.5 rounded-lg border border-gray-200 text-xs' value={ownerFilter} onChange={e => setOwnerFilter(e.target.value)}><option value=''>All Owners</option><option value='franchisor'>Franchisor</option><option value='franchisee'>Franchisee</option><option value='both'>Both</option></select>
        <select className='px-3 py-1.5 rounded-lg border border-gray-200 text-xs' value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value=''>All Statuses</option>{Object.entries(STATUS_LABELS).map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select>
        {(catFilter||ownerFilter||statusFilter) && <button onClick={() => { setCatFilter(''); setOwnerFilter(''); setStatusFilter(''); }} className='text-xs text-gray-400 hover:text-gray-600 px-2'>Clear</button>}
      </div>
      <div className='space-y-5'>
        {Object.entries(grouped).map(([cat,items]) => (
          <div key={cat} className='bg-white border border-gray-100 rounded-2xl overflow-hidden'>
            <div className='px-4 py-3 bg-gray-50 border-b border-gray-100 flex items-center justify-between'><h3 className='text-xs font-bold text-gray-700 uppercase tracking-wide'>{cat}</h3><span className='text-[10px] text-gray-400'>{items.filter(i=>i.status==='completed').length}/{items.length} done</span></div>
            <div className='divide-y divide-gray-50'>
              {items.map(item => (
                <div key={item.id} className={'flex items-start gap-3 px-4 py-3 ' + (item.status === 'completed' ? 'opacity-60' : '')}>
                  <button onClick={() => updateItem(item.id, { status: item.status === 'completed' ? 'pending' : 'completed' })} disabled={updating === item.id} className={'mt-0.5 w-4 h-4 rounded border-2 shrink-0 flex items-center justify-center transition-colors ' + (item.status === 'completed' ? 'bg-primary border-primary' : 'border-gray-300 hover:border-primary')}>
                    {item.status === 'completed' && <svg className='w-2.5 h-2.5 text-white' fill='none' viewBox='0 0 12 12'><path d='M2 6l3 3 5-5' stroke='currentColor' strokeWidth='1.8' strokeLinecap='round' strokeLinejoin='round'/></svg>}
                  </button>
                  <div className='flex-1 min-w-0'>
                    <div className='flex items-center gap-2 flex-wrap'>
                      <span className={'text-sm font-medium ' + (item.status === 'completed' ? 'line-through text-gray-400' : 'text-gray-800')}>{item.title}</span>
                      {item.is_required && <span className='text-[9px] text-red-400 font-semibold'>REQUIRED</span>}
                      <span className={'text-[10px] px-1.5 py-0.5 rounded-full font-semibold capitalize ' + (OWNER_BADGE[item.owner] || '')}>{item.owner}</span>
                    </div>
                    {item.description && <p className='text-xs text-gray-400 mt-0.5'>{item.description}</p>}
                  </div>
                  <div className='flex items-center gap-2 shrink-0'>
                    <button onClick={() => updateItem(item.id, { assigned_to_partner: !item.assigned_to_partner })} disabled={updating === item.id} className={'text-[10px] px-2 py-1 rounded-lg font-semibold transition-colors ' + (item.assigned_to_partner ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-400 hover:bg-amber-50')}>{item.assigned_to_partner ? 'Partner' : 'Assign'}</button>
                    <select value={item.status} disabled={updating === item.id} onChange={e => updateItem(item.id, { status: e.target.value })} className={'text-[10px] px-2 py-1 rounded-lg font-semibold border-0 outline-none cursor-pointer ' + (STATUS_COLOR[item.status] || 'bg-gray-100')}>
                      {Object.entries(STATUS_LABELS).map(([v,l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}