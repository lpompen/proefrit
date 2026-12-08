// Proefrit: pure simulatie (vaste stap, geen DOM, geen Date.now, geen Math.random).
// Assen: s = langs de baan, x = dwars, y = hoogte. Eenheden: m, s, m/s.
// Gebruik: nieuweRit → lanceer(rit, p) → herhaald stuur(rit, doelX) en stap(rit) tot rit.fase === 'klaar' → resultaat(rit).
// stap() geeft strings: 'lanceer' (eerste stap), 'schamp', 'landing', 'harde_impact', 'verlies', 'finish', 'munt', 'modder', 'boost',
// 'gat', 'klap', 'pion', 'kuil', 'olie', 'flits', 'rots_val'.
// Extra uitlezing voor geluid en beeld: rit.impact = laatste landings- of botssnelheid (m/s).
import { segmentBij, wegHoogte, sinHelling, zoneBij, positie, actief, gatBij, vlekBij, straalBij } from './banen.js';
import { baan as zoekBaan } from './levels.js';

export const DT = 1 / 120;
export const MAX_NIVEAU = 6;
export const PRIJZEN = [20, 35, 55, 80, 110, 150]; // prijs van het volgende stapje van een onderdeel, per auto
export const START_SALDO = 10;
export const kost = niveau => PRIJZEN[niveau];

export const G_STANDAARD = 9.81; // zwaartekracht per baan: rit.g = baan.zwaartekracht ?? G_STANDAARD
export const K_LUCHT = 0.0012;
const MAX_V = 34;
const MAX_TIJD = 60;
const STIL_V = 0.5;
const STIL_TIJD = 1.2;
const HARD_V = 12; // botssnelheid voor het harde_impact-event
const VAL_Y = -8;
// Constanten die levels.js dubbel heeft voor zijn snelheidsschatting; tests/levels.test.js vergelijkt ze.
// Per auto kunnen `mod`-waarden ze overschrijven (rit.c). Startsnelheid, wrijving en landingsgrens blijven bewust gelijk: daarop zijn de tuning-levels geijkt.
export const SIM_CONSTANTEN = { k: K_LUCHT, wrijvingBasis: 0.45, wrijvingGrip: 0.6, remPerR: 0.15, maxV: MAX_V, startBasis: 8, startKracht: 14, startPerL: 0.07, landingVerlies: 0.15, hardBasis: 7, hardPerC: 0.8, hardFactor: 0.5, botsFactor: 0.35, maxLat: 4, modder: 3.0, boost: 8.0,
  voertuigKlap: 0.6, pionKlap: 0.85, kuilBasis: 0.80, kuilPerR: 0.02, kuilMax: 0.95, olieRem: 0.95, slipDuur: 0.8, slipPerR: 0.1, slipV: 2.2 };
export const BOETE = 5; // munten per flits, van de opbrengst van die rit
const FLITS_HOOGTE = 2.5;
const VOERTUIG = ['kapot', 'langzaam', 'tegen'];
const VALLEND = ['rots', 'krat', 'meteoor'];

// Vijf auto's: basis = bonus op de gekochte niveaus (eff = gekocht + basis), mod = overschrijving van SIM_CONSTANTEN.
export const AUTOS = [
  { id: 'bolletje', naam: 'Bolletje', prijs: 0, basis: { C: 0, L: 0, R: 0 }, mod: {}, kleur: '#b9ea3c', vorm: 'rond' },
  { id: 'flits', naam: 'Flits', prijs: 150, basis: { C: 0, L: 2, R: 1 }, mod: { botsFactor: 0.25, hardFactor: 0.4, maxLat: 4.6 }, kleur: '#ffd23f', vorm: 'laag' },
  { id: 'zwever', naam: 'Zwever', prijs: 300, basis: { C: 0, L: 1, R: 2 }, mod: { landingVerlies: 0.05 }, kleur: '#5ad1ff', vorm: 'vleugel' },
  { id: 'beer', naam: 'Beer', prijs: 450, basis: { C: 3, L: 0, R: 1 }, mod: { botsFactor: 0.55, maxLat: 3.4 }, kleur: '#c8702a', vorm: 'breed' },
  { id: 'tijger', naam: 'Tijger', prijs: 900, basis: { C: 2, L: 2, R: 2 }, mod: { botsFactor: 0.45, landingVerlies: 0.10, maxLat: 4.4 }, kleur: '#ff7a1a', vorm: 'sport' },
];
export const START_AUTO = 'bolletje';
export const autoVan = id => AUTOS.find(a => a.id === id) ?? AUTOS[0];
// Gekochte stapjes die deze auto nog moet kopen voor een eis (in effectieve niveaus).
export const eisVoorAuto = (eis, autoId) => {
  const { basis } = autoVan(autoId);
  return { C: Math.max(0, eis.C - basis.C), L: Math.max(0, eis.L - basis.L), R: Math.max(0, eis.R - basis.R) };
};
const SCHEIDING = 0.1; // contactpaar wordt pas losgelaten bij 0,10 m ruimte
const FINISH_HOOGTE = 1.5;
const LIP_SIN = 0.2; // zoveel sinus-helling erbij omlaag = lip (daarbuiten blijft de wagen op het wegdek)
const HALF_L = 0.9;
const HALF_B = 0.45;
const HOOGTE = 0.5;
const EPS = 1e-9;

