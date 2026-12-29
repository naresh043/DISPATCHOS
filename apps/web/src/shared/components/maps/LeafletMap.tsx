import L from 'leaflet';
import { useEffect, useRef } from 'react';
import type { GeoPolygon } from '@dispatchos/shared';
import { cn } from '@/shared/utils/cn';

export interface MapMarkerItem {
  id: string;
  lat: number;
  lng: number;
  label: string;
  color?: string;
  radiusMeters?: number;
  kind?: 'dot' | 'pickup' | 'dropoff' | 'hub' | 'driver';
  heading?: number;
  live?: boolean;
}

export interface MapPolylineItem {
  id: string;
  /** Leaflet order: [lat, lng][] */
  points: [number, number][];
  color?: string;
  weight?: number;
  opacity?: number;
  dashArray?: string;
  label?: string;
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
  polylines?: MapPolylineItem[];
  polygons?: MapPolygonItem[];
  draftVertices?: [number, number][]; // [lng, lat][]
  onMapClick?: (lat: number, lng: number) => void;
  className?: string;
  ariaLabel?: string;
  interactiveCursor?: 'grab' | 'crosshair';
  fitBoundsKey?: string | number;
}

const DEFAULT_CENTER: [number, number] = [12.9716, 77.5946]; // Bengaluru

