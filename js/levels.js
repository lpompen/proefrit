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
  voertuigKlap: 0.6, pionKlap: 0.85, kuilBasis: 0.80, kuilPerR: 0.02, kuilMax: 0.95, olieRem: 0.95, slipDuur: 0.8, slipPerR: 0.1, slipV: 2.2,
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

// 1.4 (docs/ontwerp-1-4.md): nieuw14 = introductie, lang = verplichte lange blokken (a>b = combinatie), overlays = verplichte
// hindernissen met de introductie vooraan. Tuning-level 20 op een sprong- of valbaan krijgt een derde flitser in plaats van het gat.
const CURVE14 = {
  2: { nieuw14: 'kuil', overlays: ['kuil'] },
  3: { nieuw14: 'kapot', overlays: ['kapot', 'kuil'] },
  4: { nieuw14: 'flitser', overlays: ['flitser', 'kuil', 'kapot'] },
  6: { nieuw14: 'gat', overlays: ['gat', 'kapot', 'kapot', 'kuil', 'flitser'] },
  7: { nieuw14: 'olie', overlays: ['olie', 'kapot', 'gat', 'kuil', 'flitser'] },
  8: { nieuw14: 'langzaam', lang: ['langzaam'], overlays: ['gat', 'olie', 'kapot', 'flitser'] },
  9: { nieuw14: 'werk', lang: ['werk'], overlays: ['kapot', 'gat', 'olie', 'flitser'] },
  11: { nieuw14: 'tegen', lang: ['tegen'], overlays: ['kapot', 'olie', 'gat', 'kuil', 'flitser', 'flitser'] },
  12: { nieuw14: 'rots', lang: ['langzaam'], overlays: ['rots', 'kapot', 'gat', 'olie', 'flitser', 'flitser'] },
  13: { nieuw14: 'zwaai', lang: ['werk'], overlays: ['zwaai', 'gat-midden', 'kapot', 'rots', 'olie', 'flitser'] },
  14: { nieuw14: 'inhalen', lang: ['langzaam>tegen'], overlays: ['gat-midden', 'olie', 'rots', 'kapot', 'flitser', 'flitser'] },
  15: { overlays: ['flitser'] },
  16: { nieuw14: 'werk>gat', lang: ['werk>gat'], overlays: ['gat-midden', 'kapot', 'olie', 'rots', 'flitser', 'zwaai'] },
  17: { nieuw14: 'rolrots', lang: ['tegen'], overlays: ['rots', 'olie>kapot', 'gat-midden', 'flitser', 'flitser', 'zwaai'] },
  18: { lang: ['langzaam', 'tegen'], overlays: ['gat-midden', 'kapot', 'rots', 'kuil', 'flitser', 'flitser', 'zwaai'] },
  19: { lang: ['langzaam>tegen', 'werk'], overlays: ['gat-midden', 'kapot', 'olie', 'rots', 'flitser', 'zwaai', 'zwaai'] },
  20: { overlays: ['gat', 'flitser', 'flitser'] },
};
for (const [nr, c] of Object.entries(CURVE)) {
  const n = Number(nr), x = CURVE14[n] ?? {}, overlays = x.overlays ?? [];
  Object.assign(c, {
    nieuw14: x.nieuw14 ?? null, lang: x.lang ?? [], overlays, h: overlays.flatMap(o => o.split('>')).length,
    flitsers: overlays.filter(o => o === 'flitser' || o === 'zwaai').length, zwaai: overlays.filter(o => o === 'zwaai').length,
    dekking: n <= 9 ? 0.5 : n <= 14 ? 0.6 : 0.65, sluis: n <= 12 ? 2.2 : n <= 16 ? 2.0 : 1.8, gatLengte: n <= 12 ? 3 : 4,
    olieLengte: n <= 12 ? 6 : 8, vLangzaam: n <= 12 ? 6 : 7, vTegen: n <= 14 ? -8 : -10, afstand: n <= 7 ? 14 : n <= 12 ? 12 : 10,
  });
}
// Lange blokken in de algemene pool vanaf hun introductie, hoogstens één van elk per level.
const LANG_VANAF = { langzaam: 8, werk: 9, tegen: 11 };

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
    } else if (vol && sinHelling(sg) - sinHelling(vol) > LIP_SIN) { // schansje: lip met steun erna; een snelle wagen valt de hele schanshoogte
      const impact = Math.hypot(v * sinHelling(sg), Math.sqrt(2 * g * Math.max(0, sg.eindhoogte - sg.starthoogte)));
      v *= impact > K.hardBasis + K.hardPerC * eis.C ? K.hardFactor : 1 - K.landingVerlies;
    }
  }
  return v;
}

