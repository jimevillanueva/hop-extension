import { directFetchOverpass, OverpassElement } from '../lib/overpassClient';

const memoryCache = new Map<string, { ts: number; elements: OverpassElement[] }>();
const inFlight = new Map<string, Promise<{ ok: boolean; elements: OverpassElement[] }>>();
const CACHE_TTL_MS = 15 * 60 * 1000;

async function fetchOverpassFromBackground(query: string): Promise<{ ok: boolean; elements: OverpassElement[] }> {
  const cached = memoryCache.get(query);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return { ok: true, elements: cached.elements };
  }

  const existing = inFlight.get(query);
  if (existing) return existing;

  const task = directFetchOverpass(query).then((result) => {
    if (result.ok) memoryCache.set(query, { ts: Date.now(), elements: result.elements });
    return result;
  });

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
