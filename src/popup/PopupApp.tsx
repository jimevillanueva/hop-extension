import React, { useEffect, useState } from 'react';
import { buildBookingSearchUrl, wrapWithAffiliate } from '../lib/affiliate';
import { formatMinutes, routeIcon, VERDICT_STYLE } from '../lib/locationVerdict';
import {
  CITIES,
  loadTripPreferences,
  saveTripPreferences,
} from '../lib/tripPreferences';
import { SavedStay, TripPreferences } from '../types';

const TIME_SLOTS = Array.from({ length: 48 }, (_, i) => i * 30);

const luggageText: Record<'green' | 'yellow' | 'red', string> = {
  green: '🧳 Cómodo',
  yellow: '🧳 Incómodo',
  red: '🧳 Pesado',
};

const verdictRank: Record<'easy' | 'ok' | 'hard', number> = {
  easy: 0,
  ok: 1,
  hard: 2,
};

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
        `"${luggageText[s.analysis.luggageScore]}"`,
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

  return (
    <div style={{ fontFamily: 'system-ui, -apple-system, sans-serif', color: '#0f172a', padding: '14px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
        <h1 style={{ margin: 0, fontSize: '16px' }}>🚇 Hop Travel</h1>
        <div style={{ display: 'flex', gap: '4px', background: '#f1f5f9', padding: '3px', borderRadius: '8px' }}>
          <button
            onClick={() => setTab('search')}
            style={{
              border: 'none',
              padding: '5px 10px',
              borderRadius: '6px',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
              background: tab === 'search' ? '#fff' : 'transparent',
            }}
          >
            Mi viaje
          </button>
          <button
            onClick={() => setTab('compare')}
            style={{
              border: 'none',
              padding: '5px 10px',
              borderRadius: '6px',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
              background: tab === 'compare' ? '#fff' : 'transparent',
            }}
          >
            Guardados ({savedStays.length})
          </button>
        </div>
      </div>

      {tab === 'search' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13px' }}>
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#475569' }}>
              CONFIGURÁ TU LLEGADA (APLICA A TODAS LAS TARJETAS)
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '10px', fontWeight: 700, color: '#64748b', marginBottom: '3px' }}>
                DESTINO
              </label>
              <select
                value={selectedCity.id}
                onChange={(e) => handleCityChange(e.target.value)}
                style={{ width: '100%', padding: '6px', borderRadius: '7px', border: '1px solid #cbd5e1', background: '#fff' }}
              >
                {CITIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.country})
                  </option>
                ))}
              </select>
            </div>

            {selectedCity.hubs.length > 0 && (
              <div>
                <label style={{ display: 'block', fontSize: '10px', fontWeight: 700, color: '#64748b', marginBottom: '3px' }}>
                  AEROPUERTO / TERMINAL DE LLEGADA
                </label>
                <select
                  value={selectedHub?.id || ''}
                  onChange={(e) => updatePrefs({ hubId: e.target.value })}
                  style={{ width: '100%', padding: '6px', borderRadius: '7px', border: '1px solid #cbd5e1', background: '#fff' }}
                >
                  {selectedCity.hubs.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div style={{ display: 'flex', gap: '6px', alignItems: 'flex-end' }}>
              <div style={{ flex: 1 }}>
                <label style={{ display: 'block', fontSize: '10px', fontWeight: 700, color: '#64748b', marginBottom: '2px' }}>
                  HORA LLEGADA
                </label>
                <select
                  value={prefs.arrivalMinutes}
                  onChange={(e) => updatePrefs({ arrivalMinutes: Number(e.target.value) })}
                  style={{ width: '100%', padding: '6px', borderRadius: '7px', border: '1px solid #cbd5e1', background: '#fff' }}
                >
                  {TIME_SLOTS.map((m) => (
                    <option key={m} value={m}>
                      {formatMinutes(m)}
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ flex: 1 }}>
                <label style={{ display: 'block', fontSize: '10px', fontWeight: 700, color: '#64748b', marginBottom: '2px' }}>
                  HORA SALIDA
                </label>
                <select
                  value={prefs.departureMinutes}
                  onChange={(e) => updatePrefs({ departureMinutes: Number(e.target.value) })}
                  style={{ width: '100%', padding: '6px', borderRadius: '7px', border: '1px solid #cbd5e1', background: '#fff' }}
                >
                  {TIME_SLOTS.map((m) => (
                    <option key={m} value={m}>
                      {formatMinutes(m)}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => updatePrefs({ withLuggage: !prefs.withLuggage })}
                style={{
                  padding: '6px 8px',
                  borderRadius: '7px',
                  border: prefs.withLuggage ? '1px solid #0f172a' : '1px solid #cbd5e1',
                  background: prefs.withLuggage ? '#0f172a' : '#fff',
                  color: prefs.withLuggage ? '#fff' : '#334155',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {prefs.withLuggage ? '🧳 Valija' : '🎒 Mochila'}
              </button>
            </div>
          </div>

          {(selectedCity.terrainNote || selectedCity.transitPassTip) && (
            <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '8px', padding: '8px 10px', fontSize: '11px', color: '#1e3a8a', lineHeight: 1.38 }}>
              {selectedCity.terrainNote && <div><strong>Terreno:</strong> {selectedCity.terrainNote}</div>}
              {selectedCity.transitPassTip && <div style={{ marginTop: '3px' }}><strong>Boleto:</strong> {selectedCity.transitPassTip}</div>}
            </div>
          )}

          <div style={{ display: 'flex', gap: '8px' }}>
            <div style={{ flex: 1 }}>
              <label style={{ display: 'block', fontSize: '10px', fontWeight: 700, color: '#64748b' }}>CHECK-IN</label>
              <input
                type="date"
                value={checkin}
                onChange={(e) => setCheckin(e.target.value)}
                style={{ width: '100%', padding: '5px', borderRadius: '6px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
              />
            </div>
            <div style={{ flex: 1 }}>
              <label style={{ display: 'block', fontSize: '10px', fontWeight: 700, color: '#64748b' }}>CHECK-OUT</label>
              <input
                type="date"
                value={checkout}
                onChange={(e) => setCheckout(e.target.value)}
                style={{ width: '100%', padding: '5px', borderRadius: '6px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
              />
            </div>
          </div>

          <div>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', marginBottom: '6px' }}>
              ZONAS MEJOR CONECTADAS EN {selectedCity.name.toUpperCase()}
            </div>
            <div style={{ maxHeight: '190px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '7px' }}>
              {selectedCity.recommendedZones.map((zone) => (
                <div
                  key={zone.name}
                  style={{
                    padding: '8px 9px',
                    border: '1px solid #e2e8f0',
                    borderRadius: '8px',
                    background: '#fff',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: '12px' }}>{zone.name}</div>
                  <div style={{ fontSize: '11px', color: '#475569', margin: '2px 0 6px' }}>{zone.reason}</div>
                  <a
                    href={buildBookingSearchUrl({
                      cityName: selectedCity.name,
                      lat: zone.lat,
                      lng: zone.lng,
                      checkin,
                      checkout,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-block',
                      padding: '4px 9px',
                      background: '#0f172a',
                      color: '#fff',
                      borderRadius: '6px',
                      fontSize: '11px',
                      fontWeight: 600,
                      textDecoration: 'none',
                    }}
                  >
                    Buscar alojamientos acá →
                  </a>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div style={{ fontSize: '12px' }}>
          {savedStays.length === 0 ? (
            <div style={{ textAlign: 'center', color: '#64748b', padding: '30px 10px' }}>
              Todavía no guardaste ningún alojamiento. Entrá a Booking o Airbnb y hacé clic en "+ Guardar".
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', gap: '8px' }}>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'recent' | 'verdict' | 'walk')}
                  style={{ padding: '4px 7px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '11px', background: '#fff' }}
                >
                  <option value="verdict">Ordenar: Mejor ubicados</option>
                  <option value="walk">Ordenar: Menor caminata</option>
                  <option value="recent">Ordenar: Más recientes</option>
                </select>
                <button
                  onClick={exportCSV}
                  style={{
                    padding: '5px 9px',
                    background: '#16a34a',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '6px',
                    fontSize: '11px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  📥 Exportar CSV
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '360px', overflowY: 'auto' }}>
                {sortedStays.map((s) => {
                  const vLevel = s.analysis.verdict?.level ?? 'ok';
                  const vStyle = VERDICT_STYLE[vLevel];
                  const nightAlert = Boolean(
                    s.analysis.scheduleStatus &&
                      (!s.analysis.scheduleStatus.arrivalOpen || !s.analysis.scheduleStatus.departureOpen)
                  );
                  return (
                    <div
                      key={s.id}
                      style={{
                        padding: '9px',
                        border: '1px solid #e2e8f0',
                        borderRadius: '8px',
                        background: '#fff',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, alignItems: 'flex-start', gap: '6px' }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {s.name}
                        </span>
                        <button
                          onClick={() => removeStay(s.id)}
                          style={{ border: 'none', background: 'transparent', color: '#ef4444', cursor: 'pointer', padding: 0 }}
                          title="Eliminar"
                        >
                          ✕
                        </button>
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginTop: '5px', alignItems: 'center' }}>
                        <span
                          style={{
                            background: vStyle.bg,
                            color: vStyle.text,
                            border: `1px solid ${vStyle.border}`,
                            padding: '1px 6px',
                            borderRadius: '999px',
                            fontSize: '10px',
                            fontWeight: 700,
                          }}
                        >
                          ● {vStyle.headline}
                        </span>
                        <span style={{ fontSize: '10px', background: '#f1f5f9', padding: '1px 6px', borderRadius: '999px', fontWeight: 600 }}>
                          {luggageText[s.analysis.luggageScore]}
                        </span>
                        {nightAlert && (
                          <span style={{ fontSize: '10px', background: '#fffbeb', color: '#92400e', border: '1px solid #fcd34d', padding: '1px 6px', borderRadius: '999px', fontWeight: 600 }}>
                            🌙 Nocturno
                          </span>
                        )}
                        {s.priceText && (
                          <span style={{ fontSize: '11px', fontWeight: 700, marginLeft: 'auto' }}>{s.priceText}</span>
                        )}
                      </div>

                      <div style={{ color: '#334155', marginTop: '6px', fontSize: '11px' }}>
                        🚇 {s.analysis.nearestStation.name} ({s.analysis.nearestStation.walkMinutes} min · {s.analysis.nearestStation.distanceMeters} m)
                      </div>
                      <div style={{ color: '#475569', fontSize: '11px', marginTop: '2px' }}>
                        {routeIcon(s.analysis.recommendedRoute.mode)} {s.analysis.recommendedRoute.summary} · ~
                        {s.analysis.recommendedRoute.totalMinutes} min · {s.analysis.recommendedRoute.cost}
                      </div>

                      <div style={{ display: 'flex', gap: '6px', marginTop: '7px' }}>
                        <a
                          href={wrapWithAffiliate(s.url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            display: 'inline-block',
                            padding: '4px 8px',
                            background: '#0f172a',
                            color: '#fff',
                            borderRadius: '5px',
                            textDecoration: 'none',
                            fontSize: '11px',
                            fontWeight: 600,
                          }}
                        >
                          Ver / Reservar →
                        </a>
                        {s.analysis.googleMapsTransitUrl && (
                          <a
                            href={s.analysis.googleMapsTransitUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              display: 'inline-block',
                              padding: '4px 8px',
                              background: '#f8fafc',
                              border: '1px solid #cbd5e1',
                              color: '#0f172a',
                              borderRadius: '5px',
                              textDecoration: 'none',
                              fontSize: '11px',
                              fontWeight: 600,
                            }}
                          >
                            Ruta Maps ↗
                          </a>
                        )}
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
