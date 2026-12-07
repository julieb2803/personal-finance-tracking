// Tiện ích chung: định dạng tiền, ngày giờ, id, escape HTML

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function uid(prefix = 'id') {
  const r = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${r}`;
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const nf = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
export function money(n, { sign = false } = {}) {
  const v = Math.round(Number(n) || 0);
  const s = nf.format(Math.abs(v)) + ' đ';
  if (v < 0) return '−' + s;
  if (sign && v > 0) return '+' + s;
  return s;
}
export function moneyShort(n) {
  const v = Number(n) || 0, a = Math.abs(v);
  const sgn = v < 0 ? '−' : '';
  if (a >= 1e9) return sgn + trim(a / 1e9) + ' tỷ';
  if (a >= 1e6) return sgn + trim(a / 1e6) + ' tr';
  if (a >= 1e3) return sgn + trim(a / 1e3) + 'k';
  return sgn + a;
}
function trim(x) { return (Math.round(x * 10) / 10).toString().replace('.', ','); }

export function numFmt(n) { return nf.format(Math.round(Number(n) || 0)); }
export function parseMoney(s) {
  const neg = /^\s*[-−]/.test(String(s));
  const d = String(s ?? '').replace(/[^\d]/g, '');
  const v = d ? parseInt(d, 10) : 0;
  return neg ? -v : v;
}
export function pct(x, digits = 0) {
  if (!isFinite(x)) return '—';
  return (x * 100).toFixed(digits).replace('.', ',') + '%';
}

// ---------- Ngày giờ (chuỗi local 'YYYY-MM-DD' / 'YYYY-MM-DD HH:mm') ----------
const pad = n => String(n).padStart(2, '0');
export function dateStr(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export function dateTimeStr(d) { return `${dateStr(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; }
export function today() { return dateStr(new Date()); }
export function now() { return dateTimeStr(new Date()); }
export function toDate(s) {
  if (!s) return null;
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
  if (!m) return null;
  return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
}
export function d10(s) { return String(s || '').slice(0, 10); }
export function addDays(ds, n) { const d = toDate(ds); d.setDate(d.getDate() + n); return dateStr(d); }
export function addMonths(ds, n) {
  const d = toDate(ds);
  const day = d.getDate();
  const t = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  t.setDate(Math.min(day, last));
  return dateStr(t);
}
export function daysBetween(a, b) {
  const A = toDate(d10(a)), B = toDate(d10(b));
  return Math.round((Date.UTC(B.getFullYear(), B.getMonth(), B.getDate()) - Date.UTC(A.getFullYear(), A.getMonth(), A.getDate())) / 86400000);
}
export function monthStart(ds) { return d10(ds).slice(0, 8) + '01'; }
export function monthEnd(ds) { const d = toDate(monthStart(ds)); return dateStr(new Date(d.getFullYear(), d.getMonth() + 1, 0)); }
export function fmtDate(s) { const d = toDate(s); return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` : ''; }
export function fmtDateShort(s) { const d = toDate(s); return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}` : ''; }
export function fmtTime(s) { const m = String(s || '').match(/(\d{2}:\d{2})/); return m ? m[1] : ''; }
const WD = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
export function weekday(s) { const d = toDate(s); return d ? WD[d.getDay()] : ''; }
export function dayLabel(s) {
  const ds = d10(s), t = today();
  if (ds === t) return 'Hôm nay';
  if (ds === addDays(t, -1)) return 'Hôm qua';
  return weekday(ds);
}
export function monthLabel(ds) { const d = toDate(ds); return `Tháng ${d.getMonth() + 1}/${d.getFullYear()}`; }
// 'YYYY-MM-DD HH:mm' <-> giá trị input datetime-local
export function toInputDT(s) { return String(s || '').replace(' ', 'T').slice(0, 16); }
export function fromInputDT(v) { return String(v || '').replace('T', ' ').slice(0, 16); }

export function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

export function toast(msg, ms = 2200) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), ms);
}

// Gắn định dạng dấu chấm ngàn khi gõ số tiền
export function bindMoneyInput(input, { allowNegative = false } = {}) {
  const fmt = () => {
    const raw = input.value;
    const neg = allowNegative && /^\s*[-−]/.test(raw);
    const digits = raw.replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '');
    input.value = (neg ? '-' : '') + (digits ? numFmt(parseInt(digits, 10)) : '');
  };
  input.addEventListener('input', fmt);
  fmt();
}
