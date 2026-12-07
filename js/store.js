// Lưu trữ dữ liệu: cache trên máy (localStorage) + đồng bộ với Google Sheets qua Apps Script
import { uid, now } from './util.js';
import { defaultCategories } from './defaults.js';

export const TABLES = ['accounts', 'categories', 'transactions', 'savings', 'budgets', 'recurring'];

// Các trường số / boolean để chuẩn hoá dữ liệu đọc từ Sheets
const NUM = {
  accounts: ['openingBalance', 'creditLimit', 'statementDay', 'dueDay', 'order'],
  categories: ['order'],
  transactions: ['amount'],
  savings: ['principal', 'termMonths', 'rate', 'nonTermRate'],
  budgets: ['amount'],
  recurring: ['amount', 'interval'],
};
const BOOL = {
  accounts: ['archived'],
  categories: ['hidden'],
  recurring: ['active'],
};
const STR_FIELDS_DATE = ['date', 'openDate', 'closeDate', 'startDate', 'endDate', 'lastRun'];

const K_DATA = 'stc_data_v1', K_PENDING = 'stc_pending_v1', K_CONFIG = 'stc_config_v1', K_META = 'stc_meta_v1';

const listeners = new Set();
export const state = {
  data: Object.fromEntries(TABLES.map(t => [t, []])),
  pending: [],
  config: { url: '', pin: '' },
  meta: { lastSync: '', lastError: '' },
  syncing: false,
};

function readLS(k, def) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch { return def; } }
function writeLS(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.error(e); } }

export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(kind) { listeners.forEach(fn => { try { fn(kind); } catch (e) { console.error(e); } }); }

function normalizeRecord(t, r) {
  const o = { ...r };
  for (const k of Object.keys(o)) {
    if (NUM[t]?.includes(k)) { const n = Number(String(o[k]).replace(',', '.')); o[k] = isFinite(n) ? n : 0; }
    else if (BOOL[t]?.includes(k)) o[k] = o[k] === true || o[k] === 'TRUE' || o[k] === 'true' || o[k] === 1;
    else if (o[k] !== null && o[k] !== undefined) o[k] = String(o[k]);
    if (STR_FIELDS_DATE.includes(k) && o[k]) o[k] = String(o[k]).replace('T', ' ').slice(0, 16);
  }
  if (o.id !== undefined) o.id = String(o.id);
  return o;
}
function normalizeData(d) {
  const out = {};
  for (const t of TABLES) out[t] = (d?.[t] || []).filter(r => r && r.id).map(r => normalizeRecord(t, r));
  return out;
}

export function initStore() {
  state.config = { ...state.config, ...readLS(K_CONFIG, {}) };
  state.meta = { ...state.meta, ...readLS(K_META, {}) };
  state.pending = readLS(K_PENDING, []);
  const saved = readLS(K_DATA, null);
  if (saved) {
    state.data = normalizeData(saved);
  } else {
    state.data = seedData();
    persist();
  }
}

export function seedData() {
  const d = Object.fromEntries(TABLES.map(t => [t, []]));
  d.categories = defaultCategories();
  d.accounts = [{ id: 'acc_cash', name: 'Tiền mặt', type: 'cash', icon: '💵', openingBalance: 0, order: 0, archived: false, createdAt: now() }];
  return d;
}

function persist() {
  writeLS(K_DATA, state.data);
  writeLS(K_PENDING, state.pending);
  writeLS(K_META, state.meta);
}
export function saveConfig(cfg) {
  state.config = { ...state.config, ...cfg };
  writeLS(K_CONFIG, state.config);
}

export const all = t => state.data[t];
export const get = (t, id) => state.data[t].find(r => r.id === id);

function applyOp(data, op) {
  const arr = data[op.t];
  if (!arr) return;
  if (op.op === 'd') {
    const i = arr.findIndex(r => r.id === op.id);
    if (i >= 0) arr.splice(i, 1);
  } else {
    const i = arr.findIndex(r => r.id === op.r.id);
    if (i >= 0) arr[i] = { ...op.r }; else arr.push({ ...op.r });
  }
}

