// Proefrit — uitsluitend presentatie; de hoofdlus beheert alle toestand.
// Kind-UI (5–7 jaar): pictogrammen i.p.v. tekst, knoppen ≥ 64 px, tekst ≥ 22 px, geen emoji.
import { WERELDEN, LEVELS_PER_WERELD, levelLijst } from './levels.js';
import { AUTOS } from './sim.js';
const wereldNaam = id => WERELDEN.find(w => w.id === id)?.naam || id;
// 'stuwdam' -> 'Stuwdam'; 'stuwdam:7' -> 'Stuwdam 7'
export const baannaam = id => { const [w, n] = String(id).split(':'); return n ? `${wereldNaam(w)} ${n}` : wereldNaam(w); };
// Moment (ms na het tonen van de uitslag) waarop ster i verschijnt; main speelt dan het stergeluid.
export const sterMoment = i => 450 + i * 500;
const begrens = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const veilig = waarde => String(waarde).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const svg = (inhoud, vb = '0 0 48 48') => `<svg viewBox="${vb}" aria-hidden="true" focusable="false">${inhoud}</svg>`;
const lijn = 'fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"';
const STER = 'M24 4l5.9 12.1 13.3 1.9-9.6 9.3 2.3 13.2L24 34.3l-11.9 6.2 2.3-13.2-9.6-9.3 13.3-1.9z';
const handvorm = '<rect x="18" y="4" width="11" height="32" rx="5.5"/><rect x="11" y="24" width="29" height="28" rx="11"/><rect x="4" y="30" width="11" height="17" rx="5.5" transform="rotate(-30 9.5 38.5)"/>';
const icoon = {
  schild: svg(`<path ${lijn} d="M24 5l16 6v12c0 10-7 17-16 20C15 40 8 33 8 23V11z"/><path ${lijn} d="M17 24l5 5 9-10"/>`),
  raket: svg(`<path ${lijn} d="M24 4c8 6 10 16 8 26H16c-2-10 0-20 8-26z"/><circle ${lijn} cx="24" cy="17" r="4"/><path ${lijn} d="M16 25l-7 8 7 1M32 25l7 8-7 1M20 36l4 8 4-8"/>`),
  wiel: svg(`<circle ${lijn} cx="24" cy="24" r="18"/><circle ${lijn} cx="24" cy="24" r="6"/><path ${lijn} d="M24 6v12M24 30v12M6 24h12M30 24h12"/>`),
  munt: svg('<circle cx="24" cy="24" r="20" fill="#ffc928" stroke="#c48a00" stroke-width="4"/><circle cx="24" cy="24" r="11" fill="none" stroke="#e3a400" stroke-width="3"/>'),
  plus: svg('<path fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" d="M24 9v30M9 24h30"/>'),
  vink: svg('<path fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" d="M10 25l9 9 19-20"/>'),
  slot: svg(`<rect ${lijn} x="10" y="21" width="28" height="22" rx="5"/><path ${lijn} d="M16 21v-6a8 8 0 0 1 16 0v6"/><circle cx="24" cy="32" r="3" fill="currentColor"/>`),
  slotOpen: svg(`<rect ${lijn} x="10" y="21" width="28" height="22" rx="5"/><path ${lijn} d="M16 21v-6a8 8 0 0 1 15-4"/>`),
  speel: svg('<path fill="currentColor" stroke="currentColor" stroke-width="4" stroke-linejoin="round" d="M16 9l24 15-24 15z"/>'),
  pauze: svg('<rect x="11" y="8" width="9" height="32" rx="3" fill="currentColor"/><rect x="28" y="8" width="9" height="32" rx="3" fill="currentColor"/>'),
  huis: svg(`<path ${lijn} d="M6 23L24 8l18 15M11 19v22h26V19"/><path ${lijn} d="M20 41V30h8v11"/>`),
  opnieuw: svg(`<path ${lijn} d="M38 26a14 14 0 1 1-4-12"/><path ${lijn} d="M36 6v9h-9"/>`),
  volgende: svg(`<path ${lijn} d="M8 24h30M27 13l11 11-11 11"/>`),
  terug: svg(`<path ${lijn} d="M40 24H10M21 13L10 24l11 11"/>`),
  tandwiel: svg(`<circle ${lijn} cx="24" cy="24" r="8"/><path fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" d="M24 5v6M24 37v6M5 24h6M37 24h6M10.6 10.6l4.2 4.2M33.2 33.2l4.2 4.2M10.6 37.4l4.2-4.2M33.2 14.8l4.2-4.2"/>`),
  vlag: svg(`<path ${lijn} d="M10 45V5"/><path d="M12 6h27l-7 9 7 9H12z" fill="#e5484d" stroke="#1d2b3a" stroke-width="3" stroke-linejoin="round"/>`),
  auto: svg('<path d="M3 34v-8l8-3 7-9h13l8 9 6 2v9z" fill="currentColor" stroke="#1d2b3a" stroke-width="2.5" stroke-linejoin="round"/><path d="M20 16h5v7H14zM28 16h3l6 7h-9z" fill="#d6f3ff"/><circle cx="14" cy="35" r="5.5" fill="#1d2b3a"/><circle cx="36" cy="35" r="5.5" fill="#1d2b3a"/>'),
  hand: svg(`<g fill="#1d2b3a" stroke="#1d2b3a" stroke-width="6">${handvorm}</g><g fill="#fff">${handvorm}</g>`, '-4 -4 52 62'),
  pijlLinks: svg(`<path ${lijn} stroke-width="6" d="M30 10L16 24l14 14"/>`),
  pijlRechts: svg(`<path ${lijn} stroke-width="6" d="M18 10l14 14-14 14"/>`),
  botsing: svg(`<path ${lijn} d="M24 4l4 12 12-5-6 11 10 6-12 2 2 13-10-8-10 8 2-13-12-2 10-6-6-11 12 5z"/>`),
  weg: svg(`<path ${lijn} d="M15 44L21 4M33 44L27 4"/><path fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-dasharray="5 7" d="M24 42V6"/>`),
  golven: svg(`<path ${lijn} d="M4 18c5-5 8-5 13 0s8 5 13 0 8-5 14 0M4 30c5-5 8-5 13 0s8 5 13 0 8-5 14 0"/>`),
  zon: svg(`<circle ${lijn} cx="24" cy="24" r="9"/><path ${lijn} d="M24 4v5M24 39v5M4 24h5M39 24h5M10 10l3.5 3.5M34.5 34.5L38 38M10 38l3.5-3.5M34.5 13.5L38 10"/>`),
  brug: svg(`<path ${lijn} d="M4 18h40M10 42c0-15 28-15 28 0M17 18v11M24 18v9M31 18v11"/>`),
  planeet: svg(`<circle ${lijn} cx="24" cy="24" r="10"/><path ${lijn} d="M6 31C2 24 12 15 26 11M42 17c4 7-6 16-20 20"/>`),
  kaart: svg(`<path ${lijn} d="M6 12l12-5 12 5 12-5v29l-12 5-12-5-12 5zM18 7v29M30 12v29"/>`)
};
// Silhouet per auto-vorm in de autokleur (kijkt naar rechts).
const AUTOVORM = {
  rond: ['M4 32v-9q0-6 8-8l8-8h18l9 8q9 1 9 8v9z', 'M22 9h8v7H15zM33 9h3l6 7H33z', ''],
  laag: ['M2 32v-6l12-4 10-6h14l8 6 14 2v8z', 'M25 17h8v5H17zM36 17h3l5 5H36z', '<path d="M3 18h10v3H3zM5 21h3v5H5z" fill="#1d2b3a"/>'],
  vleugel: ['M6 32v-7l10-5 12-5h12l10 6 8 3v8z', 'M27 16h8v5H19zM38 16h2l6 5H38z', '<path d="M22 26L8 14l4 16zM44 26l12-12-2 16z" fill="#fff" stroke="#1d2b3a" stroke-width="2.5" stroke-linejoin="round"/><path d="M8 22L5 8l9 10z" fill="#1d2b3a"/>'],
  breed: ['M2 34V20q0-6 8-6h4l4-6h24l4 6h4q8 0 8 6v14z', 'M20 9h10v6H17zM33 9h8l4 6H33z', '<path d="M0 30h64v6H0z" fill="#3a2a1d"/>'],
  sport: ['M3 32v-6l14-5 9-6h12l9 7 14 3v7z', 'M26 16h9v5H18zM38 16h2l6 5H38z', '<path d="M3 14h12v3H3zM6 17h3v8H6z" fill="#1d2b3a"/>']
};
const autoPlaatje = (vorm, kleur) => {
  const [romp, raam, extra] = AUTOVORM[vorm] || AUTOVORM.rond, w = vorm === 'breed' ? 7.5 : 6;
  return svg(`${extra && vorm !== 'breed' ? extra : ''}<path d="${romp}" fill="${kleur}" stroke="#1d2b3a" stroke-width="2.5" stroke-linejoin="round"/>${vorm === 'breed' ? extra : ''}<path d="${raam}" fill="#d6f3ff"/><circle cx="18" cy="33" r="${w}" fill="#1d2b3a"/><circle cx="48" cy="33" r="${w}" fill="#1d2b3a"/><circle cx="18" cy="33" r="2.5" fill="#cfd6dd"/><circle cx="48" cy="33" r="2.5" fill="#cfd6dd"/>`, '0 0 64 42');
};
const ster = (aan, vertraging = 0) => `<svg class="ster" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path class="leeg" d="${STER}"/>${aan ? `<path class="vol" style="--d:${vertraging}ms" d="${STER}"/>` : ''}</svg>`;
const sterrenRij = n => [0, 1, 2].map(i => ster(i < n)).join('');
const BAANSTIJL = { meetstrook: ['#2fae4e', icoon.weg], stuwdam: ['#2b86e0', icoon.golven], zoutvlakte: ['#ef8f12', icoon.zon], kloofbrug: ['#d9473f', icoon.brug], ruimte: ['#6b4bd8', icoon.planeet] };
const HINTICOON = { C: icoon.schild, L: icoon.raket, R: icoon.wiel };
const HINTKLEUR = { C: '#7a5cf0', L: '#ef5a3c', R: '#2f9fd8' };
const HINTNAAM = { C: 'schild', L: 'raket', R: 'banden' };
const tipLabel = o => `Tip: maak je ${HINTNAAM[o]} sterker`;
const hintje = o => `<span class="hintje" role="img" aria-label="${tipLabel(o)}" style="--kleur:${HINTKLEUR[o]}">${HINTICOON[o]}</span>`;
const stijl = wereld => BAANSTIJL[wereld] || ['#2fae4e', icoon.weg];
const ONDERDELEN = [
  ['C', 'Schild', 'sterker maken', icoon.schild, '#7a5cf0'],
  ['L', 'Raket', 'sterker maken', icoon.raket, '#ef5a3c'],
  ['R', 'Banden', 'sneller maken', icoon.wiel, '#2f9fd8']
];

