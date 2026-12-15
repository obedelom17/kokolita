'use strict';
const $ = (s) => document.querySelector(s);
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ST = {
  critique:     { c: '#ff4d5e', t: 'Critique' },
  a_collecter:  { c: '#ff8a3d', t: 'À collecter' },
  a_surveiller: { c: '#f5c542', t: 'À surveiller' },
  normal:       { c: '#4ade9a', t: 'Normal' },
  hors_ligne:   { c: '#8a97a8', t: 'Hors ligne' },
  inconnu:      { c: '#5b6877', t: 'Aucune mesure' },
};
const TRIPS = ['#5ce1ff', '#ff6bd6', '#ffd166'];
const EMPTY = { type: 'FeatureCollection', features: [] };
const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const state = { bins: [], hist: {}, selected: null, seq: 0, orbit: true, ready: false, chartPts: [], routeOn: false };
const pins = new Map(), grounds = new Map(), rows = new Map();
let routeMarkers = [], routeRaf = 0, orbiting = false, idleTimer = 0, depotMarker = null;

/* ---------- Style de carte: imagerie satellite + étiquettes vectorielles ---------- */
const nameExpr = ['coalesce', ['get', 'name:latin'], ['get', 'name']];
const halo = { 'text-halo-color': 'rgba(0,0,0,.8)', 'text-halo-width': 1.5, 'text-halo-blur': 0.5 };
const LABELS = ['lbl-water', 'lbl-road', 'lbl-place', 'lbl-poi'];
const STYLE = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    sat: { type: 'raster', tileSize: 256, maxzoom: 18,
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      attribution: 'Imagerie &copy; Esri, Maxar, Earthstar Geographics' },
    omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet',
      attribution: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> &copy; OpenMapTiles, données <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' },
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#070d12' } },
    { id: 'sat', type: 'raster', source: 'sat', paint: { 'raster-fade-duration': 700, 'raster-contrast': 0.1, 'raster-saturation': 0.08 } },
    { id: 'lbl-water', type: 'symbol', source: 'omt', 'source-layer': 'water_name',
      layout: { 'text-field': nameExpr, 'text-font': ['Noto Sans Italic'], 'text-size': 13 }, paint: { 'text-color': '#b5e4fa', ...halo } },
    { id: 'lbl-road', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 13,
      layout: { 'symbol-placement': 'line', 'text-field': nameExpr, 'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10, 18, 14], 'text-letter-spacing': 0.04 },
      paint: { 'text-color': '#ffffff', ...halo } },
    { id: 'lbl-place', type: 'symbol', source: 'omt', 'source-layer': 'place',
      filter: ['match', ['get', 'class'], ['city', 'town', 'suburb', 'village', 'neighbourhood', 'quarter'], true, false],
      layout: { 'text-field': nameExpr, 'text-font': ['Noto Sans Bold'],
        'text-size': ['match', ['get', 'class'], 'city', 21, 'town', 17, 'suburb', 15, 12.5] },
      paint: { 'text-color': '#ffffff', ...halo } },
    { id: 'lbl-poi', type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom: 15.5, filter: ['<=', ['get', 'rank'], 25],
      layout: { 'text-field': nameExpr, 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, 0.4] },
      paint: { 'text-color': '#ffe9b0', ...halo } },
  ],
};

const map = new maplibregl.Map({
  container: 'map', style: STYLE, center: [1.2, 4.4], zoom: 4.6, pitch: 0, bearing: 0,
  maxPitch: 65, maxZoom: 19.5, attributionControl: false, fadeDuration: 300,
});
map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');

