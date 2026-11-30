import {
  composeAnalysis,
  describeSearchBadge,
  haversineMeters,
  NearbyStats,
  walkMinutesFromMeters,
} from '../lib/locationVerdict';
import { queryOverpass } from '../lib/overpassClient';
import { detectCityByCoords, loadTripPreferences } from '../lib/tripPreferences';
import { ArrivalHub, CityConfig } from '../types';

interface OsmStation {
  name: string;
  lat: number;
  lon: number;
  kind: 'metro' | 'train' | 'tram' | 'bus';
  hasElevator: boolean;
}

const stationPool = new Map<string, OsmStation>();
const fetchedCells = new Set<string>();
/** Celdas cuya consulta a Overpass falló: no se reintentan hasta que pase el cooldown o el usuario toque "reintentar". */
const failedCells = new Map<string, number>();
const FAILED_CELL_COOLDOWN_MS = 60_000;
/** Bloques JSON de la página ya procesados (evita re-parsear megas de JSON en cada mutación del DOM). */
const parsedScripts = new WeakSet<Element>();
let lastRegexScanLength = -1;
const discoveredByName = new Map<string, { lat: number; lng: number }>();
const discoveredById = new Map<string, { lat: number; lng: number }>();
let isRunning = false;
let rerunRequested = false;

export function ingestLiveDiscoveredCoords(
  items?: Array<{ id?: string; name?: string; lat: number; lng: number }>
) {
  let list = items;
  if (!list) {
    const raw = document.documentElement?.getAttribute('data-hop-live-coords');
    if (raw) {
      try {
        list = JSON.parse(raw) as Array<{ id?: string; name?: string; lat: number; lng: number }>;
      } catch {
        list = undefined;
      }
    }
  }
  if (!list) return;
  for (const item of list) {
    if (!isValidCoord(item.lat, item.lng)) continue;
    if (item.name) {
      const key = normalizeText(item.name);
      if (key.length > 2) discoveredByName.set(key, { lat: item.lat, lng: item.lng });
    }
    if (item.id) {
      discoveredById.set(String(item.id), { lat: item.lat, lng: item.lng });
    }
  }
}

function cleanTitleText(raw: string): string {
  return raw
    .replace(/Se abre en una (?:nueva ventana|pestaña nueva)/gi, '')
    .replace(/Opens in (?:a )?new (?:window|tab)/gi, '')
    .trim();
}

