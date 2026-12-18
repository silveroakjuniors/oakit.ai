'use client';
/**
 * LocationPicker — Google Maps, new Places API (PlaceAutocompleteElement).
 * - Uses google.maps.importLibrary("places") — no legacy Autocomplete class
 * - Restricts suggestions to India, biased toward Bengaluru
 * - gmp-select event fetches location + formattedAddress + displayName
 * - Map click / marker drag triggers Geocoding API reverse-geocode
 * - Map viewport restricted to ~20km box around Seegehalli, Bengaluru
 */
import { useState, useCallback, useRef, useEffect } from 'react';
import { GoogleMap, Marker, useJsApiLoader } from '@react-google-maps/api';
import { Loader2 } from 'lucide-react';

// No 'places' library in useJsApiLoader — we import it dynamically ourselves
const LIBRARIES: never[] = [];

const SCHOOL_CENTER = { lat: 12.9850, lng: 77.6450 }; // Seegehalli, Bengaluru — fallback only
const SCHOOL_BOUNDS = {
  north: SCHOOL_CENTER.lat + 0.18,
  south: SCHOOL_CENTER.lat - 0.18,
  east:  SCHOOL_CENTER.lng + 0.22,
  west:  SCHOOL_CENTER.lng - 0.22,
};
const MAP_STYLE = { width: '100%', height: '300px', borderRadius: '12px', overflow: 'hidden' };

// Bengaluru bounding box for autocomplete bias
const BLR_BOUNDS = {
  south: 12.834, west: 77.460,
  north: 13.140, east: 77.780,
};

interface Props {
  onSubmit: (lat: number, lng: number, address: string, landmark: string) => void;
  saving: boolean;
}