map.on('load', () => {
  map.addSource('route', { type: 'geojson', data: EMPTY });
  map.addSource('trail', { type: 'geojson', data: EMPTY });
  const cap = { 'line-cap': 'round', 'line-join': 'round' };
  map.addLayer({ id: 'route-glow', type: 'line', source: 'route', layout: cap, paint: { 'line-color': ['get', 'color'], 'line-width': 18, 'line-blur': 9, 'line-opacity': 0.45 } });
  map.addLayer({ id: 'route-line', type: 'line', source: 'route', layout: cap, paint: { 'line-color': ['get', 'color'], 'line-width': 4 } });
  map.addLayer({ id: 'route-flow', type: 'line', source: 'route', layout: { 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 2, 'line-dasharray': [0, 4, 3], 'line-opacity': 0.9 } });
  map.addLayer({ id: 'trail', type: 'line', source: 'trail', layout: cap, paint: { 'line-color': '#ffffff', 'line-width': 6, 'line-blur': 3, 'line-opacity': 0.8 } });
});
map.on('click', () => select(null));
map.on('mousemove', (e) => { $('#c-lat').textContent = e.lngLat.lat.toFixed(5); $('#c-lon').textContent = e.lngLat.lng.toFixed(5); });
map.on('move', () => {
  $('#c-z').textContent = map.getZoom().toFixed(1);
  $('#c-p').textContent = `${Math.round(map.getPitch())}°`;
  $('#c-b').textContent = `${Math.round((map.getBearing() + 360) % 360)}°`;
});
map.on('movestart', (e) => { if (e.originalEvent) stopOrbit(); });
map.on('moveend', () => { if (orbiting) orbitStep(); });

/* ---------- Compteur à rouleaux ---------- */
const DIGITS = [...'0123456789'].map((n) => `<b>${n}</b>`).join('');
function odo(el, v, suffix = '') {
  if (v == null || Number.isNaN(v)) { el.textContent = '–'; el._n = -1; return; }
  const ds = String(Math.round(v)).split('');
  if (el._n !== ds.length || el._s !== suffix) {
    el.innerHTML = ds.map(() => `<span class="d"><i>${DIGITS}</i></span>`).join('') + (suffix ? `<span class="u">${suffix}</span>` : '');
    el._n = ds.length; el._s = suffix;
    el.querySelectorAll('.d i').forEach((i) => { i.style.transform = 'translateY(0)'; });
    void el.offsetWidth;
  }
  el.querySelectorAll('.d i').forEach((i, k) => { i.style.transform = `translateY(${-ds[k] * 10}%)`; });
}

const km = (n) => `${nf.format(n)} km`;
const etaTxt = (h) => (h < 1 ? 'Plein dans moins d’une heure' : `Plein dans environ ${Math.round(h)} h`);
const ago = (s) => (s == null ? '–' : s < 60 ? `il y a ${s} s` : `il y a ${Math.round(s / 60)} min`);
function sub(b) {
  if (b.fill_pct == null) return 'Aucune mesure reçue';
  if (b.status === 'hors_ligne') return `Hors ligne, ${ago(b.age_s)}`;
  if (b.eta_h != null && b.fill_pct < 100) return etaTxt(b.eta_h);
  return `${b.liters} L sur ${b.volume_l} L`;
}
function sparkD(pts) {
  if (!pts || pts.length < 2) return '';
  const t0 = pts[0][0], t1 = pts[pts.length - 1][0];
  return pts.map(([t, v], i) => `${i ? 'L' : 'M'}${(((t - t0) / (t1 - t0 || 1)) * 64).toFixed(1)},${(18 - (v / 100) * 18).toFixed(1)}`).join('');
}