// ---- pen: bouwt segmenten achter elkaar; eindwaarden worden hergebruikt (aansluitcontrole gebruikt ===) ----
function pen(w) {
  const P = { s: 0, h: 0, segs: [], obs: [], zones: [], munten: [], ringen: [], namen: [], kansen: [], lip: -1e9, gaten: [], flitsers: [], vlekken: [], hindernissen: [], lang: [], haz: [] };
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
  // ---- 1.4: lange blokken (60 m vlak) ----
  langzaam(P, w, X) {
    const k = X.kant ?? (X.rng() < 0.75 ? 1 : -1);
    const s0 = P.s, sVan = r2(s0 + 10), sTot = r2(sVan + 30), x = { xMin: k > 0 ? -0.2 : -2, xMax: k > 0 ? 2 : 0.2 };
    P.obs.push({ id: `l${X.nr}`, soort: 'langzaam', sStart: r2(sVan - 2.25), sEind: r2(sVan + 2.25), ...x, hoogte: 2, rijden: { v: CURVE[X.nummer].vLangzaam, sVan, sTot, herhaal: false, fase: 0 } });
    P.haz.push({ a: r2(sVan - 2.25), b: r2(sTot + 2.25), vrij: vrijeStrook(w.hb, [[x.xMin, x.xMax]], RAND) });
    P.weg(60);
    P.lang.push([s0, P.s]);
  },
  tegen(P, w, X) {
    const s0 = P.s, sVan = r2(s0 + 55), sTot = r2(s0 + 5);
    [0, 0.5].forEach((fase, i) => {
      const mid = sVan - fase * 50;
      P.obs.push({ id: `t${X.nr}${'ab'[i]}`, soort: 'tegen', sStart: r2(mid - 1.8), sEind: r2(mid + 1.8), xMin: -1.7, xMax: 0.1, hoogte: 1.4, rijden: { v: CURVE[X.nummer].vTegen, sVan, sTot, herhaal: true, fase } });
    });
    P.haz.push({ a: r2(sTot - 1.8), b: r2(sVan + 1.8), vrij: vrijeStrook(w.hb, [[-1.7, 0.1]], RAND) });
    P.weg(60);
    P.lang.push([s0, P.s]);
  },
  werk(P, w, X, naam, sleuf) {
    const k = X.rng() < 0.5 ? -1 : 1, s0 = P.s, D = CURVE[X.nummer].sluis, rand = w.hb - 0.3;
    const blok = (id, soort, s, len, x, hoogte) => P.obs.push({ id: `w${X.nr}-${id}`, soort, sStart: r2(s0 + s), sEind: r2(s0 + s + len), ...x, hoogte });
    let i = 0;
    const pion = (s, x) => blok(`p${++i}`, 'pion', s, 0.5, { xMin: r2(x - 0.25), xMax: r2(x + 0.25) }, 0.7);
    for (let j = 0; j < 5; j++) pion(2 * j, k * (rand - (rand - 0.2) * j / 4));
    blok('hek', 'hek', 10, 30, kant(k, 0.1, 0.4), 1);
    blok('graaf', 'kapot', 20, 4, kant(k, w.hb / 2 - 0.7, w.hb / 2 + 1.1), 1.4);
    const sluis = 0.4 + D < w.hb - 0.25; // anders is de weg zelf de sluis
    if (sluis) for (let s = 28; s <= 38; s += 2) pion(s, -k * (0.4 + D));
    for (let j = 0; j < 3; j++) pion(40 + 2 * j, k * (0.2 + (rand - 0.2) * j / 2));
    if (sleuf) P.gaten.push({ id: `w${X.nr}-sleuf`, sStart: r2(s0 + 26), sEind: r2(s0 + 32), ...kant(k, 0.5, w.hb - 0.2) });
    const open = kant(-k, 0.05, sluis ? D + 0.15 : w.hb);
    P.haz.push({ a: s0, b: r2(s0 + 44.5), vrij: [[open.xMin + (open.xMin <= -w.hb ? RAND : 0.45), open.xMax - (open.xMax >= w.hb ? RAND : 0.45)]] });
    P.weg(60);
    P.lang.push([s0, P.s]);
  },
};
// Combinaties: twee bouwstenen direct achter elkaar, zonder tussenstuk ertussen.
const COMBO = {
  'modder>schansje': (P, w, X) => { BLOK.modder(P, w, X, 'modder', 12); BLOK.schansje(P, w, X); },
  'boost>sprong': (P, w, X) => { BLOK.boost(P, w, X); return BLOK.sprong(P, w, X); },
  'boost>schansje': (P, w, X) => { BLOK.boost(P, w, X); BLOK.schansje(P, w, X); },
  'poort>bewegend': (P, w, X) => { BLOK.poort(P, w, X); BLOK.bewegend(P, w, { ...X, nr: `${X.nr}b` }); },
  'langzaam>tegen': (P, w, X) => { BLOK.langzaam(P, w, { ...X, kant: 1 }); P.weg(25); BLOK.tegen(P, w, X); }, // inhalen
  'werk>gat': (P, w, X) => { BLOK.werk(P, w, X, 'werk', true); },
};

// ---- 1.4: overlays (kuil, kapotte auto, gat, olie, flitser, vallende rots) op bestaande vlakke stukken ----
const RAND = 0.45; // halve wagenbreedte
const ROTS = { meetstrook: 'krat', stuwdam: 'rots', zoutvlakte: 'krat', kloofbrug: 'rots', ruimte: 'meteoor' };

// Vrije stroken voor het wagenmidden: de weg min de vakken [xMin, xMax] (pad = halve wagen bij botsboxen, 0 bij oppervlakken).
// Een kier smaller dan 0,3 m telt niet als strook.
export function vrijeStrook(hb, vakken, pad = 0) {
  let vrij = [[-hb + RAND, hb - RAND]];
  for (const [a, b] of vakken) vrij = vrij.flatMap(([lo, hi]) => [[lo, Math.min(hi, a - pad)], [Math.max(lo, b + pad), hi]]).filter(([lo, hi]) => hi > lo);
  return vrij.filter(([lo, hi]) => hi - lo >= 0.3);
}
// Zijsprong-regel: benodigde afstand (m) als de wagen tussen twee hindernissen van kant moet wisselen. Gerekend vanaf elke
// strook van de eerste (strenger dan "dichtstbijzijnde punten": ook wie de andere kant koos, moet er nog langs kunnen).
export function zijsprong(a, b, grip) {
  let dx = 0;
  for (const [p, q] of a) if (b.length) dx = Math.max(dx, Math.min(...b.map(([r, s]) => Math.max(0, r - q, p - s))));
  return dx > 1e-9 ? Math.ceil(34 * dx / (3.4 * grip)) + 2 : 0;
}
// Bij een zwaaiende straal rijdt de wagen langs een van beide randen.
export const zijkanten = hb => [[-hb + RAND, -hb + RAND + 0.3], [hb - RAND - 0.3, hb - RAND]];
const kant = (k, van, tot) => ({ xMin: r2(Math.min(k * van, k * tot)), xMax: r2(Math.max(k * van, k * tot)) });