function normalizeText(str: string): string {
  return cleanTitleText(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function isValidCoord(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    (Math.abs(lat) > 0.05 || Math.abs(lng) > 0.05)
  );
}

function decodeBase64ListingId(rawId: unknown): string | null {
  if (rawId === undefined || rawId === null) return null;
  const str = String(rawId);
  if (/^\d{4,22}$/.test(str)) return str;
  if (/^[A-Za-z0-9+/=]{12,}$/.test(str)) {
    try {
      const decoded = atob(str);
      const match = decoded.match(/(\d{5,22})/);
      if (match) return match[1];
    } catch {
      // No es base64 válido
    }
  }
  return null;
}

function extractListingCoords(): {
  byName: Map<string, { lat: number; lng: number }>;
  byId: Map<string, { lat: number; lng: number }>;
} {
  ingestLiveDiscoveredCoords();
  const byName = discoveredByName;
  const byId = discoveredById;

  function walk(node: unknown, depth = 0, parentId?: string, parentName?: string) {
    if (!node || typeof node !== 'object' || depth > 20) return;

    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1, parentId, parentName);
      return;
    }

    const obj = node as Record<string, unknown>;
    const looksLikeBounds =
      'northeast' in obj || 'southwest' in obj || 'neLat' in obj || 'swLat' in obj || 'boundingBox' in obj;

    const displayName = obj.displayName as Record<string, unknown> | undefined;
    const ownNameRaw = (displayName?.text ?? obj.hotelName ?? obj.name ?? obj.b_name ?? obj.title) as unknown;
    const ownName = typeof ownNameRaw === 'string' && ownNameRaw.trim().length > 2 ? ownNameRaw.trim() : parentName;

    const ownId =
      decodeBase64ListingId(obj.hotelId ?? obj.hotel_id ?? obj.listingId ?? obj.b_id ?? obj.id) ?? parentId;

    const loc = obj.location as Record<string, unknown> | undefined;
    const coord = (obj.coordinate ?? loc?.coordinate) as Record<string, unknown> | undefined;
    const lat = loc?.latitude ?? coord?.latitude ?? obj.latitude ?? obj.lat ?? obj.b_lat;
    const lng = loc?.longitude ?? coord?.longitude ?? obj.longitude ?? obj.lon ?? obj.lng ?? obj.b_lon;

    if (!looksLikeBounds && isValidCoord(lat, lng) && typeof lng === 'number') {
      if (ownName) {
        const key = normalizeText(ownName);
        if (key.length > 2) byName.set(key, { lat, lng });
      }
      if (ownId) {
        byId.set(ownId, { lat, lng });
      }
    }

    for (const key of Object.keys(obj)) {
      if (key === '__typename') continue;
      walk(obj[key], depth + 1, ownId, ownName);
    }
  }

  const jsonScripts = document.querySelectorAll(
    'script[type="application/json"], script[id^="data-deferred-state"], script[id^="data-state"]'
  );
  for (const script of jsonScripts) {
    if (parsedScripts.has(script)) continue;
    parsedScripts.add(script);
    try {
      walk(JSON.parse(script.textContent || '{}'));
    } catch {
      // Ignorar bloques inválidos
    }
  }

  if (byName.size === 0 && byId.size === 0) {
    const html = document.documentElement.innerHTML;
    if (html.length === lastRegexScanLength) return { byName, byId };
    lastRegexScanLength = html.length;
    const bookingRegex = /"(?:id|hotel_id|b_id)":\s*"?(\d{5,10})"?[\s\S]{0,900}?"latitude":\s*([-\d.]+)\s*,\s*"longitude":\s*([-\d.]+)/g;
    let m: RegExpExecArray | null;
    while ((m = bookingRegex.exec(html)) !== null) {
      const lat = parseFloat(m[2]);
      const lng = parseFloat(m[3]);
      if (isValidCoord(lat, lng)) byId.set(m[1], { lat, lng });
    }
    const bookingAltRegex = /"b_id":\s*"?(\d{5,10})"?[\s\S]{0,500}?"b_lat":\s*([-\d.]+)\s*,\s*"b_lon":\s*([-\d.]+)/g;
    while ((m = bookingAltRegex.exec(html)) !== null) {
      const lat = parseFloat(m[2]);
      const lng = parseFloat(m[3]);
      if (isValidCoord(lat, lng)) byId.set(m[1], { lat, lng });
    }
    const airbnbRegex = /"(?:listingId|id)":\s*"?(\d{6,22})"?[\s\S]{0,1200}?"latitude":\s*([-\d.]+)\s*,\s*"longitude":\s*([-\d.]+)/g;
    while ((m = airbnbRegex.exec(html)) !== null) {
      const lat = parseFloat(m[2]);
      const lng = parseFloat(m[3]);
      if (isValidCoord(lat, lng)) byId.set(m[1], { lat, lng });
    }
  }

  return { byName, byId };
}

