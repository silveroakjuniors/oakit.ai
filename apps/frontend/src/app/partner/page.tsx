'use client';
import { useState, useEffect } from 'react';
import { API_BASE } from '@/lib/api';
import { useRouter } from 'next/navigation';

interface ChecklistItem { id: string; category: string; title: string; description: string; owner: string; is_required: boolean; status: string; assigned_to_partner: boolean; }
interface Project { id: string; name: string; city: string; status: string; expected_launch_date: string; checklist: ChecklistItem[]; }

const STATUS_COLOR: Record<string,string> = { pending:'bg-gray-100 text-gray-500', in_progress:'bg-blue-100 text-blue-700', completed:'bg-green-100 text-green-700', blocked:'bg-red-100 text-red-600', not_applicable:'bg-gray-50 text-gray-300' };

export default function PartnerDashboard() {
  const router = useRouter();
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState<string | null>(null);
  const [partnerName, setPartnerName] = useState('');

  useEffect(() => {
    const t = localStorage.getItem('partner_token');
    const n = localStorage.getItem('partner_name') || '';
    setPartnerName(n);
    if (!t) { router.push('/partner/login'); return; }
    const API = API_BASE;
    fetch(API + '/api/v1/partner/project', { headers: { Authorization: 'Bearer ' + t } })
      .then(async r => {
        if (r.status === 401) { router.push('/partner/login'); return null; }
        if (r.status === 404) return null; // no project assigned yet — show empty state, not a redirect
        if (!r.ok) return null;
        return r.json();
      })
      .then(d => { setProject(d); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function updateItem(itemId: string, status: string) {
    const t = localStorage.getItem('partner_token') || '';
    setUpdating(itemId);
    try {
      const API = API_BASE;
      const r = await fetch(API + '/api/v1/partner/checklist/' + itemId, {
        method: 'PATCH', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status })
      });
      if (r.ok && project) {
        const updated = await r.json();
        setProject(p => p ? { ...p, checklist: p.checklist.map(i => i.id === itemId ? { ...i, status: updated.status } : i) } : p);
      }
    } catch {} finally { setUpdating(null); }
  }

  function logout() { localStorage.removeItem('partner_token'); localStorage.removeItem('partner_name'); router.push('/partner/login'); }

  if (loading) return <div className='min-h-screen flex items-center justify-center'><div className='w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin'/></div>;
  if (!project) return (
    <div className='min-h-screen bg-gray-50'>
      <header className='bg-white border-b border-gray-100 px-4 py-3 flex items-center justify-between sticky top-0 z-10'>
        <div className='flex items-center gap-2'><div><p className='text-sm font-bold text-gray-900'>Silver Oak Juniors</p><p className='text-[10px] text-gray-400'>Partner Portal</p></div></div>
        <div className='flex items-center gap-3'><span className='text-xs text-gray-500 hidden sm:block'>{partnerName}</span><button onClick={logout} className='text-xs text-gray-400 hover:text-gray-600 px-3 py-1.5 rounded-lg hover:bg-gray-100'>Sign out</button></div>
      </header>
      <div className='p-4 max-w-3xl mx-auto py-16 text-center'>
        <div className='w-14 h-14 bg-primary/10 rounded-2xl flex items-center justify-center mx-auto mb-4'>
          <svg className='w-7 h-7 text-primary' fill='none' viewBox='0 0 24 24' stroke='currentColor' strokeWidth='1.8'><path strokeLinecap='round' strokeLinejoin='round' d='M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4'/></svg>
        </div>
        <h2 className='text-lg font-bold text-gray-900'>No project assigned yet</h2>
        <p className='text-sm text-gray-400 mt-1 max-w-sm mx-auto'>You are logged in, but Silver Oak Juniors has not assigned an onboarding project to you yet. You will see your tasks here once a project is assigned.</p>
      </div>
    </div>
  );

  const myItems = project.checklist.filter(i => i.assigned_to_partner || i.owner === 'franchisee' || i.owner === 'both');
  const done = myItems.filter(i => i.status === 'completed').length;
  const pct = myItems.length > 0 ? Math.round(done / myItems.length * 100) : 0;
  const categories = [...new Set(myItems.map(i => i.category))];
  const grouped: Record<string,ChecklistItem[]> = {};
  myItems.forEach(i => { if (!grouped[i.category]) grouped[i.category] = []; grouped[i.category].push(i); });

  return (
    <div className='min-h-screen bg-gray-50'>
      <header className='bg-white border-b border-gray-100 px-4 py-3 flex items-center justify-between sticky top-0 z-10'>
        <div className='flex items-center gap-2'><span className='text-xl'>&#x1F3EB;</span><div><p className='text-sm font-bold text-gray-900'>Silver Oak Juniors</p><p className='text-[10px] text-gray-400'>Partner Portal</p></div></div>
        <div className='flex items-center gap-3'><span className='text-xs text-gray-500 hidden sm:block'>{partnerName}</span><button onClick={logout} className='text-xs text-gray-400 hover:text-gray-600 px-3 py-1.5 rounded-lg hover:bg-gray-100'>Sign out</button></div>
      </header>
      <div className='p-4 max-w-3xl mx-auto'>
        <div className='mb-5'>
          <h1 className='text-lg font-bold text-gray-900'>{project.name}</h1>
          {project.city && <p className='text-xs text-gray-400'>{project.city}</p>}
        </div>
        <div className='bg-white border border-gray-100 rounded-2xl p-4 mb-5'>
          <div className='flex items-center justify-between mb-2'><p className='text-xs font-semibold text-gray-600'>Your Progress</p><span className='text-sm font-bold text-primary'>{pct}%</span></div>
          <div className='h-2 bg-gray-100 rounded-full overflow-hidden'><div className='h-full bg-primary rounded-full transition-all' style={{width:pct+'%'}}/></div>
          <p className='text-xs text-gray-400 mt-1.5'>{done} of {myItems.length} tasks completed</p>
        </div>
        <div className='space-y-4'>
          {Object.entries(grouped).map(([cat, items]) => (
            <div key={cat} className='bg-white border border-gray-100 rounded-2xl overflow-hidden'>
              <div className='px-4 py-3 bg-gray-50 border-b border-gray-100 flex items-center justify-between'>
                <h3 className='text-xs font-bold text-gray-700 uppercase tracking-wide'>{cat}</h3>
                <span className='text-[10px] text-gray-400'>{items.filter(i=>i.status==='completed').length}/{items.length}</span>
              </div>
              <div className='divide-y divide-gray-50'>
                {items.map(item => (
                  <div key={item.id} className={'flex items-start gap-3 px-4 py-3.5 ' + (item.status === 'completed' ? 'opacity-60' : '')}>
                    <button onClick={() => updateItem(item.id, item.status === 'completed' ? 'in_progress' : 'completed')} disabled={updating === item.id} className={'mt-0.5 w-5 h-5 rounded-full border-2 shrink-0 flex items-center justify-center transition-all ' + (item.status === 'completed' ? 'bg-primary border-primary' : 'border-gray-300 hover:border-primary')}>
                      {item.status === 'completed' && <svg className='w-3 h-3 text-white' fill='none' viewBox='0 0 12 12'><path d='M2 6l3 3 5-5' stroke='currentColor' strokeWidth='1.8' strokeLinecap='round' strokeLinejoin='round'/></svg>}
                    </button>
                    <div className='flex-1 min-w-0'>
                      <p className={'text-sm font-medium ' + (item.status === 'completed' ? 'line-through text-gray-400' : 'text-gray-800')}>{item.title}</p>
                      {item.description && <p className='text-xs text-gray-400 mt-0.5'>{item.description}</p>}
                      {item.is_required && item.status !== 'completed' && <span className='text-[9px] text-red-400 font-semibold'>REQUIRED</span>}
                    </div>
                    <span className={'text-[10px] px-1.5 py-0.5 rounded-full font-semibold capitalize shrink-0 ' + (STATUS_COLOR[item.status] || 'bg-gray-100')}>
                      {item.status.replace('_',' ')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}