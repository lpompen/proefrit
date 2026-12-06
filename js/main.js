import { DT, MAX_NIVEAU, kost, nieuweRit, lanceer, stuur, stap, resultaat } from './sim.js';
import { BANEN, baan } from './banen.js';
import { nieuweSnapshot, migreer, laadSnapshot, bewaarSnapshot, betaal, koop } from './opslag.js';
import { speel, zetRijdlus, stopRitgeluid, zetAan, ontgrendel } from './audio.js';
import { VERSION } from './versie.js';
import { maakUI } from './ui.js';
import { maakWereld } from './view3d.js';

/* T2 runlog (binnen de toegewezen schrijfbestanden):
 * 2026-12-06: lokale Three.js gekopieerd met MIT LICENSE.txt.
 * Controlecode: node --check js/main.js; node --check js/ui.js;
 * node --check js/view3d.js; node --check js/vendor/three.module.js.
 * Run 2026-12-06 T2: syntaxcontrole exit 0; index zonder CDN-verwijzingen.
 * Node VM-harnas (code/uitvoer in het Vraag-Codex-runlog): Garage → Gereed →
 * Spannen → Rijden → Pauze → Rijden → Resultaat → Gereed: PASS.
 * Assertions: sleep <20 px annuleert; toetsenbordspanning 0,7 s; 12 ticks
 * per frame; frametijdclamp 0,10 s; geen ticks in pauze; één uitbetaling;
 * herstart wist spanning; hervat Spannen als Gereed: allemaal PASS.
 * Echte Three.js: ontbrekende WebGL-context retourneert null: PASS.
 * SHA-256 bron/doel Three.js gelijk: PASS. Projectie wagenmidden: 63,9%.
 * Echte sim.js + main.js in VM op 30/60/120 fps: telkens finish Meetstrook,
 * 70 meter, 438 ticks en één betaling (opslagstub): PASS.
 * Echte sim/main/opslag-keten: finish 70 m, beloning 44, saldo 54,
 * Stuwdam open, herladen, upgrade C, voorkeur behouden en dubbele betaling
 * geweigerd: PASS. laadSnapshot()-resultaat {ok,snap} wordt uitgepakt.
 * Browser-, geluid- en offlinecontrole blijven onderdeel van hoofdtaak T4.
 */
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
let gekozen = snap.unlockedTrack || BANEN[0].id;
let fase = 'Garage', voorPauze = 'Gereed', rit = null, vorige = null;
let accumulator = 0, laatsteTijd = null, spanning = 0, spanTijd = 0;
let pointer = null, oorsprongY = 0, oorsprongX = 0, doelBijSleep = 0;
let toetsen = new Set(), spanBron = null, bezig = false, onbewaard = false;
let laatsteSpangeluid = -1;
const betaald = new Set();
const ui = maakUI({ version: VERSION, banen: BANEN, maxNiveau: MAX_NIVEAU, kost,
  acties: {
    start: () => { ontgrendel(); start(); },
    garage, pauze, hervat,
    instellingen: () => { wissel('Instellingen'); ui.instellingen(snap.instellingen); },
    instelling: instelling,
    baan: id => { if (vrij(id)) { gekozen = id; garage(); } },
    koop: onderdeel => { ontgrendel(); wijzigOnderSlot(() => {
      if (fase !== 'Garage') return;
      const kandidaat = kopie(snap), n = kandidaat.upgradeLevels[onderdeel];
      if (n >= MAX_NIVEAU || kandidaat.credits < kost(n)) return;
      const aankoop = koop(kandidaat, onderdeel);
      if (aankoop?.ok === false) { ui.melding(aankoop.fout || 'Kopen is niet gelukt.'); return; }
      if (slaOp(kandidaat)) { snap = kandidaat; speel('upgrade'); ui.garage(snap,gekozen); }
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
function vrij(id) { if (DEV && BANEN.some(b=>b.id===id)) return true; return BANEN.findIndex(b=>b.id===id) <= Math.max(0,BANEN.findIndex(b=>b.id===snap.unlockedTrack)) && BANEN.some(b=>b.id===id); }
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
  fase = naar; accumulator = 0; laatsteTijd = null;
  ui.toestand(fase);
}
function garage() {
  wisInvoer(); stopRitgeluid(); wissel('Garage');
  if (!vrij(gekozen)) gekozen = BANEN[0].id;
  ui.garage(snap, gekozen);
}
function start() {
  if (!['Garage','Resultaat'].includes(fase)) return;
  wijzigOnderSlot(() => {
    if (!['Garage','Resultaat'].includes(fase)) return;
    if (!vrij(gekozen)) gekozen = BANEN[0].id;
    const kandidaat = kopie(snap), ritId = kandidaat.nextRunId++;
    if (!slaOp(kandidaat)) return;
    snap = kandidaat; wisInvoer(); stopRitgeluid();
    rit = nieuweRit({baanId:gekozen,niveaus:{...snap.upgradeLevels},ritId});
    vorige = {...rit}; wissel('Gereed');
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
    const oudRecord = record(r.baanId), oudVrij = snap.unlockedTrack, oudSaldo = snap.credits;
    const kandidaat = kopie(snap);
    const betaling = betaal(kandidaat,r);
    if (betaling?.ok === false) throw new Error(betaling.fout || 'Uitbetaling mislukt');
    snap = kandidaat; onbewaard = !slaOp(snap);
    const nieuwRecord = record(r.baanId,kandidaat) > oudRecord;
    if (nieuwRecord) speel('record');
    if (fase === 'Resultaat') ui.resultaat(r,record(r.baanId),nieuwRecord,Math.max(0,snap.credits-oudSaldo),oudVrij !== snap.unlockedTrack ? snap.unlockedTrack : null);
  });
}

ui.startzone.addEventListener('pointerdown', e => {
  if (fase !== 'Gereed' || pointer !== null || !e.isPrimary || e.button !== 0) return;
  e.preventDefault(); pointer=e.pointerId; oorsprongY=e.clientY;
  ui.startzone.setPointerCapture(pointer); beginSpannen('pointer');
});
ui.startzone.addEventListener('pointermove', e => {
  if (e.pointerId !== pointer || fase !== 'Spannen') return;
  const schaal = 360/document.getElementById('spel').clientWidth;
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
    if (fase === 'Garage') garage();
  } catch { ui.melding('De opgeslagen voortgang kon niet worden vernieuwd.'); }
});

const geluidEvents = new Set(['lanceer','schamp','landing','harde_impact','verlies','finish']);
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
      for (const event of events) {
        const naam=typeof event === 'string' ? event : event.type;
        if (geluidEvents.has(naam)) speel(naam);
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
    wereld?.toon(beeld,b,snap.instellingen); ui.hud(rit,b,spanning);
  } else wereld?.toon({s:0,x:b.spawnX || 0,y:0,v:0},b,snap.instellingen);
  requestAnimationFrame(frame);
}
garage(); requestAnimationFrame(frame);
// Testhaak alleen met ?dev: elke baan bekijken zonder de voortgang aan te passen.
if (DEV) window.__proefrit = { kies(id) { gekozen = id; garage(); }, get rit() { return rit; } };
// Lokaal (ontwikkelen) geen service worker: anders levert de cache oude modules.
if ('serviceWorker' in navigator && !['localhost', '127.0.0.1'].includes(location.hostname)) {
  navigator.serviceWorker.register('./sw.js').catch(fout => {
    console.warn('Proefrit: offline-installatie mislukt', fout);
    ui.melding('Offline spelen is nog niet beschikbaar. Online kun je verder spelen.');
  });
}