export function maakUI({ version, maxNiveau, kost, acties }) {
  let laatsteMunten = 0;
  const $ = id => document.getElementById(id);
  const rustig = matchMedia('(prefers-reduced-motion: reduce)').matches;
  $('versie').textContent = `versie ${version}`;
  $('pauze').innerHTML = icoon.pauze;
  $('autootje').innerHTML = icoon.auto;
  $('muntpic').innerHTML = icoon.munt;
  $('vlag').innerHTML = icoon.vlag;
  $('sleephand').innerHTML = icoon.hand;
  $('rijhint').innerHTML = icoon.pijlLinks + `<span class="rijhand">${icoon.hand}</span>` + icoon.pijlRechts;
  $('panelen').addEventListener('click', e => {
    const knop = e.target.closest('button[data-actie]');
    if (knop && !knop.disabled) acties[knop.dataset.actie]?.(knop.dataset.waarde);
  });
  $('panelen').addEventListener('change', e => {
    if (e.target.dataset.instelling) acties.instelling(e.target.dataset.instelling, e.target.checked);
  });
  $('pauze').addEventListener('click', acties.pauze);
  function paneel(html, klasse = '') { $('panelen').innerHTML = `<section class="paneel ${klasse}">${html}</section>`; }
  function knop(actie, beeld, label, klasse = 'rond', waarde = '') {
    return `<button data-actie="${actie}" ${waarde ? `data-waarde="${veilig(waarde)}"` : ''} class="${klasse}" aria-label="${veilig(label)}">${beeld}</button>`;
  }
  const saldo = n => `<span class="saldo" aria-label="${n} munten">${icoon.munt}<b>${n}</b></span>`;
  return {
    startzone: $('startzone'), canvas: $('wereld'),
    melding(tekst) { $('melding').textContent = tekst; $('melding').hidden = !tekst; },
    geenWebGL() { $('geen-webgl').hidden = false; },
    toestand(fase, tip = null) {
      $('panelen').innerHTML = '';
      $('tip').hidden = !tip;
      if (tip) { $('tip').innerHTML = HINTICOON[tip]; $('tip').style.setProperty('--kleur', HINTKLEUR[tip]); $('tip').setAttribute('aria-label', tipLabel(tip)); }
      $('hud').hidden = !['Gereed','Spannen','Rijden'].includes(fase);
      $('merk').hidden = !$('hud').hidden;
      $('pauze').hidden = !['Gereed','Spannen','Rijden'].includes(fase);
      $('startzone').hidden = !['Gereed','Spannen'].includes(fase);
      $('startzone').dataset.fase = fase;
      $('rijhint').hidden = fase !== 'Rijden';
    },
    // level: het gekozen level-object; tekort: hint-onderdeel is voor de gekozen auto nog te zwak;
    // hint: onderdeel-tip voor dit level en deze auto (of null); neem: id van een andere eigen auto die het level al aankan.
    garage(snap, level, { tekort = false, hint = level.hint ?? null, neem = null } = {}) {
      const [kleur, beeld] = stijl(level.wereld), upg = snap.autos[snap.gekozenAuto] || { C: 0, L: 0, R: 0 };
      const n = begrens(snap.sterren?.[level.id] || 0, 0, 3);
      const kaart = `<button class="levelkaart" data-actie="kaart" style="--kleur:${kleur}" aria-label="${veilig(baannaam(level.id))}, ${n} van 3 sterren. Kies een ander level"><span class="tegel-icoon">${beeld}</span><span class="levelnr">${level.nummer}</span><span class="tegel-sterren">${sterrenRij(n)}</span>${hint ? hintje(hint) : ''}<span class="kaartje">${icoon.kaart}</span></button>`;
      const autoTegels = AUTOS.map(a => {
        const bezit = !!snap.autos[a.id], gekozen = bezit && snap.gekozenAuto === a.id, kan = bezit || snap.credits >= a.prijs;
        const bonus = ONDERDELEN.map(([id, , , beeld, kl]) => `<span class="bonusje${a.basis[id] ? '' : ' nul'}" style="--kleur:${kl}">${beeld}<span class="bsterren">${Array.from({ length: a.basis[id] }, () => ster(true)).join('')}</span></span>`).join('');
        const onder = bezit ? (gekozen ? `<span class="vinkje">${icoon.vink}</span>` : '<span class="vinkje leeg"></span>')
          : `<span class="autoprijs">${icoon.slot}${icoon.munt}<b>${a.prijs}</b></span>`;
        const label = bezit ? `${a.naam}, kies deze auto${gekozen ? ' (gekozen)' : ''}` : `${a.naam} kopen voor ${a.prijs} munten`;
        const actie = bezit ? 'kiesauto' : 'koopauto';
        return `<button class="autotegel${gekozen ? ' gekozen' : ''}${bezit ? '' : ' dicht'}${!bezit && kan ? ' kan' : ''}${neem === a.id ? ' wiebel' : ''}" data-actie="${actie}" data-waarde="${a.id}" style="--kleur:${a.kleur}" ${kan ? '' : 'disabled'} aria-pressed="${gekozen}" aria-label="${veilig(label)}"><span class="autoplaatje">${autoPlaatje(a.vorm, a.kleur)}</span><span class="bonus">${bonus}</span><span class="autonaam">${a.naam}</span>${onder}</button>`;
      }).join('');
      const kaarten = ONDERDELEN.map(([id, naam, doel, beeld, kleur]) => {
        const n = upg[id], vol = n >= maxNiveau, prijs = kost(n);
        const markeer = hint === id, puls = markeer && tekort;
        const bolletjes = Array.from({ length: maxNiveau }, (_, i) => `<i class="${i < n ? 'aan' : ''}"></i>`).join('');
        const kan = snap.credits >= prijs;
        const actie = vol
          ? `<span class="prijs"></span><button class="koop vol" disabled aria-label="${naam} is helemaal vol">${icoon.vink}</button>`
          : `<span class="prijs">${icoon.munt}<b>${prijs}</b></span><button class="koop${puls && kan ? ' puls' : ''}" data-actie="koop" data-waarde="${id}" ${kan ? '' : 'disabled'} aria-label="${naam} ${doel} voor ${prijs} munten">${icoon.plus}</button>`;
        return `<div class="onderdeel${markeer ? ' hint' : ''}${puls ? ' puls' : ''}" style="--kleur:${kleur}"><span class="onderdeel-icoon" role="img" aria-label="${naam}${markeer ? ' (tip voor dit level)' : ''}">${beeld}</span><span class="niveau" role="img" aria-label="niveau ${n} van ${maxNiveau}">${bolletjes}</span>${actie}</div>`;
      }).join('');
      paneel(`<div class="kop"><h2>Garage</h2>${saldo(snap.credits)}</div><div class="autorij" role="group" aria-label="Kies je auto">${autoTegels}</div>${kaart}<div class="onderdelen">${kaarten}</div><div class="acties">${knop('start', icoon.speel, 'Start', 'start')}${knop('instellingen', icoon.tandwiel, 'Instellingen')}</div>`, 'garage');
    },
    // Eenmalig na de overstap naar 1.3: munten en onderdelen beginnen opnieuw.
    uitleg() {
      paneel(`<div class="uitleg"><span class="uitleg-auto">${autoPlaatje('rond', AUTOS[0].kleur)}</span><h2>Nieuw: de autowinkel!</h2><p>Je munten en onderdelen beginnen opnieuw. Je sterren en levels blijven.</p></div><div class="acties midden">${knop('uitlegok', icoon.vink, 'OK', 'start')}</div>`, 'midden');
    },
    // open: id => boolean (level of 'wereld:1'); houdt rekening met ?dev.
    wereldkaart(snap, open) {
      const tegels = WERELDEN.map(w => {
        const dicht = !open(`${w.id}:1`), [kleur, beeld] = stijl(w.id);
        const som = dicht ? 0 : levelLijst(w.id).reduce((t, l) => t + begrens(snap.sterren?.[l.id] || 0, 0, 3), 0);
        return `<button class="wereld" data-actie="wereld" data-waarde="${veilig(w.id)}" style="--kleur:${kleur}" ${dicht ? 'disabled' : ''} aria-label="${w.naam}${dicht ? ', nog op slot' : `, ${som} van ${LEVELS_PER_WERELD * 3} sterren`}"><span class="tegel-icoon">${dicht ? icoon.slot : beeld}</span><span class="wereld-naam">${w.naam}</span><span class="wereld-sterren">${dicht ? '' : `${ster(true)}<b>${som}</b><small> van ${LEVELS_PER_WERELD * 3}</small>`}</span></button>`;
      }).join('');
      paneel(`<div class="kop">${knop('garage', icoon.terug, 'Terug naar de garage')}<h2>Kies een wereld</h2></div><div class="werelden">${tegels}</div>`, 'kaart');
    },
    // Slingerpad: 5 rijen van 4, rij om rij van richting wisselend (CSS), het eerstvolgende nog niet gehaalde level pulseert.
    levelpad(snap, wereldId, gekozen, open) {
      const [kleur, beeld] = stijl(wereldId), lijst = levelLijst(wereldId);
      const gehaald = l => !!snap.records?.[l.id]?.finish;
      const volgend = lijst.find(l => open(l.id) && !gehaald(l))?.id;
      const rondje = l => {
        const dicht = !open(l.id), s = dicht ? 0 : begrens(snap.sterren?.[l.id] || 0, 0, 3);
        return `<button class="rondje${l.id === volgend ? ' nu' : ''}" data-actie="level" data-waarde="${veilig(l.id)}" aria-pressed="${l.id === gekozen}" ${dicht ? 'disabled' : ''} aria-label="Level ${l.nummer}${dicht ? ', nog op slot' : `, ${s} van 3 sterren`}${l.hint ? `, ${tipLabel(l.hint)}` : ''}"><span class="rnr">${dicht ? icoon.slot : l.nummer}</span><span class="tegel-sterren">${sterrenRij(s)}</span>${l.hint ? `<span class="rhint" style="--kleur:${HINTKLEUR[l.hint]}">${HINTICOON[l.hint]}</span>` : ''}</button>`;
      };
      const rijen = Array.from({ length: Math.ceil(lijst.length / 4) }, (_, r) => `<div class="padrij${r % 2 ? ' om' : ''}">${lijst.slice(r * 4, r * 4 + 4).map(rondje).join('')}</div>`).join('');
      paneel(`<div class="kop wereldkop">${knop('kaart', icoon.terug, 'Terug naar de wereldkaart')}<span class="tegel-icoon">${beeld}</span><h2>${wereldNaam(wereldId)}</h2></div><div class="levelpad" role="group" aria-label="Kies een level">${rijen}</div>`, 'pad');
      $('panelen').firstChild.style.setProperty('--kleur', kleur);
    },
    instellingen(instellingen) {
      paneel(`<h2>Instellingen</h2>${[['geluid','Geluid'],['minderCamerabeweging','Rustige camera'],['minderDeeltjes','Minder effecten']].map(([key,label]) => `<label class="instelling"><input type="checkbox" data-instelling="${key}" ${instellingen[key] ? 'checked' : ''}>${label}</label>`).join('')}<div class="acties">${knop('garage', icoon.terug, 'Terug naar de garage', 'start')}</div>`);
    },
    pauze() { paneel(`<h2>Pauze</h2><div class="acties midden">${knop('garage', icoon.huis, 'Naar de garage')}${knop('hervat', icoon.speel, 'Verder rijden', 'start')}</div>`, 'midden'); },
    // r: uitkomst van sim.resultaat (met sterren 0–3 en botsingen); de rest berekent main.
    // verder: null | 'start' | 'garage' (volgend level open; garage bij tekort); eind: laatste level van de wereld;
    // tip: onderdeel ('C'|'L'|'R') dat nu moet worden verbeterd; nieuweWereld: wereld-id die net openging.
    resultaat(r, { nieuwRecord = false, beloning = 0, nieuweWereld = null, verder = null, eind = false, tip = null, munten = 0, totaalMunten = 0 } = {}) {
      const n = begrens(Math.floor(r.sterren) || 0, 0, 3);
      const titel = r.finish ? 'Gehaald!' : r.oorzaak === 'val' ? 'Oeps, gevallen!' : 'Goed geprobeerd!';
      const sterren = [0, 1, 2].map(i => ster(i < n, sterMoment(i))).join('');
      const botsTip = r.finish && n < 3 && r.botsingen > 0 ? `<p class="tip">${icoon.botsing}<span>Niet botsen = 3 sterren</span></p>` : '';
      const tipHtml = tip ? `<p class="tip">${hintje(tip)}<span>Maak je ${HINTNAAM[tip]} sterker</span></p>` : botsTip;
      const extra = (nieuwRecord ? '<span class="badge">Nieuw record!</span>' : '')
        + (nieuweWereld ? `<span class="badge open" style="--kleur:${stijl(nieuweWereld)[0]}">${icoon.slotOpen}${stijl(nieuweWereld)[1]}${wereldNaam(nieuweWereld)}</span>` : '');
      const tot = Math.min(30, Math.max(totaalMunten, munten)), pak = Math.min(munten, tot);
      const gepakt = tot ? `<div class="gepakt" role="img" aria-label="${pak} van ${tot} munten opgepakt">${Array.from({ length: tot }, (_, i) => `<span class="${i < pak ? 'pak' : 'mis'}">${icoon.munt}</span>`).join('')}</div>` : '';
      const grootAls = verder || eind;
      const knoppen = knop('garage', icoon.huis, 'Naar de garage')
        + knop('start', icoon.opnieuw, 'Nog een keer', grootAls ? 'rond' : 'start')
        + (verder ? knop('volgende', icoon.volgende, verder === 'garage' ? 'Verder: eerst je onderdeel verbeteren in de garage' : 'Verder naar het volgende level', 'start') : '')
        + (eind && !verder ? knop('kaart', icoon.kaart, 'Naar de wereldkaart', 'start') : '');
      paneel(`<h2>${titel}</h2><div class="sterren" role="img" aria-label="${n} van 3 sterren">${sterren}</div><div class="uitslag">${r.meters}<small> m</small></div><div class="munten" aria-label="${beloning} munten erbij">${icoon.munt}<b>+<span id="muntteller">${rustig ? beloning : 0}</span></b></div>${gepakt}${extra ? `<div class="extra">${extra}</div>` : ''}${tipHtml}<div class="acties midden">${knoppen}</div>`, 'resultaat');
      if (rustig || !beloning) return;
      const teller = $('muntteller'), begin = performance.now() + sterMoment(0), duur = 900;
      const tel = nu => {
        if (!teller.isConnected) return;
        const f = begrens((nu - begin) / duur);
        teller.textContent = Math.round(beloning * f);
        if (f < 1) requestAnimationFrame(tel);
      };
      requestAnimationFrame(tel);
    },
    hud(rit, b, spanning) {
      $('afstand').textContent = Math.floor(Math.max(0, rit.s));
      $('hud').style.setProperty('--v', begrens(rit.s / b.lengteM));
      const m = rit.munten || 0;
      $('muntaantal').textContent = m;
      if (m > laatsteMunten) { const t = $('muntteller-hud'); t.classList.remove('hup'); void t.offsetWidth; t.classList.add('hup'); }
      laatsteMunten = m;
      $('spanmeter').style.setProperty('--s', begrens(spanning));
    }
  };
}
