const STATUS = {
  critique:     { color: '#b53a2c', label: 'Critique' },
  a_collecter:  { color: '#d1762b', label: 'À collecter' },
  a_surveiller: { color: '#c4a233', label: 'À surveiller' },
  normal:       { color: '#3f8f76', label: 'Normal' },
  hors_ligne:   { color: '#8a949a', label: 'Hors ligne' },
  inconnu:      { color: '#b8c0c4', label: 'Aucune mesure' },
};
const TRIP_COLORS = ['#1d5a6b', '#7a4e9e', '#9a6b1f'];
const $ = (id) => document.getElementById(id);

const map = L.map('map', { zoomControl: true }).setView([6.165, 1.225], 12);
L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
  maxZoom: 19,
  attribution: '&copy; contributeurs <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
}).addTo(map);

const markers = new Map();
let routeLayer = L.layerGroup().addTo(map);
let selected = null;
let bins = [];
let fitted = false;

const fmtH = (h) => (h < 1 ? 'moins d’une heure' : `${Math.round(h)} h`);
const km = (n) => `${n.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km`;

function meta(b) {
  if (b.fill_pct === null) return STATUS.inconnu.label;
  if (b.status === 'hors_ligne') return `Hors ligne, dernière mesure ${b.age_s} s`;
  if (b.eta_h !== null && b.fill_pct < 100) return `Plein dans ${fmtH(b.eta_h)}`;
  return `${b.liters} L sur ${b.volume_l} L`;
}

function sparkline(points) {
  if (points.length < 2) return '';
  const w = 200, h = 44;
  const t0 = points[0][0], t1 = points[points.length - 1][0] || t0 + 1;
  const d = points.map(([t, v], i) =>
    `${i ? 'L' : 'M'}${(((t - t0) / (t1 - t0 || 1)) * w).toFixed(1)},${(h - (v / 100) * h).toFixed(1)}`).join('');
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Historique de remplissage">
    <line x1="0" x2="${w}" y1="${h * 0.25}" y2="${h * 0.25}" stroke="#dde3e1" stroke-dasharray="3 3"/>
    <path d="${d}" fill="none" stroke="#1d5a6b" stroke-width="1.6"/></svg>`;
}

async function openPopup(b, marker) {
  const res = await fetch(`/api/bins/${b.id}/history?limit=120`).then((r) => r.json());
  const batt = b.battery_v ? `Batterie ${b.battery_v.toFixed(2)} V` : '';
  marker.setPopupContent(`<div class="pop"><h3>${b.name}</h3>
    <p>${b.fill_pct ?? '–'} % &middot; ${meta(b)}</p><p>${batt}</p>${sparkline(res.points)}</div>`);
}

function renderMarkers() {
  for (const b of bins) {
    const s = STATUS[b.status];
    let m = markers.get(b.id);
    if (!m) {
      m = L.circleMarker([b.lat, b.lon], { radius: 10, weight: 2, color: '#fff', fillOpacity: 0.95 }).addTo(map);
      m.bindPopup('', { closeButton: false });
      m.on('click', () => select(b.id, false));
      markers.set(b.id, m);
    }
    m.setStyle({ fillColor: s.color });
    m.bin = b;
  }
}

function renderList() {
  const sorted = [...bins].sort((a, c) => (c.fill_pct ?? -1) - (a.fill_pct ?? -1));
  $('bins').innerHTML = sorted.map((b) => {
    const s = STATUS[b.status];
    const pct = b.fill_pct === null ? '–' : `${Math.round(b.fill_pct)} %`;
    return `<li class="${b.id === selected ? 'active' : ''}"><button type="button" data-id="${b.id}">
      <span class="b-name">${b.name}</span><span class="b-fill">${pct}</span>
      <span class="b-meta">${meta(b)}</span><span class="b-meta" style="text-align:right">${s.label}</span>
      <span class="bar"><i style="width:${b.fill_pct ?? 0}%;background:${s.color}"></i></span></button></li>`;
  }).join('');
}

function renderFigures() {
  const live = bins.filter((b) => b.fill_pct !== null && b.status !== 'hors_ligne');
  const known = bins.filter((b) => b.fill_pct !== null);
  $('k-collect').textContent = bins.filter((b) => ['critique', 'a_collecter'].includes(b.status)).length;
  $('k-avg').textContent = known.length
    ? `${Math.round(known.reduce((a, b) => a + b.fill_pct, 0) / known.length)} %` : '–';
  $('k-live').textContent = `${live.length}/${bins.length}`;
}

function select(id, fly = true) {
  selected = id;
  const m = markers.get(id);
  if (!m) return;
  if (fly) map.flyTo(m.getLatLng(), Math.max(map.getZoom(), 14), { duration: 0.6 });
  openPopup(m.bin, m);
  m.openPopup();
  renderList();
}

async function refresh() {
  try {
    const data = await fetch('/api/bins').then((r) => r.json());
    bins = data.bins;
    if (!fitted) {
      L.marker([data.depot.lat, data.depot.lon], {
        icon: L.divIcon({ className: '', html: '<div class="depot"></div>', iconSize: [16, 16] }),
        title: data.depot.name,
      }).addTo(map);
      map.fitBounds(L.latLngBounds(bins.map((b) => [b.lat, b.lon])).extend([data.depot.lat, data.depot.lon]), { padding: [40, 40] });
      fitted = true;
    }
    renderMarkers(); renderList(); renderFigures();
  } catch (e) { /* le prochain cycle réessaie */ }
}

async function planRoute() {
  const thr = $('threshold').value;
  const r = await fetch(`/api/route?threshold=${thr}`).then((x) => x.json());
  routeLayer.clearLayers();
  const out = $('plan-result');
  if (!r.trips.length) {
    out.innerHTML = `<p class="summary">Aucun bac au-dessus de ${thr} %.</p>`;
    $('clear').hidden = false;
    return;
  }
  const depot = [r.depot.lat, r.depot.lon];
  r.trips.forEach((t, i) => {
    const color = TRIP_COLORS[i % TRIP_COLORS.length];
    const line = [depot, ...t.stops.map((s) => [s.lat, s.lon]), depot];
    L.polyline(line, { color, weight: 3, opacity: 0.85, dashArray: '6 6' }).addTo(routeLayer);
    t.stops.forEach((s) => L.marker([s.lat, s.lon], {
      icon: L.divIcon({ className: '', html: `<div class="stop-num">${s.rank}</div>`, iconSize: [22, 22] }),
      interactive: false,
    }).addTo(routeLayer));
  });
  out.innerHTML = `<p class="summary">${r.bins_collected} bacs sur ${r.bins_total}, ${km(r.total_km)}.
    ${r.saving_pct > 0 ? `${r.saving_pct} % de moins qu’une tournée fixe de ${km(r.fixed_round_km)}.` : ''}</p>` +
    r.trips.map((t, i) => `<div class="trip"><span><span class="swatch" style="background:${TRIP_COLORS[i % 3]}"></span>Tournée ${i + 1}, ${t.stops.length} arrêts</span><span>${km(t.distance_km)}, ${t.load_l} L</span></div>`).join('');
  $('clear').hidden = false;
}

$('threshold').addEventListener('input', (e) => { $('thr-out').textContent = `${e.target.value} %`; });
$('plan').addEventListener('click', planRoute);
$('clear').addEventListener('click', () => { routeLayer.clearLayers(); $('plan-result').innerHTML = ''; $('clear').hidden = true; });
$('bins').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-id]');
  if (btn) select(btn.dataset.id);
});

refresh();
setInterval(refresh, 3000);
