'use client';
import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { API_BASE } from '@/lib/api';
import { getToken } from '@/lib/auth';
import { Loader2, ArrowLeft, Bus, User, CheckCircle2, XCircle, Clock, Send, MapPin } from 'lucide-react';

interface Event {
  student_name: string; event_type: string; event_time: string;
  stop_name: string; scheduled_pickup_time: string; scheduled_drop_time: string; reason: string;
}
interface Student {
  student_name: string; parent_contact: string; pickup_stop: string; drop_stop: string;
  student_id: string;
}
interface TripDetail {
  id: string; trip_date: string; trip_type: string; status: string; driver_remarks: string;
  route_name: string; vehicle_reg: string; driver_name: string;
  actual_start: string; actual_end: string;
  events: Event[];
  students: Student[];
}

const EVENT_COLOR: Record<string, string> = {
  boarded:  'bg-green-50 border-green-200 text-green-700',
  dropped:  'bg-blue-50 border-blue-200 text-blue-700',
  absent:   'bg-red-50 border-red-200 text-red-600',
  exception:'bg-amber-50 border-amber-200 text-amber-700',
};
const EVENT_ICON: Record<string, any> = {
  boarded:  CheckCircle2,
  dropped:  CheckCircle2,
  absent:   XCircle,
  exception:Clock,
};

