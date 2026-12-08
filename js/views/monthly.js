// Bảng ngân sách tháng – mô phỏng tab từng tháng của file Budget Planner (Dòng tiền, Thu nhập, Nợ, Chi cố định, Chi linh hoạt, Tiết kiệm, Đầu tư)
import { all, get, upsert, remove } from '../store.js';
import { esc, money, moneyShort, numFmt, parseMoney, bindMoneyInput, toast, today, monthStart, addMonths, toDate, pct } from '../util.js';
import { monthlyBudget, findPlan, catGroup, catChildrenIds, flows, txSorted } from '../calc.js';
import { openSheet, txGrouped, bindTxClicks } from '../ui.js';

let MONTH = '';
const C = { fixed: '#257de0', variable: '#f47230', debt: '#6a4ce2', saving: '#00b894', invest: '#f2a600', remain: '#b5b9c0', plan: '#c9ced6', actual: '#257de0' };
const SEC = [
  ['income', 'Thu nhập', '💰'], ['debt', 'Trả nợ', '🙏'], ['fixed', 'Chi cố định', '📌'],
  ['variable', 'Chi linh hoạt', '🛍️'], ['saving', 'Tiết kiệm', '🐷'], ['invest', 'Đầu tư', '📈'],
];

export function reportSwitch(active) {
  return `<div class="seg" style="margin-top:10px">
    <button data-goto="#/report" class="${active === 'report' ? 'on' : ''}">Phân tích</button>
    <button data-goto="#/monthly" class="${active === 'monthly' ? 'on' : ''}">Bảng ngân sách tháng</button></div>`;
}
export function bindReportSwitch(root) {
  root.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => { if (location.hash !== b.dataset.goto) location.replace(b.dataset.goto); }));
}

const n = v => (v ? numFmt(v) : '–');
// Bảng chi tiết hiển thị theo đơn vị nghìn đồng cho vừa màn hình điện thoại
const k = v => (v ? numFmt(Math.round(v / 1000)) : '–');
// Chênh lệch: với chi tiêu/nợ = kế hoạch − thực tế (âm là vượt); với thu/tiết kiệm/đầu tư = thực tế − kế hoạch
function varCell(plan, actual, outflow) {
  if (!plan && !actual) return '<td class="faint">–</td>';
  const v = outflow ? plan - actual : actual - plan;
  const good = v >= 0;
  const p = plan ? Math.abs(v) / plan : null;
  return `<td class="${good ? 'inc' : 'exp'}">${v < 0 ? '(' + k(-v) + ')' : (v ? k(v) : '0')}${p !== null && v !== 0 ? `<div class="tiny" style="opacity:.8">${good ? '' : '−'}${pct(p)}</div>` : ''}</td>`;
}
function barCell(plan, actual, color) {
  if (!plan) return '';
  const r = actual / plan;
  return `<div class="bar" style="height:4px;margin-top:4px"><i style="width:${Math.min(100, r * 100)}%;background:${color}"></i></div>`;
}

