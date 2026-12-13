import React, { useState } from 'react';
import { 
  MapPin, Navigation, Check, Loader2, Crosshair, 
  Building2, Sparkles, Compass, AlertCircle 
} from 'lucide-react';
import toast from 'react-hot-toast';
import { getCurrentCoordinates, reverseGeocodeCoordinates, GeoLocationResult } from '../utils/location';
import { Shop } from '../types';

interface OrderLocationDetectorProps {
  onLocationDetected: (data: {
    lat: number;
    lng: number;
    accuracy?: number;
    houseBuilding?: string;
    street?: string;
    locality?: string;
    district?: string;
    pinCode?: string;
  }) => void;
  partnerShop?: Shop | null;
  isPartner?: boolean;
}

export function OrderLocationDetector({
  onLocationDetected,
  partnerShop,
  isPartner = false
}: OrderLocationDetectorProps) {
  const [detecting, setDetecting] = useState(false);
  const [detectedCoords, setDetectedCoords] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const [detectedDistrict, setDetectedDistrict] = useState<string | null>(null);

  const handleDetectLiveLocation = async () => {
    setDetecting(true);
    const toastId = toast.loading('Detecting your live delivery coordinates...');

    try {
      const coords = await getCurrentCoordinates();
      setDetectedCoords(coords);

      toast.loading('Reverse-geocoding delivery address in Kerala...', { id: toastId });
      const geo: GeoLocationResult = await reverseGeocodeCoordinates(coords.lat, coords.lng);

      setDetectedDistrict(geo.district || 'Kerala');

      onLocationDetected({
        lat: coords.lat,
        lng: coords.lng,
        accuracy: coords.accuracy,
        houseBuilding: geo.street ? `${geo.street}` : '',
        street: geo.street || geo.locality || '',
        locality: geo.locality || '',
        district: geo.district || 'Ernakulam',
        pinCode: geo.pinCode || ''
      });

      toast.success(
        `Delivery location detected (±${coords.accuracy}m in ${geo.district}).`,
        { id: toastId }
      );
    } catch (err: any) {
      toast.error(err.message || 'Could not detect live location', { id: toastId });
    } finally {
      setDetecting(false);
    }
  };

  const handleUsePartnerShopLocation = () => {
    if (!partnerShop) {
      toast.error('No partner shop location found');
      return;
    }

    const lat = partnerShop.location?.lat || 9.9312;
    const lng = partnerShop.location?.lng || 76.2673;

    setDetectedCoords({ lat, lng, accuracy: 10 });
    setDetectedDistrict(partnerShop.district || 'Ernakulam');

    onLocationDetected({
      lat,
      lng,
      accuracy: 10,
      houseBuilding: partnerShop.name,
      street: partnerShop.address,
      locality: partnerShop.district || '',
      district: partnerShop.district || 'Ernakulam',
      pinCode: partnerShop.pinCode || '682001'
    });

    toast.success(`Populated address for ${partnerShop.name}.`);
  };

  return (
    <div className="bg-gradient-to-r from-indigo-50/70 to-blue-50/50 border border-indigo-100 rounded-2xl p-4 space-y-3">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Navigation className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-bold text-slate-900 text-xs sm:text-sm">
              Instant Delivery Location Autofill
            </h3>
            <p className="text-[11px] text-slate-500">
              Fetch your device's live GPS coordinates to auto-fill street, Kerala district, and PIN code
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {isPartner && partnerShop && (
            <button
              type="button"
              onClick={handleUsePartnerShopLocation}
              className="flex-1 sm:flex-initial px-3 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs border border-amber-200"
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Use Shop Address</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDetectLiveLocation}
            disabled={detecting}
            className="flex-1 sm:flex-initial px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
          >
            {detecting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Locating...</span>
              </>
            ) : (
              <>
                <Crosshair className="w-3.5 h-3.5" />
                <span>Use Current Location</span>
              </>
            )}
          </button>
        </div>
      </div>

      {detectedCoords && (
        <div className="bg-white/90 border border-indigo-200/80 rounded-xl p-2.5 flex items-center justify-between text-[11px] text-slate-700">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-semibold">
              Coordinates Locked: {detectedCoords.lat}° N, {detectedCoords.lng}° E
            </span>
            {detectedDistrict && (
              <span className="bg-indigo-50 text-indigo-700 font-bold px-2 py-0.5 rounded border border-indigo-100">
                {detectedDistrict}
              </span>
            )}
          </div>
          {detectedCoords.accuracy && (
            <span className="text-[10px] text-slate-400 font-mono">
              Accuracy: ±{detectedCoords.accuracy}m
            </span>
          )}
        </div>
      )}
    </div>
  );
}
