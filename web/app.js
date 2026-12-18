/* Clé agent: demandée une fois si le serveur répond 401 */
const _fetch = window.fetch.bind(window);
window.fetch = async (u, o = {}) => {
  const own = String(u).startsWith('/api');                       // la clé ne part que vers notre serveur, jamais vers les tuiles de la carte
  const hdr = (k) => ({ ...o, headers: { ...(o.headers || {}), 'X-API-Key': k } });
  const k0 = own && sessionStorage.getItem('kk'); if (k0) o = hdr(k0);
  let r = await _fetch(u, o);
  if (r.status === 401 && own) { const k = prompt('Clé agent'); if (k) { sessionStorage.setItem('kk', k); r = await _fetch(u, hdr(k)); } }
  return r;
};
'use strict';
const $ = (s) => document.querySelector(s);
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const COLORS = { critique: '#ff4d5e', a_collecter: '#ff8a3d', a_surveiller: '#f5c542', normal: '#4ade9a', hors_ligne: '#8a97a8', inconnu: '#5b6877' };
const ORDER = ['critique', 'a_collecter', 'a_surveiller', 'normal', 'hors_ligne', 'inconnu'];
const PALETTE = ['#5ce1ff', '#ff6bd6', '#ffd166', '#7cf29a', '#b79bff', '#ff9a6b'];
const EMPTY = { type: 'FeatureCollection', features: [] };
const fmt = (n, d = 1) => Number(n).toLocaleString(LANG === 'en' ? 'en-US' : 'fr-FR', { maximumFractionDigits: d });
const state = { bins: [], depots: [], fleet: [], hist: {}, selected: null, seq: 0, eseq: null, orbit: true, ready: false, routeOn: false,
  trucks: 3, notif: false, heat: false };
const pins = new Map(), grounds = new Map(), rows = new Map();
let routeMarkers = [], routeRaf = 0, orbiting = false, idleTimer = 0, depotMarkers = [], deferredInstall = null;
const stLabel = (k) => t(`st_${k}`);

/* ---------- Carte: imagerie satellite + étiquettes ---------- */
const nameExpr = ['coalesce', ['get', 'name:latin'], ['get', 'name']];
const halo = { 'text-halo-color': 'rgba(0,0,0,.8)', 'text-halo-width': 1.5, 'text-halo-blur': 0.5 };
const LABELS = ['lbl-water', 'lbl-road', 'lbl-place', 'lbl-poi'];
const STYLE = {
  version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    sat: { type: 'raster', tileSize: 256, maxzoom: 18, tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], attribution: 'Imagerie &copy; Esri, Maxar, Earthstar Geographics' },
    omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> &copy; OpenMapTiles, données <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' },
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#070d12' } },
    { id: 'sat', type: 'raster', source: 'sat', paint: { 'raster-fade-duration': 700, 'raster-contrast': 0.1, 'raster-saturation': 0.08, 'raster-brightness-max': 0.86 } },
    { id: 'lbl-water', type: 'symbol', source: 'omt', 'source-layer': 'water_name', layout: { 'text-field': nameExpr, 'text-font': ['Noto Sans Italic'], 'text-size': 13 }, paint: { 'text-color': '#b5e4fa', ...halo } },
    { id: 'lbl-road', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 13,
      layout: { 'symbol-placement': 'line', 'text-field': nameExpr, 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10, 18, 14], 'text-letter-spacing': 0.04 }, paint: { 'text-color': '#ffffff', ...halo } },
    { id: 'lbl-place', type: 'symbol', source: 'omt', 'source-layer': 'place', filter: ['match', ['get', 'class'], ['city', 'town', 'suburb', 'village', 'neighbourhood', 'quarter'], true, false],
      layout: { 'text-field': nameExpr, 'text-font': ['Noto Sans Bold'], 'text-size': ['match', ['get', 'class'], 'city', 21, 'town', 17, 'suburb', 15, 12.5] }, paint: { 'text-color': '#ffffff', ...halo } },
    { id: 'lbl-poi', type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom: 15.5, filter: ['<=', ['get', 'rank'], 25],
      layout: { 'text-field': nameExpr, 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, 0.4] }, paint: { 'text-color': '#ffe9b0', ...halo } },
  ],
};
const map = new maplibregl.Map({ container: 'map', style: STYLE, center: [1.2, 4.4], zoom: 4.6, maxPitch: 65, maxZoom: 19.5, attributionControl: false, fadeDuration: 300 });
map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');

map.on('load', () => {
  ['route', 'trail', 'heat'].forEach((id) => map.addSource(id, { type: 'geojson', data: EMPTY }));
  map.addLayer({ id: 'heat', type: 'heatmap', source: 'heat', paint: {
    'heatmap-weight': ['get', 'w'], 'heatmap-intensity': 1.3, 'heatmap-opacity': 0,
    'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 9, 38, 13, 90, 16, 160],
    'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(92,225,255,0)', 0.2, 'rgba(92,225,255,.55)', 0.5, 'rgba(245,197,66,.75)', 0.8, 'rgba(255,138,61,.88)', 1, 'rgba(255,77,94,.95)'] } });
  const cap = { 'line-cap': 'round', 'line-join': 'round' };
  map.addLayer({ id: 'route-glow', type: 'line', source: 'route', layout: cap, paint: { 'line-color': ['get', 'color'], 'line-width': 18, 'line-blur': 9, 'line-opacity': 0.45 } });
  map.addLayer({ id: 'route-line', type: 'line', source: 'route', layout: cap, paint: { 'line-color': ['get', 'color'], 'line-width': 4 } });
  map.addLayer({ id: 'route-flow', type: 'line', source: 'route', layout: { 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 2, 'line-dasharray': [0, 4, 3], 'line-opacity': 0.9 } });
  map.addLayer({ id: 'trail', type: 'line', source: 'trail', layout: cap, paint: { 'line-color': ['get', 'color'], 'line-width': 7, 'line-blur': 3, 'line-opacity': 0.9 } });
  Trucks.init();
});
map.on('click', () => select(null));
map.on('move', () => { if (state.mouse) return; const c = map.getCenter(); $('#c-lat').textContent = c.lat.toFixed(5); $('#c-lon').textContent = c.lng.toFixed(5); });
map.on('mousemove', (e) => { state.mouse = true; $('#c-lat').textContent = e.lngLat.lat.toFixed(5); $('#c-lon').textContent = e.lngLat.lng.toFixed(5); });
map.on('move', () => { $('#c-z').textContent = map.getZoom().toFixed(1); $('#c-p').textContent = `${Math.round(map.getPitch())}°`; $('#c-b').textContent = `${Math.round((map.getBearing() + 360) % 360)}°`; });
map.on('movestart', (e) => { if (e.originalEvent) stopOrbit(); });
map.on('moveend', () => { if (orbiting) orbitStep(); });

