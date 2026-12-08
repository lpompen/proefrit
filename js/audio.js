// Proefrit-geluid: alles met WebAudio-synthese, geen audiobestanden.
// Uitgangspunt: prettig voor de oren. Zachte sinus- en driehoeksklanken, altijd een korte aanzet (geen klikken),
// lowpass op ruis, en de hele mix door een zachte filter en compressor. Finish = 1,0; rijlus ca. -14 dB; contacten -6 dB.
const db = d => Math.pow(10, d / 20);
export const MASTER = 0.8;          // hoofdvolume
export const EFFECT = 1.0;          // effectenvolume
export const DEMP = 0.0;            // 0 = geen demping, 1 = stil (alleen via zetAan(false) volledig uit)
const FINISH_NIVEAU = 0.42;
const LUS_NIVEAU = FINISH_NIVEAU * db(-14);
const CONTACT_NIVEAU = FINISH_NIVEAU * db(-6);
const MAX_CONTACTEN = 2;
const CONTACT_MIN_MS = 90;
const LUS_FADE = 0.12;

export const NAMEN = ['spannen', 'lanceer', 'schamp', 'landing', 'harde_impact', 'verlies', 'finish', 'record', 'upgrade', 'ster', 'zweef', 'munt', 'modder', 'boost', 'flits', 'klap', 'pion', 'kuil', 'olie', 'gat', 'rots_val', 'kassa'];

let ctx = null, master = null, galm = null, aan = true, ruisBuf = null;
let lus = null;
let contacten = [];
let laatsteContact = -1e9;
let muntReeks = 0, laatsteMunt = -1e9;
let eenmalig = new Set();           // 'finish' / 'verlies' per rit
let stemmen = new Set();            // alle ritstemmen, om bij herstart te stoppen

const effectGain = () => EFFECT * (1 - DEMP) * MASTER;

export function ontgrendel() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = aan ? effectGain() : 0;
  // Zachte top eraf en pieken afvlakken: niets klinkt scherp of plots luid.
  const toonfilter = ctx.createBiquadFilter(); toonfilter.type = 'lowpass'; toonfilter.frequency.value = 7000; toonfilter.Q.value = 0.5;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -20; comp.knee.value = 18; comp.ratio.value = 3; comp.attack.value = 0.005; comp.release.value = 0.2;
  master.connect(toonfilter); toonfilter.connect(comp); comp.connect(ctx.destination);
  // Lichte galm (korte echo met demping) voor de muzikale klanken.
  galm = ctx.createGain(); galm.gain.value = 0.22;
  const vertraging = ctx.createDelay(1); vertraging.delayTime.value = 0.16;
  const terug = ctx.createGain(); terug.gain.value = 0.32;
  const demping = ctx.createBiquadFilter(); demping.type = 'lowpass'; demping.frequency.value = 2400;
  galm.connect(vertraging); vertraging.connect(demping); demping.connect(terug); terug.connect(vertraging); demping.connect(master);
  ruisBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = ruisBuf.getChannelData(0);
  for (let i = 0, laatst = 0; i < d.length; i++) { laatst = laatst * 0.6 + (Math.random() * 2 - 1) * 0.4; d[i] = laatst * 1.6; } // iets donkerder dan wit
}

export function zetAan(bool) {
  aan = !!bool;
  if (master) master.gain.setTargetAtTime(aan ? effectGain() : 0, ctx.currentTime, 0.02);
  if (!aan) stopRitgeluid();
}

function bewaar(bron) { stemmen.add(bron); bron.onended = () => stemmen.delete(bron); }

// Eén zachte toon: aanzet in 'aan' s, daarna exponentieel uitklinken over de hele duur.
function toon(f0, f1, dur, niveau, t0, { type = 'sine', aanzet = 0.012, metGalm = false } = {}) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(niveau, t0 + aanzet);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(master);
  if (metGalm && galm) g.connect(galm);
  o.start(t0); o.stop(t0 + dur + 0.05);
  bewaar(o);
}

// Belletje: grondtoon plus zachte boventoon, zoals een marimba.
function bel(f, dur, niveau, t0) {
  toon(f, f, dur, niveau, t0, { aanzet: 0.006, metGalm: true });
  toon(f * 2, f * 2, dur * 0.45, niveau * 0.18, t0, { aanzet: 0.004, metGalm: true });
}