export function upsert(t, rec, { silent = false } = {}) {
  if (!rec.id) rec.id = uid(t.slice(0, 3));
  if (!rec.createdAt) rec.createdAt = now();
  rec.updatedAt = now();
  const r = normalizeRecord(t, rec);
  const op = { t, op: 'u', r };
  applyOp(state.data, op);
  state.pending.push(op);
  persist();
  if (!silent) emit('data');
  scheduleSync();
  return r;
}
export function upsertMany(t, recs) {
  recs.forEach(r => upsert(t, r, { silent: true }));
  emit('data');
}
export function remove(t, id) {
  const op = { t, op: 'd', id };
  applyOp(state.data, op);
  state.pending.push(op);
  persist();
  emit('data');
  scheduleSync();
}

// ---------------- Đồng bộ ----------------
let syncTimer = null;
export function scheduleSync(ms = 1200) {
  if (!state.config.url) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => sync(), ms);
}

async function api(body) {
  const res = await fetch(state.config.url, {
    method: 'POST',
    // text/plain để không bị CORS preflight với Apps Script
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ pin: state.config.pin, ...body }),
    redirect: 'follow',
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const j = await res.json();
  if (!j.ok) throw new Error(j.error || 'Lỗi không rõ');
  return j;
}

export async function testConnection(url, pin) {
  const res = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ pin, action: 'load' }), redirect: 'follow',
  });
  const j = await res.json();
  if (!j.ok) throw new Error(j.error === 'PIN_SAI' ? 'Sai mã PIN' : (j.error || 'Lỗi'));
  return normalizeData(j.data);
}

function isEmptyData(d) { return TABLES.every(t => !d[t] || d[t].length === 0); }

export async function sync({ force = false } = {}) {
  if (!state.config.url || state.syncing) return;
  if (!navigator.onLine && !force) { state.meta.lastError = 'Đang offline'; emit('sync'); return; }
  state.syncing = true; emit('sync');
  try {
    const sending = state.pending.slice();
    const j = await api({ action: 'sync', ops: sending });
    // bỏ các op đã gửi, giữ lại op phát sinh trong lúc chờ
    state.pending = state.pending.slice(sending.length);
    let server = normalizeData(j.data);
    if (isEmptyData(server) && !isEmptyData(state.data)) {
      // Sheet mới tinh: đẩy toàn bộ dữ liệu trên máy lên
      const ops = [];
      for (const t of TABLES) for (const r of state.data[t]) ops.push({ t, op: 'u', r });
      const j2 = await api({ action: 'sync', ops });
      server = normalizeData(j2.data);
    }
    for (const op of state.pending) applyOp(server, op);
    state.data = server;
    state.meta.lastSync = now();
    state.meta.lastError = '';
    persist();
    emit('data');
  } catch (e) {
    console.warn('sync error', e);
    state.meta.lastError = e.message === 'PIN_SAI' ? 'Sai mã PIN' : (e.message || 'Lỗi đồng bộ');
    persist();
  } finally {
    state.syncing = false;
    emit('sync');
  }
}

// Thay toàn bộ dữ liệu (dùng khi kết nối sheet đã có dữ liệu, hoặc khôi phục backup)
export function replaceAll(data, { pushAll = false } = {}) {
  state.data = normalizeData(data);
  state.pending = [];
  if (pushAll) for (const t of TABLES) for (const r of state.data[t]) state.pending.push({ t, op: 'u', r });
  persist();
  emit('data');
  if (pushAll) scheduleSync(100);
}

export function exportJSON() {
  return JSON.stringify({ app: 'so-thu-chi', exportedAt: now(), data: state.data }, null, 1);
}

window.addEventListener('online', () => scheduleSync(300));
