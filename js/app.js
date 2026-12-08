// Khởi động app + router theo hash
import { initStore, onChange, sync, state } from './store.js';
import { runRecurring } from './calc.js';
import { closeAllSheets, bindBack } from './ui.js';
import { renderHome, renderHistory } from './views/home.js';
import { renderTxForm } from './views/tx.js';
import { renderAccounts, renderAccountDetail, renderAccountForm, renderSavingDetail, renderSavingForm, renderDebtDetail } from './views/accounts.js';
import { renderReport } from './views/report.js';
import { renderMonthly } from './views/monthly.js';
import { renderMore, renderBudgets, renderRecurring, renderRecurringForm, renderCategories, renderCategoryForm, renderSettings } from './views/more.js';

const routes = [
  [/^#\/home$/, renderHome, { tab: 'home' }],
  [/^#\/history(?:\?(.*))?$/, renderHistory, { tab: 'home' }],
  [/^#\/tx\/(new)(?:\?(.*))?$/, renderTxForm, { form: true, noTab: true }],
  [/^#\/tx\/([^?]+)$/, renderTxForm, { form: true, noTab: true }],
  [/^#\/accounts(?:\?(.*))?$/, renderAccounts, { tab: 'accounts' }],
  [/^#\/account\/([^/]+)$/, renderAccountDetail, { tab: 'accounts' }],
  [/^#\/account-edit\/([^/]+)$/, renderAccountForm, { form: true, noTab: true }],
  [/^#\/saving\/([^/]+)$/, renderSavingDetail, { tab: 'accounts' }],
  [/^#\/saving-edit\/([^/]+)$/, renderSavingForm, { form: true, noTab: true }],
  [/^#\/debt\/(.+)$/, renderDebtDetail, { tab: 'accounts' }],
  [/^#\/report$/, renderReport, { tab: 'report' }],
  [/^#\/monthly$/, renderMonthly, { tab: 'report' }],
  [/^#\/more$/, renderMore, { tab: 'more' }],
  [/^#\/budgets$/, renderBudgets, { tab: 'more' }],
  [/^#\/recurring$/, renderRecurring, { tab: 'more' }],
  [/^#\/recurring-edit\/([^/]+)$/, renderRecurringForm, { form: true, noTab: true }],
  [/^#\/categories$/, renderCategories, { tab: 'more' }],
  [/^#\/category-edit\/([^/]+)$/, renderCategoryForm, { form: true, noTab: true }],
  [/^#\/settings$/, renderSettings, { tab: 'more' }],
];

let current = null;
const stack = [];
window.__navDepth = 0;

function route({ rerender = false } = {}) {
  const hash = location.hash || '#/home';
  if (!rerender) {
    if (stack.length > 1 && stack[stack.length - 2] === hash) stack.pop();
    else if (stack[stack.length - 1] !== hash) stack.push(hash);
    window.__navDepth = stack.length - 1;
    closeAllSheets();
  }
  for (const [re, fn, opt] of routes) {
    const m = hash.match(re);
    if (!m) continue;
    current = { fn, opt, args: m.slice(1).map(x => x && decodeURIComponent(x)) };
    draw(rerender);
    return;
  }
  location.replace('#/home');
}

function draw(rerender) {
  const view = document.getElementById('view');
  const y = window.scrollY;
  if (current.chart) current.chart.forEach(c => c.destroy?.());
  view.innerHTML = '';
  const res = current.fn(view, ...current.args);
  current.chart = res?.charts || [];
  bindBack(view);
  document.body.classList.toggle('no-tabbar', !!current.opt.noTab);
  document.querySelectorAll('#tabbar [data-tab]').forEach(a => a.classList.toggle('on', a.dataset.tab === current.opt.tab));
  if (rerender) window.scrollTo(0, y); else window.scrollTo(0, 0);
}
// cho phép view tự vẽ lại (vd. đổi bộ lọc)
window.__rerender = (args) => { if (!current) return; if (args) current.args = args; draw(true); };

initStore();
try { runRecurring(); } catch (e) { console.error(e); }
onChange(kind => {
  if (!current) return;
  if (kind === 'data' && !current.opt.form) draw(true);
  if (kind === 'sync') document.querySelectorAll('[data-sync-status]').forEach(el => el.dispatchEvent(new Event('refresh')));
});
window.addEventListener('hashchange', () => route());
route();

// Đồng bộ khi mở app và khi quay lại app
if (state.config.url) sync().then(() => { try { if (runRecurring()) sync(); } catch (e) { console.error(e); } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && state.config.url) sync(); });

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
