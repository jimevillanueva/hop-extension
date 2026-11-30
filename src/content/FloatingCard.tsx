import React, { useEffect, useState } from 'react';
import {
  Backpack,
  Bookmark,
  Bus,
  Car,
  Check,
  ChevronDown,
  Clock,
  ExternalLink,
  Footprints,
  Luggage,
  Minus,
  Moon,
  RefreshCw,
  SlidersHorizontal,
  TrainFront,
  TramFront,
} from 'lucide-react';
import { buildBookingSearchUrl } from '../lib/affiliate';
import { HopLogo } from '../lib/HopLogo';
import { formatMinutes, VERDICT_STYLE } from '../lib/locationVerdict';
import { HOP_TAGLINE } from '../lib/theme';
import { analyzeStayConnectivity } from '../lib/transitEngine';
import {
  detectCityByCoords,
  loadTripPreferences,
  saveTripPreferences,
  subscribeTripPreferences,
} from '../lib/tripPreferences';
import { CityConfig, RoutePlan, SavedStay, StayData, TransitAnalysis, VerdictLevel } from '../types';

interface Props {
  stay: StayData;
}

type Tone = 'good' | 'warn' | 'bad' | 'info';

const LUGGAGE_TEXT = {
  with: { green: 'Cómodo', yellow: 'Incómodo', red: 'Difícil' },
  without: { green: 'Caminata corta', yellow: 'Caminata larga', red: 'Muy larga' },
} as const;

const LUGGAGE_TONE: Record<TransitAnalysis['luggageScore'], Tone> = {
  green: 'good',
  yellow: 'warn',
  red: 'bad',
};

const STOP_LABEL = { metro: 'Metro', train: 'Tren', tram: 'Tranvía', bus: 'Bus' } as const;

/** Factores que ya se muestran arriba como datos principales; el resto va en "Más sobre la zona". */
const PRIMARY_FACTOR_IDS = new Set(['stop', 'hub-route', 'schedule', 'luggage']);

const TIME_SLOTS = Array.from({ length: 48 }, (_, i) => i * 30);

const ICON = { size: 16, strokeWidth: 1.8 } as const;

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

