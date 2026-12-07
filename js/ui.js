// Thành phần giao diện dùng chung
import { all, get } from './store.js';
import { esc, money, d10, fmtTime, dayLabel, toDate } from './util.js';
import { catLabel, catTree } from './calc.js';
import { TX_TYPES, ACCOUNT_TYPES } from './defaults.js';

export const ICON = {
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/></svg>',
  sync: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.3-4.9M4 13a8 8 0 0 0 14.3 4.9M20 4v7h-7M4 20v-7h7"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  filter: '<svg viewBox="0 0 24 24"><path d="M4 5h16l-6 8v6l-4-2v-4z"/></svg>',
};

export function goBack(fallback = '#/home') {
  if ((window.__navDepth || 0) > 0) history.back();
  else location.replace(fallback);
}

export function topbar(title, { back = true, right = '', fallback = '#/home' } = {}) {
  return `<header class="topbar">
    ${back ? `<button class="icon-btn" data-back="${esc(fallback)}" aria-label="Quay lại">${ICON.back}</button>` : '<span style="width:40px"></span>'}
    <h1>${esc(title)}</h1>
    ${right || '<span style="width:40px"></span>'}
  </header>`;
}

export function accName(id) { const a = get('accounts', id); return a ? a.name : '—'; }
export function accIcon(a) { return a?.icon || ACCOUNT_TYPES[a?.type]?.icon || '👛'; }

export function txTitle(t) {
  if (t.type === 'expense' || t.type === 'income') return catLabel(t.categoryId);
  if (t.type === 'transfer') return { icon: '🔁', name: 'Chuyển khoản' };
  const icons = { lend: '🤝', borrow: '🙏', collect: '📥', repay: '📤' };
  return { icon: icons[t.type], name: `${TX_TYPES[t.type].label}${t.person ? ' · ' + t.person : ''}` };
}
export function txAmountClass(t) {
  const s = TX_TYPES[t.type]?.sign;
  return s > 0 ? 'inc' : s < 0 ? 'exp' : '';
}
export function txSub(t) {
  const parts = [];
  if (t.type === 'transfer') parts.push(`${accName(t.accountId)} → ${accName(t.toAccountId)}`);
  else parts.push(accName(t.accountId));
  if (t.note) parts.push(t.note);
  return parts.join(' · ');
}
export function txItem(t, { showDate = false } = {}) {
  const ti = txTitle(t);
  const cls = txAmountClass(t);
  const sign = cls === 'inc' ? '+' : cls === 'exp' ? '−' : '';
  return `<li class="item" data-tx="${esc(t.id)}">
    <div class="ic">${esc(ti.icon)}</div>
    <div class="grow">
      <div class="t1 ellipsis">${esc(ti.name)}</div>
      <div class="t2 ellipsis">${showDate ? esc(d10(t.date).split('-').reverse().slice(0, 2).join('/')) + ' · ' : ''}${esc(fmtTime(t.date))} · ${esc(txSub(t))}</div>
    </div>
    <div class="amt ${cls}">${sign}${money(t.amount)}</div>
  </li>`;
}
// Danh sách giao dịch nhóm theo ngày
export function txGrouped(list) {
  if (!list.length) return `<div class="empty"><div class="e">🗒️</div>Chưa có ghi chép nào</div>`;
  const groups = new Map();
  for (const t of list) { const k = d10(t.date); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); }
  let html = '';
  for (const [day, txs] of groups) {
    let inc = 0, exp = 0;
    for (const t of txs) { if (t.type === 'income') inc += +t.amount; if (t.type === 'expense') exp += +t.amount; }
    const d = toDate(day);
    html += `<div class="day-hdr"><div><span class="d">${String(d.getDate()).padStart(2, '0')}</span><span class="muted">${dayLabel(day)}, ${d.getMonth() + 1}/${d.getFullYear()}</span></div>
      <div class="small num">${inc ? `<span class="inc">+${money(inc)}</span> ` : ''}${exp ? `<span class="exp">−${money(exp)}</span>` : ''}</div></div>
      <ul class="list">${txs.map(t => txItem(t)).join('')}</ul>`;
  }
  return html;
}
export function bindTxClicks(root) {
  root.querySelectorAll('[data-tx]').forEach(el => el.addEventListener('click', () => { location.hash = '#/tx/' + el.dataset.tx; }));
}

// ---------- Overlay sheet ----------
export function openSheet(title, html, onMount) {
  const root = document.getElementById('overlay-root');
  const ov = document.createElement('div');
  ov.className = 'ov';
  ov.innerHTML = `<div class="sheet" role="dialog"><div class="sheet-hdr"><h3>${esc(title)}</h3><button class="icon-btn" data-x style="color:#666">${ICON.close}</button></div><div class="sheet-body">${html}</div></div>`;
  const close = () => ov.remove();
  ov.addEventListener('click', e => { if (e.target === ov) close(); });
  ov.querySelector('[data-x]').addEventListener('click', close);
  root.appendChild(ov);
  onMount?.(ov.querySelector('.sheet-body'), close);
  return close;
}
export function closeAllSheets() { document.getElementById('overlay-root').innerHTML = ''; }

export function pickCategory(type, current, { allowParentOnly = false } = {}) {
  return new Promise(resolve => {
    const tree = catTree(type).filter(p => !p.hidden);
    const cell = c => `<div class="cat-cell ${c.id === current ? 'on' : ''}" data-cat="${esc(c.id)}"><div class="ic">${esc(c.icon || '•')}</div><div>${esc(c.name)}</div></div>`;
    const html = tree.map(p => {
      const kids = p.children.filter(c => !c.hidden);
      return `<div class="cat-group-title">${esc(p.icon)} ${esc(p.name)}</div>
        <div class="cat-grid">${cell({ ...p, name: kids.length ? (allowParentOnly ? 'Tất cả ' + p.name : p.name + ' (chung)') : p.name })}${kids.map(cell).join('')}</div>`;
    }).join('') + `<div class="hint" style="padding-top:8px">Thêm / sửa hạng mục trong tab <b>Khác → Hạng mục</b>.</div>`;
    openSheet(type === 'income' ? 'Chọn hạng mục thu' : 'Chọn hạng mục chi', html, (body, close) => {
      body.querySelectorAll('[data-cat]').forEach(el => el.addEventListener('click', () => { close(); resolve(el.dataset.cat); }));
    });
  });
}

export function accountOptions(selected, { includeArchived = false, empty = '' } = {}) {
  const accs = all('accounts').filter(a => includeArchived || !a.archived || a.id === selected)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  return (empty ? `<option value="">${esc(empty)}</option>` : '') +
    accs.map(a => `<option value="${esc(a.id)}" ${a.id === selected ? 'selected' : ''}>${esc(accIcon(a))} ${esc(a.name)}</option>`).join('');
}

export function bindBack(root) {
  root.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => goBack(b.dataset.back)));
}