function findByTitleFuzzy(
  rawTitle: string,
  byName: Map<string, { lat: number; lng: number }>
): { lat: number; lng: number } | undefined {
  const norm = normalizeText(rawTitle);
  if (!norm) return undefined;
  const exact = byName.get(norm);
  if (exact) return exact;
  if (norm.length < 8) return undefined;

  for (const [key, coords] of byName.entries()) {
    if (key.length >= 8 && (key.includes(norm) || norm.includes(key))) {
      return coords;
    }
  }
  return undefined;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function parseOsmStations(elements: { lat?: number; lon?: number; center?: { lat?: number; lon?: number }; tags?: Record<string, string> }[]): OsmStation[] {
  return elements
    .map((el) => {
      const tags = el.tags || {};
      const kind: OsmStation['kind'] =
        tags.highway === 'bus_stop' || tags.bus === 'yes' || tags.amenity === 'bus_station'
          ? 'bus'
          : tags.railway === 'tram_stop' || tags.tram === 'yes'
          ? 'tram'
          : tags.railway === 'subway_entrance' || tags.station === 'subway' || tags.subway === 'yes'
          ? 'metro'
          : 'train';
      return {
        name: tags.name || tags['name:es'] || tags.ref,
        lat: el.lat ?? el.center?.lat,
        lon: el.lon ?? el.center?.lon,
        kind,
        hasElevator: tags.wheelchair === 'yes' || tags.elevator === 'yes',
      };
    })
    .filter((st): st is OsmStation => Boolean(st.name && st.lat && st.lon));
}

interface AreaStationsResult {
  ok: boolean;
  stations: OsmStation[];
}

function cellKeyForCoord(lat: number, lng: number): {
  key: string;
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
} {
  const step = 0.05;
  const latBucket = Math.floor(lat / step) * step;
  const lngBucket = Math.floor(lng / step) * step;
  const pad = 0.008;
  const minLat = Number((latBucket - pad).toFixed(3));
  const maxLat = Number((latBucket + step + pad).toFixed(3));
  const minLng = Number((lngBucket - pad).toFixed(3));
  const maxLng = Number((lngBucket + step + pad).toFixed(3));
  return {
    key: `hop_osm_cell_${latBucket.toFixed(2)}_${lngBucket.toFixed(2)}`,
    minLat,
    maxLat,
    minLng,
    maxLng,
  };
}

function addStationsToPool(list: OsmStation[]) {
  for (const st of list) {
    stationPool.set(`${st.kind}:${st.name}:${st.lat.toFixed(4)}:${st.lon.toFixed(4)}`, st);
  }
}

function isCellCoolingDown(key: string): boolean {
  const failedAt = failedCells.get(key);
  return failedAt !== undefined && Date.now() - failedAt < FAILED_CELL_COOLDOWN_MS;
}

async function fetchCellStations(cell: ReturnType<typeof cellKeyForCoord>): Promise<boolean> {
  if (fetchedCells.has(cell.key)) return true;
  if (isCellCoolingDown(cell.key)) return false;

  const stored = await new Promise<OsmStation[] | null>((resolve) => {
    chrome.storage.local.get([cell.key], (res) => resolve((res[cell.key] as OsmStation[] | undefined) || null));
  });
  if (stored && stored.length > 0) {
    addStationsToPool(stored);
    fetchedCells.add(cell.key);
    return true;
  }

  const fullQuery = `[out:json][timeout:8];
    (
      node["railway"="subway_entrance"](${cell.minLat},${cell.minLng},${cell.maxLat},${cell.maxLng});
      nw["station"="subway"](${cell.minLat},${cell.minLng},${cell.maxLat},${cell.maxLng});
      nw["railway"="station"](${cell.minLat},${cell.minLng},${cell.maxLat},${cell.maxLng});
      node["railway"="tram_stop"](${cell.minLat},${cell.minLng},${cell.maxLat},${cell.maxLng});
      node["highway"="bus_stop"](${cell.minLat},${cell.minLng},${cell.maxLat},${cell.maxLng});
    );
    out center qt;`;

  let res = await queryOverpass(fullQuery);
  if (!res.ok) {
    const lightQuery = `[out:json][timeout:7];
      (
        node["railway"="subway_entrance"](${cell.minLat},${cell.minLng},${cell.maxLat},${cell.maxLng});
        node["station"="subway"](${cell.minLat},${cell.minLng},${cell.maxLat},${cell.maxLng});
        node["railway"="station"](${cell.minLat},${cell.minLng},${cell.maxLat},${cell.maxLng});
        node["railway"="tram_stop"](${cell.minLat},${cell.minLng},${cell.maxLat},${cell.maxLng});
      );
      out qt;`;
    res = await queryOverpass(lightQuery);
  }

  if (res.ok) {
    const parsed = parseOsmStations(res.elements);
    addStationsToPool(parsed);
    fetchedCells.add(cell.key);
    failedCells.delete(cell.key);
    if (parsed.length > 0) {
      chrome.storage.local.set({ [cell.key]: parsed });
    }
    return true;
  }
  failedCells.set(cell.key, Date.now());
  return false;
}

async function fetchStationsInArea(
  coordsList: { lat: number; lng: number }[],
  onCellReady?: () => void
): Promise<AreaStationsResult> {
  const medLat = median(coordsList.map((c) => c.lat));
  const medLng = median(coordsList.map((c) => c.lng));

  // Agrupar tarjetas en celdas pequeñas (~5.5 km) y consultarlas en paralelo
  const cells = new Map<string, ReturnType<typeof cellKeyForCoord>>();
  for (const c of coordsList) {
    if (Math.abs(c.lat - medLat) > 0.35 || Math.abs(c.lng - medLng) > 0.35) continue;
    const cell = cellKeyForCoord(c.lat, c.lng);
    if (!cells.has(cell.key)) cells.set(cell.key, cell);
  }

  // Solo consultar celdas pendientes (ni ya resueltas ni en cooldown por fallo), de a 3 por tanda
  const allCells = Array.from(cells.values());
  const pending = allCells.filter((cell) => !fetchedCells.has(cell.key) && !isCellCoolingDown(cell.key));
  const batch = pending.slice(0, 3);
  const results = await Promise.all(
    batch.map(async (cell) => {
      const ok = await fetchCellStations(cell);
      if (ok) onCellReady?.();
      return ok;
    })
  );

  if (pending.length > batch.length && results.some(Boolean)) {
    window.setTimeout(() => {
      injectSearchResultsBadges();
    }, 150);
  }

  return {
    ok: allCells.some((cell) => fetchedCells.has(cell.key)),
    stations: Array.from(stationPool.values()),
  };
}

function resolveHubForCity(city: CityConfig | null, preferredHubId?: string): ArrivalHub | undefined {
  if (!city) return undefined;
  if (preferredHubId) {
    const found = city.hubs.find((h) => h.id === preferredHubId);
    if (found) return found;
  }
  return city.hubs[0];
}

export function clearSearchBadges() {
  document.querySelectorAll('.hop-result-badge').forEach((el) => el.remove());
}

export async function injectSearchResultsBadges() {
  if (isRunning) {
    // No descartar el pedido: la página pudo haber cambiado las tarjetas mientras corríamos.
    rerunRequested = true;
    return;
  }
  isRunning = true;
  const loadingPills: Element[] = [];

  try {
    const isAirbnb = window.location.hostname.includes('airbnb.');
    let cards: Element[] = [];

    if (isAirbnb) {
      cards = Array.from(document.querySelectorAll('[data-testid="card-container"]'));
    } else {
      cards = Array.from(document.querySelectorAll('[data-testid="property-card"]'));
      if (cards.length === 0) {
        const hotelLinks = Array.from(document.querySelectorAll('a[data-testid="title-link"], a[href*="/hotel/"]'));
        cards = hotelLinks
          .map((link) => link.closest('div[role="group"], article, div[data-testid]'))
          .filter((el, idx, arr): el is Element => Boolean(el) && arr.indexOf(el) === idx);
      }
    }

    if (cards.length === 0) return;

    const { byName, byId } = extractListingCoords();
    if (byName.size === 0 && byId.size === 0) {
      console.debug('[Hop] No se encontraron coordenadas en el JSON de resultados todavía.');
      return;
    }

    const cardCoords: { card: Element; lat: number; lng: number }[] = [];

    cards.forEach((card) => {
      if (card.querySelector('.hop-result-badge')) return;

      let coords: { lat: number; lng: number } | undefined;

      // 1. Atributo directo de coordenadas en la tarjeta si existe
      const latlngAttr =
        card.getAttribute('data-atlas-latlng') ||
        card.querySelector('[data-atlas-latlng]')?.getAttribute('data-atlas-latlng');
      if (latlngAttr) {
        const [lat, lng] = latlngAttr.split(',').map(Number);
        if (isValidCoord(lat, lng)) coords = { lat, lng };
      }

      // 2. Match por título normalizado (exacto o parcial seguro)
      if (!coords) {
        const titleEl = card.querySelector(
          '[data-testid="title"], [data-testid="listing-card-title"], a[data-testid="title-link"], h3'
        );
        if (titleEl?.textContent) {
          coords = findByTitleFuzzy(titleEl.textContent, byName);
        }
      }

      // 3. Match por ID explícito en atributos o URLs (Booking all_sr_blocks / hotel_id, Airbnb /rooms/)
      if (!coords) {
        const explicitId =
          card.getAttribute('data-hotelid') ||
          card.getAttribute('data-listing-id') ||
          card.querySelector('[data-hotelid]')?.getAttribute('data-hotelid');
        if (explicitId && byId.has(explicitId)) {
          coords = byId.get(explicitId);
        }
      }

      if (!coords) {
        const link = card.querySelector('a[href*="/rooms/"], a[href*="/hotel/"]') as HTMLAnchorElement | null;
        if (link?.href) {
          const roomMatch = link.href.match(/\/rooms\/(\d+)/);
          if (roomMatch && byId.has(roomMatch[1])) {
            coords = byId.get(roomMatch[1]);
          } else {
            const hotelIdMatch = link.href.match(/[?&]hotel_id=(\d+)/);
            if (hotelIdMatch && byId.has(hotelIdMatch[1])) {
              coords = byId.get(hotelIdMatch[1]);
            } else {
              const srBlockMatch = link.href.match(/(?:all_sr_blocks|highlighted_blocks)=(\d{5,10})\d{2}_/);
              if (srBlockMatch && byId.has(srBlockMatch[1])) {
                coords = byId.get(srBlockMatch[1]);
              }
            }
          }
        }
      }

      // 4. Fallback seguro: buscar IDs presentes en el HTML de la tarjeta ignorando URLs de imágenes
      if (!coords && byId.size > 0) {
        const sanitizedHtml = card.innerHTML.replace(/src="[^"]*"/g, '');
        const candidates = sanitizedHtml.match(/\b\d{5,12}\b/g) || [];
        for (const num of candidates) {
          if (byId.has(num)) {
            coords = byId.get(num);
            break;
          }
        }
      }

      if (coords) {
        cardCoords.push({ card, lat: coords.lat, lng: coords.lng });
      }
    });

    if (cardCoords.length === 0) {
      console.debug('[Hop] Tarjetas detectadas:', cards.length, 'pero ninguna coincidió con byName/byId.', {
        byNameSize: byName.size,
        byIdSize: byId.size,
      });
      return;
    }

    const getAddressContainer = (card: Element) =>
      isAirbnb
        ? card.querySelector('[data-testid="listing-card-subtitle"]')?.parentElement ||
          card.querySelector('[data-testid="listing-card-title"]')?.parentElement ||
          card.querySelector('[data-testid="card-container"] > div:last-child') ||
          card
        : card.querySelector('[data-testid="address"]')?.parentElement ||
          card.querySelector('[data-testid="title"]')?.parentElement ||
          card;

    const prefs = await loadTripPreferences();

    const appendRetryBadge = (card: Element) => {
      const retryBadge = document.createElement('button');
      retryBadge.className = 'hop-result-badge';
      retryBadge.textContent = '↻ Hop: reintentar mapa de paradas';
      retryBadge.style.cssText = `
        display: inline-flex;
        align-items: center;
        margin-top: 6px;
        padding: 4px 8px;
        border-radius: 6px;
        border: 1px solid #cbd5e1;
        background: #f8fafc;
        color: #475569;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
      `;
      retryBadge.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        failedCells.clear();
        clearSearchBadges();
        injectSearchResultsBadges();
      };
      getAddressContainer(card)?.appendChild(retryBadge);
    };

    // Pinta el badge final de todas las tarjetas cuya zona ya tiene paradas cargadas.
    // Se llama varias veces: al inicio (caché en memoria) y cada vez que llega una zona nueva,
    // así ninguna tarjeta espera a que termine la consulta más lenta.
    const paintReadyCards = () => {
      const stations = Array.from(stationPool.values());
      for (const { card, lat, lng } of cardCoords) {
        if (!card.isConnected) continue;
        if (card.querySelector('.hop-result-badge:not(.hop-loading-badge)')) continue;
        const cardCell = cellKeyForCoord(lat, lng);
        if (!fetchedCells.has(cardCell.key)) {
          // Falló la consulta de esta zona: ofrecer reintento. Si está pendiente, llega en la próxima tanda.
          if (failedCells.has(cardCell.key)) {
            card.querySelector('.hop-loading-badge')?.remove();
            appendRetryBadge(card);
          }
          continue;
        }
        card.querySelector('.hop-loading-badge')?.remove();

        let bestRail: OsmStation | null = null;
        let railDist = Infinity;
        let bestBus: OsmStation | null = null;
        let busDist = Infinity;
        const stops500 = new Set<string>();
        const rail800 = new Set<string>();

        for (const st of stations) {
          const d = haversineMeters(lat, lng, st.lat, st.lon);
          const norm = st.name.toLowerCase().trim();
          if (d <= 500) stops500.add(`${st.kind}:${norm}`);
          if (st.kind !== 'bus' && d <= 800) rail800.add(norm);

          if (st.kind === 'bus') {
            if (d < busDist) {
              busDist = d;
              bestBus = st;
            }
          } else if (d < railDist) {
            railDist = d;
            bestRail = st;
          }
        }

        const nearbyStats: NearbyStats = {
          stopsWithin500m: stops500.size,
          railStopsWithin800m: rail800.size,
        };

        const matchedCity = detectCityByCoords(lat, lng);
        const primaryHub = resolveHubForCity(matchedCity, prefs.hubId);

        const badgeInfo = describeSearchBadge({
          railMeters: bestRail && railDist <= 1200 ? railDist : null,
          busMeters: bestBus && busDist <= 600 ? busDist : null,
          railName: bestRail?.name,
          busName: bestBus?.name,
          railKind: bestRail && bestRail.kind !== 'bus' ? bestRail.kind : 'metro',
          hub: primaryHub,
          city: matchedCity,
          arrivalMinutes: prefs.arrivalMinutes,
          departureMinutes: prefs.departureMinutes,
          withLuggage: prefs.withLuggage,
          nearbyStats,
        });

        const badge = document.createElement('div');
        badge.className = 'hop-result-badge';
        badge.title = badgeInfo.subtext
          ? `${badgeInfo.text} · ${badgeInfo.subtext}`
          : badgeInfo.text;
        badge.style.cssText = `
          display: inline-flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 6px;
          margin-top: 6px;
          padding: 5px 9px;
          border-radius: 8px;
          border: 1px solid ${badgeInfo.border};
          font-size: 11px;
          font-weight: 600;
          font-family: system-ui, -apple-system, sans-serif;
          background: ${badgeInfo.bg};
          color: ${badgeInfo.color};
          max-width: 100%;
        `;

        const dot = document.createElement('span');
        dot.style.cssText = `
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: ${badgeInfo.dot};
          flex-shrink: 0;
        `;
        badge.appendChild(dot);

        const textSpan = document.createElement('span');
        textSpan.textContent = badgeInfo.text;
        badge.appendChild(textSpan);

        const luggagePill = document.createElement('span');
        luggagePill.textContent = badgeInfo.luggageIcon;
        luggagePill.style.cssText = `
          font-size: 10px;
          padding: 1px 5px;
          border-radius: 4px;
          background: rgba(255,255,255,0.75);
        `;
        badge.appendChild(luggagePill);

        if (badgeInfo.subtext) {
          const subSpan = document.createElement('span');
          subSpan.textContent = `· ${badgeInfo.subtext}`;
          subSpan.style.cssText = 'font-weight: 500; opacity: 0.9;';
          badge.appendChild(subSpan);
        }

        const saveBtn = document.createElement('button');
        saveBtn.textContent = '+ Guardar';
        saveBtn.style.cssText = `
          border: none;
          background: #0f172a;
          color: #fff;
          border-radius: 5px;
          padding: 2px 7px;
          font-size: 10px;
          font-weight: 600;
          cursor: pointer;
          margin-left: 2px;
        `;

        saveBtn.onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();

          const rawTitle =
            card.querySelector('[data-testid="title"], [data-testid="listing-card-title"]')?.textContent || '';
          const title = cleanTitleText(rawTitle) || (isAirbnb ? 'Alojamiento Airbnb' : 'Alojamiento Booking');
          const link =
            (card.querySelector('a[href*="/hotel/"], a[href*="/rooms/"]') as HTMLAnchorElement)?.href ||
            window.location.href;
          const priceText =
            card.querySelector('[data-testid="price-and-discounted-price"]')?.textContent?.trim() || 'Consultar';

          const analysis = composeAnalysis({
            rail:
              bestRail && railDist <= 1200
                ? {
                    kind: bestRail.kind === 'bus' ? 'metro' : bestRail.kind,
                    name: bestRail.name,
                    distanceMeters: Math.round(railDist),
                    walkMinutes: walkMinutesFromMeters(railDist),
                    hasElevator: bestRail.hasElevator,
                  }
                : null,
            bus:
              bestBus && busDist <= 600
                ? {
                    kind: 'bus',
                    name: bestBus.name,
                    distanceMeters: Math.round(busDist),
                    walkMinutes: walkMinutesFromMeters(busDist),
                    hasElevator: false,
                  }
                : null,
            hub: primaryHub,
            city: matchedCity,
            stayLat: lat,
            stayLng: lng,
            arrivalMinutes: prefs.arrivalMinutes,
            departureMinutes: prefs.departureMinutes,
            withLuggage: prefs.withLuggage,
            nearbyStats,
          });

          const platform = isAirbnb ? 'airbnb' : 'booking';
          const newItem = {
            id: `${platform}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            url: link.split('?')[0],
            platform,
            name: title,
            lat,
            lng,
            priceText,
            cityId: matchedCity?.id || 'custom-city',
            hubId: primaryHub?.id || 'default',
            hubName: primaryHub?.name,
            arrivalMinutes: prefs.arrivalMinutes,
            departureMinutes: prefs.departureMinutes,
            withLuggage: prefs.withLuggage,
            savedAt: Date.now(),
            analysis,
          };

          chrome.storage.local.get(['savedStays'], (res) => {
            const current = (res.savedStays as { url: string }[] | undefined) || [];
            if (!current.some((s) => s.url === newItem.url)) {
              chrome.storage.local.set({ savedStays: [...current, newItem] }, () => {
                saveBtn.textContent = '✓ Guardado';
                saveBtn.style.background = '#16a34a';
              });
            } else {
              saveBtn.textContent = '✓ Ya estaba';
            }
          });
        };

        badge.appendChild(saveBtn);

        getAddressContainer(card)?.appendChild(badge);
      }
    };

    paintReadyCards();

    // Mostrar feedback instantáneo mientras se consultan las paradas
    for (const { card } of cardCoords) {
      if (!card.isConnected || card.querySelector('.hop-result-badge')) continue;
      const loadingPill = document.createElement('div');
      loadingPill.className = 'hop-result-badge hop-loading-badge';
      loadingPill.textContent = '🚇 Hop: buscando paradas...';
      loadingPill.style.cssText = `
        display: inline-flex;
        align-items: center;
        margin-top: 6px;
        padding: 4px 8px;
        border-radius: 6px;
        border: 1px solid #e2e8f0;
        background: #f8fafc;
        color: #64748b;
        font-size: 11px;
        font-weight: 600;
        font-family: system-ui, -apple-system, sans-serif;
      `;
      getAddressContainer(card)?.appendChild(loadingPill);
      loadingPills.push(loadingPill);
    }

    const { ok: overpassOk } = await fetchStationsInArea(
      cardCoords.map((c) => ({ lat: c.lat, lng: c.lng })),
      paintReadyCards
    );

    for (const pill of loadingPills.splice(0)) pill.remove();

    if (!overpassOk) {
      for (const { card } of cardCoords) {
        if (card.querySelector('.hop-result-badge')) continue;
        appendRetryBadge(card);
      }
      return;
    }

    paintReadyCards();
  } finally {
    // Nunca dejar un "buscando paradas..." colgado, aunque algo haya fallado en el medio.
    for (const pill of loadingPills) pill.remove();
    isRunning = false;
    if (rerunRequested) {
      rerunRequested = false;
      window.setTimeout(injectSearchResultsBadges, 200);
    }
  }
}
