import React, { useState } from 'react';
import { 
  MapPin, Navigation, ExternalLink, Check, AlertCircle, 
  Loader2, RefreshCw, Compass, Building2, Crosshair
} from 'lucide-react';
import toast from 'react-hot-toast';
import { KERALA_DISTRICTS } from '../types/store';
import { 
  getCurrentCoordinates, 
  reverseGeocodeCoordinates, 
  getGoogleMapsPinUrl,
  GeoLocationResult 
} from '../utils/location';

interface LocationPickerMapProps {
  location?: { lat: number; lng: number };
  district?: string;
  address?: string;
  pinCode?: string;
  onLocationChange: (data: {
    location: { lat: number; lng: number };
    district?: string;
    address?: string;
    pinCode?: string;
    accuracy?: number;
  }) => void;
  title?: string;
  subtitle?: string;
}

export function LocationPickerMap({
  location,
  district = 'Ernakulam',
  address = '',
  pinCode = '',
  onLocationChange,
  title = 'Shop Location & GPS Mapping',
  subtitle = 'Pin your physical storefront location on the map so customers and suppliers find your counter'
}: LocationPickerMapProps) {
  const [detecting, setDetecting] = useState(false);
  const [currentLat, setCurrentLat] = useState<number>(location?.lat || 9.9312);
  const [currentLng, setCurrentLng] = useState<number>(location?.lng || 76.2673);
  const [accuracy, setAccuracy] = useState<number | undefined>(undefined);
  const [selectedDistrict, setSelectedDistrict] = useState<string>(district || 'Ernakulam');
  const [manualInputOpen, setManualInputOpen] = useState(false);

  const handleFetchLiveLocation = async () => {
    setDetecting(true);
    const toastId = toast.loading('Detecting your live GPS coordinates...');

    try {
      const coords = await getCurrentCoordinates();
      setCurrentLat(coords.lat);
      setCurrentLng(coords.lng);
      setAccuracy(coords.accuracy);

      // Attempt reverse geocoding to auto-fill address/district/pincode
      toast.loading('Resolving local address and Kerala district...', { id: toastId });
      const geoData: GeoLocationResult = await reverseGeocodeCoordinates(coords.lat, coords.lng);

      const resolvedDistrict = geoData.district || selectedDistrict;
      setSelectedDistrict(resolvedDistrict);

      onLocationChange({
        location: { lat: coords.lat, lng: coords.lng },
        district: resolvedDistrict,
        address: geoData.street || geoData.address || address,
        pinCode: geoData.pinCode || pinCode,
        accuracy: coords.accuracy
      });

      toast.success(
        `Location locked! Accuracy: ±${coords.accuracy}m (${resolvedDistrict})`, 
        { id: toastId, icon: '📍' }
      );
    } catch (err: any) {
      toast.error(err.message || 'Could not fetch live location', { id: toastId });
    } finally {
      setDetecting(false);
    }
  };

  const handleManualCoordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onLocationChange({
      location: { lat: Number(currentLat), lng: Number(currentLng) },
      district: selectedDistrict,
      address,
      pinCode
    });
    setManualInputOpen(false);
    toast.success('Coordinates updated successfully!');
  };

  const handleDistrictChange = (d: string) => {
    setSelectedDistrict(d);
    onLocationChange({
      location: { lat: currentLat, lng: currentLng },
      district: d,
      address,
      pinCode
    });
  };

  // Google Maps pin URL for full navigation
  const mapsPinUrl = getGoogleMapsPinUrl(currentLat, currentLng);

  // Dynamic OpenStreetMap embed tile representation
  const mapEmbedUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${currentLng - 0.008}%2C${currentLat - 0.008}%2C${currentLng + 0.008}%2C${currentLat + 0.008}&layer=mapnik&marker=${currentLat}%2C${currentLng}`;

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <MapPin className="w-4 h-4" />
            </div>
            <h3 className="font-black text-slate-900 text-sm sm:text-base">
              {title}
            </h3>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={handleFetchLiveLocation}
          disabled={detecting}
          className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold text-xs shadow-xs transition flex items-center gap-2 cursor-pointer active:scale-95 shrink-0"
        >
          {detecting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Detecting GPS...</span>
            </>
          ) : (
            <>
              <Navigation className="w-4 h-4" />
              <span>Fetch Live Location</span>
            </>
          )}
        </button>
      </div>

      {/* Coordinate & Accuracy Status Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="bg-slate-50 border border-slate-200/80 p-3 rounded-2xl flex items-center justify-between">
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-400 block">Latitude</span>
            <span className="font-mono font-bold text-slate-800 text-sm">{currentLat}° N</span>
          </div>
          <Crosshair className="w-4 h-4 text-indigo-500" />
        </div>

        <div className="bg-slate-50 border border-slate-200/80 p-3 rounded-2xl flex items-center justify-between">
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-400 block">Longitude</span>
            <span className="font-mono font-bold text-slate-800 text-sm">{currentLng}° E</span>
          </div>
          <Compass className="w-4 h-4 text-indigo-500" />
        </div>

        <div className="bg-slate-50 border border-slate-200/80 p-3 rounded-2xl flex items-center justify-between">
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-400 block">GPS Status</span>
            <span className="font-bold text-emerald-700 text-xs">
              {accuracy ? `Verified (±${accuracy}m)` : 'Pin Set'}
            </span>
          </div>
          <a
            href={mapsPinUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
          >
            <span>Open Maps</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Interactive Map Visualizer */}
      <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 shadow-inner h-64 sm:h-72 w-full">
        <iframe
          title="Shop Location Preview"
          width="100%"
          height="100%"
          src={mapEmbedUrl}
          className="w-full h-full border-0 pointer-events-auto"
          loading="lazy"
        />

        {/* Floating Pin & Guidance Overlay */}
        <div className="absolute top-3 left-3 bg-white/95 backdrop-blur-xs px-3 py-1.5 rounded-xl border border-slate-200/80 shadow-xs flex items-center gap-2 text-xs">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
          <span className="font-bold text-slate-800">Shop Storefront Pin</span>
          <span className="text-slate-400 font-normal">({selectedDistrict}, Kerala)</span>
        </div>

        <div className="absolute bottom-3 right-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setManualInputOpen(!manualInputOpen)}
            className="bg-white/95 hover:bg-white text-slate-700 text-xs font-bold px-3 py-1.5 rounded-xl shadow-md border border-slate-200 transition cursor-pointer"
          >
            {manualInputOpen ? 'Close Coordinates' : 'Fine-Tune Coordinates'}
          </button>
        </div>
      </div>

      {/* Fine-tune Coordinates Accordion */}
      {manualInputOpen && (
        <form onSubmit={handleManualCoordSubmit} className="bg-slate-50 border border-slate-200 p-4 rounded-2xl space-y-3 text-xs animate-fade-in">
          <h4 className="font-bold text-slate-800 flex items-center gap-1.5">
            <Compass className="w-4 h-4 text-indigo-600" />
            <span>Manually Adjust Shop Coordinates (Latitude & Longitude)</span>
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-600 block mb-1">Latitude</label>
              <input
                type="number"
                step="any"
                required
                value={currentLat}
                onChange={(e) => setCurrentLat(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600 block mb-1">Longitude</label>
              <input
                type="number"
                step="any"
                required
                value={currentLng}
                onChange={(e) => setCurrentLng(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setManualInputOpen(false)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600 font-bold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-xl bg-indigo-600 text-white font-bold"
            >
              Apply Coordinates
            </button>
          </div>
        </form>
      )}

      {/* District Selector & Verification Note */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs">
        <div>
          <label className="font-bold text-slate-700 block mb-1">Kerala District</label>
          <select
            value={selectedDistrict}
            onChange={(e) => handleDistrictChange(e.target.value)}
            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white font-semibold cursor-pointer"
          >
            {KERALA_DISTRICTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div className="bg-indigo-50/60 border border-indigo-100 p-3 rounded-2xl flex items-center gap-2.5">
          <Building2 className="w-5 h-5 text-indigo-600 shrink-0" />
          <p className="text-[11px] text-indigo-900 leading-snug">
            Your live pin is saved to your partner shop card and directly powers the 
            <strong> Find Nearby Print Shops</strong> locator on the customer portal.
          </p>
        </div>
      </div>
    </div>
  );
}
