'use client';
import { useState, useEffect } from 'react';
import { apiGet, apiPost } from '@/lib/api';
import { getToken } from '@/lib/auth';
import { Bus, MapPin, CheckCircle2, Loader2, AlertTriangle, Navigation } from 'lucide-react';
import dynamic from 'next/dynamic';

const LocationPicker = dynamic(() => import('@/components/transport/LocationPicker'), { ssr: false,
  loading: () => <div className="w-full h-64 rounded-xl bg-gray-100 animate-pulse" /> });

interface Assignment {
  student_id: string; student_name: string; route_name: string;
  vehicle_reg: string; driver_name: string; driver_phone: string;
  pickup_stop: string; scheduled_pickup_time: string;
  service_type: string; status: string; todays_trip_status: string;
}
interface Tracking {
  vehicle: { registration_number: string; driver_name: string; driver_phone: string; pickup_stop: string; scheduled_pickup_time: string; };
  location: { latitude: number; longitude: number; speed: number; recorded_at: string; seconds_since_update: number; trip_status: string; } | null;
  stale: boolean;
  student_status: { event_type: string; event_time: string } | null;
}

export default function ParentTransportPage() {
  const token = getToken() || '';
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [tracking, setTracking] = useState<Record<string, Tracking>>({});
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'status' | 'location'>('status');
  const [locationStudentId, setLocationStudentId] = useState<string | null>(null);
  const [savingLocation, setSavingLocation] = useState(false);
  const [locationSaved, setLocationSaved] = useState(false);

  useEffect(() => {
    apiGet<Assignment[]>('/api/v1/parent/transport', token)
      .then(setAssignments).catch(() => {}).finally(() => setLoading(false));
  }, [token]);

  async function loadTracking(studentId: string) {
    const t = await apiGet<Tracking>(`/api/v1/parent/transport/tracking?student_id=${studentId}`, token).catch(() => null);
    if (t) setTracking(prev => ({ ...prev, [studentId]: t }));
  }

  useEffect(() => {
    assignments.forEach(a => { if (a.status === 'active') loadTracking(a.student_id); });
    const iv = setInterval(() => {
      assignments.forEach(a => { if (a.status === 'active') loadTracking(a.student_id); });
    }, 20000);
    return () => clearInterval(iv);
  }, [assignments.length]);

  async function submitLocation(studentId: string, lat: number, lng: number, address: string, landmark: string) {
    setSavingLocation(true);
    try {
      await apiPost('/api/v1/parent/transport/location', {
        student_id: studentId, latitude: lat, longitude: lng,
        formatted_address: address, landmark, location_type: 'both',
      }, token);
      setLocationSaved(true);
      setLocationStudentId(null);
    } catch (e: any) { alert(e.message); } finally { setSavingLocation(false); }
  }

  const statusLabel: Record<string, string> = {
    boarded: 'On the way to school', dropped: 'Dropped at home', absent: 'Absent today',
    started: 'Trip started', in_progress: 'Trip in progress', completed: 'Trip completed',
  };

  if (loading) return (
    <div className="flex justify-center py-16 text-gray-400 gap-2"><Loader2 size={16} className="animate-spin" /> Loading...</div>
  );

  return (
    <div className="max-w-2xl mx-auto px-4 py-5 space-y-5">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Transportation</h1>
        <p className="text-sm text-gray-500 mt-0.5">Your child's transport status</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-gray-100 rounded-xl p-1">
        {(['status','location'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-colors ${tab === t ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500'}`}>
            {t === 'status' ? 'Live Status' : 'Set Pickup Location'}
          </button>
        ))}
      </div>

      {tab === 'status' && (
        <div className="space-y-4">
          {assignments.length === 0 && (
            <div className="text-center py-16 bg-white rounded-2xl border border-gray-100">
              <Bus size={32} className="text-gray-200 mx-auto mb-3" />
              <p className="text-sm text-gray-400">No transport enrolled for your child.</p>
              <p className="text-xs text-gray-300 mt-1">Contact the school to enrol in transportation.</p>
            </div>
          )}
          {assignments.map(a => {
            const tr = tracking[a.student_id];
            const studentStatus = tr?.student_status?.event_type;
            return (
              <div key={a.student_id} className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-100">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-gray-900">{a.student_name}</h3>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${a.status === 'active' ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                      {a.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 mt-2 text-xs text-gray-500">
                    <span className="flex items-center gap-1"><Bus size={11} />{a.vehicle_reg || '—'}</span>
                    {a.driver_name && <span>{a.driver_name}</span>}
                    {a.pickup_stop && <span className="flex items-center gap-1"><MapPin size={10} />{a.pickup_stop}</span>}
                  </div>
                </div>

                {/* Student status */}
                {studentStatus && (
                  <div className={`px-5 py-3 flex items-center gap-3 ${
                    studentStatus === 'boarded' ? 'bg-green-50' :
                    studentStatus === 'dropped' ? 'bg-blue-50' :
                    studentStatus === 'absent'  ? 'bg-red-50' : 'bg-gray-50'
                  }`}>
                    <CheckCircle2 size={15} className={
                      studentStatus === 'boarded' ? 'text-green-600' :
                      studentStatus === 'dropped' ? 'text-blue-600' : 'text-gray-400'
                    } />
                    <p className="text-xs font-semibold text-gray-800">{statusLabel[studentStatus] || studentStatus}</p>
                    {tr?.student_status?.event_time && (
                      <p className="text-[10px] text-gray-400 ml-auto">{new Date(tr.student_status.event_time).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})}</p>
                    )}
                  </div>
                )}

                {/* Vehicle location */}
                {tr?.location && (
                  <div className="px-5 py-3 border-t border-gray-100">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Navigation size={13} className={tr.stale ? 'text-amber-500' : 'text-green-500'} />
                        <span className="text-xs text-gray-600">
                          {tr.stale ? 'Last known location' : 'Live location'}
                        </span>
                      </div>
                      <a
                        href={`https://www.openstreetmap.org/?mlat=${tr.location.latitude}&mlon=${tr.location.longitude}&zoom=16`}
                        target="_blank" rel="noopener noreferrer"
                        className="text-xs text-blue-600 hover:underline"
                      >
                        View on map
                      </a>
                    </div>
                    {tr.stale && (
                      <div className="flex items-center gap-1.5 mt-1 text-[10px] text-amber-600">
                        <AlertTriangle size={10} />
                        Signal lost — {Math.floor(tr.location.seconds_since_update / 60)}m ago
                      </div>
                    )}
                    {tr.location.speed !== undefined && tr.location.speed > 0 && (
                      <p className="text-[10px] text-gray-400 mt-0.5">Speed: {tr.location.speed} km/h</p>
                    )}
                  </div>
                )}
                {!tr?.location && a.status === 'active' && (
                  <div className="px-5 py-3 border-t border-gray-100">
                    <p className="text-xs text-gray-400">Vehicle location not available yet. Trip may not have started.</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {tab === 'location' && (
        <div className="space-y-4">
          {locationSaved && (
            <div className="bg-green-50 border border-green-200 rounded-xl px-4 py-3 flex items-center gap-2 text-sm text-green-700">
              <CheckCircle2 size={15} /> Location submitted for approval. You will be notified once it is reviewed.
            </div>
          )}
          <p className="text-xs text-gray-500">Select the child and drop a pin at your pickup/drop location. The school will review and approve it.</p>

          {assignments.map(a => (
            <div key={a.student_id} className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
              <div className="px-5 py-4 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-gray-900">{a.student_name}</h3>
                  <p className="text-xs text-gray-400 mt-0.5">Tap to set/update pickup location</p>
                </div>
                <button onClick={() => setLocationStudentId(locationStudentId === a.student_id ? null : a.student_id)}
                  className="px-4 py-2 rounded-xl text-white text-xs font-semibold" style={{ background: '#1B4332' }}>
                  {locationStudentId === a.student_id ? 'Cancel' : 'Set Location'}
                </button>
              </div>

              {locationStudentId === a.student_id && (
                <div className="border-t border-gray-100 p-4">
                  <LocationPicker
                    onSubmit={(lat, lng, address, landmark) => submitLocation(a.student_id, lat, lng, address, landmark)}
                    saving={savingLocation}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