// Gefilterde ruis met een filterzwiep van van → naar.
function ruis(dur, niveau, van, naar, t0, { type = 'lowpass', aanzet = 0.01 } = {}) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = ruisBuf; s.loop = true;
  f.type = type; f.Q.value = 0.7;
  f.frequency.setValueAtTime(van, t0); if (naar !== van) f.frequency.exponentialRampToValueAtTime(naar, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(niveau, t0 + aanzet);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(f); f.connect(g); g.connect(master);
  s.start(t0, Math.random()); s.stop(t0 + dur + 0.05);
  bewaar(s);
}

// Contacten (schamp, landing, harde impact): maximaal twee stemmen, niet vaker dan eens per 90 ms.
function contactToegestaan(dur, nu) {
  contacten = contacten.filter(e => e > nu);
  if (contacten.length >= MAX_CONTACTEN || (nu - laatsteContact) * 1000 < CONTACT_MIN_MS) return false;
  contacten.push(nu + dur); laatsteContact = nu;
  return true;
}

/** speel(naam, opties?) — opties.impact (0..1) schaalt landing en harde_impact. Onbekende namen doen niets. */
export function speel(naam, opties) {
  if (!ctx || !aan || ctx.state === 'closed') return;
  if (ctx.state === 'suspended') ctx.resume();
  const t = ctx.currentTime + 0.005, imp = Math.min(1, Math.max(0.1, (opties && opties.impact) ?? 0.6));
  switch (naam) {
    case 'spannen': // zacht oplopend 'opwinden', 0,35 s; de aanroeper herhaalt zolang invoer actief is
      toon(330, 392, 0.35, 0.12 * FINISH_NIVEAU, t, { aanzet: 0.06 }); break;
    case 'lanceer': // zachte luchtzwiep met een lage duw eronder
      ruis(0.32, 0.45 * FINISH_NIVEAU, 1800, 300, t, { type: 'bandpass', aanzet: 0.03 });
      toon(150, 75, 0.22, 0.4 * FINISH_NIVEAU, t, { aanzet: 0.01 });
      break;
    case 'schamp': // kort, zacht geschuur
      if (!contactToegestaan(0.16, t)) return;
      ruis(0.16, CONTACT_NIVEAU * 0.55, 1400, 700, t, { type: 'bandpass', aanzet: 0.015 }); break;
    case 'landing': { // ronde, lage plof
      if (!contactToegestaan(0.24, t)) return;
      const n = CONTACT_NIVEAU * (0.5 + 0.5 * imp);
      toon(120, 55, 0.24, n, t, { aanzet: 0.006 });
      ruis(0.12, n * 0.35, 500, 200, t);
      break;
    }
    case 'harde_impact': { // vriendelijke 'boing': zachte toonsprong omhoog en weer omlaag
      if (!contactToegestaan(0.34, t)) return;
      const n = CONTACT_NIVEAU * (0.5 + 0.3 * imp);
      toon(220, 440, 0.12, n, t, { aanzet: 0.01 });
      toon(440, 196, 0.22, n * 0.85, t + 0.1, { aanzet: 0.02 });
      break;
    }
    case 'verlies': // twee zachte dalende noten, eenmaal per rit
      if (eenmalig.has('einde')) return; eenmalig.add('einde');
      bel(392, 0.35, FINISH_NIVEAU * 0.55, t);
      bel(293.66, 0.55, FINISH_NIVEAU * 0.55, t + 0.18);
      break;
    case 'finish': // vrolijk belletjesloopje C-E-G-C, eenmaal per rit
      if (eenmalig.has('einde')) return; eenmalig.add('einde');
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => bel(f, i === 3 ? 0.9 : 0.4, FINISH_NIVEAU * (i === 3 ? 0.75 : 0.6), t + i * 0.11));
      break;
    case 'record': // twinkeling na de finishreeks
      [1318.5, 1567.98, 2093].forEach((f, i) => bel(f, 0.35, FINISH_NIVEAU * 0.28, t + 0.5 + i * 0.07));
      break;
    case 'upgrade': // zacht 'plop-ding'
      toon(440, 660, 0.09, CONTACT_NIVEAU * 0.6, t, { aanzet: 0.008 });
      bel(880, 0.3, CONTACT_NIVEAU * 0.7, t + 0.07);
      break;
    case 'zweef': // ruimte: zacht dalend, ijl 'wegzweven' (voor een val in de ruimte; vervangt het botsgeluid)
      toon(520, 130, 1.6, FINISH_NIVEAU * 0.3, t, { aanzet: 0.15, metGalm: true });
      toon(782, 195, 1.8, FINISH_NIVEAU * 0.12, t + 0.1, { aanzet: 0.2, metGalm: true });
      break;
    case 'munt': { // helder 'pling' in twee tonen; elke munt iets hoger in een snelle reeks (max. 5 stapjes)
      const nu = ctx.currentTime;
      muntReeks = nu - laatsteMunt < 0.6 ? Math.min(muntReeks + 1, 5) : 0; laatsteMunt = nu;
      const f = 987.77 * Math.pow(2, muntReeks / 12);
      toon(f, f, 0.07, CONTACT_NIVEAU * 0.35, t, { type: 'triangle', aanzet: 0.004 });
      bel(f * 1.5, 0.22, CONTACT_NIVEAU * 0.45, t + 0.06);
      break;
    }
    case 'modder': // zacht, laag 'sploerp' met doffe ruis
      if (!contactToegestaan(0.3, t)) return;
      ruis(0.28, CONTACT_NIVEAU * 0.45, 420, 160, t, { aanzet: 0.04 });
      toon(150, 90, 0.2, CONTACT_NIVEAU * 0.3, t, { aanzet: 0.03 });
      break;
    case 'boost': // vrolijke opwaartse zwiep
      ruis(0.38, CONTACT_NIVEAU * 0.4, 500, 3000, t, { type: 'bandpass', aanzet: 0.05 });
      toon(260, 620, 0.3, CONTACT_NIVEAU * 0.35, t, { aanzet: 0.04, metGalm: true });
      break;
    case 'flits': // camera-klik en een korte zoem
      ruis(0.05, CONTACT_NIVEAU * 0.7, 3500, 3500, t, { type: 'bandpass', aanzet: 0.003 });
      toon(1400, 2400, 0.28, CONTACT_NIVEAU * 0.25, t + 0.05, { aanzet: 0.03, metGalm: true });
      break;
    case 'klap': // blikken klap: doffe bons met twee korte metaaltonen (eigen stem naast schamp/harde_impact)
      ruis(0.18, CONTACT_NIVEAU * 0.7, 2200, 300, t, { aanzet: 0.005 });
      toon(110, 50, 0.26, CONTACT_NIVEAU * 0.8, t, { aanzet: 0.006 });
      toon(523, 500, 0.22, CONTACT_NIVEAU * 0.25, t, { type: 'triangle', aanzet: 0.004 });
      toon(788, 760, 0.16, CONTACT_NIVEAU * 0.18, t + 0.03, { type: 'triangle', aanzet: 0.004 });
      break;
    case 'pion': // hol 'plok'
      toon(420, 190, 0.12, CONTACT_NIVEAU * 0.7, t, { type: 'triangle', aanzet: 0.004 });
      break;
    case 'kuil': // hobbel: twee doffe bonkjes
      if (!contactToegestaan(0.26, t)) return;
      toon(95, 45, 0.14, CONTACT_NIVEAU, t, { aanzet: 0.006 });
      toon(80, 40, 0.14, CONTACT_NIVEAU * 0.7, t + 0.11, { aanzet: 0.006 });
      ruis(0.2, CONTACT_NIVEAU * 0.3, 600, 200, t);
      break;
    case 'olie': // slippen: zacht piepen dat heen en weer gaat
      for (let i = 0; i < 3; i++) toon(i % 2 ? 900 : 720, i % 2 ? 720 : 900, 0.2, CONTACT_NIVEAU * 0.22, t + i * 0.18, { aanzet: 0.04 });
      ruis(0.55, CONTACT_NIVEAU * 0.2, 1600, 1100, t, { type: 'bandpass', aanzet: 0.08 });
      break;
    case 'gat': // fluitje omlaag
      toon(880, 140, 0.9, FINISH_NIVEAU * 0.35, t, { aanzet: 0.05, metGalm: true });
      break;
    case 'rots_val': // gerommel
      ruis(0.9, CONTACT_NIVEAU * 0.6, 240, 110, t, { aanzet: 0.18 });
      toon(70, 45, 0.7, CONTACT_NIVEAU * 0.4, t, { aanzet: 0.12 });
      break;
    case 'kassa': // 'ka-tsjing' bij kopen
      ruis(0.06, CONTACT_NIVEAU * 0.4, 2500, 2500, t, { type: 'bandpass', aanzet: 0.004 });
      bel(1046.5, 0.18, CONTACT_NIVEAU * 0.55, t + 0.07);
      bel(1567.98, 0.45, CONTACT_NIVEAU * 0.6, t + 0.15);
      break;
    case 'ster': // klein belletje
      bel(1318.5, 0.3, CONTACT_NIVEAU * 0.5, t);
      break;
  }
}

