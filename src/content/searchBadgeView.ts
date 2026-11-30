import type { SearchBadgeInfo } from '../lib/locationVerdict';
import { HOP_TAGLINE, VERDICT_TONE } from '../lib/theme';

/**
 * Vista del badge de Hop en las tarjetas de resultados de Booking/Airbnb.
 * Cada badge vive en su propio Shadow DOM para que el CSS del sitio no lo deforme
 * (y el nuestro no se filtre a la página).
 */

const ICONS = {
  logo: `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><rect width="16" height="16" rx="4.5" fill="#1A2233"/><path d="M4 10.8a4 4 0 0 1 8 0" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/><circle cx="4" cy="10.8" r="1.35" fill="#fff"/><circle cx="12" cy="10.8" r="1.35" fill="#fff"/></svg>`,
  metro: `<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M9 21l1.5-4M15 21l-1.5-4"/><path d="M9 14h.01M15 14h.01"/>`,
  bus: `<rect x="4" y="4" width="16" height="13" rx="2.5"/><path d="M4 11h16M8 17v2.5M16 17v2.5"/><path d="M8 14h.01M16 14h.01"/>`,
  taxi: `<path d="M5 11l1.5-4.5A2 2 0 0 1 8.4 5h7.2a2 2 0 0 1 1.9 1.5L19 11"/><rect x="3" y="11" width="18" height="6" rx="2"/><path d="M7 17v2M17 17v2M10 5V3h4v2"/>`,
  plane: `<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>`,
  luggage: `<rect x="6" y="7" width="12" height="13" rx="2"/><path d="M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7M10 11v5M14 11v5M9 20v1.5M15 20v1.5"/>`,
  walk: `<circle cx="13" cy="4.5" r="1.5"/><path d="M9.5 21l2-6-2.5-2.5 1-5 3 2.5 3 1M8 9.5l2-2M12.5 15l2.5 6"/>`,
  moon: `<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>`,
  bookmark: `<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>`,
  check: `<path d="M20 6 9 17l-5-5"/>`,
  retry: `<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>`,
};

type IconName = Exclude<keyof typeof ICONS, 'logo'>;

