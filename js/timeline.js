// Вкладка «Хронология»: лента событий по регионам (canvas), связи «причина → следствие».
import { REGIONS, EVENTS, ERAS, EV, PP, RG, CN, TH, S, $, esc, on, select, setYear, passE, isDark, filtersActive, booksMatching, bookHTML, lifespan, dayEvent } from './core.js?v=202612252141';

const R = REGIONS.map(r => ({ id: r.id, n: r.name, c: r.color }));
const RI = Object.fromEntries(R.map((r, i) => [r.id, i]));
const E = EVENTS.map(e => ({ id: e.id, y: e.year, r: e.region, t: e.title, eff: e.effects, cause: e.cause, raw: e }));
const EI = Object.fromEntries(E.map(e => [e.id, e]));
const ER = ERAS.map(e => [e.name, e.from, e.to]);
const L0 = Math.log10(12050), L1 = Math.log10(24);
const U = y => (L0 - Math.log10(2050 - y)) / (L0 - L1);
const cv = $('#cv'), ctx = cv.getContext('2d');
let W = 0, H = 0, dpr = 1, v = { a: -.01, b: 1.01 }, showLinks = true, pos = {}, LN = R, LI = RI;
const TOP = 58;
const X = y => (U(y) - v.a) / (v.b - v.a) * W;
const fmt = y => y < 0 ? `${-y} до н.э.` : `${y}`;
const sel = () => S.sel?.type === 'event' ? S.sel.id : null;
const vis = e => passE(e.raw);

function ticks() {
  const r = (a, b, s) => { const o = []; for (let y = a; y <= b; y += s) o.push(y); return o; };
  const lv = [[-10000, -8000, -6000, -4000, -3000, -2000, -1000, 0, 500, 1000, 1500, 1800, 1900, 1950, 2000],
    [...r(-3000, 2000, 500), ...r(1500, 2000, 50)], [...r(-1000, 2000, 100), ...r(1800, 2020, 10)], [...r(0, 2000, 50), ...r(1900, 2025, 5)]];
  const got = [];
  for (const L of lv) for (const y of L) { const x = X(y); if (x < -40 || x > W + 40) continue; if (got.every(g => Math.abs(g.x - x) >= 72)) got.push({ y, x }); }
  return got;
}

function lanes() {
  // при фильтре по стране/региону показываем только дорожки, где есть события
  LN = S.focus || S.themes.size || S.q ? R.filter(r => E.some(e => e.r === r.id && vis(e))) : R;
  if (!LN.length) LN = R;
  LI = Object.fromEntries(LN.map((r, i) => [r.id, i]));
}

