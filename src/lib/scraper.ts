import { StayData } from '../types';

function extractBookingPrice(): string | undefined {
  const selectors = [
    '[data-testid="price-and-discounted-price"]',
    '.prco-valign-middle-helper',
    '.bui-price-display__value',
  ];
  for (const sel of selectors) {
    const text = document.querySelector(sel)?.textContent?.trim();
    if (text) return text;
  }
  return undefined;
}

function extractAirbnbPrice(): string | undefined {
  const candidates = document.querySelectorAll('span, div');
  for (const el of candidates) {
    if (el.children.length > 0) continue;
    const text = el.textContent?.trim();
    if (text && /^(\$|€|£|ARS|USD|US\$)\s?\d/.test(text) && text.length <= 24) {
      return text;
    }
  }
  return undefined;
}

function findLatLngInObject(node: unknown, depth = 0): { lat: number; lng: number } | null {
  if (!node || typeof node !== 'object' || depth > 14) return null;

  const obj = node as Record<string, unknown>;
  const latRaw = obj.lat ?? obj.latitude ?? (obj.location as Record<string, unknown> | undefined)?.lat;
  const lngRaw = obj.lng ?? obj.lon ?? obj.longitude ?? (obj.location as Record<string, unknown> | undefined)?.lng;

  if (typeof latRaw === 'number' && typeof lngRaw === 'number') {
    if (Math.abs(latRaw) <= 90 && Math.abs(lngRaw) <= 180 && (latRaw !== 0 || lngRaw !== 0)) {
      return { lat: latRaw, lng: lngRaw };
    }
  }

  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findLatLngInObject(item, depth + 1);
      if (found) return found;
    }
  } else {
    for (const key of Object.keys(obj)) {
      const found = findLatLngInObject(obj[key], depth + 1);
      if (found) return found;
    }
  }
  return null;
}

function extractAirbnbCoordsFromScripts(): { lat: number; lng: number } | null {
  const deferredScripts = document.querySelectorAll(
    'script[id^="data-deferred-state"], script[id^="data-state"], script[type="application/json"]'
  );
  for (const script of deferredScripts) {
    const raw = script.textContent;
    if (!raw || (!raw.includes('"lat"') && !raw.includes('"latitude"'))) continue;
    try {
      const parsed = JSON.parse(raw);
      const found = findLatLngInObject(parsed);
      if (found) return found;
    } catch {
      // Fallback regex sobre el bloque JSON
      const match = raw.match(/"lat":\s*([-\d.]+)\s*,\s*"lng":\s*([-\d.]+)/);
      if (match) {
        const lat = parseFloat(match[1]);
        const lng = parseFloat(match[2]);
        if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
      }
    }
  }

  // Fallback desde enlace a Google Maps si el mapa de Airbnb ya montó
  const gmapLink = document.querySelector('a[href*="maps.google.com"][href*="ll="]') as HTMLAnchorElement | null;
  if (gmapLink?.href) {
    const llMatch = gmapLink.href.match(/[?&]ll=([-\d.]+),([-\d.]+)/);
    if (llMatch) {
      return { lat: parseFloat(llMatch[1]), lng: parseFloat(llMatch[2]) };
    }
  }

  return null;
}

export function extractStayFromDOM(): StayData | null {
  const url = window.location.href;
  const isBooking = url.includes('booking.com');
  const isAirbnb = url.includes('airbnb.');

  if (!isBooking && !isAirbnb) return null;

  // 1. Intentar leer JSON-LD estándar
  const scripts = document.querySelectorAll('script[type="application/ld+json"]');
  for (const script of scripts) {
    try {
      const data = JSON.parse(script.textContent || '{}');
      const items = Array.isArray(data) ? data : [data];
      for (const item of items) {
        if (item?.geo?.latitude != null && item?.geo?.longitude != null) {
          const lat = parseFloat(item.geo.latitude);
          const lng = parseFloat(item.geo.longitude);
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            return {
              url,
              platform: isBooking ? 'booking' : 'airbnb',
              name: item.name || document.title.split('|')[0].split('-')[0].trim(),
              lat,
              lng,
              priceText: isBooking ? extractBookingPrice() : extractAirbnbPrice(),
            };
          }
        }
      }
    } catch {
      // Ignorar bloques JSON malformados
    }
  }

  // 2. Fallbacks para Booking
  if (isBooking) {
    const mapEl = document.querySelector('[data-atlas-latlng]');
    const latlng = mapEl?.getAttribute('data-atlas-latlng');
    if (latlng) {
      const [lat, lng] = latlng.split(',').map(Number);
      const titleEl = document.querySelector('h2.pp-header__title, #hp_hotel_name h2, h2[data-testid="title"]');
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        return {
          url,
          platform: 'booking',
          name: titleEl?.textContent?.trim() || document.title.split(',')[0].trim() || 'Alojamiento en Booking',
          lat,
          lng,
          priceText: extractBookingPrice(),
        };
      }
    }

    // Booking a veces no publica "geo" en el JSON-LD: las coordenadas vienen en la URL
    // del mapa estático ("hasMap") o en variables inline del tipo b_map_center_latitude.
    const html = document.documentElement.innerHTML;
    const mapMatch =
      html.match(/[?&;]center=(-?\d{1,2}\.\d+)(?:,|%2C)(-?\d{1,3}\.\d+)/i) ||
      html.match(/b_map_center_latitude\s*[=:]\s*"?(-?\d{1,2}\.\d+)[\s\S]{0,200}?b_map_center_longitude\s*[=:]\s*"?(-?\d{1,3}\.\d+)/);
    if (mapMatch) {
      const lat = parseFloat(mapMatch[1]);
      const lng = parseFloat(mapMatch[2]);
      if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        const titleEl = document.querySelector('h2.pp-header__title, #hp_hotel_name h2, h2[data-testid="title"]');
        return {
          url,
          platform: 'booking',
          name: titleEl?.textContent?.trim() || document.title.split(',')[0].trim() || 'Alojamiento en Booking',
          lat,
          lng,
          priceText: extractBookingPrice(),
        };
      }
    }
  }

  // 3. Fallbacks para Airbnb (/rooms/*)
  if (isAirbnb) {
    const coords = extractAirbnbCoordsFromScripts();
    if (coords) {
      const h1 = document.querySelector('h1');
      return {
        url,
        platform: 'airbnb',
        name: h1?.textContent?.trim() || document.title.split(' - ')[0].trim() || 'Alojamiento en Airbnb',
        lat: coords.lat,
        lng: coords.lng,
        priceText: extractAirbnbPrice(),
      };
    }
  }

  return null;
}