const CARD_CSS = `
  * { box-sizing: border-box; }
  .card, .mini {
    --ink: #1A2233; --soft: #4A5365; --muted: #6B7485; --line: #E1E5EB; --line-strong: #D5DAE2; --alt: #F6F7F9;
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    color: var(--ink);
    -webkit-font-smoothing: antialiased;
  }
  button, select { font-family: inherit; }
  .card {
    width: 344px; max-height: 86vh; display: flex; flex-direction: column;
    background: #fff; border: 1px solid var(--line); border-radius: 14px; overflow: hidden;
    box-shadow: 0 12px 32px rgba(16, 24, 40, 0.18), 0 2px 6px rgba(16, 24, 40, 0.08);
    font-size: 13px; line-height: 1.4;
  }
  .head { display: flex; align-items: center; gap: 8px; padding: 11px 10px 9px 14px; }
  .head .name { font-weight: 700; font-size: 14px; }
  .head .what { color: var(--muted); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 1; }
  .icon-btn {
    flex: none; display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 26px;
    border: none; border-radius: 6px; background: transparent; color: var(--muted); cursor: pointer;
  }
  .icon-btn:hover { background: var(--alt); color: var(--ink); }

  .hero { margin: 0 14px; padding: 10px 12px; border-radius: 10px; background: var(--tone-bg); color: var(--tone-text); }
  .hero .verdict { display: flex; align-items: center; gap: 7px; font-weight: 700; font-size: 16px; line-height: 1.2; }
  .hero .verdict::before { content: ""; width: 9px; height: 9px; border-radius: 50%; background: var(--tone); flex: none; }
  .hero .where { margin-top: 2px; font-size: 12px; opacity: 0.9; }
  .hero.neutral { background: var(--alt); color: var(--soft); }

  .trip { display: flex; align-items: center; gap: 8px; padding: 9px 14px 0; color: var(--soft); font-size: 12px; }
  .trip .sum { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .trip b { color: var(--ink); font-weight: 600; }
  .link-btn {
    flex: none; display: inline-flex; align-items: center; gap: 4px; padding: 3px 7px; border: 1px solid var(--line-strong);
    border-radius: 6px; background: #fff; color: var(--ink); font-size: 11.5px; font-weight: 600; cursor: pointer;
  }
  .link-btn:hover { background: var(--alt); }
  .controls { margin: 8px 14px 0; padding: 10px; border-radius: 10px; background: var(--alt); display: flex; flex-direction: column; gap: 8px; }
  .controls label { display: block; flex: 1; min-width: 0; }
  .controls .lbl { display: block; margin-bottom: 3px; font-size: 11px; font-weight: 600; color: var(--muted); }
  .controls select {
    width: 100%; padding: 5px 6px; border: 1px solid var(--line-strong); border-radius: 6px; background: #fff;
    color: var(--ink); font-size: 12px;
  }
  .controls .row { display: flex; gap: 6px; align-items: flex-end; }
  .seg { display: flex; padding: 2px; border-radius: 7px; background: #E9ECF1; }
  .seg button {
    flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 5px; padding: 4px 6px; border: none;
    border-radius: 5px; background: transparent; color: var(--soft); font-size: 12px; font-weight: 600; cursor: pointer;
  }
  .seg button.on { background: #fff; color: var(--ink); box-shadow: 0 1px 2px rgba(16, 24, 40, 0.12); }

  .scroll { overflow-y: auto; padding: 4px 14px 12px; }
  .loading { padding: 26px 0; text-align: center; color: var(--muted); }

  .facts { display: flex; flex-direction: column; }
  .fact { display: flex; gap: 10px; padding: 10px 0; border-bottom: 1px solid var(--line); }
  .fact:last-child { border-bottom: none; }
  .fact .ico {
    flex: none; width: 30px; height: 30px; border-radius: 8px; display: flex; align-items: center; justify-content: center;
    background: var(--alt); color: var(--soft);
  }
  .fact.good .ico { background: #E8F7EE; color: #0B6B36; }
  .fact.warn .ico { background: #FFF6DB; color: #7A5200; }
  .fact.bad .ico { background: #FDECEC; color: #A12127; }
  .fact .txt { flex: 1; min-width: 0; }
  .fact .line1 { display: flex; align-items: baseline; gap: 8px; }
  .fact .title { flex: 1; min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fact .value { flex: none; font-weight: 600; white-space: nowrap; }
  .fact.good .value { color: #0B6B36; }
  .fact.warn .value { color: #7A5200; }
  .fact.bad .value { color: #A12127; }
  .fact .sub { margin-top: 1px; color: var(--muted); font-size: 12px; }
  .tag { display: inline-block; margin-left: 6px; padding: 0 6px; border-radius: 999px; background: #E8F7EE; color: #0B6B36; font-size: 10.5px; font-weight: 600; vertical-align: 1px; }

  .section { margin-top: 12px; }
  .section-title { margin-bottom: 6px; color: var(--muted); font-size: 11px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; }
  .routes { display: flex; flex-direction: column; gap: 6px; }
  .route { display: flex; gap: 10px; padding: 9px 10px; border: 1px solid var(--line); border-radius: 10px; }
  .route.best { border-color: var(--ink); }
  .route.night { background: #FFFBEF; border-color: #F3DC9A; }
  .route .ricon { flex: none; margin-top: 1px; color: var(--soft); }
  .route .rbody { flex: 1; min-width: 0; }
  .route .rhead { display: flex; align-items: center; gap: 6px; color: var(--muted); font-size: 11.5px; font-weight: 600; }
  .route .pill { flex: none; padding: 0 6px; border-radius: 999px; background: var(--ink); color: #fff; font-size: 10.5px; font-weight: 600; }
  .route .rsum { margin-top: 2px; font-weight: 600; }
  .route .rmeta { margin-top: 2px; color: var(--soft); font-size: 12px; }
  .note { margin-top: 6px; padding: 8px 10px; border-radius: 8px; background: #FFF6DB; color: #7A5200; font-size: 12px; }
  .empty { color: var(--muted); font-size: 12px; }

  .more-btn {
    width: 100%; margin-top: 12px; display: flex; align-items: center; gap: 6px; padding: 8px 0 0; border: none;
    border-top: 1px solid var(--line); background: transparent; color: var(--ink); font-size: 12.5px; font-weight: 600; cursor: pointer; text-align: left;
  }
  .more-btn .chev { margin-left: auto; color: var(--muted); transition: transform 0.15s; }
  .more-btn.open .chev { transform: rotate(180deg); }
  .more { display: flex; flex-direction: column; gap: 9px; margin-top: 9px; }
  .more .item { display: flex; gap: 8px; font-size: 12px; }
  .more .dot { flex: none; width: 7px; height: 7px; margin-top: 5px; border-radius: 50%; background: #B9C0CC; }
  .more .item.good .dot { background: #12A150; }
  .more .item.warn .dot { background: #E0A100; }
  .more .item.bad .dot { background: #E5484D; }
  .more .label { font-weight: 600; }
  .more .text { color: var(--soft); }

  .foot { display: flex; flex-direction: column; gap: 7px; padding: 10px 14px 12px; border-top: 1px solid var(--line); background: #fff; }
  .foot .row { display: flex; gap: 6px; }
  .primary {
    flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 8px 10px; border: 1px solid var(--ink);
    border-radius: 8px; background: var(--ink); color: #fff; font-size: 13px; font-weight: 600; cursor: pointer;
  }
  .primary:hover { background: #2A3348; }
  .primary.done { background: #E8F7EE; border-color: #BFE6CE; color: #0B6B36; }
  .secondary {
    display: inline-flex; align-items: center; justify-content: center; gap: 5px; padding: 8px 10px; border: 1px solid var(--line-strong);
    border-radius: 8px; background: #fff; color: var(--ink); font-size: 13px; font-weight: 600; text-decoration: none; white-space: nowrap; cursor: pointer;
  }
  .secondary:hover { background: var(--alt); }
  .text-link { color: var(--soft); font-size: 12px; text-align: center; text-decoration: underline; text-underline-offset: 2px; }
  .text-link:hover { color: var(--ink); }

  .mini {
    display: inline-flex; align-items: center; gap: 8px; padding: 7px 13px 7px 8px; border: 1px solid var(--line); border-radius: 999px;
    background: #fff; font-size: 13px; font-weight: 600; cursor: pointer;
    box-shadow: 0 8px 22px rgba(16, 24, 40, 0.2), 0 1px 3px rgba(16, 24, 40, 0.1);
  }
  .mini:hover { background: var(--alt); }
  .mini .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--tone); }
  .mini .sub { color: var(--muted); font-weight: 500; }
  button:focus-visible, a:focus-visible, select:focus-visible { outline: 2px solid var(--ink); outline-offset: 1px; }
`;