/* ---------- Marqueurs ---------- */
function syncMarkers() {
  for (const b of state.bins) {
    let pin = pins.get(b.id), ground = grounds.get(b.id);
    if (!pin) {
      const g = document.createElement('div');
      g.innerHTML = '<div class="ground"><i></i><i></i><i></i></div>';
      ground = new maplibregl.Marker({ element: g, pitchAlignment: 'map', rotationAlignment: 'map' }).setLngLat([b.lon, b.lat]).addTo(map);
      ground.node = g.firstChild; grounds.set(b.id, ground);

      const el = document.createElement('div');
      el.innerHTML = '<div class="pin"><i class="beam"></i><div class="cap"><i class="lvl"></i></div><b class="pct"></b><span class="name"></span></div>';
      el.addEventListener('click', (e) => { e.stopPropagation(); select(b.id); });
      pin = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([b.lon, b.lat]).addTo(map);
      pin.node = el.firstChild; pin.node.querySelector('.name').textContent = b.name;
      pins.set(b.id, pin);
    }
    const sel = b.id === state.selected ? ' sel' : '';
    pin.node.className = `pin s-${b.status}${sel}`;
    ground.node.className = `ground s-${b.status}${sel}`;
    pin.node.querySelector('.lvl').style.height = `${b.fill_pct ?? 0}%`;
    pin.node.querySelector('.pct').textContent = b.fill_pct == null ? '–' : Math.round(b.fill_pct);
  }
}

/* ---------- Liste (réordonnée avec animation FLIP) ---------- */
function syncList() {
  const ul = $('#list');
  const sorted = [...state.bins].sort((a, c) => (c.fill_pct ?? -1) - (a.fill_pct ?? -1));
  const before = new Map([...rows].map(([id, li]) => [id, li.getBoundingClientRect().top]));
  sorted.forEach((b) => {
    let li = rows.get(b.id);
    if (!li) {
      li = document.createElement('li');
      li.innerHTML = '<span class="n"></span><span class="p"></span><span class="m"></span><svg class="spk" viewBox="0 0 64 18"><path/></svg><span class="b"><i></i></span>';
      li.addEventListener('click', () => select(b.id));
      rows.set(b.id, li);
    }
    const s = ST[b.status], [n, p, m, spk, bar] = li.children;
    n.textContent = b.name;
    p.textContent = b.fill_pct == null ? '–' : `${Math.round(b.fill_pct)} %`;
    m.textContent = sub(b);
    li.style.setProperty('--c', s.c);
    spk.firstChild.setAttribute('d', sparkD(state.hist[b.id]));
    bar.firstChild.style.width = `${b.fill_pct ?? 0}%`;
    bar.firstChild.style.background = s.c;
    li.classList.toggle('sel', b.id === state.selected);
  });
  sorted.forEach((b) => ul.appendChild(rows.get(b.id)));
  if (REDUCE) return;
  sorted.forEach((b, k) => {
    const li = rows.get(b.id), from = before.get(b.id);
    if (from == null) {
      li.animate([{ opacity: 0, transform: 'translateX(-18px)' }, { opacity: 1, transform: 'none' }],
        { duration: 800, delay: k * 55, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' });
      return;
    }
    const d = from - li.getBoundingClientRect().top;
    if (Math.abs(d) > 1) li.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 700, easing: 'cubic-bezier(.16,1,.3,1)' });
  });
}

function syncOverview() {
  const bins = state.bins, known = bins.filter((b) => b.fill_pct != null);
  odo($('#k-collect'), bins.filter((b) => ['critique', 'a_collecter'].includes(b.status)).length);
  odo($('#k-avg'), known.length ? known.reduce((a, b) => a + b.fill_pct, 0) / known.length : null, known.length ? '%' : '');
  odo($('#k-live'), bins.filter((b) => b.fill_pct != null && b.status !== 'hors_ligne').length);
  $('#k-tot').textContent = bins.length;
  const counts = {};
  bins.forEach((b) => { counts[b.status] = (counts[b.status] || 0) + 1; });
  const order = ['critique', 'a_collecter', 'a_surveiller', 'normal', 'hors_ligne', 'inconnu'];
  const dist = $('#dist');
  if (!dist.children.length) order.forEach((k) => { const i = document.createElement('i'); i.dataset.k = k; i.style.background = ST[k].c; i.style.flexGrow = 0; dist.appendChild(i); });
  [...dist.children].forEach((i) => { i.style.flexGrow = counts[i.dataset.k] || 0; });
  const sig = order.map((k) => counts[k] || 0).join();
  if ($('#legend')._sig !== sig) {
    $('#legend')._sig = sig;
    $('#legend').innerHTML = order.filter((k) => counts[k]).map((k, i) => `<li style="animation-delay:${i * 60}ms"><b style="background:${ST[k].c}"></b>${counts[k]} ${ST[k].t.toLowerCase()}</li>`).join('');
  }
}

