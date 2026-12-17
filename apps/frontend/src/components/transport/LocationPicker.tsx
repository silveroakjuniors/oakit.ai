'use client';
/**
 * LocationPicker — Google Maps based.
 * Map is restricted to a ~15km radius around the school (Seegehalli, Bengaluru).
 * Parent can search with Places Autocomplete (biased to school area) or tap map to drop a pin.
 * Draggable marker for fine-tuning.
 */
import { useState, useCallback, useRef } from 'react';
import {
  GoogleMap,
  Marker,
  StandaloneSearchBox,
  useJsApiLoader,
} from '@react-google-maps/api';
import { Loader2, Search } from 'lucide-react';

const LIBRARIES: ('places')[] = ['places'];

// ── School area — Seegehalli, Bengaluru ───────────────────────────────────────
// Adjust SCHOOL_CENTER if the school moves or for a different franchise school.
// BOUNDS restricts the map viewport to roughly a 20km box around the school.
const SCHOOL_CENTER = { lat: 12.9850, lng: 77.6450 }; // Seegehalli, Bengaluru
const SCHOOL_BOUNDS = {
  north: SCHOOL_CENTER.lat + 0.18,  // ~20km north
  south: SCHOOL_CENTER.lat - 0.18,  // ~20km south
  east:  SCHOOL_CENTER.lng + 0.22,  // ~20km east
  west:  SCHOOL_CENTER.lng - 0.22,  // ~20km west
};

const mapContainerStyle = { width: '100%', height: '300px', borderRadius: '12px', overflow: 'hidden' };

interface Props {
  onSubmit: (lat: number, lng: number, address: string, landmark: string) => void;
  saving: boolean;
}

export default function LocationPicker({ onSubmit, saving }: Props) {
  const { isLoaded } = useJsApiLoader({
    googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY || '',
    libraries: LIBRARIES,
  });

  const [center, setCenter]     = useState(SCHOOL_CENTER);
  const [markerPos, setMarkerPos] = useState<{ lat: number; lng: number } | null>(null);
  const [address, setAddress]   = useState('');
  const [landmark, setLandmark] = useState('');
  const searchBoxRef = useRef<google.maps.places.SearchBox | null>(null);
  const mapRef       = useRef<google.maps.Map | null>(null);

  const onMapLoad = useCallback((map: google.maps.Map) => {
    mapRef.current = map;
    // Try to centre on user's GPS; fall back to school if denied or out of bounds
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(pos => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        // Only use GPS if it's within the allowed bounds
        if (
          loc.lat > SCHOOL_BOUNDS.south && loc.lat < SCHOOL_BOUNDS.north &&
          loc.lng > SCHOOL_BOUNDS.west  && loc.lng < SCHOOL_BOUNDS.east
        ) {
          setCenter(loc);
          map.panTo(loc);
        }
      }, () => {/* keep school default */});
    }
    // Restrict panning/zoom to the school area
    map.setOptions({
      restriction: {
        latLngBounds: SCHOOL_BOUNDS,
        strictBounds: false, // allow slight pan beyond but snap back
      },
      minZoom: 11,
    });
  }, []);

  const onMapClick = useCallback((e: google.maps.MapMouseEvent) => {
    if (!e.latLng) return;
    const pos = { lat: e.latLng.lat(), lng: e.latLng.lng() };
    setMarkerPos(pos);
    reverseGeocode(pos.lat, pos.lng);
  }, []);

  const onMarkerDrag = useCallback((e: google.maps.MapMouseEvent) => {
    if (!e.latLng) return;
    const pos = { lat: e.latLng.lat(), lng: e.latLng.lng() };
    setMarkerPos(pos);
    reverseGeocode(pos.lat, pos.lng);
  }, []);

  const onSearchBoxLoad = (ref: google.maps.places.SearchBox) => { searchBoxRef.current = ref; };

  const onPlacesChanged = () => {
    const places = searchBoxRef.current?.getPlaces();
    if (!places?.length) return;
    const place = places[0];
    const loc = place.geometry?.location;
    if (!loc) return;
    const pos = { lat: loc.lat(), lng: loc.lng() };
    setMarkerPos(pos);
    setCenter(pos);
    mapRef.current?.panTo(pos);
    setAddress(place.formatted_address || place.name || '');
  };

  async function reverseGeocode(lat: number, lng: number) {
    try {
      const geocoder = new google.maps.Geocoder();
      const result = await geocoder.geocode({ location: { lat, lng } });
      if (result.results[0]) setAddress(result.results[0].formatted_address);
    } catch { /* ignore */ }
  }

  if (!isLoaded) return (
    <div className="flex items-center justify-center h-32 gap-2 text-gray-400">
      <Loader2 size={16} className="animate-spin" /> Loading map...
    </div>
  );

  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-500">
        Search for your address or tap the map to drop a pin. Drag the pin to fine-tune.
      </p>

      {/* Search box — results biased toward school area */}
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10" />
        <StandaloneSearchBox
          onLoad={onSearchBoxLoad}
          onPlacesChanged={onPlacesChanged}
          bounds={SCHOOL_BOUNDS}
        >
          <input
            type="text"
            placeholder="Search address or locality..."
            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-green-100"
          />
        </StandaloneSearchBox>
      </div>

      {/* Map */}
      <GoogleMap
        mapContainerStyle={mapContainerStyle}
        center={center}
        zoom={14}
        onLoad={onMapLoad}
        onClick={onMapClick}
        options={{
          streetViewControl: false,
          mapTypeControl: false,
          fullscreenControl: false,
          zoomControl: true,
        }}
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

      {/* Confirmed address */}
      {markerPos && (
        <div className="bg-green-50 border border-green-200 rounded-xl px-3 py-2.5">
          <p className="text-[10px] font-semibold text-green-700 uppercase tracking-wide mb-0.5">Selected location</p>
          <p className="text-xs text-gray-800">{address || `${markerPos.lat.toFixed(5)}, ${markerPos.lng.toFixed(5)}`}</p>
        </div>
      )}

      {/* Landmark */}
      {markerPos && (
        <input
          type="text"
          value={landmark}
          onChange={e => setLandmark(e.target.value)}
          placeholder="Landmark (optional) — e.g. Near Apollo Pharmacy, Blue gate"
          className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none"
        />
      )}

      {/* Submit */}
      <button
        onClick={() => markerPos && onSubmit(markerPos.lat, markerPos.lng, address, landmark)}
        disabled={saving || !markerPos}
        className="w-full py-3 rounded-xl text-white font-semibold text-sm disabled:opacity-50 flex items-center justify-center gap-2"
        style={{ background: '#1B4332' }}
      >
        {saving ? <><Loader2 size={14} className="animate-spin" /> Submitting...</> : 'Submit for Approval'}
      </button>

      {!markerPos && (
        <p className="text-xs text-gray-400 text-center">Tap anywhere on the map to place your pin</p>
      )}
    </div>
  );
}
