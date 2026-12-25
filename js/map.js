// Вкладка «Карта»: границы на год ползунка и события рядом с этим годом.
// Нажатие на точку открывает подробности, но год НЕ меняет: точки всегда показывают время ползунка.
import { EVENTS, PEOPLE, REGIONS, COUNTRIES, EV, PP, RG, S, $, esc, fmtYear, on, setYear, select, passE, get, dayEvent, showOnMap } from './core.js?v=202612252128';

const [INDEX, RU, POL] = await Promise.all([get('data/maps/index.json'), get('data/names_ru.json'), get('data/polities.json').catch(() => ({}))]);
const polity = n => { const p = POL[n]; if (!p) return null; return p.same ? { ...POL[p.same], note: p.note } : p; };

// та же сжатая шкала, что у хронологии: древность короче, новое время длиннее
const L0 = Math.log10(12050), L1 = Math.log10(24);
const U = y => (L0 - Math.log10(2050 - y)) / (L0 - L1);
const Uinv = u => 2050 - 10 ** (L0 - u * (L0 - L1));
const roundYear = y => y < -1000 ? Math.round(y / 100) * 100 : y < 1000 ? Math.round(y / 10) * 10 : Math.round(y);

const box = $('#map'), slider = $('#slider');
const svg = d3.select(box).append('svg');
const root = svg.append('g');
const gSea = root.append('g'), gLand = root.append('g'), gLbl = root.append('g'), gMk = root.append('g');
const proj = d3.geoNaturalEarth1(), path = d3.geoPath(proj);
let W = 0, H = 0, k = 1, shownFile = null, features = [], curPoly = null;
const cache = new Map();
const BAR = () => ($('#timebar').offsetHeight || 64) + 24;   // место под полосой времени

const ruName = n => RU[n] || n;
const hue = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const dark = () => { const t = document.documentElement.dataset.theme; return t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches); };
const fill = f => {
  const n = f.properties.NAME; if (!n) return 'var(--land)';
  const owner = f.properties.SUBJECTO || f.properties.PARTOF || n;   // колонии — цветом метрополии
  return `hsl(${hue(owner)} ${dark() ? '30%' : '40%'} ${dark() ? '30%' : '78%'})`;
};
const snapshotFor = y => { let b = INDEX[0]; for (const s of INDEX) if (s.year <= y) b = s; return b; };

function size() {
  const r = box.getBoundingClientRect(); if (!r.width) return;
  W = r.width; H = r.height;
  svg.attr('viewBox', `0 0 ${W} ${H}`);
  proj.fitExtent([[8, 8], [W - 8, H - BAR()]], { type: 'Sphere' });
  gSea.selectAll('*').remove();
  gSea.append('path').datum({ type: 'Sphere' }).attr('d', path).attr('fill', 'var(--sea)').attr('stroke', 'var(--line)');
  gSea.append('path').datum(d3.geoGraticule10()).attr('d', path).attr('fill', 'none').attr('stroke', 'var(--line)').attr('stroke-width', .4).attr('vector-effect', 'non-scaling-stroke');
  drawLand(); drawMarkers();
}

async function load(file) {
  if (!cache.has(file)) {
    const topo = await get('data/maps/' + file);
    const obj = topo.objects[Object.keys(topo.objects)[0]];
    const fs = topojson.feature(topo, obj).features.filter(f => f.geometry);
    // «вывернутые» полигоны (площадь больше полусферы) переворачиваем
    for (const f of fs) {
      const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      for (const poly of polys) if (d3.geoArea({ type: 'Polygon', coordinates: poly }) > 2 * Math.PI) poly.forEach(r => r.reverse());
    }
    cache.set(file, fs);
  }
  return cache.get(file);
}

// окно событий вокруг года ползунка (по сжатой шкале): только то, что уже произошло к этому году
function windowFor(y) {
  const u = U(Math.min(y, 2026)), win = S.focus ? 0.04 : 0.02;
  return [roundYear(Uinv(Math.max(0, u - win))), y];
}

