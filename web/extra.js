'use strict';
/* ---------- Analyse ---------- */
const ana = { tab: 'over', data: null, hist: null, plan: null, timer: 0 };
const hue = (i) => `hsl(${(i * 47) % 360} 82% 64%)`;
const sinceTxt = (ts) => ago(Math.max(0, Math.round(Date.now() / 1000 - ts)));

async function loadAna() {
  const [a, h] = await Promise.all([fetch('/api/analytics').then((r) => r.json()), fetch('/api/histories?limit=150').then((r) => r.json())]);
  ana.data = a; ana.hist = h;
  if (ana.tab === 'impact') ana.plan = await fetch(`/api/route?${planQuery(false)}`).then((r) => r.json());
}
function growBars() {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    document.querySelectorAll('#ana-body [data-w]').forEach((i) => { i.style.width = `${i.dataset.w}%`; });
    document.querySelectorAll('#ana-body [data-h]').forEach((i) => { i.style.height = `${i.dataset.h}%`; });
  }));
}
function linesChart() {
  const bins = ana.data.bins, W = 600, H = 200;
  let t0 = Infinity, t1 = -Infinity;
  bins.forEach((b) => { const s = ana.hist[b.id]; if (s && s.length) { t0 = Math.min(t0, s[0][0]); t1 = Math.max(t1, s[s.length - 1][0]); } });
  const paths = bins.map((b, i) => {
    const s = ana.hist[b.id]; if (!s || s.length < 2) return '';
    const d = s.map(([tt, v], k) => `${k ? 'L' : 'M'}${(((tt - t0) / (t1 - t0 || 1)) * W).toFixed(1)},${(H - (v / 100) * H).toFixed(1)}`).join('');
    return `<path data-i="${i}" d="${d}" stroke="${hue(i)}"/>`;
  }).join('');
  const grid = [25, 50, 75].map((v) => `<line x1="0" x2="${W}" y1="${H - (v / 100) * H}" y2="${H - (v / 100) * H}" stroke="rgba(var(--fg),.12)" stroke-dasharray="3 5"/>`).join('');
  return `<svg class="lines" id="lines" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${grid}${paths}</svg>
    <ul class="lgd" id="lgd">${bins.map((b, i) => `<li data-i="${i}"><b style="background:${hue(i)}"></b>${b.name}</li>`).join('')}</ul>`;
}
function renderAna() {
  const el = $('#ana-body'), d = ana.data; if (!d) return;
  document.querySelectorAll('#ana-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === ana.tab));
  if (ana.tab === 'over') {
    const mx = Math.max(0.01, ...d.hours.map((h) => h || 0)), top = [...d.hours.keys()].filter((h) => d.hours[h] != null).sort((a, b) => d.hours[b] - d.hours[a]).slice(0, 3);
    el.innerHTML = `<div><h3>${t('ana_lines')}</h3>${linesChart()}</div>
      <div class="two"><div><h3>${t('ana_zones')}</h3>${d.zones.map((z) => `<div class="hrow"><span>${z.zone || '–'}</span><div class="tr"><i data-w="${z.fill ?? 0}"></i></div><em title="${z.rate ?? '–'} ${t('pph')}">${z.fill == null ? '–' : Math.round(z.fill)} %</em></div>`).join('')}</div>
      <div><h3>${t('ana_hours')}</h3><div class="cols">${d.hours.map((v, h) => `<div class="${top.includes(h) ? 'pk' : ''}" title="${v ?? '–'} ${t('pph')}"><i data-h="${v == null ? 0 : Math.max(4, (v / mx) * 100)}"></i>${h % 3 === 0 ? h : ''}</div>`).join('')}</div></div></div>`;
    const lines = $('#lines'), lgd = $('#lgd');
    lgd.addEventListener('mouseover', (e) => { const li = e.target.closest('li'); if (!li) return; lines.classList.add('hov'); lines.querySelectorAll('path').forEach((p) => p.classList.toggle('hi', p.dataset.i === li.dataset.i)); });
    lgd.addEventListener('mouseleave', () => { lines.classList.remove('hov'); lines.querySelectorAll('path').forEach((p) => p.classList.remove('hi')); });
  } else if (ana.tab === 'rank') {
    const withRate = d.bins.filter((b) => b.rate_pph != null);
    const list = (arr, f) => `<ul class="rank">${arr.slice(0, 5).map((b, i) => `<li><span>${i + 1}</span><span>${b.name}</span><em>${f(b)}</em></li>`).join('')}</ul>`;
    el.innerHTML = `<div class="three"><div><h3>${t('rk_fast')}</h3>${list([...withRate].sort((a, b) => b.rate_pph - a.rate_pph), (b) => `${fmt(b.rate_pph)} ${t('pph')}`)}</div>
      <div><h3>${t('rk_slow')}</h3>${list([...withRate].sort((a, b) => a.rate_pph - b.rate_pph), (b) => `${fmt(b.rate_pph)} ${t('pph')}`)}</div>
      <div><h3>${t('rk_rel')}</h3>${list([...d.bins].sort((a, b) => b.reliability - a.reliability), (b) => `${fmt(b.reliability)} %`)}</div></div>`;
  } else if (ana.tab === 'alerts') {
    el.innerHTML = `<div><h3>${t('al_anoms')}</h3>${d.anomalies.length ? `<ul class="alist">${d.anomalies.map((a) => `<li><i></i><b>${a.name}</b><span>${t(`an_${a.type}`)}, ${sinceTxt(a.since)}</span></li>`).join('')}</ul>` : `<p class="empty">${t('al_none')}</p>`}</div>
      <div><h3>${t('al_reps')}</h3>${d.reports.length ? `<ul class="alist">${d.reports.map((r) => { const b = d.bins.find((x) => x.id === r.bin_id); return `<li><i style="background:var(--accent)"></i><b>${b ? b.name : r.bin_id}</b><span>${t(`rk_${r.kind}`)}${r.message ? `, ${r.message.replace(/</g, '&lt;')}` : ''}, ${sinceTxt(r.ts)}</span></li>`; }).join('')}</ul>` : `<p class="empty">${t('al_none')}</p>`}</div>`;
  } else if (ana.tab === 'impact') {
    const p = ana.plan; if (!p) return;
    const i = p.impact, c = (state.meta && state.meta.costs) || { fuel_l_per_100km: 32, fcfa_per_l: 700, co2_kg_per_l: 2.68 };
    el.innerHTML = `<div class="cards"><div class="c"><span class="odo" id="m-km"></span><small>${t('imp_saved_km')}</small></div><div class="c"><span class="odo" id="m-l"></span><small>${t('imp_fuel')}</small></div>
      <div class="c"><span class="odo" id="m-co2"></span><small>${t('imp_co2')}</small></div><div class="c"><span class="odo" id="m-f"></span><small>${t('imp_fcfa')}</small></div></div>
      <div><h3>${t('imp_year')}</h3><div class="cards" style="grid-template-columns:repeat(2,1fr)"><div class="c"><span class="odo" id="y-f"></span><small>FCFA</small></div><div class="c"><span class="odo" id="y-c"></span><small>kg CO₂</small></div></div></div>
      <p class="note">${t('imp_assump', { f: c.fuel_l_per_100km, p: c.fcfa_per_l, c: c.co2_kg_per_l })}</p>`;
    setTimeout(() => { odo($('#m-km'), i.saved_km); odo($('#m-l'), i.fuel_saved_l); odo($('#m-co2'), i.co2_saved_kg); odo($('#m-f'), i.saved_fcfa); odo($('#y-f'), i.annual_saved_fcfa); odo($('#y-c'), i.annual_co2_kg); }, 120);
  } else {
    el.innerHTML = `<div class="exports"><a href="/api/export/bins.csv" download>${t('ex_bins')}</a><a href="/api/export/readings.csv?hours=24" download>${t('ex_read')}</a><a href="/api/export/report.pdf" download>${t('ex_pdf')}</a></div>`;
  }
  growBars();
}
async function openAna(tab) {
  if (tab) ana.tab = tab;
  $('#ana').hidden = false; clearInterval(ana.timer);
  try { await loadAna(); renderAna(); } catch (e) { /* ignoré */ }
  ana.timer = setInterval(async () => { if (!$('#ana').hidden && ana.tab !== 'export') { try { await loadAna(); if (!document.querySelector('#ana-body:hover')) renderAna(); } catch (e) { /* ignoré */ } } }, 9000);
}
function closeAna() { $('#ana').hidden = true; clearInterval(ana.timer); }
$('#b-ana').addEventListener('click', () => ($('#ana').hidden ? openAna() : closeAna()));
$('#ana-x').addEventListener('click', closeAna);
$('#ana-tabs').addEventListener('click', async (e) => { const b = e.target.closest('button'); if (!b) return; ana.tab = b.dataset.tab; try { await loadAna(); renderAna(); } catch (x) { /* ignoré */ } });
document.addEventListener('langchange', () => { renderAna(); if (state.presenting) showStep(pres.i); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAna(); });

/* ---------- Mode présentation ---------- */
const pres = { i: 0, paused: false, t0: 0, timer: 0 };
function overview(extra = {}) {
  const bins = state.bins; if (!bins.length) return;
  const bb = bins.reduce((b, x) => b.extend([x.lon, x.lat]), new maplibregl.LngLatBounds([bins[0].lon, bins[0].lat], [bins[0].lon, bins[0].lat]));
  state.depots.forEach((d) => bb.extend([d.lon, d.lat]));
  const mobile = innerWidth <= 900;
  const cam = map.cameraForBounds(bb, { padding: mobile ? { left: 20, right: 20, top: 90, bottom: 260 } : { left: 450, right: 60, top: 100, bottom: 230 } });
  map.flyTo({ center: cam.center, zoom: cam.zoom - 0.1, pitch: 58, bearing: -24, duration: REDUCE ? 0 : 4200, curve: 1.5, essential: true, ...extra });
}
const topBin = (key) => [...state.bins].filter((b) => b.fill_pct != null).sort((a, b) => key(b) - key(a))[0];
const STEPS = [
  { ms: 9000, run() { select(null); clearRoute(); closeAna(); overview(); } },
  { ms: 9000, run() { const b = topBin((x) => x.fill_pct); if (b) select(b.id); } },
  { ms: 10000, run() { select(null); overview(); pulseChain(); state.bins.forEach((b, k) => setTimeout(() => spawnParticle(b.id), k * 280)); pres.burst = setInterval(() => state.bins.forEach((b, k) => setTimeout(() => spawnParticle(b.id), k * 260)), 3600); } },
  { ms: 9000, run() { const b = topBin((x) => x.fill_pct); if (b) select(b.id); } },
  { ms: 9000, run() { const b = topBin((x) => (x.eta_h != null ? 100 - x.eta_h : -1)); if (b) select(b.id); } },
  { ms: 9000, run() { select(null); overview(); openAna('alerts'); } },
  { ms: 20000, run() { closeAna(); $('#start').value = '22'; planRoute(); } },
  { ms: 10000, run() { openAna('impact'); } },
  { ms: 11000, run() { closeAna(); clearRoute(); overview(); } },
];
function showStep(i) {
  clearInterval(pres.burst);
  pres.i = i; pres.t0 = performance.now();
  const n = i + 1;
  $('#cap-n').textContent = `${n} / ${STEPS.length}`; $('#cap-t').textContent = t(`pr${n}_t`); $('#cap-x').textContent = t(`pr${n}_x`);
  $('#cap-prog').style.transition = 'none'; $('#cap-prog').style.width = '0%';
  STEPS[i].run();
}
function startPresentation() {
  if (state.presenting) return;
  state.presenting = true; pres.paused = false; document.body.classList.add('presenting'); $('#cap').hidden = false; $('#pop').hidden = true;
  stopReplayPlay(); $('#rp').value = 1000; setReplay(1000);
  showStep(0);
  pres.timer = setInterval(() => {
    if (pres.paused) { pres.t0 += 100; return; }
    const k = (performance.now() - pres.t0) / STEPS[pres.i].ms;
    $('#cap-prog').style.width = `${Math.min(100, k * 100)}%`;
    if (k >= 1) { if (pres.i < STEPS.length - 1) showStep(pres.i + 1); else { pres.paused = true; } }
  }, 100);
}
function endPresentation() {
  state.presenting = false; clearInterval(pres.timer); clearInterval(pres.burst);
  document.body.classList.remove('presenting'); $('#cap').hidden = true; closeAna(); stopOrbit();
}
$('#b-present').addEventListener('click', startPresentation);
$('#cap-exit').addEventListener('click', endPresentation);
$('#cap-next').addEventListener('click', () => showStep(Math.min(STEPS.length - 1, pres.i + 1)));
$('#cap-prev').addEventListener('click', () => showStep(Math.max(0, pres.i - 1)));
$('#cap-pause').addEventListener('click', () => { pres.paused = !pres.paused; $('#cap-pause').textContent = t(pres.paused ? 'rp_play' : 'pr_pause'); });
addEventListener('keydown', (e) => {
  if (!state.presenting) return;
  if (e.key === 'ArrowRight') $('#cap-next').click(); else if (e.key === 'ArrowLeft') $('#cap-prev').click();
  else if (e.key === ' ') { e.preventDefault(); $('#cap-pause').click(); } else if (e.key === 'Escape') endPresentation();
});

/* ---------- Feuille glissante (mobile) ---------- */
(() => {
  const side = $('#side'), grab = $('#grab');
  let startY = 0, startSy = 0, moved = false, snaps = [], sy = null, lastY = 0, vel = 0;
  const calc = () => { const h = side.offsetHeight; return [h - 128, h * 0.42, 0]; };
  grab.addEventListener('pointerdown', (e) => {
    if (innerWidth > 900) return;
    grab.setPointerCapture(e.pointerId); side.classList.add('drag'); snaps = calc(); startY = lastY = e.clientY; moved = false; vel = 0;
    startSy = sy == null ? snaps[0] : sy;
  });
  grab.addEventListener('pointermove', (e) => {
    if (!side.classList.contains('drag')) return;
    if (Math.abs(e.clientY - startY) > 4) moved = true;
    vel = e.clientY - lastY; lastY = e.clientY;
    sy = Math.max(0, Math.min(snaps[0], startSy + (e.clientY - startY))); side.style.setProperty('--sy', `${sy}px`);
  });
  const end = () => {
    if (!side.classList.contains('drag')) return;
    side.classList.remove('drag');
    if (!moved) { const idx = snaps.findIndex((s) => Math.abs(s - (sy ?? snaps[0])) < 8); sy = snaps[((idx < 0 ? 0 : idx) + 1) % 3]; }
    else { const target = (sy ?? snaps[0]) + vel * 8; sy = snaps.reduce((a, s) => (Math.abs(s - target) < Math.abs(a - target) ? s : a)); }
    side.style.setProperty('--sy', `${sy}px`);
  };
  grab.addEventListener('pointerup', end); grab.addEventListener('pointercancel', end);
  document.getElementById('insp').addEventListener('animationstart', () => { if (innerWidth <= 900) { sy = calc()[0]; side.style.setProperty('--sy', `${sy}px`); } });
})();
