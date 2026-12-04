'use client';
import { useState, useEffect } from 'react';
import { apiGet, apiPost } from '@/lib/api';
import { getToken } from '@/lib/auth';
import Link from 'next/link';

interface Vendor {
  id: string; name: string; company_name: string; email: string; mobile: string;
  category: string; is_active: boolean; invite_accepted_at: string | null; created_at: string;
  project_id?: string; project_name?: string; project_status?: string;
  unsigned_agreement?: Agreement | null; signed_agreement?: Agreement | null;
}
interface Agreement {
  id: string; file_name: string; uploaded_at: string; signed_at: string | null;
  signed_by_name: string | null; project_name?: string | null;
}

const CATEGORIES = [
  'uniform','furniture','stationery','technology','construction',
  'marketing','legal','accounting','training','food','transport','consultancy','other',
];

const CAT_COLOR: Record<string,string> = {
  uniform:'bg-blue-50 text-blue-700', furniture:'bg-amber-50 text-amber-700',
  technology:'bg-purple-50 text-purple-700', construction:'bg-orange-50 text-orange-700',
  marketing:'bg-pink-50 text-pink-700', legal:'bg-gray-100 text-gray-700',
  accounting:'bg-green-50 text-green-700', training:'bg-teal-50 text-teal-700',
  food:'bg-yellow-50 text-yellow-700', transport:'bg-indigo-50 text-indigo-700',
  stationery:'bg-cyan-50 text-cyan-700', consultancy:'bg-primary/10 text-primary',
  other:'bg-gray-100 text-gray-500',
};