function sectionTable(key, rows, sec, opts) {
  const outflow = key !== 'income' && key !== 'saving' && key !== 'invest';
  const visible = rows.filter(r => r.plan || r.actual || (!r.hidden && opts.showEmpty));
  const empty = rows.length - visible.length;
  const color = key === 'income' ? '#008a17' : C[key];
  return `<table class="tbl btbl"><thead><tr><th>Mục</th><th>Kế hoạch</th><th>Thực tế</th><th>${outflow ? 'Còn lại' : 'Chênh lệch'}</th></tr></thead><tbody>
    ${visible.map(r => {
      const over = outflow && r.plan && r.actual > r.plan;
      return `<tr data-row="${esc(key)}|${esc(r.key)}" style="cursor:pointer${!r.plan && !r.actual ? ';opacity:.5' : ''}">
        <td><div class="ellipsis" style="max-width:120px">${esc(r.icon)} ${esc(r.name)}</div>${barCell(r.plan, r.actual, over ? '#d63a3b' : color)}</td>
        <td>${k(r.plan)}${r.planFromKids ? '<div class="tiny faint">từ mục con</div>' : ''}</td>
        <td class="bold">${k(r.actual)}</td>${varCell(r.plan, r.actual, outflow)}</tr>`;
    }).join('') || `<tr><td colspan="4" class="faint" style="text-align:center">Chưa có dữ liệu</td></tr>`}
    </tbody><tfoot><tr class="bold"><td>Tổng</td><td>${k(sec.plan)}</td><td>${k(sec.actual)}</td>${varCell(sec.plan, sec.actual, outflow)}</tr></tfoot></table>
    ${empty && !opts.showEmpty ? `<div class="hint" style="padding-top:6px"><a href="javascript:void 0" data-showempty>Hiện ${empty} mục chưa có số liệu</a> để đặt kế hoạch</div>` : ''}`;
}

function debtTable(rows, sec) {
  if (!rows.length) return `<div class="empty" style="padding:16px">Không có khoản nợ phải trả nào.<br><span class="tiny">Ghi bằng loại giao dịch <b>Đi vay</b> / <b>Trả nợ</b>.</span></div>`;
  return `<table class="tbl btbl"><thead><tr><th>Khoản nợ</th><th>Tổng nợ</th><th>Kế hoạch trả</th><th>Đã trả</th><th>Còn nợ</th></tr></thead><tbody>
    ${rows.map(r => `<tr data-row="debt|${esc(r.key)}" style="cursor:pointer"><td><div class="ellipsis" style="max-width:80px">${esc(r.name)}</div>${barCell(r.total, r.total - r.remaining, C.debt)}</td>
      <td>${k(r.total)}</td><td>${k(r.plan)}</td><td class="bold">${k(r.actual)}</td><td class="${r.remaining ? 'exp' : 'inc'}">${r.remaining ? k(r.remaining) : 'Xong'}</td></tr>`).join('')}
    </tbody><tfoot><tr class="bold"><td>Tổng</td><td>${k(rows.reduce((s, r) => s + r.total, 0))}</td><td>${k(sec.plan)}</td><td>${k(sec.actual)}</td><td>${k(rows.reduce((s, r) => s + r.remaining, 0))}</td></tr></tfoot></table>`;
}

