// Историческая карта: границы на выбранный год + события рядом с этим годом.
// Связь с лентой (app.js) — через события окна:
//   hm:select {id, year}  — на ленте выбрали событие → карта прыгает к его году
//   hm:year   {year}      — меняется год (ползунок карты или клик по шкале ленты)
//   hm:pick   {id}        — на карте нажали на точку события → лента открывает карточку
const get = p => fetch(p).then(r => { if (!r.ok) throw new Error(p + ': ' + r.status); return r.json(); });
const [INDEX, EVENTS, REGIONS, RU] = await Promise.all([
  get('data/maps/index.json'), get('data/events.json'), get('data/regions.json'), get('data/names_ru.json')
]);
const COLOR = Object.fromEntries(REGIONS.map(r => [r.id, r.color]));

// Та же шкала времени, что и у ленты: древность сжата, новое время растянуто
const L0 = Math.log10(12050), L1 = Math.log10(24);
const U = y => (L0 - Math.log10(2050 - y)) / (L0 - L1);
const Uinv = u => 2050 - 10 ** (L0 - u * (L0 - L1));
const roundYear = y => y < -1000 ? Math.round(y / 100) * 100 : y < 1000 ? Math.round(y / 10) * 10 : Math.round(y);
const fmt = y => y < 0 ? `${-y} до н.э.` : `${y} г.`;

const $ = s => document.querySelector(s);
const box = $('#map'), slider = $('#slider'), tip = $('#tip');
const svg = d3.select(box).append('svg');
const root = svg.append('g');
const gSea = root.append('g'), gLand = root.append('g'), gLbl = root.append('g'), gMk = root.append('g');
const proj = d3.geoNaturalEarth1();
const path = d3.geoPath(proj);
let themes = [], W = 0, H = 0, k = 1, year = 1492, sel = null, shownFile = null, features = [];
const cache = new Map();

const ruName = n => RU[n] || n;
const hue = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const isDark = () => { const t = document.documentElement.dataset.theme; return t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches); };
const fill = f => {
  const n = f.properties.NAME;
  if (!n) return 'var(--land)';
  const owner = f.properties.SUBJECTO || f.properties.PARTOF || n;   // колонии красим цветом метрополии
  return `hsl(${hue(owner)} ${isDark() ? '35%' : '45%'} ${isDark() ? '32%' : '74%'})`;
};

function snapshotFor(y) {
  let best = INDEX[0];
  for (const s of INDEX) if (s.year <= y) best = s;
  return best;
}

function size() {
  const r = box.getBoundingClientRect(); W = r.width; H = r.height;
  svg.attr('viewBox', `0 0 ${W} ${H}`);
  proj.fitExtent([[6, 6], [W - 6, H - 104]], { type: 'Sphere' });
  gSea.selectAll('*').remove();
  gSea.append('path').datum({ type: 'Sphere' }).attr('d', path).attr('fill', 'var(--sea)').attr('stroke', 'var(--line)');
  gSea.append('path').datum(d3.geoGraticule10()).attr('d', path).attr('fill', 'none').attr('stroke', 'var(--line)').attr('stroke-width', .4).attr('vector-effect', 'non-scaling-stroke');
  drawLand(); drawMarkers();
}

async function load(file) {
  if (!cache.has(file)) {
    const topo = await get('data/maps/' + file);
    const obj = topo.objects[Object.keys(topo.objects)[0]];
    // d3-geo считает внешним кольцом то, что идёт по часовой стрелке; если полигон
    // «вывернут» (площадь больше полусферы), переворачиваем кольца
    const fs = topojson.feature(topo, obj).features.filter(f => f.geometry);
    for (const f of fs) {
      const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      for (const poly of polys) if (d3.geoArea({ type: 'Polygon', coordinates: poly }) > 2 * Math.PI) poly.forEach(r => r.reverse());
    }
    cache.set(file, fs);
  }
  return cache.get(file);
}

async function setYear(y, from) {
  year = Math.round(y); window.hmYear = year;
  slider.value = Math.round(U(Math.min(year, 2026)) * 1000);
  const snap = snapshotFor(year);
  $('#yrv').textContent = fmt(year);
  $('#yrs').textContent = `границы на ${fmt(snap.year)}`;
  if (from !== 'timeline') dispatchEvent(new CustomEvent('hm:year', { detail: { year, from: 'map' } }));
  if (snap.file !== shownFile) {
    const f = await load(snap.file);
    if (snapshotFor(year).file !== snap.file) return;   // пока грузили, год уже сменили
    shownFile = snap.file; features = f; drawLand();
  }
  drawMarkers();
}

