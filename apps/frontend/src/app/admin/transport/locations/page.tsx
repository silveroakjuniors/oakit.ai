'use client';
import { useState, useEffect } from 'react';
import { apiGet, API_BASE } from '@/lib/api';
import { getToken } from '@/lib/auth';
import { MapPin, CheckCircle2, XCircle, Loader2 } from 'lucide-react';
import dynamic from 'next/dynamic';

// In-app map preview — no handoff to the Google Maps site
const LiveTrackingMap = dynamic(() => import('@/components/transport/LiveTrackingMap'), { ssr: false,
  loading: () => <div className="w-full rounded-xl bg-gray-100 animate-pulse" style={{ height: 300 }} /> });

interface LocationRequest {
  id: string; student_name: string; parent_name: string; parent_phone: string;
  latitude: number; longitude: number; formatted_address: string; landmark: string;
  pickup_instructions: string; drop_instructions: string;
  location_type: string; status: string; review_notes: string;
  created_at: string;
}

export default function LocationRequestsPage() {
  const token = getToken() || '';
  const [items, setItems] = useState<LocationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('pending');
  const [reviewing, setReviewing] = useState<LocationRequest | null>(null);
  const [previewing, setPreviewing] = useState<LocationRequest | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLoading(true);
    apiGet<LocationRequest[]>(`/api/v1/admin/transport/location-requests?status=${filter}`, token)
      .then(setItems).catch(() => {}).finally(() => setLoading(false));
  }, [token, filter]);

  async function decide(status: 'approved' | 'rejected' | 'change_requested') {
    if (!reviewing) return;
    setSaving(true);
    try {
      const r = await fetch(`${API_BASE}/api/v1/admin/transport/location-requests/${reviewing.id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, review_notes: reviewNote }),
      });
      if (!r.ok) throw new Error((await r.json()).error);
      setItems(xs => xs.filter(x => x.id !== reviewing.id));
      setReviewing(null); setReviewNote('');
    } catch (e: any) { alert(e.message); } finally { setSaving(false); }
  }

  const statusColor: Record<string, string> = {
    pending: 'bg-amber-50 text-amber-700 border-amber-200',
    approved: 'bg-green-50 text-green-700 border-green-200',
    rejected: 'bg-red-50 text-red-600 border-red-200',
    change_requested: 'bg-blue-50 text-blue-700 border-blue-200',
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div><h1 className="text-xl font-bold text-gray-900">Location Requests</h1><p className="text-xs text-gray-400 mt-0.5">Parent-submitted pickup/drop locations</p></div>
        <div className="flex gap-1.5">
          {['pending','approved','rejected','change_requested'].map(s => (
            <button key={s} onClick={() => setFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${filter === s ? 'text-white' : 'bg-white border border-gray-200 text-gray-500 hover:bg-gray-50'}`}
              style={filter === s ? { background: '#1B4332' } : {}}>
              {s.replace('_',' ')}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-16 text-gray-400 gap-2"><Loader2 size={16} className="animate-spin" /> Loading...</div>
      ) : items.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-2xl border border-gray-100"><p className="text-sm text-gray-400">No {filter} location requests</p></div>
      ) : (
        <div className="space-y-3">
          {items.map(loc => (
            <div key={loc.id} className="bg-white rounded-2xl border border-gray-100 p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-gray-900">{loc.student_name}</h3>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full border ${statusColor[loc.status] || ''}`}>{loc.status}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 capitalize">{loc.location_type}</span>
                  </div>
                  {loc.parent_name && <p className="text-xs text-gray-500 mt-0.5">Parent: {loc.parent_name}{loc.parent_phone ? ` · ${loc.parent_phone}` : ''}</p>}
                  {loc.formatted_address && (
                    <div className="flex items-start gap-1.5 mt-2">
                      <MapPin size={12} className="text-green-600 mt-0.5 shrink-0" />
                      <p className="text-xs text-gray-700">{loc.formatted_address}</p>
                    </div>
                  )}
                  {loc.landmark && <p className="text-xs text-gray-400 mt-0.5">Landmark: {loc.landmark}</p>}
                  {loc.pickup_instructions && <p className="text-xs text-gray-400">Pickup: {loc.pickup_instructions}</p>}
                  {loc.drop_instructions   && <p className="text-xs text-gray-400">Drop: {loc.drop_instructions}</p>}
                  {loc.latitude && (
                    <button onClick={() => setPreviewing(loc)}
                      className="text-xs text-green-700 font-semibold hover:text-green-900 mt-1 inline-flex items-center gap-1">
                      <MapPin size={11} /> View on map ({Number(loc.latitude).toFixed(5)}, {Number(loc.longitude).toFixed(5)})
                    </button>
                  )}
                  <p className="text-[10px] text-gray-400 mt-1">{new Date(loc.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                </div>
                {loc.status === 'pending' && (
                  <button onClick={() => { setReviewing(loc); setReviewNote(''); }}
                    className="px-3 py-1.5 rounded-xl text-white text-xs font-semibold shrink-0" style={{ background: '#1B4332' }}>
                    Review
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* In-app map preview modal */}
      {previewing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm px-4">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl p-4">
            <div className="flex items-start justify-between mb-3 gap-3">
              <div>
                <h3 className="text-sm font-bold text-gray-900">{previewing.student_name}</h3>
                <p className="text-xs text-gray-500 mt-0.5">{previewing.formatted_address || 'Submitted location'}</p>
              </div>
              <button onClick={() => setPreviewing(null)} className="text-gray-400 hover:text-gray-600 shrink-0">
                <XCircle size={16} />
              </button>
            </div>
            <LiveTrackingMap
              bus={null}
              showRoute={false}
              destination={{ latitude: Number(previewing.latitude), longitude: Number(previewing.longitude),
                label: previewing.landmark || previewing.student_name, address: previewing.formatted_address }}
              height={320}
            />
          </div>
        </div>
      )}

      {/* Review modal */}
      {reviewing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm px-4">
          <div className="bg-white rounded-2xl w-full max-w-sm shadow-2xl p-6">
            <h3 className="text-base font-bold text-gray-900 mb-1">Review Location</h3>
            <p className="text-sm text-gray-600 mb-4">{reviewing.student_name} · {reviewing.formatted_address}</p>
            <div className="mb-4">
              <label className="text-xs font-medium text-gray-600 block mb-1">Note to parent (optional)</label>
              <textarea rows={3} value={reviewNote} onChange={e => setReviewNote(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm resize-none" placeholder="Reason for rejection or change request..." />
            </div>
            <div className="flex gap-2">
              <button onClick={() => decide('rejected')} disabled={saving}
                className="flex-1 py-2.5 rounded-xl border border-red-200 text-red-600 text-xs font-semibold flex items-center justify-center gap-1 hover:bg-red-50 disabled:opacity-50">
                <XCircle size={13} /> Reject
              </button>
              <button onClick={() => decide('change_requested')} disabled={saving}
                className="flex-1 py-2.5 rounded-xl border border-blue-200 text-blue-600 text-xs font-semibold hover:bg-blue-50 disabled:opacity-50">
                Request Change
              </button>
              <button onClick={() => decide('approved')} disabled={saving}
                className="flex-1 py-2.5 rounded-xl text-white text-xs font-semibold flex items-center justify-center gap-1 disabled:opacity-50" style={{ background: '#1B4332' }}>
                <CheckCircle2 size={13} /> Approve
              </button>
            </div>
            <button onClick={() => setReviewing(null)} className="mt-3 w-full py-2 text-xs text-gray-400 hover:text-gray-600">Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
