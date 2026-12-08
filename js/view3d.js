import * as THREE from './vendor/three.module.js';
import * as BANEN_MOD from './banen.js';
import * as SIM_MOD from './sim.js';

// Rit-tijd voor bewegende versperringen = tick × DT, zelfde formule als sim en banen.js (namespace-import: veilig als de export er nog niet is).
const DT_BEELD = SIM_MOD.DT ?? 1 / 120;
const verschuivingVan = BANEN_MOD.verschuiving ?? ((o, t) => o.beweging ? o.beweging.slag * Math.sin(2 * Math.PI * (t / o.beweging.periode + o.beweging.fase)) : 0);

// Weergave alleen: leest de rittoestand (s, x, y, v, vy, lucht) en tekent die. Geen spelregels hier.
// Assen: three-z = -s (vooruit is -z), three-x = x, three-y = y.

// Speelgoedpalet: verzadigde lucht, lichte weg en kleurig decor (kruin = boomkruinen, steen = stenen/rotsen).
// Autolak per auto-id (zelfde kleuren als AUTOS in sim.js): vorm = silhouet, kleur = lak, streep = tweede kleur.
const AUTO_LOOK = {
  bolletje: { vorm: 'rond', kleur: '#b9ea3c' },
  flits:    { vorm: 'laag', kleur: '#ffd23f', streep: '#15191d' },
  zwever:   { vorm: 'vleugel', kleur: '#5ad1ff', streep: '#ffffff' },
  beer:     { vorm: 'breed', kleur: '#c8702a', streep: '#2a1d16' },
  tijger:   { vorm: 'sport', kleur: '#ff7a1a', streep: '#15191d' },
};

const THEMA = {
  meetstrook: { lucht: ['#2f9cf0', '#bfeaff'], heuvel: '#5fb36f', gras: ['#5cc24f', '#46ad42'], weg: '#6b7682', mist: '#d2efff', decor: 'bomen', zon: 0xfff2dc, kruin: ['#2fae4a', '#5cd35a'], struik: '#3fbf55', steen: '#e0b27a' },
  stuwdam:    { lucht: ['#2a8ae8', '#cdeeff'], heuvel: '#6fb08c', gras: ['#6cc25a', '#55ad4a'], weg: '#8d959c', mist: '#d6efff', decor: 'dam',   zon: 0xfff4e4, kruin: ['#28a457', '#7ad65a'], struik: '#52c45e', steen: '#e0b27a' },
  zoutvlakte: { lucht: ['#3eb2f5', '#fff1d6'], heuvel: '#e9a15f', gras: ['#fff6e2', '#f1e2c2'], weg: '#6c7178', mist: '#fbeed6', decor: 'stenen', zon: 0xfff6e6, kruin: ['#2fae4a', '#5cd35a'], struik: '#3fbf55', steen: '#f2b880' },
  // Ruimtesnelweg: geen grond of bomen; sterren, planeten, gloeiende baan. Randkleuren: neonL links, neonR rechts.
  ruimte:     { lucht: ['#0b0420', '#2a1050'], heuvel: '#2a1050', gras: ['#0b0420', '#1a0a3a'], weg: '#1b1440', mist: '#140828', decor: 'ruimte', zon: 0xcdb8ff, kruin: ['#2a1050', '#2a1050'], struik: '#2a1050', steen: '#4a3a7a', neonL: '#38e8ff', neonR: '#ff4fd8', planeten: ['#ff9a3c', '#5ad1ff', '#b86bff'] },
  kloofbrug:  { lucht: ['#ff7a45', '#ffd99a'], heuvel: '#d0603c', gras: ['#e08a55', '#c9733f'], weg: '#6e6461', mist: '#ffd2a0', decor: 'rotsen', zon: 0xffd9a8, kruin: ['#2fae4a', '#5cd35a'], struik: '#3fbf55', steen: '#c8613f' },
};

