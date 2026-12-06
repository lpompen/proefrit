// Proefrit: lokale opslag (één versiegebonden JSON-snapshot onder localStorage-sleutel 'proefrit-v1').
// betaal() en koop() wijzigen de meegegeven snapshot ter plekke én geven hem terug in het resultaat.
import { MAX_NIVEAU, kost, beloning } from './sim.js';

export const SLEUTEL = 'proefrit-v1';
export const SCHEMA_VERSIE = 3;
const ONDERDELEN = ['C', 'L', 'R'];
// shortcut: wereldvolgorde staat hier dubbel met levels.js (WERELDEN); de test in opslag.test.js bewaakt de gelijkheid.
const WERELDEN = ['meetstrook', 'stuwdam', 'zoutvlakte', 'kloofbrug', 'ruimte'];
const PER_WERELD = 20;
const SLEUTEL_LEVEL = 5;
const OUDE_IDS = { meetstrook: 'meetstrook:1', stuwdam: 'stuwdam:1', zoutvlakte: 'zoutvlakte:1', kloofbrug: 'kloofbrug:1' };
const START_LEVEL = 'meetstrook:1';

export const STANDAARD_INSTELLINGEN = { geluid: true, master: 0.8, effecten: 1, mindereBeweging: false };

const heelGetal = (w, min, max) => typeof w === 'number' && Number.isInteger(w) && w >= min && w <= max;
const eigen = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// 'w:n' → { wereld, nummer } of null; een oud baan-id telt als level 1 van die wereld.
function ontleed(id) {
  if (typeof id !== 'string') return null;
  if (eigen(OUDE_IDS, id)) return { wereld: id, nummer: 1 };
  const m = /^([a-z]+):([1-9]\d?)$/.exec(id);
  if (!m || !WERELDEN.includes(m[1]) || +m[2] > PER_WERELD) return null;
  return { wereld: m[1], nummer: +m[2] };
}
const naarId = id => { const o = ontleed(id); return o && `${o.wereld}:${o.nummer}`; };

export function nieuweSnapshot() {
  return {
    schemaVersion: SCHEMA_VERSIE,
    credits: 10,
    upgradeLevels: { C: 0, L: 0, R: 0 },
    open: Object.fromEntries(WERELDEN.map((w, i) => [w, i === 0 ? 1 : 0])),
    records: {},
    sterren: {},
    laatsteLevel: START_LEVEL,
    lastSettledRunId: null,
    nextRunId: 1,
    instellingen: { ...STANDAARD_INSTELLINGEN },
  };
}

// Sluitregel: een gehaalde finish op (w, n) opent n+1 (en bij n = 5 level 1 van de volgende wereld).
function sluit(snap) {
  snap.open.meetstrook = Math.max(snap.open.meetstrook, 1);
  for (const [id, e] of Object.entries(snap.records)) {
    if (!e.finish) continue;
    const { wereld, nummer } = ontleed(id);
    snap.open[wereld] = Math.max(snap.open[wereld], Math.min(PER_WERELD, nummer + 1));
    const v = WERELDEN[WERELDEN.indexOf(wereld) + 1];
    if (nummer >= SLEUTEL_LEVEL && v) snap.open[v] = Math.max(snap.open[v], 1);
  }
}

