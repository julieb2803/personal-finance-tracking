import { all, get, upsert, remove, state, saveConfig, sync, testConnection, replaceAll, exportJSON } from '../store.js';
import { esc, money, today, monthStart, addMonths, monthLabel, fmtDate, numFmt, parseMoney, bindMoneyInput, toast, d10, now } from '../util.js';
import { catLabel, catTree, FREQ, upcoming, runRecurring, expenseBudgets, catGroup } from '../calc.js';
import { topbar, pickCategory, accountOptions, goBack, openSheet, ICON, accName } from '../ui.js';
import { budgetRow, syncStatusHTML, bindSyncStatus } from './home.js';
import { TX_TYPES } from '../defaults.js';

export function renderMore(view) {
  const items = [
    ['#/monthly', '📋', 'Bảng ngân sách tháng', 'Kế hoạch và thực tế theo từng tháng'],
    ['#/budgets', '🎯', 'Hạn mức chi', `${expenseBudgets().length} hạn mức`],
    ['#/recurring', '🔁', 'Giao dịch định kỳ', `${all('recurring').filter(r => r.active !== false).length} đang bật`],
    ['#/categories', '🏷️', 'Hạng mục thu / chi', `${all('categories').length} hạng mục`],
    ['#/history', '🔍', 'Tìm kiếm giao dịch', 'Lọc theo loại, tài khoản, hạng mục, ngày'],
    ['#/accounts?tab=debts', '🤝', 'Vay nợ', 'Theo dõi cho vay và đi vay'],
    ['#/settings', '☁️', 'Google Sheets & sao lưu', state.config.url ? 'Đã kết nối' : 'Chưa kết nối'],
  ];
  view.innerHTML = `
    <section class="hdr compact"><h1>Khác</h1><div class="tiny" style="margin-top:6px" data-sync-status>${syncStatusHTML()}</div></section>
    <div class="wrap"><div class="card"><ul class="list">
      ${items.map(([h, i, t, s]) => `<li class="item" data-href="${h}"><div class="ic">${i}</div><div class="grow"><div class="t1">${t}</div><div class="t2">${esc(s)}</div></div><span class="faint" style="font-size:22px">›</span></li>`).join('')}
    </ul></div>
    <div class="hint" style="text-align:center">Sổ Thu Chi · dữ liệu của bạn nằm trong Google Sheet của bạn</div></div>`;
  view.querySelectorAll('[data-href]').forEach(el => el.addEventListener('click', () => location.hash = el.dataset.href));
  bindSyncStatus(view);
}

