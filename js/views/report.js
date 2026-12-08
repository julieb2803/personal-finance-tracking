import { all } from '../store.js';
import { esc, money, moneyShort, pct, today, addDays, addMonths, monthStart, monthEnd, daysBetween, d10, fmtDate, fmtDateShort, toDate, dateStr } from '../util.js';
import { flows, totals, periodRange, previousRange, catLabel, catParentId, netWorth, txSorted } from '../calc.js';
import { openSheet, txGrouped, bindTxClicks } from '../ui.js';
import { reportSwitch, bindReportSwitch } from './monthly.js';

const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2'];
const OTHER = '#b5b9c0';
const C_INC = '#008a17', C_EXP = '#ec4647';

const R = { kind: 'month', from: '', to: '', side: 'expense', open: '' };

function setupChartDefaults() {
  const C = window.Chart;
  if (!C || C.__stc) return;
  C.__stc = true;
  C.defaults.font.family = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  C.defaults.font.size = 11;
  C.defaults.color = '#666666';
  C.defaults.borderColor = '#e7e7e7';
  C.defaults.plugins.legend.display = false;
  C.defaults.plugins.tooltip.backgroundColor = '#191919';
  C.defaults.plugins.tooltip.padding = 10;
  C.defaults.plugins.tooltip.cornerRadius = 8;
  C.defaults.animation.duration = 300;
}

function deltaHTML(cur, prev, goodWhenUp) {
  if (!prev) return `<div class="dl faint">Kỳ trước: 0 đ</div>`;
  const d = (cur - prev) / prev;
  const up = d > 0;
  const good = up === goodWhenUp;
  if (Math.abs(d) < 0.005) return `<div class="dl faint">= kỳ trước</div>`;
  return `<div class="dl ${good ? 'inc' : 'exp'}">${up ? '▲' : '▼'} ${pct(Math.abs(d))} <span class="faint">so với kỳ trước</span></div>`;
}

