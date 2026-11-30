import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Backpack,
  Bus,
  CalendarDays,
  Car,
  ChevronDown,
  Download,
  ExternalLink,
  Footprints,
  Lightbulb,
  Luggage,
  MapPin,
  Moon,
  Mountain,
  Ticket,
  TrainFront,
  TramFront,
  Trash2,
} from 'lucide-react';
import { buildBookingSearchUrl, wrapWithAffiliate } from '../lib/affiliate';
import { HopLogo } from '../lib/HopLogo';
import { formatMinutes, VERDICT_STYLE } from '../lib/locationVerdict';
import { CITIES, loadTripPreferences, saveTripPreferences } from '../lib/tripPreferences';
import { RoutePlan, SavedStay, TripPreferences } from '../types';

const TIME_SLOTS = Array.from({ length: 48 }, (_, i) => i * 30);

const LUGGAGE_TEXT: Record<'green' | 'yellow' | 'red', string> = {
  green: 'Cómodo con valija',
  yellow: 'Incómodo con valija',
  red: 'Difícil con valija',
};

const LUGGAGE_CLASS: Record<'green' | 'yellow' | 'red', string> = { green: '', yellow: 'warn', red: 'bad' };

const STOP_LABEL: Record<string, string> = { metro: 'Metro', train: 'Tren', tram: 'Tranvía', bus: 'Bus' };

const verdictRank: Record<'easy' | 'ok' | 'hard', number> = {
  easy: 0,
  ok: 1,
  hard: 2,
};

/** Cuántas zonas recomendadas se muestran antes de "Ver todas". */
const ZONES_PREVIEW = 3;

const ICON = { size: 14, strokeWidth: 1.8 } as const;

function StopIcon({ kind }: { kind?: string }) {
  if (kind === 'bus') return <Bus {...ICON} />;
  if (kind === 'tram') return <TramFront {...ICON} />;
  if (kind === 'none') return <Footprints {...ICON} />;
  return <TrainFront {...ICON} />;
}

function RouteIcon({ mode }: { mode: RoutePlan['mode'] }) {
  if (mode === 'bus') return <Bus {...ICON} />;
  if (mode === 'taxi') return <Car {...ICON} />;
  return <TrainFront {...ICON} />;
}