function draw() {
  if (!W) return;
  const dk = isDark(), ink = dk ? '#eef1f8' : '#141824', mut = dk ? '#9aa3b8' : '#5b6172', ln = dk ? '#27304a' : '#ddd8cc', bg = dk ? '#0d1220' : '#f6f3ec', alt = dk ? '#111829' : '#efebe2';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  const lh = (H - TOP) / LN.length, SE = sel() && EI[sel()], NR = Math.max(3, Math.min(8, Math.floor(lh / 26)));
  LN.forEach((r, i) => {
    ctx.fillStyle = i % 2 ? alt : bg; ctx.fillRect(0, TOP + i * lh, W, lh);
    if (SE && SE.raw.impact.some(x => x === r.id || x === 'world')) { ctx.fillStyle = R[RI[SE.r]].c + '22'; ctx.fillRect(0, TOP + i * lh, W, lh); }
  });
  ctx.font = '600 11px Manrope,sans-serif'; ctx.textBaseline = 'middle';
  for (const t of ticks()) {
    ctx.strokeStyle = ln; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(t.x, TOP); ctx.lineTo(t.x, H); ctx.stroke();
    ctx.fillStyle = mut; ctx.textAlign = 'center'; ctx.fillText(fmt(t.y), t.x, 12);
  }
  ER.forEach(([n, a, b], i) => {
    const x0 = Math.max(X(a), 0), x1 = Math.min(X(b), W); if (x1 <= x0) return;
    ctx.fillStyle = i % 2 ? (dk ? '#2a3553' : '#e2dbcc') : (dk ? '#1d2640' : '#ebe5d8'); ctx.fillRect(x0, 26, x1 - x0, 24);
    ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.font = '600 12px Manrope,sans-serif';
    if (ctx.measureText(n).width + 10 < x1 - x0) ctx.fillText(n, (x0 + x1) / 2, 38);
  });
  pos = {};
  const rows = LN.map(() => Array(NR).fill(-1e9));
  ctx.font = '600 12px Manrope,sans-serif';
  const sorted = E.filter(e => vis(e) && LI[e.r] != null).sort((a, b) => a.y - b.y), lab = {};
  $('#tlempty').hidden = sorted.length > 0;
  for (const e of sorted) {
    const li = LI[e.r], x = X(e.y), rw = rows[li], tw = ctx.measureText(e.t).width;
    let kk = rw.findIndex(end => x > end); const label = kk >= 0;
    if (kk < 0) kk = rw.indexOf(Math.min(...rw));
    const y = TOP + li * lh + lh * (.28 + kk * .72 / NR);
    pos[e.id] = { x, y }; lab[e.id] = label && x + 12 + tw < W + 200;
    rw[kk] = label ? x + 14 + tw + 8 : Math.max(rw[kk], x + 9);
  }
  const rel = SE ? new Set([SE.id, ...SE.eff, ...SE.cause]) : null;
  if (showLinks || SE) for (const e of sorted) for (const t of e.eff) {
    if (!pos[t]) continue;
    const onn = SE && (e.id === SE.id || t === SE.id); if (SE && !onn) continue;
    const p = pos[e.id], q = pos[t]; if ((p.x < 0 && q.x < 0) || (p.x > W && q.x > W)) continue;
    ctx.strokeStyle = onn ? R[RI[e.r]].c : (dk ? '#ffffff22' : '#00000020'); ctx.lineWidth = onn ? 2.4 : 1.2;
    const mx = (p.x + q.x) / 2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.bezierCurveTo(mx, p.y, mx, q.y, q.x, q.y); ctx.stroke();
    if (onn) { ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.moveTo(q.x - 8, q.y); ctx.lineTo(q.x - 15, q.y - 5); ctx.lineTo(q.x - 15, q.y + 5); ctx.fill(); }
  }
  for (const e of sorted) {
    const { x, y } = pos[e.id]; if (x < -200 || x > W + 20) continue; const c = R[RI[e.r]].c;
    ctx.globalAlpha = rel && !rel.has(e.id) ? .28 : 1;
    ctx.beginPath(); ctx.arc(x, y, e.id === sel() ? 8 : 6, 0, 7); ctx.fillStyle = c; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = bg; ctx.stroke();
    if (e.id === sel()) { ctx.beginPath(); ctx.arc(x, y, 12, 0, 7); ctx.strokeStyle = c; ctx.stroke(); }
    if (lab[e.id] || (rel && rel.has(e.id))) { ctx.fillStyle = ink; ctx.textAlign = 'left'; ctx.font = (e.id === sel() ? '700 ' : '600 ') + '12px Manrope,sans-serif'; ctx.fillText(e.t, x + 11, y); }
    ctx.globalAlpha = 1;
  }
  // год карты
  const x = X(S.year);
  if (x >= 0 && x <= W) { ctx.strokeStyle = dk ? '#ffb454' : '#c2410c'; ctx.lineWidth = 2; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.moveTo(x, 26); ctx.lineTo(x, H); ctx.stroke(); ctx.setLineDash([]); }
  ctx.font = '700 12px Manrope,sans-serif'; ctx.textAlign = 'left';
  LN.forEach((r, i) => {
    const y = TOP + i * lh + 12, tw = ctx.measureText(r.n).width;
    ctx.fillStyle = dk ? '#0d1220e0' : '#f6f3ece6'; ctx.fillRect(4, y - 9, tw + 22, 18);
    ctx.fillStyle = r.c; ctx.beginPath(); ctx.arc(13, y, 4, 0, 7); ctx.fill(); ctx.fillStyle = ink; ctx.fillText(r.n, 22, y);
  });
}