/* ---------- Inspecteur ---------- */
function select(id) {
  state.selected = id;
  stopOrbit();
  const insp = $('#insp');
  if (!id) { insp.hidden = true; syncMarkers(); syncList(); return; }
  const b = state.bins.find((x) => x.id === id);
  const wasHidden = insp.hidden;
  insp.hidden = false;
  if (wasHidden) { insp.style.animation = 'none'; void insp.offsetWidth; insp.style.animation = ''; }
  map.flyTo({ center: [b.lon, b.lat], zoom: Math.max(map.getZoom(), 16.2), pitch: 60, bearing: map.getBearing() + 14,
    duration: REDUCE ? 0 : 2200, curve: 1.4, padding: { left: 430, right: 380, top: 40, bottom: 40 }, essential: true });
  fillInspector(b); syncMarkers(); syncList(); loadChart(b, true);
}
function fillInspector(b) {
  const s = ST[b.status], insp = $('#insp');
  insp.style.setProperty('--c', s.c);
  $('#i-name').textContent = b.name;
  $('#i-state').textContent = s.t;
  $('#i-lvl').style.height = `${b.fill_pct ?? 0}%`;
  odo($('#i-pct'), b.fill_pct);
  $('#i-eta').textContent = b.fill_pct == null ? '' : (b.eta_h != null && b.fill_pct < 100 ? etaTxt(b.eta_h) : 'Pas de saturation prévue');
  $('#i-l').textContent = b.liters == null ? '–' : `${b.liters} / ${b.volume_l} L`;
  $('#i-b').textContent = b.battery_v ? `${b.battery_v.toFixed(2).replace('.', ',')} V` : '–';
  $('#i-a').textContent = ago(b.age_s);
}
async function loadChart(b, animate) {
  const r = await fetch(`/api/bins/${b.id}/history?limit=150`).then((x) => x.json());
  const pts = r.points, svg = $('#i-chart'), W = 312, H = 96;
  state.chartPts = pts;
  if (pts.length < 2) { svg.innerHTML = ''; return; }
  const t0 = pts[0][0], t1 = pts[pts.length - 1][0];
  const X = (t) => ((t - t0) / (t1 - t0 || 1)) * W, Y = (v) => H - 4 - (v / 100) * (H - 8);
  const d = pts.map(([t, v], i) => `${i ? 'L' : 'M'}${X(t).toFixed(1)},${Y(v).toFixed(1)}`).join('');
  const c = ST[b.status].c;
  svg.style.setProperty('--c', c);
  svg.classList.toggle('draw', animate && !REDUCE);
  svg.innerHTML = `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".35"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs>
    <line class="thr" x1="0" x2="${W}" y1="${Y(75)}" y2="${Y(75)}"/>
    <path class="area" d="${d}L${W},${H}L0,${H}Z" fill="url(#g)"/><path class="ln" pathLength="1" d="${d}"/>`;
}
$('#chartbox').addEventListener('pointermove', (e) => {
  const pts = state.chartPts; if (pts.length < 2) return;
  const box = $('#chartbox').getBoundingClientRect(), k = Math.max(0, Math.min(1, (e.clientX - box.left) / box.width));
  const t0 = pts[0][0], t1 = pts[pts.length - 1][0], t = t0 + k * (t1 - t0);
  const p = pts.reduce((a, q) => (Math.abs(q[0] - t) < Math.abs(a[0] - t) ? q : a));
  const x = ((p[0] - t0) / (t1 - t0 || 1)) * box.width;
  $('#cross').style.left = `${x}px`; $('#tip').style.left = `${x}px`; $('#tip').textContent = `${Math.round(p[1])} %`;
});

