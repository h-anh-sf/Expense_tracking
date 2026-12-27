import {
  computeBudgetProgress,
  computeDebtSummary,
  computeMonthlySummary,
  computeTotalBalance,
  computeWalletBalance,
} from '../../domain/calculations.js';
import { escapeHtml, formatMonthLabel, formatMoney, formatShortDate } from '../../utils/format.js';
import { ICONS } from '../icons.js';
import { openTransactionModal } from '../modals/transactionModal.js';

export function renderDashboard(container, state, { onNavigate }) {
  const { wallets, categories, transactions, debts, budgets, monthKey, privacyHidden } = state;
  const activeWallets = wallets.filter((w) => !w.is_archived);
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const walletMap = new Map(wallets.map((w) => [w.id, w]));

  const totalBalance = computeTotalBalance(wallets, transactions);
  const summary = computeMonthlySummary(transactions, monthKey);
  const debtSummary = computeDebtSummary(debts, transactions);

  // Ngân sách tổng tháng (nếu có)
  const overallBudget = budgets.find(
    (b) => !b.category_id && !b.wallet_id && (b.month === monthKey || b.month === 'ALL')
  );
  const budgetInfo = overallBudget ? computeBudgetProgress(overallBudget, transactions, monthKey) : null;

  const recent = transactions.slice(0, 6);
  const walletsHidden = localStorage.getItem('expense_wallets_hidden') === '1';

  container.innerHTML = `
    <div class="card card-hero">
      <div class="row-between">
        <span class="muted" style="font-size:13px;font-weight:600;">Tổng số dư (${activeWallets.length} ví)</span>
        <div class="row" style="gap:6px;">
          <button type="button" class="btn btn-secondary btn-sm" data-action="toggle-wallets" style="height:32px;font-size:12px;padding:0 10px;">
            ${walletsHidden ? 'Hiện ví' : 'Ẩn ví'}
          </button>
          <button type="button" class="icon-btn" data-action="toggle-privacy" aria-label="Ẩn/hiện số dư">
            ${privacyHidden ? ICONS.eyeOff : ICONS.eye}
          </button>
        </div>
      </div>
      <div class="hero-amount money">${formatMoney(totalBalance, { hidden: privacyHidden })}</div>
      ${walletsHidden ? '' : `
      <div class="wallet-strip">
        ${activeWallets.map((w) => {
          const bal = computeWalletBalance(w, transactions);
          return `
            <button type="button" class="wallet-pill" data-wallet-id="${escapeHtml(w.id)}">
              <div class="row">
                <span class="wallet-icon-dot" style="background:${escapeHtml(w.color)}22;">${escapeHtml(w.icon)}</span>
                <span class="truncate" style="font-size:13px;font-weight:650;">${escapeHtml(w.name)}</span>
              </div>
              <div class="money" style="font-size:15px;font-weight:750;">${formatMoney(bal, { hidden: privacyHidden })}</div>
            </button>
          `;
        }).join('')}
        <button type="button" class="wallet-pill" data-nav="wallets" style="justify-content:center;align-items:center;border-style:dashed;">
          <span style="font-size:20px;color:var(--accent);">+</span>
          <span class="subtle">Quản lý ví</span>
        </button>
      </div>
      `}
    </div>

    <div class="desktop-grid-2">
      <div class="col" style="gap:14px;">
        <div class="card">
          <div class="row-between" style="margin-bottom:12px;">
            <h3 class="card-title">${formatMonthLabel(monthKey)}</h3>
            <button type="button" class="subtle" data-nav="reports" style="color:var(--accent);font-weight:600;">Xem báo cáo →</button>
          </div>
          <div class="grid-2">
            <div style="background:var(--accent-dim);padding:12px;border-radius:12px;">
              <div class="subtle">Tổng thu</div>
              <div class="money text-green" style="font-size:17px;font-weight:800;margin-top:2px;">
                ${formatMoney(summary.income, { hidden: privacyHidden })}
              </div>
            </div>
            <div style="background:var(--danger-dim);padding:12px;border-radius:12px;">
              <div class="subtle">Tổng chi</div>
              <div class="money text-red" style="font-size:17px;font-weight:800;margin-top:2px;">
                ${formatMoney(summary.expense, { hidden: privacyHidden })}
              </div>
            </div>
          </div>
          <div class="row-between" style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border-subtle);">
            <span class="subtle">Còn lại trong tháng</span>
            <strong class="money ${summary.net >= 0 ? 'text-green' : 'text-red'}">${formatMoney(summary.net, { hidden: privacyHidden, sign: true })}</strong>
          </div>

          ${budgetInfo ? `
            <div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border-subtle);">
              <div class="row-between" style="margin-bottom:6px;">
                <span class="subtle">Ngân sách tháng</span>
                <span class="subtle ${budgetInfo.state === 'exceeded' ? 'text-red' : budgetInfo.state === 'warning' ? 'text-amber' : ''}">
                  ${Math.round(budgetInfo.percent)}% (${formatMoney(budgetInfo.limit, { hidden: privacyHidden })})
                </span>
              </div>
              <div class="progress-track">
                <div class="progress-fill ${budgetInfo.state}" style="width:${Math.min(100, budgetInfo.percent)}%;"></div>
              </div>
            </div>
          ` : `
            <div class="row-between" style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border-subtle);">
              <span class="subtle">Chưa đặt ngân sách tháng này</span>
              <button type="button" class="btn btn-secondary btn-sm" data-nav="budgets">Đặt ngay</button>
            </div>
          `}
        </div>

        <div class="card">
          <div class="row-between" style="margin-bottom:10px;">
            <h3 class="card-title">Sổ nợ (Cho vay / Đi vay)</h3>
            <button type="button" class="subtle" data-nav="debts" style="color:var(--debt);font-weight:600;">Chi tiết →</button>
          </div>
          <div class="grid-2">
            <div>
              <div class="subtle">Đang cho vay</div>
              <div class="money text-green" style="font-size:15.5px;font-weight:750;">${formatMoney(debtSummary.totalLendRemaining, { hidden: privacyHidden })}</div>
            </div>
            <div>
              <div class="subtle">Đang đi vay</div>
              <div class="money text-debt" style="font-size:15.5px;font-weight:750;">${formatMoney(debtSummary.totalBorrowRemaining, { hidden: privacyHidden })}</div>
            </div>
          </div>
          ${debtSummary.overdueCount > 0 ? `
            <div class="badge badge-err" style="margin-top:10px;">${debtSummary.overdueCount} khoản nợ đã quá hạn</div>
          ` : ''}
        </div>
      </div>

      <div class="card">
        <div class="row-between" style="margin-bottom:8px;">
          <h3 class="card-title">Giao dịch gần đây</h3>
          <button type="button" class="subtle" data-nav="transactions" style="color:var(--accent);font-weight:600;">Tất cả →</button>
        </div>
        ${recent.length === 0 ? `
          <div class="empty-state">
            Chưa có giao dịch nào.<br/>Bấm nút <strong>+</strong> để thêm chi tiêu đầu tiên!
          </div>
        ` : `
          <div class="list-group">
            ${recent.map((tx) => renderTxMiniRow(tx, catMap, walletMap, privacyHidden)).join('')}
          </div>
        `}
      </div>
    </div>
  `;

  container.querySelector('[data-action="toggle-privacy"]').addEventListener('click', () => {
    onNavigate('__toggle_privacy__');
  });

  container.querySelector('[data-action="toggle-wallets"]').addEventListener('click', () => {
    const next = localStorage.getItem('expense_wallets_hidden') === '1' ? '0' : '1';
    localStorage.setItem('expense_wallets_hidden', next);
    renderDashboard(container, state, { onNavigate });
  });

  container.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', () => onNavigate(el.dataset.nav));
  });

  container.querySelectorAll('[data-wallet-id]').forEach((el) => {
    el.addEventListener('click', () => onNavigate('transactions', { walletId: el.dataset.walletId }));
  });

  container.querySelectorAll('[data-tx-id]').forEach((el) => {
    el.addEventListener('click', () => {
      const tx = transactions.find((t) => t.id === el.dataset.txId);
      if (tx && !tx.debt_id) openTransactionModal({ tx });
      else if (tx?.debt_id) onNavigate('debts');
    });
  });
}