function size() { const r = cv.getBoundingClientRect(); if (!r.width) return; dpr = devicePixelRatio || 1; W = r.width; H = r.height; cv.width = W * dpr; cv.height = H * dpr; draw(); }
new ResizeObserver(size).observe(cv);
new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw);
document.fonts?.ready.then(draw);

function clamp() { let s = v.b - v.a; s = Math.min(Math.max(s, .003), 1.02); if (v.a < -.01) v.a = -.01; v.b = v.a + s; if (v.b > 1.01) { v.b = 1.01; v.a = v.b - s; } }
function zoomAt(f, px) { const u = v.a + px / W * (v.b - v.a), s = (v.b - v.a) * f; v.a = u - px / W * s; v.b = v.a + s; clamp(); draw(); }
function fitVisible() {
  const ys = E.filter(vis).map(e => U(e.y));
  if (ys.length && (S.focus || S.q || S.themes.size)) { const a = Math.min(...ys), b = Math.max(...ys), m = (b - a) * .05 + .01; v = { a: a - m, b: b + m }; clamp(); }
  else v = { a: -.01, b: 1.01 };
}
const yearAt = x => { const u = v.a + x / W * (v.b - v.a); return Math.round(2050 - 10 ** (L0 - u * (L0 - L1))); };

on('select', s => {
  if (s.type === 'event' && EI[s.id] && W) { const u = U(EI[s.id].y); if (u < v.a || u > v.b) { const sp = v.b - v.a; v.a = u - sp * .45; v.b = v.a + sp; clamp(); } }
  draw();
});
on('year', draw);
on('filter', () => { lanes(); fitVisible(); draw(); });
on('tab', ({ tab }) => { if (tab === 'timeline') requestAnimationFrame(size); });

// жесты: перетаскивание, щипок, колёсико
const pts = new Map(); let g = null;
cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.offsetX, y: e.offsetY }); start(); });
function start() {
  const P = [...pts.values()];
  if (P.length === 1) g = { t: 'pan', x: P[0].x, y: P[0].y, a: v.a, b: v.b, moved: false };
  else if (P.length === 2) { const d = Math.abs(P[0].x - P[1].x) || 1, mx = (P[0].x + P[1].x) / 2; g = { t: 'pinch', d, u: v.a + mx / W * (v.b - v.a), s: v.b - v.a, moved: true }; }
}
cv.addEventListener('pointermove', e => {
  if (!pts.has(e.pointerId) || !g) return; pts.set(e.pointerId, { x: e.offsetX, y: e.offsetY }); const P = [...pts.values()];
  if (g.t === 'pan' && P.length === 1) {
    const dx = P[0].x - g.x; if (Math.abs(dx) + Math.abs(P[0].y - g.y) > 6) g.moved = true;
    if (g.moved) { const s = g.b - g.a; v.a = g.a - dx / W * s; v.b = v.a + s; clamp(); draw(); }
  } else if (g.t === 'pinch' && P.length === 2) { const d = Math.abs(P[0].x - P[1].x) || 1, mx = (P[0].x + P[1].x) / 2, s = g.s * g.d / d; v.a = g.u - mx / W * s; v.b = v.a + s; clamp(); draw(); }
});
function end(e) {
  if (!pts.has(e.pointerId)) return; const was = g; pts.delete(e.pointerId);
  if (was && was.t === 'pan' && !was.moved) tap(e.offsetX, e.offsetY);
  g = null; if (pts.size === 1) { start(); g.moved = true; }
}
cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
cv.addEventListener('wheel', e => {
  e.preventDefault();
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { const s = v.b - v.a; v.a += e.deltaX / W * s; v.b = v.a + s; clamp(); draw(); }
  else zoomAt(Math.exp(e.deltaY * .0015), e.offsetX);
}, { passive: false });
function tap(x, y) {
  if (y < 26) { setYear(yearAt(x), 'timeline'); return; }
  if (y <= 50) { for (const [, a, b] of ER) if (x >= X(a) && x <= X(b)) { const ua = U(a), ub = U(b), m = (ub - ua) * .04; v.a = ua - m; v.b = ub + m; clamp(); draw(); return; } }
  let best = null, bd = 22 * 22;
  for (const e of E) { const p = pos[e.id]; if (!p) continue; const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; best = e.id; } }
  select(best && best !== sel() ? { type: 'event', id: best } : null);
}
$('#zi').onclick = () => zoomAt(.6, W / 2); $('#zo').onclick = () => zoomAt(1 / .6, W / 2);
$('#all').onclick = () => { v = { a: -.01, b: 1.01 }; draw(); };
$('#links').onclick = e => { showLinks = !showLinks; e.currentTarget.setAttribute('aria-pressed', showLinks); draw(); };
addEventListener('keydown', e => {
  if (S.tab !== 'timeline' || e.target.tagName === 'INPUT') return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const s = v.b - v.a, d = (e.key === 'ArrowLeft' ? -.1 : .1) * s; v.a += d; v.b += d; clamp(); draw(); }
});
lanes();