// ---------------- Hạn mức ----------------
let BMONTH = '';
export function renderBudgets(view) {
  if (!BMONTH) BMONTH = monthStart(today());
  const budgets = expenseBudgets();
  view.innerHTML = `
    ${topbar('Hạn mức chi', { fallback: '#/more', right: `<button class="icon-btn" data-add>${ICON.plus}</button>` })}
    <div class="wrap">
      <div class="card card-pad row between"><button class="icon-btn" style="color:var(--brand)" data-m="-1">‹</button><b>${monthLabel(BMONTH)}</b><button class="icon-btn" style="color:var(--brand)" data-m="1">›</button></div>
      ${budgets.length ? `<div class="card card-pad">${budgets.map(b => `<div data-b="${esc(b.id)}" style="cursor:pointer">${budgetRow(b, BMONTH)}</div>`).join('<div style="border-top:1px solid var(--line)"></div>')}</div>
      <div class="hint">Vạch đứng trên thanh = tiến độ thời gian của tháng. Thanh vượt qua vạch nghĩa là đang chi nhanh hơn kế hoạch. Chạm vào để sửa.</div>`
      : `<div class="card empty"><div class="e">🎯</div>Chưa có hạn mức nào.<br>Đặt hạn mức chi hàng tháng cho từng hạng mục để app cảnh báo khi sắp vượt.</div>`}
      <button class="btn" data-add>＋ Thêm hạn mức</button>
    </div>`;
  view.querySelectorAll('[data-m]').forEach(b => b.addEventListener('click', () => { BMONTH = addMonths(BMONTH, +b.dataset.m); window.__rerender(); }));
  view.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => budgetSheet()));
  view.querySelectorAll('[data-b]').forEach(el => el.addEventListener('click', () => budgetSheet(get('budgets', el.dataset.b))));
}
function budgetSheet(b) {
  const isNew = !b;
  const f = b ? { ...b } : { categoryId: '', amount: 0 };
  openSheet(isNew ? 'Thêm hạn mức' : 'Sửa hạn mức', `
    <div class="card form" style="margin:0 12px">
      <div class="field pick" data-pc><div class="fi" data-ci>🏷️</div><div class="fc"><label class="lb">Hạng mục chi</label><span data-cn class="ph">Chọn hạng mục</span></div></div>
      <div class="field"><div class="fi">💰</div><div class="fc"><label class="lb">Hạn mức mỗi tháng</label><input data-amt inputmode="numeric" value="${f.amount ? numFmt(f.amount) : ''}" placeholder="0"></div></div>
    </div>
    <div class="hint" style="padding-top:8px">Chọn hạng mục cha (VD: Ăn uống) thì hạn mức tính gộp cả các hạng mục con.</div>
    <div class="btns">${!isNew ? '<button class="btn danger" data-del>Xoá</button>' : ''}<button class="btn" data-ok>Lưu</button></div>`, (body, close) => {
    const show = () => { if (f.categoryId) { const c = catLabel(f.categoryId); body.querySelector('[data-ci]').textContent = c.icon; body.querySelector('[data-cn]').outerHTML = `<b data-cn>${esc(c.name)}</b>`; } };
    show();
    bindMoneyInput(body.querySelector('[data-amt]'));
    body.querySelector('[data-pc]').addEventListener('click', async () => { f.categoryId = await pickCategory('expense', f.categoryId, { allowParentOnly: true }); show(); });
    body.querySelector('[data-ok]').addEventListener('click', () => {
      f.amount = parseMoney(body.querySelector('[data-amt]').value);
      if (!f.categoryId) return toast('Chọn hạng mục');
      if (!(f.amount > 0)) return toast('Nhập hạn mức');
      upsert('budgets', f); close(); toast('Đã lưu hạn mức');
    });
    body.querySelector('[data-del]')?.addEventListener('click', () => { if (confirm('Xoá hạn mức này?')) { remove('budgets', f.id); close(); } });
  });
}

// ---------------- Định kỳ ----------------
export function renderRecurring(view) {
  const rules = all('recurring');
  view.innerHTML = `
    ${topbar('Giao dịch định kỳ', { fallback: '#/more', right: `<button class="icon-btn" data-href="#/recurring-edit/new">${ICON.plus}</button>` })}
    <div class="wrap">
      ${rules.length ? `<div class="card"><ul class="list">${rules.map(r => {
        const title = r.name || (r.type === 'transfer' ? 'Chuyển khoản' : catLabel(r.categoryId).name);
        const nx = r.active !== false ? upcoming(r, today(), 1)[0] : null;
        const cls = TX_TYPES[r.type]?.sign > 0 ? 'inc' : TX_TYPES[r.type]?.sign < 0 ? 'exp' : '';
        return `<li class="item" data-href="#/recurring-edit/${esc(r.id)}"><div class="ic">${r.type === 'transfer' ? '🔁' : esc(catLabel(r.categoryId).icon)}</div>
          <div class="grow"><div class="t1 ellipsis">${esc(title)}</div><div class="t2">Mỗi ${(+r.interval || 1) > 1 ? r.interval + ' ' : ''}${FREQ[r.freq]} · ${r.active === false ? '<span class="pill gray">Tạm dừng</span>' : nx ? 'Lần tới ' + fmtDate(nx) : 'Đã kết thúc'}</div></div>
          <div class="amt ${cls}">${money(r.amount)}</div></li>`;
      }).join('')}</ul></div>` : `<div class="card empty"><div class="e">🔁</div>Chưa có giao dịch định kỳ.<br>VD: lương ngày 5, tiền nhà ngày 1, Netflix hàng tháng…</div>`}
      <div class="hint">Mỗi lần mở app, các giao dịch định kỳ đến hạn sẽ được tự ghi vào sổ. Bạn vẫn sửa hoặc xoá từng giao dịch được như bình thường.</div>
      <button class="btn" data-href="#/recurring-edit/new">＋ Thêm giao dịch định kỳ</button>
    </div>`;
  view.querySelectorAll('[data-href]').forEach(el => el.addEventListener('click', () => location.hash = el.dataset.href));
}

