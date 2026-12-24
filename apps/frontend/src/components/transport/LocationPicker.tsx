'use client';
/**
 * LocationPicker — Google Maps + Places API (New) via REST fetch.
 * No Web Components, no deprecated widgets, works on all devices.
 *
 * - Opens centred on user's GPS location (falls back to Seegehalli)
 * - Plain <input> calls Places API (New) autocomplete REST endpoint
 * - Selecting a suggestion moves the draggable pin
 * - Tapping the map or dragging the pin also sets the location
 * - Reverse-geocoding updates the address when pin is moved
 */
import { useState, useCallback, useRef, useEffect } from 'react';
import { GoogleMap, Marker, useJsApiLoader } from '@react-google-maps/api';
import { Loader2, Search, X } from 'lucide-react';

const API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY || '';

const SCHOOL_CENTER = { lat: 12.9850, lng: 77.6450 };
const SCHOOL_BOUNDS = {
  north: SCHOOL_CENTER.lat + 0.18, south: SCHOOL_CENTER.lat - 0.18,
  east:  SCHOOL_CENTER.lng + 0.22, west:  SCHOOL_CENTER.lng - 0.22,
};
const MAP_STYLE = { width: '100%', height: '280px', borderRadius: '12px', overflow: 'hidden' };

interface Suggestion { placeId: string; text: string; }

interface Props {
  onSubmit: (lat: number, lng: number, address: string, landmark: string) => void;
  saving: boolean;
  initialLat?: number;
  initialLng?: number;
  initialAddress?: string;
  initialLandmark?: string;
}