/* ---------- Tournées ---------- */
const cum = (cs) => cs.reduce((a, c, i) => { a.push(i ? a[i - 1] + Math.hypot((c[0] - cs[i - 1][0]) * 0.99, c[1] - cs[i - 1][1]) : 0); return a; }, []);
function upTo(cs, ct, d) {
  const out = [cs[0]];
  for (let i = 1; i < cs.length; i++) {
    if (ct[i] <= d) { out.push(cs[i]); continue; }
    const k = (d - ct[i - 1]) / (ct[i] - ct[i - 1] || 1);
    out.push([cs[i - 1][0] + (cs[i][0] - cs[i - 1][0]) * k, cs[i - 1][1] + (cs[i][1] - cs[i - 1][1]) * k]);
    break;
  }
  return out;
}
const DASH = [[0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0], [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5]];

function clearRoute() {
  cancelAnimationFrame(routeRaf); state.routeOn = false;
  routeMarkers.forEach((m) => m.remove()); routeMarkers = [];
  map.getSource('route')?.setData(EMPTY); map.getSource('trail')?.setData(EMPTY);
  $('#result').innerHTML = ''; $('#clear').hidden = true;
}
async function plan() {
  const thr = $('#thr').value;
  const r = await fetch(`/api/route?threshold=${thr}`).then((x) => x.json());
  clearRoute(); stopOrbit();
  $('#clear').hidden = false;
  if (!r.trips.length) { $('#result').innerHTML = `<p>Aucun bac au-dessus de ${thr} %.</p>`; return; }
  state.routeOn = true;

  const depot = [r.depot.lon, r.depot.lat];
  const trips = r.trips.map((t, i) => {
    const cs = [depot, ...t.stops.map((s) => [s.lon, s.lat]), depot];
    return { cs, ct: cum(cs), color: TRIPS[i % TRIPS.length] };
  });
  r.trips.forEach((t) => t.stops.forEach((s) => {
    const el = document.createElement('div');
    el.className = 'stop'; el.style.setProperty('--i', s.rank); el.textContent = s.rank;
    routeMarkers.push(new maplibregl.Marker({ element: el }).setLngLat([s.lon, s.lat]).addTo(map));
  }));
  const all = trips.flatMap((t) => t.cs);
  const bounds = all.reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds(all[0], all[0]));
  map.fitBounds(bounds, { padding: { left: 450, right: 90, top: 110, bottom: 90 }, pitch: 50, duration: REDUCE ? 0 : 1800, maxZoom: 15 });

  $('#result').innerHTML = `<div class="gain"><span class="odo" id="gain"></span><span>de distance en moins qu’une tournée fixe de ${km(r.fixed_round_km)}</span></div>` +
    r.trips.map((t, i) => `<div class="trip" style="animation-delay:${i * 120 + 300}ms"><i style="background:${TRIPS[i % 3]};color:${TRIPS[i % 3]}"></i>Tournée ${i + 1}, ${t.stops.length} arrêts<em>${km(t.distance_km)}, ${t.load_l} L</em></div>`).join('');
  setTimeout(() => odo($('#gain'), r.saving_pct, '%'), 100);

  const route = map.getSource('route'), trailSrc = map.getSource('trail');
  const drawMs = REDUCE ? 1 : 2600, t0 = performance.now() + (REDUCE ? 0 : 1100);
  const truck = document.createElement('div'); truck.className = 'truck';
  const tm = new maplibregl.Marker({ element: truck }).setLngLat(depot);
  routeMarkers.push(tm);
  let trail = [], lastDash = -1, ready = false, drawn = false;
  const frame = (now) => {
    const k = Math.max(0, Math.min(1, (now - t0) / drawMs)), e = 1 - Math.pow(1 - k, 3);
    if (!drawn) {
      route.setData({ type: 'FeatureCollection', features: trips.map((t) => ({ type: 'Feature', properties: { color: t.color },
        geometry: { type: 'LineString', coordinates: upTo(t.cs, t.ct, t.ct[t.ct.length - 1] * e) } })) });
      drawn = k >= 1;
    }
    if (k >= 1 && !REDUCE) {
      if (!ready) { tm.addTo(map); ready = true; }
      const per = 10000, total = per * trips.length, u = (((now - t0 - drawMs) % total) + total) % total;
      const t = trips[Math.floor(u / per)], d = t.ct[t.ct.length - 1] * ((u % per) / per);
      const p = upTo(t.cs, t.ct, d), head = p[p.length - 1];
      tm.setLngLat(head);
      trail.push(head); if (trail.length > 28) trail.shift();
      trailSrc.setData({ type: 'Feature', geometry: { type: 'LineString', coordinates: trail.length > 1 ? trail : [head, head] } });
      const step = Math.floor(now / 60) % DASH.length;
      if (step !== lastDash) { lastDash = step; map.setPaintProperty('route-flow', 'line-dasharray', DASH[step]); }
    }
    if (state.routeOn && (k < 1 || !REDUCE)) routeRaf = requestAnimationFrame(frame);
  };
  routeRaf = requestAnimationFrame(frame);
}

