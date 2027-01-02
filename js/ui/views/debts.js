import { debtsRepo, transactionsRepo } from '../../db/repos.js';
import { computeDebtStatus, computeDebtSummary } from '../../domain/calculations.js';
import {
  dateInputToIso,
  escapeHtml,
  formatMoney,
  formatShortDate,
  toDateInputValue,
} from '../../utils/format.js';
import { ICONS } from '../icons.js';
import { openTransactionModal } from '../modals/transactionModal.js';
import { store } from '../store.js';
import { showToast } from '../toast.js';

export function renderDebts(container, state) {
  const { debts, wallets, transactions, debtFilter, privacyHidden } = state;
  const walletMap = new Map(wallets.map((w) => [w.id, w]));
  const summary = computeDebtSummary(debts, transactions);

  const filtered = debts
    .filter((d) => d.type === debtFilter.tab)
    .filter((d) => !debtFilter.walletId || d.wallet_id === debtFilter.walletId)
    .map((d) => ({ debt: d, st: computeDebtStatus(d, transactions) }))
    .filter(({ st }) => {
      if (debtFilter.status === 'active') return st.remaining > 0;
      if (debtFilter.status === 'settled') return st.remaining === 0;
      if (debtFilter.status === 'overdue') return st.isOverdue;
      return true;
    });

  container.innerHTML = `
    <div class="grid-2">
      <div class="card">
        <div class="subtle">Đang cho vay (phải thu)</div>
        <div class="money text-green" style="font-size:20px;font-weight:800;margin-top:4px;">
          ${formatMoney(summary.totalLendRemaining, { hidden: privacyHidden })}
        </div>
      </div>
      <div class="card">
        <div class="subtle">Đang đi vay (phải trả)</div>
        <div class="money text-debt" style="font-size:20px;font-weight:800;margin-top:4px;">
          ${formatMoney(summary.totalBorrowRemaining, { hidden: privacyHidden })}
        </div>
      </div>
    </div>

    <div class="row-between">
      <div class="tabs" style="flex:1;max-width:280px;">
        <button type="button" class="tab-btn ${debtFilter.tab === 'lend' ? 'active income' : ''}" data-debt-tab="lend">Cho vay</button>
        <button type="button" class="tab-btn ${debtFilter.tab === 'borrow' ? 'active debt' : ''}" data-debt-tab="borrow">Đi vay</button>
      </div>
      <button type="button" class="btn btn-primary btn-sm" data-action="new-debt">+ Thêm nợ</button>
    </div>

    <div class="grid-2">
      <select class="select" data-debt-filter="walletId">
        <option value="">Tất cả ví</option>
        ${wallets.map((w) => `<option value="${escapeHtml(w.id)}" ${w.id === debtFilter.walletId ? 'selected' : ''}>${escapeHtml(w.icon)} ${escapeHtml(w.name)}</option>`).join('')}
      </select>
      <select class="select" data-debt-filter="status">
        <option value="active" ${debtFilter.status === 'active' ? 'selected' : ''}>Đang mở</option>
        <option value="overdue" ${debtFilter.status === 'overdue' ? 'selected' : ''}>Quá hạn</option>
        <option value="settled" ${debtFilter.status === 'settled' ? 'selected' : ''}>Đã tất toán</option>
        <option value="all" ${debtFilter.status === 'all' ? 'selected' : ''}>Tất cả</option>
      </select>
    </div>

    ${filtered.length === 0 ? `
      <div class="card empty-state">Chưa có khoản nợ nào khớp bộ lọc.</div>
    ` : `
      <div class="col" style="gap:10px;">
        ${filtered.map(({ debt, st }) => {
          const wallet = walletMap.get(debt.wallet_id);
          const badgeClass = st.status === 'settled' ? 'badge-ok' : st.isOverdue ? 'badge-err' : 'badge-debt';
          const badgeText = st.status === 'settled' ? 'Đã tất toán' : st.isOverdue ? 'Quá hạn' : st.status === 'partial' ? 'Trả 1 phần' : 'Đang mở';
          return `
            <div class="card" style="cursor:pointer;" data-open-debt="${escapeHtml(debt.id)}">
              <div class="row-between" style="margin-bottom:8px;">
                <div class="col" style="gap:2px;min-width:0;">
                  <strong style="font-size:15.5px;" class="truncate">${escapeHtml(debt.person_name)}</strong>
                  <span class="subtle">${escapeHtml(wallet?.icon || '💵')} ${escapeHtml(wallet?.name || 'Ví')} · ${formatShortDate(debt.started_at)}${debt.due_date ? ` · Hạn ${formatShortDate(debt.due_date)}` : ''}</span>
                </div>
                <span class="badge ${badgeClass}">${badgeText}</span>
              </div>
              <div class="row-between" style="margin-bottom:6px;font-size:13px;">
                <span class="subtle">Còn lại: <strong class="money ${st.remaining > 0 ? 'text-amber' : 'text-green'}">${formatMoney(st.remaining, { hidden: privacyHidden })}</strong></span>
                <span class="subtle">Gốc: ${formatMoney(st.principal, { hidden: privacyHidden })}</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill ${st.status === 'settled' ? '' : 'debt'}" style="width:${st.progress}%;"></div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `}
  `;

  container.querySelector('[data-action="new-debt"]').addEventListener('click', () => {
    openTransactionModal({ mode: 'debt' });
  });

  container.querySelectorAll('[data-debt-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.patch({ debtFilter: { ...store.state.debtFilter, tab: btn.dataset.debtTab } });
    });
  });

  container.querySelectorAll('[data-debt-filter]').forEach((el) => {
    el.addEventListener('change', () => {
      store.patch({ debtFilter: { ...store.state.debtFilter, [el.dataset.debtFilter]: el.value } });
    });
  });

  container.querySelectorAll('[data-open-debt]').forEach((card) => {
    card.addEventListener('click', () => {
      const debt = debts.find((d) => d.id === card.dataset.openDebt);
      if (debt) openDebtDetailModal(debt);
    });
  });
}

function openDebtDetailModal(debt) {
  const { wallets, transactions, privacyHidden } = store.state;
  const activeWallets = wallets.filter((w) => !w.is_archived);
  const walletMap = new Map(wallets.map((w) => [w.id, w]));
  const st = computeDebtStatus(debt, transactions);

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  const close = () => backdrop.remove();
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  const payTitle = debt.type === 'lend' ? 'Ghi nhận thu nợ' : 'Ghi nhận trả nợ';

  backdrop.innerHTML = `
    <div class="modal-sheet">
      <div class="modal-header">
        <h3>${debt.type === 'lend' ? 'Cho vay' : 'Đi vay'}: ${escapeHtml(debt.person_name)}</h3>
        <button type="button" class="icon-btn" data-action="close">${ICONS.close}</button>
      </div>

      <div class="card" style="background:var(--surface-2);padding:12px 14px;">
        <div class="row-between">
          <span class="subtle">Ví gốc: ${escapeHtml(walletMap.get(debt.wallet_id)?.name || 'Ví')}</span>
          <span class="subtle">Ngày: ${formatShortDate(debt.started_at)}</span>
        </div>
        ${debt.phone ? `<div class="subtle" style="margin-top:4px;">SĐT: ${escapeHtml(debt.phone)}</div>` : ''}
        ${debt.note ? `<div class="subtle" style="margin-top:4px;">Ghi chú: ${escapeHtml(debt.note)}</div>` : ''}
        <div class="grid-2" style="margin-top:10px;">
          <div>
            <div class="subtle">Số tiền gốc</div>
            <strong class="money">${formatMoney(st.principal, { hidden: privacyHidden })}</strong>
          </div>
          <div>
            <div class="subtle">Còn lại</div>
            <strong class="money ${st.remaining > 0 ? 'text-amber' : 'text-green'}">${formatMoney(st.remaining, { hidden: privacyHidden })}</strong>
          </div>
        </div>
      </div>

      ${st.remaining > 0 ? `
        <div class="card" style="padding:12px;">
          <strong style="font-size:14px;">${payTitle}</strong>
          <div class="grid-2" style="margin-top:10px;">
            <div class="field">
              <label>Số tiền (VND)</label>
              <input class="input money" type="number" data-field="amount" value="${st.remaining}" />
            </div>
            <div class="field">
              <label>${debt.type === 'lend' ? 'Nhận vào ví' : 'Trả từ ví'}</label>
              <select class="select" data-field="walletId">
                ${activeWallets.map((w) => `<option value="${escapeHtml(w.id)}" ${w.id === debt.wallet_id ? 'selected' : ''}>${escapeHtml(w.icon)} ${escapeHtml(w.name)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="grid-2" style="margin-top:10px;">
            <div class="field">
              <label>Ngày</label>
              <input class="input" type="date" data-field="date" value="${toDateInputValue()}" />
            </div>
            <div class="field">
              <label>Ghi chú</label>
              <input class="input" type="text" data-field="note" placeholder="Trả đợt..." />
            </div>
          </div>
          <button type="button" class="btn btn-primary" style="width:100%;margin-top:12px;" data-action="pay">${payTitle}</button>
        </div>
      ` : `<div class="badge badge-ok" style="align-self:flex-start;">Khoản nợ này đã được tất toán</div>`}

      <div>
        <strong style="font-size:13.5px;">Lịch sử thu / trả (${st.payments.length})</strong>
        ${st.payments.length === 0 ? `<div class="subtle" style="padding:8px 0;">Chưa có lần trả nào.</div>` : `
          <div class="list-group" style="margin-top:6px;">
            ${st.payments.map((p) => `
              <div class="row-between" style="padding:8px 2px;border-bottom:1px solid var(--border-subtle);font-size:13.5px;">
                <div class="col" style="gap:1px;min-width:0;">
                  <span class="truncate">${escapeHtml(p.note || payTitle)}</span>
                  <span class="subtle">${escapeHtml(walletMap.get(p.wallet_id)?.name || 'Ví')} · ${formatShortDate(p.occurred_at)}</span>
                </div>
                <div class="row" style="gap:6px;flex-shrink:0;">
                  <strong class="money text-green">${formatMoney(p.amount, { hidden: privacyHidden })}</strong>
                  <button type="button" class="btn btn-secondary btn-sm" style="height:28px;padding:0 8px;font-size:12px;" data-edit-pay="${escapeHtml(p.id)}">Sửa</button>
                  <button type="button" class="btn btn-danger btn-sm" style="height:28px;padding:0 8px;font-size:12px;" data-del-pay="${escapeHtml(p.id)}">Xóa</button>
                </div>
              </div>
            `).join('')}
          </div>
        `}
      </div>

      <button type="button" class="btn btn-danger" data-action="delete-debt">Xóa khoản nợ & giao dịch liên quan</button>
    </div>
  `;

  backdrop.querySelector('[data-action="close"]').addEventListener('click', close);

  backdrop.querySelector('[data-action="pay"]')?.addEventListener('click', async () => {
    const amount = Math.round(Number(backdrop.querySelector('[data-field="amount"]').value) || 0);
    const walletId = backdrop.querySelector('[data-field="walletId"]').value;
    const date = backdrop.querySelector('[data-field="date"]').value;
    const note = backdrop.querySelector('[data-field="note"]').value;

    if (amount <= 0) {
      showToast('Số tiền phải lớn hơn 0');
      return;
    }
    if (amount > st.remaining) {
      showToast('Số tiền lớn hơn dư nợ còn lại');
      return;
    }

    await debtsRepo.recordPayment({
      debt,
      walletId,
      amount,
      note,
      occurredAt: dateInputToIso(date),
    });
    await store.reloadData();
    showToast('Đã ghi nhận thanh toán & cập nhật ví');
    close();
  });

  backdrop.querySelectorAll('[data-edit-pay]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const payment = st.payments.find((p) => p.id === btn.dataset.editPay);
      if (!payment) return;
      const maxAllowed = st.remaining + Math.round(Number(payment.amount) || 0);
      openEditPaymentModal(debt, payment, maxAllowed, () => {
        close();
        openDebtDetailModal(debt);
      });
    });
  });

  backdrop.querySelectorAll('[data-del-pay]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Xóa đợt thu / trả nợ này? (Số dư ví và dư nợ còn lại sẽ tự cập nhật)')) return;
      await transactionsRepo.remove(btn.dataset.delPay);
      await store.reloadData();
      showToast('Đã xóa đợt thanh toán');
      close();
      openDebtDetailModal(debt);
    });
  });

  backdrop.querySelector('[data-action="delete-debt"]').addEventListener('click', async () => {
    if (!confirm('Xóa khoản nợ này và toàn bộ giao dịch thu/trả liên quan?')) return;
    await debtsRepo.removeWithTransactions(debt.id);
    await store.reloadData();
    showToast('Đã xóa khoản nợ');
    close();
  });

  document.body.appendChild(backdrop);
}