async function showYear(y) {
  slider.value = Math.round(U(Math.min(y, 2026)) * 1000);
  const snap = snapshotFor(y);
  $('#yrv').textContent = fmtYear(y);
  if (snap.file !== shownFile) {
    const f = await load(snap.file);
    if (snapshotFor(S.year).file !== snap.file) return;   // пока грузили, год уже сменили
    shownFile = snap.file; features = f; drawLand();
  }
  drawMarkers();
}

function drawLand() {
  if (!W) return;
  gLand.selectAll('path').data(features).join('path')
    .attr('class', 'c').attr('d', path).attr('fill', fill)
    .classed('on', f => curPoly && f.properties.NAME === curPoly)
    .on('click', (ev, f) => { ev.stopPropagation(); openPolity(f); });
  for (const f of features) { f._a = path.area(f); f._c = path.centroid(f); }
  labels();
}

// подписи — только крупные области в окне; при приближении подписей больше
function labels() {
  if (!W) return;
  const t = d3.zoomTransform(svg.node());
  const inView = f => { const [x, y] = t.apply(f._c); return x > 0 && x < W && y > 0 && y < H - BAR(); };
  const big = features.filter(f => f.properties.NAME && f._a * k * k > 3200 && isFinite(f._c[0]) && inView(f))
    .sort((a, b) => b._a - a._a).slice(0, 28);
  gLbl.selectAll('text').data(big, f => f.properties.NAME + f._c).join('text')
    .attr('class', 'lbl').attr('transform', f => `translate(${f._c[0]},${f._c[1]})`)
    .style('font-size', `${11 / k}px`).style('stroke-width', `${3 / k}px`)
    .text(f => { const n = ruName(f.properties.NAME); return n.length > 24 ? n.slice(0, 23) + '…' : n; });
}

