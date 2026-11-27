import React, { useEffect, useState } from 'react';
import { buildBookingSearchUrl } from '../lib/affiliate';
import { formatMinutes, routeIcon, VERDICT_STYLE } from '../lib/locationVerdict';
import { analyzeStayConnectivity } from '../lib/transitEngine';
import {
  detectCityByCoords,
  loadTripPreferences,
  saveTripPreferences,
  subscribeTripPreferences,
} from '../lib/tripPreferences';
import { CityConfig, LocationFactor, SavedStay, StayData, TransitAnalysis, VerdictLevel } from '../types';

interface Props {
  stay: StayData;
}

const luggageBadge = {
  green: { bg: '#dcfce7', text: '#166534', short: 'Cómodo', label: 'Cómodo con valija' },
  yellow: { bg: '#fef9c3', text: '#854d0e', short: 'Incómodo', label: 'Valija incómoda' },
  red: { bg: '#fee2e2', text: '#991b1b', short: 'Pesado', label: 'Pesado con valija' },
};

const factorColors: Record<LocationFactor['status'], { bg: string; dot: string; text: string }> = {
  good: { bg: '#f0fdf4', dot: '#16a34a', text: '#166534' },
  warn: { bg: '#fefce8', dot: '#eab308', text: '#854d0e' },
  bad: { bg: '#fef2f2', dot: '#dc2626', text: '#991b1b' },
  info: { bg: '#f8fafc', dot: '#64748b', text: '#334155' },
};

const TIME_SLOTS = Array.from({ length: 48 }, (_, i) => i * 30);

