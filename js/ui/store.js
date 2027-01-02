import {
  budgetsRepo,
  categoriesRepo,
  debtsRepo,
  syncQueueRepo,
  transactionsRepo,
  walletsRepo,
} from '../db/repos.js';
import { currentMonthKey, toDateInputValue } from '../utils/format.js';

class AppStore extends EventTarget {
  constructor() {
    super();
    this.state = {
      route: 'dashboard',
      monthKey: currentMonthKey(),
      privacyHidden: localStorage.getItem('expense_privacy_hidden') === '1',
      wallets: [],
      categories: [],
      debts: [],
      transactions: [],
      budgets: [],
      pendingSyncCount: 0,
      syncStatus: {
        state: 'idle', // idle | unconfigured | offline | syncing | ok | error
        message: 'Chưa cấu hình',
        lastSyncedAt: '',
        pendingCount: 0,
      },
      // Bộ lọc giữ trạng thái khi chuyển màn hình
      txFilter: { walletId: '', type: '', query: '' },
      debtFilter: { tab: 'lend', walletId: '', status: 'active' },
      reportType: 'expense',
    };
  }

  emit() {
    this.dispatchEvent(new CustomEvent('change', { detail: this.state }));
  }

  async reloadData() {
    const [wallets, categories, debts, transactions, budgets, pendingSyncCount] = await Promise.all([
      walletsRepo.getAll(),
      categoriesRepo.getAll(),
      debtsRepo.getAll(),
      transactionsRepo.getAll(),
      budgetsRepo.getAll(),
      syncQueueRepo.count(),
    ]);

    categories.sort((a, b) => (a.sort_order || 99) - (b.sort_order || 99) || a.name.localeCompare(b.name, 'vi'));
    transactions.sort((a, b) => {
      const dayA = toDateInputValue(a.occurred_at);
      const dayB = toDateInputValue(b.occurred_at);
      if (dayA !== dayB) return dayB.localeCompare(dayA);
      const createdDiff = (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0);
      if (createdDiff !== 0) return createdDiff;
      return (Date.parse(b.occurred_at) || 0) - (Date.parse(a.occurred_at) || 0);
    });
    debts.sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));

    this.state = {
      ...this.state,
      wallets,
      categories,
      debts,
      transactions,
      budgets,
      pendingSyncCount,
      syncStatus: {
        ...this.state.syncStatus,
        pendingCount: pendingSyncCount,
      },
    };
    this.emit();
  }

  patch(partial) {
    this.state = { ...this.state, ...partial };
    this.emit();
  }

  togglePrivacy() {
    const next = !this.state.privacyHidden;
    localStorage.setItem('expense_privacy_hidden', next ? '1' : '0');
    this.patch({ privacyHidden: next });
  }

  setSyncStatus(status) {
    this.state = {
      ...this.state,
      syncStatus: { ...this.state.syncStatus, ...status },
      pendingSyncCount: status.pendingCount ?? this.state.pendingSyncCount,
    };
    this.emit();
  }
}

export const store = new AppStore();
