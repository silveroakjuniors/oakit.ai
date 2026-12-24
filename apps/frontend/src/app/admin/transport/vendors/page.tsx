'use client';
import { useState, useEffect } from 'react';
import { apiGet, apiPost, apiPatch } from '@/lib/api';
import { getToken } from '@/lib/auth';
import { Plus, X, Loader2, AlertCircle } from 'lucide-react';

interface Vendor {
  id: string; name: string; contact_person: string; phone: string; email: string;
  vendor_type: string; contract_start: string; contract_end: string;
  is_active: boolean; vehicle_count: number; driver_count: number;
}

const TYPES = ['school_owned','individual','operator','fleet_company'];

export default function VendorsPage() {
  const token = getToken() || '';
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Vendor | null>(null);
  const [form, setForm] = useState<any>({ vendor_type: 'operator' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiGet<Vendor[]>('/api/v1/admin/transport/vendors', token).then(setVendors).catch(() => {}).finally(() => setLoading(false));
  }, [token]);

  async function save() {
    setSaving(true); setError('');
    try {
      if (form.phone && form.phone.replace(/\D/g,'').length !== 10) {
        setError('Phone number must be exactly 10 digits'); setSaving(false); return;
      }
      const payload = { ...form, phone: form.phone ? form.phone.replace(/\D/g,'') : null };
      if (editing) {
        const v = await apiPatch<Vendor>(`/api/v1/admin/transport/vendors/${editing.id}`, payload, token);
        setVendors(vs => vs.map(x => x.id === v.id ? v : x));
      } else {
        const v = await apiPost<Vendor>('/api/v1/admin/transport/vendors', payload, token);
        setVendors(vs => [v, ...vs]);
      }
      setShowForm(false); setEditing(null); setForm({ vendor_type: 'operator' });
    } catch (e: any) { setError(e.message); } finally { setSaving(false); }
  }

  if (loading) return <div className="flex justify-center py-16 text-gray-400 gap-2"><Loader2 size={16} className="animate-spin" /> Loading...</div>;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div><h1 className="text-xl font-bold text-gray-900">Transport Vendors</h1><p className="text-xs text-gray-400 mt-0.5">Bus operators and fleet owners</p></div>
        <button onClick={() => { setEditing(null); setForm({ vendor_type: 'operator' }); setShowForm(true); }}
          className="flex items-center gap-2 px-4 py-2 rounded-xl text-white text-sm font-semibold" style={{ background: '#1B4332' }}>
          <Plus size={15} /> Add Vendor
        </button>
      </div>

      <div className="grid gap-3">
        {vendors.length === 0 && <div className="text-center py-16 bg-white rounded-2xl border border-gray-100"><p className="text-sm text-gray-400">No vendors yet.</p></div>}
        {vendors.map(v => (
          <div key={v.id} className={`bg-white rounded-2xl border p-5 ${v.is_active ? 'border-gray-100' : 'opacity-60 border-gray-200'}`}>
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-bold text-gray-900">{v.name}</h3>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-green-50 text-green-700 capitalize">{v.vendor_type.replace(/_/g,' ')}</span>
                  {!v.is_active && <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-50 text-red-600">Inactive</span>}
                </div>
                {v.contact_person && <p className="text-xs text-gray-500 mt-1">{v.contact_person}{v.phone ? ` · ${v.phone}` : ''}</p>}
                {v.email && <p className="text-xs text-gray-400">{v.email}</p>}
                <div className="flex gap-3 mt-2">
                  {v.vehicle_count > 0 && <span className="text-[10px] text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full">{v.vehicle_count} vehicles</span>}
                  {v.driver_count > 0  && <span className="text-[10px] text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full">{v.driver_count} drivers</span>}
                </div>
              </div>
              <button onClick={() => { setEditing(v); setForm({ ...v }); setShowForm(true); }} className="text-xs text-gray-500 hover:text-gray-800 px-2 py-1 rounded-lg hover:bg-gray-100">Edit</button>
            </div>
          </div>
        ))}
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm px-4">
          <div className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 bg-white px-5 pt-5 pb-3 border-b border-gray-100 flex items-center justify-between">
              <h2 className="text-base font-bold text-gray-900">{editing ? 'Edit Vendor' : 'Add Vendor'}</h2>
              <button onClick={() => setShowForm(false)}><X size={16} className="text-gray-400" /></button>
            </div>
            <div className="p-5 space-y-3">
              {error && <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-xs text-red-600"><AlertCircle size={13} />{error}</div>}
              {[
                { label: 'Business Name *', key: 'name', type: 'text' },
                { label: 'Contact Person', key: 'contact_person', type: 'text' },
                { label: 'Phone', key: 'phone', type: 'tel' },
                { label: 'Email', key: 'email', type: 'email' },
                { label: 'Address', key: 'address', type: 'text' },
                { label: 'GST Number', key: 'gst_number', type: 'text' },
                { label: 'Contract Start', key: 'contract_start', type: 'date' },
                { label: 'Contract End', key: 'contract_end', type: 'date' },
              ].map(f => (
                <div key={f.key}>
                  <label className="text-xs font-medium text-gray-600 block mb-1">{f.label}</label>
                  <input type={f.type} value={form[f.key] || ''} onChange={e => setForm((x: any) => ({ ...x, [f.key]: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none" />
                </div>
              ))}
              <div>
                <label className="text-xs font-medium text-gray-600 block mb-1">Vendor Type</label>
                <select value={form.vendor_type || 'operator'} onChange={e => setForm((x: any) => ({ ...x, vendor_type: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm bg-white">
                  {TYPES.map(t => <option key={t} value={t}>{t.replace(/_/g,' ')}</option>)}
                </select>
              </div>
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
