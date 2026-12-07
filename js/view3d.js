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

  // ── Meetwagen: eigen ontwerp, compacte elektrische meetwagen met meetwiel, dakbalk en zwaailicht ──
  const auto = new THREE.Group(); scene.add(auto);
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
  const wielen = [];
  for (const x of [-0.6, 0.6]) for (const z of [-0.68, 0.68]) {
    const w = new THREE.Group(); w.position.set(x, 0.31, z);
    const t = new THREE.Mesh(bandGeo, band); t.castShadow = true;
    const v = new THREE.Mesh(velgGeo, velg), n = new THREE.Mesh(naafGeo, accent);
    w.add(t, v, n);
    for (let i = 0; i < 3; i++) { const sp = new THREE.Mesh(spaakGeo, accent); sp.rotation.x = i * Math.PI / 3; w.add(sp); }
    bolGroep.add(w); wielen.push(w);
  }

  // ── Vier andere auto's (eigen vorm en kleur); allemaal in kantel, alleen de gekozen is zichtbaar ──
  const modellen = { bolletje: { groep: bolGroep, wielen } };
  function wiel(groep, x, z, k = 1, breed = 1) {
    const w = new THREE.Group(); w.position.set(x, 0.31 * k, z); w.scale.set(breed, k, k);
    const t = new THREE.Mesh(bandGeo, band); t.castShadow = true;
    const v = new THREE.Mesh(velgGeo, velg), n = new THREE.Mesh(naafGeo, accent);
    w.add(t, v, n);
    for (let i = 0; i < 3; i++) { const sp = new THREE.Mesh(spaakGeo, accent); sp.rotation.x = i * Math.PI / 3; w.add(sp); }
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
    return { groep, wielen: wl };
  }
  for (const id of Object.keys(AUTO_LOOK)) if (id !== 'bolletje') modellen[id] = maakModel(id);
  let autoId = 'bolletje';
  /** Kies welke auto er te zien is (onbekend id = bolletje). Ook via toon(rit, b, opties, { autoId }) of rit.autoId; ook als wereld.kiesAuto(id). */
  function kiesAuto(id) {
    if (!modellen[id]) id = 'bolletje';
    if (id === autoId && modellen[id].groep.visible) return;
    autoId = id;
    for (const [k, m] of Object.entries(modellen)) m.groep.visible = k === id;
  }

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
      dek.receiveShadow = true; dek.castShadow = true; baanGroep.add(dek);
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
      kiesAuto(extra.autoId ?? opties.autoId ?? rit.autoId ?? autoId);
      // Alleen weergave: een zijwaartse sprong (trechter bij een smal stuk) wordt zacht ingehaald i.p.v. direct.
      if (eerste || opties.reset) vx = rit.x; else if (Math.abs(rit.x - vx) > 0.25) vx += (rit.x - vx) * (1 - Math.exp(-dt / 0.06)); else vx = rit.x;
      if (eerste) { vorigeS = rit.s; vorigeX = vx; }
      const ds = rit.s - vorigeS, dx = vx - vorigeX; vorigeS = rit.s; vorigeX = vx;

      // Wagen: positie, draaiende wielen, neus mee met helling of vlucht, lichte rol bij sturen.
      auto.position.set(vx, rit.y, -rit.s);
      wielHoek -= ds / 0.3;
      for (const w of modellen[autoId].wielen) w.rotation.x = wielHoek;
      meetwiel.rotation.x = wielHoek * 2.2;
      const grond = hoogteOp(b, rit.s);
      const hVoor = hoogteOp(b, rit.s + 1), hAchter = hoogteOp(b, rit.s - 1);
      const doelNeig = rit.lucht ? Math.atan2(rit.vy || 0, Math.max(1, rit.v)) * 0.8
        : (hVoor != null && hAchter != null ? Math.atan2(hVoor - hAchter, 2) : 0);
      neig += (doelNeig - neig) * (1 - Math.exp(-dt / 0.08));
      const doelRol = dt > 0 ? Math.max(-0.1, Math.min(0.1, -dx / dt * 0.025)) : 0;
      rol += (doelRol - rol) * (1 - Math.exp(-dt / 0.12));
      kantel.rotation.set(neig, -dx * 0.6, rol);
      // Val in de ruimte: de rit is voorbij, de wagen zweeft draaiend weg en wordt kleiner.
      const zweeft = ruimte && rit.fase === 'klaar' && rit.oorzaak === 'val';
      if (zweeft) {
        valStart ??= nu; const t = nu - valStart;
        auto.position.set(vx + t * 0.9, Math.max(-3, rit.y) + t * 1.2, -rit.s - t * 3);
        kantel.rotation.set(t * 0.7, t * 0.5, t * 0.9);
        auto.scale.setScalar(Math.max(0.1, 1 - t * 0.22));
      } else { valStart = null; auto.scale.setScalar(1); }
      zwaailicht.material.emissiveIntensity = rit.v > 0.5 ? 0.6 + 2.2 * Math.max(0, Math.sin(nu * 11)) : 0.6;

      // Contactschaduw onder de wagen (de zon geeft de echte schaduw); boven de kloof op de bodem.
      const yS = zweeft ? null : grond ?? (!ruimte && rit.y > -28 ? -29.4 : null);
      schaduw.visible = yS != null;
      if (yS != null) {
        const afstand = Math.max(0, rit.y - yS), k = 1 + afstand * 0.05;
        schaduw.position.set(vx, yS + 0.025, -rit.s); schaduw.scale.set(0.75 * k, 1.2 * k, 1);
        schaduwMat.opacity = 0.32 / (1 + afstand * 0.3);
      }

      // Camera: vaste horizon, volgt met tijdgebaseerde demping (0,18 s).
      gewenst.set(rustig ? 0 : vx * 0.55, Math.max(-3, rit.y) + 4.2, -rit.s + 8.2);
      camera.position.lerp(gewenst, eerste || opties.reset ? 1 : 1 - Math.exp(-dt / 0.18));
      camera.lookAt(camera.position.x, camera.position.y - 3.3, camera.position.z - 13);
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

      // Bewegende versperringen: zelfde rit-tijd als de sim (tick × DT); vóór de lancering t = 0.
      const rt = (rit.tick || 0) * DT_BEELD;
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
      if (botsingen > vorigeBotsingen && !weinigEffect) strooi('vonk', 10, rit.x, rit.y + 0.4, -rit.s - 1);
      vorigeBotsingen = botsingen;
      if (rit.finish && !vorigeFinish && !weinigEffect) strooi('confetti', 48, rit.x, rit.y + 2.5, -rit.s - 3);
      vorigeFinish = !!rit.finish;
      beweegDeeltjes(dt);
      renderer.render(scene, camera);
    },
    kiesAuto,
    verwijder() { wisBaan(); pmrem.dispose(); geoms.forEach(g => g.dispose()); mats.forEach(m => m.dispose()); renderer.dispose(); },
  };
}
