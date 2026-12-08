// Toàn bộ logic tính toán: số dư, tiết kiệm, thẻ tín dụng, vay nợ, hạn mức, định kỳ, báo cáo
import { all, get, upsert } from './store.js';
import { LIQUID_TYPES, DEFAULT_FIXED } from './defaults.js';
import { d10, today, addMonths, addDays, daysBetween, toDate, dateStr, monthStart, monthEnd } from './util.js';

const END = ' 23:59';

// ---------- Hạng mục ----------
export function catById(id) { return get('categories', id); }
export function catParentId(id) { const c = catById(id); return c ? (c.parentId || c.id) : id; }
export function catLabel(id) {
  if (id === '__interest') return { icon: '🏦', name: 'Lãi tiết kiệm' };
  const c = catById(id);
  return c ? { icon: c.icon || '•', name: c.name } : { icon: '❔', name: 'Chưa phân loại' };
}
export function catChildrenIds(id) { return all('categories').filter(c => c.parentId === id).map(c => c.id); }
export function catTree(type) {
  const cats = all('categories').filter(c => c.type === type).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  return cats.filter(c => !c.parentId).map(p => ({ ...p, children: cats.filter(c => c.parentId === p.id) }));
}

// ---------- Giao dịch ----------
export function txSorted(list = all('transactions')) {
  return list.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
}
// Ảnh hưởng của 1 giao dịch lên số dư từng tài khoản
export function txEffects(t) {
  const a = Number(t.amount) || 0;
  switch (t.type) {
    case 'expense': case 'lend': case 'repay': return [[t.accountId, -a]];
    case 'income': case 'borrow': case 'collect': return [[t.accountId, a]];
    case 'transfer': return [[t.accountId, -a], [t.toAccountId, a]];
    default: return [];
  }
}

// ---------- Tiết kiệm ----------
// Trả về các kỳ gửi và các dòng tiền (events) của 1 sổ tính đến ngày asOf
export function savingTimeline(s, asOf = today()) {
  const cycles = [], events = [];
  const term = Math.max(1, Number(s.termMonths) || 1);
  const rate = Number(s.rate) || 0, ntr = Number(s.nonTermRate) || 0;
  const basis = 365;
  let P = Number(s.principal) || 0;
  let start = d10(s.openDate);
  if (!start) return { cycles, events, current: null, value: 0, status: 'invalid' };
  if (s.sourceAccountId) events.push({ date: start, accountId: s.sourceAccountId, amount: -P, kind: 'deposit' });
  const closed = s.status === 'closed' && s.closeDate ? d10(s.closeDate) : null;
  const limit = closed && closed < asOf ? closed : asOf;
  let status = 'active', current = null, guard = 0;

  while (guard++ < 1000) {
    const end = addMonths(start, term);
    const days = daysBetween(start, end);
    const interest = Math.round(P * rate / 100 * days / basis);
    // Tất toán trước hạn
    if (closed && closed < end && closed <= asOf) {
      const d = Math.max(0, daysBetween(start, closed));
      const it = Math.round(P * ntr / 100 * d / basis);
      cycles.push({ start, end: closed, plannedEnd: end, days: d, principal: P, interest: it, rate: ntr, early: true });
      events.push({ date: closed, accountId: s.receiveAccountId, amount: P + it, kind: 'close', interest: it });
      status = 'closed';
      break;
    }
    if (end > limit) {
      // Kỳ hiện tại chưa đáo hạn
      const held = Math.max(0, daysBetween(start, limit));
      current = {
        start, end, days, principal: P, interest, rate,
        held, accrued: Math.round(P * rate / 100 * held / basis),
        earlyInterest: Math.round(P * ntr / 100 * held / basis),
        daysLeft: daysBetween(limit, end),
      };
      cycles.push({ ...current, current: true });
      break;
    }
    // Đáo hạn tại 'end'
    cycles.push({ start, end, days, principal: P, interest, rate, matured: true });
    const rollover = s.rollover || 'none';
    const closeNow = closed && closed <= end; // tất toán đúng ngày đáo hạn
    if (rollover === 'none' || closeNow) {
      events.push({ date: end, accountId: s.receiveAccountId, amount: P + interest, kind: 'maturity', interest });
      status = closeNow ? 'closed' : 'matured';
      break;
    }
    if (rollover === 'principal') {
      events.push({ date: end, accountId: s.receiveAccountId, amount: interest, kind: 'interest', interest });
    } else {
      events.push({ date: end, accountId: null, amount: 0, kind: 'capitalize', interest });
      P += interest;
    }
    start = end;
  }
  const value = status === 'active' ? (current ? current.principal : P) : 0;
  return { cycles, events, current, value, status };
}
// Giá trị gốc của sổ tại 1 ngày (để tính tài sản ròng)
export function savingValueAt(s, date) {
  if (d10(s.openDate) > date) return 0;
  return savingTimeline(s, date).value;
}
export function savingPreview(s) {
  // Kết quả kỳ đầu tiên (dùng ở form nhập)
  const term = Math.max(1, Number(s.termMonths) || 1);
  const start = d10(s.openDate) || today();
  const end = addMonths(start, term);
  const days = daysBetween(start, end);
  const interest = Math.round((Number(s.principal) || 0) * (Number(s.rate) || 0) / 100 * days / 365);
  return { end, days, interest, total: (Number(s.principal) || 0) + interest };
}
export function allSavingEvents(asOf = today()) {
  const out = [];
  for (const s of all('savings')) for (const e of savingTimeline(s, asOf).events) out.push({ ...e, savingId: s.id });
  return out;
}

