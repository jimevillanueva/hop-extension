export interface OverpassElement {
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: Record<string, string>;
}

export interface OverpassResponse {
  ok: boolean;
  elements: OverpassElement[];
}

const PRIMARY_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

const SECONDARY_ENDPOINTS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

async function queryOne(endpoint: string, query: string, timeoutMs: number): Promise<OverpassElement[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        Accept: 'application/json',
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (!Array.isArray(json?.elements)) throw new Error('Invalid JSON');
    return json.elements as OverpassElement[];
  } finally {
    clearTimeout(timer);
  }
}

function raceFirstSuccess<T>(promises: Promise<T>[]): Promise<T> {
  return new Promise((resolve, reject) => {
    let failures = 0;
    if (promises.length === 0) {
      reject(new Error('No promises'));
      return;
    }
    for (const p of promises) {
      p.then(resolve).catch(() => {
        failures++;
        if (failures >= promises.length) reject(new Error('All endpoints failed'));
      });
    }
  });
}

export async function directFetchOverpass(query: string): Promise<OverpassResponse> {
  try {
    const elements = await raceFirstSuccess(PRIMARY_ENDPOINTS.map((ep) => queryOne(ep, query, 8000)));
    return { ok: true, elements };
  } catch {
    try {
      const elements = await raceFirstSuccess(SECONDARY_ENDPOINTS.map((ep) => queryOne(ep, query, 8000)));
      return { ok: true, elements };
    } catch {
      return { ok: false, elements: [] };
    }
  }
}

export async function queryOverpass(query: string): Promise<OverpassResponse> {
  if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
    try {
      const bgRes = await new Promise<OverpassResponse | undefined>((resolve) => {
        chrome.runtime.sendMessage({ type: 'HOP_OVERPASS_QUERY', query }, (response) => {
          if (chrome.runtime.lastError) {
            resolve(undefined);
            return;
          }
          resolve(response as OverpassResponse | undefined);
        });
      });
      // Solo aceptar la respuesta del background si efectivamente trajo ok: true
      if (bgRes && bgRes.ok === true) {
        return bgRes;
      }
    } catch {
      // Fallback directo si el service worker falló o no respondió
    }
  }

  return directFetchOverpass(query);
}
