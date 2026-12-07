// Proefrit: de 100 levels (5 werelden × 20). Deterministisch: geen Math.random, geen Date; toeval komt uit mulberry32
// met seed = wereldnummer × 1000 + levelnummer. Ontwerp: docs/levels-ontwerp.md en docs/ontwerp-1-3.md. Pure data, geen DOM.
// Importeert alleen banen.js (geen sim.js, anders een kringimport): de snelheidsschatting heeft eigen constanten die
// tests/levels.test.js met sim.js vergelijkt.
import { BANEN, seg, sinHelling, registreerBanen, baan } from './banen.js';

export { baan };
export const LEVELS_PER_WERELD = 20;
export const SLEUTEL_LEVEL = 5; // een finish op dit nummer opent ook level 1 van de volgende wereld
export const OUDE_IDS = { meetstrook: 'meetstrook:1', stuwdam: 'stuwdam:1', zoutvlakte: 'zoutvlakte:1', kloofbrug: 'kloofbrug:1' };

export const CONSTANTEN_SCHATTING = {
  k: 0.0012, wrijvingBasis: 0.45, wrijvingGrip: 0.6, remPerR: 0.15, maxV: 34, startBasis: 8, startKracht: 14,
  startPerL: 0.07, landingVerlies: 0.15, hardBasis: 7, hardPerC: 0.8, hardFactor: 0.5,
  botsFactor: 0.35, maxLat: 4, modder: 3.0, boost: 8.0,
};
const K = CONSTANTEN_SCHATTING;
const LIP_SIN = 0.2; // zoals in sim.js: zoveel sinus-helling erbij omlaag = lip

// hb = halve wegbreedte; l1 = lengte level 1; stap = extra meters per level; eerst/pool = bouwstenen (zie ontwerp).
const WERELD = {
  meetstrook: { naam: 'Meetstrook', nummer: 1, g: 9.81, hb: 3.0, grip: 1.0, l1: 70, stap: 9, eerst: 'versperring', pool: ['versperring', 'heuvel', 'schansje'] },
  stuwdam: { naam: 'Stuwdam', nummer: 2, g: 9.81, hb: 2.7, grip: 1.0, l1: 115, stap: 9, eerst: 'damklim', pool: ['damklim', 'versperring', 'afdaling'] },
  zoutvlakte: { naam: 'Zoutvlakte', nummer: 3, g: 9.81, hb: 2.4, grip: 1.0, l1: 150, stap: 9, glad: 0.55, eerst: 'glad', pool: ['glad', 'versperring', 'zigzag'] },
  kloofbrug: { naam: 'Kloofbrug', nummer: 4, g: 9.81, hb: 2.2, grip: 0.85, l1: 185, stap: 5, eerst: 'sprong', pool: ['sprong', 'versperring'] },
  ruimte: { naam: 'Ruimtesnelweg', nummer: 5, g: 3.5, hb: 3.0, grip: 0.9, l1: 160, stap: 9, eerst: 'sprong', pool: ['sprong', 'poort', 'versperring'] },
};
export const WERELDEN = Object.entries(WERELD).map(([id, w]) => ({ id, naam: w.naam, nummer: w.nummer, zwaartekracht: w.g }));

// Algemene bouwstenen en het levelnummer vanaf wanneer ze in de pool van elke wereld zitten.
const ALGEMEEN = { schansje: 2, smal: 3, modder: 4, boost: 6, poort: 7, dubbel: 9 };