/* ---------- Camions 3D (couche Three.js) avec repli sur marqueurs ---------- */
function buildTruck() {
  const g = new THREE.Group();
  const M = (c) => new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide });
  const box = (w, h, d, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(c)); m.position.set(x, y, z); g.add(m); return m; };
  box(2.5, 0.5, 7.6, 0x1b2128, 0, 0.7, 0);
  box(2.4, 2.1, 2.0, 0xf3f5f7, 0, 2.0, 2.8);
  box(2.42, 0.75, 1.1, 0x23384a, 0, 2.6, 3.2);
  g.userData.body = box(2.7, 2.7, 5.0, 0x5ce1ff, 0, 2.35, -1.4);
  box(2.72, 0.3, 5.02, 0xffffff, 0, 3.3, -1.4);
  for (const z of [2.7, -0.8, -3.1]) for (const x of [-1.3, 1.3]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.45, 14), M(0x0c0f12));
    w.rotation.z = Math.PI / 2; w.position.set(x, 0.62, z); g.add(w);
  }
  for (const x of [-0.8, 0.8]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.1), new THREE.MeshBasicMaterial({ color: 0xfff2b0 })); l.position.set(x, 1.4, 3.82); g.add(l); }
  return g;
}
const Trucks = {
  list: [], layerOn: false, dom: [],
  init() {
    if (!window.THREE || !maplibregl.MercatorCoordinate) return;
    try {
      map.addLayer({
        id: 'trucks3d', type: 'custom', renderingMode: '3d',
        onAdd(m, gl) {
          this.camera = new THREE.Camera(); this.scene = new THREE.Scene(); this.pool = [];
          const d = new THREE.DirectionalLight(0xffffff, 0.95); d.position.set(60, 120, 80).normalize();
          this.scene.add(d); this.scene.add(new THREE.AmbientLight(0xffffff, 0.7));
          this.renderer = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl, antialias: true });
          this.renderer.autoClear = false;
        },
        render(gl, matrix) {
          const list = Trucks.list; if (!list.length) return;
          try {
            const zoom = map.getZoom(), m = new THREE.Matrix4().fromArray(matrix);
            while (this.pool.length < list.length) { const g = buildTruck(); g.visible = false; this.scene.add(g); this.pool.push(g); }
            this.renderer.resetState();
            list.forEach((tk, i) => {
              this.pool.forEach((g, j) => { g.visible = j === i; });
              const body = this.pool[i].userData.body;
              if (body.userData.c !== tk.color) { body.material.color.set(tk.color); body.userData.c = tk.color; }
              const mc = maplibregl.MercatorCoordinate.fromLngLat([tk.lng, tk.lat], 0), s = mc.meterInMercatorCoordinateUnits();
              const mpp = 156543.03392 * Math.cos((tk.lat * Math.PI) / 180) / Math.pow(2, zoom);
              const k = Math.max(1, Math.min(90, (26 * mpp) / 7.6));
              const L = new THREE.Matrix4().makeTranslation(mc.x, mc.y, mc.z).scale(new THREE.Vector3(s * k, -s * k, s * k))
                .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)).multiply(new THREE.Matrix4().makeRotationY(Math.PI - tk.heading));
              this.camera.projectionMatrix = m.clone().multiply(L);
              this.renderer.render(this.scene, this.camera);
            });
            map.triggerRepaint();
          } catch (e) { Trucks.fail(); }
        },
      });
      this.layerOn = true;
    } catch (e) { this.layerOn = false; }
  },
  fail() { this.layerOn = false; try { map.removeLayer('trucks3d'); } catch (e) { /* déjà retirée */ } this.set(this.list); },
  set(list) {
    this.list = list;
    if (this.layerOn) { map.triggerRepaint(); return; }
    while (this.dom.length < list.length) {
      const el = document.createElement('div'); el.className = 'truck';
      this.dom.push(new maplibregl.Marker({ element: el }).setLngLat([0, 0]).addTo(map));
    }
    this.dom.forEach((mk, i) => { if (list[i]) { mk.setLngLat([list[i].lng, list[i].lat]); mk.getElement().style.background = list[i].color; mk.getElement().style.display = ''; } else mk.getElement().style.display = 'none'; });
  },
  clear() { this.list = []; this.dom.forEach((m) => m.remove()); this.dom = []; map.triggerRepaint(); },
};

/* ---------- Compteur à rouleaux ---------- */
const DIGITS = [...'0123456789'].map((n) => `<b>${n}</b>`).join('');
function odo(el, v, suffix = '') {
  if (v == null || Number.isNaN(v)) { el.textContent = '–'; el._n = -1; return; }
  const ds = String(Math.round(Math.max(0, v))).split('');
  if (el._n !== ds.length || el._s !== suffix) {
    el.innerHTML = ds.map(() => `<span class="d"><i>${DIGITS}</i></span>`).join('') + (suffix ? `<span class="u">${suffix}</span>` : '');
    el._n = ds.length; el._s = suffix;
    el.querySelectorAll('.d i').forEach((i) => { i.style.transform = 'translateY(0)'; });
    void el.offsetWidth;
  }
  el.querySelectorAll('.d i').forEach((i, k) => { i.style.transform = `translateY(${-ds[k] * 10}%)`; });
}