function openPolity(f) {
  const p = f.properties, n = p.NAME;
  curPoly = n || null; gLand.selectAll('.c').classed('on', d => curPoly && d.properties.NAME === curPoly);
  const snapY = snapshotFor(S.year).year;
  if (!n) { select({ type: 'polity', id: '', html: `<h2>Нет данных</h2><p>Для этой области на карте ${fmtYear(snapY)} нет сведений о государстве или народе.</p>` }); return; }
  const owner = p.SUBJECTO && p.SUBJECTO !== n ? p.SUBJECTO : p.PARTOF && p.PARTOF !== n ? p.PARTOF : null;
  const c = polity(n);
  const own = owner ? `<div class="pl">В составе / под властью: ${esc(ruName(owner))}</div>` : '';
  const when = `<div class="pl">Границы по карте на ${fmtYear(snapY)}</div>`;
  const zoomBtn = `<button class="go" data-act="zoom">Приблизить</button>`;
  let html;
  if (!c) html = `<div class="k">На карте</div><h2>${esc(ruName(n))}</h2>${own}${when}<p class="nos">Подробной карточки пока нет${RU[n] ? '' : ', название не переведено'}.</p>${zoomBtn}`;
  else {
    const evs = (c.events || []).filter(i => EV[i]).sort((a, b) => EV[a].year - EV[b].year);
    html = `<div class="k">${esc(c.kind || '')}${c.years ? ' · ' + esc(c.years) : ''}</div><h2>${esc(c.ru || ruName(n))}</h2>${own}${when}`
      + (c.note ? `<div class="note">${esc(c.note)}</div>` : '') + `<p>${esc(c.text)}</p>${zoomBtn}`
      + (evs.length ? `<div class="t">События</div><div class="rel">${evs.map(i => `<button data-act="event" data-id="${i}"><b>${esc(EV[i].date)}</b> · ${esc(EV[i].title)}</button>`).join('')}</div>` : '')
      + `<div class="t">Источники</div>${(c.sources || []).length ? `<ul class="src">${c.sources.map(x => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a></li>`).join('')}</ul>` : '<div class="nos">Источник ещё не добавлен</div>'}`;
  }
  polyFeature = f;
  select({ type: 'polity', id: n, html });
}
let polyFeature = null;
on('panelAction', ({ act }) => { if (act === 'zoom' && polyFeature) zoomToBounds(path.bounds(polyFeature)); });

// видимая часть карты: без панели справа (большой экран) или шторки снизу (телефон)
function viewRect() {
  const side = document.getElementById('side'), open = side.classList.contains('on');
  const mobile = innerWidth <= 760;
  const w = open && !mobile ? W - side.offsetWidth - 16 : W;
  const h = open && mobile ? H - side.offsetHeight : H - BAR();
  return { w, h: Math.max(120, h) };
}
function zoomToBounds([[x0, y0], [x1, y1]], maxK = 14) {
  const { w, h } = viewRect();
  const kk = Math.min(maxK, Math.max(1, 0.9 / Math.max((x1 - x0) / w, (y1 - y0) / h)));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  svg.transition().duration(750).call(zoom.transform, d3.zoomIdentity.translate(w / 2 - cx * kk, h / 2 - cy * kk).scale(kk));
}
function flyTo(lon, lat) {
  const p = proj([lon, lat]); if (!p) return;
  const { w, h } = viewRect(), kk = Math.max(d3.zoomTransform(svg.node()).k, 2.5);
  svg.transition().duration(700).call(zoom.transform, d3.zoomIdentity.translate(w / 2 - p[0] * kk, h / 2 - p[1] * kk).scale(kk));
}
function regionBounds(id) {
  const r = id.startsWith('c:') ? COUNTRIES.find(x => x.id === id.slice(2)) : REGIONS.find(x => x.id === id); if (!r || !r.bbox) return null;
  const [w, s, e, n] = r.bbox, pts = [];
  for (let i = 0; i <= 8; i++) { const lo = w + (e - w) * i / 8; pts.push(proj([lo, s]), proj([lo, n])); }
  for (let i = 0; i <= 8; i++) { const la = s + (n - s) * i / 8; pts.push(proj([w, la]), proj([e, la])); }
  const ok = pts.filter(Boolean);
  return [[d3.min(ok, p => p[0]), d3.min(ok, p => p[1])], [d3.max(ok, p => p[0]), d3.max(ok, p => p[1])]];
}
function fitFocus() {
  if (!W) return;
  const b = S.focus && regionBounds(S.focus);
  if (b) zoomToBounds(b, S.focus.startsWith('c:') ? 10 : 6); else svg.transition().duration(750).call(zoom.transform, d3.zoomIdentity);
}

function drawMarkers() {
  if (!W) return;
  const [a, b] = windowFor(S.year);
  const selId = S.sel?.type === 'event' ? S.sel.id : null;
  const near = EVENTS.filter(e => passE(e) && e.year >= a && e.year <= b);
  if (selId && !near.some(e => e.id === selId) && EV[selId].year >= a && EV[selId].year <= b) near.push(EV[selId]);
  const snapY = snapshotFor(S.year).year;
  $('#yrs').textContent = `границы на ${fmtYear(snapY)} · ${near.length ? `событий: ${near.length} (${a < 0 ? -a + ' до н.э.' : a}–${S.year < 0 ? -S.year + ' до н.э.' : S.year})` : 'событий рядом нет'}`;
  const pts = near.map(e => ({ id: e.id, kind: 'e', c: RG[e.region]?.color || '#888', t: `${e.date} · ${e.title}`, p: proj([e.lon, e.lat]) }));
  const ps = S.sel?.type === 'person' && PP[S.sel.id];
  if (ps && ps.lat != null) pts.push({ id: ps.id, kind: 'p', c: 'var(--acc)', t: ps.name, p: proj([ps.lon, ps.lat]) });
  gMk.selectAll('g.m').data(pts.filter(d => d.p), d => d.kind + d.id).join(
    enter => { const g = enter.append('g').attr('class', 'm'); g.append('circle').attr('class', 'hit').attr('r', 16); g.append('circle').attr('class', 'mk'); return g; }
  ).attr('transform', d => `translate(${d.p[0]},${d.p[1]}) scale(${1 / k})`)
    .classed('person', d => d.kind === 'p')
    .each(function (d) {
      const g = d3.select(this), onSel = d.id === selId || d.kind === 'p';
      g.select('.mk').attr('r', onSel ? 8 : 6).attr('fill', d.c);
      g.selectAll('.ring').data(onSel ? [1] : []).join('circle').attr('class', 'ring').attr('r', 15).attr('stroke', d.c);
      g.selectAll('title').data([1]).join('title').text(d.t);
      g.on('click', ev => { ev.stopPropagation(); if (d.kind === 'e') select({ type: 'event', id: d.id }); });
    });
}

const zoom = d3.zoom().scaleExtent([1, 14]).on('zoom', ev => {
  k = ev.transform.k; root.attr('transform', ev.transform);
  gLbl.selectAll('text').style('font-size', `${11 / k}px`).style('stroke-width', `${3 / k}px`);
  gMk.selectAll('g.m').attr('transform', d => `translate(${d.p[0]},${d.p[1]}) scale(${1 / k})`);
}).on('end', labels);
svg.call(zoom).on('click', () => { if (S.sel?.type === 'polity') select(null); });
$('#mzIn').onclick = () => svg.transition().duration(300).call(zoom.scaleBy, 1.6);
$('#mzOut').onclick = () => svg.transition().duration(300).call(zoom.scaleBy, 1 / 1.6);
$('#mzAll').onclick = () => svg.transition().duration(600).call(zoom.transform, d3.zoomIdentity);

// ползунок и шаги «‹ ›» — к соседней карте границ
slider.addEventListener('input', () => setYear(roundYear(Uinv(slider.value / 1000)), 'slider'));
const step = d => {
  const ys = INDEX.map(s => s.year).filter(y => y >= -10000);
  const cur = snapshotFor(S.year).year;
  const nx = d > 0 ? ys.find(y => y > S.year) : [...ys].reverse().find(y => y < (S.year > cur ? S.year : cur));
  if (nx != null) setYear(Math.min(nx, 2025), 'step');
};
$('#yPrev').onclick = () => step(-1); $('#yNext').onclick = () => step(1);

on('year', ({ year }) => showYear(year));
on('select', sel => {
  curPoly = sel.type === 'polity' ? sel.id : null;
  gLand.selectAll('.c').classed('on', d => curPoly && d.properties.NAME === curPoly);
  drawMarkers();
});
on('fly', ({ lat, lon }) => { if (lat != null) requestAnimationFrame(() => flyTo(lon, lat)); });
on('filter', drawMarkers);
on('focus', fitFocus);
on('tab', ({ tab }) => { if (tab === 'map') requestAnimationFrame(size); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', drawLand);
new ResizeObserver(size).observe(box);

await showYear(S.year);
// на узком вертикальном экране мир мелкий — сразу приблизим к Евразии
if (W && H / W > 1.3) { const p = proj([60, 35]), kk = 1.9; svg.call(zoom.transform, d3.zoomIdentity.translate(W / 2 - p[0] * kk, (H - BAR()) / 2 - p[1] * kk).scale(kk)); }

// ——— «Событие дня» на карте ———
{
  const box = $('#mapday'), go = $('#mdGo'), key = 'mapday-hidden-' + new Date().toDateString();
  let hiddenToday = false; try { hiddenToday = sessionStorage.getItem(key) === '1'; } catch (e) {}
  const draw = () => {
    const e = dayEvent(EVENTS.filter(passE));
    if (!e || hiddenToday) { box.hidden = true; return; }
    go.dataset.id = e.id; go.innerHTML = `<b>${esc(e.title)}</b> <span>${esc(e.date)}</span>`; box.hidden = false;
  };
  go.onclick = () => showOnMap('event', go.dataset.id);
  $('#mdX').onclick = () => { hiddenToday = true; box.hidden = true; try { sessionStorage.setItem(key, '1'); } catch (e) {} };
  on('filter', draw); draw();
}