// Moeilijkheidscurve (gelijk in alle werelden), per levelnummer: b = aantal bouwstenen, nieuw = verplichte introductie of
// combinatie (a>b = combinatie), rijen = muntrijen, bewegend = aantal bewegende versperringen (combinatie telt mee) met
// periode (s), tussen = lengte van het tussenstuk vóór elke bouwsteen. Tuning-levels (5, 10, 15, 20): alleen rijen.
export const CURVE = {
  1: { b: 1, nieuw: null, rijen: 1, bewegend: 0, periode: 0, tussen: [18, 24] },
  2: { b: 2, nieuw: 'schansje', rijen: 1, bewegend: 0, periode: 0, tussen: [18, 24] },
  3: { b: 2, nieuw: 'smal', rijen: 2, bewegend: 0, periode: 0, tussen: [18, 24] },
  4: { b: 3, nieuw: 'modder', rijen: 2, bewegend: 0, periode: 0, tussen: [16, 22] },
  5: { tuning: true, rijen: 2 },
  6: { b: 3, nieuw: 'boost', rijen: 2, bewegend: 0, periode: 0, tussen: [16, 22] },
  7: { b: 3, nieuw: 'poort', rijen: 3, bewegend: 0, periode: 0, tussen: [15, 20] },
  8: { b: 4, nieuw: 'bewegend', rijen: 3, bewegend: 1, periode: 6, tussen: [15, 20] },
  9: { b: 4, nieuw: 'dubbel', rijen: 3, bewegend: 1, periode: 6, tussen: [14, 19] },
  10: { tuning: true, rijen: 3 },
  11: { b: 4, nieuw: 'modder>schansje', rijen: 3, bewegend: 1, periode: 6, tussen: [14, 18] },
  12: { b: 5, nieuw: null, rijen: 4, bewegend: 1, periode: 6, tussen: [13, 18] },
  13: { b: 5, nieuw: null, rijen: 4, bewegend: 2, periode: 5, tussen: [13, 17] },
  14: { b: 5, nieuw: 'boost>sprong', rijen: 4, bewegend: 2, periode: 5, tussen: [12, 17] },
  15: { tuning: true, rijen: 4 },
  16: { b: 6, nieuw: null, rijen: 4, bewegend: 2, periode: 5, tussen: [12, 16] },
  17: { b: 6, nieuw: 'poort>bewegend', rijen: 5, bewegend: 2, periode: 4, tussen: [12, 16] },
  18: { b: 6, nieuw: null, rijen: 5, bewegend: 3, periode: 4, tussen: [12, 15] },
  19: { b: 7, nieuw: null, rijen: 5, bewegend: 3, periode: 4, tussen: [12, 15] },
  20: { tuning: true, rijen: 5 },
};
export const muntRijen = n => CURVE[n].rijen;

// E1: eis (C,L,R) per level 1 → 20 per wereld.
const EIS = {
  meetstrook: '000 000 000 000 001 001 001 001 001 021 021 021 021 021 023 023 023 023 023 043',
  stuwdam: '001 001 001 001 011 011 011 011 011 031 031 031 031 031 033 033 033 033 033 053',
  zoutvlakte: '011 011 011 011 012 012 012 012 012 014 014 014 014 014 034 034 034 034 034 036',
  kloofbrug: '012 012 012 012 112 112 112 112 112 132 132 132 132 132 332 332 332 332 332 532',
  ruimte: '112 112 112 112 122 122 122 122 122 322 322 322 322 322 352 352 352 352 352 362',
};
const eisVan = (wereld, nummer) => {
  const [C, L, R] = EIS[wereld].split(' ')[nummer - 1].split('').map(Number);
  return { C, L, R };
};

// E2: tuning-levels (nummer 5, 10, 15, 20): hint, sjabloon en maten.
const TUNING = {
  'meetstrook:5': { hint: 'R', sj: 'afstand', F: 192 },
  'meetstrook:10': { hint: 'L', sj: 'afstand', F: 237 },
  'meetstrook:15': { hint: 'R', sj: 'afstand', F: 283 },
  'meetstrook:20': { hint: 'L', sj: 'afstand', F: 333 },
  'stuwdam:5': { hint: 'L', sj: 'dam', A: 60, H: 9.55 },
  'stuwdam:10': { hint: 'L', sj: 'dam', A: 120, H: 8.35 },
  'stuwdam:15': { hint: 'R', sj: 'afstand', F: 308 },
  'stuwdam:20': { hint: 'L', sj: 'dam', A: 200, H: 8.5 },
  'zoutvlakte:5': { hint: 'R', sj: 'afstand', F: 281 },
  'zoutvlakte:10': { hint: 'R', sj: 'afstand', F: 330 },
  'zoutvlakte:15': { hint: 'L', sj: 'afstand', F: 388 },
  'zoutvlakte:20': { hint: 'R', sj: 'afstand', F: 439 },
  'kloofbrug:5': { hint: 'C', sj: 'val', dh: 2.79, D: 132 },
  'kloofbrug:10': { hint: 'L', sj: 'sprongT', G: 20.3 },
  'kloofbrug:15': { hint: 'C', sj: 'val', dh: 4.13, D: 170 },
  'kloofbrug:20': { hint: 'C', sj: 'val', dh: 5.73, D: 174 },
  'ruimte:5': { hint: 'L', sj: 'sprongR', G: 31.7 },
  'ruimte:10': { hint: 'C', sj: 'val', dh: 11.57, D: 186 },
  'ruimte:15': { hint: 'L', sj: 'sprongR', G: 46.9 },
  'ruimte:20': { hint: 'L', sj: 'sprongR', G: 52.6 },
};

