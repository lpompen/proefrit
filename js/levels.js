// Proefrit: de 100 levels (5 werelden × 20). Deterministisch: geen Math.random, geen Date; toeval komt uit mulberry32
// met seed = wereldnummer × 1000 + levelnummer. Ontwerp: docs/levels-ontwerp.md. Pure data, geen DOM.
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
};
const K = CONSTANTEN_SCHATTING;

// hb = halve wegbreedte; l1 = lengte level 1; stap = extra meters per level; eerst/pool = bouwstenen (zie ontwerp).
const WERELD = {
  meetstrook: { naam: 'Meetstrook', nummer: 1, g: 9.81, hb: 3.0, grip: 1.0, l1: 70, stap: 9, eerst: 'versperring', pool: ['versperring', 'heuvel'] },
  stuwdam: { naam: 'Stuwdam', nummer: 2, g: 9.81, hb: 2.7, grip: 1.0, l1: 115, stap: 9, eerst: 'damklim', pool: ['damklim', 'versperring', 'afdaling'] },
  zoutvlakte: { naam: 'Zoutvlakte', nummer: 3, g: 9.81, hb: 2.4, grip: 1.0, l1: 150, stap: 9, glad: 0.55, eerst: 'glad', pool: ['glad', 'versperring', 'zigzag'] },
  kloofbrug: { naam: 'Kloofbrug', nummer: 4, g: 9.81, hb: 2.2, grip: 0.85, l1: 185, stap: 5, eerst: 'sprong', pool: ['sprong', 'versperring'] },
  ruimte: { naam: 'Ruimtesnelweg', nummer: 5, g: 3.5, hb: 3.0, grip: 0.9, l1: 160, stap: 9, eerst: 'sprong', pool: ['sprong', 'poort', 'versperring'] },
};
export const WERELDEN = Object.entries(WERELD).map(([id, w]) => ({ id, naam: w.naam, nummer: w.nummer, zwaartekracht: w.g }));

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
export function schatSnelheid(segs, g, eis, p = 1) {
  let v = Math.min(K.maxV, (K.startBasis + K.startKracht * p) * (1 + K.startPerL * eis.L));
  let s = 0;
  for (let i = 0; i < segs.length; i++) {
    const sg = segs[i];
    if (!sg.steun) continue;
    const van = Math.max(s, sg.sStart);
    if (sg.sEind <= van) continue;
    v = rij(v, remkracht(sg.grip, sinHelling(sg), eis.R, g), sg.sEind - van);
    s = sg.sEind;
    if (v <= 0) return 0;
    const vol = segs[i + 1];
    if (vol && !vol.steun) {
      const sin = sinHelling(sg);
      const bereik = 2 * v * v * sin / g;
      if (!(sin > 0) || bereik < vol.sEind - vol.sStart) return 0;
      v *= v * sin > K.hardBasis + K.hardPerC * eis.C ? K.hardFactor : 1 - K.landingVerlies;
      s = vol.sStart + bereik;
    }
  }
  return v;
}

// ---- pen: bouwt segmenten achter elkaar; eindwaarden worden hergebruikt (aansluitcontrole gebruikt ===) ----
function pen(w) {
  const P = { s: 0, h: 0, segs: [], obs: [], ringen: [], namen: [] };
  P.weg = (len, dh = 0, grip = w.grip, steun = true) => {
    const s1 = r2(P.s + len), h1 = r2(P.h + dh);
    P.segs.push(seg(P.s, s1, P.h, h1, w.hb, grip, steun));
    P.s = s1; P.h = h1;
  };
  P.obstakel = (id, sStart, xMin, xMax) => P.obs.push({ id, sStart, sEind: r2(sStart + 2), xMin, xMax, hoogte: 1 });
  return P;
}

// Versperring van de rand tot voorbij het midden; kant = -1 (links) of 1 (rechts).
function versperring(P, w, id, kant, nummer) {
  const reik = nummer >= 11 && w.hb >= 2.7 ? 0.6 : 0.3;
  P.obstakel(id, P.s, kant < 0 ? -w.hb : -reik, kant < 0 ? reik : w.hb);
}

