'use client';
/**
 * LiveTrackingMap — embedded live tracking widget for the parent portal.
 *
 * Renders fully inside the app (same browser / app webview — no handoff to the
 * Google Maps app or a new tab). The map shows exactly two things:
 *   - one school-bus marker that visibly moves between GPS fixes
 *   - one destination pin (the school for pickup trips, the child's drop
 *     location for afternoon trips)
 *
 * Movement: each new GPS fix starts a 12s eased interpolation from the marker's
 * current animated position to the fix, then the marker keeps dead-reckoning
 * along the reported heading at the reported speed until the next fix arrives.
 * The map follows the bus once it drifts out of frame.
 */
import { useEffect, useRef, useState, useCallback } from 'react';
import { GoogleMap, useJsApiLoader } from '@react-google-maps/api';
import { Loader2, Navigation, MapPin } from 'lucide-react';

const API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY || '';
const DEFAULT_CENTER = { lat: 12.985, lng: 77.645 }; // Seegehalli, Bengaluru

export interface BusFix {
  latitude: number | string;
  longitude: number | string;
  speed?: number | string | null;   // metres / second (Geolocation API)
  heading?: number | string | null; // degrees, 0 = north
  stale?: boolean;
  label?: string;
}
export interface DestPin {
  latitude: number | string;
  longitude: number | string;
  label?: string;
  address?: string;
}

function busIcon(stale: boolean, headingDeg: number) {
  const rot = Math.round((((Number(headingDeg) || 0) % 360) + 360) % 360 / 15) * 15;
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(`
      <svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44">
        <circle cx="22" cy="22" r="12" fill="${stale ? '#d97706' : '#1B4332'}" stroke="white" stroke-width="2.5"/>
        <g transform="rotate(${rot} 22 22)">
          <path d="M22 2 l5.5 9 h-11 z" fill="#E8960C" stroke="white" stroke-width="1.2"/>
        </g>
        <rect x="17" y="17.5" width="10" height="9" rx="1.5" fill="white"/>
        <line x1="17" y1="22" x2="27" y2="22" stroke="#1B4332" stroke-width="1.3"/>
        <circle cx="19" cy="28.5" r="1.4" fill="white"/>
        <circle cx="25" cy="28.5" r="1.4" fill="white"/>
      </svg>
    `)}`,
    scaledSize: { width: 44, height: 44, equals: () => false } as any,
    anchor: { x: 22, y: 22 } as any,
  };
}

function destIcon() {
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(`
      <svg xmlns="http://www.w3.org/2000/svg" width="34" height="44" viewBox="0 0 34 44">
        <path d="M17 2 C8.7 2 2.5 8.6 2.5 16.6 C2.5 27.5 17 42 17 42 C17 42 31.5 27.5 31.5 16.6 C31.5 8.6 25.3 2 17 2 Z"
              fill="#1B4332" stroke="white" stroke-width="2.5"/>
        <circle cx="17" cy="16" r="5" fill="#E8960C"/>
      </svg>
    `)}`,
    scaledSize: { width: 34, height: 44, equals: () => false } as any,
    anchor: { x: 17, y: 42 } as any,
  };
}

const easeInOut = (p: number) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);