const klem = (w, lo, hi) => (w < lo ? lo : w > hi ? hi : w);

export function beloning(meters, finish, eersteFinish, munten = 0) {
  return Math.floor(meters / 20) + munten + (finish ? 2 + (eersteFinish ? 10 : 0) : 0);
}
export const opbrengst = (meters, finish, eersteFinish, munten = 0, flitsen = 0) => Math.max(0, beloning(meters, finish, eersteFinish, munten) - BOETE * flitsen);

export function nieuweRit({ baanId, autoId = START_AUTO, niveaus = {}, ritId = 1, eersteFinish = false } = {}) {
  const b = zoekBaan(baanId);
  const auto = autoVan(autoId);
  const niv = k => klem(Math.floor(Number(niveaus[k]) || 0), 0, MAX_NIVEAU);
  const gekocht = { C: niv('C'), L: niv('L'), R: niv('R') };
  return {
    baanId: b.id, baan: b, ritId, autoId: auto.id, auto, c: { ...SIM_CONSTANTEN, ...auto.mod }, niveaus: gekocht,
    eff: { C: gekocht.C + auto.basis.C, L: gekocht.L + auto.basis.L, R: gekocht.R + auto.basis.R },
    g: b.zwaartekracht ?? G_STANDAARD, munten: 0, gepakt: [], zonesGehad: [],
    eersteFinish: !!eersteFinish,
    fase: 'gereed', oorzaak: null, finish: false,
    tijd: 0, tick: 0, stilTijd: 0,
    s: 0, x: b.spawnX, y: wegHoogte(b, 0), v: 0, vy: 0, lucht: false,
    doelX: b.spawnX, maxS: 0, impact: 0, botsingen: 0,
    contacten: [], wachtrij: [],
    flitsen: 0, geflitst: [], geraakt: [], valStart: {}, slip: null, vlekkenGehad: [],
  };
}

// p tussen 0 en 1. Geeft false als de rit al gelanceerd is.
export function lanceer(rit, p) {
  if (rit.fase !== 'gereed') return false;
  const q = klem(Number(p) || 0, 0, 1);
  const c = rit.c;
  rit.v = Math.min(c.maxV, (c.startBasis + c.startKracht * q) * (1 + c.startPerL * rit.eff.L));
  rit.fase = 'rijden';
  rit.wachtrij.push('lanceer');
  return true;
}

export function stuur(rit, doelX) {
  if (Number.isFinite(doelX)) rit.doelX = doelX;
}

// Directe startpositie voor componentproeven (geen invoer van een speler).
export function startOp(rit, { s = 0, x = rit.x, v = 0, y, vy = 0, lucht = false } = {}) {
  rit.s = s; rit.x = x; rit.v = v; rit.vy = vy; rit.lucht = lucht;
  rit.y = y ?? wegHoogte(rit.baan, s) ?? 0;
  rit.doelX = x; rit.maxS = Math.max(rit.maxS, s);
  rit.fase = 'rijden';
  return rit;
}

function steunHoogte(b, s, x) {
  const g = segmentBij(b, s);
  if (!g || !g.steun || Math.abs(x) > g.halveBreedte || gatBij(b, s, x)) return null;
  return wegHoogte(b, s);
}

// Bewegende, rijdende en vallende obstakels staan op rit-tijd tick × DT (vast binnen één stap).
function obstakelAssen(rit, o) {
  const start = rit.valStart[o.id];
  const { ds, dx, dy } = positie(o, rit.tick * DT, start === undefined ? null : start * DT, rit.g);
  const midden = (o.sStart + o.sEind) / 2 + ds;
  const yBasis = wegHoogte(rit.baan, midden) ?? 0;
  return [
    [midden, (o.sEind - o.sStart) / 2 + HALF_L],
    [(o.xMin + o.xMax) / 2 + dx, (o.xMax - o.xMin) / 2 + HALF_B],
    [yBasis + dy + o.hoogte / 2, o.hoogte / 2 + HOOGTE / 2],
  ];
}

