// Proefrit: de vier proefbanen. Pure data + validatie, geen DOM.
// Assen: s = langs de baan, x = dwars (0 = midden), y = hoogte. Eenheid: meter.
// De finishlijn ligt op s = lengteM; finishBreedte is de TOTALE breedte van de poort (|x| <= finishBreedte / 2).
// Een opening is een segment met steun:false (en opening:true): daar is geen wegdek.
// Optionele velden: zwaartekracht (m/s², standaard 9,81 in sim.js), zones [{id, soort: 'modder'|'boost', sStart, sEind}],
// munten [{id, s, x}] en per obstakel beweging {slag, periode, fase}. De 100 levels staan in levels.js en melden zich hier aan (registreerBanen).
// 1.4: obstakels[].soort/rijden/val en de lijsten gaten, flitsers en vlekken (docs/ontwerp-1-4.md, Datacontract).
export const SOORTEN = ['blok', 'kapot', 'langzaam', 'tegen', 'pion', 'hek', 'rots', 'krat', 'meteoor'];
export const INRIJDEN = 6; // m na sVan waarin een tegenligger nog niet botst (hij komt uit de zijweg)
const ROL_V = 1.5; // m/s van een rollende rots

export const seg = (sStart, sEind, starthoogte, eindhoogte, halveBreedte, grip, steun = true) =>
  ({ sStart, sEind, starthoogte, eindhoogte, halveBreedte, grip, steun, opening: !steun });

export function valideerBaan(b) {
  const f = (ok, msg) => { if (!ok) throw new Error(`baan ${b && b.id}: ${msg}`); };
  const getal = n => typeof n === 'number' && Number.isFinite(n);
  f(b && typeof b.id === 'string' && b.id, 'id ontbreekt');
  f(getal(b.lengteM) && b.lengteM > 0, 'lengteM moet positief zijn');
  f(getal(b.spawnX), 'spawnX ontbreekt');
  f(b.finishS === b.lengteM, 'precies één finish, op lengteM');
  f(getal(b.finishBreedte) && b.finishBreedte > 0, 'finishBreedte moet positief zijn');
  f(Array.isArray(b.segmenten) && b.segmenten.length > 0, 'segmenten ontbreken');
  b.segmenten.forEach((g, i) => {
    f(g.sEind > g.sStart, `segment ${i}: sEind moet groter zijn dan sStart`);
    f(getal(g.starthoogte) && getal(g.eindhoogte), `segment ${i}: hoogte ontbreekt`);
    f(g.halveBreedte > 0, `segment ${i}: halveBreedte moet positief zijn`);
    f(getal(g.grip) && g.grip >= 0, `segment ${i}: grip ongeldig`);
    f(typeof g.steun === 'boolean', `segment ${i}: steun ontbreekt`);
    if (g.steun) f(g.grip > 0, `segment ${i}: grip moet positief zijn op wegdek`);
    if (i === 0) f(g.sStart === 0, 'eerste segment begint niet op 0');
    else {
      const v = b.segmenten[i - 1];
      f(v.sEind === g.sStart, `segment ${i} sluit niet aan`);
      if (v.steun && g.steun) f(v.eindhoogte === g.starthoogte, `segment ${i}: hoogtesprong`);
    }
  });
  f(b.segmenten[b.segmenten.length - 1].sEind === b.lengteM, 'laatste segment eindigt niet op lengteM');
  f(b.zwaartekracht === undefined || (getal(b.zwaartekracht) && b.zwaartekracht > 0), 'zwaartekracht moet positief zijn');
  const ids = new Set();
  for (const o of b.obstakels) {
    f(o.id && !ids.has(o.id), `obstakel-id dubbel of leeg: ${o.id}`);
    ids.add(o.id);
    f(o.sEind > o.sStart && o.sStart >= 0, `obstakel ${o.id}: s-bereik ongeldig`);
    f(o.xMax > o.xMin, `obstakel ${o.id}: dwarsbereik ongeldig`);
    f(o.hoogte > 0, `obstakel ${o.id}: hoogte moet positief zijn`);
    f(o.soort === undefined || SOORTEN.includes(o.soort), `obstakel ${o.id}: soort ongeldig`);
    if (o.rijden) {
      const r = o.rijden;
      f(getal(r.v) && r.v !== 0 && getal(r.sVan) && getal(r.sTot) && r.sVan !== r.sTot && typeof r.herhaal === 'boolean' && getal(r.fase) && r.fase >= 0 && r.fase < 1, `obstakel ${o.id}: rijden ongeldig`);
    }
    if (o.val) f(getal(o.val.h0) && o.val.h0 > 0 && getal(o.val.vooruit) && o.val.vooruit > 0 && getal(o.val.rol) && o.val.rol >= 0 && Math.abs(o.val.rolRichting) === 1, `obstakel ${o.id}: val ongeldig`);
    if (o.beweging) {
      const { slag, periode, fase } = o.beweging;
      const hb = segmentBij(b, o.sStart)?.halveBreedte ?? 0;
      f(getal(slag) && slag >= 0 && getal(periode) && periode > 0 && getal(fase) && fase >= 0 && fase < 1, `obstakel ${o.id}: beweging ongeldig`);
      f(o.xMin - slag >= -hb && o.xMax + slag <= hb, `obstakel ${o.id}: beweging valt buiten de weg`);
    }
  }
  const zoneIds = new Set();
  (b.zones ?? []).forEach((z, i, lijst) => {
    f(z.id && !zoneIds.has(z.id), `zone-id dubbel of leeg: ${z.id}`);
    zoneIds.add(z.id);
    f(z.soort === 'modder' || z.soort === 'boost', `zone ${z.id}: soort ongeldig`);
    f(z.sStart >= 0 && z.sEind > z.sStart && z.sEind <= b.lengteM, `zone ${z.id}: s-bereik ongeldig`);
    if (i > 0) f(z.sStart >= lijst[i - 1].sEind, `zone ${z.id}: overlapt de vorige`);
  });
  const muntIds = new Set();
  for (const m of b.munten ?? []) {
    f(m.id && !muntIds.has(m.id), `munt-id dubbel of leeg: ${m.id}`);
    muntIds.add(m.id);
    f(getal(m.s) && getal(m.x) && m.s >= 0 && m.s <= b.lengteM, `munt ${m.id}: positie ongeldig`);
  }
  for (const [lijst, naam] of [[b.gaten, 'gat'], [b.flitsers, 'flitser'], [b.vlekken, 'vlek']]) {
    for (const v of lijst ?? []) {
      f(v.id && !ids.has(v.id), `${naam}-id dubbel of leeg: ${v.id}`);
      ids.add(v.id);
      f(v.sStart >= 0 && v.sEind > v.sStart && v.sEind <= b.lengteM, `${naam} ${v.id}: s-bereik ongeldig`);
      const hb = segmentBij(b, v.sStart)?.halveBreedte ?? 0, slag = v.beweging?.slag ?? 0;
      f(v.xMax > v.xMin && v.xMin - slag >= -hb - 1e-9 && v.xMax + slag <= hb + 1e-9, `${naam} ${v.id}: dwarsbereik ongeldig`);
      if (naam === 'vlek') f(v.soort === 'olie' ? Math.abs(v.duw) === 1 : v.soort === 'kuil', `vlek ${v.id}: soort of duw ongeldig`);
      if (naam === 'flitser') {
        f(Math.abs(v.kant) === 1 && getal(v.sPaal), `flitser ${v.id}: paal ongeldig`);
        if (v.beweging) f(v.beweging.periode > 0 && slag >= 0 && v.beweging.fase >= 0 && v.beweging.fase < 1, `flitser ${v.id}: beweging ongeldig`);
      }
    }
  }
  return b;
}

