// Proefrit: lokale opslag (één versiegebonden JSON-snapshot onder localStorage-sleutel 'proefrit-v1').
// betaal() en koop() wijzigen de meegegeven snapshot ter plekke én geven hem terug in het resultaat.
import { BANEN } from './banen.js';
import { MAX_NIVEAU, kost, beloning } from './sim.js';

export const SLEUTEL = 'proefrit-v1';
export const SCHEMA_VERSIE = 2;
const ONDERDELEN = ['C', 'L', 'R'];

export const STANDAARD_INSTELLINGEN = { geluid: true, master: 0.8, effecten: 1, mindereBeweging: false };

const heelGetal = (w, min, max) => typeof w === 'number' && Number.isInteger(w) && w >= min && w <= max;

export function nieuweSnapshot() {
  return {
    schemaVersion: SCHEMA_VERSIE,
    credits: 10,
    upgradeLevels: { C: 0, L: 0, R: 0 },
    unlockedTrack: BANEN[0].id,
    records: Object.fromEntries(BANEN.map(b => [b.id, { meters: 0, finish: false }])),
    sterren: {},
    lastSettledRunId: null,
    nextRunId: 1,
    instellingen: { ...STANDAARD_INSTELLINGEN },
  };
}

// Vult defaults aan en valideert; ongeldige waarden worden vervangen door de standaardwaarde.
export function migreer(raw) {
  const nieuw = nieuweSnapshot();
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const snap = nieuw;
  if (heelGetal(r.credits, 0, 1e9)) snap.credits = r.credits;
  for (const k of ONDERDELEN) {
    const n = r.upgradeLevels && r.upgradeLevels[k];
    if (heelGetal(n, 0, MAX_NIVEAU)) snap.upgradeLevels[k] = n;
  }
  const ids = BANEN.map(b => b.id);
  if (r.sterren && typeof r.sterren === 'object' && !Array.isArray(r.sterren)) {
    for (const id of ids) if (heelGetal(r.sterren[id], 0, 3)) snap.sterren[id] = r.sterren[id];
  }
  const rec = r.records && typeof r.records === 'object' ? r.records : {};
  for (const id of ids) { // onbekende baan-id's vallen weg doordat we alleen bekende overnemen
    const e = rec[id];
    if (!e || typeof e !== 'object') continue;
    if (typeof e.meters === 'number' && Number.isFinite(e.meters) && e.meters >= 0) snap.records[id].meters = Math.floor(e.meters);
    if (e.finish === true) snap.records[id].finish = true;
  }
  if (ids.includes(r.unlockedTrack)) snap.unlockedTrack = r.unlockedTrack;
  // een gehaalde finish ontsluit altijd de volgende baan
  const hoogsteFinish = ids.reduce((m, id, i) => (snap.records[id].finish ? i : m), -1);
  const minOpen = Math.min(hoogsteFinish + 1, ids.length - 1);
  if (ids.indexOf(snap.unlockedTrack) < minOpen) snap.unlockedTrack = ids[minOpen];
  if (heelGetal(r.lastSettledRunId, 0, Number.MAX_SAFE_INTEGER)) snap.lastSettledRunId = r.lastSettledRunId;
  const minNext = (snap.lastSettledRunId ?? 0) + 1;
  snap.nextRunId = heelGetal(r.nextRunId, 1, Number.MAX_SAFE_INTEGER) ? Math.max(r.nextRunId, minNext) : minNext;
  if (r.instellingen && typeof r.instellingen === 'object') {
    for (const [k, w] of Object.entries(r.instellingen)) {
      if (k === '__proto__') continue;
      const std = STANDAARD_INSTELLINGEN[k];
      if (std === undefined) { if (['boolean', 'number', 'string'].includes(typeof w)) snap.instellingen[k] = w; continue; }
      if (typeof w === typeof std && (typeof w !== 'number' || (Number.isFinite(w) && w >= 0 && w <= 1))) snap.instellingen[k] = w;
    }
  }
  return snap;
}

// Bewaart de beste sterrenscore ter plekke; onbekende banen en ongeldige scores tellen niet.
export function bewaarSterren(snap, baanId, n) {
  if (BANEN.some(b => b.id === baanId) && heelGetal(n, 0, 3)) {
    snap.sterren[baanId] = Math.max(snap.sterren[baanId] ?? 0, n);
  }
  return snap;
}

function opslagMedium() {
  return typeof localStorage === 'undefined' ? null : localStorage;
}

