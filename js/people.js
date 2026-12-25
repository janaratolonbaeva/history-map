// Вкладка «Личности»: люди по порядку рождения, сгруппированные по эпохам.
import { PEOPLE, ERAS, RG, CN, TH, S, $, esc, on, select, passP, lifespan, filtersActive } from './core.js?v=202612251158';

const list = $('#plist');
const eraOf = y => ERAS.find(e => y >= e.from && y < e.to) || (y < ERAS[0].from ? ERAS[0] : ERAS[ERAS.length - 1]);

function render() {
  const ps = PEOPLE.filter(passP).sort((a, b) => a.born - b.born);
  if (!ps.length) {
    list.innerHTML = `<div class="empty">${PEOPLE.length ? 'По этим фильтрам личностей нет.' : 'Список личностей скоро появится.'}${filtersActive() ? ' <button id="pReset">Сбросить фильтры</button>' : ''}</div>`;
    $('#pReset')?.addEventListener('click', () => $('#fReset').click());
    return;
  }
  const groups = [];
  for (const p of ps) { const er = eraOf(p.born); let g = groups[groups.length - 1]; if (!g || g.er !== er) groups.push(g = { er, ps: [] }); g.ps.push(p); }
  const selId = S.sel?.type === 'person' ? S.sel.id : null;
  list.innerHTML = `<div class="pcount">${ps.length} ${plural(ps.length)} · по году рождения</div>` + groups.map(g => `<section class="era"><h3>${esc(g.er.name)}</h3><div class="pgrid">${g.ps.map(p => `
    <button class="pcard" data-id="${p.id}" aria-pressed="${p.id === selId}" style="--c:${RG[p.region]?.color || '#888'}">
      <span class="py">${esc(lifespan(p))}</span>
      <b>${esc(p.name)}</b>
      <span class="pr">${esc(p.role)}</span>
      <span class="pc">${esc([(p.countries || []).map(c => CN[c]?.name).filter(Boolean).join(', ') || RG[p.region]?.name].join(''))}${(p.themes || []).map(t => `<i title="${esc(TH[t]?.name)}" style="background:${TH[t]?.color}"></i>`).join('')}</span>
    </button>`).join('')}</div></section>`).join('');
}
const plural = n => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? 'личность' : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 'личности' : 'личностей'; };
list.addEventListener('click', e => { const b = e.target.closest('.pcard'); if (b) select({ type: 'person', id: b.dataset.id }); });
on('filter', render);
on('select', s => list.querySelectorAll('.pcard').forEach(b => b.setAttribute('aria-pressed', s.type === 'person' && b.dataset.id === s.id)));
render();
