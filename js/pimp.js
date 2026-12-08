// Proefrit: catalogus voor "Mooi maken" (alleen uiterlijk; sim, levels en banen importeren dit niet).
// koopPimp() en kiesPimp() wijzigen de meegegeven snapshot ter plekke, zoals koop() in opslag.js.
export const CATEGORIEEN = ['lak', 'sticker', 'banden', 'velgen', 'stekels', 'spoiler', 'lampen'];

// kleur null = de eigen kleur van de auto (of geen eigen kleur nodig).
const o = (id, naam, prijs, kleur = null, extra = {}) => ({ id, categorie: id.split('-')[0], naam, prijs, kleur, ...extra });
const STEKEL = '#c0c4c8';

export const CATALOGUS = [
  o('lak-standaard', 'Eigen kleur', 0),
  o('lak-rood', 'Rood', 15, '#e53935'),
  o('lak-blauw', 'Blauw', 15, '#1e6fff'),
  o('lak-groen', 'Groen', 15, '#2ecc40'),
  o('lak-roze', 'Roze', 15, '#ff6fb5'),
  o('lak-paars', 'Paars', 20, '#9b4dff'),
  o('lak-zwart', 'Zwart', 20, '#222428'),
  o('lak-wit', 'Wit', 20, '#f4f4f4'),
  o('lak-goud', 'Goud', 60, '#f5c542', { effect: 'glim' }),
  o('lak-regenboog', 'Regenboog', 100, '#e53935', { kleuren: ['#e53935', '#ff9800', '#ffd23f', '#2ecc40', '#1e6fff', '#9b4dff'] }),
  o('sticker-geen', 'Geen', 0),
  o('sticker-sterren', 'Sterren', 20, '#ffd23f'),
  o('sticker-stippen', 'Stippen', 20, '#ffffff'),
  o('sticker-hartjes', 'Hartjes', 25, '#ff3b7f'),
  o('sticker-bliksem', 'Bliksem', 25, '#ffd23f', { kleuren: ['#ffd23f', '#111111'] }),
  o('sticker-nummer', 'Nummer 1', 30, '#ffffff', { kleuren: ['#ffffff', '#111111'] }),
  o('sticker-vlammen', 'Vlammen', 40, '#ff3b1f', { kleuren: ['#ff3b1f', '#ff9800', '#ffd23f'] }),
  o('sticker-tijger', 'Tijgerstrepen', 40, '#111111'),
  o('banden-gewoon', 'Gewoon', 0, '#1b1b1b'),
  o('banden-witrand', 'Witte rand', 25, '#1b1b1b', { kleuren: ['#1b1b1b', '#ffffff'] }),
  o('banden-dik', 'Dikke banden', 35, '#1b1b1b', { effect: 'dik' }),
  o('banden-gloei', 'Gloeibanden', 60, '#1b1b1b', { kleuren: ['#1b1b1b', '#39ff14'], effect: 'gloei' }),
  o('velgen-gewoon', 'Gewoon', 0, '#9aa0a6'),
  o('velgen-zilver', 'Zilver', 20, '#d9dde2', { effect: 'glim' }),
  o('velgen-ster', 'Sterwiel', 35, '#d9dde2', { effect: 'ster' }),
  o('velgen-draai', 'Draaiers', 45, '#d9dde2', { effect: 'draai' }),
  o('velgen-goud', 'Goud', 50, '#f5c542', { effect: 'glim' }),
  o('stekels-geen', 'Geen', 0),
  o('stekels-wiel', 'Wielstekels', 40, STEKEL),
  o('stekels-bumper', 'Bumperstekels', 60, STEKEL),
  o('stekels-dak', 'Stekeldak', 80, STEKEL),
  o('spoiler-geen', 'Geen', 0),
  o('spoiler-klein', 'Kleine vleugel', 30),
  o('spoiler-groot', 'Grote vleugel', 60, '#222428'),
  o('spoiler-raket', 'Raketvleugel', 90, '#222428', { kleuren: ['#222428', '#ff3b1f'] }),
  o('lampen-gewoon', 'Gewoon', 0, '#fff6d0'),
  o('lampen-ogen', 'Oogjes', 35, '#ffffff', { kleuren: ['#ffffff', '#111111'], effect: 'ogen' }),
  o('lampen-blauw', 'Blauw onderlicht', 40, '#00c8ff', { effect: 'onderlicht' }),
  o('lampen-roze', 'Roze onderlicht', 40, '#ff4fd8', { effect: 'onderlicht' }),
  o('lampen-zwaai', 'Zwaailicht', 60, '#ff2a2a', { kleuren: ['#ff2a2a', '#2a6bff'], effect: 'knipper' }),
];

export const STANDAARD_KEUZE = Object.freeze({
  lak: 'lak-standaard', sticker: 'sticker-geen', banden: 'banden-gewoon', velgen: 'velgen-gewoon',
  stekels: 'stekels-geen', spoiler: 'spoiler-geen', lampen: 'lampen-gewoon',
});

const eigen = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k);

export const onderdeel = id => CATALOGUS.find(x => x.id === id) ?? null;

export function heeftPimp(snap, autoId, id) {
  const x = onderdeel(id);
  return !!x && (x.prijs === 0 || !!snap.pimp?.[autoId]?.bezit?.includes(id));
}

// Altijd een volledige keuze (kopie); ongeldig of niet gekocht wordt de standaard.
export function pimpVan(snap, autoId = snap.gekozenAuto) {
  const keuze = snap.pimp?.[autoId]?.keuze;
  return Object.fromEntries(CATEGORIEEN.map(c => {
    const id = keuze?.[c];
    return [c, onderdeel(id)?.categorie === c && heeftPimp(snap, autoId, id) ? id : STANDAARD_KEUZE[c]];
  }));
}

export function kiesPimp(snap, autoId, id) {
  const x = onderdeel(id);
  if (!x) return { ok: false, fout: 'onbekend onderdeel', snap };
  if (!eigen(snap.autos, autoId) || !heeftPimp(snap, autoId, id)) return { ok: false, fout: 'niet in bezit', snap };
  snap.pimp[autoId].keuze[x.categorie] = id;
  return { ok: true, snap };
}

// Koopt een onderdeel voor één auto en kiest het meteen: munten en bezit veranderen samen of helemaal niet.
export function koopPimp(snap, autoId, id) {
  const x = onderdeel(id);
  if (!x) return { ok: false, fout: 'onbekend onderdeel', snap };
  if (!eigen(snap.autos, autoId)) return { ok: false, fout: 'niet in bezit', snap };
  if (heeftPimp(snap, autoId, id)) return { ok: false, fout: 'al in bezit', snap };
  if (snap.credits < x.prijs) return { ok: false, fout: 'te weinig credits', snap };
  snap.credits -= x.prijs;
  const p = snap.pimp[autoId];
  p.bezit = CATALOGUS.filter(y => y === x || p.bezit.includes(y.id)).map(y => y.id); // catalogusvolgorde, zoals migreer
  p.keuze[x.categorie] = id;
  return { ok: true, snap, kost: x.prijs };
}