const POPUP_CSS = `
  * { box-sizing: border-box; }
  .pop {
    --ink: #1A2233; --soft: #4A5365; --muted: #6B7485; --line: #E1E5EB; --line-strong: #D5DAE2; --alt: #F6F7F9;
    --good: #12A150; --good-bg: #E8F7EE; --good-text: #0B6B36;
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; font-size: 13px; line-height: 1.4;
    color: var(--ink); background: #fff; -webkit-font-smoothing: antialiased;
  }
  button, select, input { font-family: inherit; }
  button:focus-visible, a:focus-visible, select:focus-visible, input:focus-visible { outline: 2px solid var(--ink); outline-offset: 1px; }

  .head { display: flex; align-items: center; gap: 9px; padding: 14px 16px 10px; }
  .head h1 { margin: 0; font-size: 16px; line-height: 1.15; }
  .head .tag { color: var(--muted); font-size: 12px; }
  .tabs { display: flex; gap: 18px; padding: 0 16px; border-bottom: 1px solid var(--line); }
  .tab {
    display: inline-flex; align-items: center; gap: 6px; padding: 8px 0 9px; margin-bottom: -1px; border: none;
    border-bottom: 2px solid transparent; background: transparent; color: var(--muted); font-size: 13px; font-weight: 600; cursor: pointer;
  }
  .tab:hover { color: var(--ink); }
  .tab.on { color: var(--ink); border-bottom-color: var(--ink); }
  .tab .count { padding: 0 6px; border-radius: 999px; background: var(--alt); color: var(--soft); font-size: 11px; }
  .tab.on .count { background: var(--good-bg); color: var(--good-text); }

  .panel { padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 16px; }
  .sec-head { display: flex; align-items: center; gap: 9px; margin-bottom: 9px; }
  .tile { flex: none; width: 28px; height: 28px; border-radius: 8px; display: flex; align-items: center; justify-content: center; background: var(--alt); color: var(--soft); }
  .tile.good { background: var(--good-bg); color: var(--good-text); }
  .tile.warn { background: #FFF6DB; color: #7A5200; }
  .sec-title { font-weight: 700; font-size: 14px; line-height: 1.2; }
  .sec-sub { color: var(--muted); font-size: 12px; }

  .form { display: flex; flex-direction: column; gap: 9px; }
  .form label { display: block; flex: 1; min-width: 0; }
  .lbl { display: block; margin-bottom: 3px; color: var(--soft); font-size: 12px; font-weight: 600; }
  .form select, .form input {
    width: 100%; height: 32px; padding: 0 8px; border: 1px solid var(--line-strong); border-radius: 8px; background: #fff;
    color: var(--ink); font-size: 13px;
  }
  .form select:hover, .form input:hover { border-color: #B9C0CC; }
  .row { display: flex; gap: 8px; }
  .seg { display: flex; padding: 2px; border-radius: 8px; background: #E9ECF1; }
  .seg button {
    flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 5px; height: 28px; border: none;
    border-radius: 6px; background: transparent; color: var(--soft); font-size: 12.5px; font-weight: 600; cursor: pointer;
  }
  .seg button.on { background: #fff; color: var(--ink); box-shadow: 0 1px 2px rgba(16, 24, 40, 0.12); }

  .divider { height: 1px; background: var(--line); margin: 0 -16px; }

  .zones { display: flex; flex-direction: column; gap: 6px; }
  .zone {
    display: flex; align-items: center; gap: 10px; padding: 9px 10px; border: 1px solid var(--line); border-radius: 10px;
    color: inherit; text-decoration: none; transition: border-color 0.12s, background 0.12s;
  }
  .zone:hover { border-color: var(--good); background: #F7FCF9; }
  .zone .pin { flex: none; color: var(--good); }
  .zone .ztxt { flex: 1; min-width: 0; }
  .zone .zname { font-weight: 600; }
  .zone .zwhy { color: var(--muted); font-size: 12px; }
  .zone .go { flex: none; color: var(--muted); }
  .zone:hover .go { color: var(--good-text); }

  .ghost {
    display: inline-flex; align-items: center; gap: 5px; padding: 0; border: none; background: transparent; color: var(--soft);
    font-size: 12.5px; font-weight: 600; cursor: pointer;
  }
  .ghost:hover { color: var(--ink); }
  .ghost .chev { transition: transform 0.15s; }
  .ghost.open .chev { transform: rotate(180deg); }
  .inline-actions { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 9px; }
  .dates { margin-top: 8px; }

  .tips { display: flex; flex-direction: column; gap: 8px; margin-top: 9px; padding: 10px; border-radius: 10px; background: #FFFBEF; }
  .tip { display: flex; gap: 8px; font-size: 12px; color: #5C4300; }
  .tip svg { flex: none; margin-top: 2px; }
  .tip b { display: block; color: #3F2E00; }

  .toolbar { display: flex; align-items: center; gap: 8px; }
  .toolbar select { flex: 1; min-width: 0; height: 30px; padding: 0 8px; border: 1px solid var(--line-strong); border-radius: 8px; background: #fff; color: var(--ink); font-size: 12.5px; }
  .btn {
    flex: none; display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 10px; border: 1px solid var(--line-strong);
    border-radius: 8px; background: #fff; color: var(--ink); font-size: 12.5px; font-weight: 600; text-decoration: none; cursor: pointer;
  }
  .btn:hover { background: var(--alt); }
  .btn.dark { border-color: var(--ink); background: var(--ink); color: #fff; }
  .btn.dark:hover { background: #2A3348; }
  .btn.sm { height: 26px; padding: 0 8px; font-size: 12px; border-radius: 6px; }

  .stays { display: flex; flex-direction: column; gap: 8px; }
  .stay { display: flex; overflow: hidden; border: 1px solid var(--line); border-radius: 10px; }
  .stay .rail { flex: none; width: 4px; background: var(--tone); }
  .stay .sbody { flex: 1; min-width: 0; padding: 9px 10px 10px; display: flex; flex-direction: column; gap: 6px; }
  .stay .stop { display: flex; align-items: flex-start; gap: 8px; }
  .stay .sname { flex: 1; min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .stay .price { flex: none; font-weight: 600; font-size: 12.5px; white-space: nowrap; }
  .verdict {
    align-self: flex-start; display: inline-flex; align-items: center; gap: 5px; padding: 1px 8px 1px 7px; border-radius: 999px;
    background: var(--tone-bg); color: var(--tone-text); font-size: 11.5px; font-weight: 700;
  }
  .verdict::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: var(--tone); }
  .facts { display: flex; flex-direction: column; gap: 2px; color: var(--soft); font-size: 12px; }
  .fact { display: flex; align-items: center; gap: 6px; min-width: 0; }
  .fact svg { flex: none; opacity: 0.85; }
  .fact span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fact b { color: var(--ink); font-weight: 600; }
  .fact.warn { color: #7A5200; }
  .fact.bad { color: #A12127; }
  .sactions { display: flex; align-items: center; gap: 6px; margin-top: 2px; }
  .icon-btn { margin-left: auto; display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 26px; border: none; border-radius: 6px; background: transparent; color: var(--muted); cursor: pointer; }
  .icon-btn:hover { background: #FDECEC; color: #A12127; }

  .empty { padding: 26px 12px; text-align: center; color: var(--muted); }
  .empty .tile { margin: 0 auto 10px; width: 40px; height: 40px; border-radius: 12px; }
  .empty b { display: block; margin-bottom: 3px; color: var(--ink); font-size: 14px; }
`;