function fmt(ts: string | null) {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

export default function TripDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const token = getToken() || '';
  const [trip, setTrip] = useState<TripDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    fetch(`${API_BASE}/api/v1/admin/transport/trips/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(r => r.json()).then(setTrip).catch(() => {}).finally(() => setLoading(false));
  }, [id, token]);

  async function resendReport() {
    setSending(true);
    try {
      const r = await fetch(`${API_BASE}/api/v1/admin/transport/reports/${id}/resend`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}` },
      });
      if (r.ok) setSent(true);
    } catch { } finally { setSending(false); }
  }

  if (loading) return (
    <div className="flex justify-center py-16 text-gray-400 gap-2"><Loader2 size={16} className="animate-spin" /> Loading...</div>
  );
  if (!trip) return (
    <div className="text-center py-16"><p className="text-sm text-gray-400">Trip not found.</p></div>
  );

  const isPickup = trip.trip_type === 'morning_pickup';

  // Build per-student summary: last event per student
  const eventByStudent = new Map<string, Event>();
  for (const e of trip.events) {
    if (!eventByStudent.has(e.student_name) || e.event_time > eventByStudent.get(e.student_name)!.event_time) {
      eventByStudent.set(e.student_name, e);
    }
  }

  const boarded   = trip.events.filter(e => e.event_type === 'boarded').length;
  const dropped   = trip.events.filter(e => e.event_type === 'dropped').length;
  const absent    = trip.events.filter(e => e.event_type === 'absent').length;
  const total     = trip.students.length;
  const pending   = total - boarded - absent - (isPickup ? 0 : dropped);

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Back + header */}
      <div className="flex items-center gap-3">
        <button onClick={() => router.back()} className="w-9 h-9 rounded-xl flex items-center justify-center bg-white border border-gray-200 hover:bg-gray-50">
          <ArrowLeft size={16} className="text-gray-600" />
        </button>
        <div>
          <h1 className="text-lg font-bold text-gray-900">{trip.route_name || 'Trip Detail'}</h1>
          <p className="text-xs text-gray-400">{trip.trip_date} · {trip.trip_type.replace(/_/g,' ')}</p>
        </div>
        <span className={`ml-auto text-xs px-3 py-1 rounded-full font-semibold ${
          trip.status === 'completed' ? 'bg-gray-100 text-gray-500' :
          trip.status === 'in_progress' || trip.status === 'started' ? 'bg-green-100 text-green-700' :
          'bg-blue-50 text-blue-600'
        }`}>{trip.status.replace(/_/g,' ')}</span>
      </div>

      {/* Trip info card */}
      <div className="bg-white rounded-2xl border border-gray-100 p-5">
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
          {[
            { label: 'Vehicle', value: trip.vehicle_reg, Icon: Bus },
            { label: 'Driver', value: trip.driver_name, Icon: User },
            { label: 'Started', value: fmt(trip.actual_start), Icon: Clock },
            { label: 'Completed', value: fmt(trip.actual_end), Icon: Clock },
          ].map(x => (
            <div key={x.label} className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-gray-50 border border-gray-100 flex items-center justify-center shrink-0">
                <x.Icon size={14} className="text-gray-500" />
              </div>
              <div>
                <p className="text-[10px] text-gray-400">{x.label}</p>
                <p className="text-xs font-semibold text-gray-800">{x.value || '—'}</p>
              </div>
            </div>
          ))}
        </div>
        {trip.driver_remarks && (
          <div className="mt-4 bg-amber-50 border border-amber-100 rounded-xl px-4 py-2.5 text-xs text-amber-800">
            <strong>Driver remarks:</strong> {trip.driver_remarks}
          </div>
        )}
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-4 gap-3">
        {[
          { label: 'Total', value: total,   color: '#1B4332', bg: '#F0FDF4' },
          { label: isPickup ? 'Boarded' : 'Dropped', value: isPickup ? boarded : dropped, color: '#16a34a', bg: '#DCFCE7' },
          { label: 'Absent', value: absent, color: '#dc2626', bg: '#FEE2E2' },
          { label: 'Pending', value: Math.max(0, pending), color: '#d97706', bg: '#FEF9C3' },
        ].map(s => (
          <div key={s.label} className="bg-white rounded-2xl border border-gray-100 p-4 text-center">
            <p className="text-2xl font-bold" style={{ color: s.color }}>{s.value}</p>
            <p className="text-xs text-gray-400 mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Student attendance table */}
      <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between">
          <h3 className="text-sm font-bold text-gray-800">Student Attendance</h3>
          {trip.status === 'completed' && (
            <button onClick={resendReport} disabled={sending || sent}
              className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border disabled:opacity-50 transition-colors"
              style={sent ? { borderColor: '#BBF7D0', color: '#16a34a', background: '#F0FDF4' } : { borderColor: '#E5E7EB', color: '#374151' }}>
              <Send size={11} />
              {sent ? 'Report sent' : sending ? 'Sending...' : 'Email report'}
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                <th className="px-4 py-2.5 text-left font-semibold text-gray-500">Student</th>
                <th className="px-4 py-2.5 text-left font-semibold text-gray-500">{isPickup ? 'Pickup Stop' : 'Drop Stop'}</th>
                <th className="px-4 py-2.5 text-left font-semibold text-gray-500">Scheduled</th>
                <th className="px-4 py-2.5 text-left font-semibold text-gray-500">Actual</th>
                <th className="px-4 py-2.5 text-left font-semibold text-gray-500">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {trip.students.map(s => {
                const ev = eventByStudent.get(s.student_name);
                const stop = isPickup ? s.pickup_stop : s.drop_stop;
                const scheduled = isPickup
                  ? (ev?.scheduled_pickup_time || '—')
                  : (ev?.scheduled_drop_time  || '—');
                const actual = ev ? fmt(ev.event_time) : '—';
                const statusLabel = ev
                  ? ev.event_type.charAt(0).toUpperCase() + ev.event_type.slice(1)
                  : 'Pending';
                const colorClass = ev ? EVENT_COLOR[ev.event_type] : 'bg-gray-50 border-gray-200 text-gray-400';
                const EvIcon = ev ? (EVENT_ICON[ev.event_type] || CheckCircle2) : Clock;

                return (
                  <tr key={s.student_name} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-medium text-gray-800">{s.student_name}</td>
                    <td className="px-4 py-3 text-gray-500">
                      <div className="flex items-center gap-1"><MapPin size={10} className="text-gray-300" />{stop || '—'}</div>
                    </td>
                    <td className="px-4 py-3 text-gray-500">{scheduled}</td>
                    <td className="px-4 py-3 font-semibold text-gray-700">{actual}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${colorClass}`}>
                        <EvIcon size={10} />
                        {statusLabel}
                      </span>
                      {ev?.reason && <p className="text-[9px] text-gray-400 mt-0.5">{ev.reason}</p>}
                    </td>
                  </tr>
                );
              })}
              {trip.students.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-gray-400">No students assigned to this trip's route.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Timeline of events */}
      {trip.events.length > 0 && (
        <div className="bg-white rounded-2xl border border-gray-100 p-5">
          <h3 className="text-sm font-bold text-gray-800 mb-4">Event Timeline</h3>
          <div className="space-y-2">
            {trip.events.map((e, i) => {
              const EvIcon = EVENT_ICON[e.event_type] || CheckCircle2;
              return (
                <div key={i} className={`flex items-center gap-3 p-3 rounded-xl border ${EVENT_COLOR[e.event_type] || 'bg-gray-50 border-gray-200'}`}>
                  <EvIcon size={14} className="shrink-0" />
                  <div className="flex-1">
                    <span className="font-semibold">{e.student_name}</span>
                    <span className="text-[10px] ml-2 capitalize">{e.event_type}</span>
                    {e.stop_name && <span className="text-[10px] ml-2 opacity-70">at {e.stop_name}</span>}
                  </div>
                  <span className="text-[10px] opacity-60 shrink-0">{fmt(e.event_time)}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
