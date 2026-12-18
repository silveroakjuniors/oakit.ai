'use client';
import { useState, useEffect } from 'react';
import { apiGet, apiPost, apiPatch } from '@/lib/api';
import { getToken } from '@/lib/auth';
import { Plus, X, Loader2, AlertCircle } from 'lucide-react';

interface Vehicle {
  id: string; registration_number: string; vehicle_type: string; seating_capacity: number;
  ownership_type: string; make_model: string; vendor_id: string | null; vendor_name?: string;
  insurance_expiry: string; fitness_expiry: string; permit_expiry: string; pollution_expiry: string;
  is_active: boolean; enrolled_students: number;
}
interface Vendor { id: string; name: string; }

const TYPES = ['bus','mini_bus','van','traveller','car','other'];
const OWN   = ['school_owned','vendor_owned','hired'];

function daysLeft(d: string | null) {
  if (!d) return null;
  return Math.ceil((new Date(d).getTime() - Date.now()) / 86400000);
}
function expiryClass(d: string | null) {
  const days = daysLeft(d);
  if (days === null) return 'text-gray-400';
  if (days < 0)  return 'text-red-600 font-semibold';
  if (days < 30) return 'text-amber-600 font-semibold';
  return 'text-gray-600';
}

export default function VehiclesPage() {
  const token = getToken() || '';
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [vendors, setVendors]   = useState<Vendor[]>([]);
  const [loading, setLoading]   = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing]   = useState<Vehicle | null>(null);
  const [form, setForm]         = useState<any>({ vehicle_type: 'bus', seating_capacity: 20, ownership_type: 'vendor_owned' });
  const [saving, setSaving]     = useState(false);
  const [error, setError]       = useState('');

  useEffect(() => {
    Promise.all([
      apiGet<Vehicle[]>('/api/v1/admin/transport/vehicles', token),
      apiGet<Vendor[]>('/api/v1/admin/transport/vendors', token),
    ]).then(([v, vd]) => { setVehicles(v); setVendors(vd); }).catch(() => {}).finally(() => setLoading(false));
  }, [token]);

  async function save() {
    setSaving(true); setError('');
    try {
      if (editing) {
        const v = await apiPatch<Vehicle>(`/api/v1/admin/transport/vehicles/${editing.id}`, form, token);
        setVehicles(vs => vs.map(x => x.id === v.id ? v : x));
      } else {
        const v = await apiPost<Vehicle>('/api/v1/admin/transport/vehicles', form, token);
        setVehicles(vs => [v, ...vs]);
      }
      setShowForm(false); setEditing(null); setForm({ vehicle_type: 'bus', seating_capacity: 20, ownership_type: 'vendor_owned' });
    } catch (e: any) { setError(e.message); } finally { setSaving(false); }
  }

  function openEdit(v: Vehicle) {
    setEditing(v);
    setForm({ ...v });
    setShowForm(true);
  }

  if (loading) return <div className="flex justify-center py-16 text-gray-400 gap-2"><Loader2 size={16} className="animate-spin" /> Loading...</div>;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div><h1 className="text-xl font-bold text-gray-900">Vehicles</h1><p className="text-xs text-gray-400 mt-0.5">Manage your fleet</p></div>
        <button onClick={() => { setEditing(null); setForm({ vehicle_type: 'bus', seating_capacity: 20, ownership_type: 'vendor_owned' }); setShowForm(true); }}
          className="flex items-center gap-2 px-4 py-2 rounded-xl text-white text-sm font-semibold" style={{ background: '#1B4332' }}>
          <Plus size={15} /> Add Vehicle
        </button>
      </div>

      <div className="grid gap-3">
        {vehicles.length === 0 && <div className="text-center py-16 bg-white rounded-2xl border border-gray-100"><p className="text-sm text-gray-400">No vehicles yet. Add your first vehicle.</p></div>}
        {vehicles.map(v => (
          <div key={v.id} className={`bg-white rounded-2xl border p-5 ${v.is_active ? 'border-gray-100' : 'border-gray-200 opacity-60'}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-bold text-gray-900">{v.registration_number}</h3>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 capitalize">{v.vehicle_type.replace('_',' ')}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">{v.seating_capacity} seats</span>
                  {!v.is_active && <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-50 text-red-600">Inactive</span>}
                </div>
                {v.make_model && <p className="text-xs text-gray-500 mt-0.5">{v.make_model}</p>}
                {v.vendor_name && <p className="text-xs text-gray-400 mt-0.5">Vendor: {v.vendor_name}</p>}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-3">
                  {[['Insurance', v.insurance_expiry], ['Fitness', v.fitness_expiry], ['Permit', v.permit_expiry], ['Pollution', v.pollution_expiry]].map(([l, d]) => (
                    <div key={l} className="text-[10px]">
                      <span className="text-gray-400">{l}: </span>
                      <span className={expiryClass(d as string)}>
                        {d ? new Date(d as string).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' }) : '—'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex flex-col items-end gap-2 shrink-0">
                {v.enrolled_students > 0 && <span className="text-[10px] text-green-700 bg-green-50 px-2 py-0.5 rounded-full">{v.enrolled_students} enrolled</span>}
                <button onClick={() => openEdit(v)} className="text-xs text-gray-500 hover:text-gray-800 px-2 py-1 rounded-lg hover:bg-gray-100">Edit</button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Form modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm px-4">
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 bg-white px-5 pt-5 pb-3 border-b border-gray-100 flex items-center justify-between">
              <h2 className="text-base font-bold text-gray-900">{editing ? 'Edit Vehicle' : 'Add Vehicle'}</h2>
              <button onClick={() => setShowForm(false)}><X size={16} className="text-gray-400" /></button>
            </div>
            <div className="p-5 space-y-3">
              {error && <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-xs text-red-600"><AlertCircle size={13} />{error}</div>}
              {[
                { label: 'Registration Number *', key: 'registration_number', type: 'text', required: true },
                { label: 'Make / Model', key: 'make_model', type: 'text' },
                { label: 'Seating Capacity', key: 'seating_capacity', type: 'number' },
                { label: 'Insurance Expiry', key: 'insurance_expiry', type: 'date' },
                { label: 'Fitness Certificate Expiry', key: 'fitness_expiry', type: 'date' },
                { label: 'Permit Expiry', key: 'permit_expiry', type: 'date' },
                { label: 'Pollution Certificate Expiry', key: 'pollution_expiry', type: 'date' },
                { label: 'Last Service Date', key: 'last_service_date', type: 'date' },
                { label: 'Next Service Due', key: 'next_service_due', type: 'date' },
              ].map(f => (
                <div key={f.key}>
                  <label className="text-xs font-medium text-gray-600 block mb-1">{f.label}</label>
                  <input type={f.type} value={form[f.key] || ''} onChange={e => setForm((x: any) => ({ ...x, [f.key]: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-green-100" />
                </div>
              ))}
              {[
                { label: 'Vehicle Type', key: 'vehicle_type', opts: TYPES },
                { label: 'Ownership', key: 'ownership_type', opts: OWN },
              ].map(f => (
                <div key={f.key}>
                  <label className="text-xs font-medium text-gray-600 block mb-1">{f.label}</label>
                  <select value={form[f.key] || ''} onChange={e => setForm((x: any) => ({ ...x, [f.key]: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm bg-white">
                    {f.opts.map(o => <option key={o} value={o}>{o.replace(/_/g,' ')}</option>)}
                  </select>
                </div>
              ))}
              {vendors.length > 0 && (
                <div>
                  <label className="text-xs font-medium text-gray-600 block mb-1">Vendor</label>
                  <select value={form.vendor_id || ''} onChange={e => setForm((x: any) => ({ ...x, vendor_id: e.target.value || null }))}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm bg-white">
                    <option value="">None (school-owned)</option>
                    {vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                  </select>
                </div>
              )}
              {editing && (
                <div>
                  <label className="text-xs font-medium text-gray-600 block mb-1">Status</label>
                  <select value={form.is_active ? 'true' : 'false'} onChange={e => setForm((x: any) => ({ ...x, is_active: e.target.value === 'true' }))}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm bg-white">
                    <option value="true">Active</option>
                    <option value="false">Inactive</option>
                  </select>
                </div>
              )}
              <div className="flex gap-3 pt-2">
                <button onClick={() => setShowForm(false)} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-medium text-gray-600">Cancel</button>
                <button onClick={save} disabled={saving} className="flex-1 py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50" style={{ background: '#1B4332' }}>
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