// ---------- Số dư tài khoản ----------
export function balances(asOf = today()) {
  const lim = asOf + END;
  const b = {};
  for (const a of all('accounts')) b[a.id] = Number(a.openingBalance) || 0;
  for (const t of all('transactions')) {
    if ((t.date || '') > lim) continue;
    for (const [acc, v] of txEffects(t)) if (acc && acc in b) b[acc] += v;
  }
  for (const e of allSavingEvents(asOf)) if (e.accountId && e.accountId in b && e.date <= asOf) b[e.accountId] += e.amount;
  return b;
}

// ---------- Thẻ tín dụng ----------
function dayInMonth(y, m, day) { const last = new Date(y, m + 1, 0).getDate(); return dateStr(new Date(y, m, Math.min(day, last))); }
export function creditInfo(acc, asOf = today()) {
  const bal = balances(asOf)[acc.id] || 0;
  const debt = Math.max(0, -bal);
  const limit = Number(acc.creditLimit) || 0;
  const sd = Number(acc.statementDay) || 0, dd = Number(acc.dueDay) || 0;
  const info = { balance: bal, debt, limit, available: limit ? limit - debt : null };
  if (!sd) return info;
  const d = toDate(asOf);
  let stmt = dayInMonth(d.getFullYear(), d.getMonth(), sd);
  if (stmt > asOf) { const p = toDate(addMonths(monthStart(asOf), -1)); stmt = dayInMonth(p.getFullYear(), p.getMonth(), sd); }
  const nd = toDate(addMonths(monthStart(stmt), 1));
  const nextStmt = dayInMonth(nd.getFullYear(), nd.getMonth(), sd);
  let due = null;
  if (dd) {
    const s = toDate(stmt);
    due = dd > sd ? dayInMonth(s.getFullYear(), s.getMonth(), dd) : dayInMonth(nd.getFullYear(), nd.getMonth(), dd);
  }
  const stmtDebt = Math.max(0, -(balances(stmt)[acc.id] || 0));
  let paid = 0, spentSince = 0;
  for (const t of all('transactions')) {
    if (!(t.date > stmt + END && t.date <= asOf + END)) continue;
    for (const [a, v] of txEffects(t)) if (a === acc.id) { if (v > 0) paid += v; else spentSince += -v; }
  }
  return { ...info, statementDate: stmt, nextStatementDate: nextStmt, dueDate: due, statementDebt: stmtDebt, paidSince: paid, spentSince, remainingDue: Math.max(0, stmtDebt - paid) };
}

// ---------- Vay nợ ----------
export function debtsByPerson(asOf = today()) {
  const map = {};
  for (const t of all('transactions')) {
    if (!['lend', 'borrow', 'collect', 'repay'].includes(t.type) || (t.date || '') > asOf + END) continue;
    const key = (t.person || 'Không tên').trim();
    const k = key.toLowerCase();
    const p = map[k] || (map[k] = { person: key, receivable: 0, payable: 0, txs: [] });
    const a = Number(t.amount) || 0;
    if (t.type === 'lend') p.receivable += a;
    if (t.type === 'collect') p.receivable -= a;
    if (t.type === 'borrow') p.payable += a;
    if (t.type === 'repay') p.payable -= a;
    p.txs.push(t);
  }
  return Object.values(map);
}