// Geschatte rit-tijd (s) waarop Bolletje met de eis (p = 1, zonder botsing) op s is; voor de fase van een zwaaiende flitser.
// Eén keer per baan uitgerekend (tabel van [s, t]); daarna opzoeken.
function tijdOp(P, w, eis, s) {
  P.tijden ??= tijdTabel(P, w, eis);
  let lo = 0, hi = P.tijden.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (P.tijden[m][0] < s) lo = m + 1; else hi = m; }
  return P.tijden[lo][1];
}
function tijdTabel(P, w, eis) {
  const tabel = [[0, 0]];
  let v = Math.min(K.maxV, (K.startBasis + K.startKracht) * (1 + K.startPerL * eis.L)), x = 0, t = 0, i = 0;
  const dt = 1 / 30;
  while (x < P.s && t < 60) {
    while (P.segs[i + 1] && x >= P.segs[i].sEind) { // lip: landingsverlies zoals in de snelheidsschatting
      const a = P.segs[i], b = P.segs[++i];
      if (a.steun && (!b.steun || sinHelling(a) - sinHelling(b) > LIP_SIN)) {
        const impact = Math.hypot(v * sinHelling(a), Math.sqrt(2 * w.g * Math.max(0, a.eindhoogte - a.starthoogte)));
        v *= impact > K.hardBasis + K.hardPerC * eis.C ? K.hardFactor : 1 - K.landingVerlies;
      }
    }
    const g = P.segs[i];
    if (g.steun) {
      const z = P.zones.find(q => x >= q.sStart && x < q.sEind);
      const extra = !z ? 0 : z.soort === 'boost' ? K.boost : -K.modder / (1 + K.remPerR * eis.R);
      v = klem(v + (extra - remkracht(g.grip, sinHelling(g), eis.R, w.g) - K.k * v * v) * dt, 2, K.maxV);
    }
    x += v * dt; t += dt;
    tabel.push([x, t]);
  }
  return tabel;
}
// Fase waarbij tijdens de doorrit minstens één kant van de zwaaiende straal donker blijft, of null.
function kiesFase(P, w, eis, s, breedte, beweging, eerste) {
  const aan = tijdOp(P, w, eis, s), uit = tijdOp(P, w, eis, s + 12);
  for (const marge of [0.8, 0.5, 0.3, 0.15]) { // liefst een fase die ook bij een afwijkende aankomsttijd goed is
    for (let i = 0; i < 4; i++) {
      const fase = ((eerste + i) % 4) / 4;
      let links = true, rechts = true;
      for (let t = aan - marge; t <= uit + marge; t += 0.05) {
        const d = beweging.slag * Math.sin(2 * Math.PI * (t / beweging.periode + fase));
        if (d + breedte / 2 >= w.hb - 0.5) rechts = false;
        if (d - breedte / 2 <= -(w.hb - 0.5)) links = false;
      }
      if (links || rechts) return { fase, kant: rechts ? 1 : -1 };
    }
  }
  return null;
}