// Muntrijen op de vier oude levels 1 (layout ongewijzigd): [s van de eerste munt, x].
const OUD_MUNTEN = { meetstrook: [30, 0], stuwdam: [80, 0], zoutvlakte: [44, 1.4], kloofbrug: [140, 0] };

const r1 = x => Math.round(x * 10) / 10;
const r2 = x => Math.round(x * 100) / 100;
const klem = (w, lo, hi) => (w < lo ? lo : w > hi ? hi : w);

// mulberry32, dezelfde functie als rnd() in view3d.js.
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- snelheidsschatting (gesloten vorm van de grondbeweging in sim.js) ----
const remkracht = (grip, sin, R, g) => (K.wrijvingBasis + K.wrijvingGrip * grip) / (1 + K.remPerR * R) + g * sin;
function rij(v, cp, ds) {
  const a = cp / K.k;
  const w = (v * v + a) * Math.exp(-2 * K.k * ds) - a;
  return w <= 0 ? 0 : Math.min(K.maxV, Math.sqrt(w));
}
// Snelheid aan het eind van de segmenten (0 = stilgevallen of de sprong haalt de opening niet).
// Landing wordt op dekhoogte aangenomen (alle gegenereerde sprongen landen op gelijke hoogte).
// zones: modder remt extra (zoals in sim.js), boost is een negatieve rem; een segment wordt op zonegrenzen opgesplitst.
export function schatSnelheid(segs, g, eis, p = 1, zones = []) {
  let v = Math.min(K.maxV, (K.startBasis + K.startKracht * p) * (1 + K.startPerL * eis.L));
  let s = 0;
  for (let i = 0; i < segs.length; i++) {
    const sg = segs[i];
    if (!sg.steun) continue;
    const van = Math.max(s, sg.sStart);
    if (sg.sEind <= van) continue;
    const cp = remkracht(sg.grip, sinHelling(sg), eis.R, g);
    let x = van;
    for (const z of zones) {
      if (z.sEind <= x || z.sStart >= sg.sEind) continue;
      const a = Math.max(z.sStart, x), b = Math.min(z.sEind, sg.sEind);
      if (a > x) v = rij(v, cp, a - x);
      v = rij(v, z.soort === 'modder' ? cp + K.modder / (1 + K.remPerR * eis.R) : cp - K.boost, b - a);
      x = b;
      if (v <= 0) return 0;
    }
    if (sg.sEind > x) v = rij(v, cp, sg.sEind - x);
    s = sg.sEind;
    if (v <= 0) return 0;
    const vol = segs[i + 1];
    if (vol && !vol.steun) {
      const sin = sinHelling(sg);
      const bereik = 2 * v * v * sin / g;
      if (!(sin > 0) || bereik < vol.sEind - vol.sStart) return 0;
      v *= v * sin > K.hardBasis + K.hardPerC * eis.C ? K.hardFactor : 1 - K.landingVerlies;
      s = vol.sStart + bereik;
    } else if (vol && sinHelling(sg) - sinHelling(vol) > LIP_SIN) { // schansje: lip met steun erna
      v *= v * sinHelling(sg) > K.hardBasis + K.hardPerC * eis.C ? K.hardFactor : 1 - K.landingVerlies;
    }
  }
  return v;
}

// ---- pen: bouwt segmenten achter elkaar; eindwaarden worden hergebruikt (aansluitcontrole gebruikt ===) ----
function pen(w) {
  const P = { s: 0, h: 0, segs: [], obs: [], zones: [], munten: [], ringen: [], namen: [], kansen: [], lip: -1e9 };
  P.weg = (len, dh = 0, grip = w.grip, steun = true, hb = w.hb) => {
    const s1 = r2(P.s + len), h1 = r2(P.h + dh);
    P.segs.push(seg(P.s, s1, P.h, h1, hb, grip, steun));
    P.s = s1; P.h = h1;
  };
  P.obstakel = (id, sStart, xMin, xMax, beweging) => P.obs.push({ id, sStart, sEind: r2(sStart + 2), xMin, xMax, hoogte: 1, ...(beweging ? { beweging } : {}) });
  P.zone = (id, soort, len) => { const sStart = P.s; P.weg(len); P.zones.push({ id, soort, sStart, sEind: P.s }); };
  P.kans = (klasse, s, x) => P.kansen.push({ klasse, s: r2(s), x: r2(x) }); // mogelijke muntrij (3 munten op s, s+3, s+6)
  return P;
}