const slipt = rit => rit.slip !== null && rit.tick * DT < rit.slip.tot - EPS;
// Dwarsverplaatsing in deze stap: naar het stuurdoel, of bij slippen met vaste snelheid de duwrichting op.
const dwars = (rit, stap, dt) => (slipt(rit) ? rit.slip.richting * rit.c.slipV * dt : klem(rit.doelX - rit.x, -stap, stap));

// Swept box: eerste fractie f (0..1) van het traject waarop de wagenbox de obstakelbox raakt, of null.
function kruising(rit, o, p) {
  const traject = [[p.s0, p.s1], [p.x0, p.x1], [p.y0 + HOOGTE / 2, p.y1 + HOOGTE / 2]];
  let tin = -Infinity, tout = Infinity;
  const assen = obstakelAssen(rit, o);
  for (let i = 0; i < 3; i++) {
    const d0 = traject[i][0] - assen[i][0], d1 = traject[i][1] - assen[i][0], h = assen[i][1];
    if (d0 === d1) { if (Math.abs(d0) >= h) return null; continue; }
    const t1 = (-h - d0) / (d1 - d0), t2 = (h - d0) / (d1 - d0);
    tin = Math.max(tin, Math.min(t1, t2));
    tout = Math.min(tout, Math.max(t1, t2));
  }
  if (tin >= tout || tout <= 0 || tin > 1) return null;
  return Math.max(tin, 0);
}

function ruimte(rit, o) {
  const toestand = [rit.s, rit.x, rit.y + HOOGTE / 2];
  const assen = obstakelAssen(rit, o);
  return Math.max(...assen.map(([c, h], i) => Math.abs(toestand[i] - c) - h));
}

// Voorstel voor de volgende `dt` seconden, zonder de rit te wijzigen.
function voorstel(rit, dt) {
  const b = rit.baan;
  const p = { dt, s0: rit.s, x0: rit.x, y0: rit.y, v0: rit.v, vy0: rit.vy, lucht: rit.lucht };
  if (rit.lucht) {
    const stap = rit.c.maxLat * 0.5 * dt; // laterale correctie halveert in de lucht
    p.v1 = rit.v;
    p.vy1 = rit.vy - rit.g * dt;
    p.s1 = rit.s + rit.v * dt;
    p.x1 = rit.x + dwars(rit, stap, dt);
    p.y1 = rit.y + rit.vy * dt - 0.5 * rit.g * dt * dt;
    return p;
  }
  const g = segmentBij(b, rit.s), c = rit.c;
  const zone = zoneBij(b, rit.s);
  const modder = zone && zone.soort === 'modder' ? c.modder : 0, boost = zone && zone.soort === 'boost' ? c.boost : 0;
  const a = -(c.wrijvingBasis + c.wrijvingGrip * g.grip + modder) / (1 + c.remPerR * rit.eff.R) - c.k * rit.v * rit.v - rit.g * sinHelling(g) + boost;
  p.g = g;
  p.v1 = klem(rit.v + a * dt, 0, c.maxV);
  p.vy1 = 0;
  p.s1 = rit.s + p.v1 * dt;
  const stap = c.maxLat * g.grip * dt; // op de grond maal grip
  const grens = Math.max(0, g.halveBreedte - HALF_B);
  p.x1 = klem(rit.x + dwars(rit, stap, dt), -grens, grens);
  p.y1 = wegHoogte(b, Math.min(p.s1, b.lengteM)) ?? rit.y;
  return p;
}

// Zet de rit op fractie f van het voorstel.
function naarF(rit, p, f) {
  const t = f * p.dt;
  rit.s = p.s0 + f * (p.s1 - p.s0);
  rit.x = p.x0 + f * (p.x1 - p.x0);
  rit.v = p.v0 + f * (p.v1 - p.v0);
  rit.vy = p.vy0 - (p.lucht ? rit.g * t : 0);
  rit.y = p.lucht ? p.y0 + p.vy0 * t - 0.5 * rit.g * t * t : (wegHoogte(rit.baan, Math.min(rit.s, rit.baan.lengteM)) ?? p.y0);
}

function eindig(rit, oorzaak, ev) {
  rit.fase = 'klaar';
  rit.oorzaak = oorzaak;
  rit.maxS = Math.max(rit.maxS, rit.s);
  if (oorzaak === 'finish') { rit.finish = true; ev.push('finish'); } else ev.push('verlies');
}

