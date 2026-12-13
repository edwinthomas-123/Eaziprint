import '../utils/leafletPatch';
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { 
  MapPin, Printer, Navigation, Compass, Search, 
  CheckCircle2, Clock, Phone, ExternalLink, Layers, 
  RotateCcw, Sparkles, Filter, ChevronRight, AlertCircle, 
  Eye, Maximize2, Minimize2, Crosshair, Radio, ShieldCheck,
  Map as MapIcon, ArrowUpRight
} from 'lucide-react';
import { Shop } from '../types';
import { isShopCurrentlyOpen } from '../utils';
import { 
  calculateDistanceKm, 
  formatDistance, 
  getCurrentCoordinates, 
  watchCurrentCoordinates,
  getGoogleMapsPinUrl 
} from '../utils/location';

export interface MapLocatorProps {
  shops: Shop[];
  onSwitchToList?: () => void;
  selectedShopId?: string;
  onSelectShop?: (shop: Shop) => void;
  onUserLocationChange?: (coords: { lat: number; lng: number; accuracy?: number } | null) => void;
  onVisibleShopsChange?: (shops: Shop[]) => void;
  initialUserCoords?: { lat: number; lng: number; accuracy?: number } | null;
  className?: string;
}

// Kerala Key District Anchor Centers for Quick-Jump
const KERALA_DISTRICT_CENTERS: Record<string, { lat: number; lng: number; zoom: number }> = {
  'All Kerala': { lat: 10.15, lng: 76.5, zoom: 7.8 },
  'Ernakulam': { lat: 9.9816, lng: 76.2764, zoom: 12.5 },
  'Thiruvananthapuram': { lat: 8.5241, lng: 76.9366, zoom: 12.5 },
  'Kozhikode': { lat: 11.2588, lng: 75.7804, zoom: 12.5 },
  'Thrissur': { lat: 10.5276, lng: 76.2144, zoom: 12.5 },
  'Kottayam': { lat: 9.5916, lng: 76.5222, zoom: 12.5 },
  'Alappuzha': { lat: 9.4981, lng: 76.3388, zoom: 12.5 },
  'Palakkad': { lat: 10.7867, lng: 76.6548, zoom: 12.5 },
  'Kannur': { lat: 11.8745, lng: 75.3704, zoom: 12.5 },
  'Malappuram': { lat: 11.0732, lng: 76.0740, zoom: 12.5 },
  'Kollam': { lat: 8.8932, lng: 76.6141, zoom: 12.5 },
};

// High-Detail Tile Layer Styles
const TILE_STYLES = {
  voyager: {
    name: 'Street View (Retina HD)',
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    attribution: '&copy; <a href="https://carto.com/">CARTO</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 20
  },
  satellite: {
    name: 'Satellite Aerial HD',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community',
    maxZoom: 19
  },
  osm: {
    name: 'OpenStreetMap Detailed',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19
  },
  dark: {
    name: 'Night Contrast',
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; <a href="https://carto.com/">CARTO</a>',
    maxZoom: 19
  }
};

