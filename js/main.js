import { DT, MAX_NIVEAU, kost, eisVoorAuto, AUTOS, nieuweRit, lanceer, stuur, stap, resultaat } from './sim.js';
import { baan, ontleedId, wereldVan, volgendLevelId, CURVE } from './levels.js';
import { nieuweSnapshot, migreer, laadSnapshot, bewaarSnapshot, betaal, koop, koopAuto, kiesAuto, uitlegGezien, uitleg14Gezien, bewaarSterren, isOpen } from './opslag.js';
import { CATEGORIEEN, onderdeel as pimpOnderdeel, pimpVan, heeftPimp, koopPimp, kiesPimp } from './pimp.js';
import { speel, zetRijdlus, stopRitgeluid, zetAan, ontgrendel, nieuweRit as nieuwRitgeluid } from './audio.js';
import { VERSION } from './versie.js';
import { maakUI, sterMoment } from './ui.js';
import { maakWereld, maakVoorbeeld } from './view3d.js';

const kopie = x => JSON.parse(JSON.stringify(x));
const begrens = (x, a, b) => Math.max(a, Math.min(b, x));
const minderBeweging = matchMedia('(prefers-reduced-motion: reduce)').matches;
function metVoorkeuren(snapshot) {
  snapshot.instellingen = {geluid:true,minderCamerabeweging:minderBeweging,minderDeeltjes:minderBeweging,...snapshot.instellingen};
  return snapshot;
}
let laadFout = false;
function leesSnapshot(fallback = nieuweSnapshot()) {
  const geladen = laadSnapshot();
  if (geladen?.ok === false) { laadFout = true; return migreer(fallback); }
  return migreer(geladen?.snap ?? geladen ?? fallback);
}
let snap;
try { snap = leesSnapshot(); }
catch { laadFout = true; snap = nieuweSnapshot(); }
metVoorkeuren(snap);
const EERSTE = 'meetstrook:1';
let gekozen = snap.laatsteLevel || EERSTE;
let fase = 'Garage', voorPauze = 'Gereed', rit = null, vorige = null;
let accumulator = 0, laatsteTijd = null, spanning = 0, spanTijd = 0;
let pointer = null, oorsprongY = 0, oorsprongX = 0, doelBijSleep = 0;
let toetsen = new Set(), spanBron = null, bezig = false, onbewaard = false;
let laatsteSpangeluid = -1;
let mooiAuto = null, soort = CATEGORIEEN[0], voorbeeld = null, pasTimer = 0;
const betaald = new Set();
const ui = maakUI({ version: VERSION, maxNiveau: MAX_NIVEAU, kost,
  acties: {
    start: () => { ontgrendel(); start(); },
    garage, pauze, hervat,
    instellingen: () => { wissel('Instellingen'); ui.instellingen(snap.instellingen); },
    instelling: instelling,
    kaart: () => { if (fase === 'Garage' || fase === 'Resultaat') wereldkaart(); },
    wereld: w => { if (vrij(`${w}:1`)) levelpad(w); },
    level: id => { if (vrij(id)) { gekozen = id; bewaarLaatste(); garage(); } },
    volgende: () => {
      const id = volgendeBaan();
      if (!id || fase !== 'Resultaat') return;
      gekozen = id; ontgrendel();
      if (tekort(id)) { bewaarLaatste(); garage(); } else start();
    },
    koop: onderdeel => { ontgrendel(); wijzigOnderSlot(() => {
      if (fase !== 'Garage') return;
      const kandidaat = kopie(snap), n = kandidaat.autos[kandidaat.gekozenAuto]?.[onderdeel];
      if (n === undefined || n >= MAX_NIVEAU || kandidaat.credits < kost(n)) return;
      const aankoop = koop(kandidaat, onderdeel);
      if (aankoop?.ok === false) { ui.melding(aankoop.fout || 'Kopen is niet gelukt.'); return; }
      if (slaOp(kandidaat)) { snap = kandidaat; speel('upgrade'); garage(); }
    }); },
    koopauto: id => { ontgrendel(); wijzigOnderSlot(() => {
      if (fase !== 'Garage') return;
      const kandidaat = kopie(snap), aankoop = koopAuto(kandidaat, id);
      if (aankoop?.ok === false) return; // te weinig munten of al in bezit: niets doen
      if (slaOp(kandidaat)) { snap = kandidaat; speel('upgrade'); garage(); }
    }); },
    kiesauto: id => { wijzigOnderSlot(() => {
      if (fase !== 'Garage' || snap.gekozenAuto === id) return;
      const kandidaat = kopie(snap);
      if (kiesAuto(kandidaat, id)?.ok === false) return;
      if (slaOp(kandidaat)) { snap = kandidaat; garage(); }
    }); },
    mooi: id => { if (fase === 'Garage' && snap.autos[id]) { ontgrendel(); mooiAuto = id; soort = CATEGORIEEN[0]; mooi(); } },
    soort: c => { if (fase === 'Mooi' && CATEGORIEEN.includes(c)) { soort = c; mooi(); } },
    stuk: id => { ontgrendel(); wijzigOnderSlot(() => {
      const x = pimpOnderdeel(id);
      if (fase !== 'Mooi' || !x) return;
      const bezit = heeftPimp(snap, mooiAuto, id);
      if (!bezit && snap.credits < x.prijs) { pas(x); return; }
      const kandidaat = kopie(snap);
      if (!(bezit ? kiesPimp : koopPimp)(kandidaat, mooiAuto, id).ok || !slaOp(kandidaat)) return;
      snap = kandidaat; speel(bezit ? 'upgrade' : 'kassa'); mooi();
      if (!bezit) ui.muntvlucht(id);
    }); },
    uitlegok: () => { wijzigOnderSlot(() => {
      const kandidaat = uitlegGezien(kopie(snap));
      if (slaOp(kandidaat)) { snap = kandidaat; begin(); }
    }); },
    uitleg14ok: () => { wijzigOnderSlot(() => {
      const kandidaat = uitleg14Gezien(kopie(snap));
      if (slaOp(kandidaat)) { snap = kandidaat; begin(); }
    }); }
  }
});
let wereld = maakWereld(ui.canvas);
if (!wereld) ui.geenWebGL();
ui.canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault(); pauze(); wereld?.verwijder(); wereld = null; ui.geenWebGL();
});
zetAan(snap.instellingen.geluid);
if (laadFout) ui.melding('Voortgang kon niet worden geladen. Je speelt met de beschikbare geheugenstand.');