// ——— вид «Список»: события текстом по эпохам ———
const elist = $('#elist'), stage = $('#stage');
let mode = 'list';
const CONF = { approximate: 'дата приблизительна', disputed: 'есть разные версии' };
const eraOf = y => ERAS.find(e => y >= e.from && y < e.to) || (y < ERAS[0].from ? ERAS[0] : ERAS[ERAS.length - 1]);
const evWord = n => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? 'событие' : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 'события' : 'событий'; };
// «Событие дня»: каждый день — новое событие (из тех, что подходят под фильтры), плюс кнопка «Случайное»
const firstSentence = t => { const m = t.match(/^.{40,260}?[.!?](?=\s|$)/); return m ? m[0] : t.slice(0, 220) + '…'; };
function dayCard(es) {
  const e = dayEvent(es);
  return `<section class="daycard" style="--c:${RG[e.region]?.color || '#888'}">
    <div class="dk">Событие дня · ${new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}</div>
    <h4>${esc(e.title)} <small>${esc(e.date)}</small></h4>
    <p>${esc(firstSentence(e.text))}</p>
    <div class="dbtn"><button data-day="${e.id}">Подробнее</button><button id="dRand">🎲 Случайное событие</button><button id="dQuiz">🎯 Игра «Угадай год»</button><button id="dOrder">🧩 Игра «Расставь по порядку»</button></div>
  </section>`;
}
function goToCard(id) {
  select({ type: 'event', id });
  const c = elist.querySelector(`.ecard[data-id="${id}"]`); if (!c) return;
  const r = c.getBoundingClientRect(), top = elist.getBoundingClientRect().top;
  elist.scrollTo({ top: elist.scrollTop + r.top - top - 48, behavior: 'smooth' });
  c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash');
}
function renderList() {
  if (mode !== 'list') return;
  const es = EVENTS.filter(passE).sort((a, b) => a.year - b.year);
  const books = booksMatching(passE);
  const selId = S.sel?.type === 'event' ? S.sel.id : null;
  if (!es.length) { elist.innerHTML = `<div class="empty">По этим фильтрам событий нет.${filtersActive() ? ' <button id="eReset">Сбросить фильтры</button>' : ''}</div>`; $('#eReset')?.addEventListener('click', () => $('#fReset').click()); return; }
  const groups = [];
  for (const e of es) { const er = eraOf(e.year); let g = groups[groups.length - 1]; if (!g || g.er !== er) groups.push(g = { er, es: [] }); g.es.push(e); }
  elist.innerHTML = `<div class="ewrap">
    <div class="pcount">${es.length} ${evWord(es.length)} · по времени</div>
    ${dayCard(es)}
    ${books.length ? `<section class="reads"><h3>Что почитать</h3><div class="books row">${books.map(bookHTML).join('')}</div></section>` : ''}
    ${groups.map(g => `<section class="era"><h3>${esc(g.er.name)} <small>${g.er.from < 0 ? -g.er.from + ' до н.э.' : g.er.from} — ${g.er.to < 0 ? -g.er.to + ' до н.э.' : g.er.to}</small></h3>${g.es.map(e => {
      const cn = e.countries.map(c => CN[c]?.name).filter(Boolean);
      const ppl = e.people.map(i => PP[i]?.name).filter(Boolean);
      return `<article class="ecard" data-id="${e.id}" data-y="${e.year}" tabindex="0" role="button" aria-pressed="${e.id === selId}" style="--c:${RG[e.region]?.color || '#888'}">
        <div class="ed"><b>${esc(e.date)}</b> · ${esc(RG[e.region]?.name || '')}${CONF[e.confidence] ? ` · <i>${CONF[e.confidence]}</i>` : ''}</div>
        <h4>${esc(e.title)}</h4>
        ${e.place || cn.length ? `<div class="ep">${esc([e.place, cn.join(', ')].filter(Boolean).join(' · '))}</div>` : ''}
        <p>${esc(e.text)}</p>
        <div class="ef">
          ${e.themes.map(t => `<span class="tg" style="--t:${TH[t]?.color}">${esc(TH[t]?.name || t)}</span>`).join('')}
          ${ppl.length ? `<span class="em">Люди: ${esc(ppl.join(', '))}</span>` : ''}
          ${e.cause.length ? `<span class="em">Причины: ${e.cause.length}</span>` : ''}${e.effects.length ? `<span class="em">Последствия: ${e.effects.length}</span>` : ''}
          <span class="em">Источников: ${e.sources.length}</span>
          <span class="more">Подробнее →</span>
        </div></article>`; }).join('')}</section>`).join('')}</div>`;
}
elist.addEventListener('click', e => {
  const d = e.target.closest('[data-day]'); if (d) return goToCard(d.dataset.day);
  if (e.target.closest('#dQuiz')) return startQuiz();
  if (e.target.closest('#dOrder')) return startOrder();
  if (e.target.closest('#dRand')) { const es = EVENTS.filter(passE); return goToCard(es[Math.floor(Math.random() * es.length)].id); }
});
elist.addEventListener('click', e => { if (e.target.closest('a,.daycard')) return; const c = e.target.closest('.ecard'); if (c) select({ type: 'event', id: c.dataset.id }); });
elist.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('ecard')) { e.preventDefault(); select({ type: 'event', id: e.target.dataset.id }); } });
function setMode(m) {
  mode = m; $('#tlList').setAttribute('aria-pressed', m === 'list'); $('#tlGraph').setAttribute('aria-pressed', m === 'graph');
  elist.hidden = m !== 'list'; stage.hidden = m !== 'graph'; document.body.dataset.tlmode = m;
  if (m === 'graph') requestAnimationFrame(size); else renderList();
}
$('#tlList').onclick = () => setMode('list'); $('#tlGraph').onclick = () => setMode('graph');
on('filter', renderList);
on('select', s => elist.querySelectorAll('.ecard').forEach(c => c.setAttribute('aria-pressed', s.type === 'event' && c.dataset.id === s.id)));
setMode('list');