// Kandidaat-gebeurtenissen binnen het voorstel; klasse: 0 harde impact, 1 finish, 2 overig.
function kandidaten(rit, p) {
  const b = rit.baan;
  const lijst = [];

  for (const o of b.obstakels) {
    if (rit.contacten.includes(o.id) || rit.geraakt.includes(o.id) || !actief(o, rit.tick * DT)) continue;
    const f = kruising(rit, o, p);
    if (f === null) continue;
    const vOpMoment = p.v0 + f * (p.v1 - p.v0);
    lijst.push({
      f, klasse: vOpMoment >= HARD_V ? 0 : 2,
      toepassen: ev => {
        const soort = o.soort ?? 'blok', c = rit.c;
        rit.impact = rit.v;
        const hard = rit.v >= HARD_V;
        // één keer per contactpaar (blok) of per rit (al het andere), ongeacht de botssnelheid
        rit.v *= soort === 'pion' ? c.pionKlap : c.botsFactor * (VOERTUIG.includes(soort) ? c.voertuigKlap : 1);
        rit.botsingen++;
        (soort === 'blok' ? rit.contacten : rit.geraakt).push(o.id);
        if (soort === 'pion') { ev.push('pion'); return; }
        if (VOERTUIG.includes(soort) || VALLEND.includes(soort)) ev.push('klap');
        ev.push(hard ? 'harde_impact' : 'schamp');
      },
    });
  }

  if (p.s0 <= b.finishS && p.s1 >= b.finishS && p.s1 > p.s0) {
    const f = (b.finishS - p.s0) / (p.s1 - p.s0);
    const x = p.x0 + f * (p.x1 - p.x0), y = p.y0 + f * (p.y1 - p.y0);
    if (Math.abs(x) <= b.finishBreedte / 2 && y - wegHoogte(b, b.finishS) <= FINISH_HOOGTE) {
      lijst.push({ f, klasse: 1, toepassen: ev => { rit.s = b.finishS; eindig(rit, 'finish', ev); } });
    }
  }

  if (!p.lucht) {
    const g = p.g, volgende = b.segmenten[b.segmenten.indexOf(g) + 1];
    if (p.s1 >= g.sEind && p.s1 > p.s0) {
      const lip = !volgende || !volgende.steun || sinHelling(g) - sinHelling(volgende) > LIP_SIN;
      if (lip) {
        lijst.push({
          f: (g.sEind - p.s0) / (p.s1 - p.s0), klasse: 2,
          toepassen: () => { rit.lucht = true; rit.vy = rit.v * sinHelling(g); },
        });
      }
    }
  } else {
    const hA = steunHoogte(b, p.s0, p.x0), hB = steunHoogte(b, p.s1, p.x1);
    if (hB !== null) {
      const gB = p.y1 - hB;
      if (hA !== null) {
        const gA = p.y0 - hA;
        if (gA >= -EPS && gB < 0) {
          const f = gA / (gA - gB);
          lijst.push({ f, klasse: 2, toepassen: ev => landing(rit, ev) });
        }
      } else if (gB < 0) {
        // vanuit een opening onder de rand van het wegdek: tegen de kloofwand
        lijst.push({ f: 1, klasse: 2, toepassen: ev => { rit.impact = rit.v; ev.push('harde_impact'); eindig(rit, 'val', ev); } });
      }
    }
  }
  return lijst;
}

function landing(rit, ev) {
  const impact = Math.max(0, -rit.vy);
  rit.impact = impact;
  rit.y = wegHoogte(rit.baan, rit.s) ?? rit.y;
  const c = rit.c;
  const hard = impact > c.hardBasis + c.hardPerC * rit.eff.C;
  rit.lucht = false;
  rit.vy = 0;
  rit.v *= hard ? c.hardFactor : 1 - c.landingVerlies;
  ev.push(hard ? 'harde_impact' : 'landing');
}

// Munt oprapen: binnen 1,3 m (s) en 0,85 m (x), en niet hoger dan 1,0 m boven het wegdek; geen invloed op de beweging.
function pakMunten(rit, ev) {
  const munten = rit.baan.munten;
  if (!munten || rit.gepakt.length === munten.length) return;
  const h = wegHoogte(rit.baan, rit.s);
  if (h === null || rit.y - h > 1.0) return;
  for (const m of munten) {
    if (Math.abs(rit.s - m.s) <= 1.3 && Math.abs(rit.x - m.x) <= 0.85 && !rit.gepakt.includes(m.id)) {
      rit.gepakt.push(m.id); rit.munten++; ev.push('munt');
    }
  }
}