export default function LiveTrackingMap({ bus, destination, height = 300 }: {
  bus: BusFix | null;
  destination: DestPin | null;
  height?: number;
}) {
  const { isLoaded } = useJsApiLoader({ googleMapsApiKey: API_KEY });

  const mapRef  = useRef<google.maps.Map | null>(null);
  const busRef  = useRef<google.maps.Marker | null>(null);
  const destRef = useRef<google.maps.Marker | null>(null);
  const rafRef  = useRef<number | null>(null);
  const fittedRef = useRef(false);
  // Animated marker state (kept in refs — the rAF loop owns the marker)
  const animRef = useRef<{
    fromLat: number; fromLng: number; toLat: number; toLng: number;
    t0: number; dur: number; speed: number; heading: number | null;
  } | null>(null);
  const posRef = useRef<{ lat: number; lng: number } | null>(null);
  const followTickRef = useRef(0);
  const [ready, setReady] = useState(false);

  // New GPS fix -> start interpolating toward it from wherever the marker is now
  useEffect(() => {
    if (!bus || !ready) return;
    const toLat = Number(bus.latitude), toLng = Number(bus.longitude);
    const from = posRef.current || { lat: toLat, lng: toLng };
    animRef.current = {
      fromLat: from.lat, fromLng: from.lng, toLat, toLng,
      t0: performance.now(), dur: 12000,
      speed: Number(bus.speed) > 0 ? Number(bus.speed) : 0,
      heading: bus.heading != null && Number(bus.heading) >= 0 ? Number(bus.heading) : null,
    };
    if (busRef.current) busRef.current.setIcon(busIcon(!!bus.stale, Number(bus.heading) || 0));
    if (!busRef.current && mapRef.current) {
      busRef.current = new google.maps.Marker({
        position: { lat: toLat, lng: toLng },
        map: mapRef.current,
        icon: busIcon(!!bus.stale, Number(bus.heading) || 0),
        title: bus.label || 'School bus',
        zIndex: 50,
      });
      fitToPoints();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bus?.latitude, bus?.longitude, bus?.heading, ready]);

  // Destination pin — create / move when it arrives or changes
  useEffect(() => {
    if (!destination || !ready || !mapRef.current) return;
    const pos = { lat: Number(destination.latitude), lng: Number(destination.longitude) };
    if (!destRef.current) {
      destRef.current = new google.maps.Marker({
        position: pos,
        map: mapRef.current,
        icon: destIcon(),
        title: destination.label || 'Destination',
        zIndex: 10,
      });
      fitToPoints();
    } else {
      destRef.current.setPosition(pos);
      destRef.current.setTitle(destination.label || 'Destination');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination?.latitude, destination?.longitude, destination?.label, ready]);

  function fitToPoints() {
    const map = mapRef.current;
    if (!map) return;
    const pts: google.maps.LatLngLiteral[] = [];
    const b = busRef.current?.getPosition?.();
    if (b) pts.push({ lat: b.lat(), lng: b.lng() });
    else if (animRef.current) pts.push({ lat: animRef.current.toLat, lng: animRef.current.toLng });
    if (destRef.current?.getPosition?.()) {
      const d = destRef.current.getPosition()!;
      pts.push({ lat: d.lat(), lng: d.lng() });
    }
    if (!pts.length) return;
    const bounds = new google.maps.LatLngBounds();
    pts.forEach(p => bounds.extend(p));
    map.fitBounds(bounds, 48);
    fittedRef.current = true;
  }

  const onLoad = useCallback((map: google.maps.Map) => {
    mapRef.current = map;
    setReady(true);
    const tick = (now: number) => {
      const a = animRef.current, mk = busRef.current, m = mapRef.current;
      if (a && mk && m) {
        const p = Math.min(1, (now - a.t0) / a.dur);
        const e = easeInOut(p);
        let lat = a.fromLat + (a.toLat - a.fromLat) * e;
        let lng = a.fromLng + (a.toLng - a.fromLng) * e;
        // Dead-reckon past the interpolation window while we wait for the next fix
        if (p >= 1 && a.speed > 0 && a.heading != null) {
          const dt = Math.min(30, (now - a.t0 - a.dur) / 1000);
          const rad = (a.heading * Math.PI) / 180;
          lat += ((a.speed * dt) / 111320) * Math.cos(rad);
          lng += ((a.speed * dt) / (111320 * Math.cos((lat * Math.PI) / 180))) * Math.sin(rad);
        }
        posRef.current = { lat, lng };
        mk.setPosition(new google.maps.LatLng(lat, lng));
        // Follow the bus, but only once it leaves the current viewport
        if (now - followTickRef.current > 1500) {
          followTickRef.current = now;
          const b = m.getBounds();
          if (b && !b.contains(new google.maps.LatLng(lat, lng))) m.panTo({ lat, lng });
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  useEffect(() => () => {
    if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    busRef.current?.setMap(null);
    destRef.current?.setMap(null);
  }, []);

  if (!isLoaded) return (
    <div className="flex items-center justify-center w-full gap-2 text-gray-400"
      style={{ height }}>
      <Loader2 size={16} className="animate-spin" /> Loading map...
    </div>
  );

  return (
    <div className="relative w-full rounded-xl overflow-hidden border border-gray-100" style={{ height }}>
      <GoogleMap
        mapContainerStyle={{ width: '100%', height: '100%' }}
        center={DEFAULT_CENTER}
        zoom={14}
        onLoad={onLoad}
        options={{
          streetViewControl: false,
          mapTypeControl: false,
          fullscreenControl: false,
          zoomControl: true,
          clickableIcons: false,
        }}
      />
      {/* Live status chip — overlaid, keeps the map itself uncluttered */}
      {bus && (
        <div className={`absolute top-2 left-2 z-10 flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold shadow-sm ${
          bus.stale ? 'bg-amber-50/95 text-amber-700' : 'bg-white/95 text-green-700'}`}>
          <Navigation size={10} className={bus.stale ? '' : 'animate-pulse'} />
          {bus.stale ? 'Last known location' : 'Live'}
        </div>
      )}
      {destination?.label && (
        <div className="absolute bottom-2 left-2 z-10 flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-[10px] font-semibold text-gray-700 shadow-sm max-w-[70%]">
          <MapPin size={10} className="text-green-700 shrink-0" />
          <span className="truncate">{destination.label}</span>
        </div>
      )}
    </div>
  );
}