// Verschuiving (m, dwars) van een bewegend obstakel op rit-tijd t (s); zonder `beweging` staat het stil.
export const verschuiving = (o, t) => (o.beweging ? o.beweging.slag * Math.sin(2 * Math.PI * (t / o.beweging.periode + o.beweging.fase)) : 0);

// Middelpunt (s) van een rijdend voertuig op rit-tijd t; `herhaal` loopt rond van sVan naar sTot.
const rijAfstand = (r, t) => (Math.abs(r.v) * t + r.fase * Math.abs(r.sTot - r.sVan)) % Math.abs(r.sTot - r.sVan);
const rijMidden = (r, t) => (r.herhaal ? r.sVan + Math.sign(r.sTot - r.sVan) * rijAfstand(r, t)
  : (r.v > 0 ? Math.min(r.sTot, r.sVan + r.v * t) : Math.max(r.sTot, r.sVan + r.v * t)));

// Verplaatsing van een obstakel t.o.v. zijn box in de data, op rit-tijd t. valStartT = rit-tijd waarop de val begon, of null.
export function positie(o, t, valStartT = null, g = 9.81) {
  const ds = o.rijden ? rijMidden(o.rijden, t) - (o.sStart + o.sEind) / 2 : 0;
  let dx = verschuiving(o, t), dy = 0;
  const v = o.val;
  if (v) {
    if (valStartT === null) dy = v.h0;
    else {
      const tau = Math.max(0, t - valStartT);
      dy = Math.max(0, v.h0 - 0.5 * g * tau * tau);
      if (v.rol) dx = v.rolRichting * Math.min(v.rol, ROL_V * Math.max(0, tau - Math.sqrt(2 * v.h0 / g)));
    }
  }
  return { ds, dx, dy };
}

