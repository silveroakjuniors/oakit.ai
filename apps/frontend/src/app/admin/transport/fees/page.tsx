'use client';
/**
 * Transport fee management.
 * Plans: admin-set custom amounts, monthly / quarterly / yearly, optional per
 * route override. Full-period billing — no pro-rata for mid-period joins.
 * Payments + receipts run through the financial module (cash receipt immediate;
 * UPI/online/bank receipts released after reconciliation), then the charge is
 * marked paid here. One concession per charge.
 */
import { useState, useEffect } from 'react';
import { apiGet, apiPost, apiPatch, API_BASE } from '@/lib/api';
import { getToken } from '@/lib/auth';
import { Plus, X, Loader2, AlertCircle, BadgeIndianRupee, Receipt, Percent } from 'lucide-react';

interface Plan {
  id: string; name: string; frequency: 'monthly' | 'quarterly' | 'yearly';
  amount: number | string; route_id: string | null; route_name: string | null;
  is_active: boolean; charge_count?: number;
}
interface Charge {
  id: string; student_name: string; class_name: string | null; route_name: string | null;
  vehicle_reg: string | null; service_type: string | null; plan_name: string; frequency: string;
  period_start: string; period_end: string; amount: number | string;
  concession_amount: number | string; concession_reason: string | null;
  paid_amount: number | string; status: string; student_id: string; fee_head_id: string;
}
interface Route { id: string; name: string; vehicle_reg?: string }

const FREQUENCIES = ['monthly', 'quarterly', 'yearly'] as const;
const inr = (v: any) => `\u20B9${Number(v || 0).toLocaleString('en-IN')}`;