// Versperring van de rand tot voorbij het midden; kant = -1 (links) of 1 (rechts). Geeft de vrije strook terug als x-midden.
function versperring(P, w, id, kant, nummer, reik = nummer >= 11 && w.hb >= 2.7 ? 0.6 : 0.3) {
  P.obstakel(id, P.s, kant < 0 ? -w.hb : -reik, kant < 0 ? reik : w.hb);
  return -kant * (reik + w.hb) / 2;
}

// ---- bouwstenen: elk krijgt (P, w, X) met X = { rng, nr, nummer, eis, zonder } en laat een vrij stuk achter ----
const BLOK = {
  versperring(P, w, X) {
    const kant = X.rng() < 0.5 ? -1 : 1;
    const s0 = P.s;
    const x = versperring(P, w, `v${X.nr}`, kant, X.nummer);
    P.kans(2, s0 - 9, x);
    P.weg(22);
  },
  zigzag(P, w, X) {
    const kant = X.rng() < 0.5 ? -1 : 1;
    const glad = X.nummer >= 11 && w.glad;
    versperring(P, w, `z${X.nr}a`, kant, X.nummer);
    P.weg(2);
    if (glad) { P.weg(8); P.weg(35, 0, w.glad); P.weg(10); } else P.weg(38);
    versperring(P, w, `z${X.nr}b`, -kant, X.nummer);
    P.weg(22);
  },
  glad(P, w, X) { P.weg(40 + Math.floor(X.rng() * 21), 0, w.glad); },
  heuvel(P) { P.weg(15, 1.5); P.weg(10); P.weg(15, -1.5); },
  damklim(P, w, X) {
    const dh = 2 + Math.floor(X.rng() * 3);
    if (P.h + dh > 8) return BLOK.afdaling(P, w, X, 'afdaling');
    P.weg(r2(5.5 * dh), dh);
  },
  afdaling(P, w, X, naam) {
    const h = P.h;
    if (h > 0) { P.weg(r2(10 * h), -h); return naam; }
    return BLOK.versperring(P, w, X) ?? 'versperring';
  },
  poort(P, w, X) {
    const s0 = P.s;
    const c = [-1, 0, 1][Math.floor(X.rng() * 3)] * Math.max(0, w.hb - 2.05);
    P.obstakel(`p${X.nr}-l`, s0, -w.hb, r2(c - 1.3));
    P.obstakel(`p${X.nr}-r`, s0, r2(c + 1.3), w.hb);
    P.kans(2, s0 - 9, c);
    P.weg(22);
  },
  schansje(P, w) {
    const dh = w.g < 5 ? 0.6 : 1.0;
    P.weg(4, dh); P.lip = P.s; P.weg(10, -dh); P.weg(15);
  },
  smal(P, w, X) {
    if (P.s < P.lip + 60) P.weg(r2(P.lip + 60 - P.s)); // geen smal stuk binnen 60 m na een lip
    const hbT = r2((w.hb + 1.4) / 2), len = 15 + Math.floor(X.rng() * 11);
    P.weg(6, 0, w.grip, true, hbT);
    const s0 = P.s;
    P.weg(len, 0, w.grip, true, 1.4);
    P.kans(1, s0 + len / 2 - 3, 0);
    P.weg(6, 0, w.grip, true, hbT);
  },
  modder(P, w, X, naam, lengte) {
    const len = lengte ?? 10 + Math.floor(X.rng() * 11);
    if (X.vlak) P.weg(len); else P.zone(`z${X.nr}`, 'modder', len);
    P.weg(10);
  },
  boost(P, w, X) { P.zone(`z${X.nr}`, 'boost', 6); P.weg(8); },
  bewegend(P, w, X) {
    const wb = r2(Math.min(2.0, 2 * w.hb - 3.2));
    const fase = Math.floor(X.rng() * 4) / 4;
    P.obstakel(`b${X.nr}`, P.s, r2(-wb / 2), r2(wb / 2), { slag: r2(w.hb - wb / 2 - 0.2), periode: CURVE[X.nummer].periode, fase });
    P.weg(22);
  },
  dubbel(P, w, X) {
    const kant = X.rng() < 0.5 ? -1 : 1;
    versperring(P, w, `d${X.nr}a`, kant, X.nummer, 0.3);
    P.weg(18); // spec 16 m; 2 m extra zodat ook een wagen met alles vol (±33 m/s) nog van strook kan wisselen
    versperring(P, w, `d${X.nr}b`, -kant, X.nummer, 0.3);
    P.weg(22);
  },
  sprong(P, w, X) {
    const hs = w.g < 5 ? 1.45 : 2.45;
    const sin = hs / Math.hypot(12, hs);
    const lo = w.g < 5 ? 8 : 4, hi = w.g < 5 ? 30 : 12;
    const proef = P.segs.concat(seg(P.s, r2(P.s + 12), P.h, r2(P.h + hs), w.hb, w.grip));
    const bereik = 2 * schatSnelheid(proef, w.g, X.eis, 1, P.zones) ** 2 * sin / w.g;
    if (bereik < 2 * lo) { P.weg(12 + lo + 25 + 30); return 'vlak'; }
    const G = klem(r1(0.5 * bereik), lo, hi);
    const sSchans = P.s;
    P.weg(12, hs); P.lip = P.s;
    const vTop = schatSnelheid(P.segs, w.g, X.eis, 1, P.zones);
    // landingsdek voor de beste speler: alles vol (6 gekocht + 2 bonus) en eventueel een boostpijl ervoor; terugval: kleiner dek (landt dan op de afdaling)
    const dek = X.dek === 'eis' ? X.eis : { C: X.dek, L: X.dek, R: X.dek };
    const bereikMax = 2 * schatSnelheid(P.segs, w.g, dek, 1, P.zones) ** 2 * sin / w.g;
    P.weg(G, 0, 0, false);
    P.weg(r2(Math.max(25, bereikMax - G + 10)));
    if (w.g < 5) P.ringen.push({ s: r2(sSchans + 12 + G / 2), y: r2(hs + 0.8 * (vTop * sin) ** 2 / (2 * w.g)), straal: 2.2 });
    P.weg(30, -hs);
  },
};
// Combinaties: twee bouwstenen direct achter elkaar, zonder tussenstuk ertussen.
const COMBO = {
  'modder>schansje': (P, w, X) => { BLOK.modder(P, w, X, 'modder', 12); BLOK.schansje(P, w, X); },
  'boost>sprong': (P, w, X) => { BLOK.boost(P, w, X); return BLOK.sprong(P, w, X); },
  'boost>schansje': (P, w, X) => { BLOK.boost(P, w, X); BLOK.schansje(P, w, X); },
  'poort>bewegend': (P, w, X) => { BLOK.poort(P, w, X); BLOK.bewegend(P, w, { ...X, nr: `${X.nr}b` }); },
};