// Eén gewoon level met b bouwstenen en doellengte T (uitloop min. uitMin).
function bouwGewoon(wid, w, nummer, eis, seed, b, T, uitMin) {
  const rng = mulberry(seed);
  const P = pen(w);
  const hoogteMax = w.g < 5 ? 12 : 10;
  P.namen.push('aanloop');
  P.weg(25);
  let nr = 0;
  for (let i = 0; i < b; i++) {
    P.weg(15 + Math.floor(rng() * 11)); P.namen.push('vlak');
    let pool = w.pool.filter(n => !(n === 'afdaling' && P.h <= 0) && !(n === 'zigzag' && nummer < 6));
    let naam = i === 0 ? w.eerst : pool[Math.floor(rng() * pool.length)];
    nr++;
    if (naam === 'damklim') {
      const dh = 2 + Math.floor(rng() * 3);
      if (P.h + dh > 8) naam = 'afdaling'; else { P.weg(r2(5.5 * dh), dh); }
    }
    if (naam === 'afdaling') { const h = P.h; if (h > 0) P.weg(r2(10 * h), -h); else naam = 'versperring'; }
    if (naam === 'versperring') {
      versperring(P, w, `v${nr}`, rng() < 0.5 ? -1 : 1, nummer);
      P.weg(22);
    } else if (naam === 'zigzag') {
      const kant = rng() < 0.5 ? -1 : 1;
      const glad = nummer >= 11 && w.glad;
      versperring(P, w, `z${nr}a`, kant, nummer);
      P.weg(2);
      if (glad) { P.weg(8); P.weg(35, 0, w.glad); P.weg(10); } else P.weg(38);
      versperring(P, w, `z${nr}b`, -kant, nummer);
      P.weg(22);
    } else if (naam === 'glad') {
      P.weg(40 + Math.floor(rng() * 21), 0, w.glad);
    } else if (naam === 'heuvel') {
      P.weg(15, 1.5); P.weg(10); P.weg(15, -1.5);
    } else if (naam === 'poort') {
      const s0 = P.s;
      P.obstakel(`p${nr}-l`, s0, -w.hb, -1.3);
      P.obstakel(`p${nr}-r`, s0, 1.3, w.hb);
      P.weg(22);
    } else if (naam === 'sprong') {
      const hs = w.g < 5 ? 1.45 : 2.45;
      const sin = hs / Math.hypot(12, hs);
      const lo = w.g < 5 ? 8 : 4, hi = w.g < 5 ? 30 : 12;
      const proef = P.segs.concat(seg(P.s, r2(P.s + 12), P.h, r2(P.h + hs), w.hb, w.grip));
      const bereik = 2 * schatSnelheid(proef, w.g, eis) ** 2 * sin / w.g;
      if (bereik < 2 * lo) { P.weg(12 + lo + 25 + 30); naam = 'vlak'; } else {
        const G = klem(r1(0.5 * bereik), lo, hi);
        const sSchans = P.s;
        P.weg(12, hs);
        const vTop = schatSnelheid(P.segs, w.g, eis);
        const bereikMax = 2 * schatSnelheid(P.segs, w.g, { C: 6, L: 6, R: 6 }) ** 2 * sin / w.g;
        P.weg(G, 0, 0, false);
        P.weg(r2(Math.max(25, bereikMax - G + 10)));
        if (w.g < 5) P.ringen.push({ s: r2(sSchans + 12 + G / 2), y: r2(hs + 0.8 * (vTop * sin) ** 2 / (2 * w.g)), straal: 2.2 });
        P.weg(30, -hs);
      }
    }
    P.namen.push(naam);
  }
  P.namen.push('uitloop');
  P.weg(Math.max(uitMin, T - P.s));
  return P;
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
  return P;
}

function levelObject(wid, w, nummer, P, extra) {
  const lengteM = P.s;
  return {
    id: `${wid}:${nummer}`, wereld: wid, nummer, naam: `${w.naam} ${nummer}`,
    lengteM, spawnX: 0, finishS: lengteM, finishBreedte: 2 * w.hb,
    segmenten: P.segs, obstakels: P.obs, zwaartekracht: w.g,
    eis: eisVan(wid, nummer), hint: null, ringen: P.ringen,
    seed: w.nummer * 1000 + nummer, decorSeed: w.nummer * 1000 + nummer, bouwstenen: P.namen,
    ...extra,
  };
}

function oudLevel(wid, w) {
  const oud = JSON.parse(JSON.stringify(BANEN.find(b => b.id === wid)));
  return {
    id: `${wid}:1`, wereld: wid, nummer: 1, naam: `${w.naam} 1`,
    lengteM: oud.lengteM, spawnX: oud.spawnX, finishS: oud.finishS, finishBreedte: oud.finishBreedte,
    segmenten: oud.segmenten, obstakels: oud.obstakels, zwaartekracht: w.g,
    eis: eisVan(wid, 1), hint: null, ringen: [],
    seed: w.nummer * 1000 + 1, decorSeed: oud.lengteM * 7919 + wid.length, bouwstenen: ['oud'],
  };
}

function gewoonLevel(wid, w, nummer) {
  const eis = eisVan(wid, nummer);
  const seed = w.nummer * 1000 + nummer;
  const bMax = nummer === 1 ? 1 : 1 + Math.floor(nummer / 5);
  const T = w.l1 + w.stap * (nummer - 1);
  let P;
  for (let b = bMax; b >= 0; b--) {
    for (const doel of [T, 0]) { // eerst de volle doellengte; haalt die de finish niet, dan een uitloop van 25 m
      P = bouwGewoon(wid, w, nummer, eis, seed, b, doel, 25);
      if (schatSnelheid(P.segs, w.g, eis) >= 5) return levelObject(wid, w, nummer, P);
    }
  }
  return levelObject(wid, w, nummer, P); // laat de validator hierover oordelen
}

export function genereerLevels() {
  const lijst = [];
  for (const [wid, w] of Object.entries(WERELD)) {
    for (let n = 1; n <= LEVELS_PER_WERELD; n++) {
      const t = TUNING[`${wid}:${n}`];
      if (t) lijst.push(levelObject(wid, w, n, bouwTuning(wid, w, n, t), { hint: t.hint }));
      else if (n === 1 && Object.hasOwn(OUDE_IDS, wid)) lijst.push(oudLevel(wid, w));
      else lijst.push(gewoonLevel(wid, w, n));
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
