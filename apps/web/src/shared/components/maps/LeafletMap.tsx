import L from 'leaflet';
import {
  Crosshair,
  Expand,
  Layers,
  Minimize2,
  Minus,
  Plus,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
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
  animated?: boolean;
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

type MapStyleId = 'voyager' | 'minimal' | 'dark' | 'satellite';

interface MapStyleDef {
  id: MapStyleId;
  label: string;
  url: string;
  attribution: string;
  subdomains?: string;
  maxZoom: number;
}

const MAP_STYLES: Record<MapStyleId, MapStyleDef> = {
  voyager: {
    id: 'voyager',
    label: 'Street',
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    subdomains: 'abcd',
    maxZoom: 20,
  },
  minimal: {
    id: 'minimal',
    label: 'Minimal',
    url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    subdomains: 'abcd',
    maxZoom: 20,
  },
  dark: {
    id: 'dark',
    label: 'Dark',
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    subdomains: 'abcd',
    maxZoom: 20,
  },
  satellite: {
    id: 'satellite',
    label: 'Satellite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri World Imagery',
    maxZoom: 19,
  },
};

const STYLE_ORDER: MapStyleId[] = ['voyager', 'minimal', 'dark', 'satellite'];
const DEFAULT_CENTER: [number, number] = [12.9716, 77.5946]; // Bengaluru

function isDocumentDark(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.classList.contains('dark');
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
      iconSize: [42, 42],
      iconAnchor: [21, 21],
      html: `<div style="position:relative;width:42px;height:42px;display:flex;align-items:center;justify-content:center;">
        ${marker.live ? '<span class="dispatchos-radar-halo"></span>' : ''}
        <div style="position:relative;z-index:2;width:32px;height:32px;border-radius:9999px;background:linear-gradient(135deg,${color},#059669);border:2.5px solid #ffffff;box-shadow:0 6px 18px rgba(15,23,42,0.38),0 0 0 3px ${color}33;display:flex;align-items:center;justify-content:center;transform:rotate(${deg}deg);transition:transform 0.55s ease;">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <polygon points="12 2.5 19.5 20.5 12 16.5 4.5 20.5 12 2.5" fill="#ffffff"></polygon>
          </svg>
        </div>
      </div>`,
    });
  }

  if (kind === 'pickup' || kind === 'dropoff') {
    const letter = kind === 'pickup' ? 'P' : 'D';
    return L.divIcon({
      className: 'dispatchos-pin-marker',
      iconSize: [34, 42],
      iconAnchor: [17, 40],
      html: `<div style="display:flex;flex-direction:column;align-items:center;filter:drop-shadow(0 6px 10px rgba(15,23,42,0.32));">
        <div style="width:30px;height:30px;border-radius:9999px;background:${color};border:2.5px solid #ffffff;color:#ffffff;font-family:'Plus Jakarta Sans',sans-serif;font-weight:800;font-size:12px;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 3px ${color}2e;">${letter}</div>
        <div style="width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:8px solid ${color};margin-top:-1px;"></div>
      </div>`,
    });
  }

  // Hub rounded-square beacon marker
  return L.divIcon({
    className: 'dispatchos-hub-marker',
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    html: `<div style="position:relative;width:32px;height:32px;display:flex;align-items:center;justify-content:center;">
      <span style="position:absolute;inset:0;border-radius:11px;background:${color};opacity:0.18;transform:scale(1.22);"></span>
      <div style="position:relative;z-index:2;width:28px;height:28px;border-radius:9px;background:${color};border:2.5px solid #ffffff;box-shadow:0 5px 14px rgba(15,23,42,0.34);color:#ffffff;font-family:'Plus Jakarta Sans',sans-serif;font-weight:800;font-size:11px;display:flex;align-items:center;justify-content:center;">H</div>
    </div>`,
  });
}