/** zetRijdlus(aan, snelheid01, inLucht): zacht elektrisch zoemen dat met de snelheid meestijgt; wind tijdens een sprong. */
export function zetRijdlus(aanzetten, snelheid01 = 0, inLucht = false) {
  if (!ctx || !aan) return;
  const t = ctx.currentTime, v = Math.min(1, Math.max(0, snelheid01));
  if (!aanzetten) { stopRitgeluid(); return; }
  if (!lus) {
    const gain = ctx.createGain(); gain.gain.setValueAtTime(0.0001, t);
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.Q.value = 0.6;
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), o3 = ctx.createOscillator();
    o1.type = 'triangle'; o2.type = 'sine'; o3.type = 'sine';
    const g3 = ctx.createGain(); g3.gain.value = 0.25;              // zachte motorwhine een octaaf hoger
    o1.connect(filter); o2.connect(filter); o3.connect(g3); g3.connect(filter);
    const band = ctx.createBufferSource(); band.buffer = ruisBuf; band.loop = true;
    const bandF = ctx.createBiquadFilter(); bandF.type = 'lowpass'; bandF.frequency.value = 380;
    const bandGain = ctx.createGain(); bandGain.gain.value = 0;
    const wind = ctx.createBiquadFilter(); wind.type = 'bandpass'; wind.frequency.value = 650; wind.Q.value = 0.5;
    const windGain = ctx.createGain(); windGain.gain.value = 0;
    band.connect(bandF); bandF.connect(bandGain); bandGain.connect(gain);
    band.connect(wind); wind.connect(windGain); windGain.connect(gain);
    filter.connect(gain); gain.connect(master);
    for (const o of [o1, o2, o3]) o.start(t);
    band.start(t);
    lus = { gain, filter, o1, o2, o3, band, bandGain, windGain };
  }
  const f = 70 + 120 * v;
  lus.o1.frequency.setTargetAtTime(f, t, 0.08);
  lus.o2.frequency.setTargetAtTime(f * 1.006, t, 0.08);
  lus.o3.frequency.setTargetAtTime(f * 3, t, 0.08);
  lus.filter.frequency.setTargetAtTime(350 + 900 * v, t, 0.08);
  lus.bandGain.gain.setTargetAtTime(inLucht ? 0 : 0.5 * v, t, 0.06);
  lus.windGain.gain.setTargetAtTime(inLucht ? 0.6 : 0, t, 0.1);
  lus.gain.gain.setTargetAtTime(v > 0.01 ? LUS_NIVEAU * (0.6 + 0.4 * v) : 0.0001, t, 0.06);
}

/** Fade de lus zacht uit (pauze, einde rit). */
export function stopRitgeluid() {
  if (!ctx || !lus) return;
  const l = lus, t = ctx.currentTime;
  lus = null;
  l.gain.gain.cancelScheduledValues(t);
  l.gain.gain.setValueAtTime(l.gain.gain.value, t);
  l.gain.gain.linearRampToValueAtTime(0, t + LUS_FADE);
  for (const o of [l.o1, l.o2, l.o3, l.band]) o.stop(t + LUS_FADE + 0.02);
}

/** Bij herstart: stop alle ritstemmen en geef finish/verlies weer vrij voor de nieuwe rit. */
export function nieuweRit() {
  stopRitgeluid();
  stemmen.forEach(s => { try { s.stop(); } catch (e) { /* al gestopt */ } });
  stemmen.clear(); contacten = []; laatsteContact = -1e9; muntReeks = 0; laatsteMunt = -1e9; eenmalig = new Set();
}