// ---- plan: welke bouwstenen komen in een gewoon level en in welke volgorde ----
const isZoneBlok = naam => naam.startsWith('modder') || naam.startsWith('boost');
function kiesPlan(wid, w, n, rng) {
  const c = CURVE[n];
  const plan = [{ naam: w.eerst, vast: true }];
  let nieuw = c.nieuw;
  if (wid === 'ruimte' && n === 1) nieuw = 'poort';
  if (nieuw === 'boost>sprong' && w.eerst !== 'sprong') nieuw = 'boost>schansje';
  if (nieuw && nieuw !== 'bewegend') plan.push({ naam: nieuw, vast: true });
  for (let i = 0; i < c.bewegend - (nieuw === 'poort>bewegend' ? 1 : 0); i++) plan.push({ naam: 'bewegend', vast: true });
  const b = wid === 'ruimte' && n === 1 ? 2 : c.b;
  const tel = {};
  for (const p of plan) for (const d of p.naam.split('>')) tel[d] = (tel[d] ?? 0) + 1;
  const pool = [];
  for (const naam of w.pool) pool.push(naam, naam);
  for (const [naam, vanaf] of Object.entries(ALGEMEEN)) if (n >= vanaf) pool.push(naam);
  while (plan.length < b) {
    const kandidaten = pool.filter(naam => (tel[naam] ?? 0) < 2 && !(naam === 'zigzag' && n < 6) && !(naam === 'smal' && n < 3));
    const naam = kandidaten[Math.floor(rng() * kandidaten.length)];
    tel[naam] = (tel[naam] ?? 0) + 1;
    plan.push({ naam, vast: false });
  }
  // Volgorde: kenmerkende bouwsteen, dan alle bewegende versperringen (die hebben een hoge, voorspelbare snelheid nodig, dus niet vlak
  // na een landing), dan de introductie/combinatie, dan de rest door elkaar; nooit twee zones achter elkaar.
  const bew = plan.filter((p, i) => i > 0 && /bewegend/.test(p.naam));
  const intro = plan.filter((p, i) => i > 0 && p.vast && !/bewegend/.test(p.naam));
  const rest = plan.filter((p, i) => i > 0 && !p.vast);
  const kop = [plan[0], ...bew, ...intro];
  let beste = null;
  for (let poging = 0; poging < 12; poging++) {
    const schud = rest.slice();
    for (let i = schud.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [schud[i], schud[j]] = [schud[j], schud[i]]; }
    const volgorde = kop.concat(schud);
    beste = volgorde;
    if (!volgorde.some((p, i) => i > 0 && isZoneBlok(p.naam) && isZoneBlok(volgorde[i - 1].naam))) break;
  }
  // Een lip als laatste bouwsteen laat een snelle wagen in de lage zwaartekracht over de finish vliegen: dan een ander blok laatst.
  if (w.g < 5 && /schansje$/.test(beste[beste.length - 1].naam)) {
    const j = beste.findIndex(p => !/schansje$/.test(p.naam));
    if (j >= 0) [beste[j], beste[beste.length - 1]] = [beste[beste.length - 1], beste[j]];
  }
  return beste;
}