/* ---------- Flux, état, données ---------- */
function pulseChain() {
  const c = $('.chain');
  c.style.setProperty('--run', `${c.clientWidth - 52}px`);
  c.classList.remove('go'); void c.offsetWidth; c.classList.add('go');
}
async function pollFeed() {
  try {
    const { messages } = await fetch(`/api/feed?since=${state.seq}`).then((r) => r.json());
    if (state.seq === 0 && messages.length > 8) { state.seq = messages[messages.length - 1].seq; return; }
    const ul = $('#feed');
    for (const m of messages) {
      state.seq = m.seq;
      const b = state.bins.find((x) => x.id === m.bin_id);
      const li = document.createElement('li');
      li.style.setProperty('--c', ST[b ? b.status : 'inconnu'].c);
      li.innerHTML = '<i></i><b></b><span></span>';
      li.children[1].textContent = m.name;
      li.children[2].textContent = `${nf.format(m.distance_cm)} cm`;
      ul.prepend(li);
      const pin = pins.get(m.bin_id);
      if (pin && !REDUCE) { pin.node.classList.remove('ping'); void pin.node.offsetWidth; pin.node.classList.add('ping'); }
    }
    while (ul.children.length > 8) ul.lastChild.remove();
    if (messages.length) pulseChain();
  } catch { /* nouvelle tentative au prochain cycle */ }
}
async function pollMeta() {
  try {
    const m = await fetch('/api/meta').then((r) => r.json());
    const [cls, txt] = m.mode === 'demo' ? ['demo', 'Mode démo'] : m.mqtt_connected ? ['on', 'En direct'] : ['off', 'Broker hors ligne'];
    $('#live').className = `live ${cls}`; $('#live-t').textContent = txt;
  } catch { $('#live').className = 'live off'; $('#live-t').textContent = 'Serveur injoignable'; }
}
async function refreshHist() {
  try { state.hist = await fetch('/api/histories?limit=40').then((r) => r.json()); } catch { /* ignoré */ }
}
async function refresh() {
  try {
    const data = await fetch('/api/bins').then((r) => r.json());
    state.bins = data.bins; state.depot = data.depot;
    if (!depotMarker) {
      const d = document.createElement('div'); d.innerHTML = '<div class="depot"></div>'; d.title = data.depot.name;
      depotMarker = new maplibregl.Marker({ element: d, pitchAlignment: 'map', rotationAlignment: 'map' }).setLngLat([data.depot.lon, data.depot.lat]).addTo(map);
    }
    syncMarkers(); syncList(); syncOverview();
    const cur = state.bins.find((b) => b.id === state.selected);
    if (cur) fillInspector(cur);
    return true;
  } catch { return false; }
}

