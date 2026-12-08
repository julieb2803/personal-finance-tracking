import { all, state, sync } from '../store.js';
import { esc, money, numFmt, today, monthStart, monthEnd, fmtDate, daysBetween, d10, debounce, monthLabel, fmtDateShort } from '../util.js';
import { monthlyBudget, expenseBudgets, balances, netWorth, totals, budgetStatus, creditInfo, savingTimeline, txSorted, catLabel, catChildrenIds, catTree } from '../calc.js';
import { topbar, txGrouped, bindTxClicks, ICON, accountOptions, accName } from '../ui.js';
import { TX_TYPES } from '../defaults.js';

export function syncStatusHTML() {
  if (!state.config.url) return `<span class="sync-dot off"></span>Chỉ lưu trên máy`;
  if (state.syncing) return `<span class="sync-dot busy"></span>Đang đồng bộ…`;
  if (state.meta.lastError) return `<span class="sync-dot err"></span>${esc(state.meta.lastError)}${state.pending.length ? ` · ${state.pending.length} chờ` : ''}`;
  if (state.pending.length) return `<span class="sync-dot off"></span>${state.pending.length} thay đổi chờ đồng bộ`;
  return `<span class="sync-dot"></span>Đã đồng bộ ${state.meta.lastSync ? state.meta.lastSync.slice(11) : ''}`;
}
export function bindSyncStatus(root) {
  root.querySelectorAll('[data-sync-status]').forEach(el => {
    el.addEventListener('refresh', () => { el.innerHTML = syncStatusHTML(); });
    el.addEventListener('click', () => sync({ force: true }));
  });
}

export function homeAlerts() {
  const t = today();
  const out = [];
  for (const b of expenseBudgets()) {
    const s = budgetStatus(b, t);
    const c = catLabel(b.categoryId);
    if (s.ratio >= 1) out.push({ icon: '🚨', html: `<b>${esc(c.name)}</b> đã vượt hạn mức <span class="exp">${money(-s.remain)}</span>`, href: '#/budgets' });
    else if (s.ratio >= 0.8) out.push({ icon: '⚠️', html: `<b>${esc(c.name)}</b> đã dùng ${Math.round(s.ratio * 100)}% hạn mức, còn ${money(s.remain)}`, href: '#/budgets' });
  }
  for (const a of all('accounts').filter(a => a.type === 'credit' && !a.archived)) {
    const ci = creditInfo(a, t);
    if (ci.dueDate && ci.remainingDue > 0) {
      const dl = daysBetween(t, ci.dueDate);
      if (dl <= 10) out.push({ icon: '💳', html: `<b>${esc(a.name)}</b>: cần thanh toán <b class="exp">${money(ci.remainingDue)}</b> ${dl < 0 ? `<span class="exp">(quá hạn ${-dl} ngày)</span>` : dl === 0 ? 'hôm nay' : `trước ${fmtDate(ci.dueDate)} (còn ${dl} ngày)`}`, href: '#/account/' + a.id });
    }
  }
  for (const s of all('savings')) {
    const tl = savingTimeline(s, t);
    if (tl.status === 'active' && tl.current && tl.current.daysLeft <= 14)
      out.push({ icon: '🏦', html: `Sổ <b>${esc(s.name || s.bank)}</b> đáo hạn ${tl.current.daysLeft === 0 ? 'hôm nay' : `sau ${tl.current.daysLeft} ngày (${fmtDate(tl.current.end)})`}`, href: '#/saving/' + s.id });
  }
  return out;
}