// ---------- Tài sản ròng ----------
export function netWorth(asOf = today()) {
  const b = balances(asOf);
  const accs = all('accounts');
  let cash = 0, creditDebt = 0;
  for (const a of accs) {
    const v = b[a.id] || 0;
    if (a.type === 'credit') creditDebt += Math.max(0, -v), cash += Math.max(0, v);
    else cash += v;
  }
  const savings = all('savings').reduce((s, x) => s + savingValueAt(x, asOf), 0);
  let receivable = 0, payable = 0;
  for (const p of debtsByPerson(asOf)) { receivable += Math.max(0, p.receivable); payable += Math.max(0, p.payable); }
  return { cash, savings, receivable, creditDebt, payable, total: cash + savings + receivable - creditDebt - payable };
}

// ---------- Thu chi trong khoảng ----------
// Gồm giao dịch thu/chi + lãi tiết kiệm (hạng mục ảo '__interest')
export function flows(from, to) {
  const lo = from, hi = to + END;
  const items = [];
  for (const t of all('transactions')) {
    if ((t.type === 'expense' || t.type === 'income') && t.date >= lo && t.date <= hi)
      items.push({ type: t.type, amount: Number(t.amount) || 0, categoryId: t.categoryId, date: t.date, tx: t });
  }
  for (const e of allSavingEvents(to)) {
    if (e.interest > 0 && e.date >= from && e.date <= to)
      items.push({ type: 'income', amount: e.interest, categoryId: '__interest', date: e.date + ' 00:00' });
  }
  return items;
}
export function totals(from, to) {
  let income = 0, expense = 0;
  for (const f of flows(from, to)) f.type === 'income' ? income += f.amount : expense += f.amount;
  return { income, expense, net: income - expense };
}

// ---------- Hạn mức ----------
export function budgetStatus(b, month = today()) {
  const from = monthStart(month), to = monthEnd(month);
  const ids = new Set([b.categoryId, ...catChildrenIds(b.categoryId)]);
  let spent = 0;
  for (const f of flows(from, to)) if (f.type === 'expense' && ids.has(f.categoryId)) spent += f.amount;
  const amount = Number(b.amount) || 0;
  const t = today();
  const isCur = monthStart(t) === from;
  const totalDays = daysBetween(from, to) + 1;
  const passed = isCur ? daysBetween(from, t) + 1 : totalDays;
  return { spent, amount, remain: amount - spent, ratio: amount ? spent / amount : 0, daysLeft: totalDays - passed, timeRatio: passed / totalDays };
}

// ---------- Giao dịch định kỳ ----------
export const FREQ = { day: 'ngày', week: 'tuần', month: 'tháng', year: 'năm' };
export function nextOccur(rule, k) {
  const n = (Number(rule.interval) || 1) * k;
  const s = d10(rule.startDate);
  if (rule.freq === 'day') return addDays(s, n);
  if (rule.freq === 'week') return addDays(s, n * 7);
  if (rule.freq === 'year') return addMonths(s, n * 12);
  return addMonths(s, n);
}
export function upcoming(rule, fromDate = today(), count = 1) {
  const out = [];
  for (let k = 0; k < 5000 && out.length < count; k++) {
    const d = nextOccur(rule, k);
    if (rule.endDate && d > d10(rule.endDate)) break;
    if (d >= fromDate) out.push(d);
  }
  return out;
}
// Tự tạo các giao dịch định kỳ đến hạn (id cố định để không trùng giữa các máy)
export function runRecurring() {
  const t = today();
  let created = 0;
  const txIds = new Set(all('transactions').map(x => x.id));
  for (const r of all('recurring')) {
    if (r.active === false || !r.startDate) continue;
    const last = d10(r.lastRun) || '';
    let touched = false;
    for (let k = 0; k < 5000; k++) {
      const d = nextOccur(r, k);
      if (d > t || (r.endDate && d > d10(r.endDate))) break;
      if (last && d <= last) continue;
      const id = `rc_${r.id}_${d.replace(/-/g, '')}`;
      touched = true;
      if (txIds.has(id)) continue;
      upsert('transactions', {
        id, type: r.type, amount: r.amount, categoryId: r.type === 'transfer' ? '' : r.categoryId,
        accountId: r.accountId, toAccountId: r.toAccountId || '', note: r.note || r.name || '',
        date: `${d} ${r.time || '08:00'}`, recurringId: r.id,
      }, { silent: true });
      created++;
    }
    if (touched || !last) upsert('recurring', { ...r, lastRun: t }, { silent: true });
  }
  return created;
}