export default function LocationPicker({ onSubmit, saving, initialLat, initialLng, initialAddress, initialLandmark }: Props) {
  const { isLoaded } = useJsApiLoader({ googleMapsApiKey: API_KEY });

  const [center, setCenter]           = useState(
    initialLat != null && initialLng != null ? { lat: Number(initialLat), lng: Number(initialLng) } : SCHOOL_CENTER);
  const [gpsReady, setGpsReady]       = useState(initialLat != null);
  const [markerPos, setMarkerPos]     = useState<{ lat: number; lng: number } | null>(
    initialLat != null && initialLng != null ? { lat: Number(initialLat), lng: Number(initialLng) } : null);
  const [address, setAddress]         = useState(initialAddress || '');
  const [landmark, setLandmark]       = useState(initialLandmark || '');
  const [query, setQuery]             = useState(initialAddress || '');
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [searching, setSearching]     = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const mapRef     = useRef<google.maps.Map | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionToken = useRef<string>(crypto.randomUUID());

  // ── Get GPS before map renders (skipped when editing an existing pin) ───────
  useEffect(() => {
    if (gpsReady) return;
    if (!navigator.geolocation) { setGpsReady(true); return; }
    navigator.geolocation.getCurrentPosition(
      pos => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        if (loc.lat > SCHOOL_BOUNDS.south && loc.lat < SCHOOL_BOUNDS.north &&
            loc.lng > SCHOOL_BOUNDS.west  && loc.lng < SCHOOL_BOUNDS.east) {
          setCenter(loc);
        }
        setGpsReady(true);
      },
      () => setGpsReady(true),
      { timeout: 6000, maximumAge: 60000 }
    );
  }, []);

  // ── Places autocomplete via REST (new API, no deprecated widgets) ─────────────
  async function fetchSuggestions(input: string) {
    if (input.length < 2) { setSuggestions([]); setShowSuggestions(false); return; }
    setSearching(true);
    try {
      const res = await fetch(
        `https://places.googleapis.com/v1/places:autocomplete`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': API_KEY,
          },
          body: JSON.stringify({
            input,
            includedRegionCodes: ['in'],
            locationBias: {
              rectangle: {
                low:  { latitude: 12.834, longitude: 77.460 },
                high: { latitude: 13.140, longitude: 77.780 },
              },
            },
            sessionToken: sessionToken.current,
          }),
        }
      );
      const data = await res.json();
      const items: Suggestion[] = (data.suggestions || [])
        .filter((s: any) => s.placePrediction)
        .map((s: any) => ({
          placeId: s.placePrediction.placeId,
          text: s.placePrediction.text?.text || s.placePrediction.structuredFormat?.mainText?.text || '',
        }));
      setSuggestions(items);
      setShowSuggestions(items.length > 0);
    } catch { setSuggestions([]); }
    finally { setSearching(false); }
  }

  function onQueryChange(val: string) {
    setQuery(val);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => fetchSuggestions(val), 300);
  }

  // ── Fetch place details when suggestion selected ───────────────────────────
  async function selectSuggestion(s: Suggestion) {
    setQuery(s.text);
    setShowSuggestions(false);
    setSuggestions([]);
    try {
      const res = await fetch(
        `https://places.googleapis.com/v1/places/${s.placeId}?fields=location,formattedAddress,displayName`,
        { headers: { 'X-Goog-Api-Key': API_KEY } }
      );
      const place = await res.json();
      const loc = place.location;
      if (!loc) return;
      const pos = { lat: loc.latitude, lng: loc.longitude };
      setMarkerPos(pos);
      setCenter(pos);
      setAddress(place.formattedAddress || place.displayName?.text || s.text);
      mapRef.current?.panTo(pos);
      // Rotate session token after a successful place selection
      sessionToken.current = crypto.randomUUID();
    } catch { alert('Could not load place details. Please tap on the map instead.'); }
  }

  // ── Map handlers ─────────────────────────────────────────────────────────────
  const onMapLoad = useCallback((map: google.maps.Map) => {
    mapRef.current = map;
    map.setOptions({ restriction: { latLngBounds: SCHOOL_BOUNDS, strictBounds: false }, minZoom: 11 });
  }, []);

  const onMapClick = useCallback((e: google.maps.MapMouseEvent) => {
    if (!e.latLng) return;
    const pos = { lat: e.latLng.lat(), lng: e.latLng.lng() };
    setMarkerPos(pos); reverseGeocode(pos.lat, pos.lng); setShowSuggestions(false);
  }, []);

  const onMarkerDrag = useCallback((e: google.maps.MapMouseEvent) => {
    if (!e.latLng) return;
    const pos = { lat: e.latLng.lat(), lng: e.latLng.lng() };
    setMarkerPos(pos); reverseGeocode(pos.lat, pos.lng);
  }, []);

  async function reverseGeocode(lat: number, lng: number) {
    try {
      const r = await new google.maps.Geocoder().geocode({ location: { lat, lng } });
      if (r.results[0]) { setAddress(r.results[0].formatted_address); setQuery(r.results[0].formatted_address); }
    } catch {}
  }

  if (!isLoaded || !gpsReady) return (
    <div className="flex items-center justify-center h-32 gap-2 text-gray-400">
      <Loader2 size={16} className="animate-spin" />
      {!isLoaded ? 'Loading map...' : 'Getting your location...'}
    </div>
  );

  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-500">Type your area or address, then tap the map to fine-tune.</p>

      {/* Search input — plain HTML, works everywhere */}
      <div className="relative">
        <div className="flex items-center gap-2 border border-gray-200 rounded-xl px-3 bg-white focus-within:ring-2 focus-within:ring-green-100">
          {searching
            ? <Loader2 size={14} className="text-gray-400 animate-spin shrink-0" />
            : <Search size={14} className="text-gray-400 shrink-0" />}
          <input
            type="text"
            value={query}
            onChange={e => onQueryChange(e.target.value)}
            onFocus={() => suggestions.length > 0 && setShowSuggestions(true)}
            placeholder="Search area, street, landmark..."
            autoComplete="off"
            className="flex-1 py-2.5 text-sm bg-transparent outline-none"
          />
          {query && (
            <button onClick={() => { setQuery(''); setSuggestions([]); setShowSuggestions(false); }} className="text-gray-300 hover:text-gray-500">
              <X size={14} />
            </button>
          )}
        </div>

        {/* Suggestions dropdown */}
        {showSuggestions && suggestions.length > 0 && (
          <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-xl shadow-lg z-50 overflow-hidden max-h-48 overflow-y-auto">
            {suggestions.map(s => (
              <button
                key={s.placeId}
                onMouseDown={e => { e.preventDefault(); selectSuggestion(s); }}
                onClick={() => selectSuggestion(s)}
                className="w-full text-left px-4 py-3 text-sm text-gray-800 hover:bg-gray-50 border-b border-gray-100 last:border-0 flex items-start gap-2"
              >
                <Search size={12} className="text-gray-300 mt-0.5 shrink-0" />
                <span className="truncate">{s.text}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Map */}
      <div className="relative">
        <GoogleMap
          mapContainerStyle={MAP_STYLE}
          center={center}
          zoom={15}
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
        {!markerPos && (
          <div className="absolute inset-0 flex items-end justify-center pb-4 pointer-events-none">
            <div className="bg-white/90 rounded-full px-4 py-1.5 text-xs text-gray-600 shadow-sm">
              Tap the map to drop your pickup pin
            </div>
          </div>
        )}
      </div>

      {/* Confirmed address */}
      {markerPos && (
        <div className="bg-green-50 border border-green-200 rounded-xl px-3 py-2.5">
          <p className="text-[10px] font-semibold text-green-700 uppercase tracking-wide mb-0.5">Pin location</p>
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
    </div>
  );
}