export function renderTxMiniRow(tx, catMap, walletMap, hidden) {
  const wallet = walletMap.get(tx.wallet_id);
  const toWallet = tx.to_wallet_id ? walletMap.get(tx.to_wallet_id) : null;
  const cat = catMap.get(tx.category_id);

  let icon = cat?.icon || '🧾';
  let color = cat?.color || '#64748B';
  let title = cat?.name || 'Giao dịch';
  let amtClass = 'text-red';
  let amtPrefix = '-';

  if (tx.type === 'income') {
    amtClass = 'text-green';
    amtPrefix = '+';
  } else if (tx.type === 'transfer') {
    icon = '⇄';
    color = '#38BDF8';
    title = `Chuyển tới ${toWallet?.name || 'ví'}`;
    amtClass = 'text-blue';
    amtPrefix = '';
  } else if (tx.type === 'debt_lend') {
    icon = '↗';
    color = '#A78BFA';
    title = tx.note || 'Cho vay';
    amtClass = 'text-debt';
    amtPrefix = '-';
  } else if (tx.type === 'debt_borrow') {
    icon = '↙';
    color = '#A78BFA';
    title = tx.note || 'Đi vay';
    amtClass = 'text-debt';
    amtPrefix = '+';
  } else if (tx.type === 'debt_collect') {
    icon = '↩';
    color = '#22C55E';
    title = tx.note || 'Thu nợ';
    amtClass = 'text-green';
    amtPrefix = '+';
  } else if (tx.type === 'debt_repay') {
    icon = '↪';
    color = '#F59E0B';
    title = tx.note || 'Trả nợ';
    amtClass = 'text-amber';
    amtPrefix = '-';
  }

  const subParts = [wallet?.name || 'Ví', formatShortDate(tx.occurred_at)];
  if (tx.note && !tx.type.startsWith('debt_')) subParts.unshift(tx.note);

  return `
    <button type="button" class="tx-row" data-tx-id="${escapeHtml(tx.id)}">
      <span class="tx-icon" style="background:${escapeHtml(color)}22;color:${escapeHtml(color)};">${escapeHtml(icon)}</span>
      <span class="tx-meta col" style="gap:2px;">
        <span class="tx-title truncate">${escapeHtml(title)}</span>
        <span class="tx-sub truncate">${escapeHtml(subParts.join(' · '))}</span>
      </span>
      <span class="tx-amount money ${amtClass}">${hidden ? '••••••' : `${amtPrefix}${formatMoney(tx.amount)}`}</span>
    </button>
  `;
}