export function renderReport(view) {
  setupChartDefaults();
  const range = periodRange(R.kind, { from: R.from, to: R.to });
  if (R.kind === 'custom' && !R.from) { R.from = range.from; R.to = range.to; }
  const prev = previousRange(R.kind, range);
  const cur = totals(range.from, range.to), pre = totals(prev.from, prev.to);
  const fl = flows(range.from, range.to), flPrev = flows(prev.from, prev.to);

  // ----- Cơ cấu theo hạng mục cha -----
  const byParent = (list, side) => {
    const m = new Map();
    for (const f of list) if (f.type === side) { const p = f.categoryId === '__interest' ? '__interest' : catParentId(f.categoryId); m.set(p, (m.get(p) || 0) + f.amount); }
    return m;
  };
  const curMap = byParent(fl, R.side), prevMap = byParent(flPrev, R.side);
  const rows = [...curMap.entries()].sort((a, b) => b[1] - a[1]);
  const sideTotal = rows.reduce((s, r) => s + r[1], 0);
  const top = rows.slice(0, 7), rest = rows.slice(7);
  const slices = top.map(([id, v], i) => ({ id, v, color: SERIES[i] }));
  if (rest.length) slices.push({ id: '__other', v: rest.reduce((s, r) => s + r[1], 0), color: OTHER, ids: rest.map(r => r[0]) });
  const colorOf = id => slices.find(s => s.id === id)?.color || OTHER;

  // ----- Xu hướng -----
  const len = daysBetween(range.from, range.to) + 1;
  const unit = len <= 31 ? 'day' : len <= 92 ? 'week' : 'month';
  const buckets = [];
  if (unit === 'day') for (let i = 0; i < len; i++) { const d = addDays(range.from, i); buckets.push({ from: d, to: d, label: fmtDateShort(d) }); }
  else if (unit === 'week') for (let d = range.from; d <= range.to; d = addDays(d, 7)) { const e = addDays(d, 6) > range.to ? range.to : addDays(d, 6); buckets.push({ from: d, to: e, label: fmtDateShort(d) }); }
  else for (let d = monthStart(range.from); d <= range.to; d = addMonths(d, 1)) { const md = toDate(d); buckets.push({ from: d < range.from ? range.from : d, to: monthEnd(d) > range.to ? range.to : monthEnd(d), label: `T${md.getMonth() + 1}/${String(md.getFullYear()).slice(2)}` }); }
  for (const b of buckets) { b.inc = 0; b.exp = 0; }
  for (const f of fl) {
    const d = d10(f.date);
    const b = buckets.find(x => d >= x.from && d <= x.to);
    if (b) f.type === 'income' ? b.inc += f.amount : b.exp += f.amount;
  }

  // ----- Tài sản ròng 12 tháng -----
  const t = today();
  const nwPoints = [];
  for (let i = 11; i >= 0; i--) {
    const me = i === 0 ? t : monthEnd(addMonths(monthStart(t), -i));
    const md = toDate(me);
    nwPoints.push({ label: `T${md.getMonth() + 1}/${String(md.getFullYear()).slice(2)}`, v: netWorth(me).total, date: me });
  }
  const nw = netWorth(t);
  const nwPrev = nwPoints[nwPoints.length - 2]?.v || 0;

  const chips = [['month', 'Tháng này'], ['lastmonth', 'Tháng trước'], ['quarter', 'Quý này'], ['year', 'Năm nay'], ['30d', '30 ngày'], ['custom', 'Tuỳ chọn']];
  view.innerHTML = `
    <section class="hdr compact">
      <h1>Báo cáo</h1>
      ${reportSwitch('report')}
      <div class="chips" style="margin-top:10px">${chips.map(([k, l]) => `<button class="chip ${R.kind === k ? 'on' : ''}" data-k="${k}">${l}</button>`).join('')}</div>
      ${R.kind === 'custom' ? `<div class="row" style="margin-top:10px"><input type="date" data-from value="${R.from}" style="flex:1;border-radius:8px;border:0;padding:7px;font:inherit"><span>→</span><input type="date" data-to value="${R.to}" style="flex:1;border-radius:8px;border:0;padding:7px;font:inherit"></div>` : ''}
      <div class="sub" style="margin-top:8px">${fmtDate(range.from)} – ${fmtDate(range.to)} · so với ${fmtDate(prev.from)} – ${fmtDate(prev.to)}</div>
    </section>
    <div class="wrap">
      <div class="card">
        <div class="kpis"><div class="kpi"><div class="l">Tổng thu</div><div class="v inc">${money(cur.income)}</div>${deltaHTML(cur.income, pre.income, true)}</div>
        <div class="kpi"><div class="l">Tổng chi</div><div class="v exp">${money(cur.expense)}</div>${deltaHTML(cur.expense, pre.expense, false)}</div></div>
        <div class="kpi" style="border-top:1px solid var(--line)"><div class="row between"><span class="l">Chênh lệch thu – chi</span><span class="v ${cur.net >= 0 ? 'inc' : 'exp'}">${money(cur.net, { sign: true })}</span></div>
          <div class="row between tiny muted"><span>${cur.income ? `Tỷ lệ tiết kiệm: <b>${pct(cur.net / cur.income)}</b>` : ''}</span><span>Kỳ trước: ${money(pre.net, { sign: true })}</span></div>
          ${R.kind !== '30d' && len > 1 ? `<div class="tiny muted">Chi trung bình/ngày: <b>${money(cur.expense / Math.max(1, Math.min(len, daysBetween(range.from, t) + 1)))}</b></div>` : ''}</div>
      </div>

      <div class="card">
        <div class="card-title">Cơ cấu ${R.side === 'expense' ? 'chi' : 'thu'}</div>
        <div style="padding:6px 16px 0"><div class="seg light"><button data-side="expense" class="${R.side === 'expense' ? 'on' : ''}">Chi tiền</button><button data-side="income" class="${R.side === 'income' ? 'on' : ''}">Thu tiền</button></div></div>
        ${rows.length ? `<div class="chart-box donut"><canvas data-donut aria-label="Biểu đồ cơ cấu"></canvas>
          <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;pointer-events:none"><div class="tiny muted">Tổng ${R.side === 'expense' ? 'chi' : 'thu'}</div><div class="bold num">${moneyShort(sideTotal)}</div></div></div>
        <ul class="list legend-list">${rows.map(([id, v]) => {
          const c = catLabel(id), pv = prevMap.get(id) || 0;
          const d = pv ? (v - pv) / pv : null;
          const good = R.side === 'expense' ? d < 0 : d > 0;
          return `<li class="item" data-cat="${esc(id)}"><span class="sw" style="background:${colorOf(id)}"></span><div class="ic" style="width:32px;height:32px;font-size:16px">${esc(c.icon)}</div>
            <div class="grow"><div class="t1 ellipsis">${esc(c.name)}</div><div class="bar" style="height:5px;margin-top:4px"><i style="width:${v / rows[0][1] * 100}%;background:${colorOf(id)}"></i></div></div>
            <div class="amt"><div>${money(v)}</div><div class="tiny muted" style="font-weight:400">${pct(v / sideTotal, 1)}${d !== null && Math.abs(d) >= 0.005 ? ` · <span class="${good ? 'inc' : 'exp'}">${d > 0 ? '▲' : '▼'}${pct(Math.abs(d))}</span>` : pv === 0 ? ' · <span class="faint">mới</span>' : ''}</div></div></li>
            ${R.open === id ? childRows(id, fl, prev) : ''}`;
        }).join('')}</ul>` : `<div class="empty"><div class="e">📭</div>Không có khoản ${R.side === 'expense' ? 'chi' : 'thu'} nào trong kỳ</div>`}
      </div>

      <div class="card">
        <div class="card-title">Xu hướng thu chi <span class="tiny" style="text-transform:none;font-weight:400">theo ${unit === 'day' ? 'ngày' : unit === 'week' ? 'tuần' : 'tháng'}</span></div>
        <div class="row small" style="padding:2px 16px 0;gap:14px"><span><span class="sw" style="background:${C_INC}"></span> Thu</span><span><span class="sw" style="background:${C_EXP}"></span> Chi</span></div>
        <div class="chart-box"><canvas data-trend aria-label="Biểu đồ xu hướng thu chi"></canvas></div>
        <details style="padding:0 16px 12px"><summary class="small muted" style="cursor:pointer">Xem dạng bảng</summary>
          <table class="tbl"><thead><tr><th>Kỳ</th><th>Thu</th><th>Chi</th><th>Chênh lệch</th></tr></thead><tbody>
          ${buckets.filter(b => b.inc || b.exp).map(b => `<tr><td>${b.label}</td><td class="inc">${money(b.inc)}</td><td class="exp">${money(b.exp)}</td><td>${money(b.inc - b.exp, { sign: true })}</td></tr>`).join('') || '<tr><td colspan="4" class="faint">Không có dữ liệu</td></tr>'}
          </tbody></table></details>
      </div>

      <div class="card">
        <div class="card-title">Tài sản ròng</div>
        <div class="card-pad" style="padding-top:4px">
          <div class="bold num" style="font-size:22px">${money(nw.total)}</div>${deltaHTML(nw.total, nwPrev, true).replace('so với kỳ trước', 'so với cuối tháng trước')}
        </div>
        <div class="chart-box" style="height:180px"><canvas data-nw aria-label="Tài sản ròng 12 tháng"></canvas></div>
        <dl class="kv" style="border-top:1px solid var(--line)">
          <dt>💵 Tiền trong các tài khoản</dt><dd>${money(nw.cash)}</dd>
          <dt>🏦 Tiền gửi tiết kiệm</dt><dd>${money(nw.savings)}</dd>
          <dt>🤝 Khoản cho vay (cần thu)</dt><dd>${money(nw.receivable)}</dd>
          <dt>💳 Dư nợ thẻ tín dụng</dt><dd class="exp">−${money(nw.creditDebt)}</dd>
          <dt>🙏 Khoản đi vay (cần trả)</dt><dd class="exp">−${money(nw.payable)}</dd>
        </dl>
      </div>
    </div>`;

  // ----- Sự kiện -----
  bindReportSwitch(view);
  view.querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', () => { R.kind = b.dataset.k; R.open = ''; window.__rerender(); }));
  view.querySelector('[data-from]')?.addEventListener('change', e => { R.from = e.target.value; window.__rerender(); });
  view.querySelector('[data-to]')?.addEventListener('change', e => { R.to = e.target.value; window.__rerender(); });
  view.querySelectorAll('[data-side]').forEach(b => b.addEventListener('click', () => { R.side = b.dataset.side; R.open = ''; window.__rerender(); }));
  view.querySelectorAll('[data-cat]').forEach(el => el.addEventListener('click', () => { R.open = R.open === el.dataset.cat ? '' : el.dataset.cat; window.__rerender(); }));
  view.querySelectorAll('[data-txlist]').forEach(el => el.addEventListener('click', e => {
    e.stopPropagation();
    const id = el.dataset.txlist;
    const list = txSorted(fl.filter(f => f.tx && (f.categoryId === id || catParentId(f.categoryId) === id)).map(f => f.tx));
    openSheet(catLabel(id).name, `<div class="card" style="margin:0 12px">${txGrouped(list)}</div>`, body => bindTxClicks(body));
  }));

  // ----- Biểu đồ -----
  const charts = [];
  const C = window.Chart;
  if (!C) return { charts };
  const dn = view.querySelector('[data-donut]');
  if (dn) charts.push(new C(dn, {
    type: 'doughnut',
    data: { labels: slices.map(s => s.id === '__other' ? 'Khác' : catLabel(s.id).name), datasets: [{ data: slices.map(s => s.v), backgroundColor: slices.map(s => s.color), borderColor: '#fff', borderWidth: 2, hoverOffset: 4 }] },
    options: { maintainAspectRatio: false, cutout: '66%', plugins: { tooltip: { callbacks: { label: ctx => ` ${money(ctx.raw)} (${pct(ctx.raw / sideTotal, 1)})` } } } },
  }));
  const tr = view.querySelector('[data-trend]');
  if (tr) charts.push(new C(tr, {
    type: 'bar',
    data: { labels: buckets.map(b => b.label), datasets: [
      { label: 'Thu', data: buckets.map(b => b.inc), backgroundColor: C_INC, borderRadius: 4, borderSkipped: 'bottom', maxBarThickness: 18 },
      { label: 'Chi', data: buckets.map(b => b.exp), backgroundColor: C_EXP, borderRadius: 4, borderSkipped: 'bottom', maxBarThickness: 18 },
    ] },
    options: {
      maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      datasets: { bar: { categoryPercentage: 0.75, barPercentage: 0.9 } },
      scales: { x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } }, y: { beginAtZero: true, border: { display: false }, ticks: { callback: v => moneyShort(v), maxTicksLimit: 5 } } },
      plugins: { tooltip: { callbacks: { title: items => { const b = buckets[items[0].dataIndex]; return b.from === b.to ? fmtDate(b.from) : `${fmtDate(b.from)} – ${fmtDate(b.to)}`; }, label: ctx => ` ${ctx.dataset.label}: ${money(ctx.raw)}`, footer: items => { const b = buckets[items[0].dataIndex]; return `Chênh lệch: ${money(b.inc - b.exp, { sign: true })}`; } } } },
    },
  }));
  const nc = view.querySelector('[data-nw]');
  if (nc) charts.push(new C(nc, {
    type: 'line',
    data: { labels: nwPoints.map(p => p.label), datasets: [{ data: nwPoints.map(p => p.v), borderColor: '#257de0', backgroundColor: 'rgba(37,125,224,.08)', fill: true, borderWidth: 2, tension: 0.25, pointRadius: 0, pointHoverRadius: 5, pointHitRadius: 14 }] },
    options: {
      maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      scales: { x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 6 } }, y: { border: { display: false }, ticks: { callback: v => moneyShort(v), maxTicksLimit: 4 } } },
      plugins: { tooltip: { callbacks: { title: items => `Đến ${fmtDate(nwPoints[items[0].dataIndex].date)}`, label: ctx => ` ${money(ctx.raw)}` } } },
    },
  }));
  return { charts };
}

function childRows(parentId, fl, prev) {
  if (parentId === '__interest') return `<li style="padding:0 16px 10px 64px"><button class="btn ghost sm" data-txlist="${esc(parentId)}">Xem giao dịch</button></li>`;
  const m = new Map();
  for (const f of fl) if (f.categoryId && catParentId(f.categoryId) === parentId) m.set(f.categoryId, (m.get(f.categoryId) || 0) + f.amount);
  const rows = [...m.entries()].sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((s, r) => s + r[1], 0);
  return `<li style="background:#fafbfc;padding:4px 16px 10px 64px;border-top:1px solid var(--line)">
    ${rows.map(([id, v]) => { const c = catLabel(id); return `<div class="row between small" style="padding:5px 0"><span>${esc(c.icon)} ${id === parentId ? esc(c.name) + ' (chung)' : esc(c.name)}</span><span class="num">${money(v)} <span class="faint">${pct(v / total)}</span></span></div>`; }).join('')}
    <button class="btn ghost sm" style="margin-top:6px" data-txlist="${esc(parentId)}">Xem giao dịch</button></li>`;
}
