'use client';
import { useState, useEffect } from 'react';
import { apiGet, apiPost } from '@/lib/api';
import { getToken } from '@/lib/auth';
import { FileSpreadsheet, X, CheckCircle2, ChevronRight } from 'lucide-react';

interface Circular {
  id: string; title: string; body_html: string;
  created_at: string; created_by_name?: string;
  is_read?: boolean;
}

/**
 * Circular acknowledgement popup.
 * On mount, fetches the user's circulars and — if there are UNREAD ones —
 * shows them one by one in a modal. Acknowledging marks the circular as read.
 * Renders null when everything is acknowledged.
 */
export default function CircularsPopup() {
  const token = getToken() || '';
  const [queue, setQueue] = useState<Circular[]>([]);
  const [checked, setChecked] = useState(false);
  const [dismissing, setDismissing] = useState(false);
  const [hideKey, setHideKey] = useState<string | null>(null);

  // sessionStorage key so the popup doesn't re-show in the same session
  // after being dismissed with the X (only acknowledge truly hides it)
  const DISMISS_KEY = 'circulars_dismissed';

  useEffect(() => {
    (async () => {
      try {
        const r = await apiGet<Circular[]>('/api/v1/circulars', token);
        const dismissedThisSession = sessionStorage.getItem(DISMISS_KEY);
        const unread = (Array.isArray(r) ? r : []).filter(c => !c.is_read);
        // If dismissed this session, don't re-popup — but only for circulars seen
        if (unread.length > 0 && dismissedThisSession) {
          sessionStorage.setItem(DISMISS_KEY, unread.map(u => u.id).join(','));
        }
        setQueue(unread.length > 0 && !dismissedThisSession
          ? unread
          : []);
      } catch {}
      setChecked(true);
    })();
  }, []);

  const current = queue[0];

  async function acknowledge() {
    if (!current) return;
    setDismissing(true);
    try {
      await apiPost(`/api/v1/circulars/${current.id}/read`, {}, token);
    } catch {}
    setQueue(q => q.slice(1));
    setDismissing(false);
    // If that was the last one, nothing more to do — popup disappears
  }

  function dismissAll() {
    // Hide for this session only — circulars re-popup on next login/session
    try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch {}
    setQueue([]);
  }

  if (!checked || !current) return null;

  const remainingAfter = queue.length - 1;

  return (
    <div className='fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4'>
      <div className='bg-white rounded-2xl shadow-2xl w-full max-w-lg flex flex-col max-h-[85vh]'>

        {/* Header */}
        <div className='flex items-center justify-between px-5 py-4 shrink-0'
          style={{ background: '#1B4332', borderRadius: '14px 14px 0 0' }}>
          <div className='flex items-center gap-2.5'>
            <FileSpreadsheet size={18} className='text-white/90'/>
            <div>
              <p className='text-sm font-bold text-white'>New Circular from School</p>
              <p className='text-[10px] text-white/60 mt-0.5'>
                {new Date(current.created_at).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                {current.created_by_name ? ` • ${current.created_by_name}` : ''}
              </p>
            </div>
          </div>
          <button onClick={dismissAll} className='text-white/50 hover:text-white transition-colors'>
            <X size={18}/>
          </button>
        </div>

        {/* Body */}
        <div className='flex-1 overflow-y-auto px-5 py-4 min-h-0'>
          <p className='text-base font-bold text-gray-900 mb-3'>{current.title}</p>
          <div className='prose prose-sm max-w-none text-gray-700'
            dangerouslySetInnerHTML={{ __html: current.body_html }}/>
        </div>

        {/* Footer */}
        <div className='px-5 py-4 border-t border-gray-100 shrink-0'>
          <button onClick={acknowledge} disabled={dismissing}
            className='w-full py-3 rounded-xl flex items-center justify-center gap-2 text-white text-sm font-bold
                       disabled:opacity-50 transition-opacity'
            style={{ background: '#1B4332' }}>
            <CheckCircle2 size={16}/>
            {dismissing ? 'Acknowledging...' : 'I have read this circular'}
          </button>
          <div className='flex items-center justify-between mt-2.5'>
            <p className='text-[10px] text-gray-400'>
              {remainingAfter > 0
                ? `${remainingAfter} more circular${remainingAfter !== 1 ? 's' : ''} to read`
                : 'Acknowledged circulars are stored for reference in Circulars'}
            </p>
            {remainingAfter > 0 && (
              <span className='flex items-center gap-0.5 text-[10px] font-semibold text-primary'>
                Next <ChevronRight size={10}/>
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