// Vult defaults aan en valideert; ongeldige waarden worden vervangen door de standaardwaarde.
// Schema 1/2 (oude baan-id's, unlockedTrack) wordt omgezet naar schema 3.
export function migreer(raw) {
  const snap = nieuweSnapshot();
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  if (heelGetal(r.credits, 0, 1e9)) snap.credits = r.credits;
  for (const k of ONDERDELEN) {
    const n = r.upgradeLevels && r.upgradeLevels[k];
    if (heelGetal(n, 0, MAX_NIVEAU)) snap.upgradeLevels[k] = n;
  }
  if (r.sterren && typeof r.sterren === 'object' && !Array.isArray(r.sterren)) {
    for (const [k, n] of Object.entries(r.sterren)) {
      const id = naarId(k);
      if (id && heelGetal(n, 0, 3)) snap.sterren[id] = Math.max(snap.sterren[id] ?? 0, n);
    }
  }
  if (r.records && typeof r.records === 'object' && !Array.isArray(r.records)) {
    for (const [k, e] of Object.entries(r.records)) { // onbekende id's vallen weg
      const id = naarId(k);
      if (!id || !e || typeof e !== 'object') continue;
      const meters = typeof e.meters === 'number' && Number.isFinite(e.meters) && e.meters >= 0 ? Math.floor(e.meters) : 0;
      const finish = e.finish === true;
      if (!meters && !finish) continue;
      const bij = snap.records[id] ??= { meters: 0, finish: false };
      bij.meters = Math.max(bij.meters, meters);
      bij.finish ||= finish;
    }
  }
  if (r.open && typeof r.open === 'object' && !Array.isArray(r.open)) {
    for (const w of WERELDEN) if (heelGetal(r.open[w], 0, PER_WERELD)) snap.open[w] = r.open[w];
  } else if (eigen(OUDE_IDS, r.unlockedTrack)) { // schema 1/2: alle banen t/m de ontgrendelde zijn open (level 1)
    WERELDEN.forEach((w, i) => { if (i <= WERELDEN.indexOf(r.unlockedTrack)) snap.open[w] = Math.max(snap.open[w], 1); });
  }
  sluit(snap);
  const laatste = naarId(r.laatsteLevel) ?? (eigen(OUDE_IDS, r.unlockedTrack) ? OUDE_IDS[r.unlockedTrack] : null);
  snap.laatsteLevel = laatste && isOpen(snap, laatste) ? laatste : START_LEVEL;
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

export function isOpen(snap, id) {
  const o = ontleed(id);
  return !!o && snap.open[o.wereld] >= o.nummer;
}

export function levelStatus(snap, id) {
  const lid = naarId(id);
  const rec = lid && snap.records[lid];
  return { open: isOpen(snap, id), finish: !!rec && rec.finish, sterren: (lid && snap.sterren[lid]) || 0, meters: rec ? rec.meters : 0 };
}

// Bewaart de beste sterrenscore ter plekke; onbekende levels en ongeldige scores tellen niet.
export function bewaarSterren(snap, levelId, n) {
  const id = naarId(levelId);
  if (id && heelGetal(n, 0, 3)) snap.sterren[id] = Math.max(snap.sterren[id] ?? 0, n);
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
// → {ok:true, snap, toegekend, dubbel, record, eersteFinish, nieuweBaanOpen, geopend}
export function betaal(snap, res) {
  const geen = (extra = {}) => ({ ok: true, snap, toegekend: 0, dubbel: false, record: false, eersteFinish: false, nieuweBaanOpen: false, geopend: [], ...extra });
  const id = res && naarId(res.baanId);
  if (!id || !heelGetal(res.ritId, 1, Number.MAX_SAFE_INTEGER) || !(res.meters >= 0)) {
    return { ok: false, fout: 'ongeldig resultaat', snap };
  }
  if (snap.lastSettledRunId !== null && res.ritId <= snap.lastSettledRunId) return geen({ dubbel: true });
  const rec = snap.records[id] ??= { meters: 0, finish: false };
  const meters = Math.floor(res.meters);
  const finish = res.finish === true;
  const eersteFinish = finish && !rec.finish;
  const toegekend = beloning(meters, finish, eersteFinish); // zelf herberekend: niet vertrouwen op res.credits
  const record = meters > rec.meters;
  snap.credits += toegekend;
  if (record) rec.meters = meters;
  if (finish) rec.finish = true;
  const voor = { ...snap.open };
  sluit(snap);
  const geopend = WERELDEN.flatMap(w => Array.from({ length: snap.open[w] - voor[w] }, (_, k) => `${w}:${voor[w] + k + 1}`));
  snap.lastSettledRunId = res.ritId;
  snap.nextRunId = Math.max(snap.nextRunId, res.ritId + 1);
  return { ok: true, snap, toegekend, dubbel: false, record, eersteFinish, nieuweBaanOpen: geopend.length > 0, geopend };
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
