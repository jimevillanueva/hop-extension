interface DiscoveredCoord {
  id?: string;
  name?: string;
  lat: number;
  lng: number;
}

const MAX_STORED = 250;
const coordBuffer = new Map<string, DiscoveredCoord>();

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
      // Ignorar base64 inválido
    }
  }
  return null;
}

function collectCoordsFromJson(
  node: unknown,
  out: DiscoveredCoord[],
  depth = 0,
  parentId?: string,
  parentName?: string
) {
  if (!node || typeof node !== 'object' || depth > 20 || out.length > 200) return;

  if (Array.isArray(node)) {
    for (const item of node) {
      collectCoordsFromJson(item, out, depth + 1, parentId, parentName);
    }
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

  if (!looksLikeBounds && isValidCoord(lat, lng) && typeof lng === 'number' && (ownId || ownName)) {
    out.push({ id: ownId, name: ownName, lat, lng });
  }

  for (const key of Object.keys(obj)) {
    if (key === '__typename') continue;
    collectCoordsFromJson(obj[key], out, depth + 1, ownId, ownName);
  }
}

function publishDiscovered(items: DiscoveredCoord[]) {
  if (items.length === 0) return;

  for (const item of items) {
    const key = item.id ? `id:${item.id}` : `name:${item.name}`;
    coordBuffer.set(key, item);
  }
  while (coordBuffer.size > MAX_STORED) {
    const oldestKey = coordBuffer.keys().next().value;
    if (!oldestKey) break;
    coordBuffer.delete(oldestKey);
  }

  try {
    const payload = JSON.stringify(Array.from(coordBuffer.values()));
    document.documentElement?.setAttribute('data-hop-live-coords', payload);
    window.dispatchEvent(new CustomEvent('hop-coords-discovered', { detail: items }));
  } catch {
    // Ignorar errores de serialización
  }
}

function inspectJsonPayload(data: unknown) {
  const found: DiscoveredCoord[] = [];
  collectCoordsFromJson(data, found);
  if (found.length > 0) {
    publishDiscovered(found);
  }
}

function shouldInspectUrl(url: string): boolean {
  if (!url) return false;
  return (
    url.includes('graphql') ||
    url.includes('searchresults') ||
    url.includes('StaysSearch') ||
    url.includes('/api/v3') ||
    url.includes('markers') ||
    url.includes('booking.com') ||
    url.includes('airbnb.') ||
    url.startsWith('/')
  );
}

// Interceptar fetch sin alterar la respuesta original
const origFetch = window.fetch;
window.fetch = async function (...args: Parameters<typeof fetch>): Promise<Response> {
  const response = await origFetch.apply(this, args);
  try {
    const reqUrl = typeof args[0] === 'string' ? args[0] : args[0] instanceof Request ? args[0].url : '';
    const ct = response.headers.get('content-type') || '';
    if (response.ok && ct.includes('json') && shouldInspectUrl(reqUrl)) {
      response
        .clone()
        .json()
        .then(inspectJsonPayload)
        .catch(() => {});
    }
  } catch {
    // Nunca interferir con la app anfitriona
  }
  return response;
};

// Interceptar XMLHttpRequest por si Booking/Airbnb usa XHR en algún filtro
const origOpen = XMLHttpRequest.prototype.open;
const origSend = XMLHttpRequest.prototype.send;

XMLHttpRequest.prototype.open = function (
  this: XMLHttpRequest & { __hopUrl?: string },
  _method: string,
  url: string | URL
) {
  this.__hopUrl = typeof url === 'string' ? url : url.toString();
  return origOpen.apply(this, arguments as unknown as Parameters<typeof origOpen>);
} as typeof origOpen;

XMLHttpRequest.prototype.send = function (
  this: XMLHttpRequest & { __hopUrl?: string; __hopHooked?: boolean },
  body?: Document | XMLHttpRequestBodyInit | null
) {
  if (!this.__hopHooked) {
    this.__hopHooked = true;
    this.addEventListener('load', () => {
      try {
        const reqUrl = this.__hopUrl || '';
        const ct = this.getResponseHeader('content-type') || '';
        if (
          this.status >= 200 &&
          this.status < 300 &&
          ct.includes('json') &&
          shouldInspectUrl(reqUrl) &&
          typeof this.responseText === 'string'
        ) {
          inspectJsonPayload(JSON.parse(this.responseText));
        }
      } catch {
        // Ignorar respuestas no JSON
      }
    });
  }
  return origSend.call(this, body);
};
