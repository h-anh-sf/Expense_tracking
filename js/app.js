import { setOnMutation } from './db/repos.js';
import { seedIfEmpty, upgradeCategoryTree } from './db/seed.js';
import { SyncEngine } from './sync/syncEngine.js';
import { ICONS } from './ui/icons.js';
import { initAutoLock, showLockScreen } from './ui/lockScreen.js';
import { openTransactionModal } from './ui/modals/transactionModal.js';
import { store } from './ui/store.js';
import { showToast } from './ui/toast.js';
import { renderBudgets } from './ui/views/budgets.js';
import { renderCategories } from './ui/views/categories.js';
import { renderDashboard } from './ui/views/dashboard.js';
import { renderDebts } from './ui/views/debts.js';
import { renderReports } from './ui/views/reports.js';
import { renderSettings } from './ui/views/settings.js';
import { renderTransactions } from './ui/views/transactions.js';
import { renderWallets } from './ui/views/wallets.js';

const ROUTE_TITLES = {
  dashboard: 'Expense tracking',
  transactions: 'Sổ giao dịch',
  debts: 'Sổ nợ',
  reports: 'Báo cáo & Biểu đồ',
  wallets: 'Quản lý ví',
  categories: 'Danh mục',
  budgets: 'Ngân sách tháng',
  settings: 'Thêm & Cài đặt',
};

const syncEngine = new SyncEngine({
  onStatusChange: (status) => store.setSyncStatus(status),
  onDataUpdated: () => store.reloadData(),
});