// Eén overlay-onderdeel: lengte, vrije strook (voor de zijsprong-regel) en voeg(s) om hem op s te zetten.
function maakOverlay(P, wid, w, nummer, eis, type, nr, k, rng) {
  const c = CURVE[nummer], hb = w.hb;
  const vak = (soort, len, x, pad, voeg) => ({ type: soort, len, vrij: vrijeStrook(hb, [[x.xMin, x.xMax]], pad), voeg });
  if (type === 'kuil') {
    const aantal = 2 + Math.floor(rng() * 2), kies = () => 0.8 + rng() * (hb - 1.6);
    const c0 = kies(), c1 = rng() < 0.5 ? c0 : kies();
    const rij = Array.from({ length: aantal }, (_, i) => kant(k, c0 + (c1 - c0) * i / (aantal - 1) - 0.5, c0 + (c1 - c0) * i / (aantal - 1) + 0.5));
    return vak('kuil', r2(1.2 + 2.5 * (aantal - 1)), { xMin: Math.min(...rij.map(x => x.xMin)), xMax: Math.max(...rij.map(x => x.xMax)) }, 0,
      s => rij.forEach((x, i) => P.vlekken.push({ id: `u${nr}-${i + 1}`, soort: 'kuil', sStart: r2(s + 2.5 * i), sEind: r2(s + 2.5 * i + 1.2), ...x })));
  }
  if (type === 'kapot') {
    const lo = Math.ceil(Math.max(0.3, 2.6 - hb) * 10 - 1e-9), hi = Math.floor((hb - 1) * 10 + 1e-9);
    const u = (lo + Math.floor(rng() * (hi - lo + 1))) / 10, x = kant(k, u - 0.8, u + 0.8);
    return vak('kapot', 3.6, x, RAND, s => P.obs.push({ id: `k${nr}`, soort: 'kapot', sStart: s, sEind: r2(s + 3.6), ...x, hoogte: 1.4 }));
  }
  if (type === 'gat' || type === 'gat-midden') {
    const lang = type === 'gat' ? c.gatLengte : 4;
    const midden = type === 'gat-midden' && 2 * hb - 3.6 >= 1.6;
    const x = midden ? { xMin: r2(1.8 - hb), xMax: r2(hb - 1.8) } : kant(k, hb - (type === 'gat' ? r1(0.35 * 2 * hb) : r2(2 * hb - 1.8)), hb);
    return vak(type, lang, x, 0, s => P.gaten.push({ id: `g${nr}`, sStart: s, sEind: r2(s + lang), ...x }));
  }
  if (type === 'olie') {
    const x = kant(k, 0, hb), duw = rng() < 0.5 ? -1 : 1;
    const o = vak('olie', c.olieLengte, x, 0, s => P.vlekken.push({ id: `o${nr}`, soort: 'olie', sStart: s, sEind: r2(s + c.olieLengte), ...x, duw: o.duw }));
    o.duw = duw;
    return o;
  }
  if (type === 'flitser') {
    const x = kant(k, hb - r2(Math.min(c.dekking * 2 * hb, 2 * hb - 1.8)), hb);
    return vak('flitser', 12, x, 0, s => P.flitsers.push({ id: `f${nr}`, sPaal: r2(s - 2), kant: k, sStart: s, sEind: r2(s + 12), ...x }));
  }
  if (type === 'zwaai') {
    const breed = r2(Math.min(hb, 2 * hb - 3.2)), eerste = Math.floor(rng() * 4);
    const beweging = { slag: r2(hb - breed / 2 - 0.2), periode: nummer <= 16 ? 5 : 4 };
    const gehad = new Map(); // plek → fase en donkere kant
    const kies = s => { if (!gehad.has(s)) gehad.set(s, kiesFase(P, w, eis, s, breed, beweging, eerste)); return gehad.get(s); };
    return {
      type, len: 12, vrij: zijkanten(hb), past: s => kies(s) !== null,
      vrijVoor: s => [zijkanten(hb)[kies(s).kant > 0 ? 1 : 0]], // er naartoe moet de donkere kant te halen zijn
      voeg: s => P.flitsers.push({ id: `f${nr}`, sPaal: r2(s - 2), kant: k, sStart: s, sEind: r2(s + 12), xMin: r2(-breed / 2), xMax: r2(breed / 2), beweging: { ...beweging, fase: kies(s).fase } }),
    };
  }
  // rots, krat of meteoor
  const soort = ROTS[wid], maat = soort === 'krat' ? 1.0 : 1.4, half = maat / 2;
  const plekken = [r2(k * (hb - 1.2)), 0, r2(-k * (hb - 1.2))].filter(xc => hb + Math.abs(xc) - half >= 1.8 - 1e-9);
  const xc = plekken[Math.floor(rng() * plekken.length)];
  let rol = 0, rolRichting = xc > 0 ? -1 : xc < 0 ? 1 : k;
  if (nummer >= 17) {
    rol = (10 + Math.floor(rng() * 6)) / 10;
    // tijdens het rollen blijft er 1,6 m vrij
    if (xc !== 0 && hb - half < 1.6) rol = r1(Math.max(0, Math.min(rol, Math.abs(xc) - (1.6 + half - hb))));
  }
  const xe = xc + rolRichting * rol;
  return {
    type: 'rots', len: maat, vrij: vrijeStrook(hb, [[Math.min(xc, xe) - half, Math.max(xc, xe) + half]], RAND),
    voeg: s => P.obs.push({ id: `r${nr}`, soort, sStart: s, sEind: r2(s + maat), xMin: r2(xc - half), xMax: r2(xc + half), hoogte: soort === 'krat' ? 1.0 : 1.2, val: { h0: 6, vooruit: w.g < 5 ? 2.8 : 2.2, rol, rolRichting } }),
  };
}

// Stukken waar geen overlay mag liggen: aanloop, laatste 15 m, helling/smal/glad/opening, zones, lip en landingsvlak, 1.3.0-obstakels, lange blokken.
export function verbodenStukken(l, grip, hb, nummer, lang, bijBewegend = 10) {
  const uit = [[-Infinity, 25], [l.lengteM - 15, Infinity]];
  l.segmenten.forEach((g, i) => {
    if (!g.steun || sinHelling(g) !== 0 || g.grip !== grip || g.halveBreedte !== hb) uit.push([g.sStart, g.sEind]);
    const v = l.segmenten[i + 1];
    if (!g.steun || !v || (v.steun && sinHelling(g) - sinHelling(v) <= LIP_SIN)) return;
    const vlak = l.segmenten.slice(i + 1).find(q => q.steun && sinHelling(q) === 0);
    uit.push([g.sEind - 12, Math.max(g.sEind + 25, vlak ? vlak.sEind + 10 : l.lengteM)]);
  });
  for (const z of l.zones) uit.push([z.sStart, z.sEind]);
  for (const o of l.obstakels) {
    if (o.soort) continue;
    const m = o.beweging || nummer < 16 ? 10 : 6;
    uit.push([o.sStart - (o.beweging ? bijBewegend : m), o.sEind + (o.beweging ? bijBewegend : m)]);
  }
  return uit.concat(lang);
}

