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
    // Overpass responde HTTP 200 con "remark" cuando la consulta se cortó por timeout/memoria:
    // el resultado viene vacío o incompleto y no hay que tomarlo como "no hay paradas".
    if (typeof json.remark === 'string' && /error|timed out/i.test(json.remark)) {
      throw new Error(`Overpass remark: ${json.remark.slice(0, 120)}`);
    }
    return json.elements as OverpassElement[];
  } finally {
    clearTimeout(timer);
  }
}

/** Margen que se le da a los servidores principales antes de sumar los secundarios a la carrera. */
const HEDGE_DELAY_MS = 2500;

/**
 * Consulta los servidores Overpass en carrera: arranca con los principales y, si a los
 * HEDGE_DELAY_MS ninguno respondió (o ya fallaron todos), suma los secundarios.
 * Gana la primera respuesta válida, así un servidor caído o saturado no frena al resto.
 */
export function directFetchOverpass(query: string, timeoutMs = 12000): Promise<OverpassResponse> {
  return new Promise((resolve) => {
    const total = PRIMARY_ENDPOINTS.length + SECONDARY_ENDPOINTS.length;
    let failures = 0;
    let primaryFailures = 0;
    let settled = false;
    let secondaryStarted = false;

    const launch = (endpoint: string, isPrimary: boolean) => {
      queryOne(endpoint, query, timeoutMs)
        .then((elements) => {
          if (settled) return;
          settled = true;
          clearTimeout(hedgeTimer);
          resolve({ ok: true, elements });
        })
        .catch((err) => {
          console.warn(`[Hop Overpass] ${endpoint} falló:`, err);
          failures++;
          if (isPrimary && ++primaryFailures >= PRIMARY_ENDPOINTS.length) startSecondary();
          if (!settled && failures >= total) {
            settled = true;
            resolve({ ok: false, elements: [] });
          }
        });
    };

    const startSecondary = () => {
      if (secondaryStarted || settled) return;
      secondaryStarted = true;
      clearTimeout(hedgeTimer);
      SECONDARY_ENDPOINTS.forEach((ep) => launch(ep, false));
    };

    const hedgeTimer = setTimeout(startSecondary, HEDGE_DELAY_MS);
    PRIMARY_ENDPOINTS.forEach((ep) => launch(ep, true));
  });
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
      // Si el background respondió (aunque sea con error) ya probó todos los servidores:
      // no repetir la misma ronda desde la página. El fallback directo es solo si no contestó.
      if (bgRes && typeof bgRes.ok === 'boolean') {
        return bgRes;
      }
    } catch {
      // Fallback directo si el service worker falló o no respondió
    }
  }

  return directFetchOverpass(query);
}
