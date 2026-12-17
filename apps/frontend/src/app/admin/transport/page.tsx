'use client';
import { useState, useEffect } from 'react';
import { apiGet } from '@/lib/api';
import { getToken } from '@/lib/auth';
import { Bus, Users, Route, MapPin, AlertTriangle, CheckCircle2, Clock, Loader2 } from 'lucide-react';

interface Dashboard {
  total_vehicles: number;
  total_drivers: number;
  active_routes: number;
  enrolled_students: number;
  pickup_completed_today: number;
  drop_completed_today: number;
  pending_locations: number;
  active_trips: number;
  expiring_documents: { id: string; registration_number: string; insurance_expiry: string; fitness_expiry: string; permit_expiry: string; pollution_expiry: string }[];
  recent_pending_locations: { id: string; student_name: string; formatted_address: string; created_at: string }[];
}

function StatCard({ icon: Icon, label, value, color = '#1B4332', sub }: any) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-5 flex items-center gap-4">
      <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" style={{ background: `${color}18` }}>
        <Icon size={20} style={{ color }} />
      </div>
      <div>
        <p className="text-xs text-gray-400 font-medium">{label}</p>
        <p className="text-2xl font-bold text-gray-900 leading-tight">{value ?? '—'}</p>
        {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

function daysUntil(dateStr: string | null): number | null {
  if (!dateStr) return null;
  return Math.ceil((new Date(dateStr).getTime() - Date.now()) / 86400000);
}

export default function TransportDashboard() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const token = getToken() || '';

  useEffect(() => {
    apiGet<Dashboard>('/api/v1/admin/transport/dashboard', token)
      .then(setData).catch(() => {}).finally(() => setLoading(false));
  }, [token]);

  if (loading) return (
    <div className="flex items-center justify-center py-20 gap-2 text-gray-400">
      <Loader2 size={18} className="animate-spin" /> Loading...
    </div>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Transportation</h1>
        <p className="text-sm text-gray-500 mt-1">Fleet overview and today's status</p>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard icon={Bus}      label="Total Vehicles"    value={data?.total_vehicles}      color="#1B4332" />
        <StatCard icon={Users}    label="Total Drivers"     value={data?.total_drivers}       color="#0369a1" />
        <StatCard icon={Route}    label="Active Routes"     value={data?.active_routes}       color="#7c3aed" />
        <StatCard icon={Users}    label="Enrolled Students" value={data?.enrolled_students}   color="#b45309" />
        <StatCard icon={CheckCircle2} label="Pickup Done Today"  value={data?.pickup_completed_today}  color="#16a34a" />
        <StatCard icon={CheckCircle2} label="Drop Done Today"    value={data?.drop_completed_today}    color="#16a34a" />
        <StatCard icon={MapPin}   label="Pending Locations" value={data?.pending_locations}  color="#E8960C" sub="awaiting approval" />
        <StatCard icon={Clock}    label="Active Trips"      value={data?.active_trips}       color="#dc2626" />
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        {/* Expiring documents */}
        <div className="bg-white rounded-2xl border border-gray-100 p-5">
          <h3 className="text-sm font-bold text-gray-800 mb-4 flex items-center gap-2">
            <AlertTriangle size={15} className="text-amber-500" /> Expiring Documents (next 30 days)
          </h3>
          {!data?.expiring_documents?.length ? (
            <p className="text-xs text-gray-400">No expiring documents</p>
          ) : (
            <div className="space-y-2">
              {data.expiring_documents.map(v => {
                const items = [
                  { label: 'Insurance', date: v.insurance_expiry },
                  { label: 'Fitness', date: v.fitness_expiry },
                  { label: 'Permit', date: v.permit_expiry },
                  { label: 'Pollution', date: v.pollution_expiry },
                ].filter(x => x.date && (daysUntil(x.date) ?? 999) <= 30);
                return (
                  <div key={v.id} className="flex items-start gap-3 p-3 rounded-xl bg-amber-50 border border-amber-100">
                    <Bus size={14} className="text-amber-600 mt-0.5 shrink-0" />
                    <div className="flex-1">
                      <p className="text-xs font-semibold text-gray-800">{v.registration_number}</p>
                      {items.map(x => (
                        <p key={x.label} className="text-[10px] text-amber-700">
                          {x.label}: {new Date(x.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                          {' '}({daysUntil(x.date)} days)
                        </p>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent pending locations */}
        <div className="bg-white rounded-2xl border border-gray-100 p-5">
          <h3 className="text-sm font-bold text-gray-800 mb-4 flex items-center gap-2">
            <MapPin size={15} className="text-green-600" /> Recent Location Requests
          </h3>
          {!data?.recent_pending_locations?.length ? (
            <p className="text-xs text-gray-400">No pending location requests</p>
          ) : (
            <div className="space-y-2">
              {data.recent_pending_locations.map(l => (
                <div key={l.id} className="flex items-start gap-3 p-3 rounded-xl bg-blue-50 border border-blue-100">
                  <MapPin size={13} className="text-blue-500 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs font-semibold text-gray-800">{l.student_name}</p>
                    <p className="text-[10px] text-gray-500 truncate max-w-[220px]">{l.formatted_address || 'No address provided'}</p>
                    <p className="text-[9px] text-gray-400 mt-0.5">{new Date(l.created_at).toLocaleDateString('en-IN')}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