// Olie, kuil en flitsstraal onder het midden van de wagen; elk telt één keer per rit.
function oppervlak(rit, ev) {
  const b = rit.baan, c = rit.c;
  if (!rit.lucht) {
    const v = vlekBij(b, rit.s, rit.x);
    if (v && !rit.vlekkenGehad.includes(v.id)) {
      rit.vlekkenGehad.push(v.id);
      if (v.soort === 'olie') {
        rit.v *= c.olieRem;
        rit.slip = { tot: (rit.tick + 1) * DT + c.slipDuur / (1 + c.slipPerR * rit.eff.R), richting: v.duw };
      } else rit.v *= Math.min(c.kuilMax, c.kuilBasis + c.kuilPerR * rit.eff.R);
      ev.push(v.soort);
    }
  }
  const f = straalBij(b, rit.s, rit.x, rit.tick * DT);
  if (!f || rit.geflitst.includes(f.id)) return;
  const h = wegHoogte(b, rit.s);
  if (h === null || rit.y - h > FLITS_HOOGTE) return;
  rit.geflitst.push(f.id); rit.flitsen++; ev.push('flits');
}

function beweeg(rit, dt, ev) {
  let rest = dt;
  for (let ronde = 0; ronde < 8 && rest > 1e-12 && rit.fase === 'rijden'; ronde++) {
    if (!rit.lucht) {
      const g = segmentBij(rit.baan, rit.s);
      if (!g || !g.steun) { rit.lucht = true; rit.vy = 0; } else if (gatBij(rit.baan, rit.s, rit.x)) { rit.lucht = true; rit.vy = 0; ev.push('gat'); }
    }
    if (!rit.lucht) { // een zone meldt zich één keer bij het binnenrijden
      const z = zoneBij(rit.baan, rit.s);
      if (z && !rit.zonesGehad.includes(z.id)) { rit.zonesGehad.push(z.id); ev.push(z.soort); }
    }
    const p = voorstel(rit, rest);
    let beste = null;
    for (const k of kandidaten(rit, p)) {
      if (!beste || k.f < beste.f - EPS || (Math.abs(k.f - beste.f) <= EPS && k.klasse < beste.klasse)) beste = k;
    }
    if (!beste) { naarF(rit, p, 1); rest = 0; } else { naarF(rit, p, beste.f); rest *= 1 - beste.f; beste.toepassen(ev); }
    rit.maxS = Math.max(rit.maxS, rit.s);
    pakMunten(rit, ev);
    if (rit.fase === 'rijden') oppervlak(rit, ev);
    rit.contacten = rit.contacten.filter(id => ruimte(rit, rit.baan.obstakels.find(o => o.id === id)) < SCHEIDING);
    if (rit.fase === 'rijden' && rit.y < VAL_Y) eindig(rit, 'val', ev);
  }
}

export function stap(rit) {
  if (rit.fase !== 'rijden') return [];
  const ev = rit.wachtrij.splice(0);
  for (const o of rit.baan.obstakels) { // een rots begint te vallen als de wagen er bijna is
    if (o.val && rit.valStart[o.id] === undefined && o.sStart - rit.s <= o.val.vooruit * Math.max(rit.v, 8)) { rit.valStart[o.id] = rit.tick; ev.push('rots_val'); }
  }
  beweeg(rit, DT, ev);
  rit.tick++;
  if (rit.slip && !slipt(rit)) rit.slip = null;
  if (rit.fase !== 'rijden') return ev;
  rit.tijd += DT;
  rit.stilTijd = !rit.lucht && rit.v < STIL_V ? rit.stilTijd + DT : 0;
  if (rit.stilTijd >= STIL_TIJD - EPS || rit.tijd >= MAX_TIJD - EPS) eindig(rit, 'stilstand', ev);
  return ev;
}

export function resultaat(rit) {
  const meters = Math.floor(rit.maxS);
  const eerste = rit.finish && rit.eersteFinish;
  const sterren = rit.finish ? (rit.botsingen === 0 && rit.flitsen === 0 ? 3 : 2) : (rit.maxS >= rit.baan.lengteM / 2 ? 1 : 0);
  return {
    baanId: rit.baanId, ritId: rit.ritId, autoId: rit.autoId, meters, munten: rit.munten, finish: rit.finish, oorzaak: rit.oorzaak,
    credits: opbrengst(meters, rit.finish, eerste, rit.munten, rit.flitsen), eersteFinish: eerste,
    botsingen: rit.botsingen, flitsen: rit.flitsen, boete: BOETE * rit.flitsen, sterren,
  };
}