const km = (n) => `${fmt(n)} km`;
const etaTxt = (h) => (h < 1 ? t('full_in_lt1') : t('full_in', { h: Math.round(h) }));
const ago = (s) => (s == null ? '–' : s < 60 ? t('ago_s', { n: s }) : t('ago_m', { n: Math.round(s / 60) }));
function sub(b) {
  if (b.fill_pct == null) return t('no_meas');
  if (b.status === 'hors_ligne') return t('offline_ago', { ago: ago(b.age_s) });
  if (b.eta_h != null && b.fill_pct < 100) return etaTxt(b.eta_h);
  return t('l_of', { l: b.liters, v: b.volume_l });
}
function sparkD(pts) {
  if (!pts || pts.length < 2) return '';
  const t0 = pts[0][0], t1 = pts[pts.length - 1][0];
  return pts.map(([tt, v], i) => `${i ? 'L' : 'M'}${(((tt - t0) / (t1 - t0 || 1)) * 64).toFixed(1)},${(18 - (v / 100) * 18).toFixed(1)}`).join('');
}

/* ---------- Rejeu temporel ---------- */
const replay = { on: false, T: 0, tmin: 0, tmax: 0, series: null, play: false, raf: 0 };
const statusFor = (f) => (f >= 90 ? 'critique' : f >= 75 ? 'a_collecter' : f >= 50 ? 'a_surveiller' : 'normal');
function fillAt(pts, T) {
  if (!pts || !pts.length) return null;
  if (T <= pts[0][0]) return pts[0][1];
  if (T >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
  let lo = 0, hi = pts.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (pts[mid][0] <= T) lo = mid; else hi = mid; }
  const k = (T - pts[lo][0]) / (pts[hi][0] - pts[lo][0] || 1);
  return pts[lo][1] + (pts[hi][1] - pts[lo][1]) * k;
}
const shown = () => (replay.on ? state.bins.map((b) => {
  const f = fillAt(replay.series[b.id], replay.T);
  return { ...b, fill_pct: f == null ? null : Math.round(f * 10) / 10, liters: f == null ? null : Math.round((b.volume_l * f) / 100),
    status: f == null ? 'inconnu' : statusFor(f), eta_h: null, age_s: 0, anomalies: [], reports: 0, model: null };
}) : state.bins);
async function loadReplay() {
  replay.series = await fetch('/api/histories?limit=300').then((r) => r.json());
  let lo = Infinity, hi = -Infinity;
  Object.values(replay.series).forEach((s) => { if (s.length) { lo = Math.min(lo, s[0][0]); hi = Math.max(hi, s[s.length - 1][0]); } });
  replay.tmax = hi; replay.tmin = Math.max(lo, hi - 86400);
}
async function setReplay(v) {
  if (!replay.series) await loadReplay();
  if (!isFinite(replay.tmax) || replay.tmax <= replay.tmin) return;
  replay.on = v < 1000;
  replay.T = replay.tmin + (v / 1000) * (replay.tmax - replay.tmin);
  $('#replay').classList.toggle('on', replay.on);
  const h = (replay.tmax - replay.T) / 3600;
  $('#rp-live').hidden = !replay.on; $('#rp-t').textContent = replay.on ? `${new Date(replay.T * 1000).toISOString().slice(11, 16)} (−${fmt(h)} h)` : (LANG === 'fr' ? 'Direct' : 'Live');
  pollMeta(); renderAll();
}
function stopReplayPlay() { replay.play = false; cancelAnimationFrame(replay.raf); }
$('#rp').addEventListener('input', (e) => { stopReplayPlay(); setReplay(+e.target.value); });
$('#rp-live').addEventListener('click', () => { stopReplayPlay(); $('#rp').value = 1000; setReplay(1000); });
$('#rp-play').addEventListener('click', async () => {
  if (replay.play) { stopReplayPlay(); return; }
  if (!replay.series) await loadReplay();
  let v = +$('#rp').value; if (v >= 1000) v = 0;
  replay.play = true; let last = performance.now();
  const step = (now) => {
    v += (now - last) * 0.04; last = now;
    if (v >= 1000) { $('#rp').value = 1000; setReplay(1000); replay.play = false; return; }
    $('#rp').value = v; setReplay(v);
    if (replay.play) replay.raf = requestAnimationFrame(step);
  };
  replay.raf = requestAnimationFrame(step);
});

