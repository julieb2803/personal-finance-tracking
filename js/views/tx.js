import { all, get, upsert, remove } from '../store.js';
import { esc, now, money, parseMoney, numFmt, bindMoneyInput, toInputDT, fromInputDT, toast } from '../util.js';
import { catLabel, txSorted } from '../calc.js';
import { topbar, pickCategory, accountOptions, goBack, ICON } from '../ui.js';
import { TX_TYPES, DEBT_TYPES } from '../defaults.js';

const LAST_ACC = 'stc_last_acc';

export function renderTxForm(view, idOrNew, query) {
  const isNew = idOrNew === 'new';
  const existing = isNew ? null : get('transactions', idOrNew);
  if (!isNew && !existing) { view.innerHTML = topbar('Không tìm thấy') + '<div class="empty">Giao dịch không tồn tại hoặc đã bị xoá.</div>'; return; }
  const qp = new URLSearchParams(query || '');
  const accs = all('accounts').filter(a => !a.archived);
  const lastAcc = localStorage.getItem(LAST_ACC);
  const toAcc = qp.get('to') || '';
  let defAcc = qp.get('account') || (accs.find(a => a.id === lastAcc) ? lastAcc : accs[0]?.id) || '';
  if (toAcc && defAcc === toAcc) defAcc = (accs.find(a => a.id !== toAcc && a.type !== 'credit') || accs.find(a => a.id !== toAcc))?.id || '';
  const f = existing ? { ...existing } : {
    type: qp.get('type') || 'expense', amount: Number(qp.get('amount')) || 0, date: now(), accountId: defAcc, toAccountId: toAcc,
    categoryId: '', person: qp.get('person') || '', note: '',
  };

  const draw = () => {
    const tt = TX_TYPES[f.type];
    const isCat = f.type === 'expense' || f.type === 'income';
    const isDebt = DEBT_TYPES.includes(f.type);
    const cl = f.categoryId ? catLabel(f.categoryId) : null;
    const recentCats = isCat ? recentCategories(f.type) : [];
    const people = [...new Set(all('transactions').filter(t => t.person).map(t => t.person.trim()))];
    const amtCls = tt.sign < 0 ? 'exp' : tt.sign > 0 ? 'inc' : '';
    view.innerHTML = `
      ${topbar(isNew ? 'Ghi chép mới' : 'Sửa ghi chép', { right: `<button class="icon-btn" data-save aria-label="Lưu"><svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg></button>` })}
      <div class="on-brand" style="background:var(--brand);padding:0 12px 12px"><div class="chips">
        ${Object.entries(TX_TYPES).map(([k, v]) => `<button class="chip ${k === f.type ? 'on' : ''}" data-type="${k}">${v.label}</button>`).join('')}
      </div></div>
      <div class="wrap">
        <div class="card amount-box">
          <div class="lb">Số tiền</div>
          <div class="amount-input ${amtCls}"><input data-amount inputmode="numeric" autocomplete="off" placeholder="0" value="${f.amount ? numFmt(f.amount) : ''}"><span class="cur">đ</span></div>
          <div class="quick-zeros"><button data-z="000">+000</button><button data-z="0000">+0.000</button><button data-z="000000">+000.000</button><button data-clr>Xoá</button></div>
        </div>
        <div class="card form">
          ${isCat ? `
            <div class="field pick" data-pickcat><div class="fi">${cl ? esc(cl.icon) : '🏷️'}</div><div class="fc"><label class="lb">Hạng mục</label>${cl ? `<b>${esc(cl.name)}</b>` : '<span class="ph">Chọn hạng mục</span>'}</div></div>
            ${recentCats.length ? `<div style="padding:0 16px 12px"><div class="chips">${recentCats.map(id => { const c = catLabel(id); return `<button class="chip ${id === f.categoryId ? 'on' : ''}" data-rc="${esc(id)}">${esc(c.icon)} ${esc(c.name)}</button>`; }).join('')}</div></div>` : ''}
          ` : ''}
          ${isDebt ? `<div class="field"><div class="fi">👤</div><div class="fc"><label class="lb">${f.type === 'lend' || f.type === 'collect' ? 'Người vay' : 'Người cho vay'}</label><input data-person list="people" placeholder="Tên người" value="${esc(f.person)}"><datalist id="people">${people.map(p => `<option value="${esc(p)}">`).join('')}</datalist></div></div>` : ''}
          <div class="field"><div class="fi">👛</div><div class="fc"><label class="lb">${f.type === 'transfer' ? 'Từ tài khoản' : 'Tài khoản'}</label><select data-acc>${accountOptions(f.accountId, { empty: accs.length ? '' : '— Chưa có tài khoản —' })}</select></div></div>
          ${f.type === 'transfer' ? `<div class="field"><div class="fi">➡️</div><div class="fc"><label class="lb">Đến tài khoản</label><select data-toacc>${accountOptions(f.toAccountId, { empty: 'Chọn tài khoản nhận' })}</select></div></div>` : ''}
          <div class="field"><div class="fi">🕒</div><div class="fc"><label class="lb">Ngày giờ</label><input type="datetime-local" data-date value="${esc(toInputDT(f.date))}"></div></div>
          <div class="field"><div class="fi">📝</div><div class="fc"><label class="lb">Ghi chú</label><textarea data-note rows="2" placeholder="Chi tiết thêm…">${esc(f.note || '')}</textarea></div></div>
        </div>
        ${f.recurringId ? `<div class="hint">🔁 Giao dịch này được tạo tự động từ một giao dịch định kỳ.</div>` : ''}
        ${f.type === 'transfer' ? `<div class="hint">Mẹo: trả nợ thẻ tín dụng = Chuyển khoản từ tài khoản ngân hàng sang thẻ.</div>` : ''}
      </div>
      <div class="btns">
        ${isNew ? `<button class="btn ghost" data-save-more>Lưu & thêm tiếp</button>` : `<button class="btn danger" data-del>Xoá</button>`}
        <button class="btn" data-save>Lưu</button>
      </div>`;

    const amt = view.querySelector('[data-amount]');
    bindMoneyInput(amt);
    if (isNew && !f.amount) setTimeout(() => amt.focus(), 50);
    view.querySelectorAll('[data-z]').forEach(b => b.addEventListener('click', () => {
      const v = parseMoney(amt.value) || 1; amt.value = numFmt(v * Math.pow(10, b.dataset.z.length)); f.amount = parseMoney(amt.value);
    }));
    view.querySelector('[data-clr]').addEventListener('click', () => { amt.value = ''; amt.focus(); });
    view.querySelectorAll('[data-type]').forEach(b => b.addEventListener('click', () => {
      read(); const old = f.type; f.type = b.dataset.type;
      if (old !== f.type) f.categoryId = '';
      draw();
    }));
    view.querySelector('[data-pickcat]')?.addEventListener('click', async () => {
      read(); const id = await pickCategory(f.type, f.categoryId); f.categoryId = id; draw();
    });
    view.querySelectorAll('[data-rc]').forEach(b => b.addEventListener('click', () => { read(); f.categoryId = b.dataset.rc; draw(); }));
    view.querySelectorAll('[data-save]').forEach(b => b.addEventListener('click', () => save(false)));
    view.querySelector('[data-save-more]')?.addEventListener('click', () => save(true));
    view.querySelector('[data-del]')?.addEventListener('click', () => {
      if (!confirm('Xoá giao dịch này?')) return;
      remove('transactions', f.id); toast('Đã xoá'); goBack();
    });
  };

  const read = () => {
    const q = s => view.querySelector(s);
    f.amount = parseMoney(q('[data-amount]')?.value);
    f.accountId = q('[data-acc]')?.value || '';
    if (q('[data-toacc]')) f.toAccountId = q('[data-toacc]').value;
    if (q('[data-person]')) f.person = q('[data-person]').value.trim();
    f.date = fromInputDT(q('[data-date]')?.value) || now();
    f.note = q('[data-note]')?.value.trim() || '';
  };

  const save = (more) => {
    read();
    if (!(f.amount > 0)) return toast('Nhập số tiền');
    if (!f.accountId) return toast('Chọn tài khoản (tạo ở tab Tài khoản)');
    if ((f.type === 'expense' || f.type === 'income') && !f.categoryId) return toast('Chọn hạng mục');
    if (f.type === 'transfer' && (!f.toAccountId || f.toAccountId === f.accountId)) return toast('Chọn tài khoản nhận khác tài khoản chuyển');
    if (DEBT_TYPES.includes(f.type) && !f.person) return toast('Nhập tên người vay / cho vay');
    const rec = { ...f };
    if (rec.type !== 'transfer') rec.toAccountId = '';
    if (!['expense', 'income'].includes(rec.type)) rec.categoryId = '';
    if (!DEBT_TYPES.includes(rec.type)) rec.person = '';
    upsert('transactions', rec);
    localStorage.setItem(LAST_ACC, rec.accountId);
    toast(`Đã lưu ${TX_TYPES[rec.type].short.toLowerCase()} ${money(rec.amount)}`);
    if (more) {
      Object.assign(f, { id: undefined, createdAt: undefined, amount: 0, note: '', date: now() });
      delete f.id; delete f.createdAt; delete f.updatedAt; delete f.recurringId;
      draw();
    } else goBack();
  };

  draw();
}

function recentCategories(type) {
  const seen = [];
  for (const t of txSorted()) {
    if (t.type !== type || !t.categoryId || seen.includes(t.categoryId)) continue;
    if (!get('categories', t.categoryId)) continue;
    seen.push(t.categoryId);
    if (seen.length >= 8) break;
  }
  return seen;
}
