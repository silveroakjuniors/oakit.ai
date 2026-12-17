'use client';
import { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Fix default marker icons for Next.js
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl:       'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl:     'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const busIcon = new L.DivIcon({
  html: `<div style="background:#1B4332;width:28px;height:28px;border-radius:8px;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.3);">
    <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="white" strokeWidth="2">
      <rect x="1" y="3" width="22" height="16" rx="2" ry="2"/>
      <line x1="1" y1="9" x2="23" y2="9"/>
      <line x1="8" y1="21" x2="8" y2="19"/>
      <line x1="16" y1="21" x2="16" y2="19"/>
    </svg>
  </div>`,
  className: '',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
  popupAnchor: [0, -16],
});

const staleIcon = new L.DivIcon({
  html: `<div style="background:#d97706;width:28px;height:28px;border-radius:8px;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.3);">
    <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="white" strokeWidth="2">
      <rect x="1" y="3" width="22" height="16" rx="2" ry="2"/>
      <line x1="1" y1="9" x2="23" y2="9"/>
    </svg>
  </div>`,
  className: '',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
  popupAnchor: [0, -16],
});

interface Vehicle {
  vehicle_id: string; registration_number: string; driver_name: string;
  latitude: number; longitude: number; speed?: number;
  route_name?: string; trip_status?: string; seconds_since_update: number;
}

function FitBounds({ vehicles }: { vehicles: Vehicle[] }) {
  const map = useMap();
  useEffect(() => {
    if (!vehicles.length) return;
    const bounds = L.latLngBounds(vehicles.map(v => [v.latitude, v.longitude]));
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
  }, [vehicles.length]);
  return null;
}

export default function LiveMap({ vehicles, selected, onSelect }: {
  vehicles: Vehicle[];
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const defaultCenter: [number, number] = vehicles.length
    ? [vehicles[0].latitude, vehicles[0].longitude]
    : [12.9716, 77.5946]; // Bengaluru default

  return (
    <MapContainer center={defaultCenter} zoom={13} style={{ width: '100%', height: '100%' }}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitBounds vehicles={vehicles} />
      {vehicles.map(v => (
        <Marker
          key={v.vehicle_id}
          position={[v.latitude, v.longitude]}
          icon={v.seconds_since_update > 120 ? staleIcon : busIcon}
          eventHandlers={{ click: () => onSelect(v.vehicle_id) }}
        >
          <Popup>
            <div style={{ minWidth: 160, fontSize: 12 }}>
              <strong>{v.registration_number}</strong><br />
              {v.driver_name && <span>Driver: {v.driver_name}<br /></span>}
              {v.route_name  && <span>Route: {v.route_name}<br /></span>}
              {v.trip_status && <span>Status: {v.trip_status.replace('_',' ')}<br /></span>}
              {v.speed !== undefined && v.speed > 0 && <span>Speed: {v.speed} km/h<br /></span>}
              <span style={{ color: v.seconds_since_update > 120 ? '#d97706' : '#16a34a' }}>
                {v.seconds_since_update > 120
                  ? `Stale — ${Math.floor(v.seconds_since_update / 60)}m ago`
                  : `Updated ${v.seconds_since_update}s ago`}
              </span>
            </div>
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
