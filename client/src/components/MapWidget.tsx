import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface MapPin {
  id: number;
  type: 'lost' | 'found';
  item_name: string;
  category: string;
  area: string;
  city: string;
  approx_latitude: number;
  approx_longitude: number;
  date?: string;
  status: string;
  is_demo?: boolean;
}

interface MapWidgetProps {
  pins?: MapPin[];
  center?: [number, number];
  zoom?: number;
  campusBoundaryRadiusKm?: number;
  pickerMode?: boolean;
  selectedCoords?: [number, number] | null;
  onSelectCoords?: (lat: number, lng: number) => void;
  onPinClick?: (pin: MapPin) => void;
  heightClass?: string;
}

export const MapWidget: React.FC<MapWidgetProps> = ({
  pins = [],
  center = [12.9718, 77.5948],
  zoom = 16,
  campusBoundaryRadiusKm = 3.5,
  pickerMode = false,
  selectedCoords = null,
  onSelectCoords,
  onPinClick,
  heightClass = 'h-80',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center,
      zoom,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = group;

    if (pickerMode && onSelectCoords) {
      map.on('click', (e: L.LeafletMouseEvent) => {
        onSelectCoords(Number(e.latlng.lat.toFixed(4)), Number(e.latlng.lng.toFixed(4)));
      });
    }

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // Campus geofence boundary ring
    L.circle(center, {
      radius: campusBoundaryRadiusKm * 1000,
      color: '#0f172a',
      weight: 1.5,
      dashArray: '6 6',
      fill: false,
      opacity: 0.35,
    }).addTo(group);

    if (pickerMode && selectedCoords) {
      L.circle(selectedCoords, {
        radius: 65,
        color: '#2563eb',
        fillColor: '#2563eb',
        fillOpacity: 0.2,
      }).addTo(group);

      L.circleMarker(selectedCoords, {
        radius: 8,
        color: '#0a1630',
        weight: 2,
        fillColor: '#2563eb',
        fillOpacity: 0.95,
      })
        .bindPopup('Selected Campus Building Zone (~65m radius)')
        .addTo(group);

      map.setView(selectedCoords, Math.max(map.getZoom(), 16));
    }

    pins.forEach((pin) => {
      const color = pin.type === 'lost' ? '#e11d48' : '#0d9488';
      const circle = L.circle([pin.approx_latitude, pin.approx_longitude], {
        radius: 55,
        color,
        weight: 1.5,
        fillColor: color,
        fillOpacity: 0.16,
      }).addTo(group);

      const marker = L.circleMarker([pin.approx_latitude, pin.approx_longitude], {
        radius: 8,
        color: '#ffffff',
        weight: 2,
        fillColor: color,
        fillOpacity: 0.95,
      }).addTo(group);

      const popupHtml = `
        <div style="min-width:170px;font-family:Inter,sans-serif">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:${color}">${pin.type} item${
        pin.is_demo ? ' (Demo)' : ''
      }</div>
          <div style="font-weight:700;font-size:13px;color:#0f172a;margin:2px 0">${pin.item_name}</div>
          <div style="font-size:12px;color:#475569">${pin.category}</div>
          <div style="font-size:11px;color:#64748b;margin-top:3px">Approx: ${pin.area}, ${pin.city}</div>
          ${pin.date ? `<div style="font-size:11px;color:#64748b">Date: ${pin.date}</div>` : ''}
        </div>
      `;
      marker.bindPopup(popupHtml);
      circle.bindPopup(popupHtml);

      if (onPinClick) {
        marker.on('click', () => onPinClick(pin));
      }
    });
  }, [pins, pickerMode, selectedCoords]);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
      <div ref={containerRef} className={`w-full ${heightClass} z-0`} />
      <div className="pointer-events-none absolute bottom-2 left-2 z-[400] rounded-lg bg-white/90 px-2.5 py-1 text-[11px] font-medium text-slate-600 shadow-sm backdrop-blur">
        {pickerMode
          ? 'Click on the campus map to mark the building/zone (exact room stays private)'
          : 'Campus Privacy Mode: Pins show approximate building zones only'}
      </div>
    </div>
  );
};