export const FloatingCard: React.FC<Props> = ({ stay }) => {
  const [city] = useState<CityConfig | null>(() => detectCityByCoords(stay.lat, stay.lng));
  const [selectedHubId, setSelectedHubId] = useState<string>(city?.hubs[0]?.id || '');
  const [arrivalMinutes, setArrivalMinutes] = useState<number>(14 * 60);
  const [departureMinutes, setDepartureMinutes] = useState<number>(11 * 60);
  const [withLuggage, setWithLuggage] = useState<boolean>(true);
  const [prefsLoaded, setPrefsLoaded] = useState<boolean>(false);

  const [analysis, setAnalysis] = useState<TransitAnalysis | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [retryTick, setRetryTick] = useState<number>(0);
  const [saved, setSaved] = useState<boolean>(false);
  const [minimized, setMinimized] = useState<boolean>(false);
  const [editingTrip, setEditingTrip] = useState<boolean>(false);
  const [showMore, setShowMore] = useState<boolean>(false);

  useEffect(() => {
    loadTripPreferences().then((prefs) => {
      if (prefs.hubId && city?.hubs.some((h) => h.id === prefs.hubId)) {
        setSelectedHubId(prefs.hubId);
      }
      setArrivalMinutes(prefs.arrivalMinutes);
      setDepartureMinutes(prefs.departureMinutes);
      setWithLuggage(prefs.withLuggage);
      setPrefsLoaded(true);
    });

    return subscribeTripPreferences((prefs) => {
      if (prefs.hubId && city?.hubs.some((h) => h.id === prefs.hubId)) {
        setSelectedHubId(prefs.hubId);
      }
      setArrivalMinutes(prefs.arrivalMinutes);
      setDepartureMinutes(prefs.departureMinutes);
      setWithLuggage(prefs.withLuggage);
    });
  }, [city]);

  const selectedHub = city?.hubs.find((hub) => hub.id === selectedHubId) || city?.hubs[0];
  const verdictLevel: VerdictLevel = analysis?.verdict?.level ?? 'ok';
  const verdictStyle = VERDICT_STYLE[verdictLevel];

  useEffect(() => {
    if (!prefsLoaded) return;
    let active = true;
    setLoading(true);
    setSaved(false);
    analyzeStayConnectivity({
      stayLat: stay.lat,
      stayLng: stay.lng,
      hub: selectedHub,
      city,
      arrivalMinutes,
      departureMinutes,
      withLuggage,
    }).then((res) => {
      if (active) {
        setAnalysis(res);
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [stay.lat, stay.lng, selectedHub, city, arrivalMinutes, departureMinutes, withLuggage, prefsLoaded, retryTick]);

  const updatePref = (patch: {
    hubId?: string;
    arrivalMinutes?: number;
    departureMinutes?: number;
    withLuggage?: boolean;
  }) => {
    if (patch.hubId !== undefined) setSelectedHubId(patch.hubId);
    if (patch.arrivalMinutes !== undefined) setArrivalMinutes(patch.arrivalMinutes);
    if (patch.departureMinutes !== undefined) setDepartureMinutes(patch.departureMinutes);
    if (patch.withLuggage !== undefined) setWithLuggage(patch.withLuggage);
    saveTripPreferences(patch);
  };

  const handleSave = () => {
    if (!analysis) return;
    const cleanUrl = stay.url.split('?')[0];
    const newItem: SavedStay = {
      ...stay,
      url: cleanUrl,
      id: `${stay.platform}-${Date.now()}`,
      cityId: city?.id || 'custom-city',
      hubId: selectedHub?.id || 'default',
      hubName: selectedHub?.name,
      arrivalMinutes,
      departureMinutes,
      withLuggage,
      analysis,
      savedAt: Date.now(),
    };

    chrome.storage.local.get(['savedStays'], (result) => {
      const current: SavedStay[] = (result.savedStays as SavedStay[] | undefined) || [];
      const existingIdx = current.findIndex((item) => item.url.split('?')[0] === cleanUrl);
      const next =
        existingIdx >= 0
          ? current.map((item, idx) => (idx === existingIdx ? { ...newItem, id: item.id } : item))
          : [...current, newItem];
      chrome.storage.local.set({ savedStays: next }, () => setSaved(true));
    });
  };

  const toneVars = {
    '--tone': verdictStyle.dot,
    '--tone-bg': verdictStyle.bg,
    '--tone-text': verdictStyle.text,
  } as React.CSSProperties;

  if (minimized) {
    return (
      <>
        <style>{CARD_CSS}</style>
        <button className="mini" style={toneVars} onClick={() => setMinimized(false)} title={HOP_TAGLINE}>
          <HopLogo size={20} />
          {analysis && analysis.dataStatus !== 'unavailable' && <span className="dot" />}
          <span>{analysis?.verdict?.headline || 'Cómo llegar'}</span>
          {analysis?.nearestStation && analysis.nearestStation.kind !== 'none' && analysis.dataStatus !== 'unavailable' && (
            <span className="sub">· {analysis.nearestStation.walkMinutes} min a pie</span>
          )}
        </button>
      </>
    );
  }

  const schedule = analysis?.scheduleStatus;
  const nightProblem = Boolean(schedule && (!schedule.arrivalOpen || !schedule.departureOpen));
  const unavailable = analysis?.dataStatus === 'unavailable';
  const station = analysis?.nearestStation;
  const extraFactors = (analysis?.locationFactors ?? []).filter((f) => !PRIMARY_FACTOR_IDS.has(f.id));
  const whereText = [
    city?.name,
    analysis?.distanceToCenterKm !== undefined ? `a ${analysis.distanceToCenterKm} km del centro` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <>
      <style>{CARD_CSS}</style>
      <div className="card" style={toneVars}>
        <div className="head">
          <HopLogo size={22} />
          <span className="name">Hop</span>
          <span className="what" title={HOP_TAGLINE}>
            Cómo llegar en transporte público
          </span>
          <button className="icon-btn" onClick={() => setMinimized(true)} title="Minimizar" aria-label="Minimizar">
            <Minus size={16} />
          </button>
        </div>

        {loading || !analysis ? (
          <div className="hero neutral">
            <div style={{ fontWeight: 600 }}>Analizando la ubicación…</div>
            <div className="where">Buscando paradas, rutas y horarios</div>
          </div>
        ) : unavailable ? (
          <div className="hero neutral">
            <div style={{ fontWeight: 700, fontSize: '14px' }}>No pudimos consultar las paradas</div>
            <div className="where">El mapa de transporte no respondió. Probá de nuevo en unos segundos.</div>
            <button className="link-btn" style={{ marginTop: '8px' }} onClick={() => setRetryTick((t) => t + 1)}>
              <RefreshCw size={13} /> Reintentar
            </button>
          </div>
        ) : (
          <div className="hero">
            <div className="verdict">{analysis.verdict?.headline}</div>
            {whereText && <div className="where">{whereText}</div>}
          </div>
        )}

        <div className="trip">
          <span className="sum">
            Llegás <b>{formatMinutes(arrivalMinutes)}</b> · salís <b>{formatMinutes(departureMinutes)}</b> ·{' '}
            {withLuggage ? 'con valija' : 'sin valija'}
          </span>
          <button className="link-btn" onClick={() => setEditingTrip((v) => !v)} aria-expanded={editingTrip}>
            <SlidersHorizontal size={13} /> {editingTrip ? 'Listo' : 'Cambiar'}
          </button>
        </div>

        {editingTrip && (
          <div className="controls">
            {city && city.hubs.length > 0 && (
              <label>
                <span className="lbl">Llegás desde</span>
                <select value={selectedHub?.id || ''} onChange={(e) => updatePref({ hubId: e.target.value })}>
                  {city.hubs.map((hub) => (
                    <option key={hub.id} value={hub.id}>
                      {hub.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="row">
              <label>
                <span className="lbl">Hora de llegada</span>
                <select value={arrivalMinutes} onChange={(e) => updatePref({ arrivalMinutes: Number(e.target.value) })}>
                  {TIME_SLOTS.map((min) => (
                    <option key={min} value={min}>
                      {formatMinutes(min)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="lbl">Hora de salida</span>
                <select
                  value={departureMinutes}
                  onChange={(e) => updatePref({ departureMinutes: Number(e.target.value) })}
                >
                  {TIME_SLOTS.map((min) => (
                    <option key={min} value={min}>
                      {formatMinutes(min)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="seg" role="group" aria-label="Equipaje">
              <button type="button" className={withLuggage ? 'on' : ''} onClick={() => updatePref({ withLuggage: true })}>
                <Luggage size={14} /> Con valija
              </button>
              <button type="button" className={!withLuggage ? 'on' : ''} onClick={() => updatePref({ withLuggage: false })}>
                <Backpack size={14} /> Solo mochila
              </button>
            </div>
          </div>
        )}

        {!loading && analysis && !unavailable && station && (
          <>
            <div className="scroll">
              <div className="facts">
                {/* Parada más cercana */}
                <div className={`fact ${station.kind === 'none' ? 'bad' : station.distanceMeters <= 500 ? 'good' : station.distanceMeters <= 800 ? 'warn' : 'bad'}`}>
                  <div className="ico">
                    <StopIcon kind={station.kind} />
                  </div>
                  <div className="txt">
                    {station.kind === 'none' || !station.kind ? (
                      <div className="line1">
                        <span className="title">Sin metro ni bus cerca</span>
                        <span className="value">+1 km</span>
                      </div>
                    ) : (
                      <div className="line1">
                        <span className="title">
                          {STOP_LABEL[station.kind]} {station.name}
                        </span>
                        <span className="value">{station.walkMinutes} min a pie</span>
                      </div>
                    )}
                    <div className="sub">
                      {station.kind !== 'none' && `${station.distanceMeters} m`}
                      {station.hasElevator && <span className="tag">Ascensor</span>}
                      {analysis.nearestBus && station.kind !== 'bus' && (
                        <>
                          {' '}
                          · Bus {analysis.nearestBus.name} a {analysis.nearestBus.walkMinutes} min
                        </>
                      )}
                      {!analysis.nearestRail && station.kind === 'bus' && ' · Sin metro ni tren a menos de 1 km'}
                    </div>
                  </div>
                </div>

                {/* Valija / caminata */}
                <div className={`fact ${LUGGAGE_TONE[analysis.luggageScore]}`}>
                  <div className="ico">{withLuggage ? <Luggage {...ICON} /> : <Backpack {...ICON} />}</div>
                  <div className="txt">
                    <div className="line1">
                      <span className="title">{withLuggage ? 'Con valija' : 'Sin valija'}</span>
                      <span className="value">{LUGGAGE_TEXT[withLuggage ? 'with' : 'without'][analysis.luggageScore]}</span>
                    </div>
                    <div className="sub">{analysis.luggageNote}</div>
                  </div>
                </div>

                {/* Horarios */}
                {schedule && selectedHub && (
                  <div className={`fact ${nightProblem ? 'warn' : 'good'}`}>
                    <div className="ico">{nightProblem ? <Moon {...ICON} /> : <Clock {...ICON} />}</div>
                    <div className="txt">
                      <div className="line1">
                        <span className="title">Transporte en tu horario</span>
                        <span className="value">{nightProblem ? 'Cerrado en un tramo' : 'Abierto'}</span>
                      </div>
                      <div className="sub">
                        {nightProblem
                          ? [!schedule.arrivalOpen ? schedule.arrivalText : '', !schedule.departureOpen ? schedule.departureText : '']
                              .filter(Boolean)
                              .join(' ')
                          : `Funciona a tu llegada (${formatMinutes(arrivalMinutes)}) y a tu salida (${formatMinutes(departureMinutes)}).`}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Rutas desde el aeropuerto / terminal */}
              <div className="section">
                <div className="section-title">
                  {selectedHub ? `Cómo llegar desde ${selectedHub.name}` : 'Cómo llegar'}
                </div>
                {analysis.routes && analysis.routes.length > 0 ? (
                  <div className="routes">
                    {analysis.routes.map((route) => (
                      <div
                        key={route.title}
                        className={`route${route.highlighted ? ' best' : ''}${route.isNightFallback ? ' night' : ''}`}
                      >
                        <div className="ricon">
                          <RouteIcon mode={route.mode} />
                        </div>
                        <div className="rbody">
                          <div className="rhead">
                            <span>{route.title}</span>
                            {route.highlighted && <span className="pill">Recomendada</span>}
                          </div>
                          <div className="rsum">{route.summary}</div>
                          <div className="rmeta">
                            ~{route.totalMinutes} min · {route.cost} ·{' '}
                            {route.transfers > 0
                              ? `${route.transfers} transbordo${route.transfers > 1 ? 's' : ''}`
                              : 'Directo'}
                            {route.serviceHoursLabel && ` · Funciona ${route.serviceHoursLabel}`}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="empty">
                    Todavía no tenemos rutas de aeropuerto o terminal para esta ciudad. Los datos de paradas cercanas
                    sí son reales.
                  </div>
                )}
              </div>

              {extraFactors.length > 0 && (
                <>
                  <button
                    className={`more-btn${showMore ? ' open' : ''}`}
                    onClick={() => setShowMore((v) => !v)}
                    aria-expanded={showMore}
                  >
                    Más sobre la zona
                    <ChevronDown className="chev" size={16} />
                  </button>
                  {showMore && (
                    <div className="more">
                      {extraFactors.map((factor) => (
                        <div key={factor.id} className={`item ${factor.status}`}>
                          <span className="dot" />
                          <div>
                            <div className="label">{factor.label}</div>
                            <div className="text">{factor.text}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="foot">
              <div className="row">
                <button className={`primary${saved ? ' done' : ''}`} onClick={handleSave}>
                  {saved ? <Check size={15} /> : <Bookmark size={15} />}
                  {saved ? 'Guardado para comparar' : 'Guardar para comparar'}
                </button>
                {analysis.googleMapsTransitUrl && (
                  <a
                    className="secondary"
                    href={analysis.googleMapsTransitUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Ver la ruta paso a paso en Google Maps"
                  >
                    Maps <ExternalLink size={13} />
                  </a>
                )}
              </div>
              {stay.platform === 'airbnb' && (
                <a
                  className="text-link"
                  href={buildBookingSearchUrl({
                    cityName: city?.name || stay.name,
                    lat: stay.lat,
                    lng: stay.lng,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Ver hoteles en esta zona en Booking
                </a>
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
};