// Eén gewoon level van een plan. T = doellengte (0 = alleen de minimale uitloop); zonder.modder = modderzones als vlak.
function bouwGewoon(wid, w, nummer, eis, seed, plan, T, opt) {
  const rng = mulberry(seed * 7 + 13);
  const c = CURVE[nummer];
  const P = pen(w);
  P.namen.push('aanloop');
  P.weg(25);
  let nr = 0, modderNr = 0;
  const modderTotaal = plan.filter(p => /^modder/.test(p.naam)).length;
  for (let { naam: gepland } of plan) {
    const [a, b] = opt.kort ? c.tussen.map(x => Math.max(10, x - 2)) : c.tussen;
    const s0 = P.s;
    P.weg(a + Math.floor(rng() * (b - a + 1))); P.namen.push('vlak');
    const xs = /^bewegend/.test(gepland) ? [-(w.hb - 1), w.hb - 1] : [-(w.hb - 1), 0, w.hb - 1]; // vóór een bewegende versperring niet in het midden
    P.kans(3, s0 + 0.5, xs[Math.floor(rng() * xs.length)]);
    nr++;
    const isModder = /^modder/.test(gepland);
    const X = { rng, nr, nummer, eis, vlak: isModder && ++modderNr > modderTotaal - (opt.zonder ?? 0), dek: opt.dek };
    let naam = opt.schansje && gepland === 'boost>sprong' ? 'boost>schansje' : gepland;
    gepland = naam;
    const sBlok = P.s;
    const uitkomst = COMBO[gepland] ? COMBO[gepland](P, w, X) : BLOK[gepland](P, w, X, gepland);
    if (/^(versperring|poort|dubbel|zigzag)$/.test(gepland)) P.kans(3, sBlok + 10, [-(w.hb - 1), 0, w.hb - 1][Math.floor(rng() * 3)]); // rij in de vrije uitloop erna
    if (typeof uitkomst === 'string') naam = uitkomst;
    if (COMBO[gepland]) P.namen.push(...gepland.split('>')); else P.namen.push(naam);
  }
  P.namen.push('uitloop');
  P.weg(Math.max(25, T - P.s));
  return P;
}

// Munten: rijen van 3 (3 m uit elkaar). Volgorde: (1) smal stuk, (2) vlak vóór een vaste versperring, (3) tussenstuk.
function plaatsMunten(P, aantalRijen) {
  const gekozen = [];
  for (const k of P.kansen.slice().sort((p, q) => p.klasse - q.klasse || p.s - q.s)) {
    if (gekozen.length >= aantalRijen) break;
    if (k.s < 1 || k.s + 6 > P.s - 1 || gekozen.some(g => Math.abs(g.s - k.s) < 9)) continue;
    gekozen.push(k);
  }
  zetMunten(P, gekozen);
}
function zetMunten(P, rijen) {
  let i = 0;
  for (const r of rijen.slice().sort((p, q) => p.s - q.s)) for (let j = 0; j < 3; j++) P.munten.push({ id: `m${++i}`, s: r2(r.s + 3 * j), x: r.x });
}

