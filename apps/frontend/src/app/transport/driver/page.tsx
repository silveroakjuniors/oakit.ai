'use client';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { API_BASE } from '@/lib/api';
import { Bus, Users, CheckCircle2, XCircle, Loader2, LogOut, MapPin, AlertTriangle } from 'lucide-react';

interface Student {
  student_id: string; student_name: string; assignment_id: string;
  pickup_stop: string; drop_stop: string; last_event: string | null;
}
interface Trip {
  id: string; trip_type: string; status: string; route_name: string;
  vehicle_reg: string; scheduled_start: string; students: Student[];
}

export default function DriverDashboard() {
  const router = useRouter();
  const [data, setData] = useState<{ date: string; trips: Trip[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [marking, setMarking] = useState<string | null>(null);
  const [gpsActive, setGpsActive] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const gpsRef = useRef<number | null>(null);
  const queueRef = useRef<any[]>([]);

  function token() { return localStorage.getItem('driver_token') || ''; }
  function driverName() { return localStorage.getItem('driver_name') || 'Driver'; }

  function logout() {
    ['driver_token','driver_name','driver_id'].forEach(k => localStorage.removeItem(k));
    router.push('/transport/login');
  }

  async function authFetch(path: string, options: RequestInit = {}) {
    const r = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: { ...options.headers, Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
    });
    if (r.status === 401) { logout(); throw new Error('Session expired'); }
    return r;
  }

  async function load() {
    try {
      const r = await authFetch('/api/v1/transport/driver/today');
      if (r.ok) setData(await r.json());
    } catch { } finally { setLoading(false); }
  }

  useEffect(() => { if (!token()) { router.push('/transport/login'); return; } load(); }, []);

  async function startTrip(tripId: string) {
    setMarking(tripId);
    try {
      const r = await authFetch(`/api/v1/transport/driver/trips/${tripId}/start`, { method: 'POST' });
      if (r.ok) {
        setData(d => d ? { ...d, trips: d.trips.map(t => t.id === tripId ? { ...t, status: 'started' } : t) } : d);
        startGps(tripId);
      } else { alert((await r.json()).error); }
    } catch { } finally { setMarking(null); }
  }

  async function completeTrip(tripId: string, remarks: string) {
    setMarking(tripId);
    try {
      const r = await authFetch(`/api/v1/transport/driver/trips/${tripId}/complete`, {
        method: 'POST', body: JSON.stringify({ driver_remarks: remarks }),
      });
      if (r.ok) {
        setData(d => d ? { ...d, trips: d.trips.map(t => t.id === tripId ? { ...t, status: 'completed' } : t) } : d);
        stopGps();
      } else { alert((await r.json()).error); }
    } catch { } finally { setMarking(null); }
  }

  async function markAttendance(tripId: string, studentId: string, eventType: string) {
    setMarking(studentId);
    try {
      const pos = await getPosition().catch(() => null);
      const r = await authFetch('/api/v1/transport/driver/attendance', {
        method: 'POST',
        body: JSON.stringify({
          trip_id: tripId, student_id: studentId, event_type: eventType,
          latitude: pos?.coords.latitude || null, longitude: pos?.coords.longitude || null,
        }),
      });
      if (r.ok) {
        setData(d => d ? {
          ...d,
          trips: d.trips.map(t => t.id === tripId ? {
            ...t, students: t.students.map(s => s.student_id === studentId ? { ...s, last_event: eventType } : s)
          } : t)
        } : d);
      } else { alert((await r.json()).error); }
    } catch { } finally { setMarking(null); }
  }

  function getPosition(): Promise<GeolocationPosition> {
    return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 5000 }));
  }

  async function flushGpsQueue(tripId: string) {
    if (!queueRef.current.length) return;
    const batch = [...queueRef.current];
    queueRef.current = [];
    const vehicleId = data?.trips.find(t => t.id === tripId)?.vehicle_reg;
    // vehicle_id needs the UUID — for now send registration as placeholder; real implementation maps it
    await authFetch('/api/v1/transport/driver/gps', {
      method: 'POST',
      body: JSON.stringify({ vehicle_id: vehicleId, trip_id: tripId, locations: batch }),
    }).catch(() => { queueRef.current = [...batch, ...queueRef.current]; }); // re-queue on failure
  }

  function startGps(tripId: string) {
    if (!navigator.geolocation) { setGpsError('Geolocation not supported'); return; }
    setGpsActive(true);
    gpsRef.current = navigator.geolocation.watchPosition(
      pos => {
        queueRef.current.push({
          latitude: pos.coords.latitude, longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy, speed: pos.coords.speed,
          heading: pos.coords.heading, recorded_at: new Date(pos.timestamp).toISOString(),
        });
        if (queueRef.current.length >= 3) flushGpsQueue(tripId);
      },
      err => setGpsError(err.message),
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
    );
  }

  function stopGps() {
    if (gpsRef.current !== null) navigator.geolocation.clearWatch(gpsRef.current);
    setGpsActive(false);
    gpsRef.current = null;
  }

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="w-7 h-7 rounded-full border-2 border-t-transparent animate-spin" style={{ borderColor: '#1B4332', borderTopColor: 'transparent' }} />
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-100 sticky top-0 z-20">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: '#1B4332' }}>
              <Bus size={18} className="text-white" />
            </div>
            <div>
              <p className="text-sm font-bold text-gray-900">{driverName()}</p>
              <p className="text-[10px] text-gray-400">Driver Portal · {data?.date}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {gpsActive && <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" title="GPS active" />}
            <button onClick={logout} className="text-xs text-gray-400 hover:text-gray-600 p-2">
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-2xl mx-auto px-4 py-5 space-y-4">
        {gpsError && (
          <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-700">
            <AlertTriangle size={13} /> GPS: {gpsError}
            <span className="text-[10px] ml-auto text-amber-500">(Tracking works in foreground only)</span>
          </div>
        )}

        {!data?.trips?.length ? (
          <div className="text-center py-16 bg-white rounded-2xl border border-gray-100">
            <Bus size={32} className="text-gray-200 mx-auto mb-3" />
            <p className="text-sm text-gray-400">No trips assigned for today.</p>
            <p className="text-xs text-gray-300 mt-1">Contact your school admin if you expected a trip.</p>
          </div>
        ) : (
          data.trips.map(trip => (
            <div key={trip.id} className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
              {/* Trip header */}
              <div className="px-5 py-4 border-b border-gray-100">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-bold text-gray-900">{trip.route_name || 'No route'}</h2>
                    <p className="text-xs text-gray-400 mt-0.5">{trip.trip_type?.replace(/_/g,' ')} · {trip.vehicle_reg || '—'}</p>
                  </div>
                  <span className={`text-xs px-3 py-1 rounded-full font-semibold ${
                    trip.status === 'completed' ? 'bg-gray-100 text-gray-500' :
                    trip.status === 'started' || trip.status === 'in_progress' ? 'bg-green-100 text-green-700' :
                    'bg-blue-50 text-blue-600'
                  }`}>{trip.status.replace('_',' ')}</span>
                </div>

                {/* Trip controls */}
                <div className="flex gap-2 mt-3">
                  {['scheduled','ready'].includes(trip.status) && (
                    <button onClick={() => startTrip(trip.id)} disabled={marking === trip.id}
                      className="flex-1 py-3 rounded-xl text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
                      style={{ background: '#1B4332' }}>
                      {marking === trip.id ? <Loader2 size={15} className="animate-spin" /> : <Bus size={15} />}
                      Start Trip
                    </button>
                  )}
                  {['started','in_progress'].includes(trip.status) && (
                    <button onClick={() => {
                      const remarks = prompt('Any driver remarks? (optional)') || '';
                      completeTrip(trip.id, remarks);
                    }} disabled={marking === trip.id}
                      className="flex-1 py-3 rounded-xl text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
                      style={{ background: '#065F46' }}>
                      {marking === trip.id ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                      Complete Trip
                    </button>
                  )}
                  {trip.status === 'completed' && (
                    <div className="flex-1 py-3 rounded-xl bg-gray-50 text-gray-400 text-sm font-semibold text-center">
                      Trip Completed
                    </div>
                  )}
                </div>
              </div>

              {/* Student list */}
              {trip.students?.length > 0 && (
                <div>
                  <div className="px-5 py-2 bg-gray-50 border-b border-gray-100 flex items-center gap-2">
                    <Users size={12} className="text-gray-400" />
                    <p className="text-xs font-bold text-gray-500 uppercase tracking-wide">{trip.students.length} Students</p>
                  </div>
                  <div className="divide-y divide-gray-50">
                    {trip.students.map(s => {
                      const isPickup = trip.trip_type === 'morning_pickup';
                      const boarded = s.last_event === 'boarded';
                      const absent  = s.last_event === 'absent';
                      const dropped = s.last_event === 'dropped';
                      const done = boarded || absent || (dropped && !isPickup);

                      return (
                        <div key={s.student_id} className={`px-5 py-4 flex items-center gap-4 ${done ? 'bg-gray-50' : ''}`}>
                          <div className="flex-1 min-w-0">
                            <p className={`text-sm font-semibold ${done ? 'text-gray-400' : 'text-gray-900'}`}>{s.student_name}</p>
                            <p className="text-[10px] text-gray-400 mt-0.5 flex items-center gap-1">
                              <MapPin size={9} />
                              {isPickup ? (s.pickup_stop || 'No stop') : (s.drop_stop || 'No stop')}
                            </p>
                            {s.last_event && (
                              <span className={`text-[10px] font-semibold mt-0.5 inline-block ${
                                s.last_event === 'boarded' ? 'text-green-700' :
                                s.last_event === 'absent'  ? 'text-red-600' :
                                s.last_event === 'dropped' ? 'text-blue-700' : 'text-gray-400'
                              }`}>
                                {s.last_event}
                              </span>
                            )}
                          </div>

                          {/* Action buttons — only show if trip is active */}
                          {['started','in_progress'].includes(trip.status) && (
                            <div className="flex gap-2 shrink-0">
                              {isPickup && !boarded && !absent && (
                                <>
                                  <button onClick={() => markAttendance(trip.id, s.student_id, 'boarded')}
                                    disabled={marking === s.student_id}
                                    className="w-10 h-10 rounded-xl flex items-center justify-center text-white disabled:opacity-50"
                                    style={{ background: '#1B4332' }} title="Boarded">
                                    {marking === s.student_id ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={16} />}
                                  </button>
                                  <button onClick={() => markAttendance(trip.id, s.student_id, 'absent')}
                                    disabled={marking === s.student_id}
                                    className="w-10 h-10 rounded-xl flex items-center justify-center bg-red-50 text-red-500 disabled:opacity-50" title="Absent">
                                    <XCircle size={16} />
                                  </button>
                                </>
                              )}
                              {!isPickup && boarded && !dropped && (
                                <button onClick={() => markAttendance(trip.id, s.student_id, 'dropped')}
                                  disabled={marking === s.student_id}
                                  className="px-3 h-10 rounded-xl text-white text-xs font-semibold disabled:opacity-50"
                                  style={{ background: '#1d4ed8' }}>
                                  {marking === s.student_id ? '...' : 'Dropped'}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
