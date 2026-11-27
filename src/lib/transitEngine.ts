import { ArrivalHub, CityConfig, TransitAnalysis } from '../types';
import {
  composeAnalysis,
  haversineMeters,
  LastMile,
  NearbyStats,
  StopKind,
  walkMinutesFromMeters,
} from './locationVerdict';
import { OverpassElement, queryOverpass } from './overpassClient';

const stayOverpassCache = new Map<string, OverpassElement[]>();

function kindFromTags(tags: Record<string, string> | undefined): StopKind | null {
  if (!tags) return null;

  // 1. Priorizar siempre infraestructura ferroviaria real antes que tags secundarios de bus
  if (tags.railway === 'subway_entrance' || tags.station === 'subway' || tags.subway === 'yes') {
    return 'metro';
  }
  if (tags.railway === 'station' || tags.railway === 'halt') {
    return 'train';
  }
  if (tags.railway === 'tram_stop' || tags.tram === 'yes') {
    return 'tram';
  }
  // 2. Colectivos / buses urbanos
  if (tags.highway === 'bus_stop' || tags.amenity === 'bus_station' || tags.bus === 'yes') {
    return 'bus';
  }
  return null;
}

function toLastMile(el: OverpassElement, dist: number): LastMile | null {
  const kind = kindFromTags(el.tags);
  if (!kind) return null;

  // Evitar usar "ref" (ej. números de poste de bus o salida "1") como nombre de estación
  const rawName = el.tags?.name || el.tags?.['name:es'] || el.tags?.['name:en'];
  if (!rawName) return null;

  // Filtrar nombres típicos de paradas de colectivo que a veces aparecen mal etiquetados
  const isLikelyBusPole = /\b(pares|impares|frente|esquina|parada)\b/i.test(rawName);
  const resolvedKind: StopKind = isLikelyBusPole ? 'bus' : kind;

  return {
    kind: resolvedKind,
    name: rawName,
    line: el.tags?.line || el.tags?.network || el.tags?.route_ref,
    distanceMeters: Math.round(dist),
    walkMinutes: walkMinutesFromMeters(dist),
    hasElevator: el.tags?.wheelchair === 'yes' || el.tags?.elevator === 'yes',
  };
}

export interface AnalyzeOptions {
  stayLat: number;
  stayLng: number;
  hub?: ArrivalHub;
  city?: CityConfig | null;
  arrivalMinutes: number;
  departureMinutes: number;
  withLuggage: boolean;
}

export async function analyzeStayConnectivity(options: AnalyzeOptions): Promise<TransitAnalysis> {
  const { stayLat, stayLng, hub, city, arrivalMinutes, departureMinutes, withLuggage } = options;

  // Validar coordenadas antes de consultar Overpass
  if (!Number.isFinite(stayLat) || !Number.isFinite(stayLng) || (stayLat === 0 && stayLng === 0)) {
    return composeAnalysis({
      rail: null,
      bus: null,
      hub,
      city,
      stayLat,
      stayLng,
      arrivalMinutes,
      departureMinutes,
      withLuggage,
      dataStatus: 'unavailable',
    });
  }

  const cacheKey = `${stayLat.toFixed(3)},${stayLng.toFixed(3)}`;
  let elements = stayOverpassCache.get(cacheKey);
  let dataStatus: 'ok' | 'unavailable' = 'ok';

  if (!elements) {
    const fullQuery = `[out:json][timeout:10];
      (
        node["railway"="subway_entrance"](around:850,${stayLat},${stayLng});
        node["station"="subway"](around:850,${stayLat},${stayLng});
        node["railway"="station"](around:850,${stayLat},${stayLng});
        node["railway"="tram_stop"](around:600,${stayLat},${stayLng});
        node["highway"="bus_stop"](around:400,${stayLat},${stayLng});
      );
      out qt;`;

    let res = await queryOverpass(fullQuery);
    if (!res.ok) {
      const lightQuery = `[out:json][timeout:10];
        (
          node["railway"="subway_entrance"](around:900,${stayLat},${stayLng});
          node["station"="subway"](around:900,${stayLat},${stayLng});
          node["railway"="station"](around:900,${stayLat},${stayLng});
          node["railway"="tram_stop"](around:600,${stayLat},${stayLng});
        );
        out qt;`;
      res = await queryOverpass(lightQuery);
    }

    if (res.ok) {
      elements = res.elements;
      stayOverpassCache.set(cacheKey, elements);
    } else {
      elements = [];
      dataStatus = 'unavailable';
    }
  }

  let bestRail: LastMile | null = null;
  let bestBus: LastMile | null = null;
  const uniqueStopsWithin500 = new Set<string>();
  const uniqueRailWithin800 = new Set<string>();

  for (const el of elements) {
    const elLat = el.lat ?? el.center?.lat;
    const elLon = el.lon ?? el.center?.lon;
    if (elLat == null || elLon == null) continue;
    const dist = haversineMeters(stayLat, stayLng, elLat, elLon);
    const stop = toLastMile(el, dist);
    if (!stop) continue;

    const normalizedName = stop.name.toLowerCase().trim();
    if (dist <= 500) {
      uniqueStopsWithin500.add(`${stop.kind}:${normalizedName}`);
    }
    if (stop.kind !== 'bus' && dist <= 800) {
      uniqueRailWithin800.add(normalizedName);
    }

    if (stop.kind === 'bus') {
      if (!bestBus || stop.distanceMeters < bestBus.distanceMeters) bestBus = stop;
    } else if (
      !bestRail ||
      stop.distanceMeters < bestRail.distanceMeters ||
      (Math.abs(stop.distanceMeters - bestRail.distanceMeters) < 40 && stop.hasElevator && !bestRail.hasElevator)
    ) {
      bestRail = stop;
    }
  }

  const nearbyStats: NearbyStats = {
    stopsWithin500m: uniqueStopsWithin500.size,
    railStopsWithin800m: uniqueRailWithin800.size,
  };

  return composeAnalysis({
    rail: bestRail,
    bus: bestBus,
    hub,
    city,
    stayLat,
    stayLng,
    arrivalMinutes,
    departureMinutes,
    withLuggage,
    nearbyStats,
    dataStatus,
  });
}
}