const DEV = new URLSearchParams(location.search).has('dev');
function vrij(id) { return !!ontleedId(id) && (DEV || isOpen(snap, id)); }
function volgendeBaan() { const id = volgendLevelId(gekozen); return id && vrij(id) ? id : null; }
// Het hint-onderdeel van een tuning-level is nog te zwak voor de eis.
function tekort(id, autoId = snap.gekozenAuto) {
  const l = baan(id), upg = snap.autos[autoId];
  return !!l.hint && !!upg && upg[l.hint] < eisVoorAuto(l.eis, autoId)[l.hint];
}
// Tip alleen tonen als de gekozen auto dat onderdeel echt nodig heeft (eis ≥ 1).
function hintVoor(id) { const l = baan(id); return l.hint && eisVoorAuto(l.eis, snap.gekozenAuto)[l.hint] >= 1 ? l.hint : null; }
// Een andere eigen auto die dit level al aankan, terwijl de gekozen auto tekortschiet.
function neemAuto(id) { return tekort(id) ? Object.keys(snap.autos).find(a => a !== snap.gekozenAuto && !tekort(id, a)) ?? null : null; }
const upgrades = () => ({ ...snap.autos[snap.gekozenAuto] });
function bewaarLaatste() {
  wijzigOnderSlot(() => {
    if (!isOpen(snap, gekozen) || snap.laatsteLevel === gekozen) return;
    const kandidaat = kopie(snap); kandidaat.laatsteLevel = gekozen;
    if (slaOp(kandidaat)) snap = kandidaat;
  });
}
function record(id, snapshot = snap) {
  const r = snapshot.records?.[id];
  return typeof r === 'number' ? r : (r?.meters || 0);
}
function slaOp(kandidaat) {
  try {
    const r = bewaarSnapshot(kandidaat);
    if (!r?.ok) throw new Error(r?.fout || 'Opslag niet beschikbaar');
    ui.melding(''); return true;
  } catch {
    ui.melding('Opslaan lukt niet. Houd dit venster open en maak ruimte vrij of sta lokale opslag toe.');
    return false;
  }
}
async function wijzigOnderSlot(actie) {
  if (bezig) return;
  bezig = true;
  try {
    const uitvoeren = () => {
      if (onbewaard) {
        if (!slaOp(snap)) return;
        onbewaard = false;
      }
      // Binnen een Web Lock steeds de nieuwste stand laden: twee tabbladen
      // reserveren zo verschillende rit-ID's en kopen geen dubbel saldo op.
      try { snap = metVoorkeuren(leesSnapshot(snap)); } catch { /* geldige geheugenstand */ }
      actie();
    };
    if (navigator.locks?.request) await navigator.locks.request('proefrit-opslag', uitvoeren);
    else uitvoeren();
  } catch (fout) {
    console.error('Proefrit: actie mislukt', fout);
    ui.melding('Deze actie is niet gelukt. Probeer het opnieuw.');
  } finally { bezig = false; }
}
function wisInvoer() {
  if (rit) stuur(rit,rit.x);
  if (pointer !== null && ui.startzone.hasPointerCapture?.(pointer)) ui.startzone.releasePointerCapture(pointer);
  if (pointer !== null && ui.canvas.hasPointerCapture?.(pointer)) ui.canvas.releasePointerCapture(pointer);
  toetsen.clear(); pointer = null; spanBron = null; spanning = 0; spanTijd = 0;
}
function wissel(naar) {
  clearTimeout(pasTimer);
  if (naar !== 'Mooi') { voorbeeld?.stop(); voorbeeld = null; }
  fase = naar; accumulator = 0; laatsteTijd = null;
  ui.toestand(fase, fase === 'Gereed' ? hintVoor(gekozen) : null);
}
function garage() {
  wisInvoer(); stopRitgeluid(); wissel('Garage');
  if (!vrij(gekozen)) gekozen = EERSTE;
  wereld?.kiesAuto(snap.gekozenAuto); wereld?.zetPimp(pimpVan(snap));
  ui.garage(snap, baan(gekozen), { tekort: tekort(gekozen), hint: hintVoor(gekozen), neem: neemAuto(gekozen) });
}
// Eenmalige uitleg: eerst 1.3, dan 1.4, dan de garage.
function begin() {
  if (!snap.uitleg13 && !snap.uitleg14) return garage();
  wissel('Garage');
  if (snap.uitleg13) ui.uitleg(); else ui.uitleg14();
}
function mooi() {
  if (fase !== 'Mooi') wissel('Mooi');
  clearTimeout(pasTimer);
  const canvas = ui.mooi(snap, mooiAuto, soort), keuze = pimpVan(snap, mooiAuto);
  if (voorbeeld) voorbeeld.zet(mooiAuto, keuze);
  else voorbeeld = maakVoorbeeld(canvas, mooiAuto, keuze, snap.instellingen);
  canvas.hidden = !voorbeeld;
}
// Te weinig munten: drie seconden passen, dan terug.
function pas(x) {
  clearTimeout(pasTimer);
  voorbeeld?.zet(mooiAuto, { ...pimpVan(snap, mooiAuto), [x.categorie]: x.id }); ui.passen(true);
  pasTimer = setTimeout(() => { voorbeeld?.zet(mooiAuto, pimpVan(snap, mooiAuto)); ui.passen(false); }, 3000);
}
function wereldkaart() { wissel('Garage'); ui.wereldkaart(snap, vrij); }
function levelpad(w) { wissel('Garage'); ui.levelpad(snap, w, gekozen, vrij); }
function start() {
  if (!['Garage','Resultaat'].includes(fase)) return;
  wijzigOnderSlot(() => {
    if (!['Garage','Resultaat'].includes(fase)) return;
    if (!vrij(gekozen)) gekozen = EERSTE;
    const kandidaat = kopie(snap), ritId = kandidaat.nextRunId++;
    if (isOpen(kandidaat, gekozen)) kandidaat.laatsteLevel = gekozen;
    if (!slaOp(kandidaat)) return;
    snap = kandidaat; wisInvoer(); nieuwRitgeluid();
    rit = nieuweRit({baanId:gekozen,autoId:snap.gekozenAuto,niveaus:upgrades(),ritId});
    wereld?.kiesAuto(rit.autoId); wereld?.zetPimp(pimpVan(snap, rit.autoId));
    vorige = {...rit}; wissel('Gereed');
    const l = baan(gekozen);
    if (!snap.records?.[gekozen]?.finish) ui.nieuwHint(CURVE[l.nummer]?.nieuw14);
    if (document.hidden) pauze();
  });
}
function beginSpannen(bron) {
  if (fase !== 'Gereed') return;
  ontgrendel(); spanBron = bron; spanning = 0; spanTijd = 0; laatsteSpangeluid = -1;
  wissel('Spannen'); speel('spannen'); laatsteSpangeluid=performance.now();
}
function loslaten() {
  if (fase !== 'Spannen') return;
  const p = spanning, geldig = spanBron === 'toets' ? p > 0 : p >= 20/140;
  wisInvoer(); stopRitgeluid();
  if (!geldig) { wissel('Gereed'); return; }
  lanceer(rit,p); vorige={...rit}; wissel('Rijden');
  // Het lanceer-event komt van de engine; geluid wordt hieronder uit events vertaald.
}
function pauze() {
  if (!['Gereed','Spannen','Rijden'].includes(fase)) return;
  voorPauze = fase; wisInvoer(); stopRitgeluid(); speel('pauze');
  wissel('Pauze'); ui.pauze();
}
function hervat() {
  if (fase !== 'Pauze') return;
  ontgrendel(); wisInvoer(); stopRitgeluid();
  wissel(voorPauze === 'Spannen' ? 'Gereed' : voorPauze);
  vorige = {...rit};
}
function instelling(key, waarde) {
  ontgrendel();
  wijzigOnderSlot(() => {
    const kandidaat = kopie(snap); kandidaat.instellingen[key] = waarde;
    if (slaOp(kandidaat)) { snap = kandidaat; zetAan(snap.instellingen.geluid); }
    ui.instellingen(snap.instellingen);
  });
}
function eindig() {
  if (fase !== 'Rijden') return;
  const r = resultaat(rit);
  if (betaald.has(r.ritId)) return;
  betaald.add(r.ritId); wisInvoer(); stopRitgeluid(); wissel('Resultaat');
  // Bevries de uitkomst voordat de asynchrone opslagvergrendeling start.
  wijzigOnderSlot(() => {
    const oudRecord = record(r.baanId), oudSaldo = snap.credits;
    const kandidaat = kopie(snap);
    const betaling = betaal(kandidaat,r);
    if (betaling?.ok === false) throw new Error(betaling.fout || 'Uitbetaling mislukt');
    snap = bewaarSterren(kandidaat, r.baanId, r.sterren); onbewaard = !slaOp(snap);
    const nieuwRecord = record(r.baanId,snap) > oudRecord;
    if (nieuwRecord) speel('record');
    if (fase !== 'Resultaat') return;
    const volgende = volgendeBaan(), l = baan(r.baanId);
    const nieuweWereld = (betaling.geopend || []).map(ontleedId).find(o => o && o.nummer === 1)?.wereld ?? null;
    const tip = !r.finish && tekort(r.baanId) ? l.hint : volgende && tekort(volgende) ? baan(volgende).hint : null;
    ui.resultaat(r,{nieuwRecord,beloning:Math.max(0,snap.credits-oudSaldo),nieuweWereld,verder:volgende ? (tekort(volgende) ? 'garage' : 'start') : null,eind:!volgendLevelId(r.baanId),tip,munten:r.munten,totaalMunten:l.munten?.length ?? 0});
    for (let i = 0; i < r.sterren; i++) setTimeout(() => { if (fase === 'Resultaat' && rit?.ritId === r.ritId) speel('ster'); }, sterMoment(i));
  });
}