export function renderHome(view) {
  const t = today();
  const b = balances(t);
  const accs = all('accounts').filter(a => !a.archived);
  const totalCash = accs.filter(a => a.type !== 'credit').reduce((s, a) => s + (b[a.id] || 0), 0);
  const nw = netWorth(t);
  const m = totals(monthStart(t), monthEnd(t));
  const max = Math.max(m.income, m.expense, 1);
  const alerts = homeAlerts();
  const budgets = expenseBudgets();
  const recent = txSorted().slice(0, 12);

  view.innerHTML = `
  <section class="hdr">
    <div class="row between"><h1>Sổ Thu Chi</h1><span class="tiny" data-sync-status style="cursor:pointer">${syncStatusHTML()}</span></div>
    <div class="sub" style="margin-top:10px">Tổng số dư các tài khoản</div>
    <div class="big num">${money(totalCash)}</div>
    <div class="sub num">Tài sản ròng: <b>${money(nw.total)}</b></div>
  </section>
  <div class="wrap">
    ${!state.config.url ? `<div class="banner">☁️ <span class="grow">Dữ liệu đang chỉ lưu trên máy này. <a href="#/settings">Kết nối Google Sheets</a> để không lo mất.</span></div>` : ''}
    <div class="card">
      <div class="card-title">${monthLabel(t)}<a href="#/report">Xem báo cáo ›</a></div>
      <div class="card-pad" style="padding-top:6px">
        <div class="row between small"><span>Thu</span><b class="inc num">${money(m.income)}</b></div>
        <div class="bar" style="margin:4px 0 10px"><i style="width:${m.income / max * 100}%;background:var(--inc)"></i></div>
        <div class="row between small"><span>Chi</span><b class="exp num">${money(m.expense)}</b></div>
        <div class="bar" style="margin:4px 0 10px"><i style="width:${m.expense / max * 100}%;background:var(--exp)"></i></div>
        <div class="row between" style="border-top:1px solid var(--line);padding-top:8px"><span class="muted small">Chênh lệch</span><b class="num ${m.net >= 0 ? 'inc' : 'exp'}">${money(m.net, { sign: true })}</b></div>
      </div>
    </div>
    ${monthlyMini(t)}
    ${alerts.length ? `<div class="card">${alerts.map(a => `<div class="alert" data-href="${a.href}"><span class="ai">${a.icon}</span><span class="grow">${a.html}</span></div>`).join('')}</div>` : ''}
    ${budgets.length ? `<div class="card"><div class="card-title">Hạn mức chi tháng này<a href="#/budgets">Chi tiết ›</a></div>
      <div class="card-pad" style="padding-top:4px">${budgets.slice(0, 4).map(bg => budgetRow(bg, t)).join('')}</div></div>` : ''}
    <div class="card">
      <div class="card-title">Ghi chép gần đây<a href="#/history">Tất cả / Tìm kiếm ›</a></div>
      ${txGrouped(recent)}
    </div>
  </div>`;
  bindTxClicks(view);
  bindSyncStatus(view);
  view.querySelectorAll('[data-href]').forEach(el => el.addEventListener('click', () => location.hash = el.dataset.href));
}

// Thẻ tóm tắt Bảng ngân sách tháng (dòng tiền kế hoạch vs thực tế)
function monthlyMini(t) {
  const mb = monthlyBudget(t), s = mb.sec;
  const rows = [['Thu nhập', s.income, '#008a17'], ['Chi cố định', s.fixed, '#257de0'], ['Chi linh hoạt', s.variable, '#f47230'], ['Trả nợ', s.debt, '#6a4ce2'], ['Tiết kiệm', s.saving, '#00b894'], ['Đầu tư', s.invest, '#f2a600']]
    .filter(([, v]) => v.plan || v.actual);
  return `<div class="card" data-href="#/monthly" style="cursor:pointer">
    <div class="card-title">Ngân sách tháng<a href="#/monthly">Bảng chi tiết ›</a></div>
    <table class="tbl btbl"><thead><tr><th></th><th>Kế hoạch</th><th>Thực tế</th></tr></thead><tbody>
      ${rows.map(([l, v, c]) => `<tr><td><span class="sw" style="background:${c};margin-right:6px"></span>${l}</td><td>${v.plan ? numFmt(v.plan) : '–'}</td><td class="bold">${numFmt(v.actual)}</td></tr>`).join('')}
    </tbody><tfoot><tr class="bold"><td>Còn lại</td><td>${numFmt(mb.remainPlan)}</td><td class="${mb.remainActual < 0 ? 'exp' : 'inc'}">${numFmt(mb.remainActual)}</td></tr></tfoot></table>
  </div>`;
}

export function budgetRow(bg, month) {
  const s = budgetStatus(bg, month);
  const c = catLabel(bg.categoryId);
  const cls = s.ratio >= 1 ? 'over' : s.ratio >= 0.8 ? 'warn' : '';
  return `<div style="padding:6px 0">
    <div class="row between small"><span>${esc(c.icon)} ${esc(c.name)}</span><span class="num"><b>${money(s.spent)}</b> <span class="faint">/ ${money(s.amount)}</span></span></div>
    <div class="bar ${cls}" style="margin-top:5px"><i style="width:${Math.min(100, s.ratio * 100)}%"></i>${s.timeRatio < 1 ? `<span class="tick" style="left:${s.timeRatio * 100}%"></span>` : ''}</div>
    <div class="tiny ${s.remain < 0 ? 'exp' : 'faint'}" style="margin-top:3px">${s.remain >= 0 ? `Còn ${money(s.remain)}` : `Vượt ${money(-s.remain)}`}${s.daysLeft > 0 ? ` · ${s.daysLeft} ngày nữa hết tháng` : ''}</div>
  </div>`;
}

// ---------------- Lịch sử + tìm kiếm ----------------
const F = { q: '', type: '', account: '', cat: '', from: '', to: '', open: false };