function icon(name: IconName): string {
  return `<svg class="ic" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
}

const STYLES = `
  :host {
    all: initial;
    display: block;
    margin-top: 8px;
    max-width: 460px;
  }
  * { box-sizing: border-box; }
  .hop {
    --tone: #C5CAD3;
    --tone-bg: #F1F3F6;
    --tone-text: #4A5365;
    display: flex;
    align-items: stretch;
    overflow: hidden;
    background: #fff;
    border: 1px solid #E1E5EB;
    border-radius: 10px;
    box-shadow: 0 1px 2px rgba(16, 24, 40, 0.05);
    color: #1A2233;
    font: 400 12px/1.350 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    cursor: default;
    text-align: left;
  }
  .rail { flex: none; width: 4px; background: var(--tone); }
  .body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 7px 8px 8px 9px;
  }
  .top { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex: none;
    font-weight: 700;
    font-size: 12px;
    letter-spacing: 0.010em;
  }
  .brand svg { display: block; }
  .verdict {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 8px 2px 7px;
    border-radius: 999px;
    background: var(--tone-bg);
    color: var(--tone-text);
    font-weight: 700;
    font-size: 11.5px;
    white-space: nowrap;
  }
  .verdict::before {
    content: "";
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--tone);
  }
  .status { color: #4A5365; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .spacer { flex: 1; }
  .btn {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 8px;
    border: 1px solid #D5DAE2;
    border-radius: 6px;
    background: #fff;
    color: #1A2233;
    font-family: inherit;
    font-size: 11.5px;
    font-weight: 600;
    line-height: 1.3;
    cursor: pointer;
    transition: background 0.120s, border-color 0.120s;
  }
  .btn:hover { background: #F4F6F9; border-color: #B9C0CC; }
  .btn:focus-visible { outline: 2px solid #1A2233; outline-offset: 1px; }
  .btn.done { background: #E8F7EE; border-color: #BFE6CE; color: #0B6B36; cursor: default; }
  .facts { display: flex; flex-wrap: wrap; gap: 3px 12px; color: #4A5365; font-size: 11.5px; }
  .fact { display: inline-flex; align-items: center; gap: 4px; min-width: 0; max-width: 100%; }
  .fact span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fact b { color: #1A2233; font-weight: 600; }
  .fact .fixed { flex: none; overflow: visible; }
  .fact.warn { color: #8A5A00; }
  .fact.bad { color: #A12127; }
  .ic { flex: none; display: block; opacity: 0.850; }
  .spinner {
    flex: none;
    width: 11px;
    height: 11px;
    border: 1.5px solid #D5DAE2;
    border-top-color: #1A2233;
    border-radius: 50%;
    animation: hop-spin 0.8s linear infinite;
  }
  @keyframes hop-spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .spinner { animation-duration: 2.4s; } }
`;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function createShell(extraHostClass?: string): { host: HTMLElement; root: HTMLElement; top: HTMLElement; body: HTMLElement } {
  const host = el('div', `hop-result-badge${extraHostClass ? ` ${extraHostClass}` : ''}`);
  // Las tarjetas del sitio suelen ser un link entero: que un clic en el badge no navegue.
  host.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });

  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = STYLES;
  shadow.appendChild(style);

  const root = el('div', 'hop');
  root.appendChild(el('div', 'rail'));
  const body = el('div', 'body');
  const top = el('div', 'top');

  const brand = el('span', 'brand');
  brand.innerHTML = ICONS.logo;
  brand.appendChild(el('span', undefined, 'Hop'));
  brand.title = HOP_TAGLINE;
  top.appendChild(brand);

  body.appendChild(top);
  root.appendChild(body);
  shadow.appendChild(root);
  return { host, root, top, body };
}

function fact(iconName: IconName, tone?: 'warn' | 'bad'): { node: HTMLElement; text: HTMLElement } {
  const node = el('span', `fact${tone ? ` ${tone}` : ''}`);
  node.innerHTML = icon(iconName);
  const text = el('span');
  node.appendChild(text);
  return { node, text };
}

export function createLoadingBadge(): HTMLElement {
  const { host, top } = createShell('hop-loading-badge');
  top.appendChild(el('span', 'spinner'));
  top.appendChild(el('span', 'status', 'Buscando metro y bus cerca…'));
  return host;
}

export function createRetryBadge(onRetry: () => void): HTMLElement {
  const { host, top } = createShell();
  top.appendChild(el('span', 'status', 'No pudimos consultar las paradas'));
  top.appendChild(el('span', 'spacer'));
  const btn = el('button', 'btn');
  btn.type = 'button';
  btn.innerHTML = icon('retry');
  btn.appendChild(el('span', undefined, 'Reintentar'));
  btn.addEventListener('click', () => onRetry());
  top.appendChild(btn);
  return host;
}

const STOP_LABEL: Record<SearchBadgeInfo['stop']['kind'], string> = {
  metro: 'Metro',
  train: 'Tren',
  tram: 'Tranvía',
  bus: 'Bus',
  none: '',
};

const HUB_LABEL: Record<NonNullable<SearchBadgeInfo['route']>['hubType'], string> = {
  airport: 'Desde el aeropuerto',
  train_station: 'Desde la estación',
  bus_terminal: 'Desde la terminal',
};

const LUGGAGE_LABEL = {
  with: { green: 'Cómodo con valija', yellow: 'Incómodo con valija', red: 'Difícil con valija' },
  without: { green: 'Caminata corta', yellow: 'Caminata larga', red: 'Caminata muy larga' },
} as const;

export type SaveOutcome = 'saved' | 'already';

export function createResultBadge(
  info: SearchBadgeInfo,
  onSave: () => Promise<SaveOutcome>
): HTMLElement {
  const { host, root, top, body } = createShell();
  const tone = VERDICT_TONE[info.level];
  root.style.setProperty('--tone', tone.dot);
  root.style.setProperty('--tone-bg', tone.bg);
  root.style.setProperty('--tone-text', tone.text);

  const verdict = el('span', 'verdict', info.headline);
  verdict.title = HOP_TAGLINE;
  top.appendChild(verdict);
  top.appendChild(el('span', 'spacer'));

  const saveBtn = el('button', 'btn');
  saveBtn.type = 'button';
  saveBtn.title = 'Guardar en tu lista para comparar alojamientos';
  saveBtn.innerHTML = icon('bookmark');
  const saveLabel = el('span', undefined, 'Guardar');
  saveBtn.appendChild(saveLabel);
  saveBtn.addEventListener('click', () => {
    if (saveBtn.classList.contains('done')) return;
    onSave()
      .then((outcome) => {
        saveBtn.classList.add('done');
        saveBtn.innerHTML = icon('check');
        saveBtn.appendChild(el('span', undefined, outcome === 'saved' ? 'Guardado' : 'Ya guardado'));
      })
      .catch(() => {
        saveLabel.textContent = 'Reintentar';
      });
  });
  top.appendChild(saveBtn);

  const facts = el('div', 'facts');

  // 1. Parada más cercana
  if (info.stop.kind === 'none') {
    const f = fact('walk', 'bad');
    f.text.textContent = 'Sin metro ni bus a poca distancia';
    facts.appendChild(f.node);
  } else {
    const f = fact(info.stop.kind === 'bus' ? 'bus' : 'metro');
    // El nombre se recorta si no entra; los minutos a pie quedan siempre visibles.
    f.text.appendChild(el('b', undefined, `${STOP_LABEL[info.stop.kind]} ${info.stop.name}`));
    f.node.appendChild(el('span', 'fixed', `· ${info.stop.walkMinutes} min a pie`));
    f.node.title = `${STOP_LABEL[info.stop.kind]} ${info.stop.name}: ${info.stop.distanceMeters} m caminando`;
    facts.appendChild(f.node);
  }

  // 2. Traslado desde el aeropuerto / terminal elegido
  if (info.route) {
    const f = fact(info.route.mode === 'taxi' ? 'taxi' : 'plane', info.route.isNightFallback ? 'warn' : undefined);
    if (info.route.hubType !== 'airport' && info.route.mode !== 'taxi') {
      f.node.innerHTML = icon(info.route.mode === 'bus' ? 'bus' : 'metro');
      f.node.appendChild(f.text);
    }
    const via = info.route.mode === 'taxi' ? ' en taxi' : '';
    f.text.textContent = `${HUB_LABEL[info.route.hubType]}${via}: ~${info.route.totalMinutes} min · ${info.route.cost}`;
    f.node.title = `${info.route.hubName} → alojamiento: ${info.route.summary}`;
    facts.appendChild(f.node);
  }

  // 3. Practicidad de la caminata (con o sin valija). Sin parada cercana ya lo dice el punto 1.
  if (info.stop.kind !== 'none') {
    const tone3 = info.luggageScore === 'red' ? 'bad' : info.luggageScore === 'yellow' ? 'warn' : undefined;
    const f = fact(info.withLuggage ? 'luggage' : 'walk', tone3);
    f.text.textContent = LUGGAGE_LABEL[info.withLuggage ? 'with' : 'without'][info.luggageScore];
    f.node.title = info.luggageNote;
    facts.appendChild(f.node);
  }

  // 4. Aviso de horario
  if (info.nightAlert) {
    const f = fact('moon', 'warn');
    f.text.textContent = 'Sin transporte en tu horario';
    f.node.title = info.scheduleNote || 'El transporte público está cerrado a tu hora de llegada o salida.';
    facts.appendChild(f.node);
  }

  body.appendChild(facts);
  return host;
}
