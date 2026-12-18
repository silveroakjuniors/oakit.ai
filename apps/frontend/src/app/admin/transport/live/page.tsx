'use client';
import { useState, useEffect, useRef } from 'react';
import { apiGet } from '@/lib/api';
import { getToken } from '@/lib/auth';
import { Loader2, Bus, AlertTriangle, Wifi, WifiOff } from 'lucide-react';
import dynamic from 'next/dynamic';

// Leaflet must be loaded client-side only (uses window)
const LiveMap = dynamic(() => import('@/components/transport/LiveMap'), { ssr: false, loading: () => <div className="w-full h-96 rounded-2xl bg-gray-100 animate-pulse" /> });

interface VehicleLocation {
  vehicle_id: string; registration_number: string; driver_name: string;
  latitude: number; longitude: number; speed: number; heading: number;
  trip_id: string; trip_type: string; trip_status: string; route_name: string;
  seconds_since_update: number;
}

export default function LiveTrackingPage() {
  const token = getToken() || '';
  const [vehicles, setVehicles] = useState<VehicleLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  async function refresh() {
    const data = await apiGet<VehicleLocation[]>('/api/v1/admin/transport/live', token).catch(() => []);
    setVehicles(data as VehicleLocation[]);
    setLoading(false);
  }

  useEffect(() => {
    refresh();
    intervalRef.current = setInterval(refresh, 15000); // refresh every 15s
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [token]);

  const stale = (v: VehicleLocation) => v.seconds_since_update > 120;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Live Tracking</h1>
          <p className="text-xs text-gray-400 mt-0.5">Auto-refreshes every 15 seconds</p>
        </div>
        <button onClick={refresh} className="text-xs text-gray-500 hover:text-gray-800 px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50">Refresh</button>
      </div>

      {loading ? (
        <div className="flex justify-center py-16 text-gray-400 gap-2"><Loader2 size={16} className="animate-spin" /> Loading...</div>
      ) : (
        <div className="grid md:grid-cols-3 gap-5">
          {/* Vehicle list */}
          <div className="space-y-2">
            {vehicles.length === 0 && (
              <div className="text-center py-10 bg-white rounded-2xl border border-gray-100">
                <p className="text-sm text-gray-400">No active vehicles with GPS data.</p>
                <p className="text-xs text-gray-300 mt-1">Vehicles appear here once a driver starts a trip and submits a GPS update.</p>
              </div>
            )}
            {vehicles.map(v => (
              <button key={v.vehicle_id} onClick={() => setSelected(v.vehicle_id === selected ? null : v.vehicle_id)}
                className={`w-full p-4 rounded-2xl border text-left transition-all ${v.vehicle_id === selected ? 'border-green-400 bg-green-50' : 'bg-white border-gray-100 hover:border-gray-200'}`}>
                <div className="flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${stale(v) ? 'bg-amber-50' : 'bg-green-50'}`}>
                    <Bus size={16} style={{ color: stale(v) ? '#d97706' : '#1B4332' }} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-bold text-gray-900">{v.registration_number}</p>
                      {stale(v)
                        ? <WifiOff size={12} className="text-amber-500" />
                        : <Wifi size={12} className="text-green-500" />}
                    </div>
                    <p className="text-xs text-gray-500 truncate">{v.driver_name || '—'}</p>
                    {v.route_name && <p className="text-[10px] text-gray-400 truncate">{v.route_name}</p>}
                  </div>
                  <div className="text-right shrink-0">
                    {v.trip_status && (
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${v.trip_status === 'completed' ? 'bg-gray-100 text-gray-500' : 'bg-green-100 text-green-700'}`}>
                        {v.trip_status.replace('_',' ')}
                      </span>
                    )}
                    <p className="text-[10px] text-gray-400 mt-0.5">
                      {stale(v) ? <span className="text-amber-600">{Math.floor(v.seconds_since_update / 60)}m ago</span> : `${v.seconds_since_update}s ago`}
                    </p>
                  </div>
                </div>
              </button>
            ))}
          </div>

          {/* Map */}
          <div className="md:col-span-2">
            <div className="rounded-2xl overflow-hidden border border-gray-100" style={{ height: 480 }}>
              <LiveMap vehicles={vehicles} selected={selected} onSelect={setSelected} />
            </div>
            {selected && (() => {
              const v = vehicles.find(x => x.vehicle_id === selected);
              if (!v) return null;
              return (
                <div className={`mt-3 p-4 rounded-2xl border ${stale(v) ? 'bg-amber-50 border-amber-200' : 'bg-green-50 border-green-200'}`}>
                  {stale(v) && (
                    <div className="flex items-center gap-2 text-amber-700 text-xs mb-2">
                      <AlertTriangle size={13} /> GPS signal lost — last seen {Math.floor(v.seconds_since_update / 60)} minutes ago
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-x-6 gap-y-0.5 text-xs">
                    <p><span className="text-gray-400">Vehicle: </span><span className="font-semibold">{v.registration_number}</span></p>
                    <p><span className="text-gray-400">Driver: </span><span className="font-semibold">{v.driver_name || '—'}</span></p>
                    <p><span className="text-gray-400">Route: </span><span className="font-semibold">{v.route_name || '—'}</span></p>
                    <p><span className="text-gray-400">Speed: </span><span className="font-semibold">{v.speed ? `${v.speed} km/h` : '—'}</span></p>
                    <p><span className="text-gray-400">Lat/Lng: </span><span className="font-semibold">{Number(v.latitude).toFixed(5)}, {Number(v.longitude).toFixed(5)}</span></p>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