// ---------- Kỳ báo cáo ----------
export function periodRange(kind, custom = {}) {
  const t = today(), d = toDate(t);
  const y = d.getFullYear(), m = d.getMonth();
  switch (kind) {
    case 'month': return { from: monthStart(t), to: monthEnd(t), label: 'Tháng này' };
    case 'lastmonth': { const s = addMonths(monthStart(t), -1); return { from: s, to: monthEnd(s), label: 'Tháng trước' }; }
    case 'quarter': { const qs = dateStr(new Date(y, Math.floor(m / 3) * 3, 1)); return { from: qs, to: monthEnd(addMonths(qs, 2)), label: 'Quý này' }; }
    case 'year': return { from: `${y}-01-01`, to: `${y}-12-31`, label: 'Năm nay' };
    case '30d': return { from: addDays(t, -29), to: t, label: '30 ngày qua' };
    case 'custom': return { from: custom.from || monthStart(t), to: custom.to || t, label: 'Tuỳ chọn' };
    default: return periodRange('month');
  }
}
export function previousRange(kind, r) {
  if (['month', 'lastmonth', 'quarter', 'year'].includes(kind)) {
    const months = kind === 'quarter' ? 3 : kind === 'year' ? 12 : 1;
    const from = addMonths(r.from, -months);
    return { from, to: monthEnd(addMonths(r.to.slice(0, 8) + '01', -months)) };
  }
  const len = daysBetween(r.from, r.to) + 1;
  return { from: addDays(r.from, -len), to: addDays(r.from, -1) };
}

// ================= Bảng ngân sách tháng (theo mẫu Budget Planner) =================

// Hạn mức chi thông thường (không phải kế hoạch thu / nợ / tiết kiệm / đầu tư)
export function expenseBudgets() { return all('budgets').filter(b => !b.kind || b.kind === 'expense'); }
export function catGroup(c) { return c.group || (DEFAULT_FIXED.includes(c.id) ? 'fixed' : 'variable'); }
export function findPlan(kind, key) {
  return all('budgets').find(b => kind === 'expense'
    ? (!b.kind || b.kind === 'expense') && b.categoryId === key
    : b.kind === kind && (b.categoryId === key || b.accountId === key || b.person === key));
}

