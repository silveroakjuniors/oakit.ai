'use client';
/**
 * Parent Transportation
 * Flow: parent pins pickup location -> submitted for approval -> map hidden,
 * "waiting for approval" shown -> admin approves -> live vehicle tracking shown.
 */
import { useState, useEffect } from 'react';
import { apiGet, apiPost } from '@/lib/api';
import { getToken } from '@/lib/auth';
import {
  Bus, MapPin, CheckCircle2, Loader2, AlertTriangle, Navigation,
  Clock, ShieldCheck, MessageSquareWarning, MapPinned,
} from 'lucide-react';
import dynamic from 'next/dynamic';

const LocationPicker = dynamic(() => import('@/components/transport/LocationPicker'), { ssr: false,
  loading: () => <div className="w-full h-64 rounded-xl bg-gray-100 animate-pulse" /> });
const LiveTrackingMap = dynamic(() => import('@/components/transport/LiveTrackingMap'), { ssr: false,
  loading: () => <div className="w-full rounded-xl bg-gray-100 animate-pulse" style={{ height: 300 }} /> });

interface Assignment {
  student_id: string; student_name: string; route_name: string;
  vehicle_reg: string; driver_name: string; driver_phone: string;
  pickup_stop: string; scheduled_pickup_time: string;
  service_type: string; status: string; todays_trip_status: string;
  location_status: string | null; location_address: string | null;
}
interface SubmittedLocation {
  id: string; student_id: string; student_name: string;
  formatted_address: string; landmark: string;
  status: string; review_notes: string; created_at: string;
  latitude: number | string; longitude: number | string;
}
function kmBetween(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371, toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat), dLng = toRad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
interface Tracking {
  vehicle: { registration_number: string; driver_name: string; driver_phone: string; pickup_stop: string; scheduled_pickup_time: string; };
  location: { latitude: number; longitude: number; speed: number; heading?: number; recorded_at: string; seconds_since_update: number; trip_status: string; } | null;
  stale: boolean;
  trip_type?: string;
  destination: { latitude: number; longitude: number; label: string; address?: string } | null;
  origin: { latitude: number; longitude: number; label?: string } | null;
  student_status: { event_type: string; event_time: string } | null;
}