function drawLand() {
  if (!W) return;
  gLand.selectAll('path').data(features).join('path')
    .attr('class', 'c').attr('d', path).attr('fill', fill)
    .on('click', (ev, f) => { ev.stopPropagation(); showTip(f, ev.currentTarget); });
  const big = features.filter(f => f.properties.NAME && path.area(f) > 2200)
    .sort((a, b) => path.area(b) - path.area(a)).slice(0, 40);
  gLbl.selectAll('text').data(big, f => f.properties.NAME).join('text')
    .attr('class', 'lbl')
    .attr('transform', f => { const [x, y] = path.centroid(f); return `translate(${x},${y})`; })
    .style('font-size', `${11 / k}px`).style('stroke-width', `${3 / k}px`)
    .text(f => { const n = ruName(f.properties.NAME); return n.length > 26 ? n.slice(0, 25) + '…' : n; });
  hideTip();
}

function showTip(f, el) {
  gLand.selectAll('.c').classed('on', false); d3.select(el).classed('on', true);
  const p = f.properties, n = p.NAME;
  if (!n) { tip.innerHTML = 'Нет данных о государстве или народе'; tip.classList.add('on'); return; }
  const owner = p.SUBJECTO && p.SUBJECTO !== n ? p.SUBJECTO : p.PARTOF && p.PARTOF !== n ? p.PARTOF : null;
  tip.innerHTML = `<b></b>${RU[n] ? '' : '<small>название пока не переведено</small>'}${owner ? '<small class="o"></small>' : ''}<small>карта на ${fmt(snapshotFor(year).year)}</small>`;
  tip.querySelector('b').textContent = ruName(n);
  if (owner) tip.querySelector('.o').textContent = 'В составе / под властью: ' + ruName(owner);
  tip.classList.add('on');
}
function hideTip() { tip.classList.remove('on'); gLand.selectAll('.c').classed('on', false); }

// События «рядом» с выбранным годом: окно по той же сжатой шкале, плюс выбранное событие
function drawMarkers() {
  if (!W) return;
  const u = U(Math.min(year, 2026));
  const ok = e => !themes.length || (e.themes || []).some(t => themes.includes(t));
  const near = EVENTS.filter(e => e.id === sel || (ok(e) && Math.abs(U(e.year) - u) < 0.025 && e.year <= year + 5));
  const pts = near.map(e => ({ e, p: proj([e.lon, e.lat]) })).filter(d => d.p);
  gMk.selectAll('g.m').data(pts, d => d.e.id).join(
    enter => { const g = enter.append('g').attr('class', 'm'); g.append('circle').attr('class', 'mk'); return g; }
  ).attr('transform', d => `translate(${d.p[0]},${d.p[1]}) scale(${1 / k})`)
    .each(function (d) {
      const g = d3.select(this), on = d.e.id === sel;
      g.select('.mk').attr('r', on ? 8 : 6).attr('fill', COLOR[d.e.region] || '#888')
        .on('click', ev => { ev.stopPropagation(); dispatchEvent(new CustomEvent('hm:pick', { detail: { id: d.e.id } })); });
      g.selectAll('.ring').data(on ? [1] : []).join('circle').attr('class', 'ring').attr('r', 14).attr('stroke', COLOR[d.e.region]);
      g.selectAll('title').data([1]).join('title').text(`${d.e.date} · ${d.e.title}`);
    });
}

const zoom = d3.zoom().scaleExtent([1, 14]).on('zoom', ev => {
  k = ev.transform.k; root.attr('transform', ev.transform);
  gLbl.selectAll('text').style('font-size', `${11 / k}px`).style('stroke-width', `${3 / k}px`);
  drawMarkers();
});
svg.call(zoom).on('click', hideTip);

function flyTo(e) {
  const p = proj([e.lon, e.lat]); if (!p) return;
  const t = d3.zoomTransform(svg.node()), kk = Math.max(t.k, 2.5);
  svg.transition().duration(700).call(zoom.transform, d3.zoomIdentity.translate(W / 2 - p[0] * kk, (H - 104) / 2 - p[1] * kk).scale(kk));
}

slider.addEventListener('input', () => setYear(roundYear(Uinv(slider.value / 1000))));
addEventListener('hm:year', e => { if (e.detail.from !== 'map') setYear(e.detail.year, 'timeline'); });
addEventListener('hm:select', e => {
  sel = e.detail.id;
  if (!sel) { drawMarkers(); return; }
  const ev = EVENTS.find(x => x.id === sel);
  setYear(ev.year, 'timeline').then(() => flyTo(ev));
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', drawLand);
new MutationObserver(drawLand).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
addEventListener('hm:filter', e => { themes = e.detail.themes; drawMarkers(); });
const ro = new ResizeObserver(size); ro.observe(box);

await setYear(1492);