export default function LocationPicker({ onSubmit, saving }: Props) {
  const { isLoaded } = useJsApiLoader({
    googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY || '',
    libraries: LIBRARIES as any,
  });

  const [center, setCenter]       = useState(SCHOOL_CENTER); // will update to GPS immediately
  const [markerPos, setMarkerPos] = useState<{ lat: number; lng: number } | null>(null);
  const [address, setAddress]     = useState('');
  const [landmark, setLandmark]   = useState('');
  const [gpsReady, setGpsReady]   = useState(false); // prevent map flash on Bengaluru before GPS resolves
  const mapRef        = useRef<google.maps.Map | null>(null);
  const acContainerRef = useRef<HTMLDivElement | null>(null);
  const acElementRef   = useRef<any>(null); // PlaceAutocompleteElement instance

  // ── Get GPS early — before map renders so it opens on the user, not Bengaluru ──
  useEffect(() => {
    if (!navigator.geolocation) { setGpsReady(true); return; }
    navigator.geolocation.getCurrentPosition(
      pos => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        // Only use GPS if within the school bounds
        if (loc.lat > SCHOOL_BOUNDS.south && loc.lat < SCHOOL_BOUNDS.north &&
            loc.lng > SCHOOL_BOUNDS.west  && loc.lng < SCHOOL_BOUNDS.east) {
          setCenter(loc);
        }
        setGpsReady(true);
      },
      () => setGpsReady(true), // GPS denied → fall back to Bengaluru
      { timeout: 5000, maximumAge: 30000 }
    );
  }, []);

  // ── Mount PlaceAutocompleteElement once Maps JS API is loaded ───────────────
  useEffect(() => {
    if (!isLoaded || !acContainerRef.current || acElementRef.current) return;

    (async () => {
      try {
        // Dynamically import the new Places library
        const { PlaceAutocompleteElement } = await (window as any).google.maps.importLibrary('places') as any;

        const el = new PlaceAutocompleteElement({
          includedRegionCodes: ['in'],
          locationBias: new google.maps.LatLngBounds(
            new google.maps.LatLng(BLR_BOUNDS.south, BLR_BOUNDS.west),
            new google.maps.LatLng(BLR_BOUNDS.north, BLR_BOUNDS.east)
          ),
          locationRestriction: new google.maps.LatLngBounds(
            new google.maps.LatLng(BLR_BOUNDS.south, BLR_BOUNDS.west),
            new google.maps.LatLng(BLR_BOUNDS.north, BLR_BOUNDS.east)
          ),
        }) as HTMLElement;

        // Style to match the rest of the form — explicit height required for Web Component on mobile
        el.style.cssText = `
          display: block;
          width: 100%;
          height: 44px;
          border-radius: 12px;
          font-size: 14px;
          font-family: inherit;
          box-sizing: border-box;
        `;
        // Wrapper already has w-full, but make sure the shadow DOM input is visible
        (el as any).setAttribute('placeholder', 'Search your area or address...');

        // Listen to place selection
        el.addEventListener('gmp-select', async (event: any) => {
          try {
            const placePrediction = event.placePrediction;
            if (!placePrediction) return;

            const place = placePrediction.toPlace();
            await place.fetchFields({ fields: ['location', 'formattedAddress', 'displayName'] });

            const loc = place.location;
            if (!loc) return;

            const pos = { lat: loc.lat(), lng: loc.lng() };
            setMarkerPos(pos);
            setCenter(pos);
            mapRef.current?.panTo(pos);
            setAddress(place.formattedAddress || place.displayName?.text || '');
          } catch (err) {
            console.error('[PlaceAutocompleteElement gmp-select]', err);
          }
        });

        acContainerRef.current!.appendChild(el);
        acElementRef.current = el;
      } catch (err) {
        console.error('[PlaceAutocompleteElement init]', err);
      }
    })();

    return () => {
      // Cleanup on unmount
      if (acElementRef.current && acContainerRef.current) {
        try { acContainerRef.current.removeChild(acElementRef.current); } catch {}
        acElementRef.current = null;
      }
    };
  }, [isLoaded]);

  // ── Map setup ────────────────────────────────────────────────────────────────
  const onMapLoad = useCallback((map: google.maps.Map) => {
    mapRef.current = map;
    // GPS centering is done before render — just apply restrictions here
    map.setOptions({ restriction: { latLngBounds: SCHOOL_BOUNDS, strictBounds: false }, minZoom: 11 });
  }, []);

  // ── Map click → drop pin ──────────────────────────────────────────────────
  const onMapClick = useCallback((e: google.maps.MapMouseEvent) => {
    if (!e.latLng) return;
    const pos = { lat: e.latLng.lat(), lng: e.latLng.lng() };
    setMarkerPos(pos);
    reverseGeocode(pos.lat, pos.lng);
  }, []);

  // ── Drag pin → update address ─────────────────────────────────────────────
  const onMarkerDrag = useCallback((e: google.maps.MapMouseEvent) => {
    if (!e.latLng) return;
    const pos = { lat: e.latLng.lat(), lng: e.latLng.lng() };
    setMarkerPos(pos);
    reverseGeocode(pos.lat, pos.lng);
  }, []);

  async function reverseGeocode(lat: number, lng: number) {
    try {
      const r = await new google.maps.Geocoder().geocode({ location: { lat, lng } });
      if (r.results[0]) setAddress(r.results[0].formatted_address);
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
      <p className="text-xs text-gray-500">
        Search for your address, then tap the map or drag the pin to fine-tune.
      </p>

      {/* PlaceAutocompleteElement mounts here — explicit min-height ensures it's visible on mobile */}
      <div>
        <label className="text-xs font-medium text-gray-600 block mb-1.5">Search address</label>
        <div ref={acContainerRef} className="w-full" style={{ minHeight: 44 }} />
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

      {/* Confirmed location */}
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
        {saving
          ? <><Loader2 size={14} className="animate-spin" /> Submitting...</>
          : 'Submit for Approval'}
      </button>

      {!markerPos && (
        <p className="text-xs text-gray-400 text-center">
          Select from the search results or tap anywhere on the map to place your pin
        </p>
      )}
    </div>
  );
}
