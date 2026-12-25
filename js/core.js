// Общее для всех вкладок: данные, состояние (фильтры, год, выбор), панель подробностей, фильтры, вкладки.
// Данные лежат в data/*.json — правьте их, а не этот файл.
const get = p => fetch(p).then(r => { if (!r.ok) throw new Error(p + ': ' + r.status); return r.json(); });
const [REGIONS, EVENTS, ERAS, THEMES, COUNTRIES, PEOPLE, BOOKS] = await Promise.all([
  get('data/regions.json'), get('data/events.json'), get('data/eras.json'), get('data/themes.json'),
  get('data/countries.json').catch(() => []), get('data/people.json').catch(() => []), get('data/books.json').catch(() => [])
]);
export { REGIONS, EVENTS, ERAS, THEMES, COUNTRIES, PEOPLE, BOOKS, get };

export const EV = Object.fromEntries(EVENTS.map(e => [e.id, e]));
export const PP = Object.fromEntries(PEOPLE.map(p => [p.id, p]));
export const RG = Object.fromEntries(REGIONS.map(r => [r.id, r]));
export const TH = Object.fromEntries(THEMES.map(t => [t.id, t]));
export const CN = Object.fromEntries(COUNTRIES.map(c => [c.id, c]));
EVENTS.forEach(e => { e.cause = []; e.effects = e.effects || []; e.themes = e.themes || []; e.countries = e.countries || []; e.sources = e.sources || []; });
EVENTS.forEach(e => e.effects.forEach(i => EV[i] && EV[i].cause.push(e.id)));
// люди, связанные с событием
EVENTS.forEach(e => e.people = []);
PEOPLE.forEach(p => (p.events || []).forEach(i => EV[i] && EV[i].people.push(p.id)));

export const $ = s => document.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmtY = y => y < 0 ? `${-y} до н.э.` : `${y}`;
export const fmtYear = y => y < 0 ? `${-y} до н.э.` : `${y} г.`;
export const lifespan = p => {
  const a = (p.bornApprox ? 'ок. ' : '') + fmtY(p.born), b = p.died == null ? 'н.в.' : (p.diedApprox ? 'ок. ' : '') + fmtY(p.died);
  const bc = p.born < 0 && p.died != null && p.died < 0;   // «427 — 347 до н.э.»
  return (p.reign ? 'правл. ' : '') + (bc ? `${a.replace(' до н.э.', '')} — ${b}` : `${a} — ${b}`);
};
export const isDark = () => { const t = document.documentElement.dataset.theme; return t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches); };

// книги: какие подходят к событию или человеку
const booksFor = (type, id) => BOOKS.filter(b => (type === 'event' ? b.events : b.people).includes(id));
export const bookHTML = b => `<a class="book" href="${esc(b.url)}" target="_blank" rel="noopener">
  <b>${esc(b.ru)}</b><span>${esc(b.author)} · ${esc(b.written)}</span><em>${esc(b.note)}</em>
  <small>${b.free ? 'Читать бесплатно' : b.lang === 'ru' ? 'Описание издания' : 'Страница издательства'}${BLANG[b.lang] ? ' · ' + BLANG[b.lang] : ''}</small></a>`;
const BLANG = { en: 'на английском', ky: 'на кыргызском', 'ky,ru': 'на кыргызском и русском' };
const booksBlock = (type, id) => { const bs = booksFor(type, id); return bs.length ? `<div class="t">Что почитать</div><div class="books">${bs.map(bookHTML).join('')}</div>` : ''; };
export const booksMatching = pass => BOOKS.filter(b => b.events.some(i => EV[i] && pass(EV[i])) || b.people.some(i => PP[i] && passP(PP[i])));

// ——— шина событий ———
const bus = new EventTarget();
export const on = (n, f) => bus.addEventListener(n, e => f(e.detail));
export const emit = (n, d = {}) => bus.dispatchEvent(new CustomEvent(n, { detail: d }));