/* ---------- Marqueurs, liste, synthèse ---------- */
function syncMarkers() {
  for (const b of shown()) {
    let pin = pins.get(b.id), ground = grounds.get(b.id);
    if (!pin) {
      const g = document.createElement('div'); g.innerHTML = '<div class="ground"><i></i><i></i><i></i></div>';
      ground = new maplibregl.Marker({ element: g, pitchAlignment: 'map', rotationAlignment: 'map' }).setLngLat([b.lon, b.lat]).addTo(map);
      ground.node = g.firstChild; grounds.set(b.id, ground);
      const el = document.createElement('div');
      el.innerHTML = '<div class="pin"><i class="beam"></i><div class="jar"><i class="lvl"></i></div><b class="pct"></b><em class="flag">!</em><span class="name"></span></div>';
      el.addEventListener('click', (e) => { e.stopPropagation(); select(b.id); });
      pin = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([b.lon, b.lat]).addTo(map);
      pin.node = el.firstChild; pin.node.querySelector('.name').textContent = b.name; pins.set(b.id, pin);
    }
    const sel = b.id === state.selected ? ' sel' : '';
    pin.node.className = `pin s-${b.status}${sel}${b.reports > 0 ? ' rep' : ''}`;
    ground.node.className = `ground s-${b.status}${sel}`;
    pin.node.querySelector('.lvl').style.height = `${b.fill_pct ?? 0}%`;
    pin.node.querySelector('.pct').textContent = b.fill_pct == null ? '–' : Math.round(b.fill_pct);
  }
}
function syncList() {
  const ul = $('#list'), view = shown();
  const sorted = [...view].sort((a, c) => (c.fill_pct ?? -1) - (a.fill_pct ?? -1));
  const before = new Map([...rows].map(([id, li]) => [id, li.getBoundingClientRect().top]));
  sorted.forEach((b) => {
    let li = rows.get(b.id);
    if (!li) {
      li = document.createElement('li');
      li.innerHTML = '<span class="n"></span><span class="p"></span><span class="m"></span><svg class="spk" viewBox="0 0 64 18"><path/></svg><span class="b"><i></i></span>';
      li.addEventListener('click', () => select(b.id)); rows.set(b.id, li);
    }
    const [n, p, m, spk, bar] = li.children;
    n.textContent = b.name + (b.anomalies && b.anomalies.length ? '  ⚠' : '');
    p.textContent = b.fill_pct == null ? '–' : `${Math.round(b.fill_pct)} %`;
    m.textContent = sub(b);
    li.style.setProperty('--c', COLORS[b.status]);
    spk.firstChild.setAttribute('d', sparkD(state.hist[b.id]));
    bar.firstChild.style.width = `${b.fill_pct ?? 0}%`; bar.firstChild.style.background = COLORS[b.status];
    li.classList.toggle('sel', b.id === state.selected);
  });
  sorted.forEach((b) => ul.appendChild(rows.get(b.id)));
  if (REDUCE) return;
  sorted.forEach((b, k) => {
    const li = rows.get(b.id), from = before.get(b.id);
    if (from == null) { li.animate([{ opacity: 0, transform: 'translateX(-18px)' }, { opacity: 1, transform: 'none' }], { duration: 800, delay: k * 55, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }); return; }
    const d = from - li.getBoundingClientRect().top;
    if (Math.abs(d) > 1) li.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 700, easing: 'cubic-bezier(.16,1,.3,1)' });
  });
}
function syncOverview() {
  const bins = shown(), known = bins.filter((b) => b.fill_pct != null);
  odo($('#k-collect'), bins.filter((b) => ['critique', 'a_collecter'].includes(b.status)).length);
  odo($('#k-avg'), known.length ? known.reduce((a, b) => a + b.fill_pct, 0) / known.length : null, known.length ? '%' : '');
  odo($('#k-live'), bins.filter((b) => b.fill_pct != null && b.status !== 'hors_ligne').length);
  $('#k-tot').textContent = bins.length;
  const counts = {}; bins.forEach((b) => { counts[b.status] = (counts[b.status] || 0) + 1; });
  const dist = $('#dist');
  if (!dist.children.length) ORDER.forEach((k) => { const i = document.createElement('i'); i.dataset.k = k; i.style.background = COLORS[k]; i.style.flexGrow = 0; dist.appendChild(i); });
  [...dist.children].forEach((i) => { i.style.flexGrow = counts[i.dataset.k] || 0; });
  const sig = ORDER.map((k) => counts[k] || 0).join() + LANG;
  if ($('#legend')._sig !== sig) {
    $('#legend')._sig = sig;
    $('#legend').innerHTML = ORDER.filter((k) => counts[k]).map((k, i) => `<li style="animation-delay:${i * 60}ms"><b style="background:${COLORS[k]}"></b>${counts[k]} ${stLabel(k).toLowerCase()}</li>`).join('');
  }
}
function renderAll() {
  syncMarkers(); syncList(); syncOverview();
  const cur = shown().find((b) => b.id === state.selected); if (cur) fillInspector(cur);
}

/* ---------- Inspecteur ---------- */
function select(id) {
  state.selected = id; stopOrbit();
  const insp = $('#insp');
  if (!id) { insp.hidden = true; renderAll(); return; }
  const b = shown().find((x) => x.id === id);
  const wasHidden = insp.hidden; insp.hidden = false;
  if (wasHidden) { insp.style.animation = 'none'; void insp.offsetWidth; insp.style.animation = ''; }
  const mobile = innerWidth <= 900;
  map.flyTo({ center: [b.lon, b.lat], zoom: Math.max(map.getZoom(), 16.2), pitch: 60, bearing: map.getBearing() + 14, duration: REDUCE ? 0 : 2200, curve: 1.4,
    padding: mobile ? { left: 0, right: 0, top: 200, bottom: 160 } : { left: 430, right: 380, top: 40, bottom: 40 }, essential: true });
  renderAll(); loadChart(b, true);
}
function fillInspector(b) {
  $('#insp').style.setProperty('--c', COLORS[b.status]);
  $('#i-name').textContent = b.name; $('#i-state').textContent = stLabel(b.status);
  $('#i-lvl').style.height = `${b.fill_pct ?? 0}%`;
  odo($('#i-pct'), b.fill_pct);
  $('#i-eta').textContent = b.fill_pct == null ? '' : (b.eta_h != null && b.fill_pct < 100 ? etaTxt(b.eta_h) : t('no_sat'));
  $('#i-l').textContent = b.liters == null ? '–' : `${b.liters} / ${b.volume_l} L`;
  $('#i-b').textContent = b.battery_v ? `${b.battery_v.toFixed(2)} V` : '–';
  $('#i-a').textContent = ago(b.age_s);
  $('#i-m').textContent = b.model ? t(`model_${b.model}`) : '–';
  $('#i-badges').innerHTML = (b.anomalies || []).map((a) => `<li>${t(`an_${a}`)}</li>`).join('') + (b.reports > 0 ? `<li class="rep">${t('al_reps')} (${b.reports})</li>` : '');
}
let chartPts = [];
async function loadChart(b, animate) {
  const r = await fetch(`/api/bins/${b.id}/history?limit=150`).then((x) => x.json());
  const pts = r.points, svg = $('#i-chart'), W = 312, H = 96; chartPts = pts;
  if (pts.length < 2) { svg.innerHTML = ''; return; }
  const t0 = pts[0][0], t1 = pts[pts.length - 1][0];
  const X = (tt) => ((tt - t0) / (t1 - t0 || 1)) * W, Y = (v) => H - 4 - (v / 100) * (H - 8);
  const d = pts.map(([tt, v], i) => `${i ? 'L' : 'M'}${X(tt).toFixed(1)},${Y(v).toFixed(1)}`).join('');
  const c = COLORS[b.status];
  svg.style.setProperty('--c', c); svg.classList.toggle('draw', animate && !REDUCE);
  svg.innerHTML = `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".35"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs>
    <line class="thr" x1="0" x2="${W}" y1="${Y(75)}" y2="${Y(75)}"/><path class="area" d="${d}L${W},${H}L0,${H}Z" fill="url(#g)"/><path class="ln" pathLength="1" d="${d}"/>`;
}
$('#chartbox').addEventListener('pointermove', (e) => {
  if (chartPts.length < 2) return;
  const box = $('#chartbox').getBoundingClientRect(), k = Math.max(0, Math.min(1, (e.clientX - box.left) / box.width));
  const t0 = chartPts[0][0], t1 = chartPts[chartPts.length - 1][0], tt = t0 + k * (t1 - t0);
  const p = chartPts.reduce((a, q) => (Math.abs(q[0] - tt) < Math.abs(a[0] - tt) ? q : a));
  const x = ((p[0] - t0) / (t1 - t0 || 1)) * box.width;
  $('#cross').style.left = `${x}px`; $('#tip').style.left = `${x}px`; $('#tip').textContent = `${Math.round(p[1])} %`;
});