// Tuning-levels: rijen op x = 0 verdeeld over de vlakke delen van het wegdek (niet boven een opening, niet vlak voor of na een lip).
function plaatsTuningMunten(P, aantalRijen) {
  const verboden = [];
  P.segs.forEach((g, i) => {
    const v = P.segs[i + 1];
    if (v && (!v.steun || sinHelling(g) - sinHelling(v) > LIP_SIN)) verboden.push([g.sEind - 8, g.sEind + 15]);
  });
  const kandidaten = [];
  for (const g of P.segs) {
    if (!g.steun || sinHelling(g) !== 0) continue;
    for (let s = g.sStart + 2; s + 6 <= g.sEind - 2; s += 12) if (!verboden.some(([a, b]) => s + 6 > a && s < b)) kandidaten.push({ s: r2(s), x: 0 });
  }
  const gekozen = [];
  const n = Math.min(aantalRijen, kandidaten.length);
  for (let i = 0; i < n; i++) gekozen.push(kandidaten[n === 1 ? 0 : Math.round(i * (kandidaten.length - 1) / (n - 1))]);
  zetMunten(P, gekozen);
}

function bouwTuning(wid, w, nummer, t) {
  const P = pen(w);
  const g = w.g;
  if (t.sj === 'afstand') {
    if (w.glad) { P.weg(25); P.weg(t.F - 50, 0, w.glad); P.weg(25); } else P.weg(t.F);
    P.namen.push('afstand');
  } else if (t.sj === 'dam') {
    P.weg(t.A); P.weg(r2(4 * t.H), t.H); P.weg(30);
    P.namen.push('dam');
  } else if (t.sj === 'sprongT' || t.sj === 'sprongR') {
    const ruimte = t.sj === 'sprongR';
    const hs = ruimte ? 1.45 : 2.45;
    P.weg(30); P.weg(12, hs); P.weg(t.G, 0, 0, false);
    const sin = hs / Math.hypot(12, hs);
    if (ruimte) {
      const v = schatSnelheid(P.segs.slice(0, 2), g, eisVan(wid, nummer));
      P.ringen.push({ s: r2(42 + t.G / 2), y: r2(hs + 0.8 * (v * sin) ** 2 / (2 * g)), straal: 2.2 });
      P.weg(60);
    } else { P.weg(40); P.weg(30, -hs); P.weg(30); }
    P.namen.push('sprong');
  } else { // val: vlak afstapje zonder schans
    P.h = t.dh; P.weg(40);
    P.weg(3, 0, 0, false);
    P.h = 0; P.weg(t.D);
    P.namen.push('val');
  }
  plaatsTuningMunten(P, CURVE[nummer].rijen);
  return P;
}

function levelObject(wid, w, nummer, P, extra) {
  const lengteM = P.s;
  return {
    id: `${wid}:${nummer}`, wereld: wid, nummer, naam: `${w.naam} ${nummer}`,
    lengteM, spawnX: 0, finishS: lengteM, finishBreedte: 2 * w.hb,
    segmenten: P.segs, obstakels: P.obs, zones: P.zones, munten: P.munten, zwaartekracht: w.g,
    eis: eisVan(wid, nummer), hint: null, ringen: P.ringen,
    seed: w.nummer * 1000 + nummer, decorSeed: w.nummer * 1000 + nummer, bouwstenen: P.namen,
    ...extra,
  };
}

function oudLevel(wid, w) {
  const oud = JSON.parse(JSON.stringify(BANEN.find(b => b.id === wid)));
  const [s0, x] = OUD_MUNTEN[wid];
  return {
    id: `${wid}:1`, wereld: wid, nummer: 1, naam: `${w.naam} 1`,
    lengteM: oud.lengteM, spawnX: oud.spawnX, finishS: oud.finishS, finishBreedte: oud.finishBreedte,
    segmenten: oud.segmenten, obstakels: oud.obstakels, zones: [], munten: [0, 1, 2].map(j => ({ id: `m${j + 1}`, s: s0 + 3 * j, x })),
    zwaartekracht: w.g,
    eis: eisVan(wid, 1), hint: null, ringen: [],
    seed: w.nummer * 1000 + 1, decorSeed: oud.lengteM * 7919 + wid.length, bouwstenen: ['oud'],
  };
}

// Levels die niet met de volle curve gehaald werden (diagnose voor de validator): id → { weg (losse bouwstenen weg), stap (0 = volle curve), v (geschatte finishsnelheid) }.
export let TERUGVAL = {};