// ——— выбор даты: перейти к году или эпохе ———
const yjIn = $('#yjIn'), yjEra = $('#yjEra'), yjEras = $('#yjEras');
yjEras.innerHTML += ERAS.map(e => `<option value="${e.from}">${esc(e.name)}</option>`).join('');
const showYearInForm = y => { if (document.activeElement === yjIn) return; yjIn.value = Math.abs(y) || 1; yjEra.value = y < 0 ? '-1' : '1'; };
function jumpTo(y) {
  y = Math.max(-12000, Math.min(2026, Math.round(y)));
  setYear(y, 'tljump');
  if (mode === 'list') {
    const cards = [...elist.querySelectorAll('.ecard')];
    if (!cards.length) return;
    const c = cards.find(x => +x.dataset.y >= y) || cards[cards.length - 1];
    // прокручиваем только список, чтобы панель с выбором даты не уезжала
    const top = elist.scrollTop + c.getBoundingClientRect().top - elist.getBoundingClientRect().top - 48;
    elist.scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash');
  } else {
    const u = U(y), sp = v.b - v.a; v.a = u - sp / 2; v.b = v.a + sp; clamp(); draw();
  }
}
$('#yj').addEventListener('submit', e => {
  e.preventDefault();
  const n = parseInt(yjIn.value, 10); if (!n) { yjIn.focus(); return; }
  jumpTo(n * +yjEra.value); yjIn.blur();
});
yjEras.addEventListener('change', () => { if (yjEras.value === '') return; const y = +yjEras.value; showYearInForm(y); jumpTo(y); yjEras.value = ''; });
on('year', ({ year }) => showYearInForm(year));
showYearInForm(S.year);