export function renderRecurringForm(view, id) {
  const isNew = id === 'new';
  const accs = all('accounts').filter(a => !a.archived);
  const r = isNew ? { name: '', type: 'expense', amount: 0, categoryId: '', accountId: accs[0]?.id || '', toAccountId: '', note: '', freq: 'month', interval: 1, startDate: today(), endDate: '', time: '08:00', active: true } : { ...get('recurring', id) };
  if (!isNew && !r.id) { view.innerHTML = topbar('Không tìm thấy'); return; }
  const draw = () => {
    const cl = r.categoryId ? catLabel(r.categoryId) : null;
    view.innerHTML = `
      ${topbar(isNew ? 'Thêm định kỳ' : 'Sửa định kỳ', { fallback: '#/recurring' })}
      <div class="wrap"><div class="card form">
        <div class="field"><div class="fi">📂</div><div class="fc"><label class="lb">Loại</label><select data-k="type">${['expense', 'income', 'transfer'].map(k => `<option value="${k}" ${r.type === k ? 'selected' : ''}>${TX_TYPES[k].label}</option>`).join('')}</select></div></div>
        <div class="field"><div class="fi">🏷️</div><div class="fc"><label class="lb">Tên gợi nhớ</label><input data-k="name" placeholder="VD: Lương, Tiền nhà, Netflix" value="${esc(r.name || '')}"></div></div>
        <div class="field"><div class="fi">💰</div><div class="fc"><label class="lb">Số tiền</label><input data-money="amount" inputmode="numeric" value="${r.amount ? numFmt(r.amount) : ''}" placeholder="0"></div></div>
        ${r.type !== 'transfer' ? `<div class="field pick" data-pc><div class="fi">${cl ? esc(cl.icon) : '🗂️'}</div><div class="fc"><label class="lb">Hạng mục</label>${cl ? `<b>${esc(cl.name)}</b>` : '<span class="ph">Chọn hạng mục</span>'}</div></div>` : ''}
        <div class="field"><div class="fi">👛</div><div class="fc"><label class="lb">${r.type === 'transfer' ? 'Từ tài khoản' : 'Tài khoản'}</label><select data-k="accountId">${accountOptions(r.accountId)}</select></div></div>
        ${r.type === 'transfer' ? `<div class="field"><div class="fi">➡️</div><div class="fc"><label class="lb">Đến tài khoản</label><select data-k="toAccountId">${accountOptions(r.toAccountId, { empty: 'Chọn' })}</select></div></div>` : ''}
        <div class="field"><div class="fi">🔁</div><div class="fc"><label class="lb">Lặp lại</label><div class="row"><span>Mỗi</span><input data-k="interval" type="number" min="1" value="${r.interval || 1}" style="width:50px;border-bottom:1px solid var(--line)"><select data-k="freq" style="width:auto">${Object.entries(FREQ).map(([k, v]) => `<option value="${k}" ${r.freq === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div></div></div>
        <div class="field"><div class="fi">📅</div><div class="fc"><label class="lb">Bắt đầu từ (lần đầu tiên)</label><input type="date" data-k="startDate" value="${esc(d10(r.startDate))}"></div></div>
        <div class="field"><div class="fi">🏁</div><div class="fc"><label class="lb">Kết thúc (để trống = không giới hạn)</label><input type="date" data-k="endDate" value="${esc(d10(r.endDate))}"></div></div>
        <div class="field"><div class="fi">🕒</div><div class="fc"><label class="lb">Giờ ghi</label><input type="time" data-k="time" value="${esc(r.time || '08:00')}"></div></div>
        <div class="field"><div class="fi">📝</div><div class="fc"><label class="lb">Ghi chú</label><input data-k="note" value="${esc(r.note || '')}"></div></div>
        <div class="field"><div class="fi">▶️</div><div class="fc">Đang bật</div><label class="switch"><input type="checkbox" data-k="active" ${r.active !== false ? 'checked' : ''}><span></span></label></div>
      </div>
      <div class="preview" data-pv></div>
      ${isNew ? `<div class="hint">Nếu ngày bắt đầu nằm trong quá khứ, app sẽ ghi bù các lần đã qua.</div>` : ''}
      </div>
      <div class="btns">${!isNew ? '<button class="btn danger" data-del>Xoá</button>' : ''}<button class="btn" data-save>Lưu</button></div>`;
    bindMoneyInput(view.querySelector('[data-money]'));
    const pv = () => { read(); const n = r.startDate ? upcoming(r, today(), 3) : []; view.querySelector('[data-pv]').innerHTML = n.length ? `<div class="small"><b>Các lần tới:</b> ${n.map(fmtDate).join(' · ')}</div>` : '<div class="small">Không có lần nào sắp tới</div>'; };
    view.querySelectorAll('input,select').forEach(el => el.addEventListener('change', pv)); pv();
    view.querySelector('[data-k="type"]').addEventListener('change', () => { read(); r.categoryId = ''; draw(); });
    view.querySelector('[data-pc]')?.addEventListener('click', async () => { read(); r.categoryId = await pickCategory(r.type, r.categoryId); draw(); });
    view.querySelector('[data-save]').addEventListener('click', save);
    view.querySelector('[data-del]')?.addEventListener('click', () => { if (confirm('Xoá giao dịch định kỳ này? (các giao dịch đã ghi vẫn giữ nguyên)')) { remove('recurring', r.id); location.replace('#/recurring'); } });
  };
  const read = () => {
    view.querySelectorAll('[data-k]').forEach(el => { r[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value.trim(); });
    r.amount = parseMoney(view.querySelector('[data-money]').value);
    r.interval = Math.max(1, parseInt(r.interval, 10) || 1);
  };
  const save = () => {
    read();
    if (!(r.amount > 0)) return toast('Nhập số tiền');
    if (r.type !== 'transfer' && !r.categoryId) return toast('Chọn hạng mục');
    if (r.type === 'transfer' && (!r.toAccountId || r.toAccountId === r.accountId)) return toast('Chọn tài khoản nhận');
    if (!r.startDate) return toast('Chọn ngày bắt đầu');
    if (isNew) r.lastRun = '';
    upsert('recurring', r);
    const n = runRecurring();
    toast(n ? `Đã lưu, ghi bù ${n} giao dịch` : 'Đã lưu');
    goBack('#/recurring');
  };
  draw();
}

// ---------------- Hạng mục ----------------
let CTYPE = 'expense';
export function renderCategories(view) {
  const tree = catTree(CTYPE);
  const used = new Set(all('transactions').map(t => t.categoryId));
  const row = (c, child) => `<li class="item" data-href="#/category-edit/${esc(c.id)}" style="${child ? 'padding-left:40px' : ''}${c.hidden ? ';opacity:.45' : ''}">
    <div class="ic" style="${child ? 'width:32px;height:32px;font-size:16px' : ''}">${esc(c.icon || '•')}</div>
    <div class="grow"><div class="${child ? '' : 't1'}">${esc(c.name)}</div>${c.hidden ? '<div class="t2">Đang ẩn</div>' : ''}</div>${used.has(c.id) ? '' : '<span class="tiny faint">chưa dùng</span>'}</li>`;
  view.innerHTML = `
    ${topbar('Hạng mục', { fallback: '#/more', right: `<button class="icon-btn" data-href="#/category-edit/new?type=${CTYPE}">${ICON.plus}</button>` })}
    <div style="background:var(--brand);padding:0 12px 12px"><div class="seg"><button data-t="expense" class="${CTYPE === 'expense' ? 'on' : ''}">Mục chi</button><button data-t="income" class="${CTYPE === 'income' ? 'on' : ''}">Mục thu</button></div></div>
    <div class="wrap">
      ${tree.map(p => `<div class="card"><ul class="list">${row(p, false)}${p.children.map(c => row(c, true)).join('')}</ul></div>`).join('')}
      <button class="btn" data-href="#/category-edit/new?type=${CTYPE}">＋ Thêm hạng mục</button>
    </div>`;
  view.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => { CTYPE = b.dataset.t; window.__rerender(); }));
  view.querySelectorAll('[data-href]').forEach(el => el.addEventListener('click', () => location.hash = el.dataset.href));
}

export function renderCategoryForm(view, idq) {
  const [id, q] = idq.split('?');
  const isNew = id === 'new';
  const type = new URLSearchParams(q || '').get('type') || CTYPE;
  const c = isNew ? { type, name: '', icon: '', parentId: '', hidden: false, order: all('categories').length + 1 } : { ...get('categories', id) };
  if (!isNew && !c.id) { view.innerHTML = topbar('Không tìm thấy'); return; }
  const parents = catTree(c.type).filter(p => p.id !== c.id);
  const hasKids = !isNew && all('categories').some(x => x.parentId === c.id);
  view.innerHTML = `
    ${topbar(isNew ? 'Thêm hạng mục' : 'Sửa hạng mục', { fallback: '#/categories' })}
    <div class="wrap"><div class="card form">
      <div class="field"><div class="fi">🏷️</div><div class="fc"><label class="lb">Tên hạng mục</label><input data-k="name" value="${esc(c.name)}" placeholder="VD: Trà sữa"></div></div>
      <div class="field"><div class="fi">😀</div><div class="fc"><label class="lb">Biểu tượng (1 emoji)</label><input data-k="icon" maxlength="8" value="${esc(c.icon)}" placeholder="🧋"></div></div>
      <div class="field"><div class="fi">📂</div><div class="fc"><label class="lb">Loại</label><select data-k="type" ${isNew ? '' : 'disabled'}><option value="expense" ${c.type === 'expense' ? 'selected' : ''}>Mục chi</option><option value="income" ${c.type === 'income' ? 'selected' : ''}>Mục thu</option></select></div></div>
      <div class="field"><div class="fi">🌳</div><div class="fc"><label class="lb">Thuộc hạng mục cha</label><select data-k="parentId" ${hasKids ? 'disabled' : ''}><option value="">— Không (là hạng mục cha) —</option>${parents.map(p => `<option value="${esc(p.id)}" ${c.parentId === p.id ? 'selected' : ''}>${esc(p.icon)} ${esc(p.name)}</option>`).join('')}</select></div></div>
      ${c.type === 'expense' && !c.parentId ? `<div class="field"><div class="fi">📋</div><div class="fc"><label class="lb">Nhóm trong Bảng ngân sách tháng</label><select data-k="group"><option value="fixed" ${catGroup(c) === 'fixed' ? 'selected' : ''}>Chi cố định</option><option value="variable" ${catGroup(c) === 'variable' ? 'selected' : ''}>Chi linh hoạt</option></select></div></div>` : ''}
      <div class="field"><div class="fi">🙈</div><div class="fc">Ẩn khỏi danh sách chọn</div><label class="switch"><input type="checkbox" data-k="hidden" ${c.hidden ? 'checked' : ''}><span></span></label></div>
    </div>${hasKids ? '<div class="hint">Hạng mục này đang có hạng mục con nên không chuyển thành hạng mục con được.</div>' : ''}</div>
    <div class="btns">${!isNew ? '<button class="btn danger" data-del>Xoá</button>' : ''}<button class="btn" data-save>Lưu</button></div>`;
  view.querySelector('[data-k="type"]').addEventListener('change', e => { CTYPE = e.target.value; location.replace(`#/category-edit/new?type=${CTYPE}`); });
  view.querySelector('[data-save]').addEventListener('click', () => {
    view.querySelectorAll('[data-k]').forEach(el => { if (!el.disabled) c[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value.trim(); });
    if (!c.name) return toast('Nhập tên hạng mục');
    if (!c.icon) c.icon = '•';
    upsert('categories', c); toast('Đã lưu'); goBack('#/categories');
  });
  view.querySelector('[data-del]')?.addEventListener('click', () => {
    const used = all('transactions').some(t => t.categoryId === c.id) || all('budgets').some(b => b.categoryId === c.id) || all('recurring').some(r => r.categoryId === c.id);
    if (used || hasKids) return alert('Hạng mục đang được dùng (hoặc có hạng mục con) nên không xoá được. Bạn có thể bật "Ẩn" thay vì xoá.');
    if (!confirm('Xoá hạng mục này?')) return;
    remove('categories', c.id); location.replace('#/categories');
  });
}

// ---------------- Cài đặt / Google Sheets ----------------
export function renderSettings(view) {
  const cfg = state.config;
  view.innerHTML = `
    ${topbar('Google Sheets & sao lưu', { fallback: '#/more' })}
    <div class="wrap">
      <div class="card card-pad small" data-sync-status style="cursor:pointer">${syncStatusHTML()}</div>
      <div class="card form">
        <div class="field"><div class="fi">🔗</div><div class="fc"><label class="lb">URL Web App (Apps Script, kết thúc bằng /exec)</label><input data-url placeholder="https://script.google.com/macros/s/…/exec" value="${esc(cfg.url)}" autocomplete="off" autocapitalize="off" spellcheck="false"></div></div>
        <div class="field"><div class="fi">🔒</div><div class="fc"><label class="lb">Mã PIN (giống trong Code.gs)</label><input data-pin type="password" value="${esc(cfg.pin)}" autocomplete="off"></div></div>
      </div>
      <div class="row"><button class="btn" data-connect>${cfg.url ? 'Lưu & kiểm tra lại' : 'Kết nối'}</button>${cfg.url ? '<button class="btn ghost" data-sync>Đồng bộ ngay</button>' : ''}</div>
      ${cfg.url ? '<button class="btn danger" data-disconnect>Ngắt kết nối trên máy này</button>' : ''}
      <div class="card card-pad small">
        <b>Cách kết nối (làm 1 lần, khoảng 5 phút):</b>
        <ol style="padding-left:18px;margin:8px 0 0">
          <li>Tạo 1 Google Sheet mới (VD: "So Thu Chi - Data").</li>
          <li>Vào <b>Tiện ích mở rộng → Apps Script</b>, xoá code mẫu, dán nội dung file <a href="apps-script/Code.gs" target="_blank">Code.gs</a>.</li>
          <li>Đổi dòng <code>const PIN = '123456'</code> thành mã PIN của bạn, bấm 💾 Lưu.</li>
          <li><b>Triển khai → Tùy chọn triển khai mới</b> → loại <b>Ứng dụng web</b>. Thực thi dưới tên: <b>Tôi</b>, Người có quyền truy cập: <b>Bất kỳ ai</b> → Triển khai → cấp quyền.</li>
          <li>Copy <b>URL ứng dụng web</b> dán vào ô trên, nhập PIN, bấm Kết nối.</li>
        </ol>
        <div class="faint tiny" style="margin-top:8px">Trên điện thoại khác: mở app, nhập cùng URL và PIN là có đủ dữ liệu.</div>
      </div>
      <div class="card"><div class="card-title">Sao lưu thủ công</div><ul class="list">
        <li class="item" data-export><div class="ic">⬇️</div><div class="grow"><div class="t1">Tải file sao lưu (JSON)</div><div class="t2">Toàn bộ dữ liệu trên máy này</div></div></li>
        <li class="item" data-import><div class="ic">⬆️</div><div class="grow"><div class="t1">Khôi phục từ file sao lưu</div><div class="t2">Thay thế dữ liệu hiện tại</div></div></li>
      </ul><input type="file" accept="application/json,.json" data-file class="hidden"></div>
    </div>`;
  bindSyncStatus(view);
  view.querySelector('[data-connect]').addEventListener('click', async e => {
    const url = view.querySelector('[data-url]').value.trim();
    const pin = view.querySelector('[data-pin]').value.trim();
    if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) return toast('URL phải là link Apps Script (script.google.com/…/exec)');
    if (!pin) return toast('Nhập mã PIN');
    e.target.disabled = true; e.target.textContent = 'Đang kiểm tra…';
    try {
      const server = await testConnection(url, pin);
      const serverEmpty = Object.values(server).every(l => !l.length);
      const wasConnected = !!state.config.url;
      saveConfig({ url, pin });
      if (serverEmpty) {
        replaceAll(state.data, { pushAll: true });
        toast('Kết nối thành công! Đang đưa dữ liệu lên Sheet…');
      } else if (!wasConnected) {
        const localCount = state.data.transactions.length;
        if (!localCount || confirm(`Sheet đã có dữ liệu (${server.transactions.length} giao dịch). Dùng dữ liệu trên Sheet cho máy này?\n\n(Bấm Huỷ để GỘP ${localCount} giao dịch trên máy vào Sheet.)`)) {
          replaceAll(server);
        } else {
          const merged = { ...server };
          for (const t of Object.keys(server)) {
            const ids = new Set(server[t].map(r => r.id));
            merged[t] = [...server[t], ...state.data[t].filter(r => !ids.has(r.id))];
          }
          replaceAll(merged, { pushAll: true });
        }
        toast('Kết nối thành công!');
      } else {
        toast('Kết nối OK');
        sync();
      }
      window.__rerender();
    } catch (err) {
      toast('Không kết nối được: ' + (err.message || err), 4000);
      e.target.disabled = false; e.target.textContent = 'Kết nối';
    }
  });
  view.querySelector('[data-sync]')?.addEventListener('click', () => sync({ force: true }));
  view.querySelector('[data-disconnect]')?.addEventListener('click', () => {
    if (!confirm('Ngắt kết nối Google Sheets trên máy này? Dữ liệu trên Sheet vẫn giữ nguyên.')) return;
    saveConfig({ url: '', pin: '' }); window.__rerender();
  });
  view.querySelector('[data-export]').addEventListener('click', () => {
    const blob = new Blob([exportJSON()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `so-thu-chi-${today()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
  const file = view.querySelector('[data-file]');
  view.querySelector('[data-import]').addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const f = file.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (!j.data || !j.data.transactions) throw new Error('File không đúng định dạng');
      if (!confirm(`Khôi phục ${j.data.transactions.length} giao dịch từ bản sao lưu ${j.exportedAt || ''}? Dữ liệu hiện tại${state.config.url ? ' (và trên Sheet)' : ''} sẽ bị thay thế.`)) return;
      if (state.config.url) {
        // xoá dữ liệu cũ trên Sheet rồi ghi bản sao lưu
        for (const t of Object.keys(state.data)) for (const r of state.data[t]) state.pending.push({ t, op: 'd', id: r.id });
      }
      const dels = state.pending.slice();
      replaceAll(j.data, { pushAll: !!state.config.url });
      if (state.config.url) { state.pending.unshift(...dels); sync({ force: true }); }
      toast('Đã khôi phục');
    } catch (err) { toast('Lỗi: ' + err.message, 4000); }
  });
}