// Zet zoveel mogelijk van de verplichte overlays van dit nummer neer; introductie en flitsers eerst (die mogen niet wegvallen).
function plaatsOverlays(P, wid, w, nummer, eis, seed) {
  const c = CURVE[nummer];
  if (!c.overlays.length) return { aantal: 0, nodig: 0 };
  const rng = mulberry(seed * 13 + 7);
  const lengteM = P.s;
  const verboden = verbodenStukken({ segmenten: P.segs, zones: P.zones, obstakels: P.obs, lengteM }, w.grip, w.hb, nummer, P.lang, 22);
  const lipS = P.segs.flatMap((g, i) => { const v = P.segs[i + 1]; return v && g.steun && (!v.steun || sinHelling(g) - sinHelling(v) > LIP_SIN) ? [g.sEind] : []; });
  const boosts = P.zones.filter(z => z.soort === 'boost');
  // vaste hindernissen uit de bouwstenen (voor de zijsprong-regel)
  const vast = P.haz.slice();
  for (const s of new Set(P.obs.filter(o => !o.soort && !o.beweging).map(o => o.sStart))) {
    const rij = P.obs.filter(o => !o.soort && !o.beweging && o.sStart === s);
    vast.push({ a: s, b: rij[0].sEind, vrij: vrijeStrook(w.hb, rij.map(o => [o.xMin, o.xMax]), RAND) });
  }

  const rij = c.overlays.map((type, i) => {
    const eerste = rng() < 0.5 ? -1 : 1, delen = type.split('>'), tussen = 12 + Math.floor(rng() * 4), s0 = Math.floor(rng() * 1e9);
    // beide kanten, met dezelfde trekking; olie>kapot: de olie duwt naar de kant van de kapotte auto
    const varianten = [eerste, -eerste].map(k => {
      const r = mulberry(s0);
      const stukken = delen.map((d, j) => maakOverlay(P, wid, w, nummer, eis, d, `${i + 1}${delen.length > 1 ? 'ab'[j] : ''}`, k, r));
      if (delen.length > 1) stukken[0].duw = k;
      let off = 0;
      for (const st of stukken) { st.off = off; off = r2(off + st.len + tussen); }
      return { stukken, len: r2(off - tussen) };
    });
    return { type, i, varianten };
  });

  // Nodige afstand tot de dichtstbijzijnde hindernis ervoor en erna.
  const bereikbaar = (st, a, hazards) => {
    const b = a + st.len;
    let voor = null, na = null;
    for (const q of hazards) {
      if (q.b <= a && (!voor || q.b > voor.b)) voor = q;
      if (q.a >= b && (!na || q.a < na.a)) na = q;
    }
    if (voor && a - voor.b < zijsprong(voor.vrij, st.vrijVoor?.(r2(a)) ?? st.vrij, w.grip)) return false;
    return !(na && na.a - b < zijsprong(st.vrij, na.vrij, w.grip));
  };
  // Plekken die los van de andere overlays mogen (eenmaal per variant uitgerekend).
  const mogelijk = v => v.mogelijk ??= Array.from({ length: Math.max(0, Math.floor(lengteM - 15 - v.len) - 24) }, (_, i) => 25 + i).filter(s =>
    !verboden.some(([a, b]) => s < b && s + v.len > a) && v.stukken.every(st => {
      const a = s + st.off, b = a + st.len;
      if (st.type === 'rots' && (lipS.some(x => x > a - 40 && x <= b) || boosts.some(z => z.sEind > a - 40 && z.sStart < b))) return false;
      return (!st.past || st.past(r2(a))) && bereikbaar(st, a, vast);
    }));
  const probeer = (volgorde, gespreid) => {
    const gezet = [], hazards = vast.slice();
    volgorde.forEach((item, n) => {
      const ideaal = gespreid ? 25 + n * (lengteM - 40) / volgorde.length : 0;
      let beste = null;
      for (const v of item.varianten) {
        for (const s of mogelijk(v)) {
          if (beste && Math.abs(s - ideaal) >= Math.abs(beste.s - ideaal)) continue;
          if (gezet.some(q => s < q.b + c.afstand && s + v.len > q.a - c.afstand)) continue;
          if (v.stukken.every(st => bereikbaar(st, s + st.off, hazards))) beste = { s, v };
        }
      }
      if (!beste) return;
      const { s, v } = beste;
      gezet.push({ item, v, a: s, b: r2(s + v.len) });
      hazards.push(...v.stukken.map(st => ({ a: s + st.off, b: s + st.off + st.len, vrij: st.vrij })));
    });
    return gezet;
  };

  const intro = nummer === 13 || nummer === 17 ? 2 : 1;
  const moet = item => item.i < intro || item.type === 'flitser' || item.type === 'zwaai';
  const score = g => g.length + 100 * g.filter(q => moet(q.item)).length;
  let beste = [];
  // volgorde: introductie, zwaaiende flitsers (kieskeurigst), vaste flitsers, de rest
  const verplicht = rij.slice(intro).filter(moet).sort((p, q) => (q.type === 'zwaai') - (p.type === 'zwaai')), rest = rij.slice(intro).filter(i => !moet(i));
  const hussel = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  for (let poging = 0; poging < 14 && beste.length < rij.length; poging++) {
    const eerst = poging > 5 ? hussel(verplicht.slice()) : verplicht, schud = poging > 1 ? hussel(rest.slice()) : rest;
    const g = probeer(rij.slice(0, intro).concat(eerst, schud), poging % 2 === 0);
    if (score(g) > score(beste)) beste = g;
  }
  beste.sort((p, q) => p.a - q.a);
  for (const q of beste) {
    for (const st of q.v.stukken) st.voeg(r2(q.a + st.off));
    P.hindernissen.push(q.item.type);
  }
  const mist = rij.filter(item => !beste.some(q => q.item === item));
  return { aantal: mist.length, nodig: mist.filter(moet).length };
}

