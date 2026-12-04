'use client';
import { useState, useEffect } from 'react';
import { apiGet, apiPost } from '@/lib/api';
import { getToken } from '@/lib/auth';
import { FileSpreadsheet, X, CheckCircle2, Bell } from 'lucide-react';

interface Circular {
  id: string; title: string; body_html: string;
  created_at: string; created_by_name?: string;
  also_email: boolean; is_read?: boolean;
}

/** Shared circulars reader — used by parent and teacher portals */
export default function CircularsView({ variant = 'parent' }: { variant?: 'parent' | 'teacher' }) {
  const token = getToken() || '';
  const [circulars, setCirculars] = useState<Circular[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewing, setViewing] = useState<Circular | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const r = await apiGet<Circular[]>('/api/v1/circulars', token);
        setCirculars(Array.isArray(r) ? r : []);
      } catch {} finally { setLoading(false); }
    })();
  }, []);

  async function openCircular(c: Circular) {
    setViewing(c);
    // Mark read (fire and forget)
    if (!c.is_read) {
      c.is_read = true;
      apiPost(`/api/v1/circulars/${c.id}/read`, {}, token).catch(() => {});
    }
  }

  const unread = circulars.filter(c => !c.is_read).length;

  if (loading) return (
    <div className='flex justify-center py-16'>
      <div className='w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin'/>
    </div>
  );

  return (
    <div>
      {unread > 0 && (
        <div className='flex items-center gap-2 bg-amber-50 border border-amber-100 rounded-xl px-4 py-3 mb-4'>
          <Bell size={14} className='text-amber-500'/>
          <p className='text-xs text-amber-700 font-medium'>
            You have {unread} new circular{unread !== 1 ? 's' : ''} from the school
          </p>
        </div>
      )}

      {circulars.length === 0 ? (
        <div className='flex flex-col items-center py-16 gap-3'>
          <FileSpreadsheet size={32} className='text-gray-200'/>
          <p className='text-sm text-gray-400'>No circulars from the school yet</p>
        </div>
      ) : (
        <div className='space-y-3'>
          {circulars.map(c => (
            <button key={c.id} onClick={() => openCircular(c)}
              className='w-full text-left bg-white border border-gray-100 rounded-2xl p-4 hover:border-primary/30 hover:shadow-sm transition-all'>
              <div className='flex items-start justify-between gap-3'>
                <div className='min-w-0'>
                  <p className='text-sm font-bold text-gray-900 flex items-center gap-2'>
                    {c.title}
                    {!c.is_read && <span className='w-2 h-2 rounded-full bg-amber-400 shrink-0'/>}
                  </p>
                  <p className='text-[11px] text-gray-400 mt-1'>
                    {new Date(c.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                    {c.created_by_name ? ` • ${c.created_by_name}` : ''}
                  </p>
                </div>
                {c.is_read && <CheckCircle2 size={14} className='text-green-300 shrink-0'/>}
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Reader modal */}
      {viewing && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4'>
          <div className='bg-white rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col max-h-[85vh]'>
            <div className='flex items-center justify-between px-5 py-4 border-b border-gray-100 shrink-0'>
              <div>
                <p className='text-sm font-bold text-gray-900'>{viewing.title}</p>
                <p className='text-[11px] text-gray-400'>
                  {new Date(viewing.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}
                  {viewing.created_by_name ? ` • from ${viewing.created_by_name}` : ''}
                </p>
              </div>
              <button onClick={() => setViewing(null)} className='text-gray-400 hover:text-gray-600'>
                <X size={18}/>
              </button>
            </div>
            <div className='flex-1 overflow-y-auto px-5 py-4'>
              <div className='prose prose-sm max-w-none' dangerouslySetInnerHTML={{ __html: viewing.body_html }}/>
            </div>
            <div className='px-5 py-3 border-t border-gray-100 shrink-0 flex justify-end'>
              <button onClick={() => setViewing(null)}
                className='px-5 py-2 rounded-xl bg-primary text-white text-sm font-semibold'>
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
