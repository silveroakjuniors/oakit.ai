'use client';
import { useState, useEffect } from 'react';
import { apiGet, apiPost, apiPatch, API_BASE } from '@/lib/api';
import { getToken } from '@/lib/auth';
import { Plus, X, Loader2, AlertCircle, Search } from 'lucide-react';

interface Enrolment {
  id: string; student_name: string; parent_contact: string; route_name: string;
  vehicle_reg: string; driver_name: string; pickup_stop_name: string; drop_stop_name: string;
  service_type: string; academic_year: string; start_date: string; status: string;
}
interface Student { id: string; name: string; parent_contact: string; father_name: string; }
interface Route  { id: string; name: string; stops: Stop[]; }
interface Stop   { id: string; stop_name: string; sequence_number: number; }
interface Vehicle { id: string; registration_number: string; }
interface Driver  { id: string; name: string; }

const STATUS_COLORS: Record<string, string> = {
  active: 'bg-green-50 text-green-700 border-green-200',
  suspended: 'bg-amber-50 text-amber-700 border-amber-200',
  withdrawn: 'bg-gray-100 text-gray-500 border-gray-200',
  pending: 'bg-blue-50 text-blue-700 border-blue-200',
};

export default function EnrolmentsPage() {
  const token = getToken() || '';
  const [enrolments, setEnrolments] = useState<Enrolment[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('active');
  const [showWizard, setShowWizard] = useState(false);

  // Wizard state
  const [students, setStudents] = useState<Student[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [search, setSearch] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [form, setForm] = useState<any>({ service_type: 'two_way', academic_year: new Date().getFullYear() + '-' + String(new Date().getFullYear() + 1).slice(-2) });
  const [stops, setStops] = useState<Stop[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    apiGet<Enrolment[]>(`/api/v1/admin/transport/enrolments?status=${filter}`, token)
      .then(setEnrolments).catch(() => {}).finally(() => setLoading(false));
  }, [token, filter]);

  async function openWizard() {
    setShowWizard(true);
    const [r, v, d] = await Promise.all([
      apiGet<Route[]>('/api/v1/admin/transport/routes', token).catch(() => []),
      apiGet<Vehicle[]>('/api/v1/admin/transport/vehicles', token).catch(() => []),
      apiGet<Driver[]>('/api/v1/admin/transport/drivers', token).catch(() => []),
    ]);
    setRoutes(r as Route[]); setVehicles(v as Vehicle[]); setDrivers(d as Driver[]);
  }

  async function searchStudents(q: string) {
    setSearch(q);
    if (q.length < 2) { setStudents([]); return; }
    const r = await apiGet<Student[]>(`/api/v1/admin/students?search=${encodeURIComponent(q)}`, token).catch(() => []);
    setStudents(r as Student[]);
  }

  async function loadRouteStops(routeId: string) {
    setForm((f: any) => ({ ...f, route_id: routeId, pickup_stop_id: '', drop_stop_id: '' }));
    const r = await apiGet<any>(`/api/v1/admin/transport/routes/${routeId}`, token).catch(() => null);
    if (r) setStops(r.stops || []);
  }

  async function enrol() {
    if (!selectedStudent) { setError('Select a student first'); return; }
    setSaving(true); setError('');
    try {
      const e = await apiPost<Enrolment>('/api/v1/admin/transport/enrolments', {
        ...form, student_id: selectedStudent.id,
        start_date: form.start_date || new Date().toISOString().split('T')[0],
      }, token);
      setEnrolments(xs => [e, ...xs]);
      setShowWizard(false); setSelectedStudent(null); setSearch('');
      setForm({ service_type: 'two_way', academic_year: new Date().getFullYear() + '-' + String(new Date().getFullYear() + 1).slice(-2) });
    } catch (e: any) { setError(e.message); } finally { setSaving(false); }
  }

  async function updateStatus(id: string, status: string) {
    await apiPatch(`/api/v1/admin/transport/enrolments/${id}`, { status }, token).catch(() => {});
    setEnrolments(xs => xs.map(x => x.id === id ? { ...x, status } : x));
  }

  if (loading) return <div className="flex justify-center py-16 text-gray-400 gap-2"><Loader2 size={16} className="animate-spin" /> Loading...</div>;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div><h1 className="text-xl font-bold text-gray-900">Transport Enrolments</h1><p className="text-xs text-gray-400 mt-0.5">Students enrolled in school transport</p></div>
        <button onClick={openWizard} className="flex items-center gap-2 px-4 py-2 rounded-xl text-white text-sm font-semibold" style={{ background: '#1B4332' }}>
          <Plus size={15} /> Enrol Student
        </button>
      </div>

      <div className="flex gap-1.5 flex-wrap">
        {['active','suspended','withdrawn','pending'].map(s => (
          <button key={s} onClick={() => setFilter(s)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${filter === s ? 'text-white' : 'bg-white border border-gray-200 text-gray-500 hover:bg-gray-50'}`}
            style={filter === s ? { background: '#1B4332' } : {}}>
            {s}
          </button>
        ))}
      </div>

      {enrolments.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-2xl border border-gray-100"><p className="text-sm text-gray-400">No {filter} enrolments.</p></div>
      ) : (
        <div className="space-y-3">
          {enrolments.map(e => (
            <div key={e.id} className="bg-white rounded-2xl border border-gray-100 p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-gray-900">{e.student_name}</h3>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full border ${STATUS_COLORS[e.status] || ''}`}>{e.status}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">{e.service_type?.replace(/_/g,' ')}</span>
                  </div>
                  {e.parent_contact && <p className="text-xs text-gray-400 mt-0.5">{e.parent_contact}</p>}
                  <div className="grid grid-cols-2 gap-x-6 gap-y-0.5 mt-2 text-xs text-gray-600">
                    {e.route_name  && <p><span className="text-gray-400">Route:</span> {e.route_name}</p>}
                    {e.vehicle_reg && <p><span className="text-gray-400">Vehicle:</span> {e.vehicle_reg}</p>}
                    {e.driver_name && <p><span className="text-gray-400">Driver:</span> {e.driver_name}</p>}
                    {e.academic_year && <p><span className="text-gray-400">Year:</span> {e.academic_year}</p>}
                    {e.pickup_stop_name && <p><span className="text-gray-400">Pickup:</span> {e.pickup_stop_name}</p>}
                    {e.drop_stop_name   && <p><span className="text-gray-400">Drop:</span> {e.drop_stop_name}</p>}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5 shrink-0">
                  {e.status === 'active' && (
                    <button onClick={() => updateStatus(e.id, 'suspended')} className="text-[10px] px-2.5 py-1 rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50">Suspend</button>
                  )}
                  {e.status === 'suspended' && (
                    <button onClick={() => updateStatus(e.id, 'active')} className="text-[10px] px-2.5 py-1 rounded-lg border border-green-200 text-green-700 hover:bg-green-50">Reactivate</button>
                  )}
                  {(e.status === 'active' || e.status === 'suspended') && (
                    <button onClick={() => { if (confirm('Withdraw this transport assignment?')) updateStatus(e.id, 'withdrawn'); }}
                      className="text-[10px] px-2.5 py-1 rounded-lg border border-red-100 text-red-500 hover:bg-red-50">Withdraw</button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Enrolment wizard modal */}
      {showWizard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm px-4">
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 bg-white px-5 pt-5 pb-3 border-b border-gray-100 flex items-center justify-between">
              <h2 className="text-base font-bold text-gray-900">Enrol Student in Transport</h2>
              <button onClick={() => setShowWizard(false)}><X size={16} className="text-gray-400" /></button>
            </div>
            <div className="p-5 space-y-4">
              {error && <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-xs text-red-600"><AlertCircle size={13} />{error}</div>}

              {/* Student search */}
              <div>
                <label className="text-xs font-bold text-gray-700 block mb-1.5">1. Select Student</label>
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input type="text" value={search} onChange={e => searchStudents(e.target.value)}
                    placeholder="Search by name or mobile..."
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-gray-200 text-sm" />
                </div>
                {students.length > 0 && !selectedStudent && (
                  <div className="mt-1 border border-gray-200 rounded-xl overflow-hidden shadow-sm">
                    {students.map(s => (
                      <button key={s.id} onClick={() => { setSelectedStudent(s); setSearch(s.name); setStudents([]); }}
                        className="w-full px-4 py-2.5 text-left hover:bg-gray-50 border-b border-gray-100 last:border-0">
                        <p className="text-sm font-medium text-gray-800">{s.name}</p>
                        <p className="text-xs text-gray-400">{s.father_name || ''}{s.parent_contact ? ` · ${s.parent_contact}` : ''}</p>
                      </button>
                    ))}
                  </div>
                )}
                {selectedStudent && (
                  <div className="mt-2 flex items-center gap-2 bg-green-50 border border-green-200 rounded-xl px-3 py-2">
                    <p className="text-xs font-semibold text-green-800 flex-1">{selectedStudent.name} · {selectedStudent.parent_contact}</p>
                    <button onClick={() => { setSelectedStudent(null); setSearch(''); }} className="text-green-500 hover:text-green-700"><X size={13} /></button>
                  </div>
                )}
              </div>

              {/* Transport details */}
              <div>
                <label className="text-xs font-bold text-gray-700 block mb-2">2. Transport Details</label>
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-gray-500 block mb-1">Academic Year</label>
                      <input type="text" value={form.academic_year} onChange={e => setForm((f: any) => ({ ...f, academic_year: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm" placeholder="2025-26" />
                    </div>
                    <div>
                      <label className="text-xs text-gray-500 block mb-1">Start Date</label>
                      <input type="date" value={form.start_date || ''} onChange={e => setForm((f: any) => ({ ...f, start_date: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm" />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 block mb-1">Service Type</label>
                    <select value={form.service_type} onChange={e => setForm((f: any) => ({ ...f, service_type: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white">
                      {['two_way','one_way_pickup','one_way_drop'].map(v => <option key={v} value={v}>{v.replace(/_/g,' ')}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 block mb-1">Route</label>
                    <select value={form.route_id || ''} onChange={e => { if (e.target.value) loadRouteStops(e.target.value); else setStops([]); }}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white">
                      <option value="">Select route...</option>
                      {routes.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                    </select>
                  </div>
                  {stops.length > 0 && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs text-gray-500 block mb-1">Pickup Stop</label>
                        <select value={form.pickup_stop_id || ''} onChange={e => setForm((f: any) => ({ ...f, pickup_stop_id: e.target.value || null }))}
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white">
                          <option value="">None</option>
                          {stops.sort((a,b) => a.sequence_number - b.sequence_number).map(s => <option key={s.id} value={s.id}>{s.sequence_number}. {s.stop_name}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="text-xs text-gray-500 block mb-1">Drop Stop</label>
                        <select value={form.drop_stop_id || ''} onChange={e => setForm((f: any) => ({ ...f, drop_stop_id: e.target.value || null }))}
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white">
                          <option value="">None</option>
                          {stops.sort((a,b) => a.sequence_number - b.sequence_number).map(s => <option key={s.id} value={s.id}>{s.sequence_number}. {s.stop_name}</option>)}
                        </select>
                      </div>
                    </div>
                  )}
                  <div>
                    <label className="text-xs text-gray-500 block mb-1">Vehicle (optional)</label>
                    <select value={form.vehicle_id || ''} onChange={e => setForm((f: any) => ({ ...f, vehicle_id: e.target.value || null }))}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white">
                      <option value="">From route</option>
                      {vehicles.map(v => <option key={v.id} value={v.id}>{v.registration_number}</option>)}
                    </select>
                  </div>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button onClick={() => setShowWizard(false)} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-medium text-gray-600">Cancel</button>
                <button onClick={enrol} disabled={saving || !selectedStudent}
                  className="flex-1 py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50" style={{ background: '#1B4332' }}>
                  {saving ? 'Enrolling...' : 'Confirm Enrolment'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
