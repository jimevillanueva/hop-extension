import {
  ArrivalHub,
  CityConfig,
  HubMode,
  LocationFactor,
  RoutePlan,
  TransitAnalysis,
  VerdictLevel,
} from '../types';
import { VERDICT_TONE } from './theme';

export type StopKind = 'metro' | 'train' | 'tram' | 'bus';

export interface LastMile {
  kind: StopKind | 'none';
  name: string;
  line?: string;
  distanceMeters: number;
  walkMinutes: number;
  hasElevator: boolean;
}

export interface NearbyStats {
  stopsWithin500m: number;
  railStopsWithin800m: number;
}

export const VERDICT_STYLE: Record<
  VerdictLevel,
  { bg: string; border: string; text: string; dot: string; headline: string }
> = {
  easy: { ...VERDICT_TONE.easy, headline: 'Bien conectado' },
  ok: { ...VERDICT_TONE.ok, headline: 'Conexión regular' },
  hard: { ...VERDICT_TONE.hard, headline: 'Mal conectado' },
};

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371e3;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function walkMinutesFromMeters(meters: number): number {
  return Math.max(1, Math.round(meters / 75));
}

export function inferTransfers(lineName: string, explicitTransfers?: number): number {
  if (typeof explicitTransfers === 'number') return explicitTransfers;
  const text = lineName.toLowerCase();
  const pluses = lineName.match(/\+/g)?.length ?? 0;
  if (/transbord|cambio/.test(text)) return Math.max(1, pluses);
  return pluses;
}