// variant > 0: andere trekking (alleen om te voorkomen dat twee opeenvolgende levels dezelfde bouwstenen krijgen).
function gewoonLevel(wid, w, nummer, variant = 0) {
  const eis = eisVan(wid, nummer);
  const seed = w.nummer * 1000 + nummer;
  const T = w.l1 + w.stap * (nummer - 1);
  const plan = kiesPlan(wid, w, nummer, mulberry(seed * 31 + 5 + variant * 977));
  let P;
  // Terugval als de schatting onder 5 m/s op de finish blijft: kortere uitloop, modder als vlak, dan de laatste losse bouwsteen weg.
  for (let weg = 0; ; weg++) {
    const huidig = plan.slice();
    for (let k = 0; k < weg; k++) { const i = huidig.map(p => p.vast).lastIndexOf(false); if (i >= 0) huidig.splice(i, 1); }
    // Eerst alles korter/kleiner, dan een losse bouwsteen weg; pas als er niets meer weg kan worden modderzones als vlak (vanaf de laatste),
    // omdat de modder een introductie is die in beeld moet blijven.
    const m = huidig.filter(p => /^modder/.test(p.naam)).length;
    const stappen = [{ doel: T, dek: 8 }, { doel: 0, dek: 8 }, { doel: 0, dek: 6 }, { doel: 0, dek: 'eis' },
      { doel: 0, dek: 'eis', kort: true }, { doel: 0, dek: 'eis', kort: true, schansje: true }];
    const alles = !huidig.some(p => !p.vast) || weg >= plan.length;
    if (alles) for (let k = 1; k <= m; k++) stappen.push({ doel: 0, zonder: k, dek: 'eis', kort: true, schansje: true });
    for (const opt of stappen) {
      const { doel } = opt;
      P = bouwGewoon(wid, w, nummer, eis, seed + variant * 100000, huidig, doel, opt);
      const v = schatSnelheid(P.segs, w.g, eis, 1, P.zones);
      if (v >= 5 || (alles && stappen.indexOf(opt) === stappen.length - 1)) { // de laatste stap laat de validator oordelen
        if (weg || stappen.indexOf(opt)) TERUGVAL[`${wid}:${nummer}`] = { weg, stap: stappen.indexOf(opt), v: r1(v) };
        return metMunten(wid, w, nummer, P);
      }
    }
  }
}
function metMunten(wid, w, nummer, P) {
  plaatsMunten(P, CURVE[nummer].rijen);
  return levelObject(wid, w, nummer, P);
}

export function genereerLevels() {
  const lijst = [];
  TERUGVAL = {};
  for (const [wid, w] of Object.entries(WERELD)) {
    let vorig = null; // bouwstenen van het vorige gewone level
    for (let n = 1; n <= LEVELS_PER_WERELD; n++) {
      const t = TUNING[`${wid}:${n}`];
      let l;
      if (t) l = levelObject(wid, w, n, bouwTuning(wid, w, n, t), { hint: t.hint });
      else if (n === 1 && Object.hasOwn(OUDE_IDS, wid)) l = oudLevel(wid, w);
      else {
        l = gewoonLevel(wid, w, n);
        for (let variant = 1; vorig && variant < 8 && JSON.stringify(l.bouwstenen) === vorig; variant++) l = gewoonLevel(wid, w, n, variant);
      }
      vorig = t || l.bouwstenen[0] === 'oud' ? null : JSON.stringify(l.bouwstenen);
      lijst.push(l);
    }
  }
  return lijst;
}

export const LEVELS = genereerLevels();
registreerBanen(LEVELS);

export const levelId = (wereldId, nummer) => `${wereldId}:${nummer}`;
export function ontleedId(id) {
  if (typeof id !== 'string') return null;
  if (Object.hasOwn(OUDE_IDS, id)) return { wereld: id, nummer: 1 };
  const m = /^([a-z]+):([1-9]\d?)$/.exec(id);
  return m && Object.hasOwn(WERELD, m[1]) && Number(m[2]) <= LEVELS_PER_WERELD ? { wereld: m[1], nummer: Number(m[2]) } : null;
}
export const wereldVan = id => ontleedId(id)?.wereld ?? null;
export function volgendLevelId(id) {
  const o = ontleedId(id);
  return o && o.nummer < LEVELS_PER_WERELD ? levelId(o.wereld, o.nummer + 1) : null;
}
export const levelLijst = wereldId => LEVELS.filter(l => l.wereld === wereldId);
