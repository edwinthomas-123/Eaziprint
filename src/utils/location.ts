import { KERALA_DISTRICTS } from '../types/store';

export interface GeoLocationResult {
  lat: number;
  lng: number;
  accuracy?: number;
  address?: string;
  street?: string;
  locality?: string;
  district?: string;
  state?: string;
  pinCode?: string;
  displayName?: string;
}

/**
 * Normalizes any detected district string into one of Kerala's 14 official districts.
 */
export function matchKeralaDistrict(detected?: string): string {
  if (!detected) return 'Ernakulam';
  const lower = detected.toLowerCase();

  for (const d of KERALA_DISTRICTS) {
    if (lower.includes(d.toLowerCase())) {
      return d;
    }
  }

  // Handle common aliases or variations
  if (lower.includes('cochin') || lower.includes('kochi') || lower.includes('ernakulam')) return 'Ernakulam';
  if (lower.includes('trivandrum') || lower.includes('thiruvananthapuram')) return 'Thiruvananthapuram';
  if (lower.includes('calicut') || lower.includes('kozhikode')) return 'Kozhikode';
  if (lower.includes('alleppey') || lower.includes('alappuzha')) return 'Alappuzha';
  if (lower.includes('quilon') || lower.includes('kollam')) return 'Kollam';
  if (lower.includes('trichur') || lower.includes('thrissur')) return 'Thrissur';
  if (lower.includes('palghat') || lower.includes('palakkad')) return 'Palakkad';
  if (lower.includes('cannore') || lower.includes('kannur')) return 'Kannur';

  return 'Ernakulam';
}

/**
 * Fetches device live GPS coordinates using navigator.geolocation
 */
export function getCurrentCoordinates(): Promise<{ lat: number; lng: number; accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation is not supported by your browser'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy)
        });
      },
      (err) => {
        let msg = 'Failed to retrieve location.';
        if (err.code === err.PERMISSION_DENIED) {
          msg = 'Location permission was denied. Please allow location access in your browser settings.';
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          msg = 'Location information is currently unavailable.';
        } else if (err.code === err.TIMEOUT) {
          msg = 'Location request timed out. Please try again.';
        }
        reject(new Error(msg));
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0
      }
    );
  });
}

/**
 * Continuously watches device GPS coordinates for live real-time map syncing
 */
export function watchCurrentCoordinates(
  onSuccess: (coords: { lat: number; lng: number; accuracy: number; heading?: number | null; speed?: number | null }) => void,
  onError?: (err: Error) => void
): () => void {
  if (!navigator.geolocation) {
    if (onError) onError(new Error('Geolocation is not supported by your browser'));
    return () => {};
  }

  const watchId = navigator.geolocation.watchPosition(
    (pos) => {
      onSuccess({
        lat: Number(pos.coords.latitude.toFixed(6)),
        lng: Number(pos.coords.longitude.toFixed(6)),
        accuracy: Math.round(pos.coords.accuracy),
        heading: pos.coords.heading,
        speed: pos.coords.speed
      });
    },
    (err) => {
      let msg = 'Failed to watch GPS location.';
      if (err.code === err.PERMISSION_DENIED) {
        msg = 'Location permission denied.';
      }
      if (onError) onError(new Error(msg));
    },
    {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 1000
    }
  );

  return () => {
    navigator.geolocation.clearWatch(watchId);
  };
}

/**
 * Reverse geocodes latitude and longitude into Kerala address details
 */
export async function reverseGeocodeCoordinates(lat: number, lng: number): Promise<GeoLocationResult> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`;
    const res = await fetch(url, {
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'EaziPrints-Kerala-Print-Platform/2.0'
      }
    });

    if (res.ok) {
      const data = await res.json();
      const addr = data.address || {};

      const detectedDistrict = addr.state_district || addr.county || addr.city || addr.state || '';
      const matchedDistrict = matchKeralaDistrict(detectedDistrict);

      const street = addr.road || addr.neighbourhood || addr.suburb || '';
      const locality = addr.suburb || addr.village || addr.town || addr.city || '';
      const pinCode = addr.postcode ? addr.postcode.replace(/\D/g, '').slice(0, 6) : '';

      return {
        lat,
        lng,
        address: data.display_name || '',
        street,
        locality,
        district: matchedDistrict,
        state: 'Kerala',
        pinCode: pinCode || '682001',
        displayName: data.display_name
      };
    }
  } catch (err) {
    console.warn('Reverse geocoding failed, falling back to coordinates:', err);
  }

  // Clean fallback
  return {
    lat,
    lng,
    district: 'Ernakulam',
    state: 'Kerala',
    pinCode: '682001'
  };
}

/**
 * Calculates straight-line distance in kilometers using the Haversine formula
 */
export function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Radius of the Earth in km
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const d = R * c;
  return Number(d.toFixed(2));
}

export function formatDistance(km: number): string {
  if (km < 1) {
    return `${Math.round(km * 1000)} m`;
  }
  return `${km.toFixed(1)} km`;
}

/**
 * Creates Google Maps navigation / pin link
 */
export function getGoogleMapsPinUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat},${lng}`;
}