/* ---------- Particules de données ---------- */
function hubPos() { const d = state.depots[0]; return d ? [d.lon, d.lat] : null; }

/* ---------- Tournées ---------- */
const cum = (cs) => cs.reduce((a, c, i) => { a.push(i ? a[i - 1] + Math.hypot((c[0] - cs[i - 1][0]) * 0.99, c[1] - cs[i - 1][1]) : 0); return a; }, []);
function upTo(cs, ct, d) {
  const out = [cs[0]];
  for (let i = 1; i < cs.length; i++) {
    if (ct[i] <= d) { out.push(cs[i]); continue; }
    const k = (d - ct[i - 1]) / (ct[i] - ct[i - 1] || 1);
    out.push([cs[i - 1][0] + (cs[i][0] - cs[i - 1][0]) * k, cs[i - 1][1] + (cs[i][1] - cs[i - 1][1]) * k]); break;
  }
  return out;
}
const DASH = [[0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0], [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5]];
function planQuery(roads) {
  return new URLSearchParams({ threshold: $('#thr').value, start_hour: $('#start').value, trucks: state.trucks, roads: roads ? 1 : 0 });
}
/* ---- Camions: l'état vient du serveur (horloge de simulation), l'écran ne fait que l'afficher ---- */
const MS = {}; let doneTimer = 0;
const hhmm = (ts) => new Date(ts * 1000).toISOString().slice(11, 16);
function tripU(tp) {
  const m = tp.mid && MS[tp.mid];
  if (!m) return 0;
  if (m.state === 'done') return 1;
  return Math.max(0, Math.min(1, (m.d + (m.rate * (performance.now() - m.at)) / 1000) / m.len));
}
function renderFleet(list) {
  const box = $('#fleet'); box.textContent = '';
  if (!list.length) { const p = document.createElement('p'); p.className = 'fl-none'; p.textContent = t('fleet_none'); box.appendChild(p); return; }
  list.forEach((m) => {
    const d = document.createElement('div'); d.className = 'fl';
    const h = document.createElement('div'); h.className = 'fl-h';
    const b = document.createElement('b'); b.textContent = m.truck_name;
    const sp = document.createElement('span'); sp.textContent = t(`st_${m.state}`, { name: m.target });
    h.append(b, sp);
    const bar = document.createElement('div'); bar.className = 'fl-bar';
    const i = document.createElement('i'); i.style.width = `${Math.round((m.d / m.len) * 100)}%`; bar.appendChild(i);
    const sm = document.createElement('small'); sm.textContent = `${m.stops.filter((s) => s.done).length}/${m.stops.length} · ${m.load_l} / ${m.capacity_l} L`;
    d.append(h, bar, sm); box.appendChild(d);
  });
}
async function pollMissions() {
  let s; try { s = await fetch('/api/missions').then((r) => r.json()); } catch (e) { return; }
  const at = performance.now();
  $('#clk-t').textContent = s.sim_ts ? hhmm(s.sim_ts) : '--:--';
  const sel = $('#clk-speed'); if (document.activeElement !== sel) sel.value = String(Math.round(s.speed));
  sel.hidden = s.speed === 1;                       // mode réel: horloge réelle, pas de réglage de vitesse
  s.missions.forEach((m) => {
    const old = MS[m.id];
    if (old) {
      m.stops.forEach((st, k) => { if (st.done && !old.stops[k].done) showAlert({ kind: 'truck', msg: t('tr_emptied', { truck: m.truck_name, name: st.name }) }); });
      if (m.delivered_l && !old.delivered_l) showAlert({ kind: 'truck', msg: t('tr_dumped', { truck: m.truck_name, l: m.delivered_l }) });
    }
    MS[m.id] = { ...m, at };
  });
  renderFleet(s.missions);
  if (!state.routeOn && !state.restoring && !state.noRestore && s.missions.some((m) => m.state !== 'done')) {   // page rechargée pendant une tournée
    state.restoring = true;
    fetch('/api/missions?full=1').then((r) => r.json()).then((j) => { if (j.last && !state.routeOn) showPlan(j.last, true); }).catch(() => {}).finally(() => { state.restoring = false; });
  }
  if (state.routeOn && state.routeLive && s.missions.length && s.missions.every((m) => m.state === 'done')) {
    clearTimeout(doneTimer); doneTimer = setTimeout(() => { if (state.routeLive) clearRoute(); }, 8000);
  }
}
(function initOps() {
  const w = document.createElement('div'); w.className = 'simclock'; w.title = 'Heure simulée à Lomé';
  w.innerHTML = '<b id="clk-t">--:--</b><select id="clk-speed" aria-label="Vitesse de la simulation"><option value="60">1 s = 1 min</option><option value="120">1 s = 2 min</option><option value="300">1 s = 5 min</option><option value="600">1 s = 10 min</option></select>';
  document.querySelector('.brandbar').appendChild(w);
  $('#clk-speed').addEventListener('change', (e) => fetch(`/api/sim?speed=${e.target.value}`, { method: 'POST' }));
  setInterval(pollMissions, 1000);
})();

function clearRoute() {
  cancelAnimationFrame(routeRaf); state.routeOn = false; state.routeLive = false;
  routeMarkers.forEach((m) => m.remove()); routeMarkers = []; Trucks.clear();
  ['route', 'trail'].forEach((s) => map.getSource(s) && map.getSource(s).setData(EMPTY));
  $('#result').innerHTML = ''; $('#clear').hidden = true;
}
async function planRoute(go = false) {
  const btn = $('#plan'), roads = $('#roads').checked;
  btn.disabled = true; if (roads) $('#plan-t').textContent = t('btn_plan_busy');
  let r;
  try {
    const resp = await (go ? fetch(`/api/dispatch?${planQuery(roads)}`, { method: 'POST' }) : fetch(`/api/route?${planQuery(roads)}`));
    if (resp.status === 409) { btn.disabled = false; $('#plan-t').textContent = t('btn_plan'); $('#result').textContent = t('busy'); return; }
    r = await resp.json();
  } catch (e) { btn.disabled = false; $('#plan-t').textContent = t('btn_plan'); return; }
  btn.disabled = false; $('#plan-t').textContent = t('btn_plan');
  if (go) state.noRestore = false;
  showPlan(r, go);
}