function navigate(route, extra = {}) {
  if (route === '__toggle_privacy__') {
    store.togglePrivacy();
    return;
  }
  const patch = { route };
  if (route === 'transactions' && extra.walletId !== undefined) {
    patch.txFilter = { ...store.state.txFilter, walletId: extra.walletId };
  }
  window.location.hash = `#/${route}`;
  store.patch(patch);
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function syncBadgeClass(stateName) {
  if (stateName === 'ok') return 'badge-ok';
  if (stateName === 'syncing') return 'badge-info syncing';
  if (stateName === 'error') return 'badge-err';
  return 'badge-warn';
}

function renderShell() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="sidebar-brand">
          <img src="./assets/icons/app-icon.jpg" alt="Expense tracking" style="object-fit:cover;background:#fff;" />
          <strong>Expense tracking</strong>
        </div>
        <button type="button" class="btn btn-primary" data-action="quick-add" style="margin-bottom:8px;">
          ${ICONS.plus}<span>Thêm giao dịch</span>
        </button>
        <button type="button" class="sidebar-nav-btn" data-nav="dashboard">${ICONS.home}<span>Tổng quan</span></button>
        <button type="button" class="sidebar-nav-btn" data-nav="transactions">${ICONS.list}<span>Sổ giao dịch</span></button>
        <button type="button" class="sidebar-nav-btn" data-nav="debts">${ICONS.debt}<span>Sổ nợ</span></button>
        <button type="button" class="sidebar-nav-btn" data-nav="reports">${ICONS.chart}<span>Báo cáo</span></button>
        <button type="button" class="sidebar-nav-btn" data-nav="budgets">${ICONS.target}<span>Ngân sách</span></button>
        <button type="button" class="sidebar-nav-btn" data-nav="wallets">${ICONS.wallet}<span>Ví tiền</span></button>
        <button type="button" class="sidebar-nav-btn" data-nav="categories">${ICONS.tag}<span>Danh mục</span></button>
        <div class="sidebar-footer">
          <button type="button" class="sidebar-nav-btn" data-nav="settings">${ICONS.settings}<span>Cài đặt & Sync</span></button>
        </div>
      </aside>

      <div class="main-column">
        <header class="topbar">
          <h1 class="topbar-title" id="topbar-title">Expense tracking</h1>
          <div class="topbar-actions">
            <button type="button" class="badge sync-badge badge-warn" id="sync-badge" title="Bấm để đồng bộ ngay">
              <span class="sync-dot"></span>
              <span id="sync-badge-text">...</span>
            </button>
            <button type="button" class="icon-btn" id="manual-sync-btn" aria-label="Đồng bộ ngay">${ICONS.sync}</button>
          </div>
        </header>

        <main class="view-container" id="view-root"></main>
      </div>

      <nav class="bottom-nav" aria-label="Điều hướng chính">
        <button type="button" class="nav-item" data-nav="dashboard">${ICONS.home}<span>Tổng quan</span></button>
        <button type="button" class="nav-item" data-nav="transactions">${ICONS.list}<span>Sổ GD</span></button>
        <div class="nav-fab-wrap">
          <button type="button" class="nav-fab" data-action="quick-add" aria-label="Thêm giao dịch">${ICONS.plus}</button>
        </div>
        <button type="button" class="nav-item" data-nav="debts">${ICONS.debt}<span>Sổ nợ</span></button>
        <button type="button" class="nav-item" data-nav="settings">${ICONS.more}<span>Thêm</span></button>
      </nav>
    </div>
  `;

  app.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.nav));
  });

  app.querySelectorAll('[data-action="quick-add"]').forEach((btn) => {
    btn.addEventListener('click', () => openTransactionModal());
  });

  document.getElementById('sync-badge').addEventListener('click', () => navigate('settings'));
  document.getElementById('manual-sync-btn').addEventListener('click', async () => {
    const res = await syncEngine.syncNow({ reason: 'manual' });
    if (res.skipped) navigate('settings');
    else if (res.offline) showToast('Đang offline — dữ liệu vẫn an toàn trên máy');
    else if (res.ok) showToast('Đã đồng bộ với Google Sheets');
    else showToast(res.message || 'Lỗi đồng bộ');
  });
}

function renderActiveView(state) {
  const titleEl = document.getElementById('topbar-title');
  const root = document.getElementById('view-root');
  const badge = document.getElementById('sync-badge');
  const badgeText = document.getElementById('sync-badge-text');
  if (!root || !titleEl) return;

  titleEl.textContent = ROUTE_TITLES[state.route] || 'Expense tracking';
  badge.className = `badge sync-badge ${syncBadgeClass(state.syncStatus.state)}`;
  badgeText.textContent = state.syncStatus.message;

  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.nav === state.route);
  });

  const ctx = { onNavigate: navigate, syncEngine };
  switch (state.route) {
    case 'transactions':
      renderTransactions(root, state, ctx);
      break;
    case 'debts':
      renderDebts(root, state, ctx);
      break;
    case 'reports':
      renderReports(root, state, ctx);
      break;
    case 'wallets':
      renderWallets(root, state, ctx);
      break;
    case 'categories':
      renderCategories(root, state, ctx);
      break;
    case 'budgets':
      renderBudgets(root, state, ctx);
      break;
    case 'settings':
      renderSettings(root, state, ctx);
      break;
    case 'dashboard':
    default:
      renderDashboard(root, state, ctx);
      break;
  }
}

function registerKeyboardShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
    if (e.key === 'n' || e.key === 'N') {
      openTransactionModal();
    } else if (e.key === 's' || e.key === 'S') {
      syncEngine.syncNow({ reason: 'shortcut' });
    } else if (e.key === 'l' || e.key === 'L') {
      showLockScreen();
    }
  });
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {});
  }
}

async function requestPersistentStorage() {
  if (navigator.storage && typeof navigator.storage.persist === 'function') {
    navigator.storage.persist().catch(() => {});
  }
}

async function boot() {
  renderShell();
  store.addEventListener('change', (e) => renderActiveView(e.detail));

  const hashRoute = window.location.hash.replace(/^#\/?/, '');
  if (ROUTE_TITLES[hashRoute]) {
    store.state.route = hashRoute;
  }

  window.addEventListener('hashchange', () => {
    const r = window.location.hash.replace(/^#\/?/, '');
    if (ROUTE_TITLES[r] && r !== store.state.route) {
      store.patch({ route: r });
    }
  });

  await seedIfEmpty();
  await upgradeCategoryTree();
  await store.reloadData();

  setOnMutation(() => syncEngine.scheduleDebouncedSync());
  syncEngine.startListeners();
  syncEngine.syncNow({ reason: 'startup' });

  initAutoLock();
  await showLockScreen();

  registerKeyboardShortcuts();
  registerServiceWorker();
  requestPersistentStorage();
}

boot();