export default function VendorsPage() {
  const token = getToken() || '';
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [showInvite, setShowInvite] = useState(false);
  const [form, setForm] = useState({ name:'', company_name:'', email:'', mobile:'', category:'other', notes:'' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');
  const [search, setSearch] = useState('');
  const [signingAg, setSigningAg] = useState<string | null>(null);
  const [signError, setSignError] = useState('');

  async function signAgreement(v: Vendor) {
    if (!v.unsigned_agreement) return;
    setSigningAg(v.unsigned_agreement.id); setSignError('');
    try {
      await apiPost(`/api/v1/franchise/vendors/${v.id}/agreements/${v.unsigned_agreement.id}/sign`, {}, token);
      setVendors(prev => prev.map(x => x.id === v.id
        ? { ...x, signed_agreement: { ...x.unsigned_agreement!, signed_at: new Date().toISOString(), signed_by_name: 'You' }, unsigned_agreement: null }
        : x));
    } catch (e: any) { setSignError(e?.message || 'Failed to sign'); }
    finally { setSigningAg(null); }
  }

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    try {
      const [vendors, projects] = await Promise.all([
        apiGet<Vendor[]>('/api/v1/franchise/vendors', token),
        apiGet<any[]>('/api/v1/franchise/projects', token),
      ]);
      const vList = Array.isArray(vendors) ? vendors : [];
      const pList = Array.isArray(projects) ? projects : [];
      // Attach project info to each vendor
      const enriched = vList.map(v => {
        const proj = pList.find((p: any) => p.franchise_vendor_id === v.id);
        return proj
          ? { ...v, project_id: proj.id, project_name: proj.name, project_status: proj.status }
          : v;
      });
      setVendors(enriched);

      // Attach agreement info (unsigned + latest signed) per vendor
      const withAgreements = await Promise.all(enriched.map(async v => {
        try {
          const ags = await apiGet<Agreement[]>(`/api/v1/franchise/vendors/${v.id}/agreements`, token);
          const list = Array.isArray(ags) ? ags : [];
          const unsigned = list.find(a => !a.signed_at) || null;
          const signed = list.find(a => a.signed_at) || null;
          return { ...v, unsigned_agreement: unsigned, signed_agreement: signed };
        } catch { return v; }
      }));
      setVendors(withAgreements);
    } catch {}
    finally { setLoading(false); }
  }

  async function invite() {
    if (!form.name.trim() || !form.company_name.trim() || !form.email.trim()) {
      setError('Name, company name and email are required');
      return;
    }
    setSaving(true); setError('');
    try {
      await apiPost('/api/v1/franchise/vendors', form, token);
      setResult(`Invite sent to ${form.email}`);
      setForm({ name:'', company_name:'', email:'', mobile:'', category:'other', notes:'' });
      await load();
    } catch (e: any) { setError(e?.message || 'Failed to invite'); }
    finally { setSaving(false); }
  }

  const filtered = vendors.filter(v =>
    v.company_name.toLowerCase().includes(search.toLowerCase()) ||
    v.name.toLowerCase().includes(search.toLowerCase()) ||
    v.email.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="p-6 max-w-5xl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Vendors</h1>
          <p className="text-sm text-gray-400 mt-0.5">Manage supplier and service provider relationships</p>
        </div>
        <button
          onClick={() => { setShowInvite(true); setError(''); setResult(''); }}
          className="px-4 py-2 rounded-xl text-white text-sm font-semibold hover:opacity-90"
          style={{ background: '#1B4332' }}
        >
          + Invite Vendor
        </button>
      </div>

      <div className="mb-4">
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search vendors..."
          className="w-64 px-3 py-2 rounded-xl border border-gray-200 text-sm outline-none focus:border-primary/40"
        />
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <div className="w-6 h-6 border-2 border-t-transparent rounded-full animate-spin" style={{ borderColor: '#1B4332', borderTopColor: 'transparent' }}/>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-2xl border border-gray-100">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 flex items-center justify-center mx-auto mb-3">
            <svg className="w-6 h-6 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"/>
            </svg>
          </div>
          <p className="text-sm font-semibold text-gray-700">No vendors yet</p>
          <p className="text-xs text-gray-400 mt-1">Invite your first vendor or service partner</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map(v => (
            <div key={v.id} className="bg-white border border-gray-100 rounded-2xl p-5 hover:border-primary/30 hover:shadow-sm transition-all">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <p className="text-sm font-bold text-gray-900">{v.company_name}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{v.name}</p>
                </div>
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold capitalize ${CAT_COLOR[v.category] || 'bg-gray-100 text-gray-500'}`}>
                  {v.category}
                </span>
              </div>
              <p className="text-xs text-gray-500 mb-1 truncate">{v.email}</p>
              {v.mobile && <p className="text-xs text-gray-400 mb-1">{v.mobile}</p>}

              {/* Linked project */}
              {v.project_id ? (
                <Link href={`/franchise-admin/projects/${v.project_id}`}
                  className="mt-2 flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-primary hover:bg-primary/5 transition-colors border border-primary/20">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/>
                  </svg>
                  <span className="flex-1 truncate">{v.project_name || 'View Project'}</span>
                  <svg className="w-3 h-3 opacity-60" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7"/>
                  </svg>
                </Link>
              ) : (
                <p className="mt-2 text-[10px] text-gray-300 italic">No project linked yet</p>
              )}

              {/* Agreement status */}
              {v.unsigned_agreement ? (
                <div className="mt-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-100">
                  <div className="flex items-center gap-2">
                    <svg className="w-3.5 h-3.5 text-amber-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
                    </svg>
                    <p className="flex-1 text-[10px] font-semibold text-amber-700 truncate">{v.unsigned_agreement.file_name}</p>
                  </div>
                  <button onClick={() => signAgreement(v)}
                    disabled={signingAg === v.unsigned_agreement.id}
                    className="mt-2 w-full py-1.5 rounded-lg text-white text-[10px] font-bold disabled:opacity-50"
                    style={{ background: '#1B4332' }}>
                    {signingAg === v.unsigned_agreement.id ? 'Signing...' : 'Sign Agreement'}
                  </button>
                  <p className="text-[9px] text-amber-600 mt-1">Awaiting franchisor signature</p>
                </div>
              ) : v.signed_agreement ? (
                <div className="mt-2 flex items-center gap-2 px-3 py-2 rounded-xl bg-green-50 border border-green-100">
                  <svg className="w-3.5 h-3.5 text-green-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/>
                  </svg>
                  <p className="flex-1 text-[10px] font-semibold text-green-700 truncate">{v.signed_agreement.file_name}</p>
                  <span className="text-[9px] text-green-600 font-semibold shrink-0">
                    Signed by {v.signed_agreement.signed_by_name || 'Franchisor'}
                  </span>
                </div>
              ) : null}
              {signError && <p className="mt-1 text-[10px] text-red-600">{signError}</p>}

              <div className="flex items-center justify-between mt-3 pt-3 border-t border-gray-50">
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                  v.invite_accepted_at
                    ? 'bg-green-50 text-green-700'
                    : 'bg-amber-50 text-amber-700'
                }`}>
                  {v.invite_accepted_at ? 'Active' : 'Invite Pending'}
                </span>
                <span className="text-[10px] text-gray-400">
                  {new Date(v.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' })}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Invite Vendor Modal */}
      {showInvite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <h2 className="text-base font-bold text-gray-900 mb-1">Invite Vendor</h2>
            <p className="text-xs text-gray-400 mb-4">An email invite will be sent to the vendor's email address.</p>
            {error && <p className="text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2 mb-3">{error}</p>}
            {result && <p className="text-xs text-green-700 bg-green-50 rounded-lg px-3 py-2 mb-3">{result}</p>}
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-gray-600">Contact Name *</label>
                <input className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm" placeholder="Full name" value={form.name} onChange={e => setForm(f => ({...f,name:e.target.value}))}/>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600">Company Name *</label>
                <input className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm" placeholder="Company / business name" value={form.company_name} onChange={e => setForm(f => ({...f,company_name:e.target.value}))}/>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600">Email *</label>
                <input type="email" className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm" placeholder="vendor@company.com" value={form.email} onChange={e => setForm(f => ({...f,email:e.target.value}))}/>
                <p className="text-[10px] text-gray-400 mt-0.5">Invite email will be sent here</p>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600">Mobile</label>
                <input className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm" placeholder="10-digit mobile" value={form.mobile} onChange={e => setForm(f => ({...f,mobile:e.target.value}))}/>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600">Category</label>
                <select className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm capitalize" value={form.category} onChange={e => setForm(f => ({...f,category:e.target.value}))}>
                  {CATEGORIES.map(c => <option key={c} value={c} className="capitalize">{c.charAt(0).toUpperCase() + c.slice(1)}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600">Notes</label>
                <textarea className="w-full mt-1 px-3 py-2 rounded-lg border border-gray-200 text-sm resize-none" rows={2} placeholder="Scope of work, contract details..." value={form.notes} onChange={e => setForm(f => ({...f,notes:e.target.value}))}/>
              </div>
            </div>
            <div className="flex gap-2 mt-5">
              <button onClick={() => { setShowInvite(false); setResult(''); setError(''); }} className="flex-1 py-2 rounded-xl border border-gray-200 text-sm text-gray-600">
                {result ? 'Close' : 'Cancel'}
              </button>
              {!result && (
                <button onClick={invite} disabled={saving} className="flex-1 py-2 rounded-xl text-white text-sm font-semibold disabled:opacity-50" style={{ background: '#E8960C' }}>
                  {saving ? 'Sending...' : 'Send Invite'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