function showPlan(r, go) {
  clearRoute(); stopOrbit(); $('#clear').hidden = false;
  if (!r.trips.length) { $('#result').innerHTML = `<p>${t('none_above', { n: $('#thr').value })}</p>`; return; }
  state.routeOn = true; state.routeLive = go;

  const trips = r.trips.map((tr, i) => {
    const cs = tr.geometry || tr.waypoints || [[tr.depot.lon, tr.depot.lat], ...tr.stops.map((s) => [s.lon, s.lat]), [tr.depot.lon, tr.depot.lat]];
    const ct = cum(cs);
    return { cs, ct, len: ct[ct.length - 1], color: PALETTE[state.fleetIdx ? state.fleetIdx(tr.truck_id) % PALETTE.length : i % PALETTE.length], tr, trail: [], hd: 0, mid: tr.mission_id };
  });
  trips.forEach((tp) => tp.tr.stops.forEach((s) => {
    const el = document.createElement('div'); el.className = 'stop'; el.style.setProperty('--i', s.rank); el.style.boxShadow = `0 0 0 4px ${tp.color}66, 0 6px 18px rgba(0,0,0,.5)`; el.textContent = s.rank;
    routeMarkers.push(new maplibregl.Marker({ element: el }).setLngLat([s.lon, s.lat]).addTo(map));
  }));
  const all = trips.flatMap((tp) => tp.cs);
  const bounds = all.reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds(all[0], all[0]));
  map.fitBounds(bounds, { padding: innerWidth <= 900 ? { left: 30, right: 30, top: 110, bottom: 200 } : { left: 450, right: 90, top: 110, bottom: 120 }, pitch: 50, duration: REDUCE ? 0 : 1800, maxZoom: 15 });

  const imp = r.impact;
  $('#result').innerHTML = `<div class="gain"><span class="odo" id="gain"></span><span>${t('gain_txt', { km: km(r.fixed_round_km) })}</span></div>
    <div class="imp"><span><b>${fmt(imp.saved_km)}</b> km</span><span><b>${fmt(imp.fuel_saved_l)}</b> L</span><span><b>${fmt(imp.co2_saved_kg)}</b> kg CO₂</span><span><b>${fmt(imp.saved_fcfa, 0)}</b> FCFA</span></div>` +
    trips.map((tp, i) => { const tr = tp.tr, last = tr.stops[tr.stops.length - 1];
      return `<div class="trip" style="animation-delay:${i * 120 + 300}ms"><i style="background:${tp.color};color:${tp.color}"></i>${tr.truck_name}${tr.trip_no > 1 ? `, ${t('pass')} ${tr.trip_no}` : ''}, ${tr.stops.length} ${t('stops')}<em>${km(tr.road_km || tr.distance_km)}, ${tr.load_l}/${tr.capacity_l} L</em>
      <small>${t('depart')} ${tr.start}, ${tr.stops[0].eta} → ${last.eta}</small>${tr.off_window ? `<small class="warn">${tr.off_window} ${t('off_window')}</small>` : ''}</div>`; }).join('') +
    (r.roads ? '' : `<p class="note">${t('roads_fallback')}</p>`);
  setTimeout(() => odo($('#gain'), r.saving_pct, '%'), 100);

  const route = map.getSource('route'), trailSrc = map.getSource('trail');
  const drawMs = REDUCE ? 1 : 2800, t0 = performance.now() + (REDUCE ? 0 : 1100), per = 18000;
  let lastDash = -1, drawn = false;
  const frame = (now) => {
    if (!route || !trailSrc) { routeRaf = requestAnimationFrame(frame); return; }   // carte pas encore prête
    const k = Math.max(0, Math.min(1, (now - t0) / drawMs)), e = 1 - Math.pow(1 - k, 3);
    if (!drawn) { route.setData({ type: 'FeatureCollection', features: trips.map((tp) => ({ type: 'Feature', properties: { color: tp.color }, geometry: { type: 'LineString', coordinates: upTo(tp.cs, tp.ct, tp.len * e) } })) }); drawn = k >= 1; }
    if (k >= 1 && !REDUCE) {
      const list = [], feats = [];
      trips.forEach((tp) => {
        const u = tripU(tp);
        const p = upTo(tp.cs, tp.ct, tp.len * u), head = p[p.length - 1], prev = p[p.length - 2];
        const ah = upTo(tp.cs, tp.ct, Math.min(tp.len, tp.len * u + 0.0003)), a2 = ah[ah.length - 1];
        if (a2[0] !== head[0] || a2[1] !== head[1]) {
          const want = Math.atan2((a2[0] - head[0]) * Math.cos((head[1] * Math.PI) / 180), a2[1] - head[1]);
          if (u < 0.01) tp.hd = want; else { let dl = want - tp.hd; dl = Math.atan2(Math.sin(dl), Math.cos(dl)); tp.hd += dl * 0.1; }
        }
        list.push({ lng: head[0], lat: head[1], heading: tp.hd, color: tp.color });
        tp.trail.push(head); if (tp.trail.length > 30) tp.trail.shift();
        if (u < 0.01) tp.trail = [head];
        feats.push({ type: 'Feature', properties: { color: tp.color }, geometry: { type: 'LineString', coordinates: tp.trail.length > 1 ? tp.trail : [head, head] } });
      });
      Trucks.set(list); trailSrc.setData({ type: 'FeatureCollection', features: feats });
      const step = Math.floor(now / 60) % DASH.length;
      if (step !== lastDash) { lastDash = step; map.setPaintProperty('route-flow', 'line-dasharray', DASH[step]); }
    }
    if (state.routeOn && (k < 1 || !REDUCE)) routeRaf = requestAnimationFrame(frame);
  };
  routeRaf = requestAnimationFrame(frame);
  state.lastPlan = r;
}
let wiTimer = 0;
function whatIf() {
  clearTimeout(wiTimer);
  wiTimer = setTimeout(async () => {
    try {
      const r = await fetch(`/api/route?${planQuery(false)}`).then((x) => x.json());
      odo($('#w-bins'), r.bins_collected); odo($('#w-km'), r.total_km); odo($('#w-cost'), r.cost_fcfa); odo($('#w-co2'), r.impact.co2_saved_kg);
    } catch (e) { /* ignoré */ }
  }, 180);
}