const SHOW = {};
export function renderMonthly(view) {
  if (!MONTH) MONTH = monthStart(today());
  const m = monthlyBudget(MONTH);
  const md = toDate(MONTH);
  const label = `${String(md.getMonth() + 1).padStart(2, '0')}/${md.getFullYear()}`;
  const s = m.sec;

  // Phân bổ thu nhập thực tế
  const segs = [['fixed', 'Chi cố định', s.fixed.actual], ['variable', 'Chi linh hoạt', s.variable.actual], ['debt', 'Trả nợ', s.debt.actual], ['saving', 'Tiết kiệm', s.saving.actual], ['invest', 'Đầu tư', s.invest.actual]];
  const remainAlloc = Math.max(0, s.income.actual - m.outActual);
  segs.push(['remain', 'Còn lại', remainAlloc]);
  const allocBase = Math.max(s.income.actual, m.outActual, 1);

  const cf = [
    ['', 'Số dư đầu tháng', null, m.startBalance, 'start'],
    ['＋', 'Thu nhập', s.income.plan, s.income.actual, 'income'],
    ['−', 'Trả nợ', s.debt.plan, s.debt.actual, 'debt'],
    ['−', 'Chi cố định', s.fixed.plan, s.fixed.actual, 'fixed'],
    ['−', 'Chi linh hoạt', s.variable.plan, s.variable.actual, 'variable'],
    ['−', 'Tiết kiệm', s.saving.plan, s.saving.actual, 'saving'],
    ['−', 'Đầu tư', s.invest.plan, s.invest.actual, 'invest'],
  ];

  view.innerHTML = `
    <section class="hdr compact">
      <h1>Báo cáo</h1>
      ${reportSwitch('monthly')}
      <div class="row between" style="margin-top:12px">
        <button class="icon-btn" data-m="-1" aria-label="Tháng trước">‹</button>
        <div style="text-align:center"><div class="tiny" style="opacity:.85;letter-spacing:.6px">BẢNG NGÂN SÁCH</div><div class="bold" style="font-size:20px">Tháng ${label}</div></div>
        <button class="icon-btn" data-m="1" aria-label="Tháng sau">›</button>
      </div>
    </section>
    <div class="wrap">
      <div class="card">
        <div class="card-title">Dòng tiền</div>
        <table class="tbl btbl cf"><thead><tr><th></th><th>Kế hoạch</th><th>Thực tế</th></tr></thead><tbody>
          ${cf.map(([sign, name, plan, actual, key]) => `<tr ${key !== 'start' ? `data-jump="${key}" style="cursor:pointer"` : ''}><td><span class="faint" style="display:inline-block;width:14px">${sign}</span>${key !== 'start' && key !== 'income' ? `<span class="sw" style="background:${C[key]};margin-right:6px"></span>` : ''}${name}</td><td>${plan === null ? '<span class="faint">–</span>' : n(plan)}</td><td class="bold">${numFmt(actual)}</td></tr>`).join('')}
        </tbody><tfoot><tr class="bold" style="font-size:14px"><td>= Còn lại</td><td class="${m.remainPlan < 0 ? 'exp' : ''}">${numFmt(m.remainPlan)}</td><td class="${m.remainActual < 0 ? 'exp' : 'inc'}">${numFmt(m.remainActual)}</td></tr></tfoot></table>
        <div class="hint" style="padding-top:8px">Số dư thực tế cuối tháng (tiền mặt, ngân hàng, ví, thẻ): <b class="num">${money(m.endBalance)}</b>${Math.abs(m.other) >= 1 ? `<br>Chênh lệch khác ${money(m.other, { sign: true })}: gồm cho vay / đi vay / thu nợ, tiền sổ tiết kiệm đáo hạn, lãi nhập gốc…` : ''}</div>
      </div>

      <div class="card">
        <div class="card-title">Thu nhập đã đi đâu</div>
        <div style="padding:6px 16px 4px">
          <div style="display:flex;gap:2px;height:14px;border-radius:4px;overflow:hidden;background:#eef0f3">
            ${segs.filter(x => x[2] > 0).map(([k, l, v]) => `<div title="${l}: ${money(v)}" style="width:${v / allocBase * 100}%;background:${C[k]}"></div>`).join('')}
          </div>
        </div>
        <ul class="list">${segs.map(([k, l, v]) => `<li class="item" style="padding:7px 16px;cursor:default"><span class="sw" style="background:${C[k]}"></span><div class="grow small">${l}</div><div class="small num">${money(v)}</div><div class="small muted num" style="width:46px;text-align:right">${s.income.actual ? pct(v / s.income.actual) : '–'}</div></li>`).join('')}</ul>
        ${m.outActual > s.income.actual && s.income.actual > 0 ? `<div class="hint">⚠️ Tổng chi ra vượt thu nhập tháng ${money(m.outActual - s.income.actual)}, phần này lấy từ số dư đầu tháng.</div>` : ''}
      </div>

      <div class="card">
        <div class="card-title">Kế hoạch vs Thực tế</div>
        <div class="row small" style="padding:2px 16px 0;gap:14px"><span><span class="sw" style="background:${C.plan}"></span> Kế hoạch</span><span><span class="sw" style="background:${C.actual}"></span> Thực tế</span></div>
        <div class="chart-box" style="height:250px"><canvas data-pva aria-label="Kế hoạch so với thực tế"></canvas></div>
      </div>

      ${SEC.map(([key, title, icon]) => `
      <div class="card" id="sec-${key}">
        <div class="card-title"><span>${icon} ${title}</span><span class="num" style="text-transform:none;letter-spacing:0">${key === 'debt' ? '' : `${moneyShort(s[key].actual)} / ${moneyShort(s[key].plan)}`}</span></div>
        <div class="tiny faint" style="padding:0 16px 2px">Đơn vị: nghìn đồng</div>
        <div style="padding:0 4px 8px;overflow-x:auto">${key === 'debt' ? debtTable(m.debt, s.debt) : sectionTable(key, m[key], s[key], { showEmpty: !!SHOW[key] })}</div>
        ${(key === 'saving' || key === 'invest') && m[key].filter(r => r.key !== '__banksav').length === 0 ? `<div class="hint">Tạo tài khoản loại <b>${key === 'saving' ? 'Quỹ tích luỹ' : 'Đầu tư'}</b> (tab Tài khoản), rồi ghi <b>Chuyển khoản</b> từ tài khoản ngân hàng vào đó. Số tiền chuyển vào trong tháng sẽ hiện ở đây.</div>` : ''}
      </div>`).join('')}
      <div class="hint">Chạm vào một dòng để đặt <b>kế hoạch hàng tháng</b>. Kế hoạch chi tiêu dùng chung với <a href="#/budgets">Hạn mức chi</a>. Muốn đổi một hạng mục giữa <b>cố định</b> và <b>linh hoạt</b> thì chạm vào dòng đó.</div>
    </div>`;

  bindReportSwitch(view);
  view.querySelectorAll('[data-m]').forEach(b => b.addEventListener('click', () => { MONTH = addMonths(MONTH, +b.dataset.m); window.__rerender(); }));
  view.querySelectorAll('[data-jump]').forEach(el => el.addEventListener('click', () => document.getElementById('sec-' + el.dataset.jump)?.scrollIntoView({ behavior: 'smooth', block: 'start' })));
  view.querySelectorAll('[data-showempty]').forEach(a => a.addEventListener('click', () => { SHOW[a.closest('.card').id.slice(4)] = true; window.__rerender(); }));
  view.querySelectorAll('[data-row]').forEach(el => el.addEventListener('click', () => {
    const [sec, key] = el.dataset.row.split('|');
    const row = (sec === 'debt' ? m.debt : m[sec]).find(r => r.key === key);
    if (row) editRow(sec, row, m);
  }));

  const charts = [];
  const CH = window.Chart;
  const cv = view.querySelector('[data-pva]');
  if (CH && cv) {
    charts.push(new CH(cv, {
      type: 'bar',
      data: { labels: SEC.map(x => x[1]), datasets: [
        { label: 'Kế hoạch', data: SEC.map(x => s[x[0]].plan), backgroundColor: C.plan, borderRadius: 4, borderSkipped: 'start', maxBarThickness: 14 },
        { label: 'Thực tế', data: SEC.map(x => s[x[0]].actual), backgroundColor: SEC.map(x => x[0] === 'income' ? '#008a17' : C[x[0]]), borderRadius: 4, borderSkipped: 'start', maxBarThickness: 14 },
      ] },
      options: {
        indexAxis: 'y', maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        datasets: { bar: { categoryPercentage: 0.72, barPercentage: 0.92 } },
        scales: { x: { beginAtZero: true, border: { display: false }, ticks: { callback: v => moneyShort(v), maxTicksLimit: 5 } }, y: { grid: { display: false } } },
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ` ${c.dataset.label}: ${money(c.raw)}` } } },
      },
    }));
  }
  return { charts };
}