export function parseLeadingCost(cost: string): number | null {
  const match = cost.match(/\d{1,3}(?:[.\s]\d{3})*(?:,\d+)?|\d+(?:[.,]\d+)?/);
  if (!match) return null;
  let raw = match[0].replace(/\s/g, '');
  if (raw.includes(',') && raw.includes('.')) {
    raw = raw.replace(/\./g, '').replace(',', '.');
  } else if (raw.includes(',')) {
    raw = raw.replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(raw)) {
    raw = raw.replace(/\./g, '');
  }
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export function parseTimeToMinutes(hhmm: string): number | null {
  const match = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

export function isModeOpenAt(mode: HubMode, minutesFromMidnight: number): boolean {
  const normalized = ((minutesFromMidnight % 1440) + 1440) % 1440;
  if (mode.openTime && mode.closeTime) {
    const openMin = parseTimeToMinutes(mode.openTime);
    const closeMin = parseTimeToMinutes(mode.closeTime);
    if (openMin !== null && closeMin !== null) {
      if (closeMin > openMin) {
        return normalized >= openMin && normalized <= closeMin;
      }
      return normalized >= openMin || normalized <= closeMin;
    }
  }
  if (mode.operatesAfterMidnight) return true;
  return normalized >= 5 * 60 && normalized <= 23 * 60 + 59;
}

export function isServiceOpen(operatesAfterMidnight: boolean, hour: number): boolean {
  if (operatesAfterMidnight) return true;
  return hour >= 5 && hour <= 23;
}

export function formatHour(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

export function formatMinutes(minutesFromMidnight: number): string {
  const normalized = ((minutesFromMidnight % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function chooseLastMile(rail: LastMile | null, bus: LastMile | null): LastMile {
  if (rail && rail.distanceMeters <= 800) return rail;
  if (bus && (!rail || bus.distanceMeters + 150 < rail.distanceMeters)) return bus;
  if (rail) return rail;
  if (bus) return bus;
  return {
    kind: 'none',
    name: 'Sin parada cercana',
    distanceMeters: 1500,
    walkMinutes: 20,
    hasElevator: false,
  };
}

/**
 * Calcula si la línea troncal desde el aeropuerto/terminal requiere
 * combinación extra para llegar al tipo de parada cercana al alojamiento.
 */
function resolveModeConnection(
  mode: RatedMode,
  lastMile: LastMile
): { effectiveTransfers: number; extraMinutes: number; connectionNote: string } {
  let effectiveTransfers = mode.transfers;
  let extraMinutes = 0;
  let connectionNote = '';

  if (lastMile.kind === 'none') {
    return { effectiveTransfers, extraMinutes, connectionNote };
  }

  // Si llegás en tren/cercanías pero la parada del alojamiento es metro o bus urbano
  if (mode.mode === 'train' && lastMile.kind === 'metro') {
    effectiveTransfers += 1;
    extraMinutes += 6;
    connectionNote = ` + combinación a metro (${lastMile.name})`;
  } else if ((mode.mode === 'train' || mode.mode === 'metro') && lastMile.kind === 'bus') {
    effectiveTransfers += 1;
    extraMinutes += 8;
    connectionNote = ` + bus local (${lastMile.name})`;
  } else if (mode.mode === 'bus' && lastMile.kind === 'metro') {
    effectiveTransfers += 1;
    extraMinutes += 6;
    connectionNote = ` + metro (${lastMile.name})`;
  }

  return { effectiveTransfers, extraMinutes, connectionNote };
}

function computeVerdictLevel(params: {
  lastMile: LastMile;
  rail: LastMile | null;
  bus: LastMile | null;
  withLuggage: boolean;
  transfers: number;
  hasHubModes: boolean;
  arrivalOpen: boolean;
  departureOpen: boolean;
  hasNightAlternative: boolean;
}): VerdictLevel {
  const {
    lastMile,
    rail,
    withLuggage,
    transfers,
    hasHubModes,
    arrivalOpen,
    departureOpen,
    hasNightAlternative,
  } = params;

  if (lastMile.kind === 'none') return 'hard';

  let penalty = 0;

  if (lastMile.kind === 'bus') {
    if (lastMile.distanceMeters <= 300) {
      penalty += withLuggage ? 1.0 : 0.4;
    } else if (lastMile.distanceMeters <= 550) {
      penalty += withLuggage ? 1.8 : 1.0;
    } else {
      penalty += 2.5;
    }
    if (rail && rail.distanceMeters <= 950) {
      penalty -= 0.4;
    }
  } else {
    if (lastMile.distanceMeters <= 500) {
      penalty += 0;
    } else if (lastMile.distanceMeters <= 800) {
      penalty += 1.0;
    } else if (lastMile.distanceMeters <= 1050) {
      penalty += withLuggage ? 2.0 : 1.2;
    } else {
      penalty += 2.6;
    }
  }

  if (transfers === 1) {
    penalty += withLuggage ? 0.5 : 0.2;
  } else if (transfers >= 2) {
    penalty += withLuggage ? 1.6 : 0.8;
  }

  if (hasHubModes && (!arrivalOpen || !departureOpen)) {
    penalty += hasNightAlternative ? 1.0 : 2.0;
  }

  if (penalty <= 0.6) return 'easy';
  if (penalty <= 2.0) return 'ok';
  return 'hard';
}

export function routeIcon(mode: RoutePlan['mode']): string {
  if (mode === 'train') return '🚆';
  if (mode === 'bus') return '🚌';
  if (mode === 'taxi') return '🚕';
  return '🚇';
}

function luggageFromLastMile(
  stop: LastMile,
  withLuggage: boolean,
  transfers: number,
  bestMode?: RatedMode | null
): { score: TransitAnalysis['luggageScore']; note: string } {
  if (!withLuggage) {
    if (stop.kind === 'none' || stop.distanceMeters > 1100) {
      return {
        score: 'yellow',
        note: 'Sin valija es manejable, aunque la caminata supera los 15 min.',
      };
    }
    if (stop.distanceMeters <= 600) {
      return {
        score: 'green',
        note: `A ${stop.walkMinutes} min (${stop.distanceMeters} m). Con mochila vas súper cómodo.`,
      };
    }
    return {
      score: 'green',
      note: `A ${stop.walkMinutes} min a pie. Sin valijas grandes se hace sin problema.`,
    };
  }

  if (stop.kind === 'none' || stop.distanceMeters > 900) {
    return {
      score: 'red',
      note: 'Caminata muy larga con valija (>900 m). En la práctica termina siendo taxi/Uber.',
    };
  }

  if (stop.kind === 'bus') {
    if (stop.distanceMeters <= 250) {
      return {
        score: 'yellow',
        note: `Bus cerca (${stop.distanceMeters} m), pero subir valijas grandes al colectivo urbano es incómodo.`,
      };
    }
    return {
      score: 'red',
      note: `Solo hay bus a ${stop.distanceMeters} m. Arrastrar valija y subir al bus se complica.`,
    };
  }

  const modeNote = bestMode?.luggageNote ? ` ${bestMode.luggageNote}` : '';
  const transferSuffix =
    transfers >= 2
      ? ' Ojo: requiere 2+ transbordos con valija.'
      : transfers === 1
      ? ' Incluye 1 transbordo (revisá escaleras).'
      : '';

  if (stop.distanceMeters <= 350) {
    return {
      score: bestMode?.luggageFriendly === false || transfers >= 2 ? 'yellow' : 'green',
      note:
        (stop.hasElevator
          ? `A ${stop.distanceMeters} m y la estación figura con ascensor.`
          : `A ${stop.distanceMeters} m (${stop.walkMinutes} min). Caminata corta con valija.`) +
        transferSuffix +
        modeNote,
    };
  }
  if (stop.distanceMeters <= 700) {
    return {
      score: 'yellow',
      note: `Unos ${stop.walkMinutes} min (${stop.distanceMeters} m) a pie con valija.${transferSuffix}${modeNote}`,
    };
  }
  return {
    score: 'red',
    note: `${stop.distanceMeters} m (${stop.walkMinutes} min) a pie. Pesado si llegás con valija.${transferSuffix}`,
  };
}

interface RatedMode extends HubMode {
  transfers: number;
  costValue: number | null;
}

function rateModes(hub: ArrivalHub | undefined): RatedMode[] {
  return (hub?.bestModes ?? []).map((mode) => ({
    ...mode,
    transfers: inferTransfers(mode.lineName, mode.transfers),
    costValue: parseLeadingCost(mode.estimatedCost),
  }));
}

function pickCheapest(modes: RatedMode[]): RatedMode | null {
  if (modes.length === 0) return null;
  return [...modes].sort((a, b) => {
    const costA = a.costValue ?? Number.POSITIVE_INFINITY;
    const costB = b.costValue ?? Number.POSITIVE_INFINITY;
    if (costA !== costB) return costA - costB;
    if (a.transfers !== b.transfers) return a.transfers - b.transfers;
    return a.avgMinutes - b.avgMinutes;
  })[0];
}

function pickDirect(modes: RatedMode[]): RatedMode | null {
  if (modes.length === 0) return null;
  return [...modes].sort((a, b) => {
    if (a.transfers !== b.transfers) return a.transfers - b.transfers;
    if (a.avgMinutes !== b.avgMinutes) return a.avgMinutes - b.avgMinutes;
    return (a.costValue ?? Number.POSITIVE_INFINITY) - (b.costValue ?? Number.POSITIVE_INFINITY);
  })[0];
}

function stopKindLabel(kind: LastMile['kind']): string {
  if (kind === 'bus') return 'el bus';
  if (kind === 'tram') return 'el tranvía';
  if (kind === 'train') return 'la estación de tren';
  if (kind === 'metro') return 'el metro';
  return 'transporte';
}

function stopPhrase(stop: LastMile): string {
  if (stop.kind === 'none') return 'sin metro, tren ni bus cerca';
  return `${stop.walkMinutes} min (${stop.distanceMeters} m) hasta ${stopKindLabel(stop.kind)} (${stop.name})`;
}

export function composeAnalysis(input: {
  rail: LastMile | null;
  bus: LastMile | null;
  hub?: ArrivalHub;
  city?: CityConfig | null;
  stayLat?: number;
  stayLng?: number;
  arrivalHour?: number;
  departureHour?: number;
  arrivalMinutes?: number;
  departureMinutes?: number;
  withLuggage?: boolean;
  nearbyStats?: NearbyStats;
  dataStatus?: 'ok' | 'unavailable';
}): TransitAnalysis {
  const dataStatus = input.dataStatus ?? 'ok';
  const arrivalMin = input.arrivalMinutes ?? (input.arrivalHour ?? 14) * 60;
  const departureMin = input.departureMinutes ?? (input.departureHour ?? 11) * 60;
  const withLuggage = input.withLuggage ?? true;

  const lastMile: LastMile =
    dataStatus === 'unavailable' && !input.rail && !input.bus
      ? {
          kind: 'none',
          name: 'Mapa de paradas no disponible',
          distanceMeters: 0,
          walkMinutes: 0,
          hasElevator: false,
        }
      : chooseLastMile(input.rail, input.bus);

  const modes = rateModes(input.hub);
  const daytimeCheapest = pickCheapest(modes);
  const daytimeDirect = pickDirect(modes);

  const openAtArrival = modes.filter((m) => isModeOpenAt(m, arrivalMin));
  const openAtDeparture = modes.filter((m) => isModeOpenAt(m, departureMin));
  const arrivalOpen = modes.length === 0 || openAtArrival.length > 0;
  const departureOpen = modes.length === 0 || openAtDeparture.length > 0;

  const cheapest = arrivalOpen ? pickCheapest(openAtArrival) : daytimeCheapest;
  const direct = arrivalOpen ? pickDirect(openAtArrival) : daytimeDirect;
  const activeBestMode = direct ?? cheapest;

  const modeWithNightAlt = modes.find((m) => m.nightAlternativeDetail || m.nightAlternative);
  const nightDetail = modeWithNightAlt?.nightAlternativeDetail;
  const nightAlternativeText = modeWithNightAlt?.nightAlternative || nightDetail?.lineName;
  const hasNightAlternative = Boolean(nightDetail || nightAlternativeText);

  const activeConn = activeBestMode
    ? resolveModeConnection(activeBestMode, lastMile)
    : { effectiveTransfers: 0, extraMinutes: 0, connectionNote: '' };

  const transfers = activeConn.effectiveTransfers;
  const luggage =
    dataStatus === 'unavailable' && !input.rail && !input.bus
      ? {
          score: 'yellow' as const,
          note: 'No pudimos consultar la distancia exacta a paradas cercanas en este momento.',
        }
      : luggageFromLastMile(lastMile, withLuggage, transfers, activeBestMode);

  const level: VerdictLevel =
    dataStatus === 'unavailable' && !input.rail && !input.bus
      ? 'ok'
      : computeVerdictLevel({
          lastMile,
          rail: input.rail,
          bus: input.bus,
          withLuggage,
          transfers,
          hasHubModes: modes.length > 0,
          arrivalOpen,
          departureOpen,
          hasNightAlternative,
        });

  const walkExtra = lastMile.kind === 'none' ? 0 : lastMile.walkMinutes;
  const routes: RoutePlan[] = [];
  const closedReference = daytimeDirect ?? daytimeCheapest;

  if (modes.length > 0 && !arrivalOpen) {
    if (nightDetail) {
      routes.push({
        title: `Opción a las ${formatMinutes(arrivalMin)} (nocturno)`,
        mode: nightDetail.mode ?? 'bus',
        summary: `${nightDetail.lineName} + ${walkExtra} min a pie`,
        cost: nightDetail.estimatedCost,
        totalMinutes: nightDetail.avgMinutes + walkExtra,
        transfers: 0,
        isNightFallback: true,
        highlighted: true,
      });
    } else if (nightAlternativeText) {
      routes.push({
        title: `Opción a las ${formatMinutes(arrivalMin)} (nocturno)`,
        mode: 'bus',
        summary: nightAlternativeText,
        cost: 'Tarifa nocturna',
        totalMinutes: (closedReference?.avgMinutes ?? 40) + walkExtra + 15,
        transfers: 0,
        isNightFallback: true,
        highlighted: true,
      });
    } else {
      routes.push({
        title: `A las ${formatMinutes(arrivalMin)} (transporte cerrado)`,
        mode: 'taxi',
        summary: 'Transporte público cerrado · Taxi / Uber directo al alojamiento',
        cost: input.hub?.taxiEstimate || 'Tarifa nocturna de taxi/Uber',
        totalMinutes: Math.max(15, Math.round((closedReference?.avgMinutes ?? 35) * 0.75)),
        transfers: 0,
        isNightFallback: true,
        highlighted: true,
      });
    }
  }

  if (cheapest && direct && cheapest.lineName === direct.lineName) {
    const conn = resolveModeConnection(cheapest, lastMile);
    routes.push({
      title: arrivalOpen ? 'Más barata y directa' : 'De día (más barata y directa)',
      mode: cheapest.mode,
      summary: `${cheapest.lineName}${conn.connectionNote} + ${walkExtra} min a pie`,
      cost: cheapest.estimatedCost,
      totalMinutes: cheapest.avgMinutes + conn.extraMinutes + walkExtra,
      transfers: conn.effectiveTransfers,
      isNightFallback: false,
      highlighted: arrivalOpen && routes.length === 0,
      serviceHoursLabel: cheapest.serviceHoursLabel,
    });
  } else {
    if (direct) {
      const conn = resolveModeConnection(direct, lastMile);
      routes.push({
        title: arrivalOpen ? 'Más directa' : 'De día (más directa)',
        mode: direct.mode,
        summary: `${direct.lineName}${conn.connectionNote} + ${walkExtra} min a pie`,
        cost: direct.estimatedCost,
        totalMinutes: direct.avgMinutes + conn.extraMinutes + walkExtra,
        transfers: conn.effectiveTransfers,
        isNightFallback: false,
        highlighted: arrivalOpen && routes.length === 0,
        serviceHoursLabel: direct.serviceHoursLabel,
      });
    }
    if (cheapest && (!direct || direct.lineName !== cheapest.lineName)) {
      const conn = resolveModeConnection(cheapest, lastMile);
      routes.push({
        title: arrivalOpen ? 'Más barata' : 'De día (más barata)',
        mode: cheapest.mode,
        summary: `${cheapest.lineName}${conn.connectionNote} + ${walkExtra} min a pie`,
        cost: cheapest.estimatedCost,
        totalMinutes: cheapest.avgMinutes + conn.extraMinutes + walkExtra,
        transfers: conn.effectiveTransfers,
        isNightFallback: false,
        highlighted: false,
        serviceHoursLabel: cheapest.serviceHoursLabel,
      });
    }
  }

  const highlighted = routes.find((r) => r.highlighted) ?? routes[0];
  const recommendedRoute = highlighted
    ? {
        mode: highlighted.mode,
        summary: highlighted.summary,
        cost: highlighted.cost,
        totalMinutes: highlighted.totalMinutes,
        isNightFallback: highlighted.isNightFallback,
      }
    : {
        mode: 'bus' as const,
        summary:
          lastMile.kind === 'none'
            ? 'Sin datos de llegada para esta ciudad'
            : `Caminar hasta ${lastMile.name}`,
        cost: 'Tarifa local',
        totalMinutes: walkExtra || 20,
        isNightFallback: false,
      };

  const arrivalStr = formatMinutes(arrivalMin);
  const departureStr = formatMinutes(departureMin);
  const arrivalText =
    modes.length === 0
      ? `Sin tabla horaria para esta ciudad (${arrivalStr}).`
      : arrivalOpen
      ? `Abierto a tu llegada (${arrivalStr}).`
      : hasNightAlternative
      ? `Cerrado a las ${arrivalStr}: usás ${nightDetail?.lineName || nightAlternativeText}.`
      : `Cerrado a las ${arrivalStr}: necesitás taxi/Uber (${input.hub?.taxiEstimate || 'consultar tarifa'}).`;

  const departureText =
    modes.length === 0
      ? `Sin tabla horaria para la salida (${departureStr}).`
      : departureOpen
      ? `Abierto a tu salida (${departureStr}).`
      : hasNightAlternative
      ? `Cerrado si salís a las ${departureStr}: alternativa ${nightDetail?.lineName || nightAlternativeText}.`
      : `Cerrado si salís a las ${departureStr}: vas a necesitar taxi/Uber.`;

  let distanceToCenterKm: number | undefined;
  let nearestRecommendedZone: TransitAnalysis['nearestRecommendedZone'];
  if (input.city && input.stayLat != null && input.stayLng != null) {
    const centerMeters = haversineMeters(input.stayLat, input.stayLng, input.city.lat, input.city.lng);
    distanceToCenterKm = Math.round((centerMeters / 1000) * 10) / 10;

    let bestZoneDist = Infinity;
    for (const z of input.city.recommendedZones) {
      const d = haversineMeters(input.stayLat, input.stayLng, z.lat, z.lng);
      if (d < bestZoneDist) {
        bestZoneDist = d;
        nearestRecommendedZone = {
          name: z.name,
          distanceMeters: Math.round(d),
          reason: z.reason,
        };
      }
    }
  }

  let nearbyConnectivity: TransitAnalysis['nearbyConnectivity'];
  if (input.nearbyStats) {
    const { stopsWithin500m, railStopsWithin800m } = input.nearbyStats;
    const connLevel =
      railStopsWithin800m >= 2 || stopsWithin500m >= 5
        ? 'high'
        : railStopsWithin800m >= 1 || stopsWithin500m >= 2
        ? 'medium'
        : 'low';
    const summary =
      connLevel === 'high'
        ? `Zona muy conectada (${railStopsWithin800m} est. metro/tren y ${stopsWithin500m} paradas en 500 m).`
        : connLevel === 'medium'
        ? `Conectividad moderada (${railStopsWithin800m} est. metro/tren, ${stopsWithin500m} paradas cerca).`
        : 'Poca oferta de transporte público alrededor.';
    nearbyConnectivity = {
      stopsWithin500m,
      railStopsWithin800m,
      level: connLevel,
      summary,
    };
  }

  const locationFactors: LocationFactor[] = [];

  locationFactors.push({
    id: 'stop',
    label: 'Parada cercana',
    status:
      lastMile.kind === 'none' || lastMile.distanceMeters > 800
        ? 'bad'
        : lastMile.distanceMeters <= 400 && lastMile.kind !== 'bus'
        ? 'good'
        : 'warn',
    text:
      stopPhrase(lastMile).charAt(0).toUpperCase() +
      stopPhrase(lastMile).slice(1) +
      (input.bus && input.rail && lastMile.kind !== 'bus'
        ? ` · Bus a ${input.bus.walkMinutes} min (${input.bus.distanceMeters} m)`
        : ''),
  });

  if (nearbyConnectivity) {
    locationFactors.push({
      id: 'connectivity',
      label: 'Red de transporte en la zona',
      status:
        nearbyConnectivity.level === 'high'
          ? 'good'
          : nearbyConnectivity.level === 'medium'
          ? 'warn'
          : 'bad',
      text: nearbyConnectivity.summary,
    });
  }

  if (input.hub && activeBestMode) {
    const directConn = direct ? resolveModeConnection(direct, lastMile) : activeConn;
    const cheapConn = cheapest ? resolveModeConnection(cheapest, lastMile) : activeConn;
    locationFactors.push({
      id: 'hub-route',
      label: `Desde ${input.hub.name}`,
      status: transfers === 0 ? 'good' : transfers === 1 ? 'warn' : 'bad',
      text:
        cheapest && direct && cheapest.lineName !== direct.lineName
          ? `Más directa: ${direct.lineName}${directConn.connectionNote} (~${direct.avgMinutes + directConn.extraMinutes + walkExtra} min, ${direct.estimatedCost}). Más barata: ${cheapest.lineName}${cheapConn.connectionNote} (${cheapest.estimatedCost}).`
          : `${activeBestMode.lineName}${activeConn.connectionNote} · ~${activeBestMode.avgMinutes + activeConn.extraMinutes + walkExtra} min · ${activeBestMode.estimatedCost} (${transfers === 0 ? 'directo' : `${transfers} transbordo${transfers > 1 ? 's' : ''}`}).`,
    });
  }

  if (modes.length > 0) {
    locationFactors.push({
      id: 'schedule',
      label: 'Horarios de llegada y salida',
      status: arrivalOpen && departureOpen ? 'good' : hasNightAlternative ? 'warn' : 'bad',
      text: `${arrivalText} ${departureText}`,
    });
  }

  locationFactors.push({
    id: 'luggage',
    label: withLuggage ? 'Practicidad con valijas' : 'Practicidad sin valija',
    status: luggage.score === 'green' ? 'good' : luggage.score === 'yellow' ? 'warn' : 'bad',
    text: luggage.note,
  });

  if (input.city?.terrainNote) {
    locationFactors.push({
      id: 'terrain',
      label: 'Terreno y accesibilidad',
      status: 'info',
      text: input.city.terrainNote,
    });
  }

  if (distanceToCenterKm !== undefined) {
    locationFactors.push({
      id: 'zone',
      label: 'Distancia al centro / zonas clave',
      status: distanceToCenterKm <= 2.5 ? 'good' : distanceToCenterKm <= 5 ? 'warn' : 'info',
      text: nearestRecommendedZone
        ? `A ${distanceToCenterKm} km del centro. Zona recomendada más cercana: ${nearestRecommendedZone.name} (${nearestRecommendedZone.distanceMeters < 1000 ? `${nearestRecommendedZone.distanceMeters} m` : `${(nearestRecommendedZone.distanceMeters / 1000).toFixed(1)} km`}).`
        : `A ${distanceToCenterKm} km del centro de ${input.city?.name}.`,
    });
  }

  if (input.city?.transitPassTip) {
    locationFactors.push({
      id: 'payment',
      label: 'Tip de boleto / tarjeta',
      status: 'info',
      text: input.city.transitPassTip,
    });
  }

  const details: string[] = [
    dataStatus === 'unavailable' && !input.rail && !input.bus
      ? 'No pudimos consultar el mapa de paradas (Overpass) en este momento.'
      : stopPhrase(lastMile).charAt(0).toUpperCase() + stopPhrase(lastMile).slice(1) + '.',
  ];

  if (cheapest && direct && cheapest.lineName !== direct.lineName) {
    const directConn = resolveModeConnection(direct, lastMile);
    const cheapConn = resolveModeConnection(cheapest, lastMile);
    details.push(
      `Desde ${input.hub?.name ?? 'llegada'}: directa ${direct.lineName}${directConn.connectionNote} (~${direct.avgMinutes + directConn.extraMinutes + walkExtra} min) · más barata ${cheapest.lineName}${cheapConn.connectionNote} (${cheapest.estimatedCost}).`
    );
  } else if (direct) {
    const conn = resolveModeConnection(direct, lastMile);
    const transferNote =
      conn.effectiveTransfers > 0
        ? ` Con ${conn.effectiveTransfers === 1 ? '1 transbordo' : `${conn.effectiveTransfers} transbordos`}.`
        : ' Directo, sin transbordos.';
    details.push(
      `${direct.lineName}${conn.connectionNote}: ${direct.estimatedCost}, ~${direct.avgMinutes + conn.extraMinutes + walkExtra} min.${transferNote}`
    );
  } else if (!input.hub) {
    details.push('Ciudad sin rutas de aeropuerto/terminal cargadas: mostramos las paradas cercanas reales.');
  }

  if (modes.length > 0 && !arrivalOpen) details.push(arrivalText);
  if (modes.length > 0 && !departureOpen) details.push(departureText);

  const googleMapsTransitUrl =
    input.hub && input.stayLat != null && input.stayLng != null
      ? `https://www.google.com/maps/dir/?api=1&origin=${input.hub.lat},${input.hub.lng}&destination=${input.stayLat},${input.stayLng}&travelmode=transit`
      : undefined;

  return {
    dataStatus,
    nearestStation: {
      name: lastMile.name,
      line: lastMile.line,
      walkMinutes: lastMile.walkMinutes,
      distanceMeters: lastMile.distanceMeters,
      kind: lastMile.kind,
      hasElevator: lastMile.hasElevator,
    },
    nearestRail: input.rail
      ? {
          name: input.rail.name,
          line: input.rail.line,
          walkMinutes: input.rail.walkMinutes,
          distanceMeters: input.rail.distanceMeters,
          kind: input.rail.kind === 'bus' || input.rail.kind === 'none' ? 'metro' : input.rail.kind,
          hasElevator: input.rail.hasElevator,
        }
      : undefined,
    nearestBus: input.bus
      ? {
          name: input.bus.name,
          line: input.bus.line,
          walkMinutes: input.bus.walkMinutes,
          distanceMeters: input.bus.distanceMeters,
        }
      : undefined,
    nearbyConnectivity,
    recommendedRoute,
    routes,
    verdict: {
      level,
      headline:
        dataStatus === 'unavailable' && !input.rail && !input.bus
          ? 'Sin datos del mapa'
          : VERDICT_STYLE[level].headline,
      detail: details.join(' '),
    },
    scheduleStatus: {
      arrivalOpen,
      departureOpen,
      arrivalText,
      departureText,
      taxiFallback: !arrivalOpen || !departureOpen ? input.hub?.taxiEstimate : undefined,
    },
    locationFactors,
    distanceToCenterKm,
    nearestRecommendedZone,
    googleMapsTransitUrl,
    luggageScore: luggage.score,
    luggageNote: luggage.note,
  };
}

/** Datos ya resueltos que necesita el badge de la lista de resultados (sin HTML ni emojis). */
export interface SearchBadgeInfo {
  level: VerdictLevel;
  headline: string;
  stop: {
    kind: StopKind | 'none';
    name: string;
    walkMinutes: number;
    distanceMeters: number;
  };
  route?: {
    mode: RoutePlan['mode'];
    totalMinutes: number;
    cost: string;
    summary: string;
    hubName: string;
    hubType: ArrivalHub['type'];
    isNightFallback: boolean;
  };
  withLuggage: boolean;
  luggageScore: TransitAnalysis['luggageScore'];
  luggageNote: string;
  nightAlert: boolean;
  scheduleNote?: string;
}

export function describeSearchBadge(input: {
  railMeters: number | null;
  busMeters: number | null;
  railName?: string;
  busName?: string;
  railKind?: 'metro' | 'train' | 'tram';
  hub?: ArrivalHub;
  city?: CityConfig | null;
  arrivalMinutes?: number;
  departureMinutes?: number;
  withLuggage?: boolean;
  nearbyStats?: NearbyStats;
}): SearchBadgeInfo {
  const rail: LastMile | null =
    input.railMeters != null
      ? {
          kind: input.railKind ?? 'metro',
          name: input.railName || 'metro',
          distanceMeters: Math.round(input.railMeters),
          walkMinutes: walkMinutesFromMeters(input.railMeters),
          hasElevator: false,
        }
      : null;
  const bus: LastMile | null =
    input.busMeters != null
      ? {
          kind: 'bus',
          name: input.busName || 'bus',
          distanceMeters: Math.round(input.busMeters),
          walkMinutes: walkMinutesFromMeters(input.busMeters),
          hasElevator: false,
        }
      : null;

  const analysis = composeAnalysis({
    rail,
    bus,
    hub: input.hub,
    city: input.city,
    arrivalMinutes: input.arrivalMinutes ?? 14 * 60,
    departureMinutes: input.departureMinutes ?? 11 * 60,
    withLuggage: input.withLuggage ?? true,
    nearbyStats: input.nearbyStats,
  });

  const level = analysis.verdict?.level ?? 'ok';
  const last = chooseLastMile(rail, bus);
  const schedule = analysis.scheduleStatus;
  const nightAlert = Boolean(schedule && (!schedule.arrivalOpen || !schedule.departureOpen));
  const route = analysis.recommendedRoute;

  return {
    level,
    headline: VERDICT_STYLE[level].headline,
    stop: {
      kind: last.kind,
      name: last.name,
      walkMinutes: last.walkMinutes,
      distanceMeters: last.distanceMeters,
    },
    route: input.hub
      ? {
          mode: route.mode,
          totalMinutes: route.totalMinutes,
          cost: route.cost,
          summary: route.summary,
          hubName: input.hub.name,
          hubType: input.hub.type,
          isNightFallback: route.isNightFallback,
        }
      : undefined,
    withLuggage: input.withLuggage ?? true,
    luggageScore: analysis.luggageScore,
    luggageNote: analysis.luggageNote,
    nightAlert,
    scheduleNote: schedule
      ? [!schedule.arrivalOpen ? schedule.arrivalText : '', !schedule.departureOpen ? schedule.departureText : '']
          .filter(Boolean)
          .join(' ')
      : undefined,
  };
}
