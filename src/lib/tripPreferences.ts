import citiesData from '../data/cities.json';
import { CityConfig, TripPreferences } from '../types';

export const CITIES: CityConfig[] = citiesData as CityConfig[];

export const PREFS_STORAGE_KEY = 'hopTripPreferences';

export const DEFAULT_TRIP_PREFERENCES: TripPreferences = {
  arrivalMinutes: 14 * 60,
  departureMinutes: 11 * 60,
  withLuggage: true,
};

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function detectCityByCoords(lat: number, lng: number): CityConfig | null {
  let closest: CityConfig | null = null;
  let minKm = Infinity;
  for (const city of CITIES) {
    const km = haversineKm(lat, lng, city.lat, city.lng);
    if (km < minKm) {
      minKm = km;
      closest = city;
    }
  }
  return minKm <= 45 ? closest : null;
}

export function getCityById(cityId?: string): CityConfig | undefined {
  if (!cityId) return undefined;
  return CITIES.find((c) => c.id === cityId);
}

export function loadTripPreferences(): Promise<TripPreferences> {
  return new Promise((resolve) => {
    if (typeof chrome === 'undefined' || !chrome.storage?.local) {
      resolve(DEFAULT_TRIP_PREFERENCES);
      return;
    }
    chrome.storage.local.get([PREFS_STORAGE_KEY], (res) => {
      const saved = res[PREFS_STORAGE_KEY] as Partial<TripPreferences> | undefined;
      resolve({
        ...DEFAULT_TRIP_PREFERENCES,
        ...saved,
      });
    });
  });
}

export function saveTripPreferences(partial: Partial<TripPreferences>): Promise<TripPreferences> {
  return new Promise((resolve) => {
    loadTripPreferences().then((current) => {
      const next = { ...current, ...partial };
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        chrome.storage.local.set({ [PREFS_STORAGE_KEY]: next }, () => resolve(next));
      } else {
        resolve(next);
      }
    });
  });
}

export function subscribeTripPreferences(onChange: (prefs: TripPreferences) => void): () => void {
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) {
    return () => {};
  }
  const listener = (changes: { [key: string]: chrome.storage.StorageChange }, area: string) => {
    if (area === 'local' && changes[PREFS_STORAGE_KEY]?.newValue) {
      onChange({
        ...DEFAULT_TRIP_PREFERENCES,
        ...(changes[PREFS_STORAGE_KEY].newValue as Partial<TripPreferences>),
      });
    }
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

export function buildGoogleMapsTransitUrl(params: {
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
}): string {
  const url = new URL('https://www.google.com/maps/dir/');
  url.searchParams.set('api', '1');
  url.searchParams.set('origin', `${params.originLat},${params.originLng}`);
  url.searchParams.set('destination', `${params.destLat},${params.destLng}`);
  url.searchParams.set('travelmode', 'transit');
  return url.toString();
}