export const actief = (o, t) => !o.rijden?.herhaal || rijAfstand(o.rijden, t) >= INRIJDEN;

// Oppervlakken werken op het midden van de wagen (s, x).
const inVak = (v, s, x, dx = 0) => s >= v.sStart && s <= v.sEind && x >= v.xMin + dx && x <= v.xMax + dx;
export const gatBij = (b, s, x) => b.gaten?.find(g => inVak(g, s, x)) ?? null;
export const vlekBij = (b, s, x) => b.vlekken?.find(v => inVak(v, s, x)) ?? null;
export const straalBij = (b, s, x, t) => b.flitsers?.find(f => inVak(f, s, x, verschuiving(f, t))) ?? null;

// Zone (modder of boost) die s bevat, of null. Oude banen hebben geen `zones`.
export function zoneBij(b, s) {
  for (const z of b.zones ?? []) if (s >= z.sStart && s < z.sEind) return z;
  return null;
}

export const BANEN = [
  {
    id: 'meetstrook', naam: 'Meetstrook', lengteM: 70, spawnX: 0, finishS: 70, finishBreedte: 4,
    segmenten: [seg(0, 70, 0, 0, 3, 1)],
    obstakels: [],
  },
  {
    id: 'stuwdam', naam: 'Stuwdam', lengteM: 115, spawnX: 0, finishS: 115, finishBreedte: 3.6,
    segmenten: [seg(0, 30, 0, 0, 2.7, 1), seg(30, 46, 0, 4, 2.7, 1), seg(46, 115, 4, 4, 2.7, 1)],
    obstakels: [{ id: 'dam-1', sStart: 66, sEind: 68, xMin: 0.3, xMax: 2.7, hoogte: 1 }],
  },
  {
    id: 'zoutvlakte', naam: 'Zoutvlakte', lengteM: 150, spawnX: 0, finishS: 150, finishBreedte: 3.2,
    segmenten: [seg(0, 25, 0, 0, 2.4, 1), seg(25, 90, 0, 0, 2.4, 0.55), seg(90, 150, 0, 0, 2.4, 1)],
    obstakels: [
      { id: 'zout-1', sStart: 56, sEind: 58, xMin: -2.4, xMax: 0.6, hoogte: 1 },
      { id: 'zout-2', sStart: 96, sEind: 98, xMin: -0.6, xMax: 2.4, hoogte: 1 },
    ],
  },
  {
    id: 'kloofbrug', naam: 'Kloofbrug', lengteM: 185, spawnX: 0, finishS: 185, finishBreedte: 3,
    segmenten: [
      seg(0, 70, 0, 0, 2.2, 0.85),
      seg(70, 82, 0, 3, 2.2, 0.85), // lip
      seg(82, 90, 3, 3, 2.2, 0, false), // kloof
      seg(90, 100, 3, 3, 2.2, 0.85),
      seg(100, 130, 3, 0, 2.2, 0.85), // afdaling: nodig om niveau 0 de finish te laten halen
      seg(130, 185, 0, 0, 2.2, 0.85),
    ],
    obstakels: [],
  },
];

BANEN.forEach(valideerBaan);

const geregistreerd = new Map(); // level-id → baanobject (gevuld door levels.js)
export function registreerBanen(lijst) { for (const b of lijst) geregistreerd.set(b.id, valideerBaan(b)); }

// Oud id ('meetstrook') of, zodra levels.js geladen is, level-id ('meetstrook:7').
export function baan(id) {
  const b = BANEN.find(x => x.id === id) ?? geregistreerd.get(id);
  if (!b) throw new Error(`onbekende baan: ${id}`);
  return b;
}

// Segment dat s bevat; s = lengteM hoort nog bij het laatste segment. Buiten de baan: null.
export function segmentBij(b, s) {
  const lijst = b.segmenten;
  for (const g of lijst) if (s >= g.sStart && s < g.sEind) return g;
  const l = lijst[lijst.length - 1];
  return s === l.sEind ? l : null;
}

// Hoogte van het wegdek op s; null bij opening of buiten de baan.
export function wegHoogte(b, s) {
  const g = segmentBij(b, s);
  if (!g || !g.steun) return null;
  return g.starthoogte + (g.eindhoogte - g.starthoogte) * (s - g.sStart) / (g.sEind - g.sStart);
}

// Sinus van de hellingshoek van een segment (positief = klimmen).
export function sinHelling(g) {
  const dh = g.eindhoogte - g.starthoogte;
  return dh / Math.hypot(g.sEind - g.sStart, dh);
}