function openEditPaymentModal(debt, payment, maxAllowed, onSaved) {
  const { wallets } = store.state;
  const activeWallets = wallets.filter((w) => !w.is_archived || w.id === payment.wallet_id);

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.style.zIndex = '75';
  const close = () => backdrop.remove();
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  backdrop.innerHTML = `
    <div class="modal-sheet">
      <div class="modal-header">
        <h3>Sửa đợt ${debt.type === 'lend' ? 'thu nợ' : 'trả nợ'}</h3>
        <button type="button" class="icon-btn" data-action="close">${ICONS.close}</button>
      </div>
      <div class="grid-2">
        <div class="field">
          <label>Số tiền (VND)</label>
          <input class="input money" type="number" data-field="amount" value="${payment.amount}" />
        </div>
        <div class="field">
          <label>${debt.type === 'lend' ? 'Nhận vào ví' : 'Trả từ ví'}</label>
          <select class="select" data-field="walletId">
            ${activeWallets.map((w) => `<option value="${escapeHtml(w.id)}" ${w.id === payment.wallet_id ? 'selected' : ''}>${escapeHtml(w.icon)} ${escapeHtml(w.name)}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="grid-2">
        <div class="field">
          <label>Ngày</label>
          <input class="input" type="date" data-field="date" value="${toDateInputValue(payment.occurred_at)}" />
        </div>
        <div class="field">
          <label>Ghi chú</label>
          <input class="input" type="text" data-field="note" value="${escapeHtml(payment.note || '')}" />
        </div>
      </div>
      <button type="button" class="btn btn-primary" style="width:100%;flex-shrink:0;" data-action="save">Lưu thay đổi</button>
    </div>
  `;

  backdrop.querySelector('[data-action="close"]').addEventListener('click', close);
  backdrop.querySelector('[data-action="save"]').addEventListener('click', async () => {
    const amount = Math.round(Number(backdrop.querySelector('[data-field="amount"]').value) || 0);
    const walletId = backdrop.querySelector('[data-field="walletId"]').value;
    const date = backdrop.querySelector('[data-field="date"]').value;
    const note = backdrop.querySelector('[data-field="note"]').value.trim();

    if (amount <= 0) {
      showToast('Số tiền phải lớn hơn 0');
      return;
    }
    if (amount > maxAllowed) {
      showToast(`Số tiền vượt quá dư nợ tối đa (${formatMoney(maxAllowed)})`);
      return;
    }

    await transactionsRepo.save({
      ...payment,
      wallet_id: walletId,
      amount,
      note,
      occurred_at: dateInputToIso(date),
    });
    await store.reloadData();
    showToast('Đã cập nhật đợt thanh toán');
    close();
    if (typeof onSaved === 'function') onSaved();
  });

  document.body.appendChild(backdrop);
}
