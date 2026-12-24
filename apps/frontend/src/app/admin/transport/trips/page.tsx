'use client';
import { useState, useEffect } from 'react';
import { apiGet, apiPost, API_BASE } from '@/lib/api';
import { getToken } from '@/lib/auth';
import { Plus, X, Loader2, ChevronRight } from 'lucide-react';
import { useRouter } from 'next/navigation';

interface Trip {
  id: string; trip_date: string; trip_type: string; status: string;
  route_name: string; vehicle_reg: string; driver_name: string;
  actual_start: string; actual_end: string;
  boarded_count: number; dropped_count: number;
}
interface Route   { id: string; name: string; vehicle_id: string; driver_id: string; }
interface Vehicle { id: string; registration_number: string; }
interface Driver  { id: string; name: string; }

const STATUS_COLORS: Record<string, string> = {
  scheduled: 'bg-gray-100 text-gray-500', ready: 'bg-blue-50 text-blue-600',
  started: 'bg-green-50 text-green-700', in_progress: 'bg-green-100 text-green-800',
  completed: 'bg-gray-100 text-gray-400', cancelled: 'bg-red-50 text-red-500',
  interrupted: 'bg-amber-50 text-amber-700',
};

export default function TripsPage() {
  const token = getToken() || '';
  const router = useRouter();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(true);
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [showForm, setShowForm] = useState(false);
  const [routes, setRoutes]   = useState<Route[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers]   = useState<Driver[]>([]);
  const [form, setForm] = useState<any>({ trip_type: 'morning_pickup', trip_date: new Date().toISOString().split('T')[0] });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLoading(true);
    apiGet<Trip[]>(`/api/v1/admin/transport/trips?date=${date}`, token)
      .then(setTrips).catch(() => {}).finally(() => setLoading(false));
  }, [token, date]);

  async function openForm() {
    setShowForm(true);
    const [r, v, d] = await Promise.all([
      apiGet<Route[]>('/api/v1/admin/transport/routes', token).catch(() => []),
      apiGet<Vehicle[]>('/api/v1/admin/transport/vehicles', token).catch(() => []),
      apiGet<Driver[]>('/api/v1/admin/transport/drivers', token).catch(() => []),
    ]);
    setRoutes(r as Route[]); setVehicles(v as Vehicle[]); setDrivers(d as Driver[]);
  }

  async function createTrip() {
    setSaving(true);
    try {
      const t = await apiPost<Trip>('/api/v1/admin/transport/trips', form, token);
      setTrips(ts => [t, ...ts]);
      setShowForm(false); setForm({ trip_type: 'morning_pickup', trip_date: date });
    } catch (e: any) { alert(e.message); } finally { setSaving(false); }
  }

  async function updateStatus(id: string, status: string) {
    await fetch(`${API_BASE}/api/v1/admin/transport/trips/${id}/status`, {
      method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    setTrips(ts => ts.map(t => t.id === id ? { ...t, status } : t));
  }

  if (loading) return <div className="flex justify-center py-16 text-gray-400 gap-2"><Loader2 size={16} className="animate-spin" /> Loading...</div>;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div><h1 className="text-xl font-bold text-gray-900">Trips</h1><p className="text-xs text-gray-400 mt-0.5">Manage daily trips</p></div>
        <div className="flex items-center gap-2">
          <input type="date" value={date} onChange={e => setDate(e.target.value)} className="px-3 py-2 rounded-xl border border-gray-200 text-sm" />
          <button onClick={openForm} className="flex items-center gap-2 px-4 py-2 rounded-xl text-white text-sm font-semibold" style={{ background: '#1B4332' }}>
            <Plus size={15} /> Create Trip
          </button>
        </div>
      </div>

      {trips.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-2xl border border-gray-100">
          <p className="text-sm text-gray-400">No trips for {date}. Create one or choose another date.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {trips.map(t => (
            <div key={t.id} className="bg-white rounded-2xl border border-gray-100 p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-gray-900">{t.route_name || 'No route'}</h3>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${STATUS_COLORS[t.status] || ''}`}>{t.status.replace('_',' ')}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">{t.trip_type.replace('_',' ')}</span>
                  </div>
                  <p className="text-xs text-gray-400 mt-1">{t.vehicle_reg || '—'} · {t.driver_name || '—'}</p>
                  {(t.actual_start || t.actual_end) && (
                    <p className="text-xs text-gray-400">
                      {t.actual_start ? `Started ${new Date(t.actual_start).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})}` : ''}
                      {t.actual_end   ? ` · Ended ${new Date(t.actual_end).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})}` : ''}
                    </p>
                  )}
                  {(t.boarded_count > 0 || t.dropped_count > 0) && (
                    <div className="flex gap-3 mt-1 text-[10px]">
                      {t.boarded_count > 0 && <span className="text-green-700">{t.boarded_count} boarded</span>}
                      {t.dropped_count > 0 && <span className="text-blue-700">{t.dropped_count} dropped</span>}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {t.status === 'scheduled' && (
                    <button onClick={() => updateStatus(t.id, 'ready')} className="text-xs px-2.5 py-1 rounded-lg border border-blue-200 text-blue-700 hover:bg-blue-50">Mark Ready</button>
                  )}
                  {t.status === 'started' && (
                    <button onClick={() => updateStatus(t.id, 'completed')} className="text-xs px-2.5 py-1 rounded-lg border border-green-200 text-green-700 hover:bg-green-50">Complete</button>
                  )}
                  {!['completed','cancelled'].includes(t.status) && (
                    <button onClick={() => { if (confirm('Cancel trip?')) updateStatus(t.id, 'cancelled'); }}
                      className="text-xs px-2.5 py-1 rounded-lg border border-red-100 text-red-500 hover:bg-red-50">Cancel</button>
                  )}
                  <button onClick={() => router.push(`/admin/transport/trips/${t.id}`)}
                    className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-gray-100">
                    <ChevronRight size={15} className="text-gray-400" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm px-4">
          <div className="bg-white rounded-2xl w-full max-w-sm shadow-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-gray-900">Create Trip</h2>
              <button onClick={() => setShowForm(false)}><X size={16} className="text-gray-400" /></button>
            </div>
            <div className="space-y-3">
              {[['Trip Date','trip_date','date'],['Scheduled Start','scheduled_start','datetime-local'],['Scheduled End','scheduled_end','datetime-local']].map(([l,k,t]) => (
                <div key={k as string}>
                  <label className="text-xs text-gray-500 block mb-1">{l}</label>
                  <input type={t as string} value={form[k as string] || ''} onChange={e => setForm((f: any) => ({ ...f, [k as string]: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm" />
                </div>
              ))}
              <div>
                <label className="text-xs text-gray-500 block mb-1">Trip Type</label>
                <select value={form.trip_type} onChange={e => setForm((f: any) => ({ ...f, trip_type: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white">
                  {['morning_pickup','afternoon_drop','custom'].map(v => <option key={v} value={v}>{v.replace(/_/g,' ')}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-500 block mb-1">Route</label>
                <select value={form.route_id || ''} onChange={e => setForm((f: any) => ({ ...f, route_id: e.target.value || null }))} className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white">
                  <option value="">None</option>
                  {routes.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-500 block mb-1">Vehicle</label>
                <select value={form.vehicle_id || ''} onChange={e => setForm((f: any) => ({ ...f, vehicle_id: e.target.value || null }))} className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white">
                  <option value="">None</option>
                  {vehicles.map(v => <option key={v.id} value={v.id}>{v.registration_number}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-500 block mb-1">Driver</label>
                <select value={form.driver_id || ''} onChange={e => setForm((f: any) => ({ ...f, driver_id: e.target.value || null }))} className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white">
                  <option value="">None</option>
                  {drivers.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={() => setShowForm(false)} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-600">Cancel</button>
              <button onClick={createTrip} disabled={saving} className="flex-1 py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50" style={{ background: '#1B4332' }}>
                {saving ? 'Creating...' : 'Create'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