function buildDraftVertexIcon(index: number): L.DivIcon {
  const isFirst = index === 0;
  const bg = isFirst ? '#10b981' : '#f59e0b';
  const ring = isFirst ? 'rgba(16,185,129,0.28)' : 'rgba(245,158,11,0.25)';
  return L.divIcon({
    className: 'dispatchos-vertex-marker',
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    html: `<div style="width:24px;height:24px;border-radius:9999px;background:${bg};border:2px solid #ffffff;box-shadow:0 0 0 4px ${ring},0 3px 8px rgba(15,23,42,0.3);color:#ffffff;font-family:'Inter',sans-serif;font-weight:700;font-size:10px;display:flex;align-items:center;justify-content:center;">${index + 1}</div>`,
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
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const markerGroupRef = useRef<L.LayerGroup | null>(null);
  const markerCacheRef = useRef<Map<string, L.Marker | L.CircleMarker>>(new Map());
  const onClickRef = useRef<typeof onMapClick>(onMapClick);
  const lastFitKeyRef = useRef<string | number | undefined>(undefined);
  const userChoseStyleRef = useRef(false);

  const [styleId, setStyleId] = useState<MapStyleId>(() =>
    isDocumentDark() ? 'dark' : 'voyager'
  );
  const [styleMenuOpen, setStyleMenuOpen] = useState(false);
  const [currentZoom, setCurrentZoom] = useState(zoom);
  const [cursorCoords, setCursorCoords] = useState<[number, number]>(center);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    onClickRef.current = onMapClick;
  }, [onMapClick]);

  // Sync map basemap automatically when app light/dark theme toggles (unless user manually picked a style)
  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => {
      if (userChoseStyleRef.current) return;
      setStyleId(isDocumentDark() ? 'dark' : 'voyager');
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center,
      zoom,
      zoomControl: false,
      attributionControl: true,
    });

    const initialStyle = MAP_STYLES[styleId];
    const tileLayer = L.tileLayer(initialStyle.url, {
      maxZoom: initialStyle.maxZoom,
      attribution: initialStyle.attribution,
      ...(initialStyle.subdomains ? { subdomains: initialStyle.subdomains } : {}),
    }).addTo(map);
    tileLayerRef.current = tileLayer;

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

    map.on('zoomend', () => setCurrentZoom(map.getZoom()));
    map.on('mousemove', (event: L.LeafletMouseEvent) => {
      setCursorCoords([
        Number(event.latlng.lat.toFixed(5)),
        Number(event.latlng.lng.toFixed(5)),
      ]);
    });

    mapRef.current = map;
    overlayGroupRef.current = overlayGroup;
    markerGroupRef.current = markerGroup;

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
      tileLayerRef.current = null;
      overlayGroupRef.current = null;
      markerGroupRef.current = null;
      markerCacheRef.current.clear();
    };
    // Intentionally initialize once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swap basemap tiles seamlessly when styleId changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const def = MAP_STYLES[styleId];
    const nextLayer = L.tileLayer(def.url, {
      maxZoom: def.maxZoom,
      attribution: def.attribution,
      ...(def.subdomains ? { subdomains: def.subdomains } : {}),
    }).addTo(map);
    nextLayer.bringToBack();
    tileLayerRef.current = nextLayer;
  }, [styleId]);

  // Listen for browser fullscreen exit (e.g. Escape key)
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      setTimeout(() => mapRef.current?.invalidateSize({ animate: false }), 120);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Re-center map smoothly when explicit center changes (only when fitBoundsKey is unset)
  const centerLat = center[0];
  const centerLng = center[1];
  useEffect(() => {
    const map = mapRef.current;
    if (!map || fitBoundsKey !== undefined) return;
    map.setView([centerLat, centerLng], map.getZoom(), { animate: true });
  }, [centerLat, centerLng, fitBoundsKey]);

  // Sync polygons, dual-layer cased polylines, radius circles, and numbered draft vertices
  useEffect(() => {
    const group = overlayGroupRef.current;
    if (!group) return;
    group.clearLayers();

    for (const poly of polygons) {
      const outer = poly.geometry.coordinates[0];
      if (!outer || outer.length < 3) continue;
      const latLngs = outer.map(([lng, lat]) => [lat, lng] as [number, number]);
      const baseColor = poly.color ?? (poly.active === false ? '#64748b' : '#4f46e5');
      const baseFill = poly.selected ? 0.28 : poly.active === false ? 0.08 : 0.16;
      const layer = L.polygon(latLngs, {
        color: poly.selected ? '#0ea5e9' : baseColor,
        weight: poly.selected ? 3 : 2,
        opacity: poly.active === false ? 0.55 : 0.92,
        fillColor: baseColor,
        fillOpacity: baseFill,
        dashArray: poly.active === false ? '6 6' : undefined,
      });
      layer.bindTooltip(poly.label, {
        sticky: true,
        className: 'dispatchos-map-tooltip',
      });
      layer.on('mouseover', () => {
        layer.setStyle({ weight: 3.2, fillOpacity: Math.min(baseFill + 0.14, 0.42) });
      });
      layer.on('mouseout', () => {
        layer.setStyle({ weight: poly.selected ? 3 : 2, fillOpacity: baseFill });
      });
      layer.addTo(group);
    }

    for (const line of polylines) {
      if (line.points.length < 2) continue;
      const primaryColor = line.color ?? '#4f46e5';
      const weight = line.weight ?? 4;

      // Subtle crisp outer casing so routes pop against busy streets or satellite imagery
      if (!line.dashArray) {
        L.polyline(line.points, {
          color: styleId === 'dark' ? '#0f172a' : '#ffffff',
          weight: weight + 4,
          opacity: 0.65,
          lineCap: 'round',
          lineJoin: 'round',
          interactive: false,
        }).addTo(group);
      }

      const pl = L.polyline(line.points, {
        color: primaryColor,
        weight,
        opacity: line.opacity ?? 0.92,
        dashArray: line.dashArray,
        lineCap: 'round',
        lineJoin: 'round',
        ...(line.animated ? { className: 'dispatchos-route-animated' } : {}),
      });
      if (line.label) {
        pl.bindTooltip(line.label, {
          sticky: true,
          className: 'dispatchos-map-tooltip',
        });
      }
      pl.addTo(group);
    }

    for (const marker of markers) {
      if (marker.radiusMeters && marker.radiusMeters > 0) {
        const color = marker.color ?? '#4f46e5';
        L.circle([marker.lat, marker.lng], {
          radius: marker.radiusMeters,
          color,
          weight: 1.5,
          opacity: 0.42,
          dashArray: '4 6',
          fillColor: color,
          fillOpacity: 0.06,
          interactive: false,
        }).addTo(group);
      }
    }

    if (draftVertices.length > 0) {
      const latLngs = draftVertices.map(([lng, lat]) => [lat, lng] as [number, number]);
      if (latLngs.length >= 3) {
        L.polygon(latLngs, {
          color: '#f59e0b',
          weight: 2.5,
          dashArray: '6 5',
          fillColor: '#f59e0b',
          fillOpacity: 0.18,
        }).addTo(group);
      } else if (latLngs.length === 2) {
        L.polyline(latLngs, {
          color: '#f59e0b',
          weight: 2.5,
          dashArray: '6 5',
        }).addTo(group);
      }

      latLngs.forEach((pt, idx) => {
        L.marker(pt, { icon: buildDraftVertexIcon(idx), zIndexOffset: 600 })
          .bindTooltip(idx === 0 ? 'Start point (#1)' : `Vertex #${idx + 1}`, {
            direction: 'top',
            offset: [0, -14],
            className: 'dispatchos-map-tooltip',
          })
          .addTo(group);
      });
    }
  }, [polygons, polylines, draftVertices, markers, styleId]);

  // Smoothly update markers in-place using persistent cache (zero flicker on live GPS pings)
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
          zIndexOffset: marker.kind === 'driver' ? 500 : 120,
        });
        m.bindTooltip(marker.label, {
          direction: 'top',
          offset: marker.kind === 'driver' ? [0, -20] : [0, -28],
          className: 'dispatchos-map-tooltip',
        });
        m.addTo(group);
        cache.set(marker.id, m);
      } else {
        const cm = L.circleMarker([marker.lat, marker.lng], {
          radius: 8,
          color: '#ffffff',
          weight: 2.5,
          fillColor: marker.color ?? '#4f46e5',
          fillOpacity: 1,
        });
        cm.bindTooltip(marker.label, {
          direction: 'top',
          offset: [0, -10],
          className: 'dispatchos-map-tooltip',
        });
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

  const fitAllFeatures = useCallback(
    (animate = true) => {
      const map = mapRef.current;
      if (!map) return;
      const pts: [number, number][] = [];
      for (const m of markers) pts.push([m.lat, m.lng]);
      for (const l of polylines) {
        for (const p of l.points) pts.push(p);
      }
      for (const poly of polygons) {
        const outer = poly.geometry.coordinates[0];
        if (!outer) continue;
        for (const [lng, lat] of outer) pts.push([lat, lng]);
      }
      if (pts.length >= 2) {
        map.fitBounds(L.latLngBounds(pts), {
          padding: [48, 48],
          maxZoom: 15,
          animate,
        });
      } else if (pts.length === 1) {
        map.setView(pts[0]!, 14, { animate });
      } else {
        map.setView(center, zoom, { animate });
      }
    },
    [markers, polylines, polygons, center, zoom]
  );

  // Fit bounds once per fitBoundsKey change (doesn't fight user pan/zoom during live pings)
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
      map.fitBounds(L.latLngBounds(pts), { padding: [48, 48], maxZoom: 15, animate: true });
      lastFitKeyRef.current = fitBoundsKey;
    } else if (pts.length === 1) {
      map.setView(pts[0]!, 13, { animate: true });
      lastFitKeyRef.current = fitBoundsKey;
    }
  }, [fitBoundsKey, markers, polylines]);

  const handleToggleFullscreen = async () => {
    const el = wrapperRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      } else {
        setIsFullscreen((prev) => !prev);
      }
    } catch {
      setIsFullscreen((prev) => !prev);
    }
  };

  return (
    <div
      ref={wrapperRef}
      className={cn(
        'dispatchos-map-container group relative z-0 h-[360px] w-full overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-muted)] shadow-[var(--shadow-sm)]',
        interactiveCursor === 'crosshair' && 'cursor-crosshair',
        isFullscreen && '!fixed !inset-0 !z-[100] !h-screen !w-screen !rounded-none',
        className
      )}
    >
      <div
        ref={containerRef}
        role="application"
        aria-label={ariaLabel}
        className="h-full w-full"
      />

      {/* Frosted-Glass Floating Controls (Top-Right) */}
      <div className="pointer-events-none absolute right-3 top-3 z-[450] flex flex-col items-end gap-2">
        {/* Layer / Basemap Switcher */}
        <div className="pointer-events-auto relative">
          <button
            type="button"
            onClick={() => setStyleMenuOpen((prev) => !prev)}
            aria-label="Change map style"
            aria-expanded={styleMenuOpen}
            className="dispatchos-map-glass flex h-9 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition hover:scale-[1.02] active:scale-[0.98]"
          >
            <Layers className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span className="hidden sm:inline">{MAP_STYLES[styleId].label}</span>
          </button>

          {styleMenuOpen ? (
            <div className="dispatchos-map-glass absolute right-0 top-11 grid w-36 grid-cols-1 gap-1 rounded-xl p-1.5 shadow-[var(--shadow-md)]">
              {STYLE_ORDER.map((id) => {
                const def = MAP_STYLES[id];
                const active = styleId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      userChoseStyleRef.current = true;
                      setStyleId(id);
                      setStyleMenuOpen(false);
                    }}
                    className={cn(
                      'flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold transition-colors',
                      active
                        ? 'bg-[var(--accent-primary)] text-white'
                        : 'text-[var(--text-primary)] hover:bg-[var(--bg-muted)]'
                    )}
                  >
                    <span>{def.label}</span>
                    {active ? <span className="h-1.5 w-1.5 rounded-full bg-white" /> : null}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        {/* Zoom + / - */}
        <div className="dispatchos-map-glass pointer-events-auto flex flex-col overflow-hidden rounded-xl">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn()}
            aria-label="Zoom in"
            className="flex h-8 w-8 cursor-pointer items-center justify-center border-b border-[var(--border-subtle)]/80 transition-colors hover:bg-[var(--bg-muted)]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            aria-label="Zoom out"
            className="flex h-8 w-8 cursor-pointer items-center justify-center transition-colors hover:bg-[var(--bg-muted)]"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Fit Bounds / Recenter */}
        <button
          type="button"
          onClick={() => fitAllFeatures(true)}
          aria-label="Fit all markers and zones"
          title="Fit all markers & zones"
          className="dispatchos-map-glass pointer-events-auto flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl transition hover:scale-[1.03] hover:bg-[var(--bg-muted)] active:scale-[0.97]"
        >
          <Crosshair className="h-4 w-4" aria-hidden="true" />
        </button>

        {/* Fullscreen Toggle */}
        <button
          type="button"
          onClick={() => void handleToggleFullscreen()}
          aria-label={isFullscreen ? 'Exit fullscreen map' : 'Open fullscreen map'}
          title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen map'}
          className="dispatchos-map-glass pointer-events-auto flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl transition hover:scale-[1.03] hover:bg-[var(--bg-muted)] active:scale-[0.97]"
        >
          {isFullscreen ? (
            <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Expand className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Live Zoom & Coordinates Telemetry Pill (Bottom-Left) */}
      <div className="dispatchos-map-glass pointer-events-none absolute bottom-2.5 left-3 z-[450] hidden items-center gap-2 rounded-lg px-2.5 py-1 font-mono text-[10px] font-medium tabular-nums sm:inline-flex">
        <span className="font-bold text-[var(--accent-primary)]">Z{currentZoom}</span>
        <span className="h-2.5 w-px bg-[var(--border-strong)]" aria-hidden="true" />
        <span className="text-[var(--text-secondary)]">
          {cursorCoords[0].toFixed(4)}, {cursorCoords[1].toFixed(4)}
        </span>
      </div>
    </div>
  );
}