const selectStyle: React.CSSProperties = {
  width: '100%',
  padding: '5px 7px',
  borderRadius: '6px',
  border: '1px solid #cbd5e1',
  fontSize: '12px',
  background: '#fff',
  color: '#0f172a',
};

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
  const [cardTab, setCardTab] = useState<'routes' | 'checklist'>('routes');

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

  if (minimized) {
    return (
      <button
        onClick={() => setMinimized(false)}
        style={{
          background: '#0f172a',
          color: '#fff',
          border: `2px solid ${verdictStyle.dot}`,
          borderRadius: '999px',
          padding: '9px 15px',
          fontFamily: 'system-ui, sans-serif',
          fontSize: '13px',
          fontWeight: 600,
          cursor: 'pointer',
          boxShadow: '0 10px 25px rgba(0,0,0,0.28)',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
        }}
      >
        <span style={{ width: 10, height: 10, borderRadius: '50%', background: verdictStyle.dot }} />
        <span>{analysis?.verdict?.headline || 'Ver ubicación'}</span>
        {analysis?.nearestStation && analysis.nearestStation.kind !== 'none' && (
          <span style={{ fontWeight: 400, color: '#cbd5e1', fontSize: '12px' }}>
            · {analysis.nearestStation.walkMinutes}m
          </span>
        )}
      </button>
    );
  }

  const nightProblem = Boolean(
    analysis?.scheduleStatus && (!analysis.scheduleStatus.arrivalOpen || !analysis.scheduleStatus.departureOpen)
  );

  return (
    <div
      style={{
        width: '360px',
        maxHeight: '88vh',
        display: 'flex',
        flexDirection: 'column',
        background: '#ffffff',
        color: '#0f172a',
        borderRadius: '14px',
        boxShadow: '0 14px 36px rgba(15, 23, 42, 0.25)',
        border: '1px solid #e2e8f0',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '13px',
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <div
        style={{
          background: '#0f172a',
          color: '#ffffff',
          padding: '10px 14px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontWeight: 700, fontSize: '14px' }}>🚇 Hop · {city?.name || 'Ubicación'}</span>
          {analysis?.distanceToCenterKm !== undefined && (
            <span style={{ fontSize: '11px', color: '#94a3b8' }}>{analysis.distanceToCenterKm} km del centro</span>
          )}
        </div>
        <button
          onClick={() => setMinimized(true)}
          style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '16px', padding: '0 4px' }}
          title="Minimizar"
        >
          —
        </button>
      </div>

      {/* Trip Controls */}
      <div
        style={{
          padding: '9px 14px',
          background: '#f8fafc',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          flexDirection: 'column',
          gap: '7px',
        }}
      >
        {city && city.hubs.length > 0 && (
          <label style={{ display: 'block' }}>
            <span style={{ display: 'block', fontSize: '10px', fontWeight: 700, color: '#64748b', marginBottom: '2px' }}>
              LLEGÁS DESDE
            </span>
            <select
              value={selectedHub?.id || ''}
              onChange={(e) => updatePref({ hubId: e.target.value })}
              style={selectStyle}
            >
              {city.hubs.map((hub) => (
                <option key={hub.id} value={hub.id}>
                  {hub.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <div style={{ display: 'flex', gap: '6px', alignItems: 'flex-end' }}>
          <label style={{ flex: 1 }}>
            <span style={{ display: 'block', fontSize: '10px', fontWeight: 700, color: '#64748b', marginBottom: '2px' }}>
              LLEGADA
            </span>
            <select
              value={arrivalMinutes}
              onChange={(e) => updatePref({ arrivalMinutes: Number(e.target.value) })}
              style={selectStyle}
            >
              {TIME_SLOTS.map((min) => (
                <option key={min} value={min}>
                  {formatMinutes(min)}
                </option>
              ))}
            </select>
          </label>
          <label style={{ flex: 1 }}>
            <span style={{ display: 'block', fontSize: '10px', fontWeight: 700, color: '#64748b', marginBottom: '2px' }}>
              SALIDA
            </span>
            <select
              value={departureMinutes}
              onChange={(e) => updatePref({ departureMinutes: Number(e.target.value) })}
              style={selectStyle}
            >
              {TIME_SLOTS.map((min) => (
                <option key={min} value={min}>
                  {formatMinutes(min)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => updatePref({ withLuggage: !withLuggage })}
            title="Cambiar si viajás con valija grande o solo mochila"
            style={{
              padding: '5px 8px',
              borderRadius: '6px',
              border: withLuggage ? '1px solid #0f172a' : '1px solid #cbd5e1',
              background: withLuggage ? '#0f172a' : '#fff',
              color: withLuggage ? '#fff' : '#334155',
              fontSize: '11px',
              fontWeight: 600,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {withLuggage ? '🧳 Con valija' : '🎒 Mochila'}
          </button>
        </div>
      </div>

      {/* Body */}
      <div style={{ padding: '12px 14px', overflowY: 'auto' }}>
        {loading || !analysis ? (
          <div style={{ color: '#64748b', textAlign: 'center', padding: '18px 0' }}>
            Analizando paradas, rutas y horarios...
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {/* Semáforo principal */}
            {analysis.dataStatus === 'unavailable' ? (
              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  color: '#334155',
                  borderRadius: '10px',
                  padding: '9px 11px',
                }}
              >
                <div style={{ fontWeight: 800, fontSize: '14px' }}>{analysis.verdict?.headline}</div>
                <div style={{ fontSize: '12px', lineHeight: 1.4, marginTop: '3px' }}>{analysis.verdict?.detail}</div>
                <button
                  onClick={() => setRetryTick((t) => t + 1)}
                  style={{
                    marginTop: '7px',
                    padding: '4px 10px',
                    borderRadius: '6px',
                    border: '1px solid #0f172a',
                    background: '#fff',
                    color: '#0f172a',
                    fontSize: '11px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  ↻ Reintentar consulta al mapa
                </button>
              </div>
            ) : (
              <div
                style={{
                  background: verdictStyle.bg,
                  border: `1px solid ${verdictStyle.border}`,
                  color: verdictStyle.text,
                  borderRadius: '10px',
                  padding: '9px 11px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <span style={{ width: 10, height: 10, borderRadius: '50%', background: verdictStyle.dot }} />
                  <span style={{ fontWeight: 800, fontSize: '15px' }}>{analysis.verdict?.headline}</span>
                </div>
                <div style={{ fontSize: '12px', lineHeight: 1.4, marginTop: '4px' }}>{analysis.verdict?.detail}</div>
              </div>
            )}

            {/* 4 indicadores visuales rápidos */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '6px 8px' }}>
                <div style={{ fontSize: '10px', fontWeight: 700, color: '#64748b' }}>PARADA CERCANA</div>
                <div style={{ fontSize: '12px', fontWeight: 700, marginTop: '1px' }}>
                  {analysis.nearestStation.kind === 'none'
                    ? 'Lejos (>1 km)'
                    : `${analysis.nearestStation.kind === 'bus' ? '🚌' : '🚇'} ${analysis.nearestStation.walkMinutes} min (${analysis.nearestStation.distanceMeters} m)`}
                </div>
              </div>

              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '6px 8px' }}>
                <div style={{ fontSize: '10px', fontWeight: 700, color: '#64748b' }}>TRASLADO LLEGADA</div>
                <div style={{ fontSize: '12px', fontWeight: 700, marginTop: '1px' }}>
                  {routeIcon(analysis.recommendedRoute.mode)} ~{analysis.recommendedRoute.totalMinutes} min ·{' '}
                  {analysis.recommendedRoute.cost}
                </div>
              </div>

              <div
                style={{
                  background: luggageBadge[analysis.luggageScore].bg,
                  color: luggageBadge[analysis.luggageScore].text,
                  borderRadius: '8px',
                  padding: '6px 8px',
                }}
              >
                <div style={{ fontSize: '10px', fontWeight: 700, opacity: 0.85 }}>
                  {withLuggage ? 'CON VALIJA' : 'SIN VALIJA'}
                </div>
                <div style={{ fontSize: '12px', fontWeight: 700, marginTop: '1px' }}>
                  {withLuggage ? '🧳' : '🎒'} {luggageBadge[analysis.luggageScore].short}
                </div>
              </div>

              <div
                style={{
                  background: nightProblem ? '#fffbeb' : '#f0fdf4',
                  color: nightProblem ? '#92400e' : '#166534',
                  border: `1px solid ${nightProblem ? '#fde68a' : '#bbf7d0'}`,
                  borderRadius: '8px',
                  padding: '6px 8px',
                }}
              >
                <div style={{ fontSize: '10px', fontWeight: 700 }}>HORARIOS</div>
                <div style={{ fontSize: '12px', fontWeight: 700, marginTop: '1px' }}>
                  {nightProblem ? '🌙 Cerrado en un tramo' : '☀️ Transporte abierto'}
                </div>
              </div>
            </div>

            {/* Mini Tabs */}
            <div style={{ display: 'flex', gap: '4px', background: '#f1f5f9', padding: '3px', borderRadius: '8px' }}>
              <button
                onClick={() => setCardTab('routes')}
                style={{
                  flex: 1,
                  border: 'none',
                  padding: '5px',
                  borderRadius: '6px',
                  fontSize: '11px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: cardTab === 'routes' ? '#fff' : 'transparent',
                  color: '#0f172a',
                }}
              >
                Rutas y paradas
              </button>
              <button
                onClick={() => setCardTab('checklist')}
                style={{
                  flex: 1,
                  border: 'none',
                  padding: '5px',
                  borderRadius: '6px',
                  fontSize: '11px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: cardTab === 'checklist' ? '#fff' : 'transparent',
                  color: '#0f172a',
                }}
              >
                Todo sobre la ubicación
              </button>
            </div>

            {cardTab === 'routes' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {/* Paradas encontradas */}
                <div style={{ fontSize: '12px', background: '#f8fafc', borderRadius: '8px', padding: '7px 9px', border: '1px solid #e2e8f0' }}>
                  {analysis.nearestRail ? (
                    <div>
                      <strong>
                        {analysis.nearestRail.kind === 'train' ? '🚆' : analysis.nearestRail.kind === 'tram' ? '🚊' : '🚇'}{' '}
                        {analysis.nearestRail.name}
                      </strong>{' '}
                      · {analysis.nearestRail.walkMinutes} min ({analysis.nearestRail.distanceMeters} m)
                      {analysis.nearestRail.hasElevator && (
                        <span style={{ marginLeft: '5px', fontSize: '10px', background: '#dcfce7', color: '#166534', padding: '1px 5px', borderRadius: '4px' }}>
                          Ascensor
                        </span>
                      )}
                    </div>
                  ) : (
                    <div style={{ color: '#991b1b' }}>Sin metro o tren a menos de 1 km</div>
                  )}
                  {analysis.nearestBus && (
                    <div style={{ color: '#475569', marginTop: '3px', fontSize: '11px' }}>
                      🚌 Bus más cercano: {analysis.nearestBus.name} ({analysis.nearestBus.walkMinutes} min · {analysis.nearestBus.distanceMeters} m)
                    </div>
                  )}
                </div>

                {/* Alerta de salida si es diferente / cerrada */}
                {analysis.scheduleStatus && !analysis.scheduleStatus.departureOpen && (
                  <div
                    style={{
                      background: '#fffbeb',
                      border: '1px solid #fcd34d',
                      color: '#92400e',
                      borderRadius: '8px',
                      padding: '7px 9px',
                      fontSize: '11px',
                      lineHeight: 1.35,
                    }}
                  >
                    <strong>Ojo con la salida ({formatMinutes(departureMinutes)}):</strong>{' '}
                    {analysis.scheduleStatus.departureText}
                  </div>
                )}

                {/* Rutas recomendadas */}
                {analysis.routes && analysis.routes.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {analysis.routes.map((route) => (
                      <div
                        key={route.title}
                        style={{
                          border: route.highlighted ? '1.5px solid #0f172a' : '1px solid #e2e8f0',
                          borderRadius: '8px',
                          padding: '7px 9px',
                          background: route.isNightFallback ? '#fffbeb' : '#fff',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', fontWeight: 700, color: '#64748b' }}>
                          <span>
                            {route.title.toUpperCase()}
                            {route.highlighted ? ' · CONVIENE' : ''}
                          </span>
                          {route.serviceHoursLabel && <span>{route.serviceHoursLabel}</span>}
                        </div>
                        <div style={{ fontWeight: 600, marginTop: '2px' }}>
                          {routeIcon(route.mode)} {route.summary}
                        </div>
                        <div style={{ color: '#475569', fontSize: '12px', marginTop: '1px' }}>
                          ~{route.totalMinutes} min · {route.cost}
                          {route.transfers > 0 ? ` · ${route.transfers} transbordo${route.transfers > 1 ? 's' : ''}` : ' · Directo'}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Nota de valija */}
                <div
                  style={{
                    background: luggageBadge[analysis.luggageScore].bg,
                    color: luggageBadge[analysis.luggageScore].text,
                    padding: '7px 10px',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontWeight: 600,
                  }}
                >
                  {withLuggage ? luggageBadge[analysis.luggageScore].label : 'Viajando liviano / con mochila'}
                  <div style={{ fontWeight: 400, fontSize: '11px', marginTop: '2px' }}>{analysis.luggageNote}</div>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {(analysis.locationFactors ?? []).map((factor) => {
                  const tone = factorColors[factor.status];
                  return (
                    <div
                      key={factor.id}
                      style={{
                        background: tone.bg,
                        color: tone.text,
                        borderRadius: '8px',
                        padding: '7px 9px',
                        fontSize: '11px',
                        lineHeight: 1.38,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}>
                        <span style={{ width: 7, height: 7, borderRadius: '50%', background: tone.dot, flexShrink: 0 }} />
                        <span>{factor.label}</span>
                      </div>
                      <div style={{ marginTop: '2px', opacity: 0.95 }}>{factor.text}</div>
                    </div>
                  );
                })}

                {analysis.googleMapsTransitUrl && (
                  <a
                    href={analysis.googleMapsTransitUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'block',
                      textAlign: 'center',
                      padding: '7px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      background: '#fff',
                      color: '#0f172a',
                      textDecoration: 'none',
                      fontWeight: 600,
                      fontSize: '12px',
                    }}
                  >
                    Ver ruta paso a paso en Google Maps ↗
                  </a>
                )}
              </div>
            )}

            {/* Guardar */}
            <button
              onClick={handleSave}
              style={{
                width: '100%',
                padding: '8px',
                borderRadius: '8px',
                border: '1px solid #0f172a',
                background: saved ? '#f1f5f9' : '#0f172a',
                color: saved ? '#0f172a' : '#ffffff',
                fontWeight: 600,
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              {saved ? '✓ Guardado en comparativa' : '+ Guardar en mi lista comparativa'}
            </button>

            {stay.platform === 'airbnb' && (
              <a
                href={buildBookingSearchUrl({
                  cityName: city?.name || stay.name,
                  lat: stay.lat,
                  lng: stay.lng,
                })}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'block',
                  textAlign: 'center',
                  padding: '7px',
                  borderRadius: '8px',
                  background: '#eff6ff',
                  color: '#1d4ed8',
                  textDecoration: 'none',
                  fontWeight: 600,
                  fontSize: '12px',
                }}
              >
                Ver hoteles cerca de esta parada en Booking →
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