// → {ok:true, snap, nieuw} of {ok:false, fout, snap} (snap is dan een verse snapshot; de bewaarde tekst blijft ongemoeid).
export function laadSnapshot() {
  let m;
  try { m = opslagMedium(); } catch (e) { return { ok: false, fout: String(e && e.message || e), snap: nieuweSnapshot() }; }
  if (!m) return { ok: false, fout: 'opslag niet beschikbaar', snap: nieuweSnapshot() };
  let tekst;
  try { tekst = m.getItem(SLEUTEL); } catch (e) { return { ok: false, fout: String(e && e.message || e), snap: nieuweSnapshot() }; }
  if (tekst === null || tekst === undefined) return { ok: true, snap: nieuweSnapshot(), nieuw: true };
  try { return { ok: true, snap: migreer(JSON.parse(tekst)), nieuw: false }; } catch (e) {
    try { m.setItem(`${SLEUTEL}-kapot`, tekst); } catch { /* best effort */ }
    return { ok: false, fout: 'opslag onleesbaar', snap: nieuweSnapshot() };
  }
}

// → {ok:true} of {ok:false, fout}; bij een fout blijft de vorige geldige snapshot staan.
export function bewaarSnapshot(snap) {
  let m, vorige;
  try {
    m = opslagMedium();
    if (!m) return { ok: false, fout: 'opslag niet beschikbaar' };
    const tekst = JSON.stringify(migreer(snap));
    vorige = m.getItem(SLEUTEL);
    m.setItem(SLEUTEL, tekst);
    if (m.getItem(SLEUTEL) !== tekst) throw new Error('opslag controle mislukt');
    return { ok: true };
  } catch (e) {
    try { if (m && vorige !== undefined) { if (vorige === null) m.removeItem(SLEUTEL); else m.setItem(SLEUTEL, vorige); } } catch { /* best effort */ }
    return { ok: false, fout: String(e && e.message || e) };
  }
}

// Beloont één rit, één keer: ritId moet groter zijn dan lastSettledRunId.
// → {ok:true, snap, toegekend, dubbel, record, eersteFinish, nieuweBaanOpen}
export function betaal(snap, res) {
  const geen = (extra = {}) => ({ ok: true, snap, toegekend: 0, dubbel: false, record: false, eersteFinish: false, nieuweBaanOpen: false, ...extra });
  const ids = BANEN.map(b => b.id);
  if (!res || !ids.includes(res.baanId) || !heelGetal(res.ritId, 1, Number.MAX_SAFE_INTEGER) || !(res.meters >= 0)) {
    return { ok: false, fout: 'ongeldig resultaat', snap };
  }
  if (snap.lastSettledRunId !== null && res.ritId <= snap.lastSettledRunId) return geen({ dubbel: true });
  const rec = snap.records[res.baanId];
  const meters = Math.floor(res.meters);
  const finish = res.finish === true;
  const eersteFinish = finish && !rec.finish;
  const toegekend = beloning(meters, finish, eersteFinish); // zelf herberekend: niet vertrouwen op res.credits
  const record = meters > rec.meters;
  snap.credits += toegekend;
  if (record) rec.meters = meters;
  if (finish) rec.finish = true;
  const i = ids.indexOf(res.baanId);
  let nieuweBaanOpen = false;
  if (eersteFinish && i + 1 < ids.length && ids.indexOf(snap.unlockedTrack) <= i) { snap.unlockedTrack = ids[i + 1]; nieuweBaanOpen = true; }
  snap.lastSettledRunId = res.ritId;
  snap.nextRunId = Math.max(snap.nextRunId, res.ritId + 1);
  return { ok: true, snap, toegekend, dubbel: false, record, eersteFinish, nieuweBaanOpen };
}

// Koopt het volgende niveau van C, L of R: credits en niveau veranderen samen of helemaal niet.
// → {ok:true, snap, kost, niveau} of {ok:false, fout, snap}
export function koop(snap, onderdeel) {
  if (!ONDERDELEN.includes(onderdeel)) return { ok: false, fout: 'onbekend onderdeel', snap };
  const niveau = snap.upgradeLevels[onderdeel];
  if (niveau >= MAX_NIVEAU) return { ok: false, fout: 'maximaal niveau', snap };
  const prijs = kost(niveau);
  if (snap.credits < prijs) return { ok: false, fout: 'te weinig credits', snap };
  snap.credits -= prijs;
  snap.upgradeLevels[onderdeel] = niveau + 1;
  return { ok: true, snap, kost: prijs, niveau: niveau + 1 };
}