/* ---------- Flux, événements, alertes, son ---------- */
function pulseChain() { const c = $('.chain'); c.style.setProperty('--run', `${c.clientWidth - 52}px`); c.classList.remove('go'); void c.offsetWidth; c.classList.add('go'); }
function alertText(ev) {
  if (ev.kind === 'truck') return ev.msg;
  if (ev.kind === 'collect') return t('al_collect', { name: ev.name, p: Math.round(ev.fill_pct) });
  if (ev.kind === 'critical') return t('al_critical', { name: ev.name, p: Math.round(ev.fill_pct) });
  if (ev.kind === 'anomaly') return t('al_anomaly', { name: ev.name, type: t(`an_${ev.type}`) });
  return t('al_report', { name: ev.name });
}
function showAlert(ev) {
  const box = $('#alerts'), el = document.createElement('div');
  const txt = alertText(ev); if ([...box.children].some((c) => c.textContent === txt)) return;
  el.className = `alert ${ev.kind}`;
  el.innerHTML = '<b></b>'; el.firstChild.textContent = txt;
  el.addEventListener('click', () => { select(ev.bin_id); dismiss(); });
  box.prepend(el); while (box.children.length > 2) box.lastChild.remove();
  const dismiss = () => { el.classList.add('out'); setTimeout(() => el.remove(), 600); };
  setTimeout(dismiss, 5000);
  if (state.notif && 'Notification' in window && Notification.permission === 'granted') { try { new Notification('Kòkòlita', { body: txt }); } catch (e) { /* ignoré */ } }
}
async function pollEvents() {
  try {
    const { events } = await fetch(`/api/events?since=${state.eseq ?? 0}`).then((r) => r.json());
    if (state.eseq === null) { state.eseq = events.length ? events[events.length - 1].seq : 0; return; }
    events.forEach((ev) => { state.eseq = ev.seq; if (!replay.on) showAlert(ev); });
  } catch (e) { /* ignoré */ }
}
async function pollFeed() {
  try {
    const { messages } = await fetch(`/api/feed?since=${state.seq}`).then((r) => r.json());
    if (state.seq === 0 && messages.length > 8) { state.seq = messages[messages.length - 1].seq; return; }
    const ul = $('#feed');
    for (const m of messages) {
      state.seq = m.seq;
      const b = state.bins.find((x) => x.id === m.bin_id), li = document.createElement('li');
      li.style.setProperty('--c', COLORS[b ? b.status : 'inconnu']); li.innerHTML = '<i></i><b></b><span></span>';
      li.children[1].textContent = m.name; li.children[2].textContent = `${fmt(m.distance_cm)} cm`; ul.prepend(li);
      const pin = pins.get(m.bin_id);
      if (pin && !REDUCE && !replay.on) { pin.node.classList.remove('ping'); void pin.node.offsetWidth; pin.node.classList.add('ping'); }
    }
    while (ul.children.length > 8) ul.lastChild.remove();
    if (messages.length) pulseChain();
  } catch (e) { /* ignoré */ }
}
async function pollMeta() {
  const el = $('#live');
  if (replay.on) { el.className = 'live demo'; $('#live-t').textContent = t('live_replay'); return; }
  try {
    const m = await fetch('/api/meta').then((r) => r.json());
    const [cls, key] = m.mode === 'demo' ? ['demo', 'live_demo'] : m.mqtt_connected ? ['on', 'live_on'] : ['off', 'live_off'];
    el.className = `live ${cls}`; $('#live-t').textContent = t(key); state.meta = m;
  } catch (e) { el.className = 'live off'; $('#live-t').textContent = t('live_down'); }
}
async function refreshHist() { try { state.hist = await fetch('/api/histories?limit=40').then((r) => r.json()); } catch (e) { /* ignoré */ } }
async function refresh() {
  try {
    const data = await fetch('/api/bins').then((r) => r.json());
    const cur = {};
    data.bins.forEach((b) => {                       // un bac franchit le seuil: le système le signale
      cur[b.id] = b.status;
      if (state.prevSt && ['a_collecter', 'critique'].includes(b.status) && !['a_collecter', 'critique'].includes(state.prevSt[b.id])) showAlert({ kind: 'collect', bin_id: b.id, name: b.name, fill_pct: b.fill_pct });
    });
    state.prevSt = cur;
    if (data.landfill && !state.lf) {
      const el = document.createElement('div'); el.className = 'lf'; el.textContent = t('landfill');
      state.lf = new maplibregl.Marker({ element: el }).setLngLat([data.landfill.lon, data.landfill.lat]).addTo(map);
    }
    state.bins = data.bins; state.depots = data.depots; state.fleet = data.fleet;
    state.fleetIdx = (id) => Math.max(0, state.fleet.findIndex((f) => f.id === id));
    if (!depotMarkers.length) {
      state.trucks = state.fleet.length; $('#tr-n').textContent = state.trucks;
      data.depots.forEach((d) => {
        const el = document.createElement('div'); el.innerHTML = '<div class="depot"></div>'; el.title = d.name;
        depotMarkers.push(new maplibregl.Marker({ element: el, pitchAlignment: 'map', rotationAlignment: 'map' }).setLngLat([d.lon, d.lat]).addTo(map));
      });
    }
    renderAll(); return true;
  } catch (e) { return false; }
}
async function refreshHeat() {
  if (!state.heat) return;
  try {
    const a = await fetch('/api/analytics').then((r) => r.json()), mx = Math.max(0.01, ...a.bins.map((b) => b.rate_pph || 0));
    map.getSource('heat').setData({ type: 'FeatureCollection', features: a.bins.filter((b) => b.rate_pph != null).map((b) => ({ type: 'Feature', properties: { w: Math.max(0.05, b.rate_pph / mx) }, geometry: { type: 'Point', coordinates: [b.lon, b.lat] } })) });
  } catch (e) { /* ignoré */ }
}

