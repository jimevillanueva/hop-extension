export interface NightAlternativeDetail {
  lineName: string;
  estimatedCost: string;
  avgMinutes: number;
  mode?: 'bus' | 'train' | 'taxi';
}

export interface HubMode {
  mode: 'train' | 'metro' | 'bus';
  lineName: string;
  estimatedCost: string;
  avgMinutes: number;
  transfers?: number;
  operatesAfterMidnight: boolean;
  /** Hora de apertura local en formato HH:MM (ej: "06:00"). Si es 24hs, omitir o usar "00:00". */
  openTime?: string;
  /** Hora de cierre local en formato HH:MM (ej: "01:30" indica que sigue abierto pasada la medianoche hasta la 01:30). */
  closeTime?: string;
  serviceHoursLabel?: string;
  luggageFriendly?: boolean;
  luggageNote?: string;
  nightAlternative?: string;
  nightAlternativeDetail?: NightAlternativeDetail;
}

export interface ArrivalHub {
  id: string;
  name: string;
  type: 'airport' | 'train_station' | 'bus_terminal';
  lat: number;
  lng: number;
  taxiEstimate?: string;
  bestModes: HubMode[];
}

export interface RecommendedZone {
  name: string;
  reason: string;
  lat: number;
  lng: number;
  terrainWarning?: string;
}

export interface CityConfig {
  id: string;
  name: string;
  country: string;
  currency: string;
  lat: number;
  lng: number;
  terrainNote?: string;
  transitPassTip?: string;
  hubs: ArrivalHub[];
  recommendedZones: RecommendedZone[];
}

export interface TripPreferences {
  cityId?: string;
  hubId?: string;
  /** Minutos desde las 00:00 (ej: 840 = 14:00). */
  arrivalMinutes: number;
  /** Minutos desde las 00:00 (ej: 660 = 11:00). */
  departureMinutes: number;
  withLuggage: boolean;
}

export interface StayData {
  url: string;
  platform: 'booking' | 'airbnb';
  name: string;
  lat: number;
  lng: number;
  priceText?: string;
}

export type VerdictLevel = 'easy' | 'ok' | 'hard';

export interface RoutePlan {
  title: string;
  mode: 'train' | 'metro' | 'bus' | 'taxi';
  summary: string;
  cost: string;
  totalMinutes: number;
  transfers: number;
  isNightFallback: boolean;
  highlighted: boolean;
  serviceHoursLabel?: string;
}

export interface LocationFactor {
  id: string;
  label: string;
  status: 'good' | 'warn' | 'bad' | 'info';
  text: string;
}

export interface TransitAnalysis {
  dataStatus?: 'ok' | 'unavailable';
  nearestStation: {
    name: string;
    line?: string;
    walkMinutes: number;
    distanceMeters: number;
    kind?: 'metro' | 'train' | 'tram' | 'bus' | 'none';
    hasElevator?: boolean;
  };
  nearestRail?: {
    name: string;
    line?: string;
    walkMinutes: number;
    distanceMeters: number;
    kind: 'metro' | 'train' | 'tram';
    hasElevator: boolean;
  };
  nearestBus?: {
    name: string;
    line?: string;
    walkMinutes: number;
    distanceMeters: number;
  };
  nearbyConnectivity?: {
    stopsWithin500m: number;
    railStopsWithin800m: number;
    level: 'high' | 'medium' | 'low';
    summary: string;
  };
  recommendedRoute: {
    mode: 'train' | 'metro' | 'bus' | 'taxi';
    summary: string;
    cost: string;
    totalMinutes: number;
    isNightFallback: boolean;
  };
  routes?: RoutePlan[];
  verdict?: {
    level: VerdictLevel;
    headline: string;
    detail: string;
  };
  scheduleStatus?: {
    arrivalOpen: boolean;
    departureOpen: boolean;
    arrivalText: string;
    departureText: string;
    taxiFallback?: string;
  };
  locationFactors?: LocationFactor[];
  distanceToCenterKm?: number;
  nearestRecommendedZone?: {
    name: string;
    distanceMeters: number;
    reason: string;
  };
  googleMapsTransitUrl?: string;
  luggageScore: 'green' | 'yellow' | 'red';
  luggageNote: string;
}

export interface SavedStay extends StayData {
  id: string;
  cityId: string;
  hubId: string;
  hubName?: string;
  arrivalMinutes?: number;
  departureMinutes?: number;
  withLuggage?: boolean;
  analysis: TransitAnalysis;
  savedAt: number;
}
