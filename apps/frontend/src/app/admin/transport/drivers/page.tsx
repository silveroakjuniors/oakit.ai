'use client';
import { useState, useEffect } from 'react';
import { apiGet, apiPost, apiPatch } from '@/lib/api';
import { getToken } from '@/lib/auth';
import { Plus, X, Loader2, AlertCircle, User } from 'lucide-react';

interface Driver {
  id: string; name: string; phone: string; email: string; vendor_id: string | null;
  vendor_name?: string; license_number: string; license_expiry: string;
  is_active: boolean; assigned_route?: string; login_mobile?: string;
}
interface Vendor { id: string; name: string; }

export default function DriversPage() {
  const token = getToken() || '';
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Driver | null>(null);
  const [form, setForm] = useState<any>({ create_login: true });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      apiGet<Driver[]>('/api/v1/admin/transport/drivers', token),
      apiGet<Vendor[]>('/api/v1/admin/transport/vendors', token),
    ]).then(([d, v]) => { setDrivers(d); setVendors(v); }).catch(() => {}).finally(() => setLoading(false));
  }, [token]);

  async function save() {
    setSaving(true); setError('');
    try {
      if (editing) {
        const d = await apiPatch<Driver>(`/api/v1/admin/transport/drivers/${editing.id}`, form, token);
        setDrivers(ds => ds.map(x => x.id === d.id ? d : x));
      } else {
        const d = await apiPost<Driver>('/api/v1/admin/transport/drivers', form, token);
        setDrivers(ds => [d, ...ds]);
      }
      setShowForm(false); setEditing(null); setForm({ create_login: true });
    } catch (e: any) { setError(e.message); } finally { setSaving(false); }
  }

  if (loading) return <div className="flex justify-center py-16 text-gray-400 gap-2"><Loader2 size={16} className="animate-spin" /> Loading...</div>;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div><h1 className="text-xl font-bold text-gray-900">Drivers</h1><p className="text-xs text-gray-400 mt-0.5">Manage drivers and their login accounts</p></div>
        <button onClick={() => { setEditing(null); setForm({ create_login: true }); setShowForm(true); }}
          className="flex items-center gap-2 px-4 py-2 rounded-xl text-white text-sm font-semibold" style={{ background: '#1B4332' }}>
          <Plus size={15} /> Add Driver
        </button>
      </div>

      <div className="grid gap-3">
        {drivers.length === 0 && <div className="text-center py-16 bg-white rounded-2xl border border-gray-100"><p className="text-sm text-gray-400">No drivers yet.</p></div>}
        {drivers.map(d => (
          <div key={d.id} className={`bg-white rounded-2xl border p-5 ${d.is_active ? 'border-gray-100' : 'opacity-60 border-gray-200'}`}>
            <div className="flex items-start justify-between">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-gray-100 flex items-center justify-center shrink-0">
                  <User size={18} className="text-gray-500" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-gray-900">{d.name}</h3>
                    {!d.is_active && <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-50 text-red-600">Inactive</span>}
                  </div>
                  {d.phone && <p className="text-xs text-gray-500 mt-0.5">{d.phone}{d.email ? ` · ${d.email}` : ''}</p>}
                  {d.vendor_name && <p className="text-xs text-gray-400">Vendor: {d.vendor_name}</p>}
                  {d.license_number && <p className="text-xs text-gray-400">License: {d.license_number}{d.license_expiry ? ` (expires ${new Date(d.license_expiry).toLocaleDateString('en-IN')})` : ''}</p>}
                  {d.assigned_route && <p className="text-xs text-green-700 mt-0.5">Assigned to: {d.assigned_route}</p>}
                  {d.login_mobile && <p className="text-[10px] text-blue-600 mt-0.5">Login: {d.login_mobile}</p>}
                </div>
              </div>
              <button onClick={() => { setEditing(d); setForm({ ...d, create_login: false }); setShowForm(true); }} className="text-xs text-gray-500 hover:text-gray-800 px-2 py-1 rounded-lg hover:bg-gray-100">Edit</button>
            </div>
          </div>
        ))}
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm px-4">
          <div className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 bg-white px-5 pt-5 pb-3 border-b border-gray-100 flex items-center justify-between">
              <h2 className="text-base font-bold text-gray-900">{editing ? 'Edit Driver' : 'Add Driver'}</h2>
              <button onClick={() => setShowForm(false)}><X size={16} className="text-gray-400" /></button>
            </div>
            <div className="p-5 space-y-3">
              {error && <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-xs text-red-600"><AlertCircle size={13} />{error}</div>}
              {[
                { label: 'Full Name *', key: 'name', type: 'text' },
                { label: 'Phone', key: 'phone', type: 'tel' },
                { label: 'Email', key: 'email', type: 'email' },
                { label: 'License Number', key: 'license_number', type: 'text' },
                { label: 'License Expiry', key: 'license_expiry', type: 'date' },
                { label: 'Years of Experience', key: 'experience_years', type: 'number' },
              ].map(f => (
                <div key={f.key}>
                  <label className="text-xs font-medium text-gray-600 block mb-1">{f.label}</label>
                  <input type={f.type} value={form[f.key] || ''} onChange={e => setForm((x: any) => ({ ...x, [f.key]: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none" />
                </div>
              ))}
              {vendors.length > 0 && (
                <div>
                  <label className="text-xs font-medium text-gray-600 block mb-1">Vendor</label>
                  <select value={form.vendor_id || ''} onChange={e => setForm((x: any) => ({ ...x, vendor_id: e.target.value || null }))}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm bg-white">
                    <option value="">None</option>
                    {vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                  </select>
                </div>
              )}
              {!editing && (
                <>
                  <div className="flex items-center gap-2 mt-1">
                    <input type="checkbox" id="cl" checked={!!form.create_login} onChange={e => setForm((x: any) => ({ ...x, create_login: e.target.checked }))} className="w-4 h-4 rounded" />
                    <label htmlFor="cl" className="text-xs font-medium text-gray-700">Create driver login account</label>
                  </div>
                  {form.create_login && (
                    <div>
                      <label className="text-xs font-medium text-gray-600 block mb-1">Login Mobile (10 digits)</label>
                      <input type="tel" value={form.login_mobile || ''} onChange={e => setForm((x: any) => ({ ...x, login_mobile: e.target.value.replace(/\D/g,'').slice(0,10) }))}
                        placeholder="Default password = mobile number"
                        className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none" />
                      <p className="text-[10px] text-gray-400 mt-1">Driver logs in at /transport/login with school code + this mobile + mobile as password</p>
                    </div>
                  )}
                </>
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