ui.startzone.addEventListener('pointerdown', e => {
  if (fase !== 'Gereed' || pointer !== null || !e.isPrimary || e.button !== 0) return;
  e.preventDefault(); pointer=e.pointerId; oorsprongY=e.clientY;
  ui.startzone.setPointerCapture(pointer); beginSpannen('pointer');
});
ui.startzone.addEventListener('pointermove', e => {
  if (e.pointerId !== pointer || fase !== 'Spannen') return;
  const schaal = 360/Math.min(450,document.getElementById('spel').clientWidth);
  spanning = begrens((e.clientY-oorsprongY)*schaal,0,140)/140;
});
ui.startzone.addEventListener('pointerup', e => { if (e.pointerId === pointer) loslaten(); });
function annuleerPointer(e) {
  if (e.pointerId !== pointer) return;
  if (fase === 'Spannen') { wisInvoer(); stopRitgeluid(); wissel('Gereed'); }
  else { pointer=null; if (rit) stuur(rit,rit.x); }
}
ui.startzone.addEventListener('pointercancel', annuleerPointer);
ui.startzone.addEventListener('lostpointercapture', annuleerPointer);
ui.canvas.addEventListener('pointerdown', e => {
  if (fase !== 'Rijden' || pointer !== null || !e.isPrimary || e.button !== 0) return;
  e.preventDefault(); pointer=e.pointerId; oorsprongX=e.clientX; doelBijSleep=rit.x;
  ui.canvas.setPointerCapture(pointer);
});
ui.canvas.addEventListener('pointermove', e => {
  if (fase !== 'Rijden' || e.pointerId !== pointer) return;
  const b=baan(gekozen), breedte=Math.max(...b.segmenten.map(s=>s.halveBreedte))*2;
  stuur(rit,doelBijSleep+(e.clientX-oorsprongX)/ui.canvas.clientWidth*breedte);
});
ui.canvas.addEventListener('pointerup', e => { if(e.pointerId===pointer) { pointer=null; ui.canvas.releasePointerCapture(e.pointerId); } });
ui.canvas.addEventListener('pointercancel', annuleerPointer);
ui.canvas.addEventListener('lostpointercapture', annuleerPointer);
window.addEventListener('keydown', e => {
  if (['INPUT','SELECT','TEXTAREA','BUTTON'].includes(document.activeElement?.tagName) && !['Rijden','Gereed','Spannen'].includes(fase)) return;
  if (e.code === 'Escape') { e.preventDefault(); if (!e.repeat) pauze(); return; }
  if (!['Space','ArrowLeft','ArrowRight','KeyA','KeyD'].includes(e.code) || !['Gereed','Spannen','Rijden'].includes(fase)) return;
  e.preventDefault(); toetsen.add(e.code);
  if (e.code === 'Space' && !e.repeat && fase === 'Gereed') beginSpannen('toets');
});
window.addEventListener('keyup', e => {
  toetsen.delete(e.code);
  if (e.code === 'Space' && spanBron === 'toets') { e.preventDefault(); loslaten(); }
  if (fase === 'Rijden' && ['ArrowLeft','ArrowRight','KeyA','KeyD'].includes(e.code) && !toetsen.size) stuur(rit,rit.x);
});
window.addEventListener('blur', pauze);
document.addEventListener('visibilitychange', () => { if (document.hidden) pauze(); });
window.addEventListener('storage', e => {
  if (e.key !== 'proefrit-v1' || onbewaard || bezig) return;
  try {
    snap=metVoorkeuren(leesSnapshot(snap)); zetAan(snap.instellingen.geluid);
    if (fase === 'Garage') garage(); else if (fase === 'Mooi') mooi();
  } catch { ui.melding('De opgeslagen voortgang kon niet worden vernieuwd.'); }
});