export default function TransportFeesPage() {
  const token = getToken() || '';
  const [plans, setPlans] = useState<Plan[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [charges, setCharges] = useState<Charge[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showPlanForm, setShowPlanForm] = useState(false);
  const [planForm, setPlanForm] = useState<any>({ frequency: 'monthly', route_id: '' });
  const [savingPlan, setSavingPlan] = useState(false);
  const [genFrequency, setGenFrequency] = useState<string>('monthly');
  const [genStart, setGenStart] = useState<string>(new Date().toISOString().slice(0, 10));
  const [generating, setGenerating] = useState(false);
  const [genMsg, setGenMsg] = useState('');
  const [payFor, setPayFor] = useState<Charge | null>(null);
  const [payForm, setPayForm] = useState<any>({ payment_mode: 'cash', payment_date: new Date().toISOString().slice(0, 10), amount: '', reference_number: '' });
  const [paying, setPaying] = useState(false);
  const [concFor, setConcFor] = useState<Charge | null>(null);
  const [concForm, setConcForm] = useState<any>({ concession_amount: '', reason: '' });
  const [savingConc, setSavingConc] = useState(false);

  async function refresh() {
    const [p, c, r] = await Promise.all([
      apiGet<Plan[]>('/api/v1/admin/transport/fees/plans', token).catch(() => []),
      apiGet<Charge[]>('/api/v1/admin/transport/fees', token).catch(() => []),
      apiGet<Route[]>('/api/v1/admin/transport/routes', token).catch(() => []),
    ]);
    setPlans(p as Plan[]); setCharges(c as Charge[]); setRoutes(r as Route[]);
    setLoading(false);
  }
  useEffect(() => { refresh(); }, [token]);

  async function savePlan() {
    setSavingPlan(true); setError('');
    try {
      const body = { ...planForm, amount: Number(planForm.amount), route_id: planForm.route_id || null };
      const r = await apiPost<Plan>('/api/v1/admin/transport/fees/plans', body, token);
      setPlans(ps => [r, ...ps]);
      setShowPlanForm(false); setPlanForm({ frequency: 'monthly', route_id: '' });
      await refresh();
    } catch (e: any) { setError(e.message); } finally { setSavingPlan(false); }
  }

  async function togglePlan(p: Plan) {
    await apiPatch(`/api/v1/admin/transport/fees/plans/${p.id}`, { is_active: !p.is_active }, token).catch(() => {});
    refresh();
  }

  async function generate() {
    setGenerating(true); setGenMsg('');
    try {
      const r = await apiPost<any>('/api/v1/admin/transport/fees/generate',
        { frequency: genFrequency, period_start: genStart }, token);
      setGenMsg(`Generated ${r.created} charge(s), skipped ${r.skipped}. Period ${r.period_start} to ${r.period_end}.`);
      refresh();
    } catch (e: any) { setGenMsg(e.message); } finally { setGenerating(false); }
  }

  async function recordPayment() {
    if (!payFor) return;
    setPaying(true); setError('');
    try {
      const res = await fetch(`${API_BASE}/api/v1/financial/payments`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          student_id: payFor.student_id,
          fee_head_id: payFor.fee_head_id,
          amount: Number(payForm.amount),
          payment_mode: payForm.payment_mode,
          payment_date: payForm.payment_date,
          reference_number: payForm.reference_number || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Payment failed');
      await apiPatch(`/api/v1/admin/transport/fees/${payFor.id}/mark-paid`, { payment_id: data.id }, token);
      setPayFor(null);
      setPayForm({ payment_mode: 'cash', payment_date: new Date().toISOString().slice(0, 10), amount: '', reference_number: '' });
      refresh();
    } catch (e: any) { setError(e.message); } finally { setPaying(false); }
  }

  async function saveConcession() {
    if (!concFor) return;
    setSavingConc(true); setError('');
    try {
      await apiPatch(`/api/v1/admin/transport/fees/${concFor.id}/concession`,
        { concession_amount: Number(concForm.concession_amount), reason: concForm.reason }, token);
      setConcFor(null); setConcForm({ concession_amount: '', reason: '' });
      refresh();
    } catch (e: any) { setError(e.message); } finally { setSavingConc(false); }
  }

  if (loading) return <div className="flex justify-center py-16 text-gray-400 gap-2"><Loader2 size={16} className="animate-spin" /> Loading...</div>;

  const statusPill = (s: string) =>
    s === 'paid' ? 'bg-green-100 text-green-700'
    : s === 'partially_paid' ? 'bg-amber-100 text-amber-700'
    : s === 'concession_applied' ? 'bg-blue-100 text-blue-700'
    : 'bg-red-50 text-red-600';

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Transport Fees</h1>
          <p className="text-xs text-gray-400 mt-0.5">Monthly, quarterly or yearly plans — full period billed, no pro-rata</p>
        </div>
        <button onClick={() => { setPlanForm({ frequency: 'monthly', route_id: '' }); setShowPlanForm(true); }}
          className="flex items-center gap-2 px-4 py-2 rounded-xl text-white text-sm font-semibold" style={{ background: '#1B4332' }}>
          <Plus size={15} /> Add Fee Plan
        </button>
      </div>

      {error && <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-xs text-red-700"><AlertCircle size={14} />{error}</div>}

      {/* Plans */}
      <div className="grid md:grid-cols-3 gap-3">
        {plans.length === 0 && (
          <div className="md:col-span-3 text-center py-10 bg-white rounded-2xl border border-gray-100">
            <BadgeIndianRupee size={28} className="text-gray-200 mx-auto mb-2" />
            <p className="text-sm text-gray-400">No transport fee plans yet.</p>
            <p className="text-xs text-gray-300 mt-1">Create a monthly, quarterly or yearly plan — optionally scoped to one route.</p>
          </div>
        )}
        {plans.map(p => (
          <div key={p.id} className="bg-white rounded-2xl border border-gray-100 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-gray-900">{p.name}</p>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  {p.frequency} · {p.route_name || 'All routes'} · {p.charge_count ?? 0} charges
                </p>
              </div>
              <button onClick={() => togglePlan(p)}
                className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${p.is_active ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-400'}`}>
                {p.is_active ? 'active' : 'inactive'}
              </button>
            </div>
            <p className="text-xl font-black text-gray-900 mt-2">{inr(p.amount)}<span className="text-[10px] font-medium text-gray-400"> / {p.frequency === 'monthly' ? 'month' : p.frequency === 'quarterly' ? 'quarter' : 'year'}</span></p>
          </div>
        ))}
      </div>

      {/* Generate charges */}
      <div className="bg-white rounded-2xl border border-gray-100 p-5">
        <p className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-3">Generate charges for a period</p>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="text-[10px] font-medium text-gray-500 block mb-1">Frequency</label>
            <select value={genFrequency} onChange={e => setGenFrequency(e.target.value)} className="px-3 py-2 rounded-xl border border-gray-200 text-sm bg-white">
              {FREQUENCIES.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-medium text-gray-500 block mb-1">Period start</label>
            <input type="date" value={genStart} onChange={e => setGenStart(e.target.value)} className="px-3 py-2 rounded-xl border border-gray-200 text-sm" />
          </div>
          <button onClick={generate} disabled={generating}
            className="px-4 py-2 rounded-xl text-white text-sm font-semibold disabled:opacity-50" style={{ background: '#1B4332' }}>
            {generating ? 'Generating...' : 'Generate'}
          </button>
          {genMsg && <p className="text-xs text-gray-600">{genMsg}</p>}
        </div>
        <p className="text-[11px] text-gray-400 mt-2">Every active transport enrolment is charged the full period amount — no reduction for mid-period joins.</p>
      </div>

      {/* Charges */}
      <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
          <p className="text-sm font-bold text-gray-900">Fee charges</p>
          <p className="text-xs text-gray-400">{charges.length} total</p>
        </div>
        {charges.length === 0 ? (
          <div className="text-center py-10"><p className="text-sm text-gray-400">No charges yet. Generate a period above.</p></div>
        ) : (
          <div className="divide-y divide-gray-50">
            {charges.map(c => (
              <div key={c.id} className="px-5 py-4 flex flex-wrap items-center gap-3">
                <div className="flex-1 min-w-[220px]">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold text-gray-900">{c.student_name}</p>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${statusPill(c.status)}`}>{c.status.replace(/_/g, ' ')}</span>
                  </div>
                  <p className="text-[11px] text-gray-400 mt-0.5">
                    {c.class_name || '—'} · {c.route_name || 'no route'} · {c.vehicle_reg || '—'} · {c.service_type?.replace(/_/g, ' ') || '—'}
                  </p>
                  <p className="text-[11px] text-gray-400">
                    {c.frequency} period {c.period_start} to {c.period_end}
                    {Number(c.concession_amount) > 0 && ` · concession ${inr(c.concession_amount)} (${c.concession_reason || 'no reason'})`}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-gray-900">{inr(c.amount)}</p>
                  <p className="text-[10px] text-gray-400">paid {inr(c.paid_amount)}</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => { setPayFor(c); setPayForm({ payment_mode: 'cash', payment_date: new Date().toISOString().slice(0, 10), amount: String(Number(c.amount) - Number(c.paid_amount) - Number(c.concession_amount)), reference_number: '' }); }}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-white text-xs font-semibold" style={{ background: '#1B4332' }}>
                    <Receipt size={12} /> Record Payment
                  </button>
                  {Number(c.paid_amount) === 0 && (
                    <button onClick={() => { setConcFor(c); setConcForm({ concession_amount: '', reason: '' }); }}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-xl border border-gray-200 text-gray-700 text-xs font-semibold">
                      <Percent size={12} /> Concession
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Plan form modal */}
      {showPlanForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm px-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-gray-900">New Transport Fee Plan</h2>
              <button onClick={() => setShowPlanForm(false)}><X size={16} className="text-gray-400" /></button>
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Plan name *</label>
              <input type="text" value={planForm.name || ''} onChange={e => setPlanForm((f: any) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Bus fee — two way" className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-gray-600 block mb-1">Frequency *</label>
                <select value={planForm.frequency} onChange={e => setPlanForm((f: any) => ({ ...f, frequency: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm bg-white">
                  {FREQUENCIES.map(f => <option key={f} value={f}>{f}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600 block mb-1">Amount (Rs) *</label>
                <input type="number" value={planForm.amount || ''} onChange={e => setPlanForm((f: any) => ({ ...f, amount: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm" />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Route (optional — leave blank for all routes)</label>
              <select value={planForm.route_id || ''} onChange={e => setPlanForm((f: any) => ({ ...f, route_id: e.target.value }))}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm bg-white">
                <option value="">All routes (school default)</option>
                {routes.map(r => <option key={r.id} value={r.id}>{r.name}{r.vehicle_reg ? ` (${r.vehicle_reg})` : ''}</option>)}
              </select>
            </div>
            <p className="text-[11px] text-gray-400">A route-specific plan overrides the school default for that route. One active plan per frequency per scope.</p>
            <div className="flex gap-3 pt-1">
              <button onClick={() => setShowPlanForm(false)} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-medium text-gray-600">Cancel</button>
              <button onClick={savePlan} disabled={savingPlan} className="flex-1 py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50" style={{ background: '#1B4332' }}>
                {savingPlan ? 'Saving...' : 'Save Plan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Record payment modal */}
      {payFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm px-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-gray-900">Record Payment</h2>
              <button onClick={() => setPayFor(null)}><X size={16} className="text-gray-400" /></button>
            </div>
            <p className="text-xs text-gray-500">{payFor.student_name} · {payFor.frequency} · {inr(payFor.amount)}
              {Number(payFor.concession_amount) > 0 && ` less concession ${inr(payFor.concession_amount)}`}</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-gray-600 block mb-1">Mode</label>
                <select value={payForm.payment_mode} onChange={e => setPayForm((f: any) => ({ ...f, payment_mode: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm bg-white">
                  {['cash', 'upi', 'online', 'bank_transfer'].map(m => <option key={m} value={m}>{m.replace('_', ' ')}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600 block mb-1">Amount (Rs)</label>
                <input type="number" value={payForm.amount} onChange={e => setPayForm((f: any) => ({ ...f, amount: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm" />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600 block mb-1">Date</label>
                <input type="date" value={payForm.payment_date} onChange={e => setPayForm((f: any) => ({ ...f, payment_date: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm" />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600 block mb-1">Reference / UTR</label>
                <input type="text" value={payForm.reference_number} onChange={e => setPayForm((f: any) => ({ ...f, reference_number: e.target.value }))}
                  placeholder="Required for non-cash" className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm" />
              </div>
            </div>
            <p className="text-[11px] text-gray-400">
              Cash: final receipt is generated immediately. UPI / online / bank transfer: the parent sees a provisional acknowledgement only, and the final receipt is released after reconciliation.
            </p>
            <div className="flex gap-3 pt-1">
              <button onClick={() => setPayFor(null)} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-medium text-gray-600">Cancel</button>
              <button onClick={recordPayment} disabled={paying} className="flex-1 py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50" style={{ background: '#1B4332' }}>
                {paying ? 'Recording...' : 'Record Payment'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Concession modal */}
      {concFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm px-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-gray-900">Apply Concession</h2>
              <button onClick={() => setConcFor(null)}><X size={16} className="text-gray-400" /></button>
            </div>
            <p className="text-xs text-gray-500">{concFor.student_name} · charge {inr(concFor.amount)} · one concession per charge</p>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Concession amount (Rs) *</label>
              <input type="number" value={concForm.concession_amount} onChange={e => setConcForm((f: any) => ({ ...f, concession_amount: e.target.value }))}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Reason *</label>
              <textarea rows={2} value={concForm.reason} onChange={e => setConcForm((f: any) => ({ ...f, reason: e.target.value }))}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm resize-none" placeholder="e.g. Sibling discount approved by principal" />
            </div>
            <div className="flex gap-3 pt-1">
              <button onClick={() => setConcFor(null)} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-medium text-gray-600">Cancel</button>
              <button onClick={saveConcession} disabled={savingConc} className="flex-1 py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50" style={{ background: '#1B4332' }}>
                {savingConc ? 'Applying...' : 'Apply Concession'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
