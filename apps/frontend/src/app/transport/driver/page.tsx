'use client';
/**
 * Driver Portal — Phase 2 & 3
 * - Students grouped by stop in sequence order
 * - Morning: mark Boarded / Absent per student
 * - Afternoon: mark Dropped per student
 * - GPS: browser Geolocation.watchPosition, 15s interval, offline queue, flush on reconnect
 * - GPS foreground only on web — user sees amber warning if screen locks
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { API_BASE } from '@/lib/api';
import {
  Bus, Users, CheckCircle2, XCircle, Loader2, LogOut,
  MapPin, AlertTriangle, Wifi, WifiOff, ChevronDown, ChevronUp,
  Navigation, RefreshCw
} from 'lucide-react';

// ── Types ─────────────────────────────────────────────────────────────────────
interface Student {
  student_id: string; student_name: string; assignment_id: string;
  service_type: string;
  pickup_stop_id: string | null; pickup_stop: string | null; pickup_seq: number | null;
  drop_stop_id: string | null; drop_stop: string | null;
  last_event: string | null;
}
interface Stop {
  id: string; stop_name: string; sequence_number: number;
  scheduled_pickup_time: string | null; scheduled_drop_time: string | null;
}
interface Trip {
  id: string; trip_type: string; status: string; route_name: string;
  vehicle_id: string | null; vehicle_reg: string; scheduled_start: string | null;
  morning_start_time: string | null; afternoon_start_time: string | null;
  students: Student[];
  route_id: string | null;
}

// ── GPS queue persisted in localStorage ───────────────────────────────────────
function getQueue(): any[] {
  try { return JSON.parse(localStorage.getItem('gps_queue') || '[]'); } catch { return []; }
}
function setQueue(q: any[]) {
  try { localStorage.setItem('gps_queue', JSON.stringify(q.slice(-200))); } catch { }
}
function enqueue(point: any) { setQueue([...getQueue(), point]); }

export default function DriverDashboard() {
  const router = useRouter();
  const [data, setData] = useState<{ date: string; trips: Trip[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [marking, setMarking] = useState<string | null>(null);
  const [gpsActive, setGpsActive] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [lastGps, setLastGps] = useState<{ lat: number; lng: number; time: string } | null>(null);
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [expandedStop, setExpandedStop] = useState<string | null>(null);
  const watchRef = useRef<number | null>(null);
  const flushRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeTripRef = useRef<string | null>(null);
  const activeVehicleRef = useRef<string | null>(null);

  function token() { return localStorage.getItem('driver_token') || ''; }
  function driverName() { return localStorage.getItem('driver_name') || 'Driver'; }

  function logout() {
    stopGps();
    ['driver_token','driver_name','driver_id'].forEach(k => localStorage.removeItem(k));
    router.push('/transport/login');
  }

  async function authFetch(path: string, options: RequestInit = {}): Promise<Response> {
    const r = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: { ...((options.headers as Record<string,string>) || {}), Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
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

  useEffect(() => {
    if (!token()) { router.push('/transport/login'); return; }
    load();
    const handleOnline  = () => { setOnline(true);  flushQueue(); };
    const handleOffline = () => setOnline(false);
    window.addEventListener('online',  handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => { window.removeEventListener('online', handleOnline); window.removeEventListener('offline', handleOffline); stopGps(); };
  }, []);

  // Auto-expand first stop of an active trip
  useEffect(() => {
    if (!data) return;
    const active = data.trips.find(t => ['started','in_progress'].includes(t.status));
    if (active) {
      activeTripRef.current = active.id;
      activeVehicleRef.current = active.vehicle_id;
      // find first stop
      const firstStop = getStopsForTrip(active)[0];
      if (firstStop) setExpandedStop(firstStop.id);
    }
  }, [data?.trips?.map(t=>t.status).join()]);

  // ── GPS ──────────────────────────────────────────────────────────────────────

  function getStopsForTrip(trip: Trip): Stop[] {
    // Build a unique stop list from students
    const isPickup = trip.trip_type === 'morning_pickup';
    const stopMap = new Map<string, Stop>();
    for (const s of trip.students) {
      const id  = isPickup ? s.pickup_stop_id  : s.drop_stop_id;
      const name= isPickup ? s.pickup_stop     : s.drop_stop;
      const seq = isPickup ? s.pickup_seq ?? 99 : 99;
      if (id && name && !stopMap.has(id)) {
        stopMap.set(id, { id, stop_name: name, sequence_number: seq, scheduled_pickup_time: null, scheduled_drop_time: null });
      }
    }
    return [...stopMap.values()].sort((a, b) => a.sequence_number - b.sequence_number);
  }

  function studentsAtStop(trip: Trip, stopId: string): Student[] {
    const isPickup = trip.trip_type === 'morning_pickup';
    return trip.students.filter(s => isPickup ? s.pickup_stop_id === stopId : s.drop_stop_id === stopId);
  }

  function startGps() {
    if (!navigator.geolocation) { setGpsError('Geolocation not available on this device'); return; }
    setGpsError('');
    setGpsActive(true);
    watchRef.current = navigator.geolocation.watchPosition(
      pos => {
        const point = {
          latitude: pos.coords.latitude, longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy, speed: pos.coords.speed,
          heading: pos.coords.heading, recorded_at: new Date(pos.timestamp).toISOString(),
        };
        enqueue(point);
        setLastGps({ lat: pos.coords.latitude, lng: pos.coords.longitude, time: new Date(pos.timestamp).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}) });
        if (getQueue().length >= 3) flushQueue();
      },
      err => { setGpsError(err.message); },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 }
    );
    // Also flush every 15s even if no new GPS points
    flushRef.current = setInterval(flushQueue, 15000);
  }

  function stopGps() {
    if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
    if (flushRef.current !== null) clearInterval(flushRef.current);
    watchRef.current = null; flushRef.current = null;
    setGpsActive(false);
  }

  const flushQueue = useCallback(async () => {
    if (!navigator.onLine) return;
    const queue = getQueue();
    if (!queue.length || !activeTripRef.current || !activeVehicleRef.current) return;
    const batch = [...queue];
    setQueue([]); // optimistic clear
    try {
      const r = await authFetch('/api/v1/transport/driver/gps', {
        method: 'POST',
        body: JSON.stringify({ vehicle_id: activeVehicleRef.current, trip_id: activeTripRef.current, locations: batch }),
      });
      if (!r.ok) setQueue([...getQueue(), ...batch]); // re-queue on failure
    } catch { setQueue([...getQueue(), ...batch]); }
  }, []);

  // ── Trip actions ─────────────────────────────────────────────────────────────

  // Current device position at trip start — recorded as the trip's start point
  // (usually the school) and used as the route origin on the parent live map.
  function currentPosition(): Promise<{ latitude: number; longitude: number } | null> {
    return new Promise(resolve => {
      if (!navigator.geolocation) return resolve(null);
      navigator.geolocation.getCurrentPosition(
        p => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude }),
        () => resolve(null),
        { timeout: 5000, maximumAge: 30000, enableHighAccuracy: true }
      );
    });
  }

  async function startTrip(trip: Trip) {
    setMarking(trip.id);
    try {
      const pos = await currentPosition();
      const r = await authFetch(`/api/v1/transport/driver/trips/${trip.id}/start`, {
        method: 'POST',
        body: JSON.stringify({ latitude: pos?.latitude ?? null, longitude: pos?.longitude ?? null }),
      });
      if (r.ok) {
        activeTripRef.current  = trip.id;
        activeVehicleRef.current = trip.vehicle_id;
        setData(d => d ? { ...d, trips: d.trips.map(t => t.id === trip.id ? { ...t, status: 'started' } : t) } : d);
        startGps();
      } else { alert((await r.json()).error); }
    } catch { } finally { setMarking(null); }
  }

  async function completeTrip(trip: Trip) {
    const remarks = prompt('Any driver remarks for the trip report? (optional)') ?? '';
    setMarking(trip.id);
    try {
      await flushQueue(); // flush remaining GPS points before completing
      const r = await authFetch(`/api/v1/transport/driver/trips/${trip.id}/complete`, {
        method: 'POST', body: JSON.stringify({ driver_remarks: remarks }),
      });
      if (r.ok) {
        setData(d => d ? { ...d, trips: d.trips.map(t => t.id === trip.id ? { ...t, status: 'completed' } : t) } : d);
        stopGps();
        activeTripRef.current = null;
      } else { alert((await r.json()).error); }
    } catch { } finally { setMarking(null); }
  }

  async function markAttendance(tripId: string, studentId: string, eventType: string) {
    if (!['started','in_progress'].includes(data?.trips.find(t=>t.id===tripId)?.status || '')) {
      alert('Start the trip first'); return;
    }
    setMarking(studentId);
    try {
      let lat: number | null = null; let lng: number | null = null;
      await new Promise<void>(resolve => {
        navigator.geolocation.getCurrentPosition(
          p => { lat = p.coords.latitude; lng = p.coords.longitude; resolve(); },
          () => resolve(), { timeout: 3000 }
        );
      });
      const r = await authFetch('/api/v1/transport/driver/attendance', {
        method: 'POST',
        body: JSON.stringify({ trip_id: tripId, student_id: studentId, event_type: eventType, latitude: lat, longitude: lng }),
      });
      if (r.ok) {
        setData(d => d ? {
          ...d,
          trips: d.trips.map(t => t.id !== tripId ? t : {
            ...t, students: t.students.map(s => s.student_id === studentId ? { ...s, last_event: eventType } : s)
          })
        } : d);
      } else { alert((await r.json()).error); }
    } catch { } finally { setMarking(null); }
  }

  // ── Render ───────────────────────────────────────────────────────────────────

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
            <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style={{ background: '#1B4332' }}>
              <Bus size={18} className="text-white" />
            </div>
            <div>
              <p className="text-sm font-bold text-gray-900">{driverName()}</p>
              <p className="text-[10px] text-gray-400">Driver · {data?.date}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {/* GPS status indicator */}
            {gpsActive ? (
              <div className="flex items-center gap-1.5 bg-green-50 border border-green-200 rounded-lg px-2.5 py-1">
                <div className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                <span className="text-[10px] font-semibold text-green-700">GPS live</span>
              </div>
            ) : online ? (
              <Wifi size={15} className="text-gray-300" />
            ) : (
              <WifiOff size={15} className="text-amber-500" />
            )}
            <button onClick={load} className="p-2 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100">
              <RefreshCw size={14} />
            </button>
            <button onClick={logout} className="p-2 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100">
              <LogOut size={15} />
            </button>
          </div>
        </div>
        {/* GPS last fix */}
        {lastGps && (
          <div className="bg-green-50 border-t border-green-100 px-4 py-1.5 flex items-center gap-2">
            <Navigation size={10} className="text-green-500" />
            <span className="text-[10px] text-green-700">Last GPS: {lastGps.lat.toFixed(4)}, {lastGps.lng.toFixed(4)} at {lastGps.time}</span>
            {getQueue().length > 0 && <span className="text-[10px] text-amber-600 ml-auto">{getQueue().length} pts queued</span>}
          </div>
        )}
        {gpsError && (
          <div className="bg-amber-50 border-t border-amber-100 px-4 py-1.5 flex items-center gap-2">
            <AlertTriangle size={10} className="text-amber-500" />
            <span className="text-[10px] text-amber-700">GPS: {gpsError} — keep screen on while driving</span>
          </div>
        )}
        {!online && (
          <div className="bg-red-50 border-t border-red-100 px-4 py-1.5 flex items-center gap-2">
            <WifiOff size={10} className="text-red-500" />
            <span className="text-[10px] text-red-700">No internet — GPS points are queued and will sync when connected</span>
          </div>
        )}
      </header>

      <div className="max-w-2xl mx-auto px-4 py-5 space-y-4">
        {!data?.trips?.length ? (
          <div className="text-center py-16 bg-white rounded-2xl border border-gray-100">
            <Bus size={32} className="text-gray-200 mx-auto mb-3" />
            <p className="text-sm text-gray-400">No trips assigned for today.</p>
            <p className="text-xs text-gray-300 mt-1">Contact your school admin if you expected a trip.</p>
            <button onClick={load} className="mt-4 text-xs text-green-700 font-semibold hover:underline flex items-center gap-1 mx-auto">
              <RefreshCw size={11} /> Refresh
            </button>
          </div>
        ) : (
          data.trips.map(trip => {
            const isPickup = trip.trip_type === 'morning_pickup';
            const isActive = ['started','in_progress'].includes(trip.status);
            const stops    = getStopsForTrip(trip);

            return (
              <div key={trip.id} className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
                {/* Trip header */}
                <div className="px-5 py-4 border-b border-gray-100">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-gray-900">{trip.route_name || 'No route'}</h2>
                      <p className="text-xs text-gray-400 mt-0.5">
                        {isPickup ? 'Morning Pickup' : 'Afternoon Drop'} · {trip.vehicle_reg || '—'}
                      </p>
                    </div>
                    <span className={`text-xs px-3 py-1 rounded-full font-semibold shrink-0 ${
                      trip.status === 'completed'   ? 'bg-gray-100 text-gray-400' :
                      trip.status === 'cancelled'   ? 'bg-red-50 text-red-500' :
                      isActive                       ? 'bg-green-100 text-green-700' :
                      'bg-blue-50 text-blue-600'
                    }`}>{trip.status.replace(/_/g,' ')}</span>
                  </div>

                  {/* Controls */}
                  <div className="flex gap-2 mt-3">
                    {['scheduled','ready'].includes(trip.status) && (
                      <button onClick={() => startTrip(trip)} disabled={!!marking}
                        className="flex-1 py-3.5 rounded-xl text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60 transition-opacity"
                        style={{ background: '#1B4332' }}>
                        {marking === trip.id ? <Loader2 size={16} className="animate-spin" /> : <Bus size={16} />}
                        Start Trip
                      </button>
                    )}
                    {isActive && (
                      <button onClick={() => completeTrip(trip)} disabled={!!marking}
                        className="flex-1 py-3.5 rounded-xl text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
                        style={{ background: '#065F46' }}>
                        {marking === trip.id ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                        Complete Trip
                      </button>
                    )}
                    {trip.status === 'completed' && (
                      <div className="flex-1 py-3 rounded-xl bg-gray-50 text-gray-400 text-sm font-semibold text-center flex items-center justify-center gap-2">
                        <CheckCircle2 size={15} /> Trip Completed
                      </div>
                    )}
                  </div>
                </div>

                {/* Students grouped by stop */}
                {trip.students.length > 0 && (
                  <div>
                    <div className="px-5 py-2.5 bg-gray-50 border-b border-gray-100 flex items-center gap-2">
                      <Users size={12} className="text-gray-400" />
                      <p className="text-xs font-bold text-gray-500 uppercase tracking-wide">
                        {trip.students.length} Students · {stops.length} Stops
                      </p>
                    </div>

                    {stops.length === 0 ? (
                      // No stop info — flat list
                      <div className="divide-y divide-gray-50">
                        {trip.students.map(s => (
                          <StudentRow key={s.student_id} s={s} tripId={trip.id} isPickup={isPickup}
                            isActive={isActive} marking={marking} onMark={markAttendance} />
                        ))}
                      </div>
                    ) : (
                      // Grouped by stop
                      stops.map(stop => {
                        const studs = studentsAtStop(trip, stop.id);
                        if (!studs.length) return null;
                        const allDone = studs.every(s => s.last_event);
                        const isOpen  = expandedStop === stop.id;

                        return (
                          <div key={stop.id} className="border-b border-gray-50 last:border-0">
                            <button onClick={() => setExpandedStop(isOpen ? null : stop.id)}
                              className="w-full px-5 py-3 flex items-center gap-3 text-left hover:bg-gray-50 transition-colors">
                              <div className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${allDone ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                                {stop.sequence_number}
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-semibold text-gray-800 truncate">{stop.stop_name}</p>
                                <p className="text-[10px] text-gray-400">
                                  {studs.length} student{studs.length > 1 ? 's' : ''}
                                  {stop.scheduled_pickup_time && ` · ${stop.scheduled_pickup_time}`}
                                  {allDone && ' · Done'}
                                </p>
                              </div>
                              <MapPin size={12} className="text-gray-300 shrink-0" />
                              {isOpen ? <ChevronUp size={14} className="text-gray-400 shrink-0" /> : <ChevronDown size={14} className="text-gray-400 shrink-0" />}
                            </button>

                            {isOpen && (
                              <div className="divide-y divide-gray-50 bg-gray-50/40">
                                {studs.map(s => (
                                  <StudentRow key={s.student_id} s={s} tripId={trip.id} isPickup={isPickup}
                                    isActive={isActive} marking={marking} onMark={markAttendance} />
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

// ── Student row component ─────────────────────────────────────────────────────
function StudentRow({ s, tripId, isPickup, isActive, marking, onMark }: {
  s: Student; tripId: string; isPickup: boolean; isActive: boolean;
  marking: string | null; onMark: (tripId: string, studentId: string, event: string) => void;
}) {
  const boarded = s.last_event === 'boarded';
  const absent  = s.last_event === 'absent';
  const dropped = s.last_event === 'dropped';
  const done    = boarded || absent || dropped;

  return (
    <div className={`px-5 py-4 flex items-center gap-4 ${done ? 'opacity-60' : ''}`}>
      <div className="flex-1 min-w-0">
        <p className={`text-sm font-semibold ${done ? 'text-gray-400 line-through' : 'text-gray-900'}`}>
          {s.student_name}
        </p>
        {s.last_event && (
          <span className={`text-[10px] font-bold mt-0.5 inline-block capitalize ${
            boarded ? 'text-green-600' : absent ? 'text-red-500' : dropped ? 'text-blue-600' : 'text-gray-400'
          }`}>
            {s.last_event}
          </span>
        )}
      </div>

      {isActive && (
        <div className="flex gap-2 shrink-0">
          {isPickup && !boarded && !absent && (
            <>
              <button onClick={() => onMark(tripId, s.student_id, 'boarded')}
                disabled={marking === s.student_id}
                className="w-11 h-11 rounded-xl flex items-center justify-center text-white disabled:opacity-50 transition-opacity"
                style={{ background: '#1B4332' }} title="Mark Boarded">
                {marking === s.student_id ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={18} />}
              </button>
              <button onClick={() => onMark(tripId, s.student_id, 'absent')}
                disabled={marking === s.student_id}
                className="w-11 h-11 rounded-xl flex items-center justify-center bg-red-50 text-red-500 disabled:opacity-50" title="Mark Absent">
                <XCircle size={18} />
              </button>
            </>
          )}
          {!isPickup && boarded && !dropped && (
            <button onClick={() => onMark(tripId, s.student_id, 'dropped')}
              disabled={marking === s.student_id}
              className="px-4 h-11 rounded-xl text-white text-xs font-bold disabled:opacity-50"
              style={{ background: '#1d4ed8' }}>
              {marking === s.student_id ? '...' : 'Dropped'}
            </button>
          )}
          {!isPickup && !boarded && !absent && (
            <button onClick={() => onMark(tripId, s.student_id, 'absent')}
              disabled={marking === s.student_id}
              className="w-11 h-11 rounded-xl flex items-center justify-center bg-red-50 text-red-500 disabled:opacity-50" title="Absent">
              <XCircle size={18} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
