// Proefrit: lokale opslag (één versiegebonden JSON-snapshot onder localStorage-sleutel 'proefrit-v1').
// betaal(), koop(), koopAuto() en kiesAuto() (en koopPimp()/kiesPimp() in pimp.js) wijzigen de meegegeven snapshot ter plekke én geven hem terug in het resultaat.
import { MAX_NIVEAU, kost, beloning } from './sim.js';
import { CATALOGUS, STANDAARD_KEUZE, pimpVan } from './pimp.js';

export const SLEUTEL = 'proefrit-v1';
export const SCHEMA_VERSIE = 5;
const ONDERDELEN = ['C', 'L', 'R'];
// shortcut: wereldvolgorde staat hier dubbel met levels.js (WERELDEN); de test in opslag.test.js bewaakt de gelijkheid.
const WERELDEN = ['meetstrook', 'stuwdam', 'zoutvlakte', 'kloofbrug', 'ruimte'];
const PER_WERELD = 20;
const SLEUTEL_LEVEL = 5;
const OUDE_IDS = { meetstrook: 'meetstrook:1', stuwdam: 'stuwdam:1', zoutvlakte: 'zoutvlakte:1', kloofbrug: 'kloofbrug:1' };
const START_LEVEL = 'meetstrook:1';
// shortcut: startsaldo staat hier dubbel met START_SALDO in sim.js (T2 bouwt parallel); de test bewaakt de gelijkheid.
const START_SALDO = 10;
const START_AUTO = 'bolletje';
// shortcut: boete per flits staat hier dubbel met BOETE in sim.js (T2 bouwt parallel); de test bewaakt de gelijkheid.
const BOETE = 5;
const MAX_FLITSEN = 20;
// shortcut: auto-id's en prijzen staan hier dubbel met AUTOS in sim.js; de test in opslag.test.js bewaakt de gelijkheid.
export const AUTO_PRIJS = { bolletje: 0, flits: 150, zwever: 300, beer: 450, tijger: 900 };
const nulAuto = () => ({ C: 0, L: 0, R: 0 });
const nulPimp = () => ({ bezit: [], keuze: { ...STANDAARD_KEUZE } });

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
    credits: START_SALDO,
    autos: { [START_AUTO]: nulAuto() },
    gekozenAuto: START_AUTO,
    pimp: { [START_AUTO]: nulPimp() },
    uitleg13: false,
    uitleg14: false,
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
// Schema 1/2/3 (oude baan-id's, unlockedTrack): munten, auto's en upgrades worden teruggezet (reset), sterren, open
// levels en records blijven. Schema 4 en 5 worden nooit gereset; schema 4 krijgt er alleen pimp en uitleg14 bij.
export function migreer(raw) {
  const snap = nieuweSnapshot();
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const v5 = r.schemaVersion === SCHEMA_VERSIE;
  const behoud = v5 || r.schemaVersion === 4;
  if (behoud) {
    if (heelGetal(r.credits, 0, 1e9)) snap.credits = r.credits;
    if (r.autos && typeof r.autos === 'object' && !Array.isArray(r.autos)) {
      for (const id of Object.keys(AUTO_PRIJS)) {
        const a = eigen(r.autos, id) ? r.autos[id] : null;
        if (!a || typeof a !== 'object') continue;
        const n = snap.autos[id] = nulAuto();
        for (const k of ONDERDELEN) if (heelGetal(a[k], 0, MAX_NIVEAU)) n[k] = a[k];
      }
    }
    if (typeof r.gekozenAuto === 'string' && eigen(snap.autos, r.gekozenAuto)) snap.gekozenAuto = r.gekozenAuto;
    snap.uitleg13 = r.uitleg13 === true;
    snap.uitleg14 = v5 && r.uitleg14 === true;
  }
  snap.pimp = {};
  for (const id of Object.keys(snap.autos)) {
    const p = v5 ? r.pimp?.[id] : null;
    const bezit = CATALOGUS.filter(x => x.prijs > 0 && Array.isArray(p?.bezit) && p.bezit.includes(x.id)).map(x => x.id);
    snap.pimp[id] = { bezit, keuze: p?.keuze };
    snap.pimp[id].keuze = pimpVan(snap, id);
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
  const gespeeld = Object.keys(snap.records).length > 0 || Object.keys(snap.sterren).length > 0 || (typeof r.credits === 'number' && r.credits > START_SALDO);
  if (!behoud) snap.uitleg13 = gespeeld;
  if (!v5) snap.uitleg14 = gespeeld;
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
// → {ok:true, snap, toegekend, boete, dubbel, record, eersteFinish, nieuweBaanOpen, geopend}
export function betaal(snap, res) {
  const geen = (extra = {}) => ({ ok: true, snap, toegekend: 0, boete: 0, dubbel: false, record: false, eersteFinish: false, nieuweBaanOpen: false, geopend: [], ...extra });
  const id = res && naarId(res.baanId);
  if (!id || !heelGetal(res.ritId, 1, Number.MAX_SAFE_INTEGER) || !(res.meters >= 0)) {
    return { ok: false, fout: 'ongeldig resultaat', snap };
  }
  if (snap.lastSettledRunId !== null && res.ritId <= snap.lastSettledRunId) return geen({ dubbel: true });
  const rec = snap.records[id] ??= { meters: 0, finish: false };
  const meters = Math.floor(res.meters);
  const finish = res.finish === true;
  const eersteFinish = finish && !rec.finish;
  const munten = typeof res.munten === 'number' && Number.isFinite(res.munten) ? Math.min(50, Math.max(0, Math.floor(res.munten))) : 0;
  const flitsen = Number.isFinite(res.flitsen) ? Math.min(MAX_FLITSEN, Math.max(0, Math.floor(res.flitsen))) : 0;
  const boete = BOETE * flitsen;
  // zelf herberekend (niet vertrouwen op res.credits); de boete raakt alleen de opbrengst van deze rit, nooit het saldo
  const toegekend = Math.max(0, beloning(meters, finish, eersteFinish, munten) - boete);
  const record = meters > rec.meters;
  snap.credits += toegekend;
  if (record) rec.meters = meters;
  if (finish) rec.finish = true;
  const voor = { ...snap.open };
  sluit(snap);
  const geopend = WERELDEN.flatMap(w => Array.from({ length: snap.open[w] - voor[w] }, (_, k) => `${w}:${voor[w] + k + 1}`));
  snap.lastSettledRunId = res.ritId;
  snap.nextRunId = Math.max(snap.nextRunId, res.ritId + 1);
  return { ok: true, snap, toegekend, boete, dubbel: false, record, eersteFinish, nieuweBaanOpen: geopend.length > 0, geopend };
}

// Koopt het volgende niveau van C, L of R voor een auto (standaard de gekozen): credits en niveau veranderen samen of helemaal niet.
// → {ok:true, snap, kost, niveau} of {ok:false, fout, snap}
export function koop(snap, onderdeel, autoId = snap.gekozenAuto) {
  if (!ONDERDELEN.includes(onderdeel)) return { ok: false, fout: 'onbekend onderdeel', snap };
  if (!eigen(snap.autos, autoId)) return { ok: false, fout: 'niet in bezit', snap };
  const upg = snap.autos[autoId];
  const niveau = upg[onderdeel];
  if (niveau >= MAX_NIVEAU) return { ok: false, fout: 'maximaal niveau', snap };
  const prijs = kost(niveau);
  if (snap.credits < prijs) return { ok: false, fout: 'te weinig credits', snap };
  snap.credits -= prijs;
  upg[onderdeel] = niveau + 1;
  return { ok: true, snap, kost: prijs, niveau: niveau + 1 };
}

// Koopt een auto (één keer); de nieuwe auto staat meteen klaar.
export function koopAuto(snap, autoId) {
  if (typeof autoId !== 'string' || !eigen(AUTO_PRIJS, autoId)) return { ok: false, fout: 'onbekende auto', snap };
  if (eigen(snap.autos, autoId)) return { ok: false, fout: 'al in bezit', snap };
  const prijs = AUTO_PRIJS[autoId];
  if (snap.credits < prijs) return { ok: false, fout: 'te weinig credits', snap };
  snap.credits -= prijs;
  snap.autos[autoId] = nulAuto();
  snap.pimp[autoId] = nulPimp();
  snap.gekozenAuto = autoId;
  return { ok: true, snap, kost: prijs };
}

export function kiesAuto(snap, autoId) {
  if (typeof autoId !== 'string' || !eigen(snap.autos, autoId)) return { ok: false, fout: 'niet in bezit', snap };
  snap.gekozenAuto = autoId;
  return { ok: true, snap };
}

export const upgradesVan = (snap, autoId = snap.gekozenAuto) => ({ ...(snap.autos[autoId] ?? nulAuto()) });

export function uitlegGezien(snap) {
  snap.uitleg13 = false;
  return snap;
}

export function uitleg14Gezien(snap) {
  snap.uitleg14 = false;
  return snap;
}
