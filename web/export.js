'use strict';

const EXPORT_SAMPLES = 60;
const EXPORT_COLUMNS = ['phase', 'met_s', 'altitude_m', 'altitude_ref', 'speed_m_s', 'speed_ref', 'felt_acceleration_m_s2', 'throttle', 'vehicle_mass_t', 'dynamic_pressure_kpa', 'source'];

function missionRecord(view) {
  const row = (i, p) => {
    const s = view.telemetry(i, p);
    return [view.planPhases[i].title, s.met, s.alt, s.alt == null ? null : s.altLabel || 'Altitude', s.spd, s.spd == null ? null : s.spdLabel || 'Speed', s.acc, s.thr, s.mass, s.q, s.source].map((v) => typeof v === 'number' ? +v.toPrecision(8) : v ?? null);
  };
  return {
    schema_version: '1.1.0', mission: view.planTitle, transfer: view.planTransfer || null,
    sources: SOURCES, assumptions: FLIGHT_PROFILES.assumptions, columns: EXPORT_COLUMNS,
    events: view.planPhases.flatMap((ph, i) => (ph.cues || []).map(([at, title]) => ({ phase: ph.title, met_s: +view.telemetry(i, at).met.toFixed(2), event: title }))),
    samples: view.planPhases.flatMap((_, i) => Array.from({ length: EXPORT_SAMPLES }, (__, k) => row(i, k / (EXPORT_SAMPLES - 1)))),
  };
}
function missionCsv(rec) {
  const cell = (v) => v == null ? '' : /[",]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v;
  return [rec.columns, ...rec.samples].map((r) => r.map(cell).join(',')).join('\n') + '\n';
}
function exportMission(view, format) {
  const rec = missionRecord(view), body = format === 'json' ? JSON.stringify(rec, null, 2) : missionCsv(rec);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([body], { type: format === 'json' ? 'application/json' : 'text/csv' }));
  a.download = `${view.planTitle.toLowerCase().replace(/[^a-z]+/g, '-')}.${format}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