export function monthlyBudget(month) {
  const from = monthStart(month), to = monthEnd(month), hi = to + END;
  const prevEnd = addDays(from, -1);
  const accs = all('accounts');
  const bS = balances(prevEnd), bE = balances(to);
  const liquid = accs.filter(a => LIQUID_TYPES.includes(a.type || 'other'));
  const startBalance = liquid.reduce((s, a) => s + (bS[a.id] || 0), 0);
  const endBalance = liquid.reduce((s, a) => s + (bE[a.id] || 0), 0);
  const fl = flows(from, to);
  const txs = all('transactions').filter(t => t.date >= from && t.date <= hi);
  const planOf = (kind, key) => Number(findPlan(kind, key)?.amount) || 0;

  // Thu nhập theo hạng mục cha
  const income = catTree('income').map(p => ({
    key: p.id, kind: 'income', icon: p.icon, name: p.name, hidden: p.hidden,
    plan: planOf('income', p.id),
    actual: fl.filter(f => f.type === 'income' && f.categoryId !== '__interest' && catParentId(f.categoryId) === p.id).reduce((s, f) => s + f.amount, 0),
  }));
  const interest = fl.filter(f => f.categoryId === '__interest').reduce((s, f) => s + f.amount, 0);
  income.push({ key: '__interest', kind: 'income', icon: '🏦', name: 'Lãi tiết kiệm', plan: planOf('income', '__interest'), actual: interest });

  // Chi theo hạng mục cha, chia nhóm cố định / linh hoạt
  const exp = { fixed: [], variable: [] };
  const eb = expenseBudgets();
  for (const p of catTree('expense')) {
    const own = eb.find(b => b.categoryId === p.id);
    const kids = p.children.map(c => c.id);
    const plan = own ? Number(own.amount) || 0 : eb.filter(b => kids.includes(b.categoryId)).reduce((s, b) => s + (Number(b.amount) || 0), 0);
    const ids = new Set([p.id, ...kids]);
    const actual = fl.filter(f => f.type === 'expense' && ids.has(f.categoryId)).reduce((s, f) => s + f.amount, 0);
    exp[catGroup(p)].push({ key: p.id, kind: 'expense', icon: p.icon, name: p.name, hidden: p.hidden, plan, actual, planFromKids: !own && plan > 0 });
  }

  // Nợ phải trả theo người
  const dS = debtsByPerson(prevEnd), dE = debtsByPerson(to);
  const names = new Map();
  for (const p of [...dS, ...dE]) names.set(p.person.toLowerCase(), p.person);
  const debt = [];
  for (const [k, person] of names) {
    const s = dS.find(p => p.person.toLowerCase() === k), e = dE.find(p => p.person.toLowerCase() === k);
    const mine = txs.filter(t => (t.person || '').trim().toLowerCase() === k);
    const repaid = mine.filter(t => t.type === 'repay').reduce((x, t) => x + (+t.amount || 0), 0);
    const borrowed = mine.filter(t => t.type === 'borrow').reduce((x, t) => x + (+t.amount || 0), 0);
    const startOwed = Math.max(0, s?.payable || 0), endOwed = Math.max(0, e?.payable || 0);
    if (!startOwed && !endOwed && !repaid && !borrowed) continue;
    debt.push({ key: person, kind: 'debt', icon: '🙏', name: person, total: startOwed + borrowed, plan: planOf('debt', person), actual: repaid, remaining: endOwed });
  }

  // Tiết kiệm & đầu tư: tiền chuyển vào các tài khoản Quỹ tích luỹ / Đầu tư trong tháng
  const netIn = id => txs.reduce((s, t) => t.type !== 'transfer' ? s : s + (t.toAccountId === id ? +t.amount : 0) - (t.accountId === id ? +t.amount : 0), 0);
  const acctRows = type => accs.filter(a => a.type === type && (!a.archived || netIn(a.id))).map(a => ({
    key: a.id, kind: type, icon: a.icon || (type === 'saving' ? '🐷' : '📈'), name: a.name, plan: planOf(type, a.id), actual: netIn(a.id), balance: bE[a.id] || 0,
  }));
  const saving = acctRows('saving');
  const invest = acctRows('invest');
  const bankDeposits = all('savings').filter(s => s.sourceAccountId && d10(s.openDate) >= from && d10(s.openDate) <= to).reduce((x, s) => x + (+s.principal || 0), 0);
  invest.push({ key: '__banksav', kind: 'invest', icon: '🏦', name: 'Gửi tiết kiệm ngân hàng', plan: planOf('invest', '__banksav'), actual: bankDeposits, note: 'Sổ tiết kiệm mở mới trong tháng' });

  const sum = (rows, f = 'actual') => rows.reduce((s, r) => s + (r[f] || 0), 0);
  const sec = {
    income: { plan: sum(income, 'plan'), actual: sum(income) },
    debt: { plan: sum(debt, 'plan'), actual: sum(debt) },
    fixed: { plan: sum(exp.fixed, 'plan'), actual: sum(exp.fixed) },
    variable: { plan: sum(exp.variable, 'plan'), actual: sum(exp.variable) },
    saving: { plan: sum(saving, 'plan'), actual: sum(saving) },
    invest: { plan: sum(invest, 'plan'), actual: sum(invest) },
  };
  const out = s => sec.debt[s] + sec.fixed[s] + sec.variable[s] + sec.saving[s] + sec.invest[s];
  const remainPlan = startBalance + sec.income.plan - out('plan');
  const remainActual = startBalance + sec.income.actual - out('actual');
  return {
    from, to, startBalance, endBalance, income, fixed: exp.fixed, variable: exp.variable, debt, saving, invest, sec,
    outPlan: out('plan'), outActual: out('actual'), remainPlan, remainActual, other: endBalance - remainActual,
  };
}