// Tuning-levels: alleen flitsers (15 en 20) en op 20 een gat aan de rand (afstand/dam). Alles aan dezelfde kant, dus nooit een
// zijsprong; een flitser mag hier ook op een helling of glad stuk (hij raakt de snelheid niet), anders passen de sprongbanen niet.
function plaatsTuningHindernissen(P, wid, w, nummer, sj, seed) {
  const c = CURVE[nummer];
  if (!c.overlays.length) return;
  const rng = mulberry(seed * 13 + 7), k = rng() < 0.5 ? -1 : 1, lengteM = P.s;
  const bezet = [];
  const metGat = nummer === 20 && (sj === 'afstand' || sj === 'dam');
  const aantal = nummer === 20 && !metGat ? 3 : c.flitsers;
  const raakt = (a, b, lijst, m = 0) => lijst.some(([p, q]) => a < q + m && b > p - m);
  const kiesPlek = (lang, ideaal, mag) => {
    let beste = null;
    for (let s = 25; s + lang <= lengteM - 15; s++) if (mag(s, s + lang) && !raakt(s, s + lang, bezet, c.afstand) && (beste === null || Math.abs(s - ideaal) < Math.abs(beste - ideaal))) beste = s;
    if (beste !== null) bezet.push([beste, beste + lang]);
    return beste;
  };
  if (metGat) {
    const gevaar = P.segs.filter(g => !g.steun || sinHelling(g) !== 0).map(g => [g.sStart, g.sEind]);
    const ruw = P.segs.filter(g => g.grip !== w.grip).map(g => [g.sStart, g.sEind]);
    const s = kiesPlek(c.gatLengte, lengteM / 2, (a, b) => !raakt(a, b, gevaar, 30) && !raakt(a, b, ruw));
    if (s !== null) {
      P.gaten.push({ id: 'g1', sStart: s, sEind: r2(s + c.gatLengte), ...kant(k, w.hb - r1(0.35 * 2 * w.hb), w.hb) });
      P.hindernissen.push('gat');
    }
  }
  const openingen = P.segs.filter(g => !g.steun).map(g => [g.sStart, g.sEind + 10]);
  for (let i = 0; i < aantal; i++) {
    const s = kiesPlek(12, 25 + (i + 0.5) * (lengteM - 40) / aantal, (a, b) => !raakt(a, b, openingen));
    if (s === null) continue;
    P.flitsers.push({ id: `f${i + 1}`, sPaal: r2(s - 2), kant: k, sStart: s, sEind: r2(s + 12), ...kant(k, w.hb - r2(Math.min(c.dekking * 2 * w.hb, 2 * w.hb - 1.8)), w.hb) });
    P.hindernissen.push('flitser');
  }
  // een muntrij die in een straal zou liggen, schuift naar de donkere kant
  for (let i = 0; i < P.munten.length; i += 3) {
    const rij = P.munten.slice(i, i + 3);
    if (rij.some(m => P.flitsers.some(f => m.s >= f.sStart && m.s <= f.sEind))) for (const m of rij) m.x = r2(-k * (w.hb - 1));
  }
}

// Munten: rijen van 3 (3 m uit elkaar). Volgorde: (1) smal stuk, (2) vlak vóór een vaste versperring, (3) tussenstuk,
// (4) elders op vlak wegdek. Niet op een hindernis; vanaf level 13 hoogstens één rij als lokaas in een vaste flitsstraal.
function plaatsMunten(P, w, nummer) {
  const lipS = P.segs.flatMap((g, i) => { const v = P.segs[i + 1]; return v && g.steun && (!v.steun || sinHelling(g) - sinHelling(v) > LIP_SIN) ? [g.sEind] : []; });
  const bij = (v, s, x, m) => s >= v.sStart - m && s <= v.sEind + m && x >= v.xMin - m && x <= v.xMax + m;
  const inStraal = (s, x) => P.flitsers.some(f => !f.beweging && bij(f, s, x, 0));
  const mag = (s, x) => {
    const g = P.segs.find(q => s >= q.sStart && s < q.sEind);
    if (!g?.steun || Math.abs(x) > g.halveBreedte - 0.6 + 1e-9 || lipS.some(a => s >= a && s <= a + 15)) return false;
    if (P.lang.some(([a, b]) => s >= a && s <= b)) return false;
    if (P.obs.some(o => (o.beweging || o.val ? s >= o.sStart - 3 && s <= o.sEind + 3 : bij(o, s, x, 0.5)))) return false;
    if (P.gaten.some(v => bij(v, s, x, 0.5)) || P.vlekken.some(v => bij(v, s, x, 0.5))) return false;
    return !P.flitsers.some(f => f.beweging && s >= f.sStart - 1 && s <= f.sEind + 1);
  };
  // Een rij moet vanaf de hindernis ervoor te halen zijn en daarna nog langs de volgende (stuurafstand als bij de zijsprong).
  const vak = (o, pad) => ({ a: o.sStart, b: o.sEind, vrij: vrijeStrook(w.hb, [[o.xMin, o.xMax]], pad) });
  const hazards = [...P.haz, ...P.gaten.map(g => vak(g, 0)), ...P.vlekken.map(v => vak(v, 0)), ...P.flitsers.filter(f => !f.beweging).map(f => vak(f, 0)),
    ...P.obs.filter(o => o.soort === 'kapot' && /^k/.test(o.id)).map(o => vak(o, RAND))];
  for (const s of new Set(P.obs.filter(o => !o.soort && !o.beweging).map(o => o.sStart))) {
    const blok = P.obs.filter(o => !o.soort && !o.beweging && o.sStart === s);
    hazards.push({ a: s, b: blok[0].sEind, vrij: vrijeStrook(w.hb, blok.map(o => [o.xMin, o.xMax]), RAND) });
  }
  const haalbaar = (s, x, aas) => {
    const bij = [[x - 0.7, x + 0.7]];
    return hazards.every(h => {
      if (aas && h.a <= s + 6 && h.b >= s) return true;
      const afstand = h.b <= s ? s - h.b : h.a >= s + 6 ? h.a - s - 6 : 0;
      return afstand >= (h.b <= s ? zijsprong(h.vrij, bij, w.grip) : zijsprong(bij, h.vrij, w.grip));
    });
  };
  const kansen = P.kansen.slice().sort((p, q) => p.klasse - q.klasse || p.s - q.s);
  const xs = [0, -(w.hb - 1), w.hb - 1];
  for (let i = 0, s = 26; s + 7 < P.s; s += 2, i++) for (let j = 0; j < 3; j++) kansen.push({ klasse: 4, s, x: r2(xs[(i + j) % 3]) });
  const gekozen = [];
  let lok = 0;
  for (const k of kansen) {
    if (gekozen.length >= CURVE[nummer].rijen) break;
    const rij = [k.s, r2(k.s + 3), r2(k.s + 6)];
    if (k.s < 1 || k.s + 6 > P.s - 1 || gekozen.some(g => Math.abs(g.s - k.s) < 9) || !rij.every(s => mag(s, k.x))) continue;
    const aas = rij.some(s => inStraal(s, k.x)) ? 1 : 0;
    if (aas && (nummer < 13 || lok)) continue;
    if (!haalbaar(k.s, k.x, aas)) continue;
    // en niet vlak naast een eerdere rij aan de andere kant
    if (gekozen.some(g => Math.abs(g.x - k.x) > 1.4 && Math.abs(g.s - k.s) - 6 < (Math.abs(g.x - k.x) - 1.4) * 10 / w.grip)) continue;
    lok += aas;
    gekozen.push(k);
  }
  zetMunten(P, gekozen);
}

