'use client';
import { useState, useEffect } from 'react';
import { apiGet, apiPost, apiPatch } from '@/lib/api';
import { getToken } from '@/lib/auth';
import { Plus, X, Loader2, AlertCircle, ChevronDown, ChevronUp, Trash2 } from 'lucide-react';

interface Stop { id: string; stop_name: string; latitude: number | null; longitude: number | null; address: string; sequence_number: number; scheduled_pickup_time: string; scheduled_drop_time: string; instructions: string; student_count: number; }
interface Route { id: string; name: string; vehicle_id: string | null; driver_id: string | null; direction: string; operating_days: number[]; morning_start_time: string; afternoon_start_time: string; is_active: boolean; vehicle_reg?: string; driver_name?: string; stop_count: number; enrolled_count: number; stops?: Stop[]; }
interface Vehicle { id: string; registration_number: string; }
interface Driver  { id: string; name: string; }

const DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

export default function RoutesPage() {
  const token = getToken() || '';
  const [routes, setRoutes]   = useState<Route[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers]   = useState<Driver[]>([]);
  const [loading, setLoading]   = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing]   = useState<Route | null>(null);
  const [form, setForm]         = useState<any>({ direction: 'both', operating_days: [1,2,3,4,5] });
  const [saving, setSaving]     = useState(false);
  const [error, setError]       = useState('');
  const [showStopForm, setShowStopForm] = useState<string | null>(null);
  const [stopForm, setStopForm] = useState<any>({ sequence_number: 1 });
  const [savingStop, setSavingStop] = useState(false);

  useEffect(() => {
    Promise.all([
      apiGet<Route[]>('/api/v1/admin/transport/routes', token),
      apiGet<Vehicle[]>('/api/v1/admin/transport/vehicles', token),
      apiGet<Driver[]>('/api/v1/admin/transport/drivers', token),
    ]).then(([r, v, d]) => { setRoutes(r); setVehicles(v); setDrivers(d); }).catch(() => {}).finally(() => setLoading(false));
  }, [token]);

  async function expandRoute(id: string) {
    if (expanded === id) { setExpanded(null); return; }
    const r = await apiGet<Route>(`/api/v1/admin/transport/routes/${id}`, token).catch(() => null);
    if (r) setRoutes(rs => rs.map(x => x.id === id ? { ...x, stops: (r as any).stops } : x));
    setExpanded(id);
  }

  async function saveRoute() {
    setSaving(true); setError('');
    try {
      if (editing) {
        const r = await apiPatch<Route>(`/api/v1/admin/transport/routes/${editing.id}`, form, token);
        setRoutes(rs => rs.map(x => x.id === r.id ? { ...x, ...r } : x));
      } else {
        const r = await apiPost<Route>('/api/v1/admin/transport/routes', form, token);
        setRoutes(rs => [r, ...rs]);
      }
      setShowForm(false); setEditing(null); setForm({ direction: 'both', operating_days: [1,2,3,4,5] });
    } catch (e: any) { setError(e.message); } finally { setSaving(false); }
  }

  async function saveStop(routeId: string) {
    setSavingStop(true);
    try {
      const s = await apiPost<Stop>(`/api/v1/admin/transport/routes/${routeId}/stops`, stopForm, token);
      setRoutes(rs => rs.map(x => x.id === routeId ? { ...x, stops: [...(x.stops || []), s], stop_count: (x.stop_count||0)+1 } : x));
      setShowStopForm(null); setStopForm({ sequence_number: 1 });
    } catch (e: any) { alert(e.message); } finally { setSavingStop(false); }
  }

  async function deleteStop(routeId: string, stopId: string) {
    if (!confirm('Delete this stop?')) return;
    await fetch(`/api/v1/admin/transport/routes/${routeId}/stops/${stopId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    setRoutes(rs => rs.map(x => x.id === routeId ? { ...x, stops: (x.stops || []).filter(s => s.id !== stopId) } : x));
  }

  function toggleDay(day: number) {
    const days: number[] = form.operating_days || [];
    setForm((f: any) => ({ ...f, operating_days: days.includes(day) ? days.filter((d: number) => d !== day) : [...days, day].sort() }));
  }

  if (loading) return <div className="flex justify-center py-16 text-gray-400 gap-2"><Loader2 size={16} className="animate-spin" /> Loading...</div>;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div><h1 className="text-xl font-bold text-gray-900">Routes & Stops</h1><p className="text-xs text-gray-400 mt-0.5">Configure routes and their stops</p></div>
        <button onClick={() => { setEditing(null); setForm({ direction: 'both', operating_days: [1,2,3,4,5] }); setShowForm(true); }}
          className="flex items-center gap-2 px-4 py-2 rounded-xl text-white text-sm font-semibold" style={{ background: '#1B4332' }}>
          <Plus size={15} /> Add Route
        </button>
      </div>

      <div className="space-y-3">
        {routes.length === 0 && <div className="text-center py-16 bg-white rounded-2xl border border-gray-100"><p className="text-sm text-gray-400">No routes yet. Create your first route.</p></div>}
        {routes.map(rt => (
          <div key={rt.id} className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
            <button onClick={() => expandRoute(rt.id)} className="w-full px-5 py-4 flex items-center justify-between text-left">
              <div className="flex items-start gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-gray-900">{rt.name}</h3>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-green-50 text-green-700 capitalize">{rt.direction}</span>
                    {!rt.is_active && <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-50 text-red-600">Inactive</span>}
                  </div>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {rt.vehicle_reg || 'No vehicle'} · {rt.driver_name || 'No driver'} · {rt.stop_count} stops · {rt.enrolled_count} students
                  </p>
                  <div className="flex gap-1 mt-1.5">
                    {DAYS.map((d, i) => (
                      <span key={d} className={`text-[9px] px-1.5 py-0.5 rounded font-semibold ${(rt.operating_days || []).includes(i) ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-400'}`}>{d}</span>
                    ))}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={e => { e.stopPropagation(); setEditing(rt); setForm({ ...rt }); setShowForm(true); }} className="text-xs text-gray-500 hover:text-gray-800 px-2 py-1 rounded-lg hover:bg-gray-100">Edit</button>
                {expanded === rt.id ? <ChevronUp size={16} className="text-gray-400" /> : <ChevronDown size={16} className="text-gray-400" />}
              </div>
            </button>

            {expanded === rt.id && (
              <div className="border-t border-gray-100 px-5 pb-5">
                <div className="flex items-center justify-between mt-4 mb-3">
                  <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wide">Stops</h4>
                  <button onClick={() => { setShowStopForm(rt.id); setStopForm({ sequence_number: (rt.stops?.length || 0) + 1 }); }}
                    className="flex items-center gap-1 text-xs text-green-700 hover:text-green-800 font-semibold">
                    <Plus size={12} /> Add Stop
                  </button>
                </div>
                {(!rt.stops || rt.stops.length === 0) && <p className="text-xs text-gray-400">No stops yet. Add the first stop.</p>}
                <div className="space-y-2">
                  {(rt.stops || []).sort((a, b) => a.sequence_number - b.sequence_number).map(s => (
                    <div key={s.id} className="flex items-center gap-3 p-3 rounded-xl bg-gray-50 border border-gray-100">
                      <span className="w-6 h-6 rounded-full bg-green-100 text-green-700 text-[10px] font-bold flex items-center justify-center shrink-0">{s.sequence_number}</span>
                      <div className="flex-1">
                        <p className="text-xs font-semibold text-gray-800">{s.stop_name}</p>
                        {s.address && <p className="text-[10px] text-gray-400 truncate">{s.address}</p>}
                        <div className="flex gap-3 mt-0.5 text-[10px] text-gray-400">
                          {s.scheduled_pickup_time && <span>Pickup: {s.scheduled_pickup_time}</span>}
                          {s.scheduled_drop_time  && <span>Drop: {s.scheduled_drop_time}</span>}
                          {s.student_count > 0 && <span className="text-green-700">{s.student_count} students</span>}
                        </div>
                      </div>
                      <button onClick={() => deleteStop(rt.id, s.id)} className="text-gray-300 hover:text-red-500 transition-colors"><Trash2 size={13} /></button>
                    </div>
                  ))}
                </div>

                {/* Add stop inline */}
                {showStopForm === rt.id && (
                  <div className="mt-4 p-4 rounded-xl border border-green-200 bg-green-50 space-y-2">
                    <h5 className="text-xs font-bold text-green-800">New Stop</h5>
                    {[
                      { label: 'Stop Name *', key: 'stop_name', type: 'text' },
                      { label: 'Sequence #', key: 'sequence_number', type: 'number' },
                      { label: 'Address', key: 'address', type: 'text' },
                      { label: 'Latitude', key: 'latitude', type: 'number' },
                      { label: 'Longitude', key: 'longitude', type: 'number' },
                      { label: 'Pickup Time', key: 'scheduled_pickup_time', type: 'time' },
                      { label: 'Drop Time', key: 'scheduled_drop_time', type: 'time' },
                      { label: 'Instructions', key: 'instructions', type: 'text' },
                    ].map(f => (
                      <div key={f.key} className="grid grid-cols-3 items-center gap-2">
                        <label className="text-[10px] font-medium text-gray-600 col-span-1">{f.label}</label>
                        <input type={f.type} value={stopForm[f.key] || ''} onChange={e => setStopForm((x: any) => ({ ...x, [f.key]: e.target.value }))}
                          className="col-span-2 px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs" />
                      </div>
                    ))}
                    <div className="flex gap-2 pt-1">
                      <button onClick={() => setShowStopForm(null)} className="flex-1 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-600">Cancel</button>
                      <button onClick={() => saveStop(rt.id)} disabled={savingStop} className="flex-1 py-1.5 rounded-lg text-white text-xs font-semibold disabled:opacity-50" style={{ background: '#1B4332' }}>
                        {savingStop ? 'Saving...' : 'Add Stop'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Route form modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm px-4">
          <div className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 bg-white px-5 pt-5 pb-3 border-b border-gray-100 flex items-center justify-between">
              <h2 className="text-base font-bold text-gray-900">{editing ? 'Edit Route' : 'Add Route'}</h2>
              <button onClick={() => setShowForm(false)}><X size={16} className="text-gray-400" /></button>
            </div>
            <div className="p-5 space-y-3">
              {error && <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-xs text-red-600"><AlertCircle size={13} />{error}</div>}
              <div>
                <label className="text-xs font-medium text-gray-600 block mb-1">Route Name *</label>
                <input type="text" value={form.name || ''} onChange={e => setForm((f: any) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm" />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600 block mb-2">Operating Days</label>
                <div className="flex gap-1.5 flex-wrap">
                  {DAYS.map((d, i) => (
                    <button key={d} type="button" onClick={() => toggleDay(i)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${(form.operating_days || []).includes(i) ? 'text-white' : 'bg-gray-100 text-gray-500'}`}
                      style={(form.operating_days || []).includes(i) ? { background: '#1B4332' } : {}}>
                      {d}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {[['Morning Start', 'morning_start_time'],['Afternoon Start','afternoon_start_time'],['From','start_location'],['To','end_location']].map(([l,k]) => (
                  <div key={k}>
                    <label className="text-xs font-medium text-gray-600 block mb-1">{l}</label>
                    <input type={k.includes('time') ? 'time' : 'text'} value={form[k] || ''}
                      onChange={e => setForm((f: any) => ({ ...f, [k]: e.target.value }))}
                      className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm" />
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-green-100 bg-green-50/50 p-3 space-y-2">
                <p className="text-[10px] text-gray-600">
                  Route endpoint coordinates power the destination pin parents see on the live tracking map.
                  Enter the school coordinates as the <strong>To</strong> point for pickup routes.
                </p>
                <div className="grid grid-cols-2 gap-3">
                  {[['From Latitude', 'start_latitude'],['From Longitude','start_longitude'],
                    ['To (School) Latitude', 'end_latitude'],['To (School) Longitude','end_longitude']].map(([l,k]) => (
                    <div key={k}>
                      <label className="text-[10px] font-medium text-gray-600 block mb-1">{l}</label>
                      <input type="number" step="any" value={form[k] ?? ''} onChange={e => setForm((f: any) => ({ ...f, [k]: e.target.value === '' ? null : e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm" />
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600 block mb-1">Direction</label>
                <select value={form.direction || 'both'} onChange={e => setForm((f: any) => ({ ...f, direction: e.target.value }))} className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm bg-white">
                  {['pickup','drop','both'].map(v => <option key={v} value={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600 block mb-1">Vehicle</label>
                <select value={form.vehicle_id || ''} onChange={e => setForm((f: any) => ({ ...f, vehicle_id: e.target.value || null }))} className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm bg-white">
                  <option value="">None</option>
                  {vehicles.map(v => <option key={v.id} value={v.id}>{v.registration_number}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600 block mb-1">Driver</label>
                <select value={form.driver_id || ''} onChange={e => setForm((f: any) => ({ ...f, driver_id: e.target.value || null }))} className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm bg-white">
                  <option value="">None</option>
                  {drivers.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
              <div className="flex gap-3 pt-2">
                <button onClick={() => setShowForm(false)} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-medium text-gray-600">Cancel</button>
                <button onClick={saveRoute} disabled={saving} className="flex-1 py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50" style={{ background: '#1B4332' }}>
                  {saving ? 'Saving...' : 'Save Route'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