export function MapLocator({ 
  shops, 
  onSwitchToList, 
  selectedShopId, 
  onSelectShop,
  onUserLocationChange,
  onVisibleShopsChange,
  initialUserCoords,
  className = ''
}: MapLocatorProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const currentTileStyleRef = useRef<string>('voyager');
  const hasFittedBoundsRef = useRef<boolean>(false);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const userMarkerLayerRef = useRef<L.LayerGroup | null>(null);
  const watchStopRef = useRef<(() => void) | null>(null);

  // User location & syncing state
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number; accuracy?: number } | null>(
    initialUserCoords || null
  );
  const [isLocating, setIsLocating] = useState(false);
  const [isLiveTracking, setIsLiveTracking] = useState(false);
  const [isPickOnMapMode, setIsPickOnMapMode] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [locationAccuracyDesc, setLocationAccuracyDesc] = useState<string | null>(null);
  const [activeDistrict, setActiveDistrict] = useState<string>('All Kerala');
  const [tileStyle, setTileStyle] = useState<'voyager' | 'satellite' | 'osm' | 'dark'>('voyager');
  const [focusedShop, setFocusedShop] = useState<Shop | null>(null);
  const [filterQuery, setFilterQuery] = useState('');
  const [distanceRadius, setDistanceRadius] = useState<number | 'all'>('all');
  const [syncWithViewport, setSyncWithViewport] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [viewportShops, setViewportShops] = useState<Shop[]>([]);

  // Update userCoords if initialUserCoords changes
  useEffect(() => {
    if (initialUserCoords && !userCoords) {
      setUserCoords(initialUserCoords);
    }
  }, [initialUserCoords]);

  // Notify parent of location changes
  useEffect(() => {
    if (onUserLocationChange) {
      onUserLocationChange(userCoords);
    }
  }, [userCoords, onUserLocationChange]);

  // Compute shops with distance and coordinates
  const augmentedShops = useMemo(() => {
    return shops.map((shop, idx) => {
      // Use exact coordinates or fallback to Kochi distribution
      const lat = shop.location?.lat || (9.9312 + ((idx * 0.035) % 1.5) - 0.5);
      const lng = shop.location?.lng || (76.2673 + ((idx * 0.025) % 1.2) - 0.4);

      let distanceKm: number | null = null;
      if (userCoords) {
        distanceKm = calculateDistanceKm(userCoords.lat, userCoords.lng, lat, lng);
      }

      return {
        ...shop,
        computedPos: { lat, lng },
        distanceKm
      };
    }).sort((a, b) => {
      if (a.distanceKm !== null && b.distanceKm !== null) {
        return a.distanceKm - b.distanceKm;
      }
      return 0;
    });
  }, [shops, userCoords]);

  // Filtered by search box, distance radius & viewport
  const displayShops = useMemo(() => {
    let list = augmentedShops;

    // Filter by search query
    if (filterQuery.trim()) {
      const q = filterQuery.toLowerCase().trim();
      list = list.filter(s => 
        s.name.toLowerCase().includes(q) ||
        s.address.toLowerCase().includes(q) ||
        (s.district && s.district.toLowerCase().includes(q))
      );
    }

    // Filter by distance radius if userCoords available
    if (userCoords && distanceRadius !== 'all') {
      list = list.filter(s => s.distanceKm !== null && s.distanceKm <= distanceRadius);
    }

    // Filter by map viewport if syncWithViewport is true
    if (syncWithViewport && viewportShops.length > 0) {
      const ids = new Set(viewportShops.map(s => s.id));
      list = list.filter(s => ids.has(s.id));
    }

    return list;
  }, [augmentedShops, filterQuery, distanceRadius, syncWithViewport, viewportShops, userCoords]);

  // Initialize Map
  useEffect(() => {
    if (!mapContainerRef.current) return;
    if (mapInstanceRef.current) return;

    // In React StrictMode or container reuse, clear previous leaflet instance ID from DOM node
    if ((mapContainerRef.current as any)._leaflet_id) {
      delete (mapContainerRef.current as any)._leaflet_id;
    }

    let isDisposed = false;
    let updateViewportTimer: any = null;

    // Create Leaflet Map Instance with Kerala default center
    const map = L.map(mapContainerRef.current, {
      center: userCoords ? [userCoords.lat, userCoords.lng] : [10.05, 76.45],
      zoom: userCoords ? 13 : 8,
      zoomControl: false,
      attributionControl: false,
      maxZoom: 20
    });

    // Add Zoom Control at top right
    L.control.zoom({ position: 'topright' }).addTo(map);

    // Add Scale Control (metric in meters/km) for high accuracy reference
    L.control.scale({ imperial: false, metric: true, position: 'bottomleft' }).addTo(map);

    // Add Tile Layer
    const tileLayer = L.tileLayer(TILE_STYLES[tileStyle].url, {
      attribution: TILE_STYLES[tileStyle].attribution,
      maxZoom: TILE_STYLES[tileStyle].maxZoom,
      detectRetina: true
    }).addTo(map);

    tileLayerRef.current = tileLayer;
    currentTileStyleRef.current = tileStyle;

    // Create Layer Groups
    const markersLayer = L.layerGroup().addTo(map);
    const userLayer = L.layerGroup().addTo(map);

    mapInstanceRef.current = map;
    markersLayerRef.current = markersLayer;
    userMarkerLayerRef.current = userLayer;

    // Function to calculate visible shops in current map bounds
    const updateViewportShops = () => {
      if (isDisposed || !mapInstanceRef.current || !mapContainerRef.current) return;
      const curMap = mapInstanceRef.current;
      if (!(curMap as any)._mapPane) return;

      try {
        const bounds = curMap.getBounds();
        const visible = augmentedShops.filter(s => 
          bounds.contains([s.computedPos.lat, s.computedPos.lng])
        );
        setViewportShops(visible);
        if (onVisibleShopsChange) {
          onVisibleShopsChange(visible);
        }
      } catch {
        // Safe fallback if map is in transient state
      }
    };

    map.on('moveend zoomend', updateViewportShops);
    // Initial viewport calculation after a short tick (guarded by timer cleanup)
    updateViewportTimer = setTimeout(updateViewportShops, 400);

    return () => {
      isDisposed = true;
      if (updateViewportTimer) {
        clearTimeout(updateViewportTimer);
        updateViewportTimer = null;
      }
      if (watchStopRef.current) {
        watchStopRef.current();
        watchStopRef.current = null;
      }

      const instance = mapInstanceRef.current;
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
      userMarkerLayerRef.current = null;
      tileLayerRef.current = null;

      if (instance) {
        try {
          instance.off();
          instance.stop();
          instance.remove();
        } catch {
          // ignore
        }
      }

      if (mapContainerRef.current) {
        delete (mapContainerRef.current as any)._leaflet_id;
      }
    };
  }, []);

  // Update Tile Layer when tileStyle changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !(map as any)._mapPane || !tileLayerRef.current) return;
    if (currentTileStyleRef.current === tileStyle) return;

    try {
      map.removeLayer(tileLayerRef.current);
    } catch {
      // Ignore
    }

    try {
      const newLayer = L.tileLayer(TILE_STYLES[tileStyle].url, {
        attribution: TILE_STYLES[tileStyle].attribution,
        maxZoom: TILE_STYLES[tileStyle].maxZoom,
        detectRetina: true
      }).addTo(map);

      tileLayerRef.current = newLayer;
      currentTileStyleRef.current = tileStyle;
    } catch {
      // ignore
    }
  }, [tileStyle]);

  // Invalidate map size on fullscreen or container resize
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !(map as any)._mapPane) return;
    const timer = setTimeout(() => {
      const curMap = mapInstanceRef.current;
      if (curMap && (curMap as any)._mapPane) {
        try {
          curMap.invalidateSize();
        } catch {
          // ignore
        }
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [isFullscreen]);

  // Click on map when pickOnMapMode is active
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !(map as any)._mapPane) return;

    const handleMapClick = (e: L.LeafletMouseEvent) => {
      if (!isPickOnMapMode) return;
      const { lat, lng } = e.latlng;
      setUserCoords({
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        accuracy: 10 // Exact pinpoint accuracy
      });
      setLocationAccuracyDesc('Manually Picked Spot (High Precision)');
      setIsPickOnMapMode(false);
      setLocationError(null);
    };

    map.on('click', handleMapClick);
    return () => {
      try {
        map.off('click', handleMapClick);
      } catch {
        // ignore
      }
    };
  }, [isPickOnMapMode]);

  // Update Shop Markers
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer || !(map as any)._mapPane) return;

    try {
      layer.clearLayers();
    } catch {
      return;
    }

    displayShops.forEach((shop) => {
      const isOpen = isShopCurrentlyOpen(shop);
      const isSelected = focusedShop?.id === shop.id || selectedShopId === shop.id;

      // Custom High-Res HTML DivIcon
      const pinColor = isOpen ? '#10b981' : '#64748b';
      const borderClass = isSelected ? 'scale-110 z-50 ring-4 ring-indigo-500/80 shadow-2xl' : 'hover:scale-105';

      const customIcon = L.divIcon({
        className: 'custom-leaflet-pin',
        html: `
          <div style="position: relative; display: flex; flex-direction: column; align-items: center; cursor: pointer;" class="${borderClass}">
            <div style="
              background: ${isSelected ? '#4338ca' : '#ffffff'};
              color: ${isSelected ? '#ffffff' : '#0f172a'};
              border: 2px solid ${isSelected ? '#ffffff' : pinColor};
              border-radius: 12px;
              padding: 5px 9px;
              box-shadow: 0 4px 14px rgba(15, 23, 42, 0.28);
              font-family: system-ui, -apple-system, sans-serif;
              font-size: 11px;
              font-weight: 800;
              display: flex;
              align-items: center;
              gap: 5px;
              white-space: nowrap;
              transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
            ">
              <span style="
                width: 8px;
                height: 8px;
                border-radius: 50%;
                background: ${isOpen ? '#10b981' : '#94a3b8'};
                display: inline-block;
                box-shadow: 0 0 6px ${isOpen ? '#10b981' : 'transparent'};
              "></span>
              <span style="letter-spacing: -0.2px;">${escapeHtml(shop.name.split('-')[0].slice(0, 18))}</span>
              ${shop.distanceKm !== null ? `<span style="font-size: 9.5px; opacity: 0.9; font-weight: 700; color: ${isSelected ? '#c7d2fe' : '#4f46e5'};">(${formatDistance(shop.distanceKm)})</span>` : ''}
            </div>
            <div style="
              width: 0; 
              height: 0; 
              border-left: 6px solid transparent;
              border-right: 6px solid transparent;
              border-top: 7px solid ${isSelected ? '#4338ca' : '#ffffff'};
              margin-top: -1px;
            "></div>
          </div>
        `,
        iconSize: [130, 40],
        iconAnchor: [65, 40]
      });

      const marker = L.marker([shop.computedPos.lat, shop.computedPos.lng], { icon: customIcon });

      marker.on('click', () => {
        setFocusedShop(shop);
        if (onSelectShop) onSelectShop(shop);
        const curMap = mapInstanceRef.current;
        if (curMap && (curMap as any)._mapPane) {
          try {
            curMap.stop();
            curMap.flyTo([shop.computedPos.lat, shop.computedPos.lng], Math.max(curMap.getZoom(), 14), {
              duration: 0.8
            });
          } catch {
            // ignore
          }
        }
      });

      try {
        layer.addLayer(marker);
      } catch {
        // ignore
      }
    });

    // Auto-fit bounds ONLY once if we have shops and no user coordinates set
    if (!hasFittedBoundsRef.current && displayShops.length > 0 && activeDistrict === 'All Kerala' && !userCoords && !focusedShop) {
      try {
        const layers = layer.getLayers();
        if (layers.length > 0) {
          const group = L.featureGroup(layers as L.Layer[]);
          if (group.getLayers().length > 0 && (map as any)._mapPane) {
            hasFittedBoundsRef.current = true;
            map.fitBounds(group.getBounds().pad(0.12), { maxZoom: 13, animate: false });
          }
        }
      } catch {
        // ignore
      }
    }
  }, [displayShops, focusedShop, selectedShopId, userCoords]);

  // Sync to selectedShopId prop from outside
  useEffect(() => {
    if (!selectedShopId) return;
    const target = augmentedShops.find(s => s.id === selectedShopId);
    if (target) {
      setFocusedShop(target);
      const map = mapInstanceRef.current;
      if (map && (map as any)._mapPane) {
        try {
          map.stop();
          map.flyTo([target.computedPos.lat, target.computedPos.lng], 14.5, { duration: 0.8 });
        } catch {
          // ignore
        }
      }
    }
  }, [selectedShopId, augmentedShops]);

  // Update User Location Marker & High-Accuracy Beacon
  useEffect(() => {
    const map = mapInstanceRef.current;
    const userLayer = userMarkerLayerRef.current;
    if (!map || !userLayer || !(map as any)._mapPane) return;

    try {
      userLayer.clearLayers();
    } catch {
      return;
    }

    if (userCoords) {
      // 1. High-Accuracy Circle in Meters
      const radiusMeters = userCoords.accuracy || 20;
      if (radiusMeters < 5000) {
        const circle = L.circle([userCoords.lat, userCoords.lng], {
          radius: radiusMeters,
          color: '#2563eb',
          fillColor: '#3b82f6',
          fillOpacity: 0.16,
          weight: 1.5,
          dashArray: '4, 4'
        });
        circle.bindTooltip(`GPS Accuracy: ±${Math.round(radiusMeters)} meters`, {
          permanent: false,
          direction: 'bottom'
        });
        try {
          userLayer.addLayer(circle);
        } catch {
          // ignore
        }
      }

      // 2. High-Accuracy Blue Radar Beacon Pin
      const userIcon = L.divIcon({
        className: 'user-leaflet-beacon',
        html: `
          <div style="position: relative; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center;">
            <div style="
              position: absolute;
              inset: 0;
              border-radius: 50%;
              background: #3b82f6;
              opacity: 0.45;
              animation: ping 1.8s cubic-bezier(0, 0, 0.2, 1) infinite;
            "></div>
            <div style="
              position: absolute;
              inset: 5px;
              border-radius: 50%;
              background: #1d4ed8;
              border: 3px solid #ffffff;
              box-shadow: 0 3px 10px rgba(0,0,0,0.35);
            "></div>
          </div>
        `,
        iconSize: [32, 32],
        iconAnchor: [16, 16]
      });

      const userMarker = L.marker([userCoords.lat, userCoords.lng], { icon: userIcon, zIndexOffset: 1000 });
      userMarker.bindTooltip(
        `Your Location ${userCoords.accuracy ? `(±${Math.round(userCoords.accuracy)}m)` : ''}`, 
        { permanent: false, direction: 'top' }
      );

      try {
        userLayer.addLayer(userMarker);
      } catch {
        // ignore
      }
    }
  }, [userCoords]);

  // Handle One-Time Live Geolocation Sync
  const handleLocateMe = async () => {
    setIsLocating(true);
    setLocationError(null);

    try {
      const coords = await getCurrentCoordinates();
      setUserCoords(coords);
      setLocationAccuracyDesc(coords.accuracy ? `High-Accuracy GPS (±${coords.accuracy}m)` : 'GPS Located');

      const map = mapInstanceRef.current;
      if (map && (map as any)._mapPane) {
        try {
          map.stop();
          map.flyTo([coords.lat, coords.lng], 14, {
            duration: 1.0
          });
        } catch {
          // ignore
        }
      }
    } catch (err: any) {
      console.warn('Geolocation sync failed:', err);
      setLocationError(err.message || 'Location permission was denied. You can still pick your district or tap the map.');
    } finally {
      setIsLocating(false);
    }
  };

  // Toggle Continuous Live GPS Tracking (Watch Mode)
  const toggleLiveTracking = () => {
    if (isLiveTracking) {
      // Turn off
      if (watchStopRef.current) {
        watchStopRef.current();
        watchStopRef.current = null;
      }
      setIsLiveTracking(false);
    } else {
      // Turn on
      setIsLocating(true);
      setLocationError(null);
      const stop = watchCurrentCoordinates(
        (coords) => {
          setIsLocating(false);
          setUserCoords(coords);
          setLocationAccuracyDesc(`Live GPS Tracking (±${coords.accuracy}m)`);
          setIsLiveTracking(true);

          const map = mapInstanceRef.current;
          if (map && (map as any)._mapPane) {
            try {
              map.panTo([coords.lat, coords.lng], { animate: true });
            } catch {
              // ignore
            }
          }
        },
        (err) => {
          setIsLocating(false);
          setIsLiveTracking(false);
          setLocationError(err.message || 'GPS tracking error. Please check location permissions.');
        }
      );
      watchStopRef.current = stop;
    }
  };

  // Jump to District
  const handleDistrictJump = (district: string) => {
    setActiveDistrict(district);
    const target = KERALA_DISTRICT_CENTERS[district] || KERALA_DISTRICT_CENTERS['All Kerala'];
    const map = mapInstanceRef.current;
    if (map && (map as any)._mapPane) {
      try {
        map.stop();
        map.flyTo([target.lat, target.lng], target.zoom, {
          duration: 0.9
        });
      } catch {
        // ignore
      }
    }
  };

  // Reset North / Re-center
  const handleResetView = () => {
    const map = mapInstanceRef.current;
    if (!map || !(map as any)._mapPane) return;
    try {
      map.stop();
      if (userCoords) {
        map.flyTo([userCoords.lat, userCoords.lng], 14, { duration: 0.8 });
      } else {
        handleDistrictJump(activeDistrict);
      }
    } catch {
      // ignore
    }
  };

  // Helper escape
  function escapeHtml(str: string) {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  return (
    <div className={`space-y-4 ${className} ${isFullscreen ? 'fixed inset-0 z-50 bg-slate-900 p-4 flex flex-col' : ''}`}>
      {/* Top Map Control Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-3 sm:p-4 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Title & Live Status */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shadow-2xs shrink-0">
              <Compass className={`w-5 h-5 text-indigo-600 ${isLiveTracking ? 'animate-spin' : ''}`} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-extrabold text-sm sm:text-base text-slate-900 tracking-tight">
                  Kerala Print Shop Radar
                </h3>
                {isLiveTracking ? (
                  <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-500 text-white px-2 py-0.5 rounded-full flex items-center gap-1 shadow-2xs">
                    <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping"></span>
                    <span>Live GPS Syncing</span>
                  </span>
                ) : userCoords ? (
                  <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full border border-blue-200 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 text-blue-600" />
                    <span>Location Synced</span>
                  </span>
                ) : (
                  <span className="text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                    Kerala Network
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {userCoords 
                  ? `${locationAccuracyDesc || 'Synced'} • ${displayShops.length} registered shops sorted by distance`
                  : `Showing ${displayShops.length} verified partner print shops across Kerala`}
              </p>
            </div>
          </div>

          {/* Action Buttons: Locate Me, Live Watch, Pick on Map, List Switcher */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Quick Locate Button */}
            <button
              type="button"
              onClick={handleLocateMe}
              disabled={isLocating}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95 ${
                userCoords
                  ? 'bg-blue-600 text-white hover:bg-blue-700'
                  : 'bg-indigo-600 text-white hover:bg-indigo-700'
              }`}
              title="Pinpoint your high-accuracy GPS coordinates"
            >
              <Navigation className={`w-3.5 h-3.5 ${isLocating ? 'animate-spin' : ''}`} />
              <span>{isLocating ? 'Locating...' : userCoords ? 'Re-Sync GPS' : 'Sync My Location'}</span>
            </button>

            {/* Continuous Live GPS Tracking Toggle */}
            <button
              type="button"
              onClick={toggleLiveTracking}
              className={`px-3 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
                isLiveTracking
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300 ring-2 ring-emerald-500/20'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
              title="Continuously track and recalculate shop distances as you move"
            >
              <Radio className={`w-3.5 h-3.5 ${isLiveTracking ? 'text-emerald-600 animate-pulse' : 'text-slate-500'}`} />
              <span>{isLiveTracking ? 'Tracking On' : 'Live Sync'}</span>
            </button>

            {/* Pick Point on Map for Sub-Meter Pinpoint Accuracy */}
            <button
              type="button"
              onClick={() => setIsPickOnMapMode(!isPickOnMapMode)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer border ${
                isPickOnMapMode 
                  ? 'bg-amber-100 text-amber-900 border-amber-300 ring-2 ring-amber-500/30' 
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
              title="Tap anywhere on the map to set your origin point manually"
            >
              <Crosshair className="w-3.5 h-3.5 text-slate-600" />
              <span>{isPickOnMapMode ? 'Click Map...' : 'Pick Spot'}</span>
            </button>

            {/* Switch to List View button */}
            {onSwitchToList && (
              <button
                type="button"
                onClick={onSwitchToList}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition cursor-pointer"
              >
                List View
              </button>
            )}

            {/* Fullscreen Map Toggle */}
            <button
              type="button"
              onClick={() => setIsFullscreen(!isFullscreen)}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs transition cursor-pointer"
              title={isFullscreen ? 'Exit Fullscreen' : 'Expand Fullscreen Map'}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Location Error Notice if permission denied */}
        {locationError && (
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="flex-1">
              <span>{locationError}</span>
            </div>
            <button 
              onClick={() => setLocationError(null)}
              className="text-amber-700 hover:text-amber-900 text-xs font-bold"
            >
              ✕
            </button>
          </div>
        )}

        {/* Pick On Map Guide Banner */}
        {isPickOnMapMode && (
          <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-300 text-amber-950 text-xs font-medium flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <Crosshair className="w-3.5 h-3.5 text-amber-700 animate-spin" />
              <span>Click anywhere on the map to place your pin and calculate distances from that exact spot.</span>
            </span>
            <button 
              onClick={() => setIsPickOnMapMode(false)}
              className="text-[11px] font-bold text-amber-800 hover:text-amber-950 underline cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}

        {/* Distance Radius Filter & District Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
          {/* Quick Distance Radius Filter (when location available) */}
          {userCoords && (
            <div className="flex items-center gap-1 text-xs">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1">
                Distance:
              </span>
              {[
                { label: 'All', value: 'all' as const },
                { label: '< 3 km', value: 3 },
                { label: '< 5 km', value: 5 },
                { label: '< 10 km', value: 10 },
                { label: '< 25 km', value: 25 },
              ].map((r) => (
                <button
                  key={r.label}
                  type="button"
                  onClick={() => setDistanceRadius(r.value)}
                  className={`px-2 py-0.5 rounded-md font-bold text-[11px] transition cursor-pointer ${
                    distanceRadius === r.value
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          )}

          {/* Quick Jump Districts Filter Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar text-xs">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider shrink-0 mr-1 flex items-center gap-1">
              <MapPin className="w-3 h-3 text-indigo-500" />
              <span>District:</span>
            </span>
            {Object.keys(KERALA_DISTRICT_CENTERS).map((dist) => {
              const isSelected = activeDistrict === dist;
              return (
                <button
                  key={dist}
                  type="button"
                  onClick={() => handleDistrictJump(dist)}
                  className={`px-2.5 py-1 rounded-lg font-bold text-[11px] whitespace-nowrap transition cursor-pointer ${
                    isSelected
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                  }`}
                >
                  {dist}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Interactive Map Canvas Container */}
      <div className={`relative w-full ${isFullscreen ? 'flex-1 h-full' : 'h-[520px] sm:h-[580px]'} rounded-3xl overflow-hidden border border-slate-200 shadow-md bg-slate-100`}>
        <div 
          ref={mapContainerRef} 
          className={`w-full h-full z-0 ${isPickOnMapMode ? 'cursor-crosshair' : 'cursor-grab'}`} 
        />

        {/* Floating Map Controls Overlay (Top Left: Search Input) */}
        <div className="absolute top-3 left-3 z-10 flex flex-col gap-2 max-w-[280px] sm:max-w-xs w-full pointer-events-none">
          <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-md border border-slate-200/80 p-1.5 flex items-center gap-2 pointer-events-auto">
            <Search className="w-4 h-4 text-slate-400 ml-2 shrink-0" />
            <input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Search registered shops or town..."
              className="w-full text-xs font-medium text-slate-800 bg-transparent outline-none placeholder:text-slate-400 py-1"
            />
            {filterQuery && (
              <button
                type="button"
                onClick={() => setFilterQuery('')}
                className="text-[10px] font-bold text-slate-400 hover:text-slate-600 px-1.5 cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Floating Controls (Top Right: Map Tile Layer Selector & Reset) */}
        <div className="absolute top-14 right-3 z-10 flex flex-col gap-1.5 items-end">
          {/* Map Layer Switcher */}
          <div className="bg-white/95 backdrop-blur-md rounded-xl shadow-md border border-slate-200/80 p-1 flex flex-col gap-1 text-[10px] font-bold text-slate-700">
            <button
              type="button"
              onClick={() => setTileStyle('voyager')}
              className={`px-2.5 py-1 rounded-lg transition text-left cursor-pointer flex items-center gap-1.5 ${tileStyle === 'voyager' ? 'bg-indigo-600 text-white' : 'hover:bg-slate-100'}`}
            >
              <span>Street HD</span>
            </button>
            <button
              type="button"
              onClick={() => setTileStyle('satellite')}
              className={`px-2.5 py-1 rounded-lg transition text-left cursor-pointer flex items-center gap-1.5 ${tileStyle === 'satellite' ? 'bg-indigo-600 text-white' : 'hover:bg-slate-100'}`}
            >
              <span>Satellite</span>
            </button>
            <button
              type="button"
              onClick={() => setTileStyle('osm')}
              className={`px-2.5 py-1 rounded-lg transition text-left cursor-pointer flex items-center gap-1.5 ${tileStyle === 'osm' ? 'bg-indigo-600 text-white' : 'hover:bg-slate-100'}`}
            >
              <span>OpenStreetMap</span>
            </button>
            <button
              type="button"
              onClick={() => setTileStyle('dark')}
              className={`px-2.5 py-1 rounded-lg transition text-left cursor-pointer flex items-center gap-1.5 ${tileStyle === 'dark' ? 'bg-indigo-600 text-white' : 'hover:bg-slate-100'}`}
            >
              <span>Night</span>
            </button>
          </div>

          {/* Re-Center / North Button */}
          <button
            type="button"
            onClick={handleResetView}
            className="bg-white/95 backdrop-blur-md hover:bg-white p-2 rounded-xl shadow-md border border-slate-200/80 text-slate-700 hover:text-indigo-600 transition cursor-pointer"
            title="Re-center on user position or active district"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        {/* Viewport Syncing Indicator & Toggle (Bottom Left above scale) */}
        <div className="absolute bottom-6 left-3 z-10 bg-white/95 backdrop-blur-md rounded-xl shadow-md border border-slate-200/80 px-2.5 py-1.5 flex items-center gap-2 text-xs">
          <input
            id="sync-viewport-checkbox"
            type="checkbox"
            checked={syncWithViewport}
            onChange={(e) => setSyncWithViewport(e.target.checked)}
            className="rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
          />
          <label htmlFor="sync-viewport-checkbox" className="text-[11px] font-bold text-slate-700 cursor-pointer select-none">
            Sync list with map area ({viewportShops.length} in view)
          </label>
        </div>

        {/* Bottom Floating Card: Selected Shop Details Drawer */}
        {focusedShop && (
          <div className="absolute bottom-4 inset-x-4 sm:inset-x-auto sm:right-4 sm:w-96 z-20 bg-white/98 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200 p-4 animate-in slide-in-from-bottom-4 duration-200">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5 mb-2.5">
              <div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-extrabold text-sm text-slate-900 leading-tight notranslate" translate="no">
                    {focusedShop.name}
                  </span>
                  {isShopCurrentlyOpen(focusedShop) ? (
                    <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-black uppercase px-2 py-0.5 rounded-full shrink-0 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                      Open Now
                    </span>
                  ) : (
                    <span className="bg-slate-100 text-slate-500 border border-slate-200 text-[9px] font-bold uppercase px-2 py-0.5 rounded-full shrink-0">
                      Closed
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5 notranslate" translate="no">
                  {focusedShop.address}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setFocusedShop(null)}
                className="text-slate-400 hover:text-slate-700 text-xs p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Distance & Info Highlights */}
            <div className="grid grid-cols-2 gap-2 text-xs mb-3">
              <div className="p-2 bg-indigo-50/70 rounded-xl border border-indigo-100">
                <span className="text-[10px] font-bold text-indigo-500 uppercase block">Distance</span>
                <span className="font-black text-indigo-950 text-xs">
                  {focusedShop.distanceKm !== undefined && focusedShop.distanceKm !== null
                    ? `${formatDistance(focusedShop.distanceKm)} from you`
                    : `${focusedShop.district || 'Kerala'}`}
                </span>
              </div>

              <div className="p-2 bg-emerald-50/70 rounded-xl border border-emerald-100">
                <span className="text-[10px] font-bold text-emerald-600 uppercase block">Starting Rates</span>
                <span className="font-black text-emerald-950 text-xs">
                  B&W ₹{focusedShop.pricing?.bw_single || 2} • Color ₹{focusedShop.pricing?.color_single || 8}
                </span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-2">
              <Link
                to={`/shop/${focusedShop.id}`}
                className="flex-1 py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs text-center transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Upload & Print Here</span>
              </Link>

              {focusedShop.location && (
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${focusedShop.location.lat},${focusedShop.location.lng}`}
                  target="_blank"
                  rel="noreferrer"
                  className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                  title="Open Turn-by-Turn GPS Navigation in Google Maps"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-slate-600" />
                  <span className="text-[11px]">Navigate</span>
                </a>
              )}

              {focusedShop.phone && (
                <a
                  href={`tel:${focusedShop.phone}`}
                  className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                  title={`Call ${focusedShop.phone}`}
                >
                  <Phone className="w-3.5 h-3.5 text-slate-600" />
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Nearby Registered Shops Quick Grid / Proximity Carousel */}
      <div className="space-y-2.5 pt-1">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Printer className="w-4 h-4 text-indigo-600" />
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Nearby Registered Print Partners ({displayShops.length})
            </h4>
            {userCoords && (
              <span className="text-[10px] font-bold bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full border border-blue-200">
                Sorted by Proximity
              </span>
            )}
          </div>
          <span className="text-[11px] text-slate-500">
            Click any shop to pinpoint & zoom on map
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {displayShops.slice(0, 6).map((shop) => {
            const isOpen = isShopCurrentlyOpen(shop);
            const isSelected = focusedShop?.id === shop.id || selectedShopId === shop.id;

            return (
              <div
                key={shop.id}
                onClick={() => {
                  setFocusedShop(shop);
                  if (onSelectShop) onSelectShop(shop);
                  const map = mapInstanceRef.current;
                  if (map) {
                    map.flyTo([shop.computedPos.lat, shop.computedPos.lng], 14.5, { duration: 0.8 });
                  }
                }}
                className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                  isSelected
                    ? 'border-indigo-600 bg-indigo-50/50 shadow-md ring-2 ring-indigo-500/20'
                    : 'border-slate-200 bg-white hover:border-indigo-300 hover:shadow-xs'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-1.5">
                      <h5 className="font-extrabold text-slate-900 text-xs line-clamp-1 notranslate" translate="no">
                        {shop.name}
                      </h5>
                    </div>
                    {isOpen ? (
                      <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-black uppercase px-2 py-0.5 rounded-full shrink-0 flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                        Open
                      </span>
                    ) : (
                      <span className="bg-slate-100 text-slate-500 text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded-full shrink-0">
                        Closed
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed notranslate" translate="no">
                    {shop.address}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                  <span className="font-extrabold text-indigo-600 text-xs flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-indigo-500" />
                    {shop.distanceKm !== null ? `${formatDistance(shop.distanceKm)} away` : `${shop.district || 'Kerala'}`}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${shop.computedPos.lat},${shop.computedPos.lng}`}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="text-slate-500 hover:text-slate-800 p-1 rounded-md hover:bg-slate-100 transition"
                      title="Directions"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </a>
                    <Link
                      to={`/shop/${shop.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="font-bold text-white bg-indigo-600 hover:bg-indigo-700 px-2.5 py-1 rounded-lg text-[11px] flex items-center gap-0.5 cursor-pointer shadow-2xs transition"
                    >
                      <span>Order</span>
                      <ChevronRight className="w-3 h-3" />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