// Deterministisch toeval: het decor staat bij elke rit op dezelfde plek.
function rnd(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function canvasTex(w, h, teken, herhaal = false) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  teken(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (herhaal) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const tekstTex = (tekst, { w = 128, h = 64, bg = '#f7f3e8', fg = '#1d2a33', font = 'bold 40px system-ui' } = {}) => canvasTex(w, h, (g) => {
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(3, 3, w - 6, h - 6);
  g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(tekst, w / 2, h / 2 + 2);
});

function ruis(g, w, h, basis, spreiding, r, stip = 1) {
  g.fillStyle = basis; g.fillRect(0, 0, w, h);
  for (let i = 0; i < w * h / (stip * stip) * 0.6; i++) {
    const l = (r() - 0.5) * spreiding;
    g.fillStyle = l > 0 ? `rgba(255,255,255,${l})` : `rgba(0,0,0,${-l})`;
    g.fillRect(Math.floor(r() * w), Math.floor(r() * h), stip, stip);
  }
}

// Asfalt met randlijnen en onderbroken middenlijn. v loopt langs de baan.
const asfaltTex = (kleur, r, lijn = 'rgba(245,242,230,0.92)') => canvasTex(256, 256, (g, w, h) => {
  ruis(g, w, h, kleur, 0.22, r, 2);
  g.fillStyle = lijn;
  g.fillRect(14, 0, 7, h); g.fillRect(w - 21, 0, 7, h);
  g.fillRect(w / 2 - 3, 0, 6, h * 0.45);
}, true);

const grasTex = (kleuren, r) => canvasTex(128, 128, (g, w, h) => {
  ruis(g, w, h, kleuren[0], 0.18, r, 2);
  for (let i = 0; i < 260; i++) { g.fillStyle = kleuren[1]; g.globalAlpha = 0.35; g.fillRect(r() * w, r() * h, 2 + r() * 5, 2 + r() * 5); }
  g.globalAlpha = 1;
}, true);

const streepTex = () => canvasTex(64, 16, (g) => {
  for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#1d2a33' : '#f6c445'; g.beginPath(); const x = i * 64 / 6; g.moveTo(x, 0); g.lineTo(x + 64 / 6, 0); g.lineTo(x + 64 / 6 - 8, 16); g.lineTo(x - 8, 16); g.fill(); }
}, true);

function hoogteOp(b, s) {
  for (const g of b.segmenten) if (s >= g.sStart && s <= g.sEind) {
    if (g.steun === false) return null;
    return g.starthoogte + (g.eindhoogte - g.starthoogte) * (s - g.sStart) / (g.sEind - g.sStart);
  }
  return null;
}

// Afgeronde doos (halve maten hx, hy, hz, hoekstraal r) met naadloze normalen; vervorm(p, h) mag hem daarna kneden.
function rondeDoos(hx, hy, hz, r, vervorm) {
  const n = 10, g = new THREE.BoxGeometry(2 * hx, 2 * hy, 2 * hz, n, n, n);
  const pos = g.attributes.position, nor = g.attributes.normal, p = new THREE.Vector3(), c = new THREE.Vector3(), h = { x: hx, y: hy, z: hz };
  const ix = Math.max(0, hx - r), iy = Math.max(0, hy - r), iz = Math.max(0, hz - r);
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    c.set(Math.max(-ix, Math.min(ix, p.x)), Math.max(-iy, Math.min(iy, p.y)), Math.max(-iz, Math.min(iz, p.z)));
    const d = p.clone().sub(c);
    if (d.lengthSq() > 1e-12) { d.normalize(); p.copy(c).addScaledVector(d, r); nor.setXYZ(i, d.x, d.y, d.z); }
    if (vervorm) vervorm(p, h);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  return g;
}

const PIMP_LAK = { 'lak-rood': '#e53935', 'lak-blauw': '#1e6fff', 'lak-groen': '#2ecc40', 'lak-roze': '#ff6fb5', 'lak-paars': '#9b4dff', 'lak-zwart': '#222428', 'lak-wit': '#f4f4f4', 'lak-goud': '#f5c542' };

// Aanhechtpunten per auto voor stickers, stekels, spoiler en lampen (maten volgen uit de modellen hieronder).
const ANKER = {
  bolletje: { half: 0.65, zijY: 0.52, achterZ: 1.19, dakY: 1.085, dakZ: 0.18,  neusY: 0.35, neusZ: -1.18, vleugelY: 1.08, vleugelZ: 0.95, lampY: 0.52, lampX: 0.38, lampZ: -1.11 },
  flits:    { half: 0.61, zijY: 0.42, achterZ: 1.33, dakY: 0.75,  dakZ: 0.25,  neusY: 0.4,  neusZ: -1.28, vleugelY: 1.06, vleugelZ: 1.15, lampY: 0.46, lampX: 0.3,  lampZ: -1.28 },
  zwever:   { half: 0.53, zijY: 0.4,  achterZ: 1.16, dakY: 0.7,   dakZ: -0.12, neusY: 0.4,  neusZ: -1.13, vleugelY: 0.96, vleugelZ: 1.0,  lampY: 0.43, lampX: 0.32, lampZ: -1.13 },
  beer:     { half: 0.79, zijY: 0.62, achterZ: 1.19, dakY: 1.23,  dakZ: 0.15,  neusY: 0.42, neusZ: -1.22, vleugelY: 1.26, vleugelZ: 0.92, lampY: 0.66, lampX: 0.3,  lampZ: -1.07 },
  tijger:   { half: 0.63, zijY: 0.45, achterZ: 1.24, dakY: 0.81,  dakZ: 0.2,   neusY: 0.45, neusZ: -1.2,  vleugelY: 1.18, vleugelZ: 1.12, lampY: 0.5,  lampX: 0.34, lampZ: -1.21 },
};

// Sticker op een doorzichtig canvas; een breed canvas herhaalt de vorm naast elkaar.
function tekenSticker(g, id, w, h) {
  const n = Math.max(1, Math.round(w / h)), r = h * 0.38;
  const vorm = (punten, kleur) => { g.fillStyle = kleur; g.beginPath(); punten.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.closePath(); g.fill(); };
  const rond = (x, y, straal, kleur) => { g.fillStyle = kleur; g.beginPath(); g.arc(x, y, straal, 0, 7); g.fill(); };
  if (id === 'sticker-vlammen') {
    for (const [k, f] of [['#ff3b1f', 1], ['#ff9800', 0.7], ['#ffd23f', 0.42]]) for (let i = 0; i < 4; i++) {
      const y = (i + 0.5) * h / 4;
      vorm([[0, y - h / 7], [w * f * (i % 2 ? 0.95 : 0.7), y], [0, y + h / 7]], k);
    }
  } else if (id === 'sticker-tijger') {
    for (let x = h * 0.15; x < w; x += h * 0.4) {
      vorm([[x, 0], [x + h * 0.18, 0], [x + h * 0.05, h * 0.55]], '#111111');
      vorm([[x + h * 0.2, h], [x + h * 0.36, h], [x + h * 0.3, h * 0.45]], '#111111');
    }
  } else if (id === 'sticker-nummer') {
    rond(w / 2, h / 2, h * 0.46, '#ffffff');
    g.fillStyle = '#111111'; g.font = `bold ${Math.round(h * 0.7)}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('1', w / 2, h * 0.54);
  } else for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * w / n, y = h / 2;
    if (id === 'sticker-sterren') vorm(Array.from({ length: 10 }, (_, j) => { const a = j * Math.PI / 5 - Math.PI / 2, d = j % 2 ? r * 0.45 : r * 1.15; return [x + d * Math.cos(a), y + d * Math.sin(a)]; }), '#ffd23f');
    else if (id === 'sticker-stippen') for (const [dx, dy, k] of [[-0.6, -0.5, 0.45], [0.55, -0.1, 0.55], [-0.25, 0.7, 0.35]]) rond(x + dx * r, y + dy * r, k * r, '#ffffff');
    else if (id === 'sticker-hartjes') {
      for (const k of [-1, 1]) rond(x + k * r * 0.45, y - r * 0.25, r * 0.55, '#ff3b7f');
      vorm([[x - r * 0.97, y - r * 0.05], [x + r * 0.97, y - r * 0.05], [x, y + r]], '#ff3b7f');
    } else {
      vorm([[0.2, -1.2], [-0.7, 0.2], [-0.1, 0.2], [-0.3, 1.2], [0.7, -0.25], [0.1, -0.25], [0.6, -1.2]].map(([a, b]) => [x + a * r, y + b * r]), '#ffd23f');
      g.strokeStyle = '#111111'; g.lineWidth = h * 0.05; g.stroke();
    }
  }
}

// De vijf auto's met hun onderdelen. geo/mat vullen de opruimlijsten van de aanroeper; wis() ruimt de eigen texturen op.
function maakWagens(geo, mat, vormen) {
  const { doos, kegel, bol } = vormen;
  // ── Meetwagen: eigen ontwerp, compacte elektrische meetwagen met meetwiel, dakbalk en zwaailicht ──
  const auto = new THREE.Group();
  const kantel = new THREE.Group(); auto.add(kantel);
  const bolGroep = new THREE.Group(); kantel.add(bolGroep); // Bolletje: de oorspronkelijke wagen
  const lak = mat('#b9ea3c', { roughness: 0.28, metalness: 0.35, envMapIntensity: 1.2 });
  const accent = mat('#20313c', { roughness: 0.5, metalness: 0.2 });
  const glas = mat('#16303f', { roughness: 0.05, metalness: 0.6, envMapIntensity: 1.6 });
  const band = mat('#15191d', { roughness: 0.92 });
  const velg = mat('#d7dde2', { roughness: 0.25, metalness: 0.85 });
  const lampV = mat('#fff6d8', { emissive: '#fff1c0', emissiveIntensity: 2 });
  const lampA = mat('#ff4a3d', { emissive: '#ff2a1d', emissiveIntensity: 1.6 });
  const zwaai = mat('#ff9d2e', { emissive: '#ff8a10', emissiveIntensity: 1 });
  const deel = (g, m, x, y, z, schaduw = true) => { const mesh = new THREE.Mesh(geo(g), m); mesh.position.set(x, y, z); mesh.castShadow = schaduw; mesh.receiveShadow = true; bolGroep.add(mesh); return mesh; };
  // Carrosserie: afgeronde romp, iets smaller naar voor en achter, motorkap loopt naar voren af.
  deel(rondeDoos(0.62, 0.22, 1.1, 0.19, (p, h) => {
    const t = p.z / h.z; p.x *= 1 - 0.07 * t * t;
    if (p.y > 0 && t < -0.25) p.y -= 0.11 * Math.min(1, (-t - 0.25) / 0.75) * (p.y / h.y);
    if (p.y > 0 && t > 0.75) p.y -= 0.04 * ((t - 0.75) / 0.25) * (p.y / h.y);
  }), lak, 0, 0.5, 0);
  // Glazen cabine: schuine voorruit, iets schuinere achterruit, smaller naar boven.
  deel(rondeDoos(0.52, 0.2, 0.6, 0.17, (p, h) => {
    const u = (p.y / h.y + 1) / 2; p.x *= 1 - 0.16 * u;
    if (p.z < 0) p.z += 0.26 * u; else p.z -= 0.12 * u;
  }), glas, 0, 0.86, 0.12);
  deel(rondeDoos(0.43, 0.03, 0.42, 0.03), lak, 0, 1.05, 0.18);                         // dak
  deel(rondeDoos(0.635, 0.035, 0.95, 0.03), accent, 0, 0.47, 0.02);                    // sierlijn langs de zijkant
  deel(rondeDoos(0.6, 0.07, 0.08, 0.06), accent, 0, 0.33, 1.1);                        // achterbumper
  deel(rondeDoos(0.6, 0.07, 0.08, 0.06), accent, 0, 0.33, -1.12);                      // voorbumper
  deel(rondeDoos(0.5, 0.03, 0.02, 0.025), lampA, 0, 0.6, 1.11, false);                 // lichtstrip achter
  for (const x of [-0.38, 0.38]) deel(rondeDoos(0.12, 0.045, 0.03, 0.035), lampV, x, 0.52, -1.1, false);
  deel(rondeDoos(0.36, 0.025, 0.05, 0.02), accent, 0, 1.1, 0.3);                       // dakbalk
  const zwaailicht = new THREE.Mesh(bol, zwaai); zwaailicht.scale.set(0.08, 0.06, 0.08); zwaailicht.position.set(0, 1.15, 0.3); bolGroep.add(zwaailicht);
  // Meetwiel op een arm achter de wagen: het kenmerk van een meetwagen.
  deel(rondeDoos(0.025, 0.025, 0.2, 0.02), velg, 0.46, 0.3, 1.3);
  const meetwiel = new THREE.Group(); meetwiel.position.set(0.46, 0.15, 1.5); bolGroep.add(meetwiel);
  const bandGeo = geo(new THREE.TorusGeometry(0.2, 0.105, 14, 28)); bandGeo.rotateY(Math.PI / 2);
  const velgGeo = geo(new THREE.CylinderGeometry(0.17, 0.17, 0.16, 20)); velgGeo.rotateZ(Math.PI / 2);
  const naafGeo = geo(new THREE.CylinderGeometry(0.06, 0.06, 0.2, 12)); naafGeo.rotateZ(Math.PI / 2);
  const spaakGeo = geo(new THREE.BoxGeometry(0.17, 0.3, 0.045));
  { const t = new THREE.Mesh(bandGeo, band); t.scale.setScalar(0.55); meetwiel.add(t); }
  const spaakM = mat('#20313c', { roughness: 0.5, metalness: 0.2 });
  const wielen = [];
  for (const x of [-0.6, 0.6]) for (const z of [-0.68, 0.68]) wielen.push(wiel(bolGroep, x, z));

  // ── Vier andere auto's (eigen vorm en kleur); allemaal in kantel, alleen de gekozen is zichtbaar ──
  const modellen = { bolletje: { groep: bolGroep, wielen, lak } };
  function wiel(groep, x, z, k = 1, breed = 1) {
    const w = new THREE.Group(); w.position.set(x, 0.31 * k, z); w.scale.set(breed, k, k);
    const t = new THREE.Mesh(bandGeo, band); t.castShadow = true;
    const v = new THREE.Mesh(velgGeo, velg), n = new THREE.Mesh(naafGeo, accent);
    w.add(t, v, n);
    const spaken = [0, 1, 2].map(i => { const sp = new THREE.Mesh(spaakGeo, spaakM); sp.rotation.x = i * Math.PI / 3; w.add(sp); return sp; });
    w.userData = { kant: Math.sign(x), spaken, basis: [breed, k, k] };
    groep.add(w); return w;
  }
  function maakModel(id) {
    const look = AUTO_LOOK[id], groep = new THREE.Group(), wl = [];
    const lakM = mat(look.kleur, { roughness: 0.28, metalness: 0.35, envMapIntensity: 1.2 });
    const strM = mat(look.streep, { roughness: 0.45, metalness: 0.15 });
    const d = (g, m, x, y, z, schaduw = true) => { const mesh = new THREE.Mesh(geo(g), m); mesh.position.set(x, y, z); mesh.castShadow = schaduw; mesh.receiveShadow = true; groep.add(mesh); return mesh; };
    const lampen = (y, zv, zA, bx = 0.38) => { for (const x of [-bx, bx]) d(rondeDoos(0.11, 0.04, 0.03, 0.03), lampV, x, y, zv, false); d(rondeDoos(bx + 0.1, 0.03, 0.02, 0.02), lampA, 0, y, zA, false); };
    // z negatief = voor (rijrichting). Elke romp gaat naar voren smaller toelopen via vervorm.
    if (look.vorm === 'laag') { // Flits: laag, lang, spitse neus, spoiler, zwarte bliksemstreep
      d(rondeDoos(0.6, 0.15, 1.3, 0.13, (p, h) => { const t = p.z / h.z; if (t < 0) { const u = -t; p.x *= 1 - 0.5 * u * u; p.y -= 0.1 * u * u * (p.y > 0 ? 1 : 0.4); } }), lakM, 0, 0.42, 0);
      d(rondeDoos(0.44, 0.12, 0.45, 0.1, (p, h) => { const u = (p.y / h.y + 1) / 2; p.x *= 1 - 0.2 * u; p.z += (p.z < 0 ? 0.2 : -0.1) * u; }), glas, 0, 0.62, 0.25);
      d(rondeDoos(0.07, 0.012, 0.9, 0.01), strM, -0.14, 0.575, -0.3, false); d(rondeDoos(0.07, 0.012, 0.9, 0.01), strM, 0.14, 0.575, -0.3, false); // streep
      d(rondeDoos(0.1, 0.012, 0.35, 0.01), strM, 0, 0.575, -0.95, false);
      for (const x of [-0.45, 0.45]) d(rondeDoos(0.03, 0.17, 0.07, 0.02), strM, x, 0.66, 1.15);                                   // spoilerstijlen
      d(rondeDoos(0.62, 0.025, 0.17, 0.02), strM, 0, 0.84, 1.18);                                                                // spoiler
      lampen(0.46, -1.28, 1.32, 0.3);
      for (const x of [-0.62, 0.62]) for (const z of [-0.85, 0.85]) wl.push(wiel(groep, x, z, 0.92));
    } else if (look.vorm === 'vleugel') { // Zwever: plat, twee korte vleugeltjes opzij, vin achter, witte strepen
      d(rondeDoos(0.52, 0.14, 1.15, 0.12, (p, h) => { const t = p.z / h.z; p.x *= 1 - 0.15 * Math.max(0, -t) ** 2; }), lakM, 0, 0.4, 0);
      d(rondeDoos(0.4, 0.11, 0.42, 0.1, (p, h) => { const u = (p.y / h.y + 1) / 2; p.x *= 1 - 0.18 * u; p.z += (p.z < 0 ? 0.18 : -0.1) * u; }), glas, 0, 0.58, -0.15);
      for (const x of [-0.12, 0.12]) d(rondeDoos(0.03, 0.01, 1.0, 0.008), strM, x, 0.545, 0.1, false);                           // strepen
      for (const k of [-1, 1]) { const v = d(rondeDoos(0.45, 0.025, 0.28, 0.02), lakM, k * 0.95, 0.46, 0.15); v.rotation.z = -k * 0.08; d(rondeDoos(0.45, 0.012, 0.1, 0.01), strM, k * 0.95, 0.495, 0.05, false).rotation.z = -k * 0.08; } // vleugeltjes
      d(rondeDoos(0.025, 0.2, 0.28, 0.02), lakM, 0, 0.68, 0.98);                                                                 // vin
      lampen(0.43, -1.13, 1.14, 0.32);
      for (const x of [-0.55, 0.55]) for (const z of [-0.7, 0.7]) wl.push(wiel(groep, x, z, 0.85, 0.9));
    } else if (look.vorm === 'breed') { // Beer: breed en hoog, grote bumper, dikke banden
      d(rondeDoos(0.78, 0.3, 1.05, 0.2, (p, h) => { const t = p.z / h.z; if (p.y > 0 && t < -0.3) p.y -= 0.1 * ((-t - 0.3) / 0.7) * (p.y / h.y); }), lakM, 0, 0.62, 0);
      d(rondeDoos(0.62, 0.22, 0.52, 0.16, (p, h) => { const u = (p.y / h.y + 1) / 2; p.x *= 1 - 0.14 * u; if (p.z < 0) p.z += 0.2 * u; }), glas, 0, 1.0, 0.15);
      d(rondeDoos(0.86, 0.12, 0.12, 0.08), strM, 0, 0.42, -1.1);                                                                  // grote voorbumper
      d(rondeDoos(0.84, 0.1, 0.1, 0.07), strM, 0, 0.42, 1.08);
      for (const x of [-0.3, 0.3]) d(rondeDoos(0.12, 0.04, 0.03, 0.03), lampV, x, 0.66, -1.06, false);
      d(rondeDoos(0.68, 0.02, 0.3, 0.015), strM, 0, 0.94, 0.2, false);                                                           // reling op het dak (dakplaat)
      for (const x of [-0.88, 0.88]) for (const z of [-0.7, 0.7]) wl.push(wiel(groep, x, z, 1.3, 1.5));
    } else { // sport — Tijger: laag, sportief, grote achtervleugel, zwarte strepen
      d(rondeDoos(0.62, 0.17, 1.22, 0.15, (p, h) => { const t = p.z / h.z; p.x *= 1 - 0.1 * t * t; if (p.y > 0 && t < -0.2) p.y -= 0.12 * Math.min(1, (-t - 0.2) / 0.8) * (p.y / h.y); }), lakM, 0, 0.45, 0);
      d(rondeDoos(0.45, 0.14, 0.5, 0.12, (p, h) => { const u = (p.y / h.y + 1) / 2; p.x *= 1 - 0.2 * u; p.z += (p.z < 0 ? 0.24 : -0.12) * u; }), glas, 0, 0.66, 0.2);
      for (const x of [-0.2, 0.2]) d(rondeDoos(0.06, 0.012, 1.1, 0.01), strM, x, 0.625, -0.1, false);                             // twee strepen
      for (const x of [-0.5, 0.5]) d(rondeDoos(0.03, 0.2, 0.06, 0.02), strM, x, 0.7, 1.12);
      d(rondeDoos(0.7, 0.03, 0.2, 0.02), lakM, 0, 0.94, 1.14); d(rondeDoos(0.7, 0.012, 0.2, 0.01), strM, 0, 0.965, 1.14, false); // achtervleugel
      lampen(0.5, -1.21, 1.23, 0.34);
      for (const x of [-0.62, 0.62]) for (const z of [-0.78, 0.78]) wl.push(wiel(groep, x, z, 0.98));
    }
    groep.visible = false; kantel.add(groep);
    return { groep, wielen: wl, lak: lakM };
  }
  for (const id of Object.keys(AUTO_LOOK)) if (id !== 'bolletje') modellen[id] = maakModel(id);
  // ── Mooi maken: alleen uiterlijk. Id's en kleuren uit docs/ontwerp-1-4.md (Pimp-catalogus). ──
  const texs = [], stickerM = new Map();
  const gloed = k => mat(k, { emissive: k, emissiveIntensity: 1.8 });
  const staal = mat('#c0c4c8', { roughness: 0.3, metalness: 0.8 }), zilver = mat('#d9dde2', { roughness: 0.15, metalness: 0.9 }), donker = mat('#222428', { roughness: 0.45, metalness: 0.3 });
  const wit = mat('#ffffff', { roughness: 0.4 }), zwartM = mat('#111111', { roughness: 0.5 });
  const rood = gloed('#ff3b1f'), vlam = gloed('#ff9800'), gifgroen = gloed('#39ff14');
  const zwaaiR = gloed('#ff2a2a'), zwaaiB = gloed('#2a6bff');
  const onder = {};
  for (const [id, k] of [['lampen-blauw', '#00c8ff'], ['lampen-roze', '#ff4fd8']]) {
    const t = canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32); gr.addColorStop(0, k); gr.addColorStop(0.6, k + 'aa'); gr.addColorStop(1, k + '00'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
    texs.push(t);
    onder[id] = mat('#000000', { emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 1.5, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  }
  const ringGeo = geo(new THREE.TorusGeometry(0.22, 0.024, 8, 28)); ringGeo.rotateY(Math.PI / 2);
  const vlak = geo(new THREE.PlaneGeometry(1, 1));

  function stickerMat(id, w, h) {
    const sleutel = `${id}/${w}`;
    if (!stickerM.has(sleutel)) {
      const t = canvasTex(w, h, (g) => tekenSticker(g, id, w, h)); texs.push(t);
      stickerM.set(sleutel, mat('#ffffff', { map: t, transparent: true, alphaTest: 0.2, roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    }
    return stickerM.get(sleutel);
  }
  let regenboog = null;
  const regenboogTex = () => {
    if (!regenboog) {
      regenboog = canvasTex(60, 60, (g) => ['#e53935', '#ff9800', '#ffd23f', '#2ecc40', '#1e6fff', '#9b4dff'].forEach((k, i) => { g.fillStyle = k; g.fillRect(i * 10, 0, 10, 60); }));
      texs.push(regenboog);
    }
    return regenboog;
  };

  let autoId = 'bolletje', keuze = {}, extras = [], draaiers = [], knippert = false;
  function pas() {
    for (const e of extras) e.removeFromParent();
    extras = []; draaiers = [];
    const m = modellen[autoId], a = ANKER[autoId];
    const zet = (ouder, g, materiaal, x, y, z, sx = 1, sy = 1, sz = 1) => {
      const o = new THREE.Mesh(g, materiaal); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true;
      ouder.add(o); extras.push(o); return o;
    };
    // lak
    const lk = keuze.lak, boog = lk === 'lak-regenboog';
    m.lak.color.set(boog ? '#ffffff' : PIMP_LAK[lk] ?? AUTO_LOOK[autoId].kleur);
    m.lak.metalness = lk === 'lak-goud' ? 0.8 : 0.35; m.lak.roughness = lk === 'lak-goud' ? 0.25 : 0.28;
    const kaart = boog ? regenboogTex() : null;
    if (m.lak.map !== kaart) { m.lak.map = kaart; m.lak.needsUpdate = true; }
    // sticker: beide zijkanten, dak en achterkant (die laatste twee ziet de rijder)
    if (keuze.sticker && keuze.sticker !== 'sticker-geen') {
      const zij = stickerMat(keuze.sticker, 256, 64), dak = stickerMat(keuze.sticker, 128, 128);
      for (const k of [-1, 1]) zet(m.groep, vlak, zij, k * a.half, a.zijY, 0.1, 1.2, 0.3).rotation.y = k * Math.PI / 2;
      zet(m.groep, vlak, dak, 0, a.dakY, a.dakZ, 0.7, 0.7).rotation.x = -Math.PI / 2;
      zet(m.groep, vlak, zij, 0, a.zijY, a.achterZ, 0.9, 0.22);
    }
    // wielen: banden, velgen, wielstekels. velg en spaakM zijn gedeeld; alleen de gekozen auto is zichtbaar.
    const dik = keuze.banden === 'banden-dik';
    const rand = keuze.banden === 'banden-witrand' ? wit : keuze.banden === 'banden-gloei' ? gifgroen : null;
    const vg = keuze.velgen ?? 'velgen-gewoon', gewoon = vg === 'velgen-gewoon', goud = vg === 'velgen-goud', ster = vg === 'velgen-ster' || vg === 'velgen-draai';
    velg.color.set(goud ? '#f5c542' : gewoon ? '#d7dde2' : '#d9dde2');
    velg.roughness = gewoon ? 0.25 : 0.1; velg.metalness = gewoon ? 0.85 : 0.95;
    spaakM.color.set(goud ? '#f5c542' : vg === 'velgen-zilver' ? '#eef1f4' : '#20313c'); spaakM.metalness = goud || vg === 'velgen-zilver' ? 0.9 : 0.2;
    for (const model of Object.values(modellen)) {
      const eigen = model === m;
      model.groep.position.y = 0;
      for (const w of model.wielen) {
        const [bx, by, bz] = w.userData.basis, f = dik && eigen ? 1 : 0;
        w.scale.set(bx * (1 + 0.3 * f), by * (1 + 0.15 * f), bz * (1 + 0.15 * f));
        for (const sp of w.userData.spaken) sp.visible = !(ster && eigen);
      }
    }
    // Dikke banden tillen de wagen in beeld een paar centimeter op.
    if (dik) m.groep.position.y = 0.047 * m.wielen[0].userData.basis[1];
    for (const w of m.wielen) {
      const k = w.userData.kant;
      if (rand) zet(w, ringGeo, rand, k * 0.11, 0, 0);
      if (ster) {
        const s = new THREE.Group(); s.position.x = k * 0.115; w.add(s); extras.push(s);
        for (let i = 0; i < 5; i++) { const arm = new THREE.Group(); arm.rotation.x = i * Math.PI * 0.4; s.add(arm); zet(arm, doos, zilver, 0, 0.085, 0, 0.025, 0.17, 0.045); }
        if (vg === 'velgen-draai') draaiers.push(s);
      }
      if (keuze.stekels === 'stekels-wiel') zet(w, kegel, staal, k * 0.2, 0, 0, 0.07, 0.2, 0.07).rotation.z = -k * Math.PI / 2;
    }
    if (keuze.stekels === 'stekels-bumper') for (let i = -2; i <= 2; i++) zet(m.groep, kegel, staal, i * 0.22, a.neusY, a.neusZ - 0.1, 0.07, 0.22, 0.07).rotation.x = -Math.PI / 2;
    if (keuze.stekels === 'stekels-dak') for (let i = -2; i <= 2; i++) zet(m.groep, kegel, staal, 0, a.dakY + 0.1, a.dakZ + i * 0.16, 0.07, 0.2, 0.07);
    // spoiler
    const sp = keuze.spoiler;
    if (sp && sp !== 'spoiler-geen') {
      const klein = sp === 'spoiler-klein', bm = klein ? m.lak : donker, br = klein ? 0.95 : 1.4, y = a.vleugelY - (klein ? 0.06 : 0);
      for (const x of [-br * 0.32, br * 0.32]) zet(m.groep, doos, bm, x, y - 0.14, a.vleugelZ, 0.06, 0.28, 0.09);
      zet(m.groep, doos, bm, 0, y, a.vleugelZ, br, 0.05, klein ? 0.22 : 0.34);
      if (sp === 'spoiler-raket') {
        zet(m.groep, doos, rood, 0, y, a.vleugelZ + 0.18, br, 0.06, 0.04);
        for (const x of [-0.55, 0.55]) {
          zet(m.groep, doos, donker, x, y - 0.06, a.vleugelZ + 0.06, 0.16, 0.14, 0.22);
          zet(m.groep, kegel, vlam, x, y - 0.06, a.vleugelZ + 0.34, 0.09, 0.34, 0.09).rotation.x = Math.PI / 2;
        }
      }
    }
    // lampen
    const lm = keuze.lampen;
    if (lm === 'lampen-ogen') for (const x of [-a.lampX, a.lampX]) {
      zet(m.groep, bol, wit, x, a.lampY + 0.05, a.lampZ, 0.14, 0.14, 0.09);
      zet(m.groep, bol, zwartM, x, a.lampY + 0.04, a.lampZ - 0.085, 0.06, 0.06, 0.03);
    }
    if (onder[lm]) zet(m.groep, vlak, onder[lm], 0, 0.05 - m.groep.position.y, 0, 2.6, 3.4).rotation.x = -Math.PI / 2;
    knippert = lm === 'lampen-zwaai';
    if (knippert) for (const [x, mz] of [[-0.13, zwaaiR], [0.13, zwaaiB]]) zet(m.groep, bol, mz, x, a.dakY + 0.07, a.dakZ + 0.12, 0.1, 0.08, 0.1);
    zwaailicht.visible = !knippert;
  }

  /** Kies welke auto er te zien is (onbekend id = bolletje). */
  function kies(id) {
    if (!modellen[id]) id = 'bolletje';
    if (id === autoId && modellen[id].groep.visible) return;
    autoId = id;
    for (const [k, m] of Object.entries(modellen)) m.groep.visible = k === id;
    pas();
  }
  return {
    auto, kantel, kies,
    zetPimp(nieuw) { keuze = { ...(nieuw || {}) }; pas(); },
    beweeg(wielHoek, nu, v) {
      for (const w of modellen[autoId].wielen) w.rotation.x = wielHoek;
      for (const s of draaiers) s.rotation.x = wielHoek * 0.7 + nu * 5;
      meetwiel.rotation.x = wielHoek * 2.2;
      zwaailicht.material.emissiveIntensity = v > 0.5 ? 0.6 + 2.2 * Math.max(0, Math.sin(nu * 11)) : 0.6;
      if (knippert) { const aan = Math.sin(nu * 9) > 0; zwaaiR.emissiveIntensity = aan ? 2.6 : 0.2; zwaaiB.emissiveIntensity = aan ? 0.2 : 2.6; }
    },
    get id() { return autoId; },
    wis() { for (const t of texs.splice(0)) t.dispose(); },
  };
}

// De draaiende auto in de garage: eigen kleine renderer. Eén context hergebruiken (de iPad heeft er maar een paar).
let voorbeeldR = null;
export function maakVoorbeeld(canvas, autoId, keuze, opties = {}) {
  try {
    if (voorbeeldR?.canvas !== canvas) {
      voorbeeldR?.renderer.dispose(); voorbeeldR?.renderer.forceContextLoss(); voorbeeldR = null;
      voorbeeldR = { canvas, renderer: new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }) };
    }
  } catch { return null; }
  const renderer = voorbeeldR.renderer;
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  const geoms = [], mats = [];
  const geo = g => { geoms.push(g); return g; };
  const mat = (kleur, extra = {}) => { const m = new THREE.MeshStandardMaterial({ color: kleur, roughness: 0.8, ...extra }); mats.push(m); return m; };
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x55606a, 1.1));
  const zon = new THREE.DirectionalLight(0xfff2dc, 2.4); zon.position.set(-3, 6, 4); scene.add(zon);
  // Simpele lichte omgeving voor glans op goud, velgen en glas.
  const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene();
  const hemel = new THREE.MeshBasicMaterial({ color: '#cfe6f5', side: THREE.BackSide }); mats.push(hemel);
  envScene.add(new THREE.Mesh(geo(new THREE.SphereGeometry(10, 16, 12)), hemel));
  const env = pmrem.fromScene(envScene, 0.02); scene.environment = env.texture;
  const wagens = maakWagens(geo, mat, { doos: geo(new THREE.BoxGeometry(1, 1, 1)), kegel: geo(new THREE.ConeGeometry(1, 1, 8)), bol: geo(new THREE.SphereGeometry(1, 12, 8)) });
  const schijf = new THREE.Mesh(geo(new THREE.CylinderGeometry(1.9, 2, 0.16, 48)), mat('#8fa3b5', { roughness: 0.5, metalness: 0.3 }));
  schijf.position.y = -0.09; scene.add(schijf, wagens.auto);
  const zet = (id, k) => { wagens.kies(id); wagens.zetPimp(k); };
  zet(autoId, keuze);
  let frame = 0, maat = '';
  const teken = (ms) => {
    const w = canvas.clientWidth || 360, h = canvas.clientHeight || 300;
    if (maat !== `${w}/${h}`) {
      maat = `${w}/${h}`; renderer.setSize(w, h, false); camera.aspect = w / h;
      const d = 7.2 / Math.min(1, camera.aspect * 0.9); // smal canvas: verder weg, auto blijft heel in beeld
      camera.position.set(0, d * 0.36, d * 0.93); camera.lookAt(0, 0.45, 0); camera.updateProjectionMatrix();
    }
    const nu = ms / 1000, stil = !!(opties.mindereBeweging || opties.minderCamerabeweging);
    wagens.auto.rotation.y = stil ? 2.45 : nu * Math.PI / 4; // 360° in 8 s; stil = driekwart van voren
    wagens.beweeg(0, stil ? 0 : nu, 1);
    renderer.render(scene, camera);
    frame = requestAnimationFrame(teken);
  };
  frame = requestAnimationFrame(teken);
  return {
    zet,
    stop() {
      cancelAnimationFrame(frame); wagens.wis(); env.dispose(); pmrem.dispose();
      geoms.forEach(g => g.dispose()); mats.forEach(m => m.dispose());
    },
  };
}

export function maakWereld(canvas) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' }); }
  catch { return null; }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // Vaste lichtere stand op touch-apparaten (iPad): lagere resolutie en kleinere schaduwkaart.
  const licht = (window.matchMedia && matchMedia('(pointer: coarse)').matches) || navigator.maxTouchPoints > 0;
  const pmrem = new THREE.PMREMGenerator(renderer);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(52, 360 / 800, 0.1, 500);
  const hemi = new THREE.HemisphereLight(0xeaf6ff, 0x4a5a44, 0.9); scene.add(hemi);
  const zon = new THREE.DirectionalLight(0xfff0d6, 2.8);
  zon.castShadow = true;
  zon.shadow.mapSize.set(licht ? 1024 : 1536, licht ? 1024 : 1536);
  Object.assign(zon.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 80 });
  zon.shadow.bias = -0.0006; zon.shadow.normalBias = 0.03;
  scene.add(zon, zon.target);

  const geoms = [], mats = [];
  const geo = g => { geoms.push(g); return g; };
  const mat = (kleur, extra = {}) => { const m = new THREE.MeshStandardMaterial({ color: kleur, roughness: 0.8, ...extra }); mats.push(m); return m; };
  const doos = geo(new THREE.BoxGeometry(1, 1, 1));
  const kegel = geo(new THREE.ConeGeometry(1, 1, 8));
  const steen = geo(new THREE.DodecahedronGeometry(1, 0));
  const cilinder = geo(new THREE.CylinderGeometry(1, 1, 1, 10));
  const bol = geo(new THREE.SphereGeometry(1, 12, 8));
  const ring = geo(new THREE.TorusGeometry(1, 0.068, 8, 40)); // schaal = straal; buis ≈ 0,15 m bij straal 2,2
  const koepelGeo = geo(new THREE.SphereGeometry(300, 24, 16));
  function box(groep, m, x, y, z, w, h, d, schaduw = true) {
    const mesh = new THREE.Mesh(doos, m); mesh.position.set(x, y, z); mesh.scale.set(w, h, d);
    mesh.castShadow = schaduw; mesh.receiveShadow = true; groep.add(mesh); return mesh;
  }

  const wagens = maakWagens(geo, mat, { doos, kegel, bol });
  scene.add(wagens.auto);
  const { auto, kantel } = wagens;
  const kiesAuto = wagens.kies;

  const schaduwMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }); mats.push(schaduwMat);
  const schaduw = new THREE.Mesh(geo(new THREE.CircleGeometry(1, 24)), schaduwMat);
  schaduw.rotation.x = -Math.PI / 2; scene.add(schaduw);

  const stofMat = new THREE.MeshStandardMaterial({ color: '#efe8d8', transparent: true, opacity: 0.55, roughness: 1, depthWrite: false }); mats.push(stofMat);
  const stof = new THREE.Group(); scene.add(stof);
  for (let i = 0; i < 18; i++) stof.add(new THREE.Mesh(bol, stofMat));

  // Vonken bij een botsing en confetti bij de finish: vaste pools, alleen zichtbaar zolang ze leven.
  const vonkMat = new THREE.MeshBasicMaterial({ color: '#ffb02e' }); mats.push(vonkMat);
  const confettiMats = ['#ff4f6d', '#ffd23f', '#3ec1ff', '#7ae04a', '#b06dff'].map(k => { const m = new THREE.MeshBasicMaterial({ color: k, side: THREE.DoubleSide }); mats.push(m); return m; });
  const deeltjes = [];
  const maakDeeltje = (m, soort) => { const d = new THREE.Mesh(soort !== 'confetti' ? bol : doos, m); d.visible = false; d.userData = { soort, leeft: 0, v: new THREE.Vector3(), draai: 0 }; scene.add(d); deeltjes.push(d); return d; };
  const glansMat = new THREE.MeshBasicMaterial({ color: '#ffe066' }); mats.push(glansMat);
  for (let i = 0; i < 16; i++) maakDeeltje(vonkMat, 'vonk');
  for (let i = 0; i < 24; i++) maakDeeltje(glansMat, 'glans');
  for (let i = 0; i < 48; i++) maakDeeltje(confettiMats[i % confettiMats.length], 'confetti');
  function strooi(soort, n, x, y, z) {
    for (const d of deeltjes) {
      if (!n) break;
      if (d.userData.soort !== soort || d.visible) continue;
      const u = d.userData, vonk = soort !== 'confetti'; n--;
      d.visible = true; d.position.set(x + (Math.random() - 0.5) * (vonk ? 0.6 : 3), y, z + (Math.random() - 0.5) * (vonk ? 0.6 : 2));
      u.leeft = vonk ? 0.35 + Math.random() * 0.25 : 2.2 + Math.random();
      u.v.set((Math.random() - 0.5) * (vonk ? 6 : 4), vonk ? 1.5 + Math.random() * 3 : 4 + Math.random() * 3, (Math.random() - 0.5) * (vonk ? 6 : 2));
      u.draai = (Math.random() - 0.5) * 12;
      if (vonk) d.scale.setScalar(0.05 + Math.random() * 0.04); else d.scale.set(0.16, 0.1, 0.01);
    }
  }
  function beweegDeeltjes(dt) {
    for (const d of deeltjes) {
      if (!d.visible) continue;
      const u = d.userData; u.leeft -= dt;
      if (u.leeft <= 0) { d.visible = false; continue; }
      if (u.soort !== 'confetti') u.v.y -= (u.soort === 'glans' ? 3 : 9) * zk * dt; else { u.v.y = Math.max(-1.6 * zk, u.v.y - 6 * zk * dt); u.v.x *= 0.98; }
      d.position.addScaledVector(u.v, dt);
      if (u.soort === 'confetti') { d.rotation.x += u.draai * dt; d.rotation.y += u.draai * 0.7 * dt; }
    }
  }
  let vorigeBotsingen = 0, vorigeFinish = false;

  const baanGroep = new THREE.Group(); scene.add(baanGroep);
  let katapult = null, beweegLijst = [], muntLijst = [], boostTexs = [];
  let dingLijst = [], flitsLijst = [], rookLijst = [], slipStart = null, hobbel = -9, vorigeKuilen = 0, vorigeKlap = -9;
  const baanMats = [], texs = [];
  let envRT = null;
  const tex = t => { texs.push(t); return t; };
  const bmat = (kleur, extra = {}) => { const m = new THREE.MeshStandardMaterial({ color: kleur, roughness: 0.85, ...extra }); baanMats.push(m); return m; };
  let ruimte = false, zk = 1, valStart = null, vx = 0;
  let huidigeBaan, vorigeTijd = 0, eerste = true, afmeting = '', wielHoek = 0, vorigeS = 0, vorigeX = 0, rol = 0, neig = 0, traag = 0;
  const gewenst = new THREE.Vector3(), tijdelijk = new THREE.Vector3(), richting = new THREE.Vector3(), omhoog = new THREE.Vector3(0, 1, 0);

  function wisBaan() {
    baanGroep.traverse(o => { if (o.isMesh && o.geometry.userData.baan) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.isPoints) o.geometry.dispose(); });
    baanGroep.clear();
    beweegLijst = []; muntLijst = []; boostTexs = [];
    dingLijst = []; flitsLijst = []; rookLijst = [];
    for (const t of texs.splice(0)) t.dispose();
    for (const m of baanMats.splice(0)) m.dispose();
    if (envRT) { envRT.dispose(); envRT = null; }
  }

  function instanties(g, m, lijst, schaduwen = true) {
    if (!lijst.length) return;
    const im = new THREE.InstancedMesh(g, m, lijst.length);
    const o = new THREE.Object3D();
    lijst.forEach((p, i) => { o.position.set(p[0], p[1], p[2]); o.scale.set(p[3], p[4], p[5]); o.rotation.set(p[7] || 0, p[6] || 0, 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    im.castShadow = schaduwen; im.receiveShadow = true;
    baanGroep.add(im);
  }

  function lucht(th) {
    const c = canvasTex(8, 256, (g) => {
      const grad = g.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0, th.lucht[0]); grad.addColorStop(0.3, th.lucht[0]); grad.addColorStop(0.46, th.lucht[1]); grad.addColorStop(0.5, th.mist); grad.addColorStop(1, th.mist);
      g.fillStyle = grad; g.fillRect(0, 0, 8, 256);
    });
    const m = new THREE.MeshBasicMaterial({ map: tex(c), side: THREE.BackSide, fog: false, depthWrite: false }); baanMats.push(m);
    const koepel = new THREE.Mesh(koepelGeo, m); koepel.renderOrder = -1;
    return koepel;
  }

  function bouw(b) {
    wisBaan(); huidigeBaan = b; eerste = true;
    for (const d of deeltjes) d.visible = false;
    const wereld = b.wereld ?? b.id;
    const th = THEMA[wereld] || THEMA.meetstrook;
    ruimte = th.decor === 'ruimte'; zk = (b.zwaartekracht ?? 9.81) / 9.81; valStart = null;
    const r = rnd(b.decorSeed ?? (b.lengteM * 7919 + b.id.length));
    const L = b.lengteM;

    // Lucht als koepel die met de camera meereist, plus omgevingslicht voor reflecties op lak en glas.
    const koepel = lucht(th); koepel.name = 'koepel'; baanGroep.add(koepel);
    const envScene = new THREE.Scene(); const kopie = koepel.clone(); envScene.add(kopie);
    if (!ruimte) { const grondEnv = new THREE.Mesh(doos, bmat(th.gras[0], { side: THREE.DoubleSide })); grondEnv.scale.set(600, 1, 600); grondEnv.position.y = -2; envScene.add(grondEnv); }
    envRT = pmrem.fromScene(envScene, 0.02);
    scene.environment = envRT.texture;
    scene.background = new THREE.Color(th.mist);
    scene.fog = ruimte ? new THREE.Fog(th.mist, 160, 520) : new THREE.Fog(th.mist, 55, 190);
    hemi.color.set(th.lucht[1]); hemi.groundColor.set(th.gras[1]);
    hemi.intensity = ruimte ? 0.8 : 0.9; zon.intensity = ruimte ? 1.8 : 2.8;
    zon.color.set(th.zon);
    if (ruimte) {
      // Sterrenveld op de koepel (reist mee met de camera, dus altijd veraf).
      const n = 600, pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const u = r() * 2 - 1, a = r() * Math.PI * 2, w = Math.sqrt(1 - u * u), f = 280;
        pos.set([f * w * Math.cos(a), f * Math.abs(u) * 0.9 + 10, f * w * Math.sin(a)], i * 3);
      }
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const sm = new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, fog: false, depthWrite: false }); baanMats.push(sm);
      koepel.add(new THREE.Points(sg, sm));
    }

    const grasT = tex(grasTex(th.gras, r)); grasT.repeat.set(60, 80);
    const grondM = bmat('#ffffff', { map: grasT, roughness: 1 });
    const wegT = tex(asfaltTex(th.weg, r, ruimte ? 'rgba(150,120,255,0.55)' : undefined));
    const gladT = tex(asfaltTex('#9aa7b0', r));
    const randW = bmat('#f4f1e8', { roughness: 0.6 }), randR = bmat('#d8402f', { roughness: 0.6 });
    const pijlerM = bmat('#a8adb1', { roughness: 0.9 });
    const zijM = ruimte ? bmat('#2a1a6a', { roughness: 0.6, emissive: '#3a1fa0', emissiveIntensity: 0.5 }) : bmat('#3b4248', { roughness: 0.9 });
    const onderM = ruimte ? bmat('#4a2ad0', { emissive: '#6a3cff', emissiveIntensity: 1.2 }) : zijM;
    const neon = k => bmat(k, { emissive: k, emissiveIntensity: 2, roughness: 0.4 });
    const neonL = ruimte ? neon(th.neonL) : null, neonR = ruimte ? neon(th.neonR) : null, neonLijst = [[], []];

    // Grond, met een diepe kloof onder een opening in de baan.
    const gaten = ruimte ? [] : b.segmenten.filter(g => g.steun === false).map(g => [g.sStart - 5, g.sEind + 5]);
    let s0 = -80;
    for (const [a, z] of [...gaten, [L + 260, L + 260]]) {
      if (a > s0 && !ruimte) { const m = box(baanGroep, grondM, 0, -0.6, -(s0 + a) / 2, 400, 1, a - s0, false); m.castShadow = false; }
      if (z < L + 260) {
        const rotsM = bmat('#8f5843', { roughness: 1 });
        box(baanGroep, bmat('#5d3a2d', { roughness: 1 }), 0, -30, -(a + z) / 2, 400, 1, z - a, false);
        const blokken = [];
        for (const kant of [a, z]) for (let x = -60; x < 60; x += 2.2) {
          blokken.push([x, -14, -kant + (kant === a ? -1 : 1) * (0.5 + r() * 1.2), 1.6 + r(), 15 + r() * 2, 1.4 + r(), r() * 3]);
        }
        instanties(steen, rotsM, blokken, false);
      }
      s0 = z;
    }
    if (th.decor === 'dam') {
      const water = box(baanGroep, bmat('#2f74a6', { roughness: 0.08, metalness: 0.3, envMapIntensity: 1.5 }), -66, -0.35, -L / 2, 120, 0.4, L + 340, false);
      water.castShadow = false;
      box(baanGroep, bmat('#c2bcae', { roughness: 0.95 }), -4.4, 0.4, -L / 2, 0.8, 2.2, L + 60);
    }

    // Wegdek met zijkant, rood-witte stootranden en pijlers onder verhoogde stukken.
    const rood = [], wit = [], pijlers = [];
    for (const g of b.segmenten) {
      if (g.steun === false) continue;
      const lengte = g.sEind - g.sStart, hoogte = g.eindhoogte - g.starthoogte;
      const midden = (g.sStart + g.sEind) / 2, y = (g.starthoogte + g.eindhoogte) / 2;
      const helling = Math.atan2(hoogte, lengte), lang = Math.hypot(lengte, hoogte);
      const glad = g.grip < 0.8;
      const t = (glad ? gladT : wegT).clone(); t.needsUpdate = true; t.repeat.set(1, lang / 6); texs.push(t);
      const wegM = bmat('#ffffff', glad ? { map: t, roughness: 0.12, metalness: 0.25, envMapIntensity: 1.4 } : { map: t, roughness: 0.82 });
      const dek = new THREE.Mesh(doos, [zijM, zijM, wegM, onderM, zijM, zijM]);
      dek.position.set(0, y - 0.25, -midden); dek.scale.set(g.halveBreedte * 2, 0.5, lang); dek.rotation.x = helling;
      dek.receiveShadow = true; dek.castShadow = true;
      const putten = (b.gaten ?? []).filter(q => q.sStart < g.sEind && q.sEind > g.sStart);
      if (putten.length && Math.abs(hoogte) < 1e-6) wegMetGaten(g, putten, glad ? gladT : wegT, wegM, zijM, onderM, y);
      else baanGroep.add(dek);
      for (let s = g.sStart; s < g.sEind; s += 1) {
        const yy = hoogteOp(b, s + 0.5) ?? y;
        for (const kant of [-1, 1]) (ruimte ? neonLijst[kant < 0 ? 0 : 1] : Math.floor(s) % 2 ? rood : wit).push([kant * (g.halveBreedte + 0.13), yy + 0.07, -(s + 0.5), 0.26, 0.18, 1.0, 0, -helling]);
      }
      if (!ruimte && Math.max(g.starthoogte, g.eindhoogte) > 0.3) for (let s = g.sStart + 3; s < g.sEind; s += 6) {
        const yy = hoogteOp(b, s); if (yy == null || yy < 0.6) continue;
        const diepte = gaten.some(([a, z]) => s > a && s < z) ? 30 : 0.6;
        pijlers.push([0, (yy - 0.5 - diepte) / 2, -s, g.halveBreedte * 1.4, yy - 0.5 + diepte, 0.5]);
      }
      if (glad) {
        const bord = new THREE.Mesh(doos, bmat('#ffffff', { map: tex(tekstTex('GLAD', { bg: '#f6c445' })) }));
        bord.scale.set(1.4, 0.7, 0.05); bord.position.set(g.halveBreedte + 1.3, y + 1.7, -(g.sStart - 2)); bord.castShadow = true; baanGroep.add(bord);
        box(baanGroep, pijlerM, g.halveBreedte + 1.3, y + 0.7, -(g.sStart - 2), 0.08, 1.6, 0.08);
      }
      // Schansje: kort, steil stuk omhoog krijgt een geel-zwarte strook vlak voor de rand.
      if (lengte <= 4.5 && hoogte >= 0.5) {
        const tl = tex(streepTex()); tl.repeat.set(g.halveBreedte * 1.5, 1);
        const rg = new THREE.Group(); rg.rotation.x = helling; rg.position.set(0, g.starthoogte + hoogte * 0.88 + 0.02, -(g.sStart + lengte * 0.88));
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(g.halveBreedte * 2, 0.7), bmat('#ffffff', { map: tl, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
        pl.geometry.userData.baan = true; pl.rotation.x = -Math.PI / 2; pl.receiveShadow = true; rg.add(pl); baanGroep.add(rg);
      }
    }
    // Aanloop achter de startlijn (alleen beeld) met startlijn en lanceerblok.
    { const g = b.segmenten[0], t = wegT.clone(); t.needsUpdate = true; t.repeat.set(1, 24 / 6); texs.push(t);
      const dek = new THREE.Mesh(doos, [zijM, zijM, bmat('#ffffff', { map: t, roughness: 0.82 }), onderM, zijM, zijM]);
      dek.position.set(0, g.starthoogte - 0.25, 12); dek.scale.set(g.halveBreedte * 2, 0.5, 24); dek.receiveShadow = true; baanGroep.add(dek);
      for (let s = -24; s < 0; s += 1) for (const kant of [-1, 1]) (ruimte ? neonLijst[kant < 0 ? 0 : 1] : ((s % 2) + 2) % 2 ? rood : wit).push([kant * (g.halveBreedte + 0.13), g.starthoogte + 0.07, -(s + 0.5), 0.26, 0.18, 1.0]);
      box(baanGroep, randW, 0, g.starthoogte + 0.015, 0, g.halveBreedte * 2, 0.02, 0.3, false); }
    instanties(doos, randR, rood); instanties(doos, randW, wit); instanties(doos, pijlerM, pijlers);
    if (ruimte) { instanties(doos, neonL, neonLijst[0], false); instanties(doos, neonR, neonLijst[1], false); }
    // Ringen (alleen beeld): gloeiende torus dwars over de baan.
    const ringM = bmat('#ffd84a', { emissive: '#ffd84a', emissiveIntensity: 2, roughness: 0.4 });
    for (const rg of b.ringen ?? []) { const m = new THREE.Mesh(ring, ringM); m.position.set(0, rg.y, -rg.s); m.scale.setScalar(rg.straal); baanGroep.add(m); }

    // Katapult: twee rood-witte palen naast de wagen met een elastiek dat met de spanning naar achteren rekt.
    { const g = b.segmenten[0], y0 = g.starthoogte, px = g.halveBreedte + 0.35, pz = 1.0, hoog = 1.2;
      for (const kant of [-1, 1]) for (let i = 0; i < 4; i++) box(baanGroep, i % 2 ? randW : randR, kant * px, y0 + hoog * (i + 0.5) / 4, pz, 0.16, hoog / 4, 0.16);
      const elastM = bmat('#ff5a8a', { roughness: 0.5 });
      const stuk = () => { const m = new THREE.Mesh(cilinder, elastM); m.castShadow = true; baanGroep.add(m); return m; };
      katapult = { links: stuk(), rechts: stuk(), ankerL: new THREE.Vector3(-px, y0 + hoog * 0.6, pz), ankerR: new THREE.Vector3(px, y0 + hoog * 0.6, pz) }; }

    // Afstandsborden om de 10 m.
    for (let s = 10; s < L; s += 10) {
      const y = hoogteOp(b, s); if (y == null) continue;
      const hb = b.segmenten.find(g => s >= g.sStart && s <= g.sEind)?.halveBreedte ?? 2.5;
      const bord = new THREE.Mesh(doos, bmat('#ffffff', { map: tex(tekstTex(`${s} m`)) }));
      bord.scale.set(1.0, 0.5, 0.04); bord.position.set(hb + 1.0, y + 1.2, -s); bord.castShadow = true; baanGroep.add(bord);
      box(baanGroep, pijlerM, hb + 1.0, y + 0.5, -s, 0.06, 1.0, 0.06);
    }

    // Obstakels: gestreepte versperring op voetjes. Bewegende (o.beweging) staan in een eigen groep die heen en weer schuift.
    const streep = tex(streepTex()); streep.repeat.set(2, 1);
    for (const o of b.obstakels) {
      if ((o.soort ?? 'blok') !== 'blok') { bouwDing(b, o, wereld); continue; }
      const s = (o.sStart + o.sEind) / 2, y = hoogteOp(b, s) ?? 0, w = o.xMax - o.xMin, beweegt = !!o.beweging;
      const og = new THREE.Group(); baanGroep.add(og);
      const m = bmat('#ffffff', { map: streep, color: beweegt ? '#a8e6ff' : '#ffffff', roughness: 0.5, ...(ruimte ? { emissive: '#ff8a10', emissiveIntensity: 0.7 } : {}) });
      box(og, m, (o.xMin + o.xMax) / 2, y + o.hoogte * 0.62, -s, w, o.hoogte * 0.5, 0.35);
      for (const x of [o.xMin + 0.2, o.xMax - 0.2]) box(og, ruimte ? neonR : zijM, x, y + o.hoogte * 0.3, -s, 0.12, o.hoogte * 0.6, o.sEind - o.sStart);
      const lamp = new THREE.Mesh(bol, bmat(beweegt ? '#3ee0ff' : '#ff8a10', { emissive: beweegt ? '#12b8e0' : '#ff6a00', emissiveIntensity: 1.5 }));
      lamp.scale.setScalar(0.09); lamp.position.set(o.xMax - 0.2, y + o.hoogte + 0.05, -s); og.add(lamp);
      if (beweegt) beweegLijst.push({ o, groep: og });
    }

    // Zones: modder (bruin, remt) en boostpijlen (versnellen), over de hele breedte van het wegdek.
    const modderT = tex(canvasTex(128, 128, (g, w, h) => {
      ruis(g, w, h, ruimte ? '#4a2f3a' : '#6a4426', 0.35, r, 3);
      for (let i = 0; i < 14; i++) { g.fillStyle = ruimte ? 'rgba(120,70,90,0.55)' : 'rgba(150,100,60,0.5)'; g.beginPath(); g.ellipse(r() * w, r() * h, 6 + r() * 12, 3 + r() * 6, r() * 3, 0, 7); g.fill(); }
    }, true));
    const boostBasis = tex(canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = ruimte ? '#102a55' : '#1d3b6e'; g.fillRect(0, 0, w, h);
      g.fillStyle = ruimte ? '#38e8ff' : '#ffe14a';
      for (const dy of [0, 44]) { g.beginPath(); g.moveTo(w / 2, 14 + dy); g.lineTo(w - 22, 54 + dy); g.lineTo(w - 44, 54 + dy); g.lineTo(w / 2, 32 + dy); g.lineTo(44, 54 + dy); g.lineTo(22, 54 + dy); g.fill(); }
    }, true));
    for (const z of b.zones ?? []) {
      const lz = z.sEind - z.sStart, sm = (z.sStart + z.sEind) / 2, g = b.segmenten.find(q => sm >= q.sStart && sm <= q.sEind);
      if (!g || g.steun === false) continue;
      const hb = g.halveBreedte, y = hoogteOp(b, sm) ?? 0, modder = z.soort === 'modder';
      const t = (modder ? modderT : boostBasis).clone(); t.needsUpdate = true; t.repeat.set(modder ? hb : 1, modder ? lz / 2 : lz / 2.5); texs.push(t);
      if (!modder) boostTexs.push(t); // schuift in toon() naar voren
      const vl = new THREE.Mesh(new THREE.PlaneGeometry(hb * 2 - 0.1, lz), bmat('#ffffff', { map: t, roughness: modder ? 1 : 0.4, ...(modder ? {} : { emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.55 }), polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
      vl.geometry.userData.baan = true; vl.rotation.x = -Math.PI / 2; vl.position.set(0, y + 0.035, -sm); vl.receiveShadow = true; baanGroep.add(vl);
    }

    bouwGaten(b, wereld, rnd(b.lengteM * 31 + 5));
    bouwVlekken(b, wereld, rnd(b.lengteM * 17 + 3));
    for (const f of b.flitsers ?? []) bouwFlitser(b, f);

    // Munten: draaiende gouden schijfjes die verdwijnen zodra ze gepakt zijn (rit.gepakt).
    { const munt = bmat('#ffc82e', { emissive: '#ff9f00', emissiveIntensity: 0.9, metalness: 0.7, roughness: 0.25 });
      const rand = new THREE.CylinderGeometry(0.34, 0.34, 0.08, 20); rand.rotateX(Math.PI / 2); rand.userData.baan = true;
      const kern = new THREE.CylinderGeometry(0.22, 0.22, 0.11, 20); kern.rotateX(Math.PI / 2); kern.userData.baan = true;
      const kernM = bmat('#ffe98a', { emissive: '#ffcf33', emissiveIntensity: 0.8, metalness: 0.5, roughness: 0.3 });
      for (const m of b.munten ?? []) {
        const g = new THREE.Group(), y = hoogteOp(b, m.s) ?? 0;
        const a = new THREE.Mesh(rand, munt), c = new THREE.Mesh(kern, kernM); a.castShadow = true; g.add(a, c);
        g.position.set(m.x, y + 0.6 + 0.35, -m.s); baanGroep.add(g);
        muntLijst.push({ id: m.id, groep: g, y: g.position.y, fase: (m.s * 0.37) % 6.28 });
      }
    }

    // Finishpoort met geblokte lijn en doek.
    const yF = hoogteOp(b, L - 0.01) ?? 0, fb = b.finishBreedte;
    const blokT = tex(canvasTex(64, 16, (g) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#1d2a33' : '#f4f1e8'; g.fillRect(i * 4, j * 4, 4, 4); } }));
    blokT.magFilter = THREE.NearestFilter;
    box(baanGroep, bmat('#ffffff', { map: blokT }), 0, yF + 0.02, -L, fb + 0.6, 0.03, 0.8, false);
    for (const x of [-fb / 2 - 0.35, fb / 2 + 0.35]) box(baanGroep, bmat('#f6c445', { roughness: 0.4, metalness: 0.3 }), x, yF + 1.7, -L, 0.2, 3.4, 0.2);
    const doek = new THREE.Mesh(doos, bmat('#ffffff', { map: tex(tekstTex('FINISH', { w: 256, h: 64, bg: '#1d2a33', fg: '#c8f25a', font: 'bold 44px system-ui' })) }));
    doek.scale.set(fb + 0.9, 0.75, 0.08); doek.position.set(0, yF + 3.2, -L); doek.castShadow = true; baanGroep.add(doek);

    // Decor langs de baan, buiten de rijstrook.
    const stam = [], kruinA = [], kruinB = [], stenen = [], struik = [];
    for (let s = -30; s < L + 160; s += 2.6) for (const kant of [-1, 1]) {
      if (ruimte) break;
      if (th.decor === 'dam' && kant < 0) continue;
      if (gaten.some(([a, z]) => s > a - 2 && s < z + 2)) continue;
      if (r() < 0.4) continue;
      const x = kant * (6.5 + r() * r() * 50), z = -(s + r() * 2), k = 0.7 + r() * 0.9, rot = r() * 3;
      if (th.decor === 'bomen' || th.decor === 'dam') {
        if (r() < 0.3) { struik.push([x, 0.2, z, 0.6 * k, 0.45 * k, 0.6 * k, rot]); continue; }
        stam.push([x, 0.7 * k, z, 0.13 * k, 1.4 * k, 0.13 * k]);
        kruinA.push([x, 1.9 * k, z, 1.05 * k, 1.9 * k, 1.05 * k, rot]);
        kruinB.push([x, 2.9 * k, z, 0.75 * k, 1.5 * k, 0.75 * k, rot + 1]);
      } else {
        const groot = th.decor === 'rotsen' ? 1.6 : 0.7;
        stenen.push([x, 0.15 * k, z, 0.9 * k * groot, 0.55 * k * groot, 0.8 * k * groot, rot]);
      }
    }
    instanties(cilinder, bmat('#6b4a32'), stam);
    instanties(kegel, bmat(th.kruin[0], { roughness: 0.9 }), kruinA);
    instanties(kegel, bmat(th.kruin[1], { roughness: 0.9 }), kruinB);
    instanties(bol, bmat(th.struik, { roughness: 1 }), struik);
    instanties(steen, bmat(th.steen, { roughness: 1, flatShading: true }), stenen);

    if (ruimte) {
      // Planeten voor de baan (mist maakt ze zacht zichtbaar), plus kleine zwevende rotsen langs de weg.
      const planeet = (k, p) => bmat(k, { emissive: k, emissiveIntensity: 0.45, roughness: 1 });
      const lijsten = th.planeten.map(() => []);
      for (let i = 0, n = Math.max(3, Math.ceil(L / 60)); i < n; i++) {
        const rad = 20 + r() * 40, kant = i % 2 ? 1 : -1;
        lijsten[i % 3].push([kant * (rad + 25 + r() * 90), 10 + r() * 70, -(i * L / n + 60 + r() * 120), rad, rad, rad]);
      }
      th.planeten.forEach((k, i) => instanties(bol, planeet(k), lijsten[i], false));
      const rotsen = [];
      for (let i = 0; i < 70; i++) { const k = 0.4 + r() * 1.2; rotsen.push([(r() < 0.5 ? -1 : 1) * (9 + r() * 35), -4 + r() * 18, -(r() * (L + 80) - 20), k, k * 0.7, k, r() * 3, r() * 3]); }
      instanties(steen, bmat(th.steen, { roughness: 1, flatShading: true }), rotsen, false);
      return;
    }
    // Verre bergen en wolken.
    const bergen = [];
    for (let i = 0; i < 22; i++) { const kant = i % 2 ? 1 : -1; bergen.push([kant * (70 + r() * 80), -1, -(i * 22 - 60) - r() * 10, 30 + r() * 30, 22 + r() * 34, 30 + r() * 30, r() * 3]); }
    instanties(kegel, bmat(th.heuvel, { roughness: 1, flatShading: true }), bergen, false);
    const wolkM = new THREE.MeshLambertMaterial({ color: '#ffffff', fog: false, transparent: true, opacity: 0.92, emissive: '#d8e4ea', emissiveIntensity: 0.4 }); baanMats.push(wolkM);
    const wolken = [];
    for (let i = 0; i < 10; i++) {
      const cx = (r() - 0.5) * 300, cy = 45 + r() * 30, cz = -(r() * L * 1.3 + 120);
      for (let j = 0; j < 5; j++) wolken.push([cx + (j - 2) * 7 + r() * 3, cy + r() * 3, cz + r() * 5, 6 + r() * 5, 3 + r() * 2.5, 5 + r() * 3]);
    }
    instanties(bol, wolkM, wolken, false);
  }

  // ── Hindernissen 1.4 (alleen beeld; maten en beweging uit het level-object) ──
  const hbOp = (b, s) => b.segmenten.find(g => s >= g.sStart && s <= g.sEind)?.halveBreedte ?? 2.5;
  const mesh = (groep, g, m, x, y, z, sx, sy, sz) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; groep.add(o); return o; };
  // Plat vlak op het wegdek.
  function plat(m, x, y, z, w, d) {
    const g = new THREE.PlaneGeometry(w, d); g.userData.baan = true;
    const o = new THREE.Mesh(g, m); o.rotation.x = -Math.PI / 2; o.position.set(x, y, z); o.receiveShadow = true; baanGroep.add(o); return o;
  }
  const opWeg = (map, extra = {}) => bmat('#ffffff', { map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, ...extra });

  // Wegdek in stukken rond de gaten, zodat de randen van het gat echt zichtbaar zijn.
  function wegMetGaten(g, putten, basisTex, wegM, zijM, onderM, y) {
    const hb = g.halveBreedte;
    const sneden = [...new Set([g.sStart, g.sEind, ...putten.flatMap(q => [q.sStart, q.sEind]).filter(v => v > g.sStart && v < g.sEind)])].sort((p, q) => p - q);
    for (let i = 0; i + 1 < sneden.length; i++) {
      const a = sneden[i], z = sneden[i + 1], mid = (a + z) / 2, stukken = [];
      let x = -hb;
      for (const q of putten.filter(q => q.sStart < mid && q.sEind > mid).sort((p, r) => p.xMin - r.xMin)) {
        if (q.xMin > x + 0.01) stukken.push([x, q.xMin]);
        x = Math.max(x, q.xMax);
      }
      if (x < hb - 0.01) stukken.push([x, hb]);
      for (const [xa, xb] of stukken) {
        const t = basisTex.clone(); t.needsUpdate = true; texs.push(t);
        t.repeat.set((xb - xa) / (2 * hb), (z - a) / 6); t.offset.set((xa + hb) / (2 * hb), ((a - g.sStart) / 6) % 1);
        const m = wegM.clone(); m.map = t; baanMats.push(m);
        const dek = new THREE.Mesh(doos, [zijM, zijM, m, onderM, zijM, zijM]);
        dek.position.set((xa + xb) / 2, y - 0.25, -mid); dek.scale.set(xb - xa, 0.5, z - a); dek.receiveShadow = true; dek.castShadow = true; baanGroep.add(dek);
      }
    }
  }

  function bouwGaten(b, wereld, r) {
    if (!b.gaten?.length) return;
    const kleur = { meetstrook: ['#7a5230', '#1c0f06'], stuwdam: ['#8a8f94', '#15181b'], zoutvlakte: ['#f4ead2', '#0d5d9c'], kloofbrug: ['#8a5a32', '#120904'], ruimte: ['#38e8ff', '#000000'] }[wereld] ?? ['#7a5230', '#1c0f06'];
    // Diepte geschilderd: de verre wand (bovenaan) is zichtbaar, daaronder wordt het donker.
    const diep = tex(canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = kleur[1]; g.fillRect(0, 0, w, h);
      const gr = g.createLinearGradient(0, 0, 0, h * 0.6); gr.addColorStop(0, kleur[0]); gr.addColorStop(1, kleur[1]);
      g.fillStyle = gr; g.fillRect(0, 0, w, h * 0.6);
      g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, 0, 9, h); g.fillRect(w - 9, 0, 9, h);
      for (let i = 0; i < 12; i++) { g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(r() * w, r() * h * 0.35, 3 + r() * 14, 3); }
    }));
    const bodem = bmat('#ffffff', { map: diep, roughness: 1, emissive: '#ffffff', emissiveMap: diep, emissiveIntensity: 0.25 });
    const brok = bmat(kleur[0], wereld === 'ruimte' ? { emissive: kleur[0], emissiveIntensity: 1.2 } : { roughness: 1, flatShading: true });
    const planken = wereld === 'kloofbrug', rand = [], strepen = tex(streepTex());
    strepen.repeat.set(2, 1);
    for (const q of b.gaten) {
      const sm = (q.sStart + q.sEind) / 2, y = hoogteOp(b, sm) ?? 0, w = q.xMax - q.xMin, l = q.sEind - q.sStart, xm = (q.xMin + q.xMax) / 2;
      // In de ruimte is er geen grond: daar kijk je echt door het gat heen.
      if (wereld !== 'ruimte') plat(bodem, xm, y > 0.3 ? y - 0.48 : y - 0.092, -sm, w, l);
      for (let x = q.xMin + 0.15; x < q.xMax; x += 0.4) for (const s of [q.sStart, q.sEind]) rand.push([x, y + 0.01, -s, planken ? 0.14 : 0.1 + r() * 0.1, planken ? 0.03 : 0.06, planken ? 0.25 + r() * 0.35 : 0.1 + r() * 0.08, r() * (planken ? 0.3 : 3)]);
      for (let s = q.sStart + 0.2; s < q.sEind; s += 0.4) for (const x of [q.xMin, q.xMax]) rand.push([x, y + 0.01, -s, 0.08 + r() * 0.08, 0.05, 0.1 + r() * 0.1, r() * 3]);
      // Geel-zwarte waarschuwingsstreep vlak voor het gat.
      plat(opWeg(strepen), xm, y + 0.02, -(q.sStart - 0.55), w, 0.3);
    }
    instanties(planken ? doos : steen, brok, rand);
  }

  function bouwVlekken(b, wereld, r) {
    const olieKleur = { zoutvlakte: '#6a1fa8', ruimte: '#3fe04a' }[wereld] ?? '#0c0c12';
    const kuilKleur = { meetstrook: '#4a2e16', stuwdam: '#2e3236', zoutvlakte: '#9a8a68', kloofbrug: '#2a180a', ruimte: '#05010f' }[wereld] ?? '#4a2e16';
    const blob = (g, cx, cy, rx, ry, kleur) => {
      g.fillStyle = kleur; g.beginPath();
      for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2, k = 0.82 + r() * 0.18; g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k); }
      g.fill();
    };
    for (const v of b.vlekken ?? []) {
      const sm = (v.sStart + v.sEind) / 2, y = hoogteOp(b, sm) ?? 0, olie = v.soort === 'olie';
      const t = tex(canvasTex(128, 128, (g) => {
        if (olie) {
          blob(g, 64, 64, 63, 63, olieKleur);
          for (let i = 0; i < 5; i++) blob(g, 30 + r() * 68, 20 + r() * 88, 5 + r() * 14, 3 + r() * 7, ['rgba(90,160,255,0.45)', 'rgba(220,90,255,0.4)', 'rgba(255,255,255,0.35)'][i % 3]);
        } else {
          blob(g, 64, 64, 63, 63, 'rgba(60,45,30,0.85)'); blob(g, 64, 66, 48, 48, kuilKleur); blob(g, 64, 78, 34, 28, 'rgba(0,0,0,0.55)');
        }
      }));
      const glans = { roughness: 0.05, metalness: 0.5, envMapIntensity: 1.8, ...(wereld === 'ruimte' ? { emissive: olieKleur, emissiveIntensity: 0.5 } : {}) };
      plat(opWeg(t, olie ? glans : { roughness: 1 }), (v.xMin + v.xMax) / 2, y + 0.045, -sm, v.xMax - v.xMin, v.sEind - v.sStart);
    }
  }

  function bouwFlitser(b, f) {
    const sm = (f.sStart + f.sEind) / 2, y = hoogteOp(b, sm) ?? 0, px = f.kant * (hbOp(b, f.sPaal) + 0.6), lx = px - f.kant * 0.2;
    const kleur = ruimte ? '#38b8ff' : '#fff27a';
    const paal = bmat('#8b939b', { roughness: 0.5, metalness: 0.5 }), zwart = bmat('#15191d', { roughness: 0.3, metalness: 0.5 });
    const lens = bmat(kleur, { emissive: kleur, emissiveIntensity: 1.4 });
    mesh(baanGroep, cilinder, paal, px, y + 1.5, -f.sPaal, 0.1, 3, 0.1);
    box(baanGroep, paal, px, y + 3.1, -f.sPaal, 0.6, 0.5, 0.55);
    // Lens aan de kant van de aankomende auto (+z).
    mesh(baanGroep, bol, zwart, lx, y + 3.1, -f.sPaal + 0.28, 0.17, 0.17, 0.1);
    mesh(baanGroep, bol, lens, lx, y + 3.1, -f.sPaal + 0.35, 0.09, 0.09, 0.06);
    const licht = (opacity, k = kleur, blending = ruimte ? THREE.AdditiveBlending : THREE.NormalBlending) => { const m = new THREE.MeshBasicMaterial({ color: k, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending }); baanMats.push(m); return m; };
    const vlekM = licht(0.42);
    // Straal: piramide van de lens naar de rechthoek op de weg; de hoeken schuiven mee bij een zwaaiende paal.
    const pos = new Float32Array(5 * 3), g = new THREE.BufferGeometry(); g.userData.baan = true;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1]);
    const straal = new THREE.Mesh(g, licht(0.16)); straal.frustumCulled = false; baanGroep.add(straal);
    const veld = plat(vlekM, (f.xMin + f.xMax) / 2, y + 0.055, -sm, f.xMax - f.xMin, f.sEind - f.sStart);
    const knal = new THREE.Mesh(bol, licht(1, '#ffffff', THREE.AdditiveBlending)); knal.position.set(lx, y + 3.1, -f.sPaal); knal.visible = false; baanGroep.add(knal);
    const zetStraal = dx => {
      pos.set([lx, y + 3.05, -f.sPaal, f.xMin + dx, y + 0.06, -f.sStart, f.xMax + dx, y + 0.06, -f.sStart, f.xMax + dx, y + 0.06, -f.sEind, f.xMin + dx, y + 0.06, -f.sEind]);
      g.attributes.position.needsUpdate = true; veld.position.x = (f.xMin + f.xMax) / 2 + dx;
    };
    zetStraal(0);
    flitsLijst.push({ f, zetStraal, veld: vlekM, knal, op: null });
  }

  // Eenvoudige voertuigen binnen de botsdoos (w × h × len); voorkant = -z. Geeft het knipperlamp-materiaal terug.
  function voertuig(g, type, w, len, h) {
    const M = (k, extra) => bmat(k, { roughness: 0.45, metalness: 0.2, ...extra });
    const zwart = M('#15191d', { roughness: 0.9 }), glas = M('#17384a', { roughness: 0.08, metalness: 0.6 }), grijs = M('#9aa2a9'), wit = M('#f2f2ee');
    const knipper = M('#ff9d1e', { emissive: '#ff8a00', emissiveIntensity: 0.2 });
    // d(materiaal, x, y, z, breedte, hoogte, lengte) in delen van de doos
    const d = (m, x, y, z, bw, bh, bl) => box(g, m, x * w, y * h, z * len, bw * w, bh * h, bl * len);
    const wielen = (r, zs = [-0.32, 0.32], br = 0.14) => { for (const z of zs) for (const x of [-0.44, 0.44]) mesh(g, cilinder, zwart, x * w, r, z * len, r, br * w, r).rotation.z = Math.PI / 2; };
    const cabine = (m, z, bl, onder, top) => { d(glas, 0, (onder + top) / 2, z, 0.86, top - onder, bl); d(m, 0, top, z, 0.9, 0.07, bl * 1.05); };
    if (type === 'testauto') {
      const m = M('#c9ccd0'); wielen(0.26); d(m, 0, 0.42, 0, 0.96, 0.36, 0.98); cabine(m, 0.08, 0.45, 0.6, 0.94);
      d(M('#ffd23f'), 0, 0.46, 0, 1, 0.1, 0.3); d(zwart, 0, 0.74, -0.38, 0.8, 0.05, 0.22).rotation.x = 0.7; // open motorkap
    } else if (type === 'kraan') {
      const m = M('#f2b01e'); wielen(0.28, [-0.34, 0.08, 0.34]); d(m, 0, 0.36, 0, 0.95, 0.22, 0.98); d(m, 0, 0.64, -0.33, 0.92, 0.36, 0.28); d(glas, 0, 0.72, -0.48, 0.8, 0.18, 0.02);
      d(m, 0, 0.84, 0.15, 0.18, 0.12, 0.75).rotation.x = -0.18; d(zwart, 0, 0.7, 0.48, 0.05, 0.35, 0.04);
    } else if (type === 'camper') {
      wielen(0.26); d(wit, 0, 0.62, 0.12, 0.96, 0.7, 0.72); d(wit, 0, 0.42, -0.36, 0.92, 0.3, 0.24); cabine(wit, -0.33, 0.16, 0.56, 0.84);
      d(M('#e2623a'), 0, 0.55, 0.12, 0.98, 0.08, 0.73); d(glas, 0, 0.75, 0.485, 0.45, 0.18, 0.02); g.rotation.z = 0.09; // lekke band: scheef
    } else if (type === 'mijnwagen') {
      const m = M('#6d5440'), rand = M('#4a4f55', { metalness: 0.7 }), erts = M('#8a7a6a', { flatShading: true }); wielen(0.24);
      d(m, 0, 0.55, 0, 0.82, 0.55, 0.86); d(rand, 0, 0.85, 0, 0.96, 0.08, 0.98); d(rand, 0, 0.3, 0, 0.7, 0.1, 0.9);
      for (let i = 0; i < 5; i++) mesh(g, steen, erts, (i % 3 - 1) * 0.2 * w, 0.92 * h, (i - 2) * 0.16 * len, 0.18 * w, 0.14 * h, 0.12 * len);
    } else if (type === 'robot') {
      const m = M('#8d86b8', { metalness: 0.7 }), oog = M('#38e8ff', { emissive: '#38e8ff', emissiveIntensity: 2 }); wielen(0.24);
      d(m, 0, 0.45, 0, 0.94, 0.45, 0.94); d(m, 0, 0.8, 0.1, 0.55, 0.28, 0.35); for (const x of [-0.12, 0.12]) d(oog, x, 0.82, 0.285, 0.1, 0.08, 0.02);
      d(grijs, 0.2, 1.02, 0.1, 0.03, 0.18, 0.02).rotation.z = -0.5;
    } else if (type === 'tractor') {
      const m = M('#2f9e3f'); wielen(0.52, [0.22], 0.2); wielen(0.28, [-0.34]);
      d(m, 0, 0.38, -0.2, 0.55, 0.24, 0.55); d(m, 0, 0.38, 0.22, 0.6, 0.16, 0.45); cabine(M('#d8402f'), 0.22, 0.34, 0.48, 0.97);
      for (const x of [-0.4, 0.4]) d(zwart, x, 0.72, 0.4, 0.05, 0.5, 0.03); d(zwart, 0.16, 0.65, -0.25, 0.07, 0.35, 0.05);
    } else if (type === 'mixer') {
      const m = M('#e8632c'); wielen(0.34, [-0.36, 0.12, 0.36]); d(zwart, 0, 0.3, 0, 0.8, 0.1, 0.96); d(m, 0, 0.52, -0.36, 0.95, 0.36, 0.26); cabine(m, -0.36, 0.25, 0.68, 0.92);
      mesh(g, cilinder, wit, 0, 0.67 * h, 0.14 * len, 0.4 * w, 0.62 * len, 0.3 * h).rotation.x = Math.PI / 2 - 0.2;
      for (const z of [0.02, 0.24]) mesh(g, cilinder, m, 0, (0.67 + (z - 0.14) * 0.4) * h, z * len, 0.41 * w, 0.06 * len, 0.31 * h).rotation.x = Math.PI / 2 - 0.2;
    } else if (type === 'caravan') {
      const m = M('#3a8fd6'); wielen(0.24, [-0.34, 0.28]); d(m, 0, 0.3, -0.32, 0.82, 0.22, 0.34); cabine(m, -0.3, 0.2, 0.4, 0.62); d(zwart, 0, 0.24, -0.1, 0.06, 0.04, 0.14);
      d(wit, 0, 0.6, 0.22, 0.96, 0.72, 0.54); d(M('#ff9a3c'), 0, 0.5, 0.22, 0.98, 0.08, 0.55); d(glas, 0, 0.74, 0.495, 0.5, 0.2, 0.02);
    } else if (type === 'bus') {
      const m = M('#d8402f'); wielen(0.34); d(m, 0, 0.55, 0, 0.96, 0.8, 0.98); d(glas, 0, 0.72, 0, 0.98, 0.22, 0.86); d(glas, 0, 0.72, 0.495, 0.78, 0.24, 0.02); d(wit, 0, 0.97, 0, 0.9, 0.06, 0.9);
    } else if (type === 'vracht') {
      const m = M('#5b4fa8', { metalness: 0.6 }), vuur = M('#ff8a2e', { emissive: '#ff6a00', emissiveIntensity: 2 });
      d(m, 0, 0.32, 0, 0.9, 0.2, 0.98); ['#ff9a3c', '#5ad1ff'].forEach((k, i) => d(M(k), 0, 0.66, -0.02 + i * 0.28, 0.86, 0.48, 0.25)); cabine(m, -0.36, 0.24, 0.42, 0.85);
      for (const x of [-0.28, 0.28]) mesh(g, kegel, vuur, x * w, 0.28 * h, 0.54 * len, 0.2, 0.5, 0.2).rotation.x = Math.PI / 2;
    } else if (type === 'bestel') {
      const m = M('#f2f2ee'); wielen(0.27); d(m, 0, 0.6, 0.1, 0.96, 0.7, 0.76); d(m, 0, 0.4, -0.38, 0.94, 0.3, 0.22); cabine(m, -0.32, 0.14, 0.54, 0.84); d(M('#1e6fff'), 0, 0.5, 0.1, 0.98, 0.1, 0.6);
    } else if (type === 'jeep') {
      const m = M('#5d7a38'); wielen(0.32, [-0.34, 0.34], 0.18); d(m, 0, 0.46, 0, 0.9, 0.3, 0.94); d(glas, 0, 0.74, -0.14, 0.8, 0.24, 0.03);
      for (const x of [-0.4, 0.4]) d(zwart, x, 0.76, 0.18, 0.06, 0.34, 0.04); d(zwart, 0, 0.93, 0.18, 0.86, 0.06, 0.04);
      mesh(g, cilinder, zwart, 0, 0.55 * h, 0.5 * len, 0.3, 0.16, 0.3).rotation.x = Math.PI / 2;
    } else if (type === 'buggy') {
      const m = M('#ffb21e'); wielen(0.36, [-0.32, 0.32], 0.2); d(m, 0, 0.42, 0, 0.6, 0.22, 0.9);
      for (const x of [-0.28, 0.28]) { for (const z of [-0.1, 0.24]) d(grijs, x, 0.7, z, 0.05, 0.4, 0.03); d(grijs, x, 0.9, 0.07, 0.05, 0.05, 0.38); }
      d(grijs, 0, 0.9, 0.07, 0.6, 0.05, 0.05);
    } else if (type === 'capsule') {
      const m = M('#c9d4ff', { metalness: 0.7, roughness: 0.2 });
      mesh(g, bol, m, 0, 0.55 * h, 0, 0.48 * w, 0.36 * h, 0.48 * len); mesh(g, bol, glas, 0, 0.68 * h, -0.12 * len, 0.32 * w, 0.27 * h, 0.26 * len);
      mesh(g, cilinder, M('#38e8ff', { emissive: '#38e8ff', emissiveIntensity: 1.8 }), 0, 0.22 * h, 0, 0.42 * w, 0.06, 0.42 * len);
    } else if (type === 'graaf' || type === 'robotarm') {
      const m = M(type === 'graaf' ? '#f2b01e' : '#8d86b8');
      for (const x of [-0.36, 0.36]) d(zwart, x, 0.14, 0.1, 0.26, 0.28, 0.75);
      d(m, 0, 0.46, 0.18, 0.9, 0.36, 0.55); cabine(m, 0.18, 0.3, 0.62, 1.02);
      d(m, 0.24, 0.9, -0.14, 0.16, 0.14, 0.5).rotation.x = 0.55; d(m, 0.24, 0.72, -0.4, 0.13, 0.55, 0.07).rotation.x = 0.2; d(grijs, 0.24, 0.36, -0.44, 0.4, 0.22, 0.12);
    } else { // gewone personenauto
      const m = M('#1e6fff'); wielen(0.27); d(m, 0, 0.44, 0, 0.94, 0.34, 0.98); cabine(m, 0.06, 0.46, 0.6, 0.94);
    }
    const voor = M('#fff6d0', { emissive: '#fff1c0', emissiveIntensity: 1.5 }), achter = M('#ff3b2d', { emissive: '#d01000', emissiveIntensity: 1 });
    for (const x of [-0.38, 0.38]) for (const z of [-0.49, 0.49]) mesh(g, bol, knipper, x * w, 0.42 * h, z * len, 0.11, 0.09, 0.08);
    for (const x of [-0.24, 0.24]) { d(voor, x, 0.33, -0.5, 0.16, 0.08, 0.02); d(achter, x, 0.33, 0.5, 0.16, 0.08, 0.02); }
    return knipper;
  }

  const DING_TYPE = {
    kapot:    { meetstrook: 'testauto', stuwdam: 'kraan', zoutvlakte: 'camper', kloofbrug: 'mijnwagen', ruimte: 'robot' },
    langzaam: { meetstrook: 'tractor', stuwdam: 'mixer', zoutvlakte: 'caravan', kloofbrug: 'bus', ruimte: 'vracht' },
    tegen:    { meetstrook: 'bestel', stuwdam: 'jeep', zoutvlakte: 'buggy', kloofbrug: 'auto', ruimte: 'capsule' },
  };
  const matsVan = groep => { const uit = new Set(); groep.traverse(m => { if (m.isMesh) for (const x of [].concat(m.material)) uit.add(x); }); return [...uit]; };

  function bouwDing(b, o, wereld) {
    const soort = o.soort, sm = (o.sStart + o.sEind) / 2, y = hoogteOp(b, sm) ?? 0, hb = hbOp(b, sm);
    const w = o.xMax - o.xMin, len = o.sEind - o.sStart, h = o.hoogte, x = (o.xMin + o.xMax) / 2;
    const groep = new THREE.Group(); groep.position.set(x, y, -sm); baanGroep.add(groep);
    const model = new THREE.Group(); groep.add(model);
    const e = { o, model, groep, x, y, hb, kant: 1, knipper: null, brokken: null, schaduw: null, mats: null, op: null };
    dingLijst.push(e);
    if (soort === 'pion') {
      const oranje = bmat('#ff6a13', ruimte ? { emissive: '#ff6a13', emissiveIntensity: 0.8 } : {}), wit = bmat('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.25 });
      box(model, oranje, 0, 0.04, 0, w, 0.08, len);
      mesh(model, kegel, oranje, 0, h / 2, 0, w * 0.38, h, len * 0.38);
      mesh(model, cilinder, wit, 0, h * 0.45, 0, w * 0.23, h * 0.14, len * 0.23);
      if (ruimte) mesh(model, bol, bmat('#38e8ff', { emissive: '#38e8ff', emissiveIntensity: 2 }), 0, h + 0.05, 0, 0.08, 0.08, 0.08);
    } else if (soort === 'hek') {
      const t = tex(streepTex()); t.repeat.set(Math.max(1, len / 2), 1);
      const plank = bmat('#ffffff', { map: t, ...(ruimte ? { emissive: '#ff8a10', emissiveIntensity: 0.6 } : {}) }), paal = bmat('#d8402f');
      for (const hoog of [0.45, 0.82]) box(model, plank, 0, h * hoog, 0, w * 0.35, h * 0.22, len);
      const vakken = Math.max(1, Math.round(len / 3));
      for (let i = 0; i <= vakken; i++) box(model, paal, 0, h / 2, -len / 2 + i * len / vakken, w * 0.5, h, 0.14);
      e.mats = matsVan(model);
    } else if (o.val) {
      const rots = THEMA[wereld]?.steen ?? '#a89078';
      const brokM = soort === 'krat' ? bmat('#b9803f') : soort === 'meteoor' ? bmat('#4a2a2a', { emissive: '#ff5a1f', emissiveIntensity: 0.7, flatShading: true }) : bmat(rots, { roughness: 1, flatShading: true });
      if (soort === 'krat') {
        box(model, brokM, 0, h / 2, 0, w, h, len);
        const lat = bmat('#7a4f22');
        for (const kant of [-1, 1]) {
          for (const dx of [-0.46, 0.46]) box(model, lat, dx * w, h / 2, kant * (len / 2 + 0.01), 0.08 * w, h, 0.03);
          box(model, lat, 0, h / 2, kant * (len / 2 + 0.01), 0.08 * w, h * 1.25, 0.02).rotation.z = 0.8;
          box(model, lat, 0, h + 0.01, kant * 0.46 * len, w, 0.03, 0.08 * len);
        }
      } else {
        mesh(model, steen, brokM, 0, h / 2, 0, w / 2, h * 0.55, len / 2);
        if (soort === 'meteoor') mesh(model, kegel, bmat('#ffb02e', { emissive: '#ff8a00', emissiveIntensity: 2, transparent: true, opacity: 0.6, depthWrite: false }), 0, h * 1.5, 0, w * 0.35, h * 1.6, len * 0.35);
      }
      e.brokken = new THREE.Group(); e.brokken.visible = false; groep.add(e.brokken);
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9, k = 0.14 + (i % 3) * 0.05;
        mesh(e.brokken, soort === 'krat' ? doos : steen, brokM, Math.cos(a) * w * (0.3 + (i % 2) * 0.45), k * 0.5, Math.sin(a) * len * 0.6, k, k * 0.7, k).rotation.set(a, a * 2, 0);
      }
      // Richel aan de kant waar hij vandaan valt, en een schaduw op de plek waar hij landt.
      e.kant = x > 0 ? 1 : x < 0 ? -1 : (Math.round(sm) % 2 ? -1 : 1);
      if (!ruimte) box(baanGroep, bmat(soort === 'krat' ? '#6d757c' : rots, { roughness: 1 }), e.kant * (hb + 1.5), y + (o.val.h0 - 0.2) / 2, -sm, 0.6, o.val.h0 - 0.2, 0.6);
      const sM = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.4, depthWrite: false }); baanMats.push(sM);
      e.schaduw = plat(sM, x, y + 0.06, -sm, w * 1.15, len * 1.15); e.schaduw.visible = false;
    } else {
      const type = String(o.id).endsWith('graaf') ? (ruimte ? 'robotarm' : 'graaf') : DING_TYPE[soort]?.[wereld] ?? 'auto';
      e.knipper = voertuig(model, type, w, len, h);
      // Eigen materialen per voertuig: na een klap wordt alleen dit voertuig half doorzichtig.
      e.mats = matsVan(model);
      if (soort === 'tegen') {
        model.rotation.y = Math.PI;
        // Zijwegen links waar de tegenliggers vandaan komen en in verdwijnen (één keer per blok).
        if (o.rijden && b.obstakels.find(q => q.soort === 'tegen' && q.rijden?.sVan === o.rijden.sVan) === o) {
          const weg = bmat(THEMA[wereld]?.weg ?? '#6b7682', { roughness: 0.9 });
          for (const s of [o.rijden.sVan, o.rijden.sTot]) box(baanGroep, weg, -(hb + 3), (hoogteOp(b, s) ?? y) - 0.07, -s, 5.4, 0.08, 4.5, false);
        }
      }
      if (soort === 'kapot' && !ruimte && type !== 'graaf') {
        const rookM = bmat('#6a6e73', { transparent: true, opacity: 0.45, depthWrite: false, roughness: 1 });
        for (let i = 0; i < 4; i++) { const p = new THREE.Mesh(bol, rookM); groep.add(p); rookLijst.push({ p, fase: i / 4, y: h * 0.8, z: -len * 0.3 }); }
      }
    }
  }

  function doorzichtig(mats, aan) {
    for (const m of mats) {
      if (!!m.userData.geraakt === aan) continue;
      m.userData.geraakt = aan; m.transparent = aan; m.opacity = aan ? 0.45 : 1; m.needsUpdate = true;
    }
  }

  // Zelfde rit-tijd (rt) en positie() als de sim.
  function beweegDingen(rit, b, rt, nu, weinigEffect) {
    const g = rit.g ?? b.zwaartekracht ?? 9.81;
    for (const e of dingLijst) {
      const o = e.o, r = o.rijden, vs = rit.valStart?.[o.id];
      const p = BANEN_MOD.positie(o, rt, vs == null ? null : vs * DT_BEELD, g);
      const sm = (o.sStart + o.sEind) / 2 + p.ds;
      let x = e.x + p.dx;
      if (r?.herhaal) { // invaren uit en wegrijden in de zijweg
        const begin = Math.max(0, 1 - (r.sVan - sm) / 6), eind = Math.max(0, 1 - (sm - r.sTot) / 3);
        x -= Math.max(begin, eind) * (e.hb + 1.5);
        e.model.rotation.y = Math.PI + eind - begin;
      }
      if (o.val) { // zolang hij hoog is komt hij schuin van de zijkant; onder 2 m staat hij waar de sim hem heeft
        const hoog = Math.max(0, Math.min(1, (p.dy - 2) / Math.max(0.1, o.val.h0 - 2)));
        x += (e.kant * (e.hb + 1.5) - x) * hoog;
        e.schaduw.visible = vs != null; e.schaduw.position.x = e.x + p.dx;
        e.model.rotation.x = p.dy * 0.5;
      }
      e.groep.position.set(x, e.y + p.dy, -sm);

      const raak = !!rit.geraakt?.includes(o.id);
      if (raak && e.op == null) { e.op = nu; if (!weinigEffect) strooi('vonk', 8, x, e.y + 0.6, -sm); }
      if (!raak) e.op = null;
      if (o.soort === 'pion') { // vliegt weg
        const t = raak ? nu - e.op : 0, kant = e.x >= rit.x ? 1 : -1;
        e.model.visible = t < 1.2;
        e.model.position.set(kant * t * 3, Math.max(0, 5 * t - 7 * t * t), -t * 7);
        e.model.rotation.set(-t * 9, 0, -kant * t * 6);
      } else if (e.brokken) { e.model.visible = !raak; e.brokken.visible = raak; }
      else if (e.mats) doorzichtig(e.mats, raak);
      if (e.knipper) {
        const stil = !r || (!r.herhaal && sm >= r.sTot - 0.05);
        e.knipper.emissiveIntensity = (raak || stil) && Math.sin(nu * 8) > 0 ? 2.4 : 0.2;
      }
    }
    for (const q of rookLijst) { const t = (nu * 0.5 + q.fase) % 1; q.p.position.set(Math.sin(t * 6 + q.fase * 9) * 0.15, q.y + t * 1.8, q.z); q.p.scale.setScalar(0.12 + t * 0.35); }
    for (const e of flitsLijst) {
      e.zetStraal(verschuivingVan(e.f, rt));
      const raak = !!rit.geflitst?.includes(e.f.id);
      if (raak && e.op == null) e.op = nu;
      if (!raak) e.op = null;
      const sinds = raak ? nu - e.op : 9;
      e.knal.visible = sinds < 0.4 && !weinigEffect;
      if (e.knal.visible) { e.knal.scale.setScalar(0.4 + sinds * 7); e.knal.material.opacity = 1 - sinds / 0.4; }
      e.veld.opacity = sinds < 0.4 && !weinigEffect ? 0.9 : 0.42;
    }
  }

  return {
    // opties = instellingen (mindereBeweging, reset); extra = { spanning 0..1 } voor de katapult. Beide mogen ontbreken.
    toon(rit, b, opties = {}, extra = {}) {
      opties = opties || {}; extra = extra || {};
      if (huidigeBaan !== b) bouw(b);
      const eerste0 = eerste;
      const nu = performance.now() / 1000, dt = Math.min(0.1, Math.max(0, nu - vorigeTijd)); vorigeTijd = nu;
      // Zuinige stand op trage toestellen: 3 s onder ~30 beelden per seconde → zonder schaduwen en op lagere resolutie.
      if (renderer.shadowMap.enabled) { traag = dt > 0.034 ? traag + dt : Math.max(0, traag - dt); if (traag > 3) { renderer.shadowMap.enabled = false; afmeting = 'zuinig'; } }
      const rustig = !!(opties.minderCamerabeweging || opties.mindereBeweging);
      const weinigEffect = !!(opties.minderDeeltjes || opties.mindereBeweging);
      const maat = `${canvas.clientWidth}/${canvas.clientHeight}/${window.devicePixelRatio}`;
      if (maat !== afmeting && afmeting !== 'zuinig!') {
        const zuinig = afmeting === 'zuinig';
        afmeting = zuinig ? 'zuinig!' : maat;
        renderer.setPixelRatio(zuinig ? 1 : Math.min(window.devicePixelRatio || 1, licht ? 1.5 : 2));
        renderer.setSize(canvas.clientWidth || 360, canvas.clientHeight || 800, false);
        camera.aspect = (canvas.clientWidth || 360) / (canvas.clientHeight || 800); camera.updateProjectionMatrix();
      }
      kiesAuto(extra.autoId ?? opties.autoId ?? rit.autoId ?? wagens.id);
      // Alleen weergave: een zijwaartse sprong (trechter bij een smal stuk) wordt zacht ingehaald i.p.v. direct.
      if (eerste || opties.reset) vx = rit.x; else if (Math.abs(rit.x - vx) > 0.25) vx += (rit.x - vx) * (1 - Math.exp(-dt / 0.06)); else vx = rit.x;
      if (eerste) { vorigeS = rit.s; vorigeX = vx; }
      const ds = rit.s - vorigeS, dx = vx - vorigeX; vorigeS = rit.s; vorigeX = vx;

      // Wagen: positie, draaiende wielen, neus mee met helling of vlucht, lichte rol bij sturen.
      auto.position.set(vx, rit.y, -rit.s);
      wielHoek -= ds / 0.3;
      wagens.beweeg(wielHoek, nu, rit.v);
      const grond = hoogteOp(b, rit.s);
      const hVoor = hoogteOp(b, rit.s + 1), hAchter = hoogteOp(b, rit.s - 1);
      const doelNeig = rit.lucht ? Math.atan2(rit.vy || 0, Math.max(1, rit.v)) * 0.8
        : (hVoor != null && hAchter != null ? Math.atan2(hVoor - hAchter, 2) : 0);
      neig += (doelNeig - neig) * (1 - Math.exp(-dt / 0.08));
      const doelRol = dt > 0 ? Math.max(-0.1, Math.min(0.1, -dx / dt * 0.025)) : 0;
      rol += (doelRol - rol) * (1 - Math.exp(-dt / 0.12));
      // Rit-tijd, zelfde als de sim (tick × DT); vóór de lancering t = 0.
      const rt = (rit.tick || 0) * DT_BEELD;
      // Olie: de wagen slingert drie keer heen en weer zolang rit.slip duurt.
      let slinger = 0;
      if (rit.slip && rt < rit.slip.tot) {
        if (slipStart?.tot !== rit.slip.tot) slipStart = { t: rt, tot: rit.slip.tot };
        slinger = 0.35 * Math.sin((rt - slipStart.t) / Math.max(0.1, rit.slip.tot - slipStart.t) * Math.PI * 6);
      } else slipStart = null;
      // Kuil: 0,3 s stuiteren en de camera schudt.
      const kuilen = (rit.vlekkenGehad ?? []).filter(id => b.vlekken?.some(v => v.id === id && v.soort === 'kuil')).length;
      if (kuilen > vorigeKuilen) hobbel = nu;
      vorigeKuilen = kuilen;
      if (nu - hobbel < 0.3) auto.position.y += 0.15 * Math.abs(Math.sin((nu - hobbel) / 0.3 * Math.PI * 2));
      kantel.rotation.set(neig, -dx * 0.6 + slinger, rol);
      // Val in de ruimte: de rit is voorbij, de wagen zweeft draaiend weg en wordt kleiner.
      const zweeft = ruimte && rit.fase === 'klaar' && rit.oorzaak === 'val';
      if (zweeft) {
        valStart ??= nu; const t = nu - valStart;
        auto.position.set(vx + t * 0.9, Math.max(-3, rit.y) + t * 1.2, -rit.s - t * 3);
        kantel.rotation.set(t * 0.7, t * 0.5, t * 0.9);
        auto.scale.setScalar(Math.max(0.1, 1 - t * 0.22));
      } else { valStart = null; auto.scale.setScalar(1); }

      // Contactschaduw onder de wagen (de zon geeft de echte schaduw); boven de kloof op de bodem.
      const yS = zweeft ? null : grond ?? (!ruimte && rit.y > -28 ? -29.4 : null);
      schaduw.visible = yS != null && !b.gaten?.some(q => rit.y < yS - 0.05 && rit.s > q.sStart - 1 && rit.s < q.sEind + 1);
      if (yS != null) {
        const afstand = Math.max(0, rit.y - yS), k = 1 + afstand * 0.05;
        schaduw.position.set(vx, yS + 0.025, -rit.s); schaduw.scale.set(0.75 * k, 1.2 * k, 1);
        schaduwMat.opacity = 0.32 / (1 + afstand * 0.3);
      }

      // Camera: vaste horizon, volgt met tijdgebaseerde demping (0,18 s).
      gewenst.set(rustig ? 0 : vx * 0.55, Math.max(-3, rit.y) + 4.2, -rit.s + 8.2);
      camera.position.lerp(gewenst, eerste || opties.reset ? 1 : 1 - Math.exp(-dt / 0.18));
      camera.lookAt(camera.position.x, camera.position.y - 3.3, camera.position.z - 13);
      const schok = Math.max(0, 1 - Math.min(nu - hobbel, nu - vorigeKlap) / 0.3);
      if (schok && !rustig) { camera.position.x += (Math.random() - 0.5) * 0.2 * schok; camera.position.y += (Math.random() - 0.5) * 0.2 * schok; }
      eerste = false;
      const koepel = baanGroep.getObjectByName('koepel'); if (koepel) koepel.position.copy(camera.position);
      zon.position.set(auto.position.x - 10, auto.position.y + 22, auto.position.z + 6);
      zon.target.position.set(auto.position.x, auto.position.y, auto.position.z - 4);

      stof.visible = !weinigEffect && rit.v > 2 && !rit.lucht && grond != null;
      if (stof.visible) stof.children.forEach((p, i) => {
        const t = (nu * 1.6 + i / stof.children.length) % 1, kant = i % 2 ? 1 : -1;
        p.position.set(vx + kant * (0.6 + t * 0.5) + Math.sin(i * 17) * 0.1, (grond ?? rit.y) + 0.15 + t * 0.45, -rit.s + 1.0 + t * 2.6);
        p.scale.setScalar((0.03 + t * 0.09) * Math.min(1, rit.v / 18));
      });

      // Hindernissen en bewegende versperringen.
      beweegDingen(rit, b, rt, nu, weinigEffect);
      for (const e of beweegLijst) e.groep.position.x = verschuivingVan(e.o, rt);
      if (!rustig) for (const t of boostTexs) t.offset.y = (t.offset.y - dt * 1.3) % 1;
      // Munten: draaien en dobberen; gepakte munten verdwijnen met een gouden sprankel.
      const gepakt = rit.gepakt;
      for (const m of muntLijst) {
        const weg = !!gepakt && gepakt.includes(m.id);
        if (weg && m.groep.visible && !eerste0 && !weinigEffect) strooi('glans', 6, m.groep.position.x, m.groep.position.y, m.groep.position.z);
        m.groep.visible = !weg;
        if (!weg) { m.groep.rotation.y = nu * 3 + m.fase; m.groep.position.y = m.y + (rustig ? 0 : Math.sin(nu * 2.4 + m.fase) * 0.06); }
      }

      // Katapult-elastiek: van elke paal naar een punt achter de wagen, verder naar achteren bij meer spanning.
      if (katapult) {
        const sp = Math.min(1, Math.max(0, +(extra.spanning ?? opties.spanning) || 0));
        const midden = tijdelijk.set(0, katapult.ankerL.y - 0.1, katapult.ankerL.z + 0.8 + sp * 1.6);
        for (const [m, a] of [[katapult.links, katapult.ankerL], [katapult.rechts, katapult.ankerR]]) {
          richting.subVectors(midden, a); const len = richting.length();
          m.position.copy(a).addScaledVector(richting, 0.5);
          m.scale.set(0.035, len, 0.035);
          m.quaternion.setFromUnitVectors(omhoog, richting.normalize());
        }
      }

      // Vonken bij elke nieuwe botsing; confetti zodra de finish gehaald is.
      const botsingen = rit.botsingen || 0;
      if (botsingen > vorigeBotsingen) vorigeKlap = nu;
      if (botsingen > vorigeBotsingen && !weinigEffect) strooi('vonk', 10, rit.x, rit.y + 0.4, -rit.s - 1);
      vorigeBotsingen = botsingen;
      if (rit.finish && !vorigeFinish && !weinigEffect) strooi('confetti', 48, rit.x, rit.y + 2.5, -rit.s - 3);
      vorigeFinish = !!rit.finish;
      beweegDeeltjes(dt);
      renderer.render(scene, camera);
    },
    kiesAuto,
    zetPimp: wagens.zetPimp,
    verwijder() { wisBaan(); wagens.wis(); pmrem.dispose(); geoms.forEach(g => g.dispose()); mats.forEach(m => m.dispose()); renderer.dispose(); },
  };
}
