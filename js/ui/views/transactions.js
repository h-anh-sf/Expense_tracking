import {
  escapeHtml,
  formatDayHeading,
  formatMonthLabel,
  formatMoney,
  shiftMonthKey,
  toDateInputValue,
  toMonthKey,
} from '../../utils/format.js';
import { ICONS } from '../icons.js';
import { openTransactionModal } from '../modals/transactionModal.js';
import { store } from '../store.js';
import { renderTxMiniRow } from './dashboard.js';

export function renderTransactions(container, state, { onNavigate }) {
  const { wallets, categories, transactions, monthKey, privacyHidden, txFilter } = state;
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const walletMap = new Map(wallets.map((w) => [w.id, w]));

  const query = (txFilter.query || '').trim().toLowerCase();

  const filtered = transactions.filter((tx) => {
    if (toMonthKey(tx.occurred_at) !== monthKey) return false;
    if (txFilter.walletId && tx.wallet_id !== txFilter.walletId && tx.to_wallet_id !== txFilter.walletId) {
      return false;
    }
    if (txFilter.type === 'debt') {
      if (!tx.type.startsWith('debt_')) return false;
    } else if (txFilter.type && tx.type !== txFilter.type) {
      return false;
    }
    if (query) {
      const catName = (catMap.get(tx.category_id)?.name || '').toLowerCase();
      const note = (tx.note || '').toLowerCase();
      if (!catName.includes(query) && !note.includes(query)) return false;
    }
    return true;
  });

  // Nhóm theo ngày YYYY-MM-DD
  const groups = new Map();
  let totalIn = 0;
  let totalOut = 0;
  for (const tx of filtered) {
    if (tx.type === 'income') totalIn += tx.amount;
    if (tx.type === 'expense') totalOut += tx.amount;
    const day = toDateInputValue(tx.occurred_at);
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day).push(tx);
  }

  const dayEntries = Array.from(groups.entries()).sort((a, b) => b[0].localeCompare(a[0]));

  container.innerHTML = `
    <div class="month-bar">
      <button type="button" class="icon-btn" data-month="-1" aria-label="Tháng trước">${ICONS.chevronLeft}</button>
      <strong>${formatMonthLabel(monthKey)}</strong>
      <button type="button" class="icon-btn" data-month="1" aria-label="Tháng sau">${ICONS.chevronRight}</button>
    </div>

    <div class="card" style="padding:12px;">
      <div class="grid-2" style="margin-bottom:10px;">
        <select class="select" data-filter="walletId">
          <option value="">Tất cả ví</option>
          ${wallets.map((w) => `<option value="${escapeHtml(w.id)}" ${w.id === txFilter.walletId ? 'selected' : ''}>${escapeHtml(w.icon)} ${escapeHtml(w.name)}</option>`).join('')}
        </select>
        <select class="select" data-filter="type">
          <option value="">Tất cả loại</option>
          <option value="expense" ${txFilter.type === 'expense' ? 'selected' : ''}>Chi tiêu</option>
          <option value="income" ${txFilter.type === 'income' ? 'selected' : ''}>Thu nhập</option>
          <option value="transfer" ${txFilter.type === 'transfer' ? 'selected' : ''}>Chuyển ví</option>
          <option value="debt" ${txFilter.type === 'debt' ? 'selected' : ''}>Sổ nợ</option>
        </select>
      </div>
      <input class="input" type="search" data-filter="query" placeholder="Tìm theo ghi chú hoặc danh mục..." value="${escapeHtml(txFilter.query)}" />
    </div>

    <div class="card" style="padding:12px 16px;">
      <div class="row-between">
        <div>
          <span class="subtle">Thu: </span>
          <strong class="money text-green">${formatMoney(totalIn, { hidden: privacyHidden })}</strong>
        </div>
        <div>
          <span class="subtle">Chi: </span>
          <strong class="money text-red">${formatMoney(totalOut, { hidden: privacyHidden })}</strong>
        </div>
      </div>
    </div>

    ${dayEntries.length === 0 ? `
      <div class="card empty-state">Không có giao dịch nào trong bộ lọc này.</div>
    ` : dayEntries.map(([day, list]) => {
      const dayNet = list.reduce((sum, t) => {
        if (t.type === 'income') return sum + t.amount;
        if (t.type === 'expense') return sum - t.amount;
        return sum;
      }, 0);
      return `
        <div class="card" style="padding:8px 12px;">
          <div class="tx-day-header">
            <span>${formatDayHeading(day)}</span>
            <span class="money ${dayNet >= 0 ? 'text-green' : 'text-red'}">${dayNet === 0 ? '—' : formatMoney(dayNet, { hidden: privacyHidden, sign: true })}</span>
          </div>
          <div class="list-group">
            ${list.map((tx) => renderTxMiniRow(tx, catMap, walletMap, privacyHidden)).join('')}
          </div>
        </div>
      `;
    }).join('')}
  `;

  container.querySelectorAll('[data-month]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.patch({ monthKey: shiftMonthKey(monthKey, Number(btn.dataset.month)) });
    });
  });

  container.querySelectorAll('[data-filter]').forEach((el) => {
    const evt = el.tagName === 'INPUT' ? 'input' : 'change';
    el.addEventListener(evt, () => {
      store.patch({
        txFilter: { ...store.state.txFilter, [el.dataset.filter]: el.value },
      });
    });
  });

  container.querySelectorAll('[data-tx-id]').forEach((el) => {
    el.addEventListener('click', () => {
      const tx = transactions.find((t) => t.id === el.dataset.txId);
      if (!tx) return;
      if (tx.debt_id) onNavigate('debts');
      else openTransactionModal({ tx });
    });
  });
}