// ——— игра «Угадай год»: 10 вопросов по событиям, подходящим под фильтры ———
const quiz = $('#quiz');
const qs = { n: 0, ok: 0, cur: null, pool: [] };
const fmtQ = y => y < 0 ? `${-y} до н.э.` : `${y} г.`;
const hideYears = s => s.replace(/\b\d{3,5}\b/g, '…');
function options(e) {
  const others = [...new Set(EVENTS.map(x => x.year).filter(y => Math.abs(y - e.year) >= Math.max(8, (2030 - e.year) * 0.08)))];
  const near = others.sort((a, b) => Math.abs(a - e.year) - Math.abs(b - e.year)).slice(0, 8);
  const pick = []; while (pick.length < 3 && near.length) pick.push(near.splice(Math.floor(Math.random() * near.length), 1)[0]);
  return [e.year, ...pick].sort(() => Math.random() - 0.5);
}
function ask() {
  if (qs.n >= 10 || !qs.pool.length) return finish();
  const e = qs.cur = qs.pool.pop(); qs.n++;
  const sent = (e.text.match(/^.{40,260}?[.!?](?=\s|$)/) || [e.text.slice(0, 200)])[0];
  quiz.querySelector('.qbody').innerHTML = `<div class="qk">Вопрос ${qs.n} из 10 · верно: ${qs.ok}</div>
    <h3>${esc(e.title)}</h3><p class="qp">${esc(hideYears(sent))}</p>
    <div class="qopts">${options(e).map(y => `<button data-y="${y}">${fmtQ(y)}</button>`).join('')}</div><div class="qres"></div>`;
}
function finish() {
  const r = qs.ok >= 8 ? 'Отлично! Вы знаток истории.' : qs.ok >= 5 ? 'Хороший результат!' : 'Есть куда расти — попробуйте ещё раз.';
  quiz.querySelector('.qbody').innerHTML = `<h3>Итог: ${qs.ok} из ${qs.n}</h3><p>${r}</p><div class="qnav"><button class="qshare" data-text="${esc(`Я угадал(а) ${qs.ok} из ${qs.n} в игре «Угадай год»`)}">Поделиться</button><button id="qAgain">Сыграть ещё</button></div>`;
}
function startQuiz() {
  const pool = EVENTS.filter(passE).sort(() => Math.random() - 0.5);
  Object.assign(qs, { n: 0, ok: 0, pool: pool.slice(0, 10) });
  quiz.dataset.game = 'year'; quiz.showModal(); ask();
}
quiz.addEventListener('click', ev => {
  if (ev.target === quiz || ev.target.closest('.qx')) return quiz.close();
  if (ev.target.closest('.qshare')) return share(ev.target.closest('.qshare'));
  if (ev.target.closest('#qAgain')) return quiz.dataset.game === 'order' ? startOrder() : startQuiz();
  if (quiz.dataset.game === 'order') return orderClick(ev);
  if (ev.target.closest('#qNext')) return ask();
  if (ev.target.closest('#qMore')) { const id = qs.cur.id; quiz.close(); return select({ type: 'event', id }); }
  const b = ev.target.closest('.qopts button'); if (!b || quiz.querySelector('.qopts.done')) return;
  const e = qs.cur, right = +b.dataset.y === e.year;
  if (right) qs.ok++;
  quiz.querySelector('.qopts').classList.add('done');
  quiz.querySelectorAll('.qopts button').forEach(x => x.classList.toggle('ok', +x.dataset.y === e.year));
  if (!right) b.classList.add('bad');
  quiz.querySelector('.qres').innerHTML = `<p><b>${right ? 'Верно!' : 'Не угадали.'}</b> ${esc(e.title)} — ${esc(e.date)}.</p>
    <div class="qnav"><button id="qMore">Читать о событии</button><button id="qNext">${qs.n >= 10 ? 'Итог' : 'Дальше →'}</button></div>`;
});