// ---- plan: welke bouwstenen komen in een gewoon level en in welke volgorde ----
const isZoneBlok = naam => naam.startsWith('modder') || naam.startsWith('boost');
function kiesPlan(wid, w, n, rng) {
  const c = CURVE[n];
  const plan = [{ naam: w.eerst, vast: true }];
  let nieuw = c.nieuw;
  if (wid === 'ruimte' && n === 1) nieuw = 'poort';
  if (nieuw === 'boost>sprong' && w.eerst !== 'sprong') nieuw = 'boost>schansje';
  if (nieuw && nieuw !== 'bewegend') plan.push({ naam: nieuw, vast: true });
  for (const naam of c.lang) plan.push({ naam, vast: true });
  for (let i = 0; i < c.bewegend - (nieuw === 'poort>bewegend' ? 1 : 0); i++) plan.push({ naam: 'bewegend', vast: true });
  const b = wid === 'ruimte' && n === 1 ? 2 : c.b;
  const tel = {};
  for (const p of plan) for (const d of p.naam.split('>')) tel[d] = (tel[d] ?? 0) + 1;
  const pool = [];
  for (const naam of w.pool) pool.push(naam, naam);
  for (const [naam, vanaf] of Object.entries({ ...ALGEMEEN, ...LANG_VANAF })) if (n >= vanaf) pool.push(naam);
  while (plan.length < b) {
    const kandidaten = pool.filter(naam => (tel[naam] ?? 0) < (naam in LANG_VANAF ? 1 : 2) && !(naam === 'zigzag' && n < 6) && !(naam === 'smal' && n < 3));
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
  if (opt.om) { // lange blokken vóór de schans of sprong: een harde landing kost dan geen snelheid meer die zij nog nodig hebben
    const lang = p => /^(langzaam|tegen|werk)/.test(p.naam), eerste = plan.findIndex((p, i) => i > 0 && /schansje|sprong/.test(p.naam));
    if (eerste > 0) plan = [...plan.slice(0, eerste), ...plan.slice(eerste).filter(lang), ...plan.slice(eerste).filter(p => !lang(p))];
  }
  for (let [i, { naam: gepland }] of plan.entries()) {
    const [a, b] = opt.kort ? c.tussen.map(x => Math.max(10, x - 2)) : c.tussen;
    const s0 = P.s;
    const tussen = a + Math.floor(rng() * (b - a + 1)) + (opt.ruim ?? 0);
    // terugval: boostpijlen in de laatste tussenstukken houden een lang level op snelheid zonder weglengte
    if (i >= plan.length - (opt.boost ?? 0)) { const b = opt.pijl ?? 6; P.zone(`s${i}`, 'boost', b); P.weg(Math.max(2, tussen - b)); } else P.weg(tussen);
    P.namen.push('vlak');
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
  plaatsTuningHindernissen(P, wid, w, nummer, t.sj, w.nummer * 1000 + nummer);
  return P;
}

function levelObject(wid, w, nummer, P, extra) {
  const lengteM = P.s;
  return {
    id: `${wid}:${nummer}`, wereld: wid, nummer, naam: `${w.naam} ${nummer}`,
    lengteM, spawnX: 0, finishS: lengteM, finishBreedte: 2 * w.hb,
    segmenten: P.segs, obstakels: P.obs, zones: P.zones, munten: P.munten, zwaartekracht: w.g,
    gaten: P.gaten, flitsers: P.flitsers, vlekken: P.vlekken, hindernissen: P.hindernissen,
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
    segmenten: oud.segmenten, obstakels: oud.obstakels, gaten: [], flitsers: [], vlekken: [], hindernissen: [], zones: [], munten: [0, 1, 2].map(j => ({ id: `m${j + 1}`, s: s0 + 3 * j, x })),
    zwaartekracht: w.g,
    eis: eisVan(wid, 1), hint: null, ringen: [],
    seed: w.nummer * 1000 + 1, decorSeed: oud.lengteM * 7919 + wid.length, bouwstenen: ['oud'],
  };
}

// Levels die niet met de volle curve gehaald werden (diagnose voor de validator): id → { weg (losse bouwstenen weg), stap (0 = volle curve), v (geschatte finishsnelheid) }.
export let TERUGVAL = {};
export let GEEN_PLEK = {}; // id → aantal overlays dat niet paste

// variant > 0: andere trekking (alleen om te voorkomen dat twee opeenvolgende levels dezelfde bouwstenen krijgen).
// ruim = extra meters per tussenstuk, als de verplichte hindernissen anders niet passen.
function bouwMetRuimte(wid, w, nummer, variant, ruim) {
  const eis = eisVan(wid, nummer);
  const seed = w.nummer * 1000 + nummer;
  const T = w.l1 + w.stap * (nummer - 1);
  const plan = kiesPlan(wid, w, nummer, mulberry(seed * 31 + 5 + variant * 977));
  // Terugval als de schatting onder 5 m/s op de finish blijft: kortere uitloop, modder als vlak, dan de laatste losse bouwsteen weg.
  for (let weg = 0; ; weg++) {
    const huidig = plan.slice();
    for (let k = 0; k < weg; k++) { const i = huidig.map(p => p.vast).lastIndexOf(false); if (i >= 0) huidig.splice(i, 1); }
    // Eerst alles korter/kleiner, dan een losse bouwsteen weg; pas als er niets meer weg kan worden modderzones als vlak (vanaf de laatste),
    // omdat de modder een introductie is die in beeld moet blijven. Daarna pas boostpijlen en de omgekeerde volgorde.
    const m = huidig.filter(p => /^modder/.test(p.naam)).length;
    const stappen = [{ doel: T, dek: 8 }, { doel: 0, dek: 8 }, { doel: 0, dek: 6 }, { doel: 0, dek: 'eis' },
      { doel: 0, dek: 'eis', kort: true }, { doel: 0, dek: 'eis', kort: true, schansje: true }];
    const alles = !huidig.some(p => !p.vast) || weg >= plan.length;
    const pijlen = (om, zonder) => [6, 10].flatMap(pijl => huidig.map((_, i) => ({ doel: 0, zonder, boost: i + 1, pijl, om, dek: 'eis', kort: true, schansje: true })));
    if (ruim) stappen.push(...pijlen(false, 0)); // extra ruimte: liever een boostpijl dan een bouwsteen minder
    if (alles) {
      for (let k = 1; k <= m; k++) stappen.push({ doel: 0, zonder: k, dek: 'eis', kort: true, schansje: true });
      stappen.push(...pijlen(false, m), { doel: 0, zonder: m, om: true, dek: 'eis', kort: true, schansje: true }, ...pijlen(true, m));
    }
    for (const [nr, opt] of stappen.entries()) {
      const P = bouwGewoon(wid, w, nummer, eis, seed + variant * 100000, huidig, opt.doel, { ...opt, ruim });
      // ook voor een snellere wagen (hardere landing) en een zachtere lancering moet het level uit te rijden zijn
      const vol = { C: 6, L: 6, R: 6 };
      const v = Math.min(...[[eis, 1], [{ ...eis, L: 6 }, 1], [vol, 1], [vol, 0.6]].map(([e, p]) => schatSnelheid(P.segs, w.g, e, p, P.zones)));
      const laatste = alles && nr === stappen.length - 1; // de laatste stap laat de validator oordelen
      const t = tijdOp(P, w, eis, P.s);
      // lange blokken in lage zwaartekracht: lange vluchten missen boostpijlen, dus meer marge
      const genoeg = v >= (w.g < 5 && huidig.some(p => /^(langzaam|tegen|werk)/.test(p.naam)) ? 8 : 5);
      if ((!genoeg || t > 41) && !laatste) continue;
      const gemist = plaatsOverlays(P, wid, w, nummer, eis, seed);
      return { P, gemist, v, t, genoeg, weg, stap: nr, ruim };
    }
  }
}
function gewoonLevel(wid, w, nummer, variant = 0) {
  let beste = null;
  // Eerst zonder extra ruimte; ontbreekt een verplichte hindernis of meer dan één, dan langere tussenstukken.
  // Past een verplichte hindernis dan nog niet: een andere trekking van de bouwstenen.
  for (const [extra, ruim] of [0, 1, 2, 3].flatMap(t => [0, 8, 14, 20, 26, 32].map(r => [t * 10, r]))) {
    if (extra && beste.genoeg && beste.t <= 41 && !beste.gemist.nodig) break;
    const u = bouwMetRuimte(wid, w, nummer, variant + extra, ruim);
    const score = x => (!x.genoeg || x.t > 41 ? 1000 : 0) + 100 * x.gemist.nodig + 3 * x.gemist.aantal + x.weg;
    if (!beste || score(u) < score(beste)) beste = u;
    if (u.genoeg && u.t <= 41 && !u.gemist.nodig && u.gemist.aantal <= 1) break;
  }
  const { P, gemist, v, weg, stap, ruim } = beste, id = `${wid}:${nummer}`;
  if (weg || stap || ruim) TERUGVAL[id] = { weg, stap, ruim, v: r1(v) }; else delete TERUGVAL[id];
  if (gemist.aantal) GEEN_PLEK[id] = gemist.aantal; else delete GEEN_PLEK[id];
  plaatsMunten(P, w, nummer);
  return levelObject(wid, w, nummer, P);
}

export function genereerLevels() {
  const lijst = [];
  TERUGVAL = {};
  GEEN_PLEK = {};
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
