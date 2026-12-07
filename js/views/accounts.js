import { all, get, upsert, remove } from '../store.js';
import { esc, money, today, fmtDate, numFmt, parseMoney, bindMoneyInput, toast, d10, daysBetween, addMonths } from '../util.js';
import { balances, creditInfo, savingTimeline, savingPreview, debtsByPerson, txSorted } from '../calc.js';
import { topbar, txGrouped, bindTxClicks, accountOptions, accIcon, goBack, ICON, openSheet, accName } from '../ui.js';
import { ACCOUNT_TYPES } from '../defaults.js';

let TAB = 'accounts';

export function renderAccounts(view, query) {
  const qp = new URLSearchParams(query || '');
  if (qp.get('tab')) TAB = qp.get('tab');
  const t = today();
  view.innerHTML = `
    <section class="hdr compact">
      <div class="seg">${[['accounts', 'Tài khoản'], ['savings', 'Tiết kiệm'], ['debts', 'Vay nợ']].map(([k, l]) => `<button data-tab="${k}" class="${TAB === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div data-hdrsum style="margin-top:12px"></div>
    </section>
    <div class="wrap" data-body></div>`;
  view.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { TAB = b.dataset.tab; window.__rerender(['']); }));
  const hdr = view.querySelector('[data-hdrsum]'), body = view.querySelector('[data-body]');
  if (TAB === 'accounts') accountsTab(hdr, body, t);
  else if (TAB === 'savings') savingsTab(hdr, body, t);
  else debtsTab(hdr, body, t);
  body.querySelectorAll('[data-href]').forEach(el => el.addEventListener('click', () => location.hash = el.dataset.href));
}

function accountsTab(hdr, body, t) {
  const b = balances(t);
  const accs = all('accounts').slice().sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
  const active = accs.filter(a => !a.archived), archived = accs.filter(a => a.archived);
  const total = active.filter(a => a.type !== 'credit').reduce((s, a) => s + (b[a.id] || 0), 0);
  const creditDebt = active.filter(a => a.type === 'credit').reduce((s, a) => s + Math.max(0, -(b[a.id] || 0)), 0);
  hdr.innerHTML = `<div class="sub">Tổng số dư</div><div class="big num">${money(total)}</div>${creditDebt ? `<div class="sub num">Dư nợ thẻ tín dụng: <b>${money(creditDebt)}</b></div>` : ''}`;
  const item = a => {
    let sub = ACCOUNT_TYPES[a.type]?.label || '';
    let amt = `<div class="amt ${(b[a.id] || 0) < 0 ? 'exp' : ''}">${money(b[a.id] || 0)}</div>`;
    if (a.type === 'credit') {
      const ci = creditInfo(a, t);
      sub = ci.limit ? `Còn hạn mức ${money(ci.available)}` : 'Thẻ tín dụng';
      if (ci.remainingDue > 0 && ci.dueDate) sub += ` · Trả ${money(ci.remainingDue)} trước ${fmtDate(ci.dueDate).slice(0, 5)}`;
      amt = `<div class="amt">${ci.debt ? `<span class="exp">Nợ ${money(ci.debt)}</span>` : money(ci.balance)}</div>`;
    }
    return `<li class="item" data-href="#/account/${esc(a.id)}"><div class="ic">${esc(accIcon(a))}</div><div class="grow"><div class="t1 ellipsis">${esc(a.name)}</div><div class="t2 ellipsis">${esc(sub)}</div></div>${amt}</li>`;
  };
  const groups = Object.keys(ACCOUNT_TYPES).map(type => [type, active.filter(a => a.type === type)]).filter(([, l]) => l.length);
  body.innerHTML = `
    ${groups.map(([type, list]) => `<div class="card"><div class="card-title">${ACCOUNT_TYPES[type].label}</div><ul class="list">${list.map(item).join('')}</ul></div>`).join('') || '<div class="card empty">Chưa có tài khoản</div>'}
    ${archived.length ? `<div class="card"><div class="card-title">Đã ẩn (${archived.length})</div><ul class="list">${archived.map(item).join('')}</ul></div>` : ''}
    <button class="btn" data-href="#/account-edit/new">＋ Thêm tài khoản</button>`;
}

function savingsTab(hdr, body, t) {
  const list = all('savings').map(s => ({ s, tl: savingTimeline(s, t) }));
  const active = list.filter(x => x.tl.status === 'active').sort((a, b) => (a.tl.current?.end || '').localeCompare(b.tl.current?.end || ''));
  const done = list.filter(x => x.tl.status !== 'active');
  const total = active.reduce((s, x) => s + x.tl.value, 0);
  const accrued = active.reduce((s, x) => s + (x.tl.current?.accrued || 0), 0);
  const expected = active.reduce((s, x) => s + (x.tl.current?.interest || 0), 0);
  hdr.innerHTML = `<div class="sub">Tổng tiền gửi tiết kiệm</div><div class="big num">${money(total)}</div>
    <div class="sub num">Lãi tạm tính đến hôm nay: <b>${money(accrued)}</b> · Lãi kỳ này khi đáo hạn: <b>${money(expected)}</b></div>`;
  const item = ({ s, tl }) => {
    const c = tl.current;
    const prog = c ? Math.min(100, c.held / c.days * 100) : 100;
    return `<li class="item" data-href="#/saving/${esc(s.id)}" style="align-items:flex-start">
      <div class="ic">🏦</div>
      <div class="grow">
        <div class="row between"><div class="t1 ellipsis">${esc(s.name || s.bank)}</div><div class="amt">${money(tl.value || s.principal)}</div></div>
        <div class="t2">${esc(s.bank || '')} · ${s.termMonths} tháng · ${String(s.rate).replace('.', ',')}%/năm${s.rollover === 'principal' ? ' · Tái tục gốc' : s.rollover === 'principal_interest' ? ' · Tái tục gốc + lãi' : ''}</div>
        ${c ? `<div class="bar" style="margin:7px 0 4px"><i style="width:${prog}%"></i></div>
        <div class="row between tiny muted"><span>Đáo hạn ${fmtDate(c.end)} · còn ${c.daysLeft} ngày</span><span class="inc">+${money(c.interest)}</span></div>`
        : `<div class="tiny muted" style="margin-top:3px">${tl.status === 'closed' ? 'Đã tất toán' : 'Đã đáo hạn'} ${fmtDate(tl.cycles.at(-1)?.end)}</div>`}
      </div></li>`;
  };
  body.innerHTML = `
    ${active.length ? `<div class="card"><div class="card-title">Đang gửi (${active.length})</div><ul class="list">${active.map(item).join('')}</ul></div>` : `<div class="card empty"><div class="e">🏦</div>Chưa có sổ tiết kiệm nào</div>`}
    ${done.length ? `<div class="card"><div class="card-title">Đã tất toán / đáo hạn</div><ul class="list">${done.map(item).join('')}</ul></div>` : ''}
    <button class="btn" data-href="#/saving-edit/new">＋ Thêm sổ tiết kiệm</button>`;
}

function debtsTab(hdr, body, t) {
  const ppl = debtsByPerson(t);
  const recv = ppl.reduce((s, p) => s + Math.max(0, p.receivable), 0);
  const pay = ppl.reduce((s, p) => s + Math.max(0, p.payable), 0);
  hdr.innerHTML = `<div class="kpis" style="background:rgba(255,255,255,.12);border-radius:12px">
    <div class="kpi"><div class="l" style="color:#fff;opacity:.85">Cần thu</div><div class="v">${money(recv)}</div></div>
    <div class="kpi" style="border-color:rgba(255,255,255,.2)"><div class="l" style="color:#fff;opacity:.85">Cần trả</div><div class="v">${money(pay)}</div></div></div>`;
  const open = ppl.filter(p => Math.round(p.receivable) !== 0 || Math.round(p.payable) !== 0);
  const closed = ppl.filter(p => !open.includes(p));
  const item = p => `<li class="item" data-href="#/debt/${encodeURIComponent(p.person)}"><div class="ic">👤</div><div class="grow"><div class="t1">${esc(p.person)}</div><div class="t2">${p.txs.length} giao dịch</div></div>
    <div class="amt">${p.receivable > 0 ? `<div class="inc">Thu ${money(p.receivable)}</div>` : ''}${p.payable > 0 ? `<div class="exp">Trả ${money(p.payable)}</div>` : ''}${!open.includes(p) ? '<span class="pill green">Đã xong</span>' : ''}</div></li>`;
  body.innerHTML = `
    ${open.length ? `<div class="card"><div class="card-title">Đang theo dõi</div><ul class="list">${open.map(item).join('')}</ul></div>` : `<div class="card empty"><div class="e">🤝</div>Không có khoản vay / cho vay nào</div>`}
    ${closed.length ? `<div class="card"><div class="card-title">Đã hoàn tất</div><ul class="list">${closed.map(item).join('')}</ul></div>` : ''}
    <div class="row"><button class="btn ghost" data-href="#/tx/new?type=lend">＋ Cho vay</button><button class="btn ghost" data-href="#/tx/new?type=borrow">＋ Đi vay</button></div>`;
}

// ---------------- Chi tiết tài khoản ----------------
export function renderAccountDetail(view, id) {
  const a = get('accounts', id);
  if (!a) { view.innerHTML = topbar('Không tìm thấy', { fallback: '#/accounts' }); return; }
  const t = today();
  const bal = balances(t)[a.id] || 0;
  const txs = txSorted().filter(x => x.accountId === id || x.toAccountId === id);
  const svEv = [];
  for (const s of all('savings')) for (const e of savingTimeline(s, t).events) if (e.accountId === id) svEv.push({ ...e, s });
  svEv.sort((x, y) => y.date.localeCompare(x.date));
  let creditHTML = '';
  if (a.type === 'credit') {
    const ci = creditInfo(a, t);
    creditHTML = `<div class="card"><dl class="kv">
      ${ci.limit ? `<dt>Hạn mức</dt><dd>${money(ci.limit)}</dd><dt>Còn khả dụng</dt><dd class="${ci.available < 0 ? 'exp' : 'inc'}">${money(ci.available)}</dd>` : ''}
      <dt>Dư nợ hiện tại</dt><dd class="exp">${money(ci.debt)}</dd>
      ${ci.statementDate ? `<dt>Sao kê gần nhất</dt><dd>${fmtDate(ci.statementDate)}</dd>
      <dt>Dư nợ sao kê</dt><dd>${money(ci.statementDebt)}</dd>
      <dt>Đã thanh toán sau sao kê</dt><dd class="inc">${money(ci.paidSince)}</dd>
      <dt>Còn phải trả</dt><dd class="${ci.remainingDue > 0 ? 'exp' : 'inc'}"><b>${money(ci.remainingDue)}</b></dd>
      ${ci.dueDate ? `<dt>Hạn thanh toán</dt><dd>${fmtDate(ci.dueDate)}${ci.remainingDue > 0 ? ` (${daysBetween(t, ci.dueDate) >= 0 ? 'còn ' + daysBetween(t, ci.dueDate) + ' ngày' : 'quá hạn'})` : ''}</dd>` : ''}
      <dt>Chi tiêu kỳ hiện tại</dt><dd>${money(ci.spentSince)}</dd>
      <dt>Kỳ sao kê tới</dt><dd>${fmtDate(ci.nextStatementDate)}</dd>` : `<dt class="tiny" style="grid-column:1/-1">Thêm ngày sao kê & hạn thanh toán trong phần sửa thẻ để theo dõi kỳ thanh toán.</dt>`}
    </dl></div>
    <button class="btn" data-href="#/tx/new?type=transfer&to=${esc(a.id)}${ci.remainingDue > 0 ? '&amount=' + ci.remainingDue : ''}">💸 Thanh toán thẻ</button>`;
  }
  const svLabel = { deposit: 'Gửi tiết kiệm', maturity: 'Tất toán khi đáo hạn', close: 'Rút trước hạn', interest: 'Nhận lãi tiết kiệm' };
  view.innerHTML = `
    ${topbar(a.name, { fallback: '#/accounts', right: `<button class="icon-btn" data-href="#/account-edit/${esc(a.id)}">${ICON.edit}</button>` })}
    <section class="hdr compact" style="padding-top:4px"><div class="sub">${esc(ACCOUNT_TYPES[a.type]?.label || '')}${a.archived ? ' · Đã ẩn' : ''}</div><div class="big num">${a.type === 'credit' && bal < 0 ? 'Nợ ' + money(-bal) : money(bal)}</div>${a.note ? `<div class="sub">${esc(a.note)}</div>` : ''}</section>
    <div class="wrap">
      ${creditHTML}
      ${svEv.length ? `<div class="card"><div class="card-title">Dòng tiền tiết kiệm</div><ul class="list">${svEv.map(e => `<li class="item" data-href="#/saving/${esc(e.s.id)}"><div class="ic">🏦</div><div class="grow"><div class="t1">${svLabel[e.kind]}</div><div class="t2">${fmtDate(e.date)} · ${esc(e.s.name || e.s.bank)}</div></div><div class="amt ${e.amount < 0 ? 'exp' : 'inc'}">${money(e.amount, { sign: true })}</div></li>`).join('')}</ul></div>` : ''}
      <div class="card"><div class="card-title">Giao dịch (${txs.length})<a href="#/tx/new?account=${esc(a.id)}">＋ Ghi chép</a></div>${txGrouped(txs.slice(0, 40))}
        ${txs.length > 40 ? `<div class="card-pad" style="text-align:center"><a href="#/history?account=${esc(a.id)}">Xem tất cả ${txs.length} giao dịch ›</a></div>` : ''}</div>
      <div class="hint">Số dư = số dư ban đầu ${money(a.openingBalance || 0)} + các giao dịch${svEv.length ? ' + dòng tiền tiết kiệm' : ''}.</div>
    </div>`;
  bindTxClicks(view);
  view.querySelectorAll('[data-href]').forEach(el => el.addEventListener('click', () => location.hash = el.dataset.href));
}

// ---------------- Form tài khoản ----------------
export function renderAccountForm(view, id) {
  const isNew = id === 'new';
  const a = isNew ? { type: 'bank', name: '', icon: '', openingBalance: 0, archived: false, order: all('accounts').length } : { ...get('accounts', id) };
  if (!isNew && !a.id) { view.innerHTML = topbar('Không tìm thấy'); return; }
  const draw = () => {
    const credit = a.type === 'credit';
    view.innerHTML = `
      ${topbar(isNew ? 'Thêm tài khoản' : 'Sửa tài khoản', { fallback: '#/accounts' })}
      <div class="wrap"><div class="card form">
        <div class="field"><div class="fi">🏷️</div><div class="fc"><label class="lb">Tên tài khoản</label><input data-k="name" placeholder="VD: Vietcombank, MoMo, Thẻ VIB…" value="${esc(a.name)}"></div></div>
        <div class="field"><div class="fi">📂</div><div class="fc"><label class="lb">Loại</label><select data-k="type">${Object.entries(ACCOUNT_TYPES).map(([k, v]) => `<option value="${k}" ${k === a.type ? 'selected' : ''}>${v.icon} ${v.label}</option>`).join('')}</select></div></div>
        <div class="field"><div class="fi">😀</div><div class="fc"><label class="lb">Biểu tượng (emoji, tuỳ chọn)</label><input data-k="icon" maxlength="4" placeholder="${ACCOUNT_TYPES[a.type].icon}" value="${esc(a.icon || '')}"></div></div>
        <div class="field"><div class="fi">💰</div><div class="fc"><label class="lb">${credit ? 'Dư nợ ban đầu (số tiền đang nợ thẻ)' : 'Số dư ban đầu'}</label><input data-money="openingBalance" inputmode="numeric" value="${numFmt(credit ? -(a.openingBalance || 0) : (a.openingBalance || 0))}"></div></div>
        ${credit ? `
        <div class="field"><div class="fi">📏</div><div class="fc"><label class="lb">Hạn mức tín dụng</label><input data-money="creditLimit" inputmode="numeric" value="${numFmt(a.creditLimit || 0)}"></div></div>
        <div class="field"><div class="fi">🧾</div><div class="fc"><label class="lb">Ngày sao kê hàng tháng (1–31)</label><input data-k="statementDay" type="number" min="1" max="31" value="${a.statementDay || ''}" placeholder="VD: 20"></div></div>
        <div class="field"><div class="fi">⏰</div><div class="fc"><label class="lb">Ngày đến hạn thanh toán (1–31)</label><input data-k="dueDay" type="number" min="1" max="31" value="${a.dueDay || ''}" placeholder="VD: 5"></div></div>` : ''}
        <div class="field"><div class="fi">📝</div><div class="fc"><label class="lb">Ghi chú</label><input data-k="note" value="${esc(a.note || '')}"></div></div>
        <div class="field"><div class="fi">🙈</div><div class="fc">Ẩn tài khoản (ngừng sử dụng)</div><label class="switch"><input type="checkbox" data-k="archived" ${a.archived ? 'checked' : ''}><span></span></label></div>
      </div>
      ${!isNew ? `<div class="hint">Số dư ban đầu là số tiền có trong tài khoản trước khi bắt đầu ghi chép bằng app.</div>` : ''}
      </div>
      <div class="btns">${!isNew ? '<button class="btn danger" data-del>Xoá</button>' : ''}<button class="btn" data-save>Lưu</button></div>`;
    view.querySelectorAll('[data-money]').forEach(el => bindMoneyInput(el, { allowNegative: !credit }));
    view.querySelector('[data-k="type"]').addEventListener('change', () => { read(); draw(); });
    view.querySelector('[data-save]').addEventListener('click', save);
    view.querySelector('[data-del]')?.addEventListener('click', del);
  };
  const read = () => {
    const wasCredit = a.type === 'credit';
    view.querySelectorAll('[data-k]').forEach(el => { a[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value.trim(); });
    view.querySelectorAll('[data-money]').forEach(el => { a[el.dataset.money] = parseMoney(el.value); });
    if (wasCredit) a.openingBalance = -Math.abs(a.openingBalance || 0);
    a.statementDay = Number(a.statementDay) || ''; a.dueDay = Number(a.dueDay) || '';
  };
  const save = () => {
    read();
    if (!a.name) return toast('Nhập tên tài khoản');
    upsert('accounts', a);
    toast('Đã lưu tài khoản');
    goBack('#/accounts');
  };
  const del = () => {
    const used = all('transactions').some(t => t.accountId === a.id || t.toAccountId === a.id) || all('savings').some(s => s.sourceAccountId === a.id || s.receiveAccountId === a.id);
    if (used) return alert('Tài khoản đã có giao dịch nên không xoá được. Bạn có thể bật "Ẩn tài khoản" thay vì xoá.');
    if (!confirm('Xoá tài khoản này?')) return;
    remove('accounts', a.id); location.replace('#/accounts');
  };
  draw();
}

// ---------------- Sổ tiết kiệm ----------------
export function renderSavingDetail(view, id) {
  const s = get('savings', id);
  if (!s) { view.innerHTML = topbar('Không tìm thấy', { fallback: '#/accounts' }); return; }
  const t = today();
  const tl = savingTimeline(s, t);
  const c = tl.current;
  const statusPill = tl.status === 'active' ? '<span class="pill">Đang gửi</span>' : tl.status === 'closed' ? '<span class="pill gray">Đã tất toán</span>' : '<span class="pill green">Đã đáo hạn</span>';
  const totalInterest = tl.cycles.reduce((x, cy) => x + (cy.current ? 0 : cy.interest), 0);
  const roll = { none: 'Không tái tục', principal: 'Tái tục gốc (lãi trả về tài khoản)', principal_interest: 'Tái tục cả gốc và lãi' }[s.rollover || 'none'];
  view.innerHTML = `
    ${topbar(s.name || s.bank || 'Sổ tiết kiệm', { fallback: '#/accounts', right: `<button class="icon-btn" data-href="#/saving-edit/${esc(s.id)}">${ICON.edit}</button>` })}
    <section class="hdr compact" style="padding-top:4px">
      <div class="sub">${esc(s.bank || '')} ${statusPill}</div>
      <div class="big num">${money(tl.value || s.principal)}</div>
      ${c ? `<div class="sub num">Kỳ hiện tại: ${fmtDate(c.start)} → ${fmtDate(c.end)} · còn ${c.daysLeft} ngày</div>` : ''}
    </section>
    <div class="wrap">
      ${c ? `<div class="card"><div class="card-title">Kỳ hiện tại</div><dl class="kv">
        <dt>Tiền gốc kỳ này</dt><dd>${money(c.principal)}</dd>
        <dt>Lãi suất</dt><dd>${String(c.rate).replace('.', ',')}%/năm</dd>
        <dt>Số ngày tính lãi</dt><dd>${c.days} ngày</dd>
        <dt>Lãi khi đáo hạn</dt><dd class="inc">+${money(c.interest)}</dd>
        <dt>Nhận khi đáo hạn</dt><dd><b>${money(c.principal + c.interest)}</b></dd>
        <dt>Đã gửi được</dt><dd>${c.held} ngày</dd>
        <dt>Lãi tạm tính đến hôm nay</dt><dd>${money(c.accrued)}</dd>
      </dl>
      <div class="preview" style="background:#fff7e0">
        <div class="bold small" style="margin-bottom:4px">Nếu rút trước hạn hôm nay</div>
        <div class="r"><span>Lãi không kỳ hạn (${String(s.nonTermRate || 0).replace('.', ',')}%/năm × ${c.held} ngày)</span><b>${money(c.earlyInterest)}</b></div>
        <div class="r"><span>Nhận về</span><b>${money(c.principal + c.earlyInterest)}</b></div>
        <div class="r"><span>Mất so với chờ đáo hạn</span><b class="exp">${money(c.interest - c.earlyInterest)}</b></div>
      </div></div>` : ''}
      <div class="card"><div class="card-title">Thông tin sổ</div><dl class="kv">
        <dt>Ngân hàng</dt><dd>${esc(s.bank || '—')}</dd>
        <dt>Số tiền gửi ban đầu</dt><dd>${money(s.principal)}</dd>
        <dt>Ngày gửi</dt><dd>${fmtDate(s.openDate)}</dd>
        <dt>Kỳ hạn</dt><dd>${s.termMonths} tháng</dd>
        <dt>Lãi suất</dt><dd>${String(s.rate).replace('.', ',')}%/năm</dd>
        <dt>Lãi không kỳ hạn</dt><dd>${String(s.nonTermRate || 0).replace('.', ',')}%/năm</dd>
        <dt>Trả lãi</dt><dd>Cuối kỳ</dd>
        <dt>Khi đáo hạn</dt><dd>${roll}</dd>
        <dt>Trích tiền từ</dt><dd>${s.sourceAccountId ? esc(accName(s.sourceAccountId)) : 'Không (sổ có sẵn)'}</dd>
        <dt>Tài khoản nhận</dt><dd>${esc(accName(s.receiveAccountId))}</dd>
        <dt>Tổng lãi đã nhận</dt><dd class="inc">${money(totalInterest)}</dd>
        ${s.note ? `<dt>Ghi chú</dt><dd>${esc(s.note)}</dd>` : ''}
      </dl></div>
      <div class="card"><div class="card-title">Các kỳ gửi</div>
        <table class="tbl"><thead><tr><th>Kỳ</th><th>Gốc (đ)</th><th>Ngày</th><th>Lãi (đ)</th></tr></thead><tbody>
        ${tl.cycles.map(cy => `<tr><td>${fmtDate(cy.start).slice(0, 6)}${fmtDate(cy.start).slice(8)}<br>→ ${fmtDate(cy.end).slice(0, 6)}${fmtDate(cy.end).slice(8)}${cy.early ? ' <span class="pill amber">rút sớm</span>' : cy.current ? ' <span class="pill">hiện tại</span>' : ''}</td><td>${numFmt(cy.principal)}</td><td>${cy.days}</td><td class="inc">${numFmt(cy.interest)}</td></tr>`).join('')}
        </tbody></table>
        <div class="hint" style="padding-top:8px">Lãi = Gốc × Lãi suất năm × Số ngày thực gửi / 365</div>
      </div>
      ${tl.status === 'active' ? `<button class="btn" data-close>Tất toán sổ</button>` : s.status === 'closed' ? `<button class="btn ghost" data-reopen>Huỷ tất toán</button>` : ''}
      <button class="btn danger" data-del>Xoá sổ</button>
    </div>`;
  view.querySelectorAll('[data-href]').forEach(el => el.addEventListener('click', () => location.hash = el.dataset.href));
  view.querySelector('[data-del]').addEventListener('click', () => {
    if (!confirm('Xoá sổ tiết kiệm này? Các dòng tiền liên quan cũng sẽ biến mất khỏi số dư tài khoản.')) return;
    remove('savings', s.id); location.replace('#/accounts?tab=savings');
  });
  view.querySelector('[data-reopen]')?.addEventListener('click', () => { upsert('savings', { ...s, status: 'active', closeDate: '' }); toast('Đã mở lại sổ'); });
  view.querySelector('[data-close]')?.addEventListener('click', () => {
    openSheet('Tất toán sổ', `
      <div class="card form" style="margin:0 12px">
        <div class="field"><div class="fi">📅</div><div class="fc"><label class="lb">Ngày tất toán</label><input type="date" data-cd value="${c && c.end <= t ? c.end : t}" min="${esc(d10(s.openDate))}"></div></div>
        <div class="field"><div class="fi">👛</div><div class="fc"><label class="lb">Tiền về tài khoản</label><select data-ra>${accountOptions(s.receiveAccountId)}</select></div></div>
      </div>
      <div class="preview" data-pv style="margin-top:12px"></div>
      <div class="btns"><button class="btn" data-ok>Xác nhận tất toán</button></div>`, (body, close) => {
      const pv = () => {
        const cd = body.querySelector('[data-cd]').value;
        const tl2 = savingTimeline({ ...s, status: 'closed', closeDate: cd }, cd);
        const ev = tl2.events.filter(e => e.kind === 'close' || e.kind === 'maturity').at(-1);
        body.querySelector('[data-pv]').innerHTML = ev ? `<div class="r"><span>${ev.kind === 'close' ? 'Rút trước hạn, lãi không kỳ hạn' : 'Đúng hạn, lãi theo kỳ hạn'}</span><b class="inc">+${money(ev.interest)}</b></div><div class="r"><span>Tổng nhận về</span><b>${money(ev.amount)}</b></div>` : '';
      };
      body.querySelector('[data-cd]').addEventListener('change', pv); pv();
      body.querySelector('[data-ok]').addEventListener('click', () => {
        upsert('savings', { ...s, status: 'closed', closeDate: body.querySelector('[data-cd]').value, receiveAccountId: body.querySelector('[data-ra]').value });
        close(); toast('Đã tất toán sổ');
      });
    });
  });
}

export function renderSavingForm(view, id) {
  const isNew = id === 'new';
  const banks = all('accounts').filter(a => a.type === 'bank' && !a.archived);
  const s = isNew ? { name: '', bank: '', principal: 0, openDate: today(), termMonths: 6, rate: 5, nonTermRate: 0.1, rollover: 'none', sourceAccountId: '', receiveAccountId: banks[0]?.id || all('accounts')[0]?.id || '', status: 'active', note: '' } : { ...get('savings', id) };
  if (!isNew && !s.id) { view.innerHTML = topbar('Không tìm thấy'); return; }
  view.innerHTML = `
    ${topbar(isNew ? 'Thêm sổ tiết kiệm' : 'Sửa sổ tiết kiệm', { fallback: '#/accounts?tab=savings' })}
    <div class="wrap"><div class="card form">
      <div class="field"><div class="fi">🏷️</div><div class="fc"><label class="lb">Tên sổ</label><input data-k="name" placeholder="VD: Sổ quỹ dự phòng" value="${esc(s.name)}"></div></div>
      <div class="field"><div class="fi">🏦</div><div class="fc"><label class="lb">Ngân hàng gửi</label><input data-k="bank" list="banks" placeholder="VD: Techcombank" value="${esc(s.bank)}"><datalist id="banks">${['Vietcombank', 'Techcombank', 'VPBank', 'MB Bank', 'ACB', 'BIDV', 'VietinBank', 'Agribank', 'TPBank', 'Sacombank', 'HDBank', 'VIB', 'OCB', 'SHB', 'Cake', 'Timo', 'CAKE by VPBank'].map(b => `<option value="${b}">`).join('')}</datalist></div></div>
      <div class="field"><div class="fi">💰</div><div class="fc"><label class="lb">Số tiền gửi ban đầu</label><input data-money="principal" inputmode="numeric" value="${s.principal ? numFmt(s.principal) : ''}" placeholder="0"></div></div>
      <div class="field"><div class="fi">📅</div><div class="fc"><label class="lb">Ngày gửi</label><input type="date" data-k="openDate" value="${esc(d10(s.openDate))}"></div></div>
      <div class="field"><div class="fi">⏳</div><div class="fc"><label class="lb">Kỳ hạn (tháng)</label><input type="number" data-k="termMonths" min="1" max="120" value="${s.termMonths}"></div></div>
      <div style="padding:0 16px 10px"><div class="chips">${[1, 3, 6, 9, 12, 13, 18, 24, 36].map(m => `<button class="chip ${+s.termMonths === m ? 'on' : ''}" data-term="${m}">${m}T</button>`).join('')}</div></div>
      <div class="field"><div class="fi">📈</div><div class="fc"><label class="lb">Lãi suất (%/năm)</label><input type="number" step="0.01" inputmode="decimal" data-k="rate" value="${s.rate}"></div></div>
      <div class="field"><div class="fi">📉</div><div class="fc"><label class="lb">Lãi suất không kỳ hạn khi rút trước hạn (%/năm)</label><input type="number" step="0.01" inputmode="decimal" data-k="nonTermRate" value="${s.nonTermRate ?? 0.1}"></div></div>
      <div class="field"><div class="fi">💵</div><div class="fc"><label class="lb">Hình thức trả lãi</label><select data-k="payout"><option value="end">Lãi cuối kỳ</option></select></div></div>
      <div class="field"><div class="fi">🔁</div><div class="fc"><label class="lb">Khi đáo hạn</label><select data-k="rollover">
        <option value="none" ${s.rollover === 'none' ? 'selected' : ''}>Không tái tục (tất toán, rút cả gốc và lãi)</option>
        <option value="principal" ${s.rollover === 'principal' ? 'selected' : ''}>Tái tục gốc, lãi trả về tài khoản</option>
        <option value="principal_interest" ${s.rollover === 'principal_interest' ? 'selected' : ''}>Tái tục cả gốc và lãi</option></select></div></div>
      <div class="field"><div class="fi">📤</div><div class="fc"><label class="lb">Trích tiền gửi từ tài khoản</label><select data-k="sourceAccountId">${accountOptions(s.sourceAccountId, { empty: 'Không trừ (sổ đã có từ trước)' })}</select></div></div>
      <div class="field"><div class="fi">📥</div><div class="fc"><label class="lb">Tài khoản nhận gốc/lãi</label><select data-k="receiveAccountId">${accountOptions(s.receiveAccountId)}</select></div></div>
      <div class="field"><div class="fi">📝</div><div class="fc"><label class="lb">Ghi chú</label><input data-k="note" value="${esc(s.note || '')}"></div></div>
    </div>
    <div class="preview" data-pv></div>
    <div class="hint">Lãi = Gốc × Lãi suất năm × Số ngày thực gửi / 365 (cách hầu hết ngân hàng VN tính). Nếu ngân hàng báo số lãi hơi khác, bạn chỉnh lại lãi suất cho khớp.</div>
    </div>
    <div class="btns"><button class="btn" data-save>Lưu</button></div>`;
  view.querySelectorAll('[data-money]').forEach(el => bindMoneyInput(el));
  const read = () => {
    view.querySelectorAll('[data-k]').forEach(el => { s[el.dataset.k] = el.value.trim(); });
    view.querySelectorAll('[data-money]').forEach(el => { s[el.dataset.money] = parseMoney(el.value); });
    s.termMonths = Math.max(1, parseInt(s.termMonths, 10) || 1);
    s.rate = parseFloat(String(s.rate).replace(',', '.')) || 0;
    s.nonTermRate = parseFloat(String(s.nonTermRate).replace(',', '.')) || 0;
  };
  const pv = () => {
    read();
    const p = savingPreview(s);
    view.querySelector('[data-pv]').innerHTML = `
      <div class="r"><span>Ngày đáo hạn</span><b>${fmtDate(p.end)}</b></div>
      <div class="r"><span>Số ngày tính lãi</span><b>${p.days} ngày</b></div>
      <div class="r"><span>Tiền lãi cuối kỳ</span><b class="inc">+${money(p.interest)}</b></div>
      <div class="r"><span>Tổng nhận khi đáo hạn</span><b>${money(p.total)}</b></div>
      ${s.rollover === 'principal_interest' ? `<div class="r"><span>Sau 1 năm nếu tái tục (ước tính)</span><b>${money(compound(s, 12))}</b></div>` : ''}`;
  };
  view.querySelectorAll('input,select').forEach(el => el.addEventListener('input', pv));
  view.querySelectorAll('[data-term]').forEach(b => b.addEventListener('click', () => {
    view.querySelector('[data-k="termMonths"]').value = b.dataset.term;
    view.querySelectorAll('[data-term]').forEach(x => x.classList.toggle('on', x === b)); pv();
  }));
  view.querySelector('[data-save]').addEventListener('click', () => {
    read();
    if (!(s.principal > 0)) return toast('Nhập số tiền gửi');
    if (!s.openDate) return toast('Chọn ngày gửi');
    if (!s.receiveAccountId) return toast('Chọn tài khoản nhận gốc/lãi');
    if (!s.name) s.name = `${s.bank || 'Sổ'} ${s.termMonths}T`;
    const saved = upsert('savings', s);
    toast('Đã lưu sổ tiết kiệm');
    if (isNew) location.replace('#/saving/' + saved.id); else goBack();
  });
  pv();
}
function compound(s, months) {
  const end = addMonths(d10(s.openDate), months);
  const tl = savingTimeline({ ...s, sourceAccountId: '' }, end);
  return tl.value + (tl.current?.accrued || 0);
}

// ---------------- Vay nợ theo người ----------------
export function renderDebtDetail(view, person) {
  const p = debtsByPerson(today()).find(x => x.person.toLowerCase() === person.toLowerCase());
  if (!p) { view.innerHTML = topbar(person, { fallback: '#/accounts?tab=debts' }) + '<div class="empty">Không còn giao dịch nào</div>'; return; }
  const enc = encodeURIComponent(p.person);
  view.innerHTML = `
    ${topbar(p.person, { fallback: '#/accounts?tab=debts' })}
    <div class="wrap">
      <div class="card kpis"><div class="kpi"><div class="l">Họ đang nợ bạn</div><div class="v inc">${money(Math.max(0, p.receivable))}</div></div><div class="kpi"><div class="l">Bạn đang nợ họ</div><div class="v exp">${money(Math.max(0, p.payable))}</div></div></div>
      <div class="row">
        ${p.receivable > 0 ? `<button class="btn" data-href="#/tx/new?type=collect&person=${enc}">📥 Thu nợ</button>` : `<button class="btn ghost" data-href="#/tx/new?type=lend&person=${enc}">Cho vay thêm</button>`}
        ${p.payable > 0 ? `<button class="btn" data-href="#/tx/new?type=repay&person=${enc}">📤 Trả nợ</button>` : `<button class="btn ghost" data-href="#/tx/new?type=borrow&person=${enc}">Vay thêm</button>`}
      </div>
      <div class="card"><div class="card-title">Lịch sử</div>${txGrouped(txSorted(p.txs))}</div>
    </div>`;
  bindTxClicks(view);
  view.querySelectorAll('[data-href]').forEach(el => el.addEventListener('click', () => location.hash = el.dataset.href));
}