function buildCustomMarkerIcon(marker: MapMarkerItem): L.DivIcon | null {
  const kind = marker.kind ?? 'dot';
  if (kind === 'dot') return null;

  const color =
    marker.color ??
    (kind === 'pickup'
      ? '#4f46e5'
      : kind === 'dropoff'
        ? '#059669'
        : kind === 'hub'
          ? '#4f46e5'
          : '#10b981');

  if (kind === 'driver') {
    const deg = Number.isFinite(marker.heading) ? marker.heading! : 0;
    return L.divIcon({
      className: 'dispatchos-smooth-marker',
      iconSize: [38, 38],
      iconAnchor: [19, 19],
      html: `<div style="position:relative;width:38px;height:38px;display:flex;align-items:center;justify-content:center;">
        ${marker.live ? '<span class="dispatchos-radar-halo"></span>' : ''}
        <div style="position:relative;z-index:2;width:30px;height:30px;border-radius:9999px;background:${color};border:2.5px solid #ffffff;box-shadow:0 4px 14px rgba(15,23,42,0.35);display:flex;align-items:center;justify-content:center;transform:rotate(${deg}deg);transition:transform 0.55s ease;">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polygon points="12 2 19 21 12 17 5 21 12 2" fill="#ffffff" stroke="none"></polygon>
          </svg>
        </div>
      </div>`,
    });
  }

  if (kind === 'pickup' || kind === 'dropoff') {
    const letter = kind === 'pickup' ? 'P' : 'D';
    return L.divIcon({
      className: 'dispatchos-pin-marker',
      iconSize: [32, 38],
      iconAnchor: [16, 36],
      html: `<div style="display:flex;flex-direction:column;align-items:center;">
        <div style="width:28px;height:28px;border-radius:9999px;background:${color};border:2.5px solid #ffffff;box-shadow:0 4px 12px rgba(15,23,42,0.32);color:#ffffff;font-family:'Plus Jakarta Sans',sans-serif;font-weight:800;font-size:12px;display:flex;align-items:center;justify-content:center;">${letter}</div>
        <div style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:7px solid ${color};margin-top:-1px;"></div>
      </div>`,
    });
  }

  // Hub square-rounded marker
  return L.divIcon({
    className: 'dispatchos-hub-marker',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div style="width:28px;height:28px;border-radius:9px;background:${color};border:2.5px solid #ffffff;box-shadow:0 4px 12px rgba(15,23,42,0.3);color:#ffffff;font-family:'Plus Jakarta Sans',sans-serif;font-weight:800;font-size:11px;display:flex;align-items:center;justify-content:center;">H</div>`,
  });
}

export function LeafletMap({
  center = DEFAULT_CENTER,
  zoom = 12,
  markers = [],
  polylines = [],
  polygons = [],
  draftVertices = [],
  onMapClick,
  className,
  ariaLabel = 'Interactive delivery operations map',
  interactiveCursor = 'grab',
  fitBoundsKey,
}: LeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const markerGroupRef = useRef<L.LayerGroup | null>(null);
  const markerCacheRef = useRef<Map<string, L.Marker | L.CircleMarker>>(new Map());
  const circleCacheRef = useRef<Map<string, L.Circle>>(new Map());
  const onClickRef = useRef<typeof onMapClick>(onMapClick);
  const lastFitKeyRef = useRef<string | number | undefined>(undefined);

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

    const overlayGroup = L.layerGroup().addTo(map);
    const markerGroup = L.layerGroup().addTo(map);

    map.on('click', (event: L.LeafletMouseEvent) => {
      if (onClickRef.current) {
        onClickRef.current(
          Number(event.latlng.lat.toFixed(6)),
          Number(event.latlng.lng.toFixed(6))
        );
      }
    });

    mapRef.current = map;
    overlayGroupRef.current = overlayGroup;
    markerGroupRef.current = markerGroup;

    // Recalculate tile layout whenever a hidden tab or responsive breakpoint reveals/resizes the map
    const el = containerRef.current;
    let resizeFrame: number | null = null;
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (el.offsetWidth === 0 || el.offsetHeight === 0) return;
            if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
            resizeFrame = requestAnimationFrame(() => {
              map.invalidateSize({ animate: false });
              resizeFrame = null;
            });
          })
        : null;
    resizeObserver?.observe(el);

    return () => {
      if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
      overlayGroupRef.current = null;
      markerGroupRef.current = null;
      markerCacheRef.current.clear();
      circleCacheRef.current.clear();
    };
    // Intentionally initialize once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-center map smoothly when explicit center changes (only when fitBoundsKey is unset)
  const centerLat = center[0];
  const centerLng = center[1];
  useEffect(() => {
    const map = mapRef.current;
    if (!map || fitBoundsKey !== undefined) return;
    map.setView([centerLat, centerLng], map.getZoom(), { animate: true });
  }, [centerLat, centerLng, fitBoundsKey]);

  // Sync polygons, polylines, radius circles, and draft vertices
  useEffect(() => {
    const group = overlayGroupRef.current;
    if (!group) return;
    group.clearLayers();
    circleCacheRef.current.clear();

    for (const poly of polygons) {
      const outer = poly.geometry.coordinates[0];
      if (!outer || outer.length < 3) continue;
      const latLngs = outer.map(([lng, lat]) => [lat, lng] as [number, number]);
      const baseColor = poly.color ?? (poly.active === false ? '#64748b' : '#4f46e5');
      const layer = L.polygon(latLngs, {
        color: poly.selected ? '#0ea5e9' : baseColor,
        weight: poly.selected ? 3 : 2,
        opacity: poly.active === false ? 0.55 : 0.9,
        fillColor: baseColor,
        fillOpacity: poly.selected ? 0.28 : poly.active === false ? 0.08 : 0.14,
        dashArray: poly.active === false ? '6 6' : undefined,
      });
      layer.bindTooltip(poly.label, { sticky: true });
      layer.addTo(group);
    }

    for (const line of polylines) {
      if (line.points.length < 2) continue;
      const pl = L.polyline(line.points, {
        color: line.color ?? '#4f46e5',
        weight: line.weight ?? 4,
        opacity: line.opacity ?? 0.85,
        dashArray: line.dashArray,
        lineCap: 'round',
        lineJoin: 'round',
      });
      if (line.label) pl.bindTooltip(line.label, { sticky: true });
      pl.addTo(group);
    }

    for (const marker of markers) {
      if (marker.radiusMeters && marker.radiusMeters > 0) {
        const color = marker.color ?? '#4f46e5';
        const circle = L.circle([marker.lat, marker.lng], {
          radius: marker.radiusMeters,
          color,
          weight: 1.5,
          opacity: 0.5,
          fillColor: color,
          fillOpacity: 0.07,
        }).addTo(group);
        circleCacheRef.current.set(marker.id, circle);
      }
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
  }, [polygons, polylines, draftVertices, markers]);

  // Smoothly update markers in-place using persistent cache (no flicker on live GPS pings)
  useEffect(() => {
    const group = markerGroupRef.current;
    if (!group) return;
    const cache = markerCacheRef.current;
    const seenIds = new Set<string>();

    for (const marker of markers) {
      seenIds.add(marker.id);
      const customIcon = buildCustomMarkerIcon(marker);
      const existing = cache.get(marker.id);

      if (existing) {
        existing.setLatLng([marker.lat, marker.lng]);
        if (existing instanceof L.Marker && customIcon) {
          existing.setIcon(customIcon);
        } else if (existing instanceof L.CircleMarker) {
          existing.setStyle({ fillColor: marker.color ?? '#4f46e5' });
        }
        existing.setTooltipContent(marker.label);
      } else if (customIcon) {
        const m = L.marker([marker.lat, marker.lng], {
          icon: customIcon,
          zIndexOffset: marker.kind === 'driver' ? 500 : 100,
        });
        m.bindTooltip(marker.label, {
          direction: 'top',
          offset: marker.kind === 'driver' ? [0, -18] : [0, -24],
        });
        m.addTo(group);
        cache.set(marker.id, m);
      } else {
        const cm = L.circleMarker([marker.lat, marker.lng], {
          radius: 8,
          color: '#ffffff',
          weight: 2,
          fillColor: marker.color ?? '#4f46e5',
          fillOpacity: 1,
        });
        cm.bindTooltip(marker.label, { direction: 'top', offset: [0, -8] });
        cm.addTo(group);
        cache.set(marker.id, cm);
      }
    }

    for (const [id, layer] of cache.entries()) {
      if (!seenIds.has(id)) {
        group.removeLayer(layer);
        cache.delete(id);
      }
    }
  }, [markers]);

  // Fit bounds once per fitBoundsKey change (prevents fighting manual pan/zoom during live updates)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || fitBoundsKey === undefined || lastFitKeyRef.current === fitBoundsKey) {
      return;
    }
    const pts: [number, number][] = [];
    for (const m of markers) pts.push([m.lat, m.lng]);
    for (const l of polylines) {
      for (const p of l.points) pts.push(p);
    }
    if (pts.length >= 2) {
      const bounds = L.latLngBounds(pts);
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 15, animate: true });
      lastFitKeyRef.current = fitBoundsKey;
    } else if (pts.length === 1) {
      map.setView(pts[0]!, 13, { animate: true });
      lastFitKeyRef.current = fitBoundsKey;
    }
  }, [fitBoundsKey, markers, polylines]);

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
