// Proefrit — uitsluitend presentatie; de hoofdlus beheert alle toestand.
const namen = { meetstrook: 'Meetstrook', stuwdam: 'Stuwdam', zoutvlakte: 'Zoutvlakte', kloofbrug: 'Kloofbrug' };
export const baannaam = id => namen[id] || id;
const veilig = waarde => String(waarde).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function maakUI({ version, banen, maxNiveau, kost, acties }) {
  const $ = id => document.getElementById(id);
  $('versie').textContent = `versie ${version}`;
  $('panelen').addEventListener('click', e => {
    const knop = e.target.closest('button[data-actie]');
    if (knop && !knop.disabled) acties[knop.dataset.actie]?.(knop.dataset.waarde);
  });
  $('panelen').addEventListener('change', e => {
    if (e.target.id === 'baankeuze') acties.baan(e.target.value);
    if (e.target.dataset.instelling) acties.instelling(e.target.dataset.instelling, e.target.checked);
  });
  $('pauze').addEventListener('click', acties.pauze);
  function paneel(html) { $('panelen').innerHTML = `<section class="paneel">${html}</section>`; }
  function knop(actie, tekst, primair = false) { return `<button data-actie="${actie}" class="${primair ? 'primary' : 'neven'}">${tekst}</button>`; }
  return {
    startzone: $('startzone'), canvas: $('wereld'),
    melding(tekst) { $('melding').textContent = tekst; $('melding').hidden = !tekst; },
    geenWebGL() { $('geen-webgl').hidden = false; },
    toestand(fase) {
      $('panelen').innerHTML = '';
      $('hud').hidden = !['Gereed','Spannen','Rijden','Pauze'].includes(fase);
      $('pauze').hidden = !['Gereed','Spannen','Rijden'].includes(fase);
      $('startzone').hidden = !['Gereed','Spannen'].includes(fase);
      $('rijhint').hidden = fase !== 'Rijden';
    },
    garage(snap, gekozen) {
      const vrij = Math.max(0, banen.findIndex(b => b.id === snap.unlockedTrack));
      const omschrijving = {
        C: ['Chassis', n => `Landingsgrens ${(7 + .8 * n).toFixed(1)} m/s`],
        L: ['Lancering', n => `Lanceerkracht +${7 * n}%`],
        R: ['Rolweerstand', n => `Rolweerstand −${Math.round((1 - 1 / (1 + .15 * n)) * 100)}%`]
      };
      paneel(`<span class="eyebrow">Proefgebied / Garage</span><span class="saldo">${snap.credits} credits</span><h1>Elke meter telt.</h1><p>Lanceer je meetwagen, kies je lijn en verbeter je record.</p><label class="veld" for="baankeuze">Proefbaan<select id="baankeuze">${banen.map((b,i) => `<option value="${veilig(b.id)}" ${i > vrij ? 'disabled' : ''} ${gekozen === b.id ? 'selected' : ''}>${baannaam(b.id)} · ${b.lengteM} m${i > vrij ? ' · Vergrendeld' : ''}</option>`).join('')}</select></label><div class="upgrades">${Object.entries(omschrijving).map(([id,[naam,effect]]) => {
        const n = snap.upgradeLevels[id]; const max = n >= maxNiveau;
        return `<div class="upgrade"><div><b>${naam} · ${n}/${maxNiveau}</b><small>${effect(n)}${max ? '' : `<br>Volgende: ${effect(n+1)}`}</small></div><button data-actie="koop" data-waarde="${id}" ${max || snap.credits < kost(n) ? 'disabled' : ''}>${max ? 'Maximum' : `↑ ${kost(n)} credits`}</button></div>`;
      }).join('')}</div><div class="acties">${knop('start','Start proefrit →',true)}${knop('instellingen','⚙ Instellingen')}</div>`);
    },
    instellingen(instellingen) {
      paneel(`<span class="eyebrow">Voorkeuren</span><h2>Instellingen</h2>${[['geluid','Geluid aan'],['minderCamerabeweging','Minder camerabeweging'],['minderDeeltjes','Minder deeltjes']].map(([key,label]) => `<label class="instelling"><input type="checkbox" data-instelling="${key}" ${instellingen[key] ? 'checked' : ''}>${label}</label>`).join('')}<div class="acties">${knop('garage','Terug naar garage',true)}</div>`);
    },
    pauze() { paneel(`<span class="eyebrow">Rit stilgezet</span><h2>Pauze</h2><p>Je rit wacht. Hervat wanneer je klaar bent.</p><div class="acties">${knop('hervat','Hervatten',true)}${knop('garage','Naar garage')}</div>`); },
    resultaat(r, record, nieuwRecord, beloning, nieuweBaan) {
      const oorzaken = {finish:'Finish bereikt',barriere:'Harde impact',val:'Van de baan gevallen',stilstand:'Tot stilstand gekomen'};
      paneel(`<span class="eyebrow">${baannaam(r.baanId)} / Resultaat</span><h2>${oorzaken[r.oorzaak] || 'Rit afgelopen'}</h2><div class="uitslag">${r.meters}<small> meter</small></div>${nieuwRecord ? '<p class="record">★ Nieuw record!</p>' : ''}<dl class="details"><dt>Baanrecord</dt><dd>${record} m</dd><dt>Beloning</dt><dd>+${beloning} credits</dd></dl>${nieuweBaan ? `<p class="record">✓ ${baannaam(nieuweBaan)} vrijgespeeld</p>` : ''}<div class="acties">${knop('start','Opnieuw rijden',true)}${knop('garage','Naar garage')}</div>`);
    },
    hud(rit, b, spanning) {
      $('afstand').textContent = Math.floor(Math.max(0, rit.s));
      $('snelheid').textContent = `${Math.round(rit.v * 3.6)} km/u`;
      $('voortgang').value = Math.max(0, Math.min(100, rit.s / b.lengteM * 100));
      $('baannaam').textContent = baannaam(b.id);
      $('spanning').value = spanning;
    }
  };
}
