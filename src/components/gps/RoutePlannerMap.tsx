import React, { useCallback, useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertCircle,
  Crosshair,
  Loader2,
  LocateFixed,
  Map as MapIcon,
  Plus,
} from 'lucide-react';
import { RouteLocation, RoutedPathResult } from '../../types/fuel';
import { formatDuration } from '../../services/routingService';

export interface MapWaypointMarker {
  key: string;
  role: 'start' | 'stop' | 'destination';
  stopIndex?: number;
  location: RouteLocation;
}

interface RoutePlannerMapProps {
  markers: MapWaypointMarker[];
  routes: RoutedPathResult[];
  selectedRouteIndex: number;
  onSelectRouteIndex: (idx: number) => void;
  pickingLabel: string | null;
  onMapPick: (lat: number, lng: number) => void;
  onDragMarker: (marker: MapWaypointMarker, lat: number, lng: number) => void;
  onAddStop?: () => void;
  isLoading: boolean;
  error: string | null;
}

const INDIA_CENTER: [number, number] = [20.5937, 78.9629];

const makePinIcon = (text: string, bg: string, textColor = '#ffffff', borderColor = '#ffffff') =>
  L.divIcon({
    className: 'fleetos-route-pin',
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:${bg};color:${textColor};font-weight:700;font-size:12px;display:flex;align-items:center;justify-content:center;border:2.5px solid ${borderColor};box-shadow:0 2px 10px rgba(0,0,0,0.55);cursor:grab;">${text}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });

export const RoutePlannerMap: React.FC<RoutePlannerMapProps> = ({
  markers,
  routes,
  selectedRouteIndex,
  onSelectRouteIndex,
  pickingLabel,
  onMapPick,
  onDragMarker,
  onAddStop,
  isLoading,
  error,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const boundsCoordsRef = useRef<L.LatLngExpression[]>([]);
  const onMapPickRef = useRef(onMapPick);
  const pickingLabelRef = useRef(pickingLabel);

  useEffect(() => {
    onMapPickRef.current = onMapPick;
    pickingLabelRef.current = pickingLabel;
  }, [onMapPick, pickingLabel]);

  const fitMapToContent = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const coords = boundsCoordsRef.current;
    if (coords.length === 1) {
      map.setView(coords[0], 11);
    } else if (coords.length >= 2) {
      map.fitBounds(L.latLngBounds(coords), { padding: [44, 44], maxZoom: 13 });
    } else {
      map.setView(INDIA_CENTER, 5);
    }
  }, []);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: INDIA_CENTER,
      zoom: 5,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (pickingLabelRef.current) {
        onMapPickRef.current(e.latlng.lat, e.latlng.lng);
      }
    });

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      observer = new ResizeObserver(() => {
        map.invalidateSize();
      });
      observer.observe(containerRef.current);
    }

    return () => {
      observer?.disconnect();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Update polylines & draggable markers
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsCoords: L.LatLngExpression[] = [];

    // 1. Draw unselected alternative routes first (lighter slate, clickable)
    routes.forEach((rt, idx) => {
      if (idx === selectedRouteIndex || rt.coordinates.length < 2) return;
      const altLine = L.polyline(rt.coordinates, {
        color: '#64748b',
        weight: 4,
        opacity: 0.55,
        dashArray: '6 6',
      }).addTo(group);
      altLine.bindTooltip(
        `Alternative ${idx}: ${rt.distanceKm} km · Est. ${formatDuration(rt.durationSeconds)} (Click to select)`,
        { sticky: true }
      );
      altLine.on('click', () => onSelectRouteIndex(idx));
    });

    // 2. Draw selected OSRM road route with dark casing for high legibility on OSM tiles
    const activeRoute = routes[selectedRouteIndex];
    if (activeRoute && activeRoute.coordinates.length >= 2) {
      L.polyline(activeRoute.coordinates, {
        color: '#060709',
        weight: 8,
        opacity: 0.65,
      }).addTo(group);
      L.polyline(activeRoute.coordinates, {
        color: '#2563eb',
        weight: 5,
        opacity: 0.95,
      }).addTo(group);
      activeRoute.coordinates.forEach((c) => boundsCoords.push(c));
    }

    // 3. Draw distinct draggable markers for Pickup, Intermediate Stops, Destination
    markers.forEach((m) => {
      const label =
        m.role === 'start' ? 'P' : m.role === 'destination' ? 'D' : String((m.stopIndex ?? 0) + 1);
      const icon =
        m.role === 'start'
          ? makePinIcon(label, '#16a34a', '#ffffff', '#ffffff')
          : m.role === 'destination'
            ? makePinIcon(label, '#dc2626', '#ffffff', '#ffffff')
            : makePinIcon(label, '#17181C', '#FACC15', '#FACC15');
      const title =
        m.role === 'start'
          ? 'Pickup Location'
          : m.role === 'destination'
            ? 'Drop Location'
            : `Stop ${(m.stopIndex ?? 0) + 1}`;

      const marker = L.marker([m.location.lat, m.location.lng], {
        icon,
        draggable: true,
        zIndexOffset: m.role === 'stop' ? 300 : 500,
      })
        .bindPopup(
          `<div style="font-size:12px;"><strong>${title}</strong><br/>${m.location.shortName}<br/><span style="color:#64748b;font-size:11px;">Drag pin to adjust location</span></div>`
        )
        .addTo(group);

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        onDragMarker(m, pos.lat, pos.lng);
      });

      boundsCoords.push([m.location.lat, m.location.lng]);
    });

    boundsCoordsRef.current = boundsCoords;
    fitMapToContent();
  }, [markers, routes, selectedRouteIndex, onSelectRouteIndex, onDragMarker, fitMapToContent]);

  const activeRoute = routes[selectedRouteIndex] ?? null;

  return (
    <div className="flex flex-col overflow-hidden rounded-[20px] border border-[#272A30] bg-[#121316] shadow-[0_12px_32px_rgba(0,0,0,0.45)]">
      {/* Map Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#272A30] bg-[#17181C] px-4 py-3">
        <div className="flex items-center gap-2">
          <MapIcon className="h-4 w-4 text-[#FACC15]" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#F4F4F5]">
            Interactive Route Map (OpenStreetMap + OSRM)
          </h3>
        </div>
        {activeRoute && !isLoading && (
          <div className="flex items-center gap-2 text-xs">
            <span className="rounded-full border border-[#FACC15]/30 bg-[#FACC15]/15 px-2.5 py-0.5 font-mono font-bold text-[#FACC15] tabular-nums">
              {activeRoute.distanceKm.toLocaleString('en-IN')} km
            </span>
            <span className="font-semibold text-[#A1A1AA] tabular-nums">
              Est. {formatDuration(activeRoute.durationSeconds)}
            </span>
          </div>
        )}
      </div>

      {/* Active Map Pick Instruction Banner */}
      {pickingLabel && (
        <div className="flex items-center gap-2 border-b border-[#272A30] bg-[#FACC15] px-4 py-2 text-xs font-semibold text-[#0A0B0D]">
          <Crosshair className="h-4 w-4 flex-shrink-0" />
          <span>Click anywhere on the map to set: {pickingLabel}</span>
        </div>
      )}

      {/* Map Canvas */}
      <div
        className={`relative h-[400px] sm:h-[480px] lg:h-[600px] w-full ${
          pickingLabel ? 'cursor-crosshair' : ''
        }`}
      >
        <div ref={containerRef} className="z-0 h-full w-full" />

        {/* Floating Map Controls: Recenter + Add Stop */}
        <div className="absolute bottom-4 right-4 z-[400] flex flex-col items-end gap-2">
          <button
            type="button"
            onClick={fitMapToContent}
            aria-label="Recenter map to route"
            title="Recenter map"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#272A30] bg-[#17181C]/95 text-[#F4F4F5] shadow-lg transition-colors hover:border-[#FACC15] hover:text-[#FACC15] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15]"
          >
            <LocateFixed className="h-4 w-4" />
          </button>

          {onAddStop && (
            <button
              type="button"
              onClick={onAddStop}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#272A30] bg-[#17181C]/95 px-3.5 py-2 text-xs font-semibold text-[#F4F4F5] shadow-lg transition-colors hover:border-[#FACC15] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15]"
            >
              <Plus className="h-3.5 w-3.5 text-[#FACC15]" />
              Add stop
            </button>
          )}
        </div>

        {/* OSRM Loading Overlay */}
        {isLoading && (
          <div className="absolute inset-0 z-[500] flex items-center justify-center bg-[#060709]/65 backdrop-blur-[2px]">
            <div className="flex items-center gap-2.5 rounded-full border border-[#272A30] bg-[#17181C] px-4 py-2.5 text-xs font-semibold text-[#F4F4F5] shadow-2xl">
              <Loader2 className="h-4 w-4 animate-spin text-[#FACC15]" />
              Calculating actual road route via OSRM...
            </div>
          </div>
        )}

        {/* Empty Guidance Pill */}
        {!isLoading && !activeRoute && !error && markers.length < 2 && (
          <div className="pointer-events-none absolute bottom-4 left-4 right-16 z-[400] flex justify-start sm:justify-center">
            <span className="rounded-full border border-[#272A30] bg-[#17181C]/95 px-3.5 py-2 text-xs font-medium text-[#A1A1AA] shadow-lg">
              Select a pickup and drop location to calculate the actual road route.
            </span>
          </div>
        )}
      </div>

      {/* Error Strip */}
      {error && (
        <div className="flex items-start gap-2 border-t border-rose-500/30 bg-rose-950/40 px-4 py-3 text-xs font-medium text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
};