// ——— состояние ———
export const S = {
  tab: 'map',
  focus: null,          // null — весь мир, 'eu' — регион, 'c:fr' — страна
  themes: new Set(),
  q: '',
  year: 1492,
  sel: null             // {type:'event'|'person'|'polity', id, ...}
};
const norm = s => s.toLowerCase().replace(/ё/g, 'е');
const inFocus = (region, countries) => !S.focus || (S.focus.startsWith('c:') ? countries.includes(S.focus.slice(2)) : region === S.focus);
export const passE = e => inFocus(e.region, e.countries) && (!S.themes.size || e.themes.some(t => S.themes.has(t)))
  && (!S.q || norm(e.title + ' ' + e.text + ' ' + e.date + ' ' + (e.place || '')).includes(norm(S.q)));
export const passP = p => inFocus(p.region, p.countries || []) && (!S.themes.size || (p.themes || []).some(t => S.themes.has(t)))
  && (!S.q || norm(p.name + ' ' + p.role + ' ' + p.text + ' ' + (p.place || '')).includes(norm(S.q)));
export const filtersActive = () => !!(S.focus || S.themes.size || S.q);

export function setYear(y, from) { S.year = Math.round(y); emit('year', { year: S.year, from }); }
export function select(sel) {
  S.sel = sel; emit('select', sel || {});
  if (!sel) return closePanel();
  if (sel.type === 'event') openPanel(eventHTML(EV[sel.id]));
  else if (sel.type === 'person') openPanel(personHTML(PP[sel.id]));
  else if (sel.type === 'polity') openPanel(sel.html);
}
// «Показать на карте»: переключить на карту, поставить год и перелететь к месту
// «Событие дня»: одно и то же весь день, каждый день новое (из подходящих под фильтры)
export const dayEvent = es => { if (!es.length) return null; const d = new Date(), k = d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate(); return es[(k * 2654435761 % 4294967296) % es.length]; };
export function showOnMap(type, id) {
  const it = type === 'event' ? EV[id] : PP[id]; if (!it) return;
  setTab('map'); setYear(type === 'event' ? it.year : it.year ?? it.born, 'go');
  select({ type, id }); emit('fly', { lat: it.lat, lon: it.lon });
}

// ——— вкладки ———
const TABS = ['map', 'timeline', 'people'];
export function setTab(t, push = true) {
  if (!TABS.includes(t)) t = 'map';
  S.tab = t; document.body.dataset.tab = t;
  document.querySelectorAll('[data-tabbtn]').forEach(b => b.setAttribute('aria-selected', b.dataset.tabbtn === t));
  document.querySelectorAll('.view').forEach(v => v.hidden = v.id !== 'v-' + t);
  if (push && location.hash !== '#' + t) history.replaceState(null, '', '#' + t);
  emit('tab', { tab: t });
}
document.querySelectorAll('[data-tabbtn]').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tabbtn)));
addEventListener('hashchange', () => setTab(location.hash.slice(1), false));

// ——— панель подробностей: сбоку на большом экране, шторка снизу на телефоне ———
const side = $('#side'), sideBody = $('#sideBody');
export function openPanel(html) {
  sideBody.innerHTML = html; side.classList.add('on'); side.classList.remove('full'); sideBody.scrollTop = 0;
  document.body.classList.add('side-on');
}
export function closePanel() { side.classList.remove('on', 'full'); document.body.classList.remove('side-on'); if (S.sel) { S.sel = null; emit('select', {}); } }
$('#sideX').onclick = closePanel;
$('#sideGrip').onclick = () => side.classList.toggle('full');
// жест шторки: потянуть вверх — развернуть, вниз — свернуть/закрыть
{
  let y0 = null;
  const grip = $('#sideHead');
  grip.addEventListener('pointerdown', e => { y0 = e.clientY; });
  addEventListener('pointerup', e => {
    if (y0 == null) return; const dy = e.clientY - y0; y0 = null;
    if (dy < -40) side.classList.add('full');
    else if (dy > 60) side.classList.contains('full') ? side.classList.remove('full') : closePanel();
  });
}
addEventListener('keydown', e => { if (e.key === 'Escape' && side.classList.contains('on') && !document.querySelector('.picker.on')) closePanel(); });
sideBody.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const { act, id } = b.dataset;
  if (act === 'event') select({ type: 'event', id });
  else if (act === 'person') select({ type: 'person', id });
  else if (act === 'map') showOnMap(b.dataset.type, id);
  else emit('panelAction', { act, el: b });
});