export const PopupApp: React.FC = () => {
  const [tab, setTab] = useState<'search' | 'compare'>('search');
  const [prefs, setPrefs] = useState<TripPreferences>({
    cityId: CITIES[0].id,
    hubId: CITIES[0].hubs[0].id,
    arrivalMinutes: 14 * 60,
    departureMinutes: 11 * 60,
    withLuggage: true,
  });
  const [checkin, setCheckin] = useState<string>('');
  const [checkout, setCheckout] = useState<string>('');
  const [savedStays, setSavedStays] = useState<SavedStay[]>([]);
  const [sortBy, setSortBy] = useState<'recent' | 'verdict' | 'walk'>('verdict');
  const [showDates, setShowDates] = useState<boolean>(false);
  const [showAllZones, setShowAllZones] = useState<boolean>(false);
  const [showTips, setShowTips] = useState<boolean>(false);

  const selectedCity = CITIES.find((c) => c.id === prefs.cityId) || CITIES[0];
  const selectedHub =
    selectedCity.hubs.find((h) => h.id === prefs.hubId) || selectedCity.hubs[0];

  useEffect(() => {
    loadTripPreferences().then((loaded) => {
      const city = CITIES.find((c) => c.id === loaded.cityId) || CITIES[0];
      const hub = city.hubs.find((h) => h.id === loaded.hubId) || city.hubs[0];
      setPrefs({
        ...loaded,
        cityId: city.id,
        hubId: hub?.id,
      });
    });

    chrome.storage.local.get(['savedStays'], (res) => {
      setSavedStays((res.savedStays as SavedStay[] | undefined) || []);
    });
  }, []);

  const updatePrefs = (patch: Partial<TripPreferences>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveTripPreferences(patch);
  };

  const handleCityChange = (cityId: string) => {
    const nextCity = CITIES.find((c) => c.id === cityId) || CITIES[0];
    updatePrefs({
      cityId: nextCity.id,
      hubId: nextCity.hubs[0]?.id,
    });
  };

  const removeStay = (id: string) => {
    const updated = savedStays.filter((s) => s.id !== id);
    chrome.storage.local.set({ savedStays: updated }, () => setSavedStays(updated));
  };

  const sortedStays = [...savedStays].sort((a, b) => {
    if (sortBy === 'verdict') {
      const va = verdictRank[a.analysis.verdict?.level ?? 'ok'];
      const vb = verdictRank[b.analysis.verdict?.level ?? 'ok'];
      if (va !== vb) return va - vb;
      return a.analysis.nearestStation.walkMinutes - b.analysis.nearestStation.walkMinutes;
    }
    if (sortBy === 'walk') {
      return a.analysis.nearestStation.walkMinutes - b.analysis.nearestStation.walkMinutes;
    }
    return b.savedAt - a.savedAt;
  });

  const exportCSV = () => {
    const headers = [
      'Nombre',
      'Precio Alojamiento',
      'Plataforma',
      'Veredicto',
      'Estacion Cercana',
      'Caminata (min)',
      'Valija',
      'Hub Llegada',
      'Ruta Llegada',
      'Tiempo Total (min)',
      'Costo Traslado',
      'Alerta Horario',
      'Link',
    ];
    const rows = sortedStays.map((s) => {
      const nightWarning =
        s.analysis.scheduleStatus &&
        (!s.analysis.scheduleStatus.arrivalOpen || !s.analysis.scheduleStatus.departureOpen)
          ? 'Cerrado en llegada o salida'
          : 'Transporte abierto';
      return [
        `"${s.name.replace(/"/g, '""')}"`,
        `"${s.priceText || 'Consultar'}"`,
        s.platform,
        `"${s.analysis.verdict?.headline || ''}"`,
        `"${s.analysis.nearestStation.name}"`,
        s.analysis.nearestStation.walkMinutes,
        `"${LUGGAGE_TEXT[s.analysis.luggageScore]}"`,
        `"${s.hubName || s.hubId}"`,
        `"${s.analysis.recommendedRoute.summary.replace(/"/g, '""')}"`,
        s.analysis.recommendedRoute.totalMinutes,
        `"${s.analysis.recommendedRoute.cost}"`,
        `"${nightWarning}"`,
        wrapWithAffiliate(s.url),
      ];
    });

    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'comparativa-alojamientos-hop.csv';
    link.click();
  };

  const zones = selectedCity.recommendedZones;
  const visibleZones = showAllZones ? zones : zones.slice(0, ZONES_PREVIEW);
  const hasTips = Boolean(selectedCity.terrainNote || selectedCity.transitPassTip);

  return (
    <div className="pop">
      <style>{POPUP_CSS}</style>

      <div className="head">
        <HopLogo size={30} />
        <div>
          <h1>Hop</h1>
          <div className="tag">¿Qué tan fácil es llegar a tu alojamiento?</div>
        </div>
      </div>

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'search'} className={`tab${tab === 'search' ? ' on' : ''}`} onClick={() => setTab('search')}>
          Mi viaje
        </button>
        <button role="tab" aria-selected={tab === 'compare'} className={`tab${tab === 'compare' ? ' on' : ''}`} onClick={() => setTab('compare')}>
          Guardados <span className="count">{savedStays.length}</span>
        </button>
      </div>

      {tab === 'search' ? (
        <div className="panel">
          {/* 1. Datos del viaje */}
          <section>
            <div className="sec-head">
              <div className="tile">
                <Luggage size={16} strokeWidth={1.8} />
              </div>
              <div>
                <div className="sec-title">Tu llegada</div>
                <div className="sec-sub">Hop evalúa cada alojamiento que veas con estos datos.</div>
              </div>
            </div>

            <div className="form">
              <div className="row">
                <label style={{ flex: 0.75 }}>
                  <span className="lbl">Destino</span>
                  <select value={selectedCity.id} onChange={(e) => handleCityChange(e.target.value)}>
                    {CITIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.country})
                      </option>
                    ))}
                  </select>
                </label>
                {selectedCity.hubs.length > 0 && (
                  <label>
                    <span className="lbl">Llegás desde</span>
                    <select value={selectedHub?.id || ''} onChange={(e) => updatePrefs({ hubId: e.target.value })}>
                      {selectedCity.hubs.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              <div className="row">
                <label>
                  <span className="lbl">Hora de llegada</span>
                  <select value={prefs.arrivalMinutes} onChange={(e) => updatePrefs({ arrivalMinutes: Number(e.target.value) })}>
                    {TIME_SLOTS.map((m) => (
                      <option key={m} value={m}>
                        {formatMinutes(m)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className="lbl">Hora de salida</span>
                  <select value={prefs.departureMinutes} onChange={(e) => updatePrefs({ departureMinutes: Number(e.target.value) })}>
                    {TIME_SLOTS.map((m) => (
                      <option key={m} value={m}>
                        {formatMinutes(m)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="seg" role="group" aria-label="Equipaje">
                <button type="button" className={prefs.withLuggage ? 'on' : ''} onClick={() => updatePrefs({ withLuggage: true })}>
                  <Luggage size={14} /> Con valija
                </button>
                <button type="button" className={!prefs.withLuggage ? 'on' : ''} onClick={() => updatePrefs({ withLuggage: false })}>
                  <Backpack size={14} /> Solo mochila
                </button>
              </div>
            </div>
          </section>

          <div className="divider" />

          {/* 2. Zonas recomendadas */}
          <section>
            <div className="sec-head">
              <div className="tile good">
                <MapPin size={16} strokeWidth={1.8} />
              </div>
              <div>
                <div className="sec-title">Dónde conviene alojarse en {selectedCity.name}</div>
                <div className="sec-sub">Zonas bien conectadas. Tocá una para buscar en Booking.</div>
              </div>
            </div>

            <div className="zones">
              {visibleZones.map((zone) => (
                <a
                  key={zone.name}
                  className="zone"
                  href={buildBookingSearchUrl({
                    cityName: selectedCity.name,
                    lat: zone.lat,
                    lng: zone.lng,
                    checkin,
                    checkout,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MapPin className="pin" size={16} strokeWidth={1.8} />
                  <div className="ztxt">
                    <div className="zname">{zone.name}</div>
                    <div className="zwhy">{zone.reason}</div>
                  </div>
                  <ArrowRight className="go" size={16} />
                </a>
              ))}
            </div>

            <div className="inline-actions">
              <button className={`ghost${showDates ? ' open' : ''}`} onClick={() => setShowDates((v) => !v)} aria-expanded={showDates}>
                <CalendarDays size={14} />
                {checkin && checkout ? 'Fechas elegidas' : 'Agregar fechas'}
                <ChevronDown className="chev" size={14} />
              </button>
              {zones.length > ZONES_PREVIEW && (
                <button className="ghost" onClick={() => setShowAllZones((v) => !v)}>
                  {showAllZones ? 'Ver menos' : `Ver las ${zones.length} zonas`}
                </button>
              )}
            </div>

            {showDates && (
              <div className="form dates">
                <div className="row">
                  <label>
                    <span className="lbl">Check-in</span>
                    <input type="date" value={checkin} onChange={(e) => setCheckin(e.target.value)} />
                  </label>
                  <label>
                    <span className="lbl">Check-out</span>
                    <input type="date" value={checkout} min={checkin || undefined} onChange={(e) => setCheckout(e.target.value)} />
                  </label>
                </div>
              </div>
            )}
          </section>

          {/* 3. Tips de la ciudad (plegado) */}
          {hasTips && (
            <>
              <div className="divider" />
              <section>
                <button
                  className={`ghost${showTips ? ' open' : ''}`}
                  style={{ width: '100%', color: 'var(--ink)', fontSize: '13px' }}
                  onClick={() => setShowTips((v) => !v)}
                  aria-expanded={showTips}
                >
                  <Lightbulb size={15} color="#B37A00" />
                  Tips para moverte en {selectedCity.name}
                  <ChevronDown className="chev" size={15} style={{ marginLeft: 'auto' }} />
                </button>
                {showTips && (
                  <div className="tips">
                    {selectedCity.transitPassTip && (
                      <div className="tip">
                        <Ticket size={14} />
                        <div>
                          <b>Boleto</b>
                          {selectedCity.transitPassTip}
                        </div>
                      </div>
                    )}
                    {selectedCity.terrainNote && (
                      <div className="tip">
                        <Mountain size={14} />
                        <div>
                          <b>Terreno</b>
                          {selectedCity.terrainNote}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      ) : (
        <div className="panel">
          {savedStays.length === 0 ? (
            <div className="empty">
              <div className="tile good">
                <MapPin size={20} strokeWidth={1.8} />
              </div>
              <b>Todavía no guardaste alojamientos</b>
              Entrá a Booking o Airbnb y tocá "Guardar" en los que te interesen para compararlos acá.
            </div>
          ) : (
            <>
              <div className="toolbar">
                <select value={sortBy} onChange={(e) => setSortBy(e.target.value as 'recent' | 'verdict' | 'walk')} aria-label="Ordenar">
                  <option value="verdict">Mejor conectados primero</option>
                  <option value="walk">Menor caminata primero</option>
                  <option value="recent">Más recientes primero</option>
                </select>
                <button className="btn" onClick={exportCSV} title="Descargar la comparativa como planilla CSV">
                  <Download size={14} /> CSV
                </button>
              </div>

              <div className="stays">
                {sortedStays.map((s) => {
                  const vStyle = VERDICT_STYLE[s.analysis.verdict?.level ?? 'ok'];
                  const station = s.analysis.nearestStation;
                  const route = s.analysis.recommendedRoute;
                  const nightAlert = Boolean(
                    s.analysis.scheduleStatus &&
                      (!s.analysis.scheduleStatus.arrivalOpen || !s.analysis.scheduleStatus.departureOpen)
                  );
                  const toneVars = {
                    '--tone': vStyle.dot,
                    '--tone-bg': vStyle.bg,
                    '--tone-text': vStyle.text,
                  } as React.CSSProperties;
                  return (
                    <div key={s.id} className="stay" style={toneVars}>
                      <div className="rail" />
                      <div className="sbody">
                        <div className="stop">
                          <span className="sname" title={s.name}>
                            {s.name}
                          </span>
                          {s.priceText && s.priceText !== 'Consultar' && <span className="price">{s.priceText}</span>}
                        </div>
                        <span className="verdict">{vStyle.headline}</span>

                        <div className="facts">
                          <div className={`fact${station.kind === 'none' ? ' bad' : ''}`}>
                            <StopIcon kind={station.kind} />
                            {station.kind === 'none' ? (
                              <span>Sin metro ni bus a poca distancia</span>
                            ) : (
                              <span>
                                <b>
                                  {STOP_LABEL[station.kind ?? 'metro']} {station.name}
                                </b>{' '}
                                · {station.walkMinutes} min a pie
                              </span>
                            )}
                          </div>
                          {s.hubName && (
                            <div className={`fact${route.isNightFallback ? ' warn' : ''}`} title={route.summary}>
                              <RouteIcon mode={route.mode} />
                              <span>
                                Desde {s.hubName}: ~{route.totalMinutes} min · {route.cost}
                              </span>
                            </div>
                          )}
                          {station.kind !== 'none' && (
                            <div className={`fact ${LUGGAGE_CLASS[s.analysis.luggageScore]}`} title={s.analysis.luggageNote}>
                              <Luggage {...ICON} />
                              <span>{LUGGAGE_TEXT[s.analysis.luggageScore]}</span>
                            </div>
                          )}
                          {nightAlert && (
                            <div className="fact warn">
                              <Moon {...ICON} />
                              <span>Sin transporte en tu horario</span>
                            </div>
                          )}
                        </div>

                        <div className="sactions">
                          <a className="btn dark sm" href={wrapWithAffiliate(s.url)} target="_blank" rel="noopener noreferrer">
                            Ver alojamiento
                          </a>
                          {s.analysis.googleMapsTransitUrl && (
                            <a className="btn sm" href={s.analysis.googleMapsTransitUrl} target="_blank" rel="noopener noreferrer">
                              Ruta <ExternalLink size={12} />
                            </a>
                          )}
                          <button className="icon-btn" onClick={() => removeStay(s.id)} title="Quitar de guardados" aria-label="Quitar de guardados">
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