const geluidEvents = new Set(['lanceer','schamp','landing','harde_impact','verlies','finish','munt','modder','boost','flits','klap','pion','kuil','olie','gat','rots_val']);
const rustigBeeld = () => !!(snap.instellingen.minderCamerabeweging || snap.instellingen.minderDeeltjes);
function frame(tijd) {
  const dt = laatsteTijd === null ? 0 : begrens((tijd-laatsteTijd)/1000,0,.10);
  laatsteTijd=tijd;
  if (fase === 'Spannen') {
    if (spanBron === 'toets') { spanTijd+=dt; spanning=begrens(spanTijd/.7,0,1); }
    if (tijd-laatsteSpangeluid>350) { laatsteSpangeluid=tijd; speel('spannen'); }
  }
  if (fase === 'Rijden') {
    accumulator+=dt;
    let stappen=0;
    while (accumulator+1e-10 >= DT && stappen<12 && fase === 'Rijden') {
      vorige={...rit};
      const richting=Number(toetsen.has('ArrowRight')||toetsen.has('KeyD'))-Number(toetsen.has('ArrowLeft')||toetsen.has('KeyA'));
      if (richting) stuur(rit,rit.x+richting*2);
      const events=stap(rit);
      accumulator=Math.max(0,accumulator-DT); stappen++;
      // Stop ritstemmen vóór de eindklank, zodat finish/verlies uit kunnen klinken.
      if (rit.fase === 'klaar') eindig();
      // In de ruimte zweeft de auto weg: zweefgeluid i.p.v. botsgeluid bij een val.
      const stil = rit.oorzaak === 'val' && wereldVan(gekozen) === 'ruimte';
      for (const event of events) {
        const naam=typeof event === 'string' ? event : event.type;
        if (stil && naam === 'harde_impact') { speel('zweef'); continue; }
        if (geluidEvents.has(naam)) speel(naam);
        if (naam === 'flits') ui.flits(rustigBeeld());
      }
    }
    if (stappen===12) accumulator=Math.min(accumulator,DT);
    if (fase === 'Rijden') zetRijdlus(true,begrens(rit.v/34,0,1),!!rit.lucht);
  }
  const b=baan(gekozen);
  if (rit && ['Gereed','Spannen','Rijden','Pauze','Resultaat'].includes(fase)) {
    const a=fase === 'Rijden' ? begrens(accumulator/DT,0,1) : 1;
    const beeld={...rit};
    for (const key of ['s','x','y','v']) beeld[key]=vorige[key]+(rit[key]-vorige[key])*a;
    wereld?.toon(beeld,b,snap.instellingen,{spanning}); ui.hud(rit,b,spanning);
  } else wereld?.toon({s:0,x:b.spawnX || 0,y:0,v:0},b,snap.instellingen,{autoId:snap.gekozenAuto});
  requestAnimationFrame(frame);
}
begin();
requestAnimationFrame(frame);
// Testhaak alleen met ?dev: elk level bekijken zonder de voortgang aan te passen.
if (DEV) window.__proefrit = {
  kies(id) { if (ontleedId(id)) { gekozen = id; garage(); } },
  kiesAuto(id) { if (!AUTOS.some(a => a.id === id)) return; const k = kopie(snap); k.autos[id] ??= { C: 0, L: 0, R: 0 }; k.gekozenAuto = id; if (slaOp(k)) { snap = k; garage(); } },
  munten(n) { const k = kopie(snap); k.credits = Math.max(0, Math.floor(Number(n) || 0)); if (slaOp(k)) { snap = k; garage(); } },
  pimp(autoId, id) { // kopen zonder te betalen
    const k = kopie(snap), x = pimpOnderdeel(id);
    if (!x || !k.autos[autoId]) return;
    k.credits += x.prijs;
    if (!koopPimp(k, autoId, id).ok) { k.credits -= x.prijs; kiesPimp(k, autoId, id); }
    if (slaOp(k)) { snap = k; garage(); }
  },
  flits() { speel('flits'); ui.flits(rustigBeeld()); },
  get rit() { return rit; }
};
// Lokaal (ontwikkelen) geen service worker: anders levert de cache oude modules.
if ('serviceWorker' in navigator && !['localhost', '127.0.0.1'].includes(location.hostname)) {
  navigator.serviceWorker.register('./sw.js').catch(fout => {
    console.warn('Proefrit: offline-installatie mislukt', fout);
    ui.melding('Offline spelen is nog niet beschikbaar. Online kun je verder spelen.');
  });
}