/* ---------- Orbite et inactivité ---------- */
function orbitStep() { map.easeTo({ bearing: map.getBearing() + 40, duration: 18000, easing: (t) => t, essential: true }); }
function startOrbit() {
  if (!state.orbit || !state.ready || state.selected || state.routeOn || REDUCE) return;
  orbiting = true; orbitStep();
}
function stopOrbit() {
  if (orbiting) { orbiting = false; map.stop(); }
  clearTimeout(idleTimer);
  if (state.orbit && state.ready) idleTimer = setTimeout(startOrbit, 22000);
}

/* ---------- Commandes ---------- */
function toggle(btn, on) { btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', on); }
$('#t-labels').addEventListener('click', (e) => {
  const on = !e.currentTarget.classList.contains('on'); toggle(e.currentTarget, on);
  LABELS.forEach((id) => map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'));
});
$('#t-orbit').addEventListener('click', (e) => {
  state.orbit = !e.currentTarget.classList.contains('on'); toggle(e.currentTarget, state.orbit);
  state.orbit ? stopOrbit() : (orbiting = false, map.stop(), clearTimeout(idleTimer));
});
$('#t-tilt').addEventListener('click', (e) => {
  const on = !e.currentTarget.classList.contains('on'); toggle(e.currentTarget, on);
  stopOrbit(); map.easeTo({ pitch: on ? 0 : 58, bearing: on ? 0 : map.getBearing(), duration: 1600, essential: true });
});
const thr = $('#thr');
const paintThr = () => { thr.style.setProperty('--p', `${((thr.value - thr.min) / (thr.max - thr.min)) * 100}%`); $('#thr-o').textContent = `${thr.value} %`; };
thr.addEventListener('input', paintThr); paintThr();
$('#plan').addEventListener('click', plan);
$('#clear').addEventListener('click', clearRoute);
$('#insp-x').addEventListener('click', () => select(null));
addEventListener('keydown', (e) => { if (e.key === 'Escape') select(null); });
['pointerdown', 'wheel', 'keydown'].forEach((ev) => addEventListener(ev, () => state.ready && stopOrbit(), { passive: true }));

/* ---------- Ouverture ---------- */
function buildWord() {
  $('#word').innerHTML = [...'Kokolita'].map((ch, i) => `<span style="--i:${i}">${ch}</span>`).join('');
}
async function boot() {
  buildWord();
  const curtain = $('#curtain');
  let skip; const skipped = new Promise((r) => { skip = r; });
  curtain.addEventListener('click', () => skip());
  const minTime = REDUCE ? Promise.resolve() : Promise.race([new Promise((r) => setTimeout(r, 3000)), skipped]);
  const loaded = new Promise((r) => (map.loaded() ? r() : map.once('load', r)));
  const first = refresh();
  await Promise.all([minTime, loaded, first]);

  curtain.classList.add('gone');
  const bins = state.bins;
  if (bins.length) {
    const bb = bins.reduce((b, x) => b.extend([x.lon, x.lat]), new maplibregl.LngLatBounds([bins[0].lon, bins[0].lat], [bins[0].lon, bins[0].lat]));
    bb.extend([state.depot.lon, state.depot.lat]);
    const cam = map.cameraForBounds(bb, { padding: { left: 450, right: 60, top: 100, bottom: 70 } });
    map.flyTo({ center: cam ? cam.center : [1.222, 6.17], zoom: cam ? cam.zoom - 0.15 : 11.8, pitch: 58, bearing: -24,
      duration: REDUCE ? 0 : 8000, curve: 1.6, essential: true });
  }
  setTimeout(() => document.body.classList.add('ready'), REDUCE ? 0 : 700);
  document.body.classList.remove('boot');
  setTimeout(() => { state.ready = true; stopOrbit(); }, REDUCE ? 0 : 9500);
  setTimeout(() => curtain.remove(), 2000);
}
setInterval(refresh, 2500);
setInterval(pollFeed, 1500);
setInterval(refreshHist, 5000);
setInterval(pollMeta, 4000);
setInterval(() => { const b = state.bins.find((x) => x.id === state.selected); if (b) loadChart(b, false); }, 7000);
refreshHist(); pollMeta();
boot();
