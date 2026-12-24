// Историческая карта: границы на выбранный год + события рядом с этим годом.
// Связь с лентой (app.js) — через события окна:
//   hm:select {id, year}  — на ленте выбрали событие → карта прыгает к его году
//   hm:year   {year}      — меняется год (ползунок карты или клик по шкале ленты)
//   hm:pick   {id}        — на карте нажали на точку события → лента открывает карточку
const get = p => fetch(p).then(r => { if (!r.ok) throw new Error(p + ': ' + r.status); return r.json(); });
const [INDEX, EVENTS, REGIONS, RU, POL, COUNTRIES] = await Promise.all([
  get('data/maps/index.json'), get('data/events.json'), get('data/regions.json'), get('data/names_ru.json'),
  get('data/polities.json').catch(() => ({})), get('data/countries.json').catch(() => [])
]);
const EV = Object.fromEntries(EVENTS.map(e => [e.id, e]));
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Карточка государства/народа по названию из набора карт; «same» — ссылка на общую карточку
const polity = n => { const p = POL[n]; if (!p) return null; return p.same ? { ...POL[p.same], note: p.note } : p; };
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
  for (const f of features) { f._a = path.area(f); f._c = path.centroid(f); }
  labels();
  hideTip();
}

// Подписи: самые крупные области, видимые в окне при текущем масштабе (чем ближе — тем больше подписей)
function labels() {
  if (!W) return;
  const t = d3.zoomTransform(svg.node());
  const inView = f => { const [x, y] = t.apply(f._c); return x > 0 && x < W && y > 0 && y < H - 60; };
  const big = features.filter(f => f.properties.NAME && f._a * k * k > 2200 && isFinite(f._c[0]) && inView(f))
    .sort((a, b) => b._a - a._a).slice(0, 40);
  gLbl.selectAll('text').data(big, f => f.properties.NAME + f._c).join('text')
    .attr('class', 'lbl')
    .attr('transform', f => `translate(${f._c[0]},${f._c[1]})`)
    .style('font-size', `${11 / k}px`).style('stroke-width', `${3 / k}px`)
    .text(f => { const n = ruName(f.properties.NAME); return n.length > 26 ? n.slice(0, 25) + '…' : n; });
}

function showTip(f, el) {
  gLand.selectAll('.c').classed('on', false); d3.select(el).classed('on', true);
  const p = f.properties, n = p.NAME;
  if (!n) { tip.innerHTML = 'Нет данных о государстве или народе'; tip.classList.add('on'); return; }
  const owner = p.SUBJECTO && p.SUBJECTO !== n ? p.SUBJECTO : p.PARTOF && p.PARTOF !== n ? p.PARTOF : null;
  const c = polity(n);
  const own = owner ? `<small>В составе / под властью: ${esc(ruName(owner))}</small>` : '';
  const when = `<small>карта на ${fmt(snapshotFor(year).year)}</small>`;
  curF = f;
  if (!c) {
    tip.className = 'on';
    tip.innerHTML = `<b>${esc(ruName(n))}</b>${RU[n] ? '' : '<small>название пока не переведено</small>'}${own}${when}<small>Подробной карточки пока нет</small><button class="zoomin">Приблизить</button>`;
    return;
  }
  const evs = (c.events || []).filter(i => EV[i]).sort((a, b) => EV[a].year - EV[b].year);
  tip.className = 'on card';
  tip.innerHTML = `<button class="cx" aria-label="Закрыть">×</button><div class="k">${esc(c.kind || '')} · ${esc(c.years || '')}</div><h3>${esc(c.ru || ruName(n))}</h3>${own}${when}`
    + (c.note ? `<div class="note">${esc(c.note)}</div>` : '') + `<p>${esc(c.text)}</p>`
    + (evs.length ? `<div class="t">События</div><div class="rel">${evs.map(i => `<button data-id="${i}"><b>${esc(EV[i].date)}</b> · ${esc(EV[i].title)}</button>`).join('')}</div>` : '')
    + `<div class="t">Источники</div>${(c.sources || []).length ? `<ul>${c.sources.map(x => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a></li>`).join('')}</ul>` : '<small>Источник ещё не добавлен</small>'}`
    + `<button class="zoomin">Приблизить</button>`;
}
function hideTip() { tip.className = ''; curF = null; gLand.selectAll('.c').classed('on', false); }
let curF = null;
tip.addEventListener('click', ev => {
  ev.stopPropagation();
  const b = ev.target.closest('button'); if (!b) return;
  if (b.dataset.id) dispatchEvent(new CustomEvent('hm:pick', { detail: { id: b.dataset.id } }));
  else if (b.classList.contains('cx')) hideTip();
  else if (b.classList.contains('zoomin') && curF) { const f = curF; hideTip(); zoomToBounds(path.bounds(f)); }
});

// Масштаб «мир → регион → страна»: подогнать окно под прямоугольник на карте
function zoomToBounds([[x0, y0], [x1, y1]], maxK = 14) {
  const h = H - 104, kk = Math.min(maxK, Math.max(1, 0.9 / Math.max((x1 - x0) / W, (y1 - y0) / h)));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  svg.transition().duration(750).call(zoom.transform, d3.zoomIdentity.translate(W / 2 - cx * kk, h / 2 - cy * kk).scale(kk));
}
function regionBounds(id) {
  const r = id.startsWith('c:') ? COUNTRIES.find(x => x.id === id.slice(2)) : REGIONS.find(x => x.id === id); if (!r || !r.bbox) return null;
  const [w, s, e, n] = r.bbox, pts = [];
  for (let i = 0; i <= 8; i++) { const lo = w + (e - w) * i / 8; pts.push(proj([lo, s]), proj([lo, n])); }
  for (let i = 0; i <= 8; i++) { const la = s + (n - s) * i / 8; pts.push(proj([w, la]), proj([e, la])); }
  const ok = pts.filter(Boolean);
  return [[d3.min(ok, p => p[0]), d3.min(ok, p => p[1])], [d3.max(ok, p => p[0]), d3.max(ok, p => p[1])]];
}
let region = null;
addEventListener('hm:region', e => {
  region = e.detail.id; hideTip();
  const b = region && regionBounds(region);
  if (b) zoomToBounds(b, region.startsWith('c:') ? 10 : 6); else svg.transition().duration(750).call(zoom.transform, d3.zoomIdentity);
  drawMarkers();
});

// События «рядом» с выбранным годом: окно по той же сжатой шкале, плюс выбранное событие
function drawMarkers() {
  if (!W) return;
  const u = U(Math.min(year, 2026));
  const ok = e => !themes.length || (e.themes || []).some(t => themes.includes(t));
  const win = region ? 0.05 : 0.025;   // в режиме региона окно шире: событий меньше, а места больше
  const near = EVENTS.filter(e => e.id === sel || (ok(e) && (!region || (region.startsWith('c:') ? (e.countries || []).includes(region.slice(2)) : e.region === region)) && Math.abs(U(e.year) - u) < win && e.year <= year + 5));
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
}).on('end', labels);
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
