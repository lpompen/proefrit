// Proefrit — uitsluitend presentatie; de hoofdlus beheert alle toestand.
// Kind-UI (5–7 jaar): pictogrammen i.p.v. tekst, knoppen ≥ 64 px, tekst ≥ 22 px, geen emoji.
import { WERELDEN, LEVELS_PER_WERELD, levelLijst } from './levels.js';
import { AUTOS, BOETE, autoVan } from './sim.js';
import { CATALOGUS, CATEGORIEEN, onderdeel, pimpVan, heeftPimp } from './pimp.js';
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
  kaart: svg(`<path ${lijn} d="M6 12l12-5 12 5 12-5v29l-12 5-12-5-12 5zM18 7v29M30 12v29"/>`),
  kwast: svg(`<path ${lijn} d="M40 6L22 24"/><path d="M19 23l7 7c-2 10-10 13-20 11 5-3 3-7 5-12 2-4 5-6 8-6z" fill="currentColor"/>`),
  flitspaal: svg(`<path ${lijn} d="M17 44V22M9 44h16"/><rect x="8" y="6" width="19" height="17" rx="4" fill="currentColor"/><circle cx="17" cy="14" r="4" fill="#fff"/><path ${lijn} d="M33 9l9-4M34 15h10M33 21l9 4"/>`),
  // pictogrammen van de zeven soorten bij "Mooi maken"
  lak: svg(`<path ${lijn} d="M10 18h28l-3 24H13zM10 18c0-14 28-14 28 0"/><path d="M13 20h22v8c-3 6-6-3-9 2s-7 1-13-1z" fill="currentColor"/>`),
  sticker: svg(`<path ${lijn} d="M8 8h32v20L28 40H8z"/><path ${lijn} d="M28 40V28h12"/>`),
  banden: svg('<circle cx="24" cy="24" r="16" fill="none" stroke="currentColor" stroke-width="11"/>'),
  stekels: svg(`<path d="M3 38l7-26 7 22 7-28 7 28 7-22 7 26z" fill="currentColor" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>`),
  spoiler: svg(`<path d="M4 12h40v8H4z" fill="currentColor"/><path ${lijn} d="M14 20l-3 18M34 20l3 18M5 40h38"/>`),
  lampen: svg(`<path ${lijn} d="M17 34c-12-9-8-28 7-28s19 19 7 28v4H17zM18 44h12"/>`)
};
const SOORT = {
  lak: ['Lak', icoon.lak], sticker: ['Stickers', icoon.sticker], banden: ['Banden', icoon.banden], velgen: ['Velgen', icoon.wiel],
  stekels: ['Stekels', icoon.stekels], spoiler: ['Vleugel', icoon.spoiler], lampen: ['Lampen', icoon.lampen]
};
const vorm = d => svg(`<path d="${d}" fill="currentColor"/>`);
const STICKERS = {
  'sticker-sterren': vorm(STER),
  'sticker-stippen': svg('<g fill="currentColor"><circle cx="13" cy="14" r="8"/><circle cx="35" cy="20" r="8"/><circle cx="19" cy="36" r="8"/></g>'),
  'sticker-hartjes': vorm('M24 42C-8 22 10-2 24 14 38-2 56 22 24 42z'),
  'sticker-bliksem': vorm('M28 3L9 27h12l-3 18 21-26H26z'),
  'sticker-nummer': svg('<circle cx="24" cy="24" r="20" fill="#fff" stroke="#111" stroke-width="3"/><path d="M19 17l7-5v25" fill="none" stroke="#111" stroke-width="6"/>'),
  'sticker-vlammen': vorm('M25 3c2 12 15 15 13 28-2 18-28 18-29 0 0-7 4-11 7-14 0 5 2 7 5 8-2-8 0-16 4-22z'),
  'sticker-tijger': vorm('M5 8l30 9L5 18zM43 18l-30 9 30 1zM5 30l30 9-30 1z')
};
// Introductie van een nieuwe hindernis (CURVE[n].nieuw14): pictogram en zin in kindertaal.
const NIEUW = {
  kuil: [icoon.golven, 'Pas op: kuilen! Rijd erlangs.'],
  kapot: [icoon.auto, 'Er staat een kapotte auto. Stuur eromheen!'],
  flitser: [icoon.flitspaal, `Flitspaal! Blijf uit het licht, anders ben je ${BOETE} munten kwijt.`],
  gat: [svg('<ellipse cx="24" cy="28" rx="21" ry="12" fill="#1d2b3a"/>'), 'Gat in de weg! Daar val je in.'],
  olie: [vorm('M24 4c8 12 14 19 14 27a14 14 0 0 1-28 0c0-8 6-15 14-27z'), 'Olie! Daar ga je van slingeren.'],
  langzaam: [icoon.auto, 'Een langzame auto. Haal hem in!'],
  werk: [vorm('M20 5h8l9 31h5v7H6v-7h5z'), 'Werk aan de weg. Rijd door de smalle doorgang.'],
  tegen: [icoon.auto, 'Tegenliggers! Blijf rechts.'],
  rots: [vorm('M14 14l16-6 12 12-3 18-20 6-13-14z'), 'Pas op: er valt iets op de weg!'],
  zwaai: [icoon.flitspaal, 'Deze flitspaal draait!'],
  inhalen: [icoon.auto, 'Haal in en ga snel terug naar rechts.'],
  'werk>gat': [icoon.botsing, 'Er zit een gat achter het hek.'],
  rolrots: [vorm('M14 14l16-6 12 12-3 18-20 6-13-14z'), 'Rotsen rollen!']
};
// Silhouet per auto-vorm in de autokleur (kijkt naar rechts).
const AUTOVORM = {
  rond: ['M4 32v-9q0-6 8-8l8-8h18l9 8q9 1 9 8v9z', 'M22 9h8v7H15zM33 9h3l6 7H33z', ''],
  laag: ['M2 32v-6l12-4 10-6h14l8 6 14 2v8z', 'M25 17h8v5H17zM36 17h3l5 5H36z', '<path d="M3 18h10v3H3zM5 21h3v5H5z" fill="#1d2b3a"/>'],
  vleugel: ['M6 32v-7l10-5 12-5h12l10 6 8 3v8z', 'M27 16h8v5H19zM38 16h2l6 5H38z', '<path d="M22 26L8 14l4 16zM44 26l12-12-2 16z" fill="#fff" stroke="#1d2b3a" stroke-width="2.5" stroke-linejoin="round"/><path d="M8 22L5 8l9 10z" fill="#1d2b3a"/>'],
  breed: ['M2 34V20q0-6 8-6h4l4-6h24l4 6h4q8 0 8 6v14z', 'M20 9h10v6H17zM33 9h8l4 6H33z', '<path d="M0 30h64v6H0z" fill="#3a2a1d"/>'],
  sport: ['M3 32v-6l14-5 9-6h12l9 7 14 3v7z', 'M26 16h9v5H18zM38 16h2l6 5H38z', '<path d="M3 14h12v3H3zM6 17h3v8H6z" fill="#1d2b3a"/>']
};
const autoPlaatje = (vorm, kleur, stip = null) => {
  const [romp, raam, extra] = AUTOVORM[vorm] || AUTOVORM.rond, w = vorm === 'breed' ? 7.5 : 6;
  return svg(`${extra && vorm !== 'breed' ? extra : ''}<path d="${romp}" fill="${kleur}" stroke="#1d2b3a" stroke-width="2.5" stroke-linejoin="round"/>${vorm === 'breed' ? extra : ''}<path d="${raam}" fill="#d6f3ff"/><circle cx="18" cy="33" r="${w}" fill="#1d2b3a"/><circle cx="48" cy="33" r="${w}" fill="#1d2b3a"/><circle cx="18" cy="33" r="2.5" fill="#cfd6dd"/><circle cx="48" cy="33" r="2.5" fill="#cfd6dd"/>${stip ? `<circle cx="34" cy="26" r="4.5" fill="${stip}" stroke="#1d2b3a" stroke-width="1.5"/>` : ''}`, '0 0 64 42');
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
  let laatsteMunten = 0, hintTimer = 0, boeteTimer = 0, flitsTimer = 0;
  const voorbeeldCanvas = document.createElement('canvas'); // steeds hetzelfde canvas: de iPad heeft weinig 3D-contexten
  voorbeeldCanvas.setAttribute('aria-label', 'Zo ziet je auto eruit');
  const $ = id => document.getElementById(id);
  const rustig = matchMedia('(prefers-reduced-motion: reduce)').matches;
  $('versie').textContent = `versie ${version}`;
  $('pauze').innerHTML = icoon.pauze;
  $('autootje').innerHTML = icoon.auto;
  $('muntpic').innerHTML = icoon.munt;
  $('vlag').innerHTML = icoon.vlag;
  $('sleephand').innerHTML = icoon.hand;
  $('boete').innerHTML = `−${BOETE}${icoon.munt}`;
  $('boetepaal').innerHTML = icoon.flitspaal;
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
      if (fase !== 'Gereed') this.nieuwHint(null);
      if (fase === 'Gereed') { laatsteMunten = 0; $('boete').hidden = $('boetepaal').hidden = $('flits').hidden = true; }
    },
    // Kaart met een nieuwe hindernis, vóór de start; weg na 4 s of bij het spannen van de katapult.
    nieuwHint(soort) {
      clearTimeout(hintTimer);
      const [beeld, zin] = NIEUW[soort] || [], kaart = $('nieuwhint');
      kaart.hidden = !zin;
      if (!zin) return;
      kaart.innerHTML = `${beeld}<p>${zin}</p>`; kaart.setAttribute('aria-label', zin);
      hintTimer = setTimeout(() => { kaart.hidden = true; }, 4000);
    },
    flits(rustigBeeld) {
      const scherm = $('flits');
      scherm.classList.toggle('rand', rustig || rustigBeeld); scherm.hidden = false;
      clearTimeout(flitsTimer); flitsTimer = setTimeout(() => { scherm.hidden = true; }, 120);
      const ballon = $('boete'), paal = $('boetepaal');
      ballon.hidden = true; void ballon.offsetWidth; ballon.hidden = paal.hidden = false; // animatie opnieuw
      clearTimeout(boeteTimer);
      boeteTimer = setTimeout(() => { ballon.hidden = true; boeteTimer = setTimeout(() => { paal.hidden = true; }, 500); }, 1000);
      $('flitstekst').textContent = '';
      setTimeout(() => { $('flitstekst').textContent = `Flits! ${BOETE} munten weg`; }, 50);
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
        const keuze = pimpVan(snap, a.id), lak = onderdeel(keuze.lak)?.kleur || a.kleur;
        const stip = onderdeel(keuze.sticker)?.kleur || onderdeel(keuze.stekels)?.kleur;
        const mooi = bezit ? knop('mooi', icoon.kwast, `${a.naam} mooi maken`, 'mooi', a.id) : '';
        return `<span class="autovak" style="--kleur:${kleur}"><button class="autotegel${bezit ? ' eigen' : ''}${gekozen ? ' gekozen' : ''}${bezit ? '' : ' dicht'}${!bezit && kan ? ' kan' : ''}${neem === a.id ? ' wiebel' : ''}" data-actie="${actie}" data-waarde="${a.id}" style="--kleur:${a.kleur}" ${kan ? '' : 'disabled'} aria-pressed="${gekozen}" aria-label="${veilig(label)}"><span class="autoplaatje">${autoPlaatje(a.vorm, lak, stip)}</span><span class="bonus">${bonus}</span><span class="autonaam">${a.naam}</span>${onder}</button>${mooi}</span>`;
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
    // "Mooi maken": levend voorbeeld, zeven soorten en de onderdelen van de gekozen soort. Geeft het voorbeeld-canvas terug.
    mooi(snap, autoId, categorie) {
      const auto = autoVan(autoId), keuze = pimpVan(snap, autoId), scroll = document.querySelector('.stalen')?.scrollTop || 0;
      const soorten = CATEGORIEEN.map(c => `<button class="soort" data-actie="soort" data-waarde="${c}" aria-pressed="${c === categorie}" aria-label="${SOORT[c][0]}">${SOORT[c][1]}</button>`).join('');
      const stalen = CATALOGUS.filter(x => x.categorie === categorie).map(x => {
        const gekozen = keuze[categorie] === x.id, bezit = heeftPimp(snap, autoId, x.id), kan = bezit || snap.credits >= x.prijs;
        const kleur = x.kleur || auto.kleur;
        const staal = categorie === 'lak'
          ? `<span class="staal" style="background:${x.kleuren ? `linear-gradient(${x.kleuren.join(',')})` : kleur}"></span>`
          : `<span class="staal vormpje${x.effect === 'dik' ? ' dik' : ''}" style="color:${x.kleur || '#5b6876'};--ring:${x.kleuren?.[1] || 'transparent'}">${STICKERS[x.id] || SOORT[categorie][1]}</span>`;
        const onder = gekozen ? `<span class="vinkje">${icoon.vink}</span>` : bezit ? '' : `<span class="autoprijs">${kan ? '' : icoon.slot}${icoon.munt}<b>${x.prijs}</b></span>`;
        const label = `${x.naam}, ${gekozen ? 'gekozen' : bezit ? 'kiezen' : kan ? `kopen voor ${x.prijs} munten` : `kost ${x.prijs} munten, even passen`}`;
        return `<button class="stuk${gekozen ? ' gekozen' : ''}${!bezit && kan ? ' kan' : ''}${kan ? '' : ' dicht'}" data-actie="stuk" data-waarde="${x.id}" aria-pressed="${gekozen}" aria-label="${veilig(label)}">${staal}<span class="stuknaam">${x.naam}</span>${onder}</button>`;
      }).join('');
      paneel(`<div class="kop"><h2>${auto.naam} mooi maken</h2>${saldo(snap.credits)}</div><div class="voorbeeld"><span class="passlot" hidden>${icoon.slot}</span></div><div class="soorten" role="group" aria-label="Wat wil je veranderen?">${soorten}</div><div class="stalen" role="group" aria-label="${SOORT[categorie][0]}">${stalen}</div><div class="acties">${knop('garage', icoon.vink, 'Klaar', 'start')}</div>`, 'mooimaken');
      document.querySelector('.voorbeeld').prepend(voorbeeldCanvas);
      document.querySelector('.stalen').scrollTop = scroll;
      return voorbeeldCanvas;
    },
    passen(aan) { const slot = document.querySelector('.passlot'); if (slot) slot.hidden = !aan; },
    // Muntjes vliegen van het saldo naar de gekochte knop.
    muntvlucht(id) {
      const van = document.querySelector('.mooimaken .saldo svg'), naar = document.querySelector(`.stuk[data-waarde="${id}"]`);
      if (rustig || !van || !naar) return;
      const a = van.getBoundingClientRect(), b = naar.getBoundingClientRect();
      for (let i = 0; i < 5; i++) {
        const m = document.createElement('span');
        m.className = 'vliegmunt'; m.innerHTML = icoon.munt; m.style.left = `${a.left}px`; m.style.top = `${a.top}px`;
        document.body.append(m);
        m.animate([{ transform: 'none' }, { transform: `translate(${b.left + b.width / 2 - a.left - 18}px,${b.top + b.height / 2 - a.top - 18}px)` }], { duration: 500, delay: i * 70, easing: 'ease-in', fill: 'both' }).onfinish = () => m.remove();
      }
    },
    uitleg14() {
      paneel(`<div class="uitleg"><span class="uitleg-beeld">${icoon.kwast}${icoon.flitspaal}</span><p>Nieuw: maak je auto mooi in de garage! En pas op voor flitspalen.</p></div><div class="acties midden">${knop('uitleg14ok', icoon.vink, 'OK', 'start')}</div>`, 'midden');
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
      const sterren = [0, 1, 2].map(i => ster(i < n, sterMoment(i))).join('') + (r.finish && n === 2 && r.flitsen > 0 ? `<span class="sterflits">${icoon.flitspaal}</span>` : '');
      const botsTip = r.finish && n < 3 && r.botsingen > 0 ? `<p class="tip">${icoon.botsing}<span>Niet botsen = 3 sterren</span></p>`
        : r.finish && n < 3 && r.flitsen > 0 ? `<p class="tip">${icoon.flitspaal}<span>Niet geflitst = 3 sterren</span></p>` : '';
      const flitsRegel = r.flitsen > 0 ? `<p class="flitsregel" aria-label="${r.flitsen} keer geflitst, ${r.boete} munten weg">${icoon.flitspaal}<span>× ${r.flitsen}</span><b>−${r.boete}</b></p>` : '';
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
      paneel(`<h2>${titel}</h2><div class="sterren" role="img" aria-label="${n} van 3 sterren">${sterren}</div><div class="uitslag">${r.meters}<small> m</small></div><div class="munten" aria-label="${beloning} munten erbij">${icoon.munt}<b>+<span id="muntteller">${rustig ? beloning : 0}</span></b></div>${flitsRegel}${gepakt}${extra ? `<div class="extra">${extra}</div>` : ''}${tipHtml}<div class="acties midden">${knoppen}</div>`, 'resultaat');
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
      const m = Math.max(0, (rit.munten || 0) - BOETE * (rit.flitsen || 0));
      $('muntaantal').textContent = m;
      if (m > laatsteMunten) { const t = $('muntteller-hud'); t.classList.remove('hup'); void t.offsetWidth; t.classList.add('hup'); }
      laatsteMunten = m;
      $('spanmeter').style.setProperty('--s', begrens(spanning));
    }
  };
}