const regionChip = r => RG[r] ? `<span class="chip" style="--c:${RG[r].color}">${esc(RG[r].name)}</span>` : '';
const srcList = src => src && src.length
  ? `<ul class="src">${src.map(x => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a></li>`).join('')}</ul>`
  : '<div class="nos">Источник ещё не добавлен</div>';
const evBtn = i => EV[i] ? `<button data-act="event" data-id="${i}"><b>${esc(EV[i].date)}</b> · ${esc(EV[i].title)}</button>` : '';
const pBtn = i => PP[i] ? `<button data-act="person" data-id="${i}"><b>${esc(lifespan(PP[i]))}</b> · ${esc(PP[i].name)}</button>` : '';
const CONF = { approximate: 'дата приблизительна', disputed: 'есть разные версии' };
const countryNames = cs => (cs || []).map(c => CN[c]?.name).filter(Boolean);
const mapBtn = (type, id, year) => S.tab === 'map'
  ? (S.year === year ? '' : `<button class="go" data-act="map" data-type="${type}" data-id="${id}">Перейти на карте к ${esc(fmtYear(year))}</button>`)
  : `<button class="go" data-act="map" data-type="${type}" data-id="${id}">Показать на карте</button>`;

function eventHTML(e) {
  const imp = e.impact.includes('world') ? '<span class="chip" style="--c:var(--acc)">Весь мир</span>' : e.impact.map(regionChip).join('');
  const cn = countryNames(e.countries);
  return `<div class="k">${esc(e.date)} · ${esc(RG[e.region]?.name || '')}${CONF[e.confidence] ? ' · ' + CONF[e.confidence] : ''}</div>
  <h2>${esc(e.title)}</h2>
  ${e.place ? `<div class="pl">${esc(e.place)}${cn.length ? ' · ' + esc(cn.join(', ')) : ''}</div>` : ''}
  <div class="th">${e.themes.map(t => `<span style="--c:${TH[t]?.color}">${esc(TH[t]?.name || t)}</span>`).join('')}</div>
  <p>${esc(e.text)}</p>
  ${mapBtn('event', e.id, e.year)}
  <div class="t">Затронуло</div><div class="chips">${imp}</div>
  ${e.people.length ? `<div class="t">Люди</div><div class="rel">${e.people.map(pBtn).join('')}</div>` : ''}
  ${e.cause.length ? `<div class="t">Причины и предпосылки</div><div class="rel">${e.cause.map(evBtn).join('')}</div>` : ''}
  ${e.effects.length ? `<div class="t">Повлияло на</div><div class="rel">${e.effects.map(evBtn).join('')}</div>` : ''}
  ${booksBlock('event', e.id)}
  <div class="t">Источники</div>${srcList(e.sources)}`;
}
// Современники: люди, чья жизнь пересекалась с жизнью этого человека хотя бы на 10 лет (сначала — из других регионов)
const span = p => [p.born, p.died ?? new Date().getFullYear()];
function contemporaries(p) {
  const [a, b] = span(p);
  const list = PEOPLE.filter(q => q.id !== p.id && q.born != null).map(q => { const [c, d] = span(q); return { q, ov: Math.min(b, d) - Math.max(a, c) }; })
    .filter(x => x.ov >= 10).sort((x, y) => (x.q.region === p.region) - (y.q.region === p.region) || y.ov - x.ov).slice(0, 6);
  return list.length ? `<div class="t">Современники</div><div class="rel">${list.map(x => pBtn(x.q.id)).join('')}</div>` : '';
}
function personHTML(p) {
  const cn = countryNames(p.countries);
  return `<div class="k">${esc(lifespan(p))} · ${esc(RG[p.region]?.name || '')}</div>
  <h2>${esc(p.name)}</h2>
  <div class="role">${esc(p.role)}</div>
  ${p.place || cn.length ? `<div class="pl">${esc([p.place, cn.join(', ')].filter(Boolean).join(' · '))}</div>` : ''}
  <div class="th">${(p.themes || []).map(t => `<span style="--c:${TH[t]?.color}">${esc(TH[t]?.name || t)}</span>`).join('')}</div>
  <p>${esc(p.text)}</p>
  ${p.lat != null ? mapBtn('person', p.id, p.year ?? p.born) : ''}
  ${(p.events || []).length ? `<div class="t">События</div><div class="rel">${p.events.map(evBtn).join('')}</div>` : ''}
  ${contemporaries(p)}
  ${booksBlock('person', p.id)}
  <div class="t">Источники</div>${srcList(p.sources)}`;
}

// ——— фильтры: одни на все вкладки ———
const where = $('#fWhere'), thBtn = $('#fThemes'), q = $('#fQ'), reset = $('#fReset');
const cntE = id => EVENTS.filter(e => e.countries.includes(id)).length + PEOPLE.filter(p => (p.countries || []).includes(id)).length;
function renderFilterBtns() {
  const f = S.focus;
  const label = !f ? 'Весь мир' : f.startsWith('c:') ? CN[f.slice(2)]?.name : RG[f]?.name;
  const dot = f && !f.startsWith('c:') ? `<i style="background:${RG[f].color}"></i>` : '';
  where.innerHTML = `${dot}<span>${esc(label)}</span><b aria-hidden="true">▾</b>`;
  where.setAttribute('aria-pressed', !!f);
  thBtn.innerHTML = `<span>${S.themes.size ? (S.themes.size === 1 ? esc(TH[[...S.themes][0]].name) : `Темы: ${S.themes.size}`) : 'Все темы'}</span><b aria-hidden="true">▾</b>`;
  thBtn.setAttribute('aria-pressed', !!S.themes.size);
  reset.hidden = !filtersActive();
  if (q.value !== S.q) q.value = S.q;
}
function changed() { renderFilterBtns(); emit('filter'); }
export function setFocus(f) { S.focus = f || null; changed(); emit('focus', { id: S.focus }); }

// всплывающий выбор (на телефоне — шторка)
const pk = document.createElement('div'); pk.className = 'picker'; pk.setAttribute('role', 'dialog');
pk.innerHTML = `<div class="pkhead"><b></b><button class="pkx" aria-label="Закрыть">×</button></div><input type="search" autocomplete="off"><ul role="listbox"></ul><div class="pkfoot"></div>`;
document.body.append(pk);
const pkT = pk.querySelector('b'), pkI = pk.querySelector('input'), pkL = pk.querySelector('ul'), pkF = pk.querySelector('.pkfoot');
let pkMode = null, pkAnchor = null;
function pkRender() {
  const s = norm(pkI.value.trim());
  if (pkMode === 'where') {
    const regs = [{ id: '', name: 'Весь мир' }, ...REGIONS].filter(r => !s || norm(r.name).includes(s));
    const cs = [...COUNTRIES].sort((a, b) => a.name.localeCompare(b.name, 'ru')).filter(c => !s || norm(c.name).includes(s));
    const li = (v, name, extra, dot) => `<li role="option" data-v="${v}" aria-selected="${(S.focus || '') === v}">${dot ? `<i style="background:${dot}"></i>` : ''}<span>${esc(name)}</span>${extra}</li>`;
    pkL.innerHTML = (regs.length ? `<li class="grp">Регионы</li>` + regs.map(r => li(r.id, r.name, '', r.color)).join('') : '')
      + (cs.length ? `<li class="grp">Страны</li>` + cs.map(c => li('c:' + c.id, c.name, `<small>${cntE(c.id)}</small>`)).join('') : '')
      + (!regs.length && !cs.length ? '<li class="none">Ничего не нашлось</li>' : '');
    pkF.innerHTML = '';
  } else {
    pkL.innerHTML = THEMES.map(t => `<li role="option" data-v="${t.id}" aria-selected="${S.themes.has(t.id)}"><i style="background:${t.color}"></i><span>${esc(t.name)}</span><em class="ck" aria-hidden="true">✓</em></li>`).join('');
    pkF.innerHTML = `<button data-clear>Все темы</button><button data-done class="pri">Готово</button>`;
  }
  const first = pkL.querySelector('li[data-v]'); if (first && s) first.classList.add('hi');
}
function pkOpen(mode, anchor) {
  if (pk.classList.contains('on') && pkMode === mode) return pkClose();
  pkMode = mode; pkAnchor = anchor;
  pkT.textContent = mode === 'where' ? 'Регион или страна' : 'Темы';
  pkI.hidden = mode !== 'where'; pkI.value = ''; pkI.placeholder = 'Найти регион или страну…';
  pkRender(); pk.classList.add('on'); anchor.setAttribute('aria-expanded', 'true');
  if (innerWidth > 700) {
    const r = anchor.getBoundingClientRect();
    pk.style.left = Math.max(8, Math.min(r.left, innerWidth - pk.offsetWidth - 8)) + 'px'; pk.style.top = (r.bottom + 6) + 'px';
    if (!pkI.hidden) pkI.focus();
  } else { pk.style.left = ''; pk.style.top = ''; }
}
function pkClose() { pk.classList.remove('on'); pkAnchor?.setAttribute('aria-expanded', 'false'); }
pkI.addEventListener('input', pkRender);
pkI.addEventListener('keydown', e => { if (e.key === 'Enter') { const f = pkL.querySelector('li[data-v]'); if (f) f.click(); } });
pk.addEventListener('keydown', e => { if (e.key === 'Escape') { pkClose(); pkAnchor?.focus(); } });
pk.querySelector('.pkx').onclick = pkClose;
pkL.addEventListener('click', e => {
  const li = e.target.closest('li[data-v]'); if (!li) return;
  const v = li.dataset.v;
  if (pkMode === 'where') { pkClose(); if ((S.focus || '') !== v) setFocus(v); }
  else { S.themes.has(v) ? S.themes.delete(v) : S.themes.add(v); pkRender(); changed(); }
});
pkF.addEventListener('click', e => {
  if (e.target.closest('[data-clear]')) { S.themes.clear(); pkRender(); changed(); }
  if (e.target.closest('[data-done]')) pkClose();
});
document.addEventListener('pointerdown', e => { if (pk.classList.contains('on') && !pk.contains(e.target) && !e.target.closest('#fWhere,#fThemes')) pkClose(); });
addEventListener('resize', () => { if (innerWidth > 700) pkClose(); });
where.onclick = () => pkOpen('where', where);
thBtn.onclick = () => pkOpen('themes', thBtn);
let qt;
q.addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => { S.q = q.value.trim(); changed(); }, 200); });
q.addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(qt); S.q = q.value.trim(); changed(); q.blur(); } });
reset.onclick = () => { S.themes.clear(); S.q = ''; q.value = ''; if (S.focus) setFocus(null); else changed(); };
renderFilterBtns();

// старт
setTab(location.hash.slice(1) || 'map', false);