// Đặt kế hoạch cho 1 dòng
function editRow(sec, row, m) {
  const kind = sec === 'fixed' || sec === 'variable' ? 'expense' : sec;
  const isCat = kind === 'expense' || (kind === 'income' && row.key !== '__interest');
  const cat = isCat ? get('categories', row.key) : null;
  const existing = findPlan(kind, row.key);
  const html = `
    <div class="card form" style="margin:0 12px">
      <div class="field"><div class="fi">🎯</div><div class="fc"><label class="lb">${kind === 'debt' ? 'Kế hoạch trả mỗi tháng' : kind === 'income' ? 'Thu nhập dự kiến mỗi tháng' : kind === 'expense' ? 'Kế hoạch chi mỗi tháng' : 'Kế hoạch bỏ vào mỗi tháng'}</label>
        <input data-amt inputmode="numeric" placeholder="0" value="${existing ? numFmt(existing.amount) : ''}"></div></div>
      ${kind === 'expense' && cat ? `<div class="field"><div class="fi">📋</div><div class="fc"><label class="lb">Nhóm</label>
        <div class="seg light" style="margin-top:4px"><button data-g="fixed" class="${catGroup(cat) === 'fixed' ? 'on' : ''}">Chi cố định</button><button data-g="variable" class="${catGroup(cat) === 'variable' ? 'on' : ''}">Chi linh hoạt</button></div></div></div>` : ''}
    </div>
    <div class="preview" style="margin-top:12px">
      <div class="r"><span>Thực tế tháng này</span><b>${money(row.actual)}</b></div>
      ${kind === 'debt' ? `<div class="r"><span>Còn nợ</span><b>${money(row.remaining)}</b></div>` : ''}
      ${row.balance !== undefined ? `<div class="r"><span>Số dư tài khoản</span><b>${money(row.balance)}</b></div>` : ''}
    </div>
    ${row.planFromKids ? `<div class="hint">Kế hoạch hiện tại là tổng hạn mức của các hạng mục con. Nhập số ở đây sẽ đặt hạn mức cho cả nhóm ${esc(row.name)}.</div>` : ''}
    ${kind === 'expense' ? `<div class="hint">Kế hoạch chi cũng là <b>Hạn mức chi</b> của hạng mục này, app sẽ cảnh báo khi sắp vượt.</div>` : ''}
    <div class="btns">${isCat ? '<button class="btn ghost" data-txs>Xem giao dịch</button>' : ''}<button class="btn" data-ok>Lưu</button></div>`;
  openSheet(`${row.icon} ${row.name}`, html, (body, close) => {
    bindMoneyInput(body.querySelector('[data-amt]'));
    let group = cat ? catGroup(cat) : null;
    body.querySelectorAll('[data-g]').forEach(b => b.addEventListener('click', () => {
      group = b.dataset.g; body.querySelectorAll('[data-g]').forEach(x => x.classList.toggle('on', x === b));
    }));
    body.querySelector('[data-txs]')?.addEventListener('click', () => {
      const ids = new Set([row.key, ...catChildrenIds(row.key)]);
      const list = txSorted(flows(m.from, m.to).filter(f => f.tx && ids.has(f.categoryId)).map(f => f.tx));
      close();
      openSheet(row.name, `<div class="card" style="margin:0 12px">${txGrouped(list)}</div>`, b => bindTxClicks(b));
    });
    body.querySelector('[data-ok]').addEventListener('click', () => {
      const amount = parseMoney(body.querySelector('[data-amt]').value);
      if (cat && group && group !== catGroup(cat)) upsert('categories', { ...cat, group }, { silent: true });
      if (amount > 0) {
        const rec = existing ? { ...existing, amount } : { kind: kind === 'expense' ? '' : kind, amount };
        if (!existing) {
          if (kind === 'expense' || kind === 'income') rec.categoryId = row.key;
          else if (kind === 'debt') rec.person = row.key;
          else rec.accountId = row.key;
        }
        upsert('budgets', rec);
      } else if (existing) remove('budgets', existing.id);
      else window.__rerender();
      close(); toast('Đã lưu kế hoạch');
    });
  });
}
