'use client';
/**
 * LiveMap — Google Maps based live vehicle tracking map.
 * Shows all active vehicles as custom bus markers.
 * Stale vehicles (>2 min since last update) shown in amber.
 */
import { useEffect, useCallback, useRef } from 'react';
import { GoogleMap, Marker, InfoWindow, useJsApiLoader } from '@react-google-maps/api';
import { useState } from 'react';
import { Loader2 } from 'lucide-react';

const mapContainerStyle = { width: '100%', height: '100%' };
const defaultCenter    = { lat: 12.9716, lng: 77.5946 }; // Bengaluru

interface Vehicle {
  vehicle_id: string; registration_number: string; driver_name: string;
  latitude: number; longitude: number; speed?: number;
  route_name?: string; trip_status?: string; seconds_since_update: number;
}

function busIcon(stale: boolean) {
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(`
      <svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36">
        <rect x="2" y="2" width="32" height="32" rx="8" fill="${stale ? '#d97706' : '#1B4332'}" stroke="white" stroke-width="2"/>
        <rect x="7" y="11" width="22" height="14" rx="2" fill="none" stroke="white" stroke-width="1.8"/>
        <line x1="7" y1="17" x2="29" y2="17" stroke="white" stroke-width="1.5"/>
        <circle cx="11" cy="27" r="2" fill="white"/>
        <circle cx="25" cy="27" r="2" fill="white"/>
      </svg>
    `)}`,
    scaledSize: { width: 36, height: 36, equals: () => false } as any,
    anchor: { x: 18, y: 18 } as any,
  };
}

export default function LiveMap({ vehicles, selected, onSelect }: {
  vehicles: Vehicle[];
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const { isLoaded } = useJsApiLoader({
    googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY || '',
  });

  const mapRef = useRef<google.maps.Map | null>(null);
  const [openInfo, setOpenInfo] = useState<string | null>(null);

  const onLoad = useCallback((map: google.maps.Map) => { mapRef.current = map; }, []);

  // Fit all vehicles in view when list changes
  useEffect(() => {
    if (!mapRef.current || !vehicles.length) return;
    const bounds = new google.maps.LatLngBounds();
    vehicles.forEach(v => bounds.extend({ lat: v.latitude, lng: v.longitude }));
    if (!bounds.isEmpty()) mapRef.current.fitBounds(bounds, 60);
  }, [vehicles.length]);

  // Pan to selected vehicle
  useEffect(() => {
    if (!mapRef.current || !selected) return;
    const v = vehicles.find(x => x.vehicle_id === selected);
    if (v) { mapRef.current.panTo({ lat: v.latitude, lng: v.longitude }); setOpenInfo(selected); }
  }, [selected]);

  if (!isLoaded) return (
    <div className="flex items-center justify-center h-full gap-2 text-gray-400">
      <Loader2 size={16} className="animate-spin" /> Loading map...
    </div>
  );

  return (
    <GoogleMap
      mapContainerStyle={mapContainerStyle}
      center={vehicles.length ? { lat: vehicles[0].latitude, lng: vehicles[0].longitude } : defaultCenter}
      zoom={13}
      onLoad={onLoad}
      onClick={() => { setOpenInfo(null); onSelect(null); }}
      options={{ streetViewControl: false, mapTypeControl: false, fullscreenControl: false }}
    >
      {vehicles.map(v => {
        const stale = v.seconds_since_update > 120;
        const pos   = { lat: v.latitude, lng: v.longitude };
        return (
          <Marker
            key={v.vehicle_id}
            position={pos}
            icon={busIcon(stale)}
            onClick={() => { onSelect(v.vehicle_id); setOpenInfo(v.vehicle_id); }}
          >
            {openInfo === v.vehicle_id && (
              <InfoWindow position={pos} onCloseClick={() => setOpenInfo(null)}>
                <div style={{ fontSize: 12, minWidth: 150 }}>
                  <strong>{v.registration_number}</strong><br />
                  {v.driver_name && <span>Driver: {v.driver_name}<br /></span>}
                  {v.route_name  && <span>Route: {v.route_name}<br /></span>}
                  {v.trip_status && <span>Status: {v.trip_status.replace(/_/g,' ')}<br /></span>}
                  {v.speed !== undefined && v.speed > 0 && <span>Speed: {v.speed} km/h<br /></span>}
                  <span style={{ color: stale ? '#d97706' : '#16a34a' }}>
                    {stale
                      ? `Stale — ${Math.floor(v.seconds_since_update / 60)}m ago`
                      : `Updated ${v.seconds_since_update}s ago`}
                  </span>
                </div>
              </InfoWindow>
            )}
          </Marker>
        );
      })}
    </GoogleMap>
  );
}
