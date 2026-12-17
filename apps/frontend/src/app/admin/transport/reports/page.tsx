'use client';
import { useState, useEffect } from 'react';
import { apiGet, API_BASE } from '@/lib/api';
import { getToken } from '@/lib/auth';
import { Loader2, FileText, Send } from 'lucide-react';

interface ReportRow {
  id: string; trip_date: string; trip_type: string; route_name: string; vehicle_reg: string;
  driver_name: string; actual_start: string; actual_end: string;
  boarded: number; absent: number; dropped: number;
  email_status: string; email_sent_at: string;
}

export default function ReportsPage() {
  const token = getToken() || '';
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [from, setFrom] = useState(new Date().toISOString().split('T')[0]);
  const [to, setTo]   = useState(new Date().toISOString().split('T')[0]);
  const [resending, setResending] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiGet<ReportRow[]>(`/api/v1/admin/transport/reports?from=${from}&to=${to}`, token)
      .then(setReports).catch(() => {}).finally(() => setLoading(false));
  }, [token, from, to]);

  async function resend(tripId: string) {
    setResending(tripId);
    try {
      const r = await fetch(`${API_BASE}/api/v1/admin/transport/reports/${tripId}/resend`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}` },
      });
      if (r.ok) {
        setReports(rs => rs.map(x => x.id === tripId ? { ...x, email_status: 'sent', email_sent_at: new Date().toISOString() } : x));
      }
    } catch { alert('Failed to resend'); } finally { setResending(null); }
  }

  const statusColor: Record<string, string> = {
    sent: 'text-green-700', failed: 'text-red-600', pending: 'text-amber-600', retrying: 'text-blue-600',
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div><h1 className="text-xl font-bold text-gray-900">Trip Reports</h1><p className="text-xs text-gray-400 mt-0.5">Completed trip summaries and email status</p></div>
        <div className="flex items-center gap-2">
          <input type="date" value={from} onChange={e => setFrom(e.target.value)} className="px-3 py-2 rounded-xl border border-gray-200 text-sm" />
          <span className="text-gray-400 text-xs">to</span>
          <input type="date" value={to} onChange={e => setTo(e.target.value)} className="px-3 py-2 rounded-xl border border-gray-200 text-sm" />
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-16 text-gray-400 gap-2"><Loader2 size={16} className="animate-spin" /> Loading...</div>
      ) : reports.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-2xl border border-gray-100">
          <p className="text-sm text-gray-400">No completed trips in this date range.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {reports.map(r => (
            <div key={r.id} className="bg-white rounded-2xl border border-gray-100 p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-gray-900">{r.route_name || 'No route'}</h3>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">{r.trip_type?.replace(/_/g,' ')}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-50 text-gray-400">{r.trip_date}</span>
                  </div>
                  <p className="text-xs text-gray-400 mt-1">{r.vehicle_reg || '—'} · {r.driver_name || '—'}</p>
                  <div className="flex gap-4 mt-2 text-xs">
                    <span className="text-green-700 font-semibold">{r.boarded ?? 0} boarded</span>
                    <span className="text-red-600">{r.absent ?? 0} absent</span>
                    <span className="text-blue-700">{r.dropped ?? 0} dropped</span>
                  </div>
                  {r.email_status && (
                    <p className={`text-[10px] mt-1 ${statusColor[r.email_status] || 'text-gray-400'}`}>
                      Email: {r.email_status}
                      {r.email_sent_at ? ` · ${new Date(r.email_sent_at).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})}` : ''}
                    </p>
                  )}
                </div>
                <div className="flex flex-col gap-1.5 shrink-0">
                  <a href={`${API_BASE}/api/v1/admin/transport/reports/${r.id}`}
                    target="_blank" rel="noopener noreferrer"
                    className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50">
                    <FileText size={11} /> View
                  </a>
                  {(!r.email_status || r.email_status === 'failed') && (
                    <button onClick={() => resend(r.id)} disabled={resending === r.id}
                      className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border border-green-200 text-green-700 hover:bg-green-50 disabled:opacity-50">
                      <Send size={11} /> {resending === r.id ? '...' : 'Send Email'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