export default function ParentTransportPage() {
  const token = getToken() || '';
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [locations, setLocations] = useState<SubmittedLocation[]>([]);
  const [tracking, setTracking] = useState<Record<string, Tracking>>({});
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'status' | 'location'>('status');
  const [locationStudentId, setLocationStudentId] = useState<string | null>(null);
  const [savingLocation, setSavingLocation] = useState(false);
  const [submitError, setSubmitError] = useState('');

  function loadAssignments() {
    return apiGet<Assignment[]>('/api/v1/parent/transport', token)
      .then(setAssignments).catch(() => {});
  }
  function loadLocations() {
    return apiGet<SubmittedLocation[]>('/api/v1/parent/transport/location', token)
      .then(setLocations).catch(() => {});
  }

  useEffect(() => {
    Promise.all([loadAssignments(), loadLocations()])
      .finally(() => setLoading(false));
  }, [token]);

  // Refresh approval state periodically so an admin approval reflects without reload
  useEffect(() => {
    const iv = setInterval(() => { loadAssignments(); loadLocations(); }, 30000);
    return () => clearInterval(iv);
  }, [token]);

  async function loadTracking(studentId: string) {
    const t = await apiGet<Tracking>(`/api/v1/parent/transport/tracking?student_id=${studentId}`, token).catch(() => null);
    if (t) setTracking(prev => ({ ...prev, [studentId]: t }));
  }

  // Poll vehicle tracking only for enrolled children whose location is approved
  const approvedStudentIds = assignments
    .map(a => (a.location_status === 'approved' || latestLocation(a.student_id)?.status === 'approved') ? a.student_id : null)
    .filter(Boolean) as string[];

  useEffect(() => {
    approvedStudentIds.forEach(loadTracking);
    const iv = setInterval(() => { approvedStudentIds.forEach(loadTracking); }, 20000);
    return () => clearInterval(iv);
  }, [approvedStudentIds.join()]);

  function latestLocation(studentId: string): SubmittedLocation | undefined {
    return locations.find(l => l.student_id === studentId);
  }

  async function submitLocation(studentId: string, lat: number, lng: number, address: string, landmark: string) {
    setSavingLocation(true);
    setSubmitError('');
    try {
      await apiPost('/api/v1/parent/transport/location', {
        student_id: studentId, latitude: lat, longitude: lng,
        formatted_address: address, landmark, location_type: 'both',
      }, token);
      setLocationStudentId(null);
      await Promise.all([loadAssignments(), loadLocations()]);
    } catch (e: any) {
      setSubmitError(e.message || 'Could not submit location. Please try again.');
    } finally { setSavingLocation(false); }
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
            {t === 'status' ? 'Track Vehicle' : 'Pickup Location'}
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
            const locApproved = a.location_status === 'approved' || latestLocation(a.student_id)?.status === 'approved';
            const locPending = a.location_status === 'pending' || latestLocation(a.student_id)?.status === 'pending';
            const loc = latestLocation(a.student_id);
            return (
              <div key={a.student_id} className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-100">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-gray-900">{a.student_name}</h3>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${a.status === 'active' ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                      {a.status || 'not enrolled'}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 mt-2 text-xs text-gray-500">
                    <span className="flex items-center gap-1"><Bus size={11} />{a.vehicle_reg || 'â€”'}</span>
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

                {/* Vehicle tracking â€” only after the pickup location is approved */}
                {locApproved && tr?.location && (() => {
                  const vLat = Number(tr.location.latitude), vLng = Number(tr.location.longitude);
                  const pin = latestLocation(a.student_id);
                  const pinLat = pin ? Number(pin.latitude) : null;
                  const pinLng = pin ? Number(pin.longitude) : null;
                  const km = pinLat != null && pinLng != null ? kmBetween(pinLat, pinLng, vLat, vLng) : null;
                  const dest = tr.destination
                    ? { latitude: Number(tr.destination.latitude), longitude: Number(tr.destination.longitude),
                        label: tr.destination.label, address: tr.destination.address }
                    : null;
                  return (
                  <div className="border-t border-gray-100">
                    {/* In-app live map â€” bus marker plus destination pin, no Google Maps handoff */}
                    <LiveTrackingMap
                      bus={{
                        latitude: vLat, longitude: vLng,
                        speed: tr.location.speed, heading: (tr.location as any).heading,
                        stale: tr.stale, label: a.vehicle_reg,
                      }}
                      destination={dest}
                      origin={tr.origin
                        ? { latitude: Number(tr.origin.latitude), longitude: Number(tr.origin.longitude) }
                        : null}
                      height={300}
                    />
                    <div className="px-5 py-3">
                      {km != null && (
                        <p className="text-[11px] text-gray-500">
                          Vehicle is about {km.toFixed(1)} km from your pickup location
                          {Number(tr.location.speed) > 0 ? ` Â· moving at ${Math.round(Number(tr.location.speed) * 3.6)} km/h` : ''}
                        </p>
                      )}
                      {tr.stale && (
                        <div className="flex items-center gap-1.5 mt-1 text-[10px] text-amber-600">
                          <AlertTriangle size={10} />
                          Signal lost â€” {Math.floor(tr.location.seconds_since_update / 60)}m ago
                        </div>
                      )}
                    </div>
                  </div>
                  );
                })()}
                {locApproved && !tr?.location && a.status === 'active' && (
                  <div className="px-5 py-3 border-t border-gray-100">
                    <p className="text-xs text-gray-400">Vehicle location not available yet. Trip may not have started.</p>
                  </div>
                )}

                {/* Location not approved yet â€” tracking stays hidden */}
                {!locApproved && (a.status === 'active' || locPending) && (
                  <div className="px-5 py-4 border-t border-gray-100 bg-amber-50/60">
                    <div className="flex items-start gap-3">
                      {locPending
                        ? <Clock size={15} className="text-amber-500 shrink-0 mt-0.5" />
                        : <MapPinned size={15} className="text-amber-500 shrink-0 mt-0.5" />}
                      <div className="flex-1">
                        <p className="text-xs font-semibold text-gray-800">
                          {locPending ? 'Pickup location submitted â€” waiting for the school to approve' : 'Live tracking is not enabled yet'}
                        </p>
                        <p className="text-[11px] text-gray-500 mt-0.5">
                          {locPending
                            ? 'Your pickup location has been submitted to the school. Once approved, the live bus map will appear here automatically.'
                            : 'Set your pickup location so the school admin can approve it and enable vehicle tracking for your child.'}
                        </p>
                        {!locPending && (
                          <button onClick={() => setTab('location')}
                            className="mt-2 px-3 py-1.5 rounded-xl text-white text-[11px] font-semibold" style={{ background: '#1B4332' }}>
                            Set Pickup Location
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {tab === 'location' && (
        <div className="space-y-4">
          {submitError && (
            <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-center gap-2 text-sm text-red-700">
              <AlertTriangle size={15} /> {submitError}
            </div>
          )}
          <p className="text-xs text-gray-500">
            Select the child and drop a pin at your pickup/drop location. The school will review and approve it.
            Vehicle tracking becomes available once the location is approved.
          </p>

          {assignments.map(a => {
            const loc = latestLocation(a.student_id);
            const pending = loc?.status === 'pending' || a.location_status === 'pending';
            const approved = loc?.status === 'approved' || a.location_status === 'approved';
            const needsRevision = loc && ['rejected', 'change_requested'].includes(loc.status);

            return (
              <div key={a.student_id} className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
                <div className="px-5 py-4 flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-gray-900">{a.student_name}</h3>
                    <p className="text-xs text-gray-400 mt-0.5">
                      {pending ? 'Location submitted â€” school admin will review and approve it'
                        : approved ? 'The location submitted by you is approved'
                        : needsRevision ? 'Location needs changes â€” edit your current location'
                        : 'Tap to set your pickup location'}
                    </p>
                  </div>
                  {approved && (
                    <div className="flex gap-2 shrink-0">
                      <button onClick={() => setLocationStudentId(locationStudentId === a.student_id ? null : a.student_id)}
                        className="px-4 py-2 rounded-xl border border-gray-200 text-gray-700 text-xs font-semibold">
                        {locationStudentId === a.student_id ? 'Cancel' : 'Edit Current Location'}
                      </button>
                      <button onClick={() => setTab('status')}
                        className="px-4 py-2 rounded-xl text-white text-xs font-semibold flex items-center gap-1.5" style={{ background: '#1B4332' }}>
                        <Navigation size={12} /> Track Vehicle
                      </button>
                    </div>
                  )}
                  {!pending && !approved && (
                    <button onClick={() => setLocationStudentId(locationStudentId === a.student_id ? null : a.student_id)}
                      className="px-4 py-2 rounded-xl text-white text-xs font-semibold shrink-0" style={{ background: '#1B4332' }}>
                      {locationStudentId === a.student_id ? 'Cancel' : (needsRevision || loc ? 'Edit Current Location' : 'Set Location')}
                    </button>
                  )}
                </div>

                {/* Waiting for approval â€” map widget hidden */}
                {pending && loc && (
                  <div className="border-t border-gray-100 px-5 py-4 bg-amber-50/60">
                    <div className="flex items-start gap-3">
                      <Clock size={16} className="text-amber-500 shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <p className="text-xs font-bold text-gray-800">Pickup location submitted â€” waiting for the school to approve</p>
                        <p className="text-[11px] text-gray-500 mt-0.5">
                          {new Date(loc.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} Â· {new Date(loc.created_at).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})}
                        </p>
                        <div className="flex items-start gap-1.5 mt-2">
                          <MapPin size={12} className="text-green-600 mt-0.5 shrink-0" />
                          <p className="text-xs text-gray-700">{loc.formatted_address || `${Number(loc.latitude).toFixed(5)}, ${Number(loc.longitude).toFixed(5)}`}</p>
                        </div>
                        {loc.landmark && <p className="text-[11px] text-gray-400 mt-0.5">Landmark: {loc.landmark}</p>}
                        <p className="text-[11px] text-gray-400 mt-2">The school admin will review your location and approve it. The live bus map appears automatically once he approves.</p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Approved â€” show confirmation, no map widget */}
                {approved && (loc || a.location_address) && (
                  <div className="border-t border-gray-100 px-5 py-4 bg-green-50/60">
                    <div className="flex items-start gap-3">
                      <ShieldCheck size={16} className="text-green-600 shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <p className="text-xs font-bold text-gray-800">Location approved</p>
                        <div className="flex items-start gap-1.5 mt-1.5">
                          <MapPin size={12} className="text-green-600 mt-0.5 shrink-0" />
                          <p className="text-xs text-gray-700">{loc?.formatted_address || a.location_address}</p>
                        </div>
                        <p className="text-[11px] text-gray-500 mt-1.5">
                          The location submitted by you is approved. If there is any change in your location, please update your new location using "Edit Current Location".
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Rejected / change requested â€” show school note and allow re-submission */}
                {needsRevision && loc && (
                  <div className="border-t border-gray-100 px-5 py-4 bg-blue-50/50">
                    <div className="flex items-start gap-3">
                      <MessageSquareWarning size={16} className="text-blue-500 shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <p className="text-xs font-bold text-gray-800">
                          {loc.status === 'rejected' ? 'Location rejected' : 'School requested a change'}
                        </p>
                        {loc.review_notes && <p className="text-[11px] text-gray-600 mt-1">Note from school: {loc.review_notes}</p>}
                        <p className="text-[11px] text-gray-400 mt-1">Use "Edit Current Location" to submit a corrected location.</p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Map widget only while setting or editing a location â€” never while a submission is pending */}
                {locationStudentId === a.student_id && !pending && (
                  <div className="border-t border-gray-100 p-4">
                    <LocationPicker
                      onSubmit={(lat, lng, address, landmark) => submitLocation(a.student_id, lat, lng, address, landmark)}
                      saving={savingLocation}
                      initialLat={loc?.latitude !== undefined ? Number(loc.latitude) : undefined}
                      initialLng={loc?.longitude !== undefined ? Number(loc.longitude) : undefined}
                      initialAddress={loc?.formatted_address}
                      initialLandmark={loc?.landmark}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}