// ——— поделиться результатом ———
async function share(btn) {
  const url = location.origin + location.pathname + '#timeline';
  const text = btn.dataset.text + ' — «История человечества»';
  try { if (navigator.share) { await navigator.share({ title: 'История человечества', text, url }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text + ' ' + url); btn.textContent = 'Скопировано ✓'; } catch (e) { prompt('Скопируйте ссылку:', text + ' ' + url); }
}

// ——— игра «Расставь по порядку»: 5 событий, нажимайте от самого раннего к самому позднему ———
const og = { items: [], picked: [], round: 0, total: 0 };
function startOrder() {
  quiz.dataset.game = 'order'; Object.assign(og, { round: 0, total: 0 }); quiz.showModal(); orderRound();
}
function orderRound() {
  const pool = EVENTS.filter(passE).sort(() => Math.random() - 0.5), items = [];
  for (const e of pool) { if (items.every(x => Math.abs(x.year - e.year) >= 5)) items.push(e); if (items.length === 5) break; }
  if (items.length < 3) { quiz.querySelector('.qbody').innerHTML = '<h3>Мало событий</h3><p>Для этой игры нужно больше событий — ослабьте фильтры.</p>'; return; }
  Object.assign(og, { items, picked: [] }); og.round++; drawOrder();
}
function drawOrder(checked) {
  const sorted = [...og.items].sort((a, b) => a.year - b.year);
  quiz.querySelector('.qbody').innerHTML = `<div class="qk">Раунд ${og.round} из 3 · очки: ${og.total}</div>
    <h3>Расставьте по порядку</h3><p class="qp">Нажимайте на события от самого раннего к самому позднему. Повторное нажатие отменяет выбор.</p>
    <div class="olist">${(checked ? sorted : og.items).map(e => { const i = og.picked.indexOf(e.id), pos = sorted.indexOf(e);
      const cls = checked ? (i === pos ? 'ok' : 'bad') : (i >= 0 ? 'on' : '');
      return `<button class="oitem ${cls}" data-id="${e.id}"><span class="on">${i >= 0 ? i + 1 : ''}</span><span class="ot">${esc(e.title)}${checked ? `<small>${esc(e.date)}${i !== pos ? ` · вы поставили на ${i + 1}-е место` : ' · верно'}</small>` : ''}</span></button>`; }).join('')}</div>
    <div class="qres">${checked ? `<p><b>${checked} из ${og.items.length}</b> на своих местах.</p>` : ''}</div>
    <div class="qnav">${checked ? (og.round >= 3 ? '<button id="oEnd">Итог</button>' : '<button id="oNext">Следующий раунд →</button>')
      : `<button id="oCheck" ${og.picked.length === og.items.length ? '' : 'disabled'}>Проверить</button>`}</div>`;
}
function orderClick(ev) {
  if (ev.target.closest('#oNext')) return orderRound();
  if (ev.target.closest('#oEnd')) {
    const max = og.round * 5, r = og.total >= max * 0.8 ? 'Превосходно!' : og.total >= max * 0.5 ? 'Неплохо!' : 'Попробуйте ещё раз — с каждым разом проще.';
    quiz.querySelector('.qbody').innerHTML = `<h3>Итог: ${og.total} из ${max}</h3><p>${r}</p><div class="qnav"><button class="qshare" data-text="${esc(`Я набрал(а) ${og.total} из ${max} в игре «Расставь по порядку»`)}">Поделиться</button><button id="qAgain">Сыграть ещё</button></div>`;
    return;
  }
  if (ev.target.closest('#oCheck')) {
    const sorted = [...og.items].sort((a, b) => a.year - b.year);
    const right = og.picked.filter((id, i) => sorted[i].id === id).length; og.total += right;
    return drawOrder(right || '0');
  }
  const b = ev.target.closest('.oitem'); if (!b || quiz.querySelector('.oitem.ok,.oitem.bad')) return;
  const id = b.dataset.id, i = og.picked.indexOf(id);
  if (i >= 0) og.picked.splice(i, 1); else og.picked.push(id);
  drawOrder();
}
