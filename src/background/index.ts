export interface OverpassElement {
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: Record<string, string>;
}

const PRIMARY_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

const SECONDARY_ENDPOINTS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

const memoryCache = new Map<string, { ts: number; elements: OverpassElement[] }>();
const inFlight = new Map<string, Promise<{ ok: boolean; elements: OverpassElement[] }>>();
const CACHE_TTL_MS = 15 * 60 * 1000;

async function queryEndpoint(endpoint: string, query: string, timeoutMs: number): Promise<OverpassElement[]> {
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
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.warn(`[Hop Overpass] ${endpoint} -> HTTP ${res.status}`, errText.slice(0, 150));
      throw new Error(`HTTP ${res.status}`);
    }
    const json = await res.json();
    if (!Array.isArray(json?.elements)) {
      console.warn(`[Hop Overpass] ${endpoint} -> Invalid JSON`, json);
      throw new Error('Invalid Overpass JSON');
    }
    return json.elements as OverpassElement[];
  } catch (err) {
    console.warn(`[Hop Overpass] ${endpoint} failed:`, err);
    throw err;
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

async function raceEndpoints(endpoints: string[], query: string, timeoutMs: number): Promise<OverpassElement[] | null> {
  try {
    return await raceFirstSuccess(endpoints.map((ep) => queryEndpoint(ep, query, timeoutMs)));
  } catch {
    return null;
  }
}

async function fetchOverpassFromBackground(query: string): Promise<{ ok: boolean; elements: OverpassElement[] }> {
  const cached = memoryCache.get(query);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return { ok: true, elements: cached.elements };
  }

  const existing = inFlight.get(query);
  if (existing) return existing;

  const task = (async () => {
    const primary = await raceEndpoints(PRIMARY_ENDPOINTS, query, 12000);
    if (primary) {
      memoryCache.set(query, { ts: Date.now(), elements: primary });
      return { ok: true, elements: primary };
    }

    const secondary = await raceEndpoints(SECONDARY_ENDPOINTS, query, 12000);
    if (secondary) {
      memoryCache.set(query, { ts: Date.now(), elements: secondary });
      return { ok: true, elements: secondary };
    }

    return { ok: false, elements: [] };
  })();

  inFlight.set(query, task);
  try {
    return await task;
  } finally {
    inFlight.delete(query);
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'HOP_OVERPASS_QUERY' && typeof message.query === 'string') {
    fetchOverpassFromBackground(message.query)
      .then((result) => sendResponse(result))
      .catch(() => sendResponse({ ok: false, elements: [] }));
    return true;
  }
  return false;
});
