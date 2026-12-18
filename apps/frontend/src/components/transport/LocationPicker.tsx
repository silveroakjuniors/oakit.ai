'use client';
/**
 * LocationPicker — Google Maps, no deprecated Places widgets.
 * Address search uses the Geocoding API (a simple fetch call).
 * Parent can also tap the map to drop a pin or drag to fine-tune.
 */
import { useState, useCallback, useRef } from 'react';
import { GoogleMap, Marker, useJsApiLoader } from '@react-google-maps/api';
import { Loader2, Search } from 'lucide-react';

// NO 'places' library — avoids all deprecated widget warnings
const LIBRARIES: never[] = [];

const SCHOOL_CENTER = { lat: 12.9850, lng: 77.6450 }; // Seegehalli, Bengaluru
const SCHOOL_BOUNDS = {
  north: SCHOOL_CENTER.lat + 0.18,
  south: SCHOOL_CENTER.lat - 0.18,
  east:  SCHOOL_CENTER.lng + 0.22,
  west:  SCHOOL_CENTER.lng - 0.22,
};
const MAP_STYLE = { width: '100%', height: '300px', borderRadius: '12px', overflow: 'hidden' };

interface Props {
  onSubmit: (lat: number, lng: number, address: string, landmark: string) => void;
  saving: boolean;
}

export default function LocationPicker({ onSubmit, saving }: Props) {
  const { isLoaded } = useJsApiLoader({
    googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY || '',
    libraries: LIBRARIES as any,
  });

  const [center, setCenter]       = useState(SCHOOL_CENTER);
  const [markerPos, setMarkerPos] = useState<{ lat: number; lng: number } | null>(null);
  const [address, setAddress]     = useState('');
  const [searchText, setSearchText] = useState('');
  const [landmark, setLandmark]   = useState('');
  const [searching, setSearching] = useState(false);
  const mapRef = useRef<google.maps.Map | null>(null);

  const onMapLoad = useCallback((map: google.maps.Map) => {
    mapRef.current = map;
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(pos => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        if (loc.lat > SCHOOL_BOUNDS.south && loc.lat < SCHOOL_BOUNDS.north &&
            loc.lng > SCHOOL_BOUNDS.west  && loc.lng < SCHOOL_BOUNDS.east) {
          setCenter(loc);
          map.panTo(loc);
        }
      }, () => {});
    }
    map.setOptions({ restriction: { latLngBounds: SCHOOL_BOUNDS, strictBounds: false }, minZoom: 11 });
  }, []);

  // Geocode a typed address string → move pin to result
  async function searchAddress() {
    if (!searchText.trim()) return;
    setSearching(true);
    try {
      const geocoder = new google.maps.Geocoder();
      const result = await geocoder.geocode({
        address: searchText + ', Bengaluru, Karnataka, India',
        bounds: SCHOOL_BOUNDS,
      });
      if (result.results[0]?.geometry?.location) {
        const loc = result.results[0].geometry.location;
        const pos = { lat: loc.lat(), lng: loc.lng() };
        setMarkerPos(pos);
        setCenter(pos);
        mapRef.current?.panTo(pos);
        setAddress(result.results[0].formatted_address);
      } else {
        alert('Address not found. Try a more specific address or tap on the map.');
      }
    } catch { alert('Could not search address. Please tap on the map instead.'); }
    finally { setSearching(false); }
  }

  // Tap on map → drop pin
  const onMapClick = useCallback((e: google.maps.MapMouseEvent) => {
    if (!e.latLng) return;
    const pos = { lat: e.latLng.lat(), lng: e.latLng.lng() };
    setMarkerPos(pos);
    reverseGeocode(pos.lat, pos.lng);
  }, []);

  // Drag pin → update address
  const onMarkerDrag = useCallback((e: google.maps.MapMouseEvent) => {
    if (!e.latLng) return;
    const pos = { lat: e.latLng.lat(), lng: e.latLng.lng() };
    setMarkerPos(pos);
    reverseGeocode(pos.lat, pos.lng);
  }, []);

  async function reverseGeocode(lat: number, lng: number) {
    try {
      const r = await new google.maps.Geocoder().geocode({ location: { lat, lng } });
      if (r.results[0]) { setAddress(r.results[0].formatted_address); setSearchText(r.results[0].formatted_address); }
    } catch {}
  }

  if (!isLoaded) return (
    <div className="flex items-center justify-center h-32 gap-2 text-gray-400">
      <Loader2 size={16} className="animate-spin" /> Loading map...
    </div>
  );

  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-500">Type your area/address and click Search, or tap the map to drop a pin. Drag the pin to fine-tune.</p>

      {/* Address search using Geocoding API — no deprecated widgets */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={searchText}
            onChange={e => setSearchText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') searchAddress(); }}
            placeholder="e.g. Seegehalli, Whitefield, Marathahalli..."
            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-green-100"
          />
        </div>
        <button
          onClick={searchAddress}
          disabled={searching || !searchText.trim()}
          className="px-4 py-2.5 rounded-xl text-white text-xs font-semibold disabled:opacity-50 shrink-0 flex items-center gap-1.5"
          style={{ background: '#1B4332' }}
        >
          {searching ? <Loader2 size={12} className="animate-spin" /> : <Search size={12} />}
          {searching ? '...' : 'Search'}
        </button>
      </div>

      {/* Map */}
      <GoogleMap
        mapContainerStyle={MAP_STYLE}
        center={center}
        zoom={14}
        onLoad={onMapLoad}
        onClick={onMapClick}
        options={{ streetViewControl: false, mapTypeControl: false, fullscreenControl: false }}
      >
        {markerPos && (
          <Marker
            position={markerPos}
            draggable
            onDragEnd={onMarkerDrag}
            animation={google.maps.Animation.DROP}
          />
        )}
      </GoogleMap>

      {markerPos && (
        <div className="bg-green-50 border border-green-200 rounded-xl px-3 py-2.5">
          <p className="text-[10px] font-semibold text-green-700 uppercase tracking-wide mb-0.5">Pin location</p>
          <p className="text-xs text-gray-800">{address || `${markerPos.lat.toFixed(5)}, ${markerPos.lng.toFixed(5)}`}</p>
        </div>
      )}

      {markerPos && (
        <input
          type="text"
          value={landmark}
          onChange={e => setLandmark(e.target.value)}
          placeholder="Landmark (optional) — e.g. Near Apollo Pharmacy, Blue gate"
          className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none"
        />
      )}

      <button
        onClick={() => markerPos && onSubmit(markerPos.lat, markerPos.lng, address, landmark)}
        disabled={saving || !markerPos}
        className="w-full py-3 rounded-xl text-white font-semibold text-sm disabled:opacity-50 flex items-center justify-center gap-2"
        style={{ background: '#1B4332' }}
      >
        {saving ? <><Loader2 size={14} className="animate-spin" /> Submitting...</> : 'Submit for Approval'}
      </button>

      {!markerPos && (
        <p className="text-xs text-gray-400 text-center">Search an address or tap on the map to place your pin</p>
      )}
    </div>
  );
}
