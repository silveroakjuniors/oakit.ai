'use client';
import { useState, useEffect } from 'react';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Loader2 } from 'lucide-react';

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl:       'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl:     'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

function ClickableMap({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: e => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}

async function reverseGeocode(lat: number, lng: number): Promise<string> {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`, {
      headers: { 'Accept-Language': 'en' }
    });
    const d = await r.json();
    return d.display_name || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  } catch { return `${lat.toFixed(5)}, ${lng.toFixed(5)}`; }
}

export default function LocationPicker({ onSubmit, saving }: {
  onSubmit: (lat: number, lng: number, address: string, landmark: string) => void;
  saving: boolean;
}) {
  const [pos, setPos] = useState<[number, number] | null>(null);
  const [address, setAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [geocoding, setGeocoding] = useState(false);
  const [center, setCenter] = useState<[number, number]>([12.9716, 77.5946]);

  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(p => {
        setCenter([p.coords.latitude, p.coords.longitude]);
      });
    }
  }, []);

  async function pick(lat: number, lng: number) {
    setPos([lat, lng]);
    setGeocoding(true);
    const a = await reverseGeocode(lat, lng);
    setAddress(a);
    setGeocoding(false);
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-500">Tap on the map to drop a pin at your exact pickup/drop location.</p>
      <div className="rounded-xl overflow-hidden border border-gray-200" style={{ height: 280 }}>
        <MapContainer center={center} zoom={14} style={{ width: '100%', height: '100%' }}>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <ClickableMap onPick={pick} />
          {pos && <Marker position={pos} />}
        </MapContainer>
      </div>

      {pos && (
        <>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Address</label>
            <div className="relative">
              <input type="text" value={address} onChange={e => setAddress(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm pr-8"
                placeholder="Address will auto-fill" />
              {geocoding && <Loader2 size={12} className="animate-spin absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" />}
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Landmark (optional)</label>
            <input type="text" value={landmark} onChange={e => setLandmark(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm"
              placeholder="e.g. Near Apollo Pharmacy, Blue gate" />
          </div>
          <button onClick={() => onSubmit(pos[0], pos[1], address, landmark)} disabled={saving || !address}
            className="w-full py-3 rounded-xl text-white font-semibold text-sm disabled:opacity-50 flex items-center justify-center gap-2"
            style={{ background: '#1B4332' }}>
            {saving ? <><Loader2 size={14} className="animate-spin" /> Submitting...</> : 'Submit Location for Approval'}
          </button>
        </>
      )}

      {!pos && (
        <p className="text-xs text-gray-400 text-center py-2">Tap anywhere on the map to place your pin</p>
      )}
    </div>
  );
}