let lastQuery = null;
export function renderHistory(view, query) {
  if (query && query !== lastQuery) {
    const qp = new URLSearchParams(query);
    Object.assign(F, { q: '', type: '', account: qp.get('account') || '', cat: qp.get('cat') || '', from: '', to: '', open: true });
  }
  lastQuery = query;
  const catOpts = ['expense', 'income'].map(type => catTree(type).map(p =>
    `<option value="${esc(p.id)}" ${F.cat === p.id ? 'selected' : ''}>${esc(p.icon)} ${esc(p.name)}</option>` +
    p.children.map(c => `<option value="${esc(c.id)}" ${F.cat === c.id ? 'selected' : ''}>&nbsp;&nbsp;&nbsp;${esc(c.name)}</option>`).join('')).join('')).join('');
  view.innerHTML = `
    ${topbar('Lịch sử ghi chép', { right: `<button class="icon-btn" data-toggle-f>${ICON.filter}</button>` })}
    <div style="background:var(--brand);padding:0 12px 12px"><div class="search">${ICON.search.replace('<svg', '<svg style="width:18px;height:18px;stroke:#888;fill:none;stroke-width:2"')}<input type="search" placeholder="Tìm ghi chú, hạng mục, người, số tiền…" value="${esc(F.q)}" data-q></div></div>
    <div class="card ${F.open ? '' : 'hidden'}" data-fbox style="border-radius:0">
      <div class="filters">
        <div><label>Loại</label><select data-f="type"><option value="">Tất cả</option>${Object.entries(TX_TYPES).map(([k, v]) => `<option value="${k}" ${F.type === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></div>
        <div><label>Tài khoản</label><select data-f="account">${accountOptions(F.account, { includeArchived: true, empty: 'Tất cả' })}</select></div>
        <div style="grid-column:1/-1"><label>Hạng mục</label><select data-f="cat"><option value="">Tất cả</option>${catOpts}</select></div>
        <div><label>Từ ngày</label><input type="date" data-f="from" value="${esc(F.from)}"></div>
        <div><label>Đến ngày</label><input type="date" data-f="to" value="${esc(F.to)}"></div>
        <div style="grid-column:1/-1"><button class="btn ghost sm" data-clear>Xoá bộ lọc</button></div>
      </div>
    </div>
    <div class="wrap"><div class="card" data-results></div></div>`;

  const draw = () => {
    const res = filterTx();
    let inc = 0, exp = 0;
    for (const t of res) { if (t.type === 'income') inc += +t.amount; if (t.type === 'expense') exp += +t.amount; }
    const active = F.q || F.type || F.account || F.cat || F.from || F.to;
    const shown = res.slice(0, 300);
    view.querySelector('[data-results]').innerHTML =
      `<div class="kpis three"><div class="kpi"><div class="l">Số giao dịch</div><div class="v">${res.length}</div></div>
       <div class="kpi"><div class="l">Tổng thu</div><div class="v inc">${money(inc)}</div></div>
       <div class="kpi"><div class="l">Tổng chi</div><div class="v exp">${money(exp)}</div></div></div>
       ${active && !res.length ? `<div class="empty"><div class="e">🔍</div>Không tìm thấy giao dịch phù hợp</div>` : txGrouped(shown)}
       ${res.length > 300 ? `<div class="hint" style="padding-top:10px">Đang hiện 300 giao dịch mới nhất. Lọc thêm để thu hẹp.</div>` : ''}`;
    bindTxClicks(view.querySelector('[data-results]'));
  };
  view.querySelector('[data-q]').addEventListener('input', debounce(e => { F.q = e.target.value; draw(); }, 200));
  view.querySelectorAll('[data-f]').forEach(el => el.addEventListener('change', () => { F[el.dataset.f] = el.value; draw(); }));
  view.querySelector('[data-toggle-f]').addEventListener('click', () => { F.open = !F.open; view.querySelector('[data-fbox]').classList.toggle('hidden', !F.open); });
  view.querySelector('[data-clear]').addEventListener('click', () => { Object.assign(F, { q: '', type: '', account: '', cat: '', from: '', to: '' }); window.__rerender(); });
  draw();
}

function filterTx() {
  const q = F.q.trim().toLowerCase();
  const qDigits = q.replace(/[.,\s]/g, '');
  const catIds = F.cat ? new Set([F.cat, ...catChildrenIds(F.cat)]) : null;
  return txSorted().filter(t => {
    if (F.type && t.type !== F.type) return false;
    if (F.account && t.accountId !== F.account && t.toAccountId !== F.account) return false;
    if (catIds && !catIds.has(t.categoryId)) return false;
    if (F.from && d10(t.date) < F.from) return false;
    if (F.to && d10(t.date) > F.to) return false;
    if (q) {
      const hay = [t.note, t.person, catLabel(t.categoryId).name, accName(t.accountId), TX_TYPES[t.type]?.label].join(' ').toLowerCase();
      const amtHit = /^\d+$/.test(qDigits) && String(Math.round(t.amount)).includes(qDigits);
      if (!hay.includes(q) && !amtHit) return false;
    }
    return true;
  });
}
