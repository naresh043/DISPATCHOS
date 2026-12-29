import L from 'leaflet';
import { useEffect, useRef } from 'react';
import type { GeoPolygon } from '@dispatchos/shared';
import { cn } from '@/utils/cn';

export interface MapMarkerItem {
  id: string;
  lat: number;
  lng: number;
  label: string;
  color?: string;
  radiusMeters?: number;
}

export interface MapPolygonItem {
  id: string;
  label: string;
  geometry: GeoPolygon;
  color?: string;
  active?: boolean;
  selected?: boolean;
}

interface LeafletMapProps {
  center?: [number, number]; // [lat, lng]
  zoom?: number;
  markers?: MapMarkerItem[];
  polygons?: MapPolygonItem[];
  draftVertices?: [number, number][]; // [lng, lat][]
  onMapClick?: (lat: number, lng: number) => void;
  className?: string;
  ariaLabel?: string;
  interactiveCursor?: 'grab' | 'crosshair';
}

const DEFAULT_CENTER: [number, number] = [12.9716, 77.5946]; // Bengaluru

export function LeafletMap({
  center = DEFAULT_CENTER,
  zoom = 12,
  markers = [],
  polygons = [],
  draftVertices = [],
  onMapClick,
  className,
  ariaLabel = 'Interactive delivery operations map',
  interactiveCursor = 'grab',
}: LeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const onClickRef = useRef<typeof onMapClick>(onMapClick);

  useEffect(() => {
    onClickRef.current = onMapClick;
  }, [onMapClick]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center,
      zoom,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
      className: 'dispatchos-osm-tiles',
    }).addTo(map);

    const group = L.layerGroup().addTo(map);

    map.on('click', (event: L.LeafletMouseEvent) => {
      if (onClickRef.current) {
        onClickRef.current(
          Number(event.latlng.lat.toFixed(6)),
          Number(event.latlng.lng.toFixed(6))
        );
      }
    });

    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
    // Intentionally initialize once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-center map smoothly when explicit center changes
  const centerLat = center[0];
  const centerLng = center[1];
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setView([centerLat, centerLng], map.getZoom(), { animate: true });
  }, [centerLat, centerLng]);

  // Sync overlays (markers, radius circles, polygons, draft vertices)
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    for (const poly of polygons) {
      const outer = poly.geometry.coordinates[0];
      if (!outer || outer.length < 3) continue;
      const latLngs = outer.map(([lng, lat]) => [lat, lng] as [number, number]);
      const baseColor = poly.color ?? (poly.active === false ? '#64748b' : '#0284c7');
      const layer = L.polygon(latLngs, {
        color: poly.selected ? '#0ea5e9' : baseColor,
        weight: poly.selected ? 3 : 2,
        opacity: poly.active === false ? 0.55 : 0.9,
        fillColor: baseColor,
        fillOpacity: poly.selected ? 0.28 : poly.active === false ? 0.08 : 0.16,
        dashArray: poly.active === false ? '6 6' : undefined,
      });
      layer.bindTooltip(poly.label, { sticky: true });
      layer.addTo(group);
    }

    for (const marker of markers) {
      const color = marker.color ?? '#0284c7';
      if (marker.radiusMeters && marker.radiusMeters > 0) {
        L.circle([marker.lat, marker.lng], {
          radius: marker.radiusMeters,
          color,
          weight: 1.5,
          opacity: 0.55,
          fillColor: color,
          fillOpacity: 0.08,
        }).addTo(group);
      }
      const circleMarker = L.circleMarker([marker.lat, marker.lng], {
        radius: 8,
        color: '#ffffff',
        weight: 2,
        fillColor: color,
        fillOpacity: 1,
      });
      circleMarker.bindTooltip(marker.label, { direction: 'top', offset: [0, -8] });
      circleMarker.addTo(group);
    }

    if (draftVertices.length > 0) {
      const latLngs = draftVertices.map(([lng, lat]) => [lat, lng] as [number, number]);
      if (latLngs.length >= 3) {
        L.polygon(latLngs, {
          color: '#f59e0b',
          weight: 2.5,
          dashArray: '5 5',
          fillColor: '#f59e0b',
          fillOpacity: 0.2,
        }).addTo(group);
      } else if (latLngs.length === 2) {
        L.polyline(latLngs, {
          color: '#f59e0b',
          weight: 2.5,
          dashArray: '5 5',
        }).addTo(group);
      }

      latLngs.forEach((pt, idx) => {
        L.circleMarker(pt, {
          radius: 6,
          color: '#ffffff',
          weight: 2,
          fillColor: idx === 0 ? '#10b981' : '#f59e0b',
          fillOpacity: 1,
        })
          .bindTooltip(idx === 0 ? 'Start vertex (#1)' : `Vertex #${idx + 1}`)
          .addTo(group);
      });
    }
  }, [markers, polygons, draftVertices]);

  return (
    <div
      ref={containerRef}
      role="application"
      aria-label={ariaLabel}
      className={cn(
        'dispatchos-map-container relative z-0 h-[360px] w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]',
        interactiveCursor === 'crosshair' && 'cursor-crosshair',
        className
      )}
    />
  );
}