/* ---------- Orbite ---------- */
function orbitStep() { map.easeTo({ bearing: map.getBearing() + 40, duration: 18000, easing: (x) => x, essential: true }); }
function startOrbit() { if (!state.orbit || !state.ready || state.selected || state.routeOn || state.presenting || REDUCE) return; orbiting = true; orbitStep(); }
function stopOrbit() { if (orbiting) { orbiting = false; map.stop(); } clearTimeout(idleTimer); if (state.orbit && state.ready) idleTimer = setTimeout(startOrbit, 22000); }

/* ---------- Commandes ---------- */
function toggle(btn, on) { btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', on); }
const onClick = (id, fn) => $(id).addEventListener('click', (e) => { const on = !e.currentTarget.classList.contains('on'); toggle(e.currentTarget, on); fn(on); });
onClick('#t-labels', (on) => LABELS.forEach((id) => map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none')));
onClick('#t-orbit', (on) => { state.orbit = on; if (on) stopOrbit(); else { orbiting = false; map.stop(); clearTimeout(idleTimer); } });
onClick('#t-tilt', (on) => { stopOrbit(); map.easeTo({ pitch: on ? 0 : 58, bearing: on ? 0 : map.getBearing(), duration: 1600, essential: true }); });
onClick('#t-heat', (on) => { state.heat = on; map.setPaintProperty('heat', 'heatmap-opacity', on ? 0.85 : 0); if (on) refreshHeat(); });
onClick('#t-notif', async (on) => { state.notif = on; if (on && 'Notification' in window && Notification.permission === 'default') { const p = await Notification.requestPermission(); if (p !== 'granted') { state.notif = false; toggle($('#t-notif'), false); } } });
$('#b-lang').addEventListener('click', () => {
  LANG = { fr: 'en', en: 'ee', ee: 'fr' }[LANG] || 'fr'; try { localStorage.setItem('lang', LANG); } catch (e) { /* ignoré */ }
  $('#b-lang').textContent = { fr: 'EN', en: 'EE', ee: 'FR' }[LANG] || 'FR'; $('#legend')._sig = null; applyI18n(); pollMeta(); renderAll(); document.dispatchEvent(new Event('langchange'));
});
$('#b-menu').addEventListener('click', (e) => { e.stopPropagation(); const h = $('#pop').hidden; $('#pop').hidden = !h; e.currentTarget.setAttribute('aria-expanded', h); });
document.addEventListener('click', (e) => { if (!e.target.closest('.menu')) $('#pop').hidden = true; });
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; $('#b-install').hidden = false; });
$('#b-install').addEventListener('click', async () => { if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; $('#b-install').hidden = true; } });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

const thr = $('#thr');
const paintThr = () => { thr.style.setProperty('--p', `${((thr.value - thr.min) / (thr.max - thr.min)) * 100}%`); $('#thr-o').textContent = `${thr.value} %`; };
thr.addEventListener('input', () => { paintThr(); whatIf(); }); paintThr();
$('#start').addEventListener('change', whatIf);
$('#tr-m').addEventListener('click', () => { state.trucks = Math.max(1, state.trucks - 1); $('#tr-n').textContent = state.trucks; whatIf(); });
$('#tr-p').addEventListener('click', () => { state.trucks = Math.min(state.fleet.length || 3, state.trucks + 1); $('#tr-n').textContent = state.trucks; whatIf(); });
$('#plan').addEventListener('click', () => planRoute(false));
$('#dispatch').addEventListener('click', () => planRoute(true));
$('#clear').addEventListener('click', () => { state.noRestore = true; clearRoute(); });
$('#insp-x').addEventListener('click', () => select(null));
addEventListener('keydown', (e) => { if (e.key === 'Escape') select(null); });
['pointerdown', 'wheel', 'keydown'].forEach((ev) => addEventListener(ev, () => state.ready && stopOrbit(), { passive: true }));

/* ---------- Ouverture ---------- */
async function boot() {
  applyI18n(); $('#b-lang').textContent = { fr: 'EN', en: 'EE', ee: 'FR' }[LANG] || 'FR';
  $('#word').innerHTML = [...'Kòkòlita'].map((ch, i) => `<span style="--i:${i}">${ch}</span>`).join('');
  const curtain = $('#curtain');
  let skip; const skipped = new Promise((r) => { skip = r; });
  curtain.addEventListener('click', () => skip());
  const minTime = Promise.race([new Promise((r) => setTimeout(r, 8000)), skipped]);   // 8 s pour admirer l'image, un clic l'écourte
  const loaded = Promise.race([new Promise((r) => (map.loaded() ? r() : map.once('load', r))), new Promise((r) => setTimeout(r, 7000))]);
  const first = refresh();
  await Promise.all([minTime, loaded, first]);
  curtain.classList.add('gone');
  const bins = state.bins;
  if (bins.length) {
    const bb = bins.reduce((b, x) => b.extend([x.lon, x.lat]), new maplibregl.LngLatBounds([bins[0].lon, bins[0].lat], [bins[0].lon, bins[0].lat]));
    state.depots.forEach((d) => bb.extend([d.lon, d.lat]));
    const mobile = innerWidth <= 900;
    const cam = map.cameraForBounds(bb, { padding: mobile ? { left: 20, right: 20, top: 90, bottom: 200 } : { left: 450, right: 60, top: 100, bottom: 70 } });
    map.flyTo({ center: cam ? cam.center : [1.222, 6.17], zoom: cam ? cam.zoom - 0.15 : 11.8, pitch: 58, bearing: -24, duration: REDUCE ? 0 : 8000, curve: 1.6, essential: true });
  }
  setTimeout(() => document.body.classList.add('ready'), REDUCE ? 0 : 700);
  document.body.classList.remove('boot');
  setTimeout(() => { state.ready = true; stopOrbit(); }, REDUCE ? 0 : 9500);
  setTimeout(() => curtain.remove(), 2000);
  whatIf();
}
setInterval(refresh, 2500);
setInterval(pollFeed, 1500);
setInterval(pollEvents, 2000);
setInterval(refreshHist, 5000);
setInterval(pollMeta, 4000);
setInterval(whatIf, 7000);
setInterval(refreshHeat, 15000);
setInterval(() => { const b = state.bins.find((x) => x.id === state.selected); if (b && !replay.on) loadChart(b, false); }, 7000);
refreshHist(); pollMeta(); pollEvents();
boot();
