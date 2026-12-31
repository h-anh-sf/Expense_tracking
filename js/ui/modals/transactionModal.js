import { debtsRepo, transactionsRepo } from '../../db/repos.js';
import {
  dateInputToIso,
  escapeHtml,
  evaluateSimpleExpression,
  formatAmountInput,
  formatMoney,
  toDateInputValue,
} from '../../utils/format.js';
import { ICONS } from '../icons.js';
import { store } from '../store.js';
import { showToast } from '../toast.js';
import { openCategoryPickerModal } from '../views/categories.js';
import { getPrimaryWalletId } from '../views/wallets.js';

export function openTransactionModal({ mode = 'expense', tx = null } = {}) {
  const { wallets, categories } = store.state;
  const activeWallets = wallets.filter((w) => !w.is_archived);
  if (activeWallets.length === 0) {
    showToast('Vui lòng tạo ít nhất 1 ví trước');
    return;
  }

  const isEdit = Boolean(tx);
  const initialType = isEdit ? (tx.type.startsWith('debt_') ? 'expense' : tx.type) : mode;
  const primaryWalletId = getPrimaryWalletId();
  const hasPrimary = primaryWalletId && activeWallets.some((w) => w.id === primaryWalletId);
  const preferredWalletId = (!isEdit && store.state.route === 'transactions' && store.state.txFilter?.walletId && activeWallets.some((w) => w.id === store.state.txFilter.walletId))
    ? store.state.txFilter.walletId
    : hasPrimary
      ? primaryWalletId
      : activeWallets[0].id;

  const state = {
    type: initialType, // expense | income | transfer | debt
    debtType: 'lend',
    expr: isEdit ? formatAmountInput(String(tx.amount)) : '',
    walletId: tx?.wallet_id || preferredWalletId,
    toWalletId: tx?.to_wallet_id || (activeWallets.find((w) => w.id !== preferredWalletId)?.id || activeWallets[0].id),
    categoryId: tx?.category_id || '',
    date: toDateInputValue(tx?.occurred_at || new Date().toISOString()),
    note: tx?.note || '',
    personName: '',
    phone: '',
    dueDate: '',
    splitEnabled: false,
    myShareExpr: '',
    splitPerson: '',
    splitDueDate: '',
  };

  if (!state.categoryId && (state.type === 'expense' || state.type === 'income')) {
    const firstCat = categories.find((c) => c.type === state.type);
    if (firstCat) state.categoryId = firstCat.id;
  }

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';

  const close = () => backdrop.remove();
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  const amountColor = () => {
    if (state.type === 'income') return 'var(--accent)';
    if (state.type === 'expense') return 'var(--danger)';
    if (state.type === 'transfer') return 'var(--info)';
    return 'var(--debt)';
  };

  const render = () => {
    const currentAmount = evaluateSimpleExpression(state.expr);
    const filteredCats = store.state.categories.filter((c) => c.type === state.type);
    if ((state.type === 'expense' || state.type === 'income') && !filteredCats.some((c) => c.id === state.categoryId)) {
      state.categoryId = filteredCats[0]?.id || '';
    }
    const selectedCat = filteredCats.find((c) => c.id === state.categoryId) || null;
    const parentCat = selectedCat?.parent_id
      ? store.state.categories.find((c) => c.id === selectedCat.parent_id)
      : null;

    const walletOptions = (selectedId) => activeWallets
      .map((w) => `<option value="${escapeHtml(w.id)}" ${w.id === selectedId ? 'selected' : ''}>${escapeHtml(w.icon)} ${escapeHtml(w.name)}</option>`)
      .join('');

    const titleText = isEdit
      ? 'Sửa giao dịch'
      : state.type === 'debt'
        ? 'Thêm khoản nợ'
        : 'Thêm giao dịch';

    backdrop.innerHTML = `
      <div class="modal-sheet" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>${titleText}</h3>
          <button type="button" class="icon-btn" data-action="close" aria-label="Đóng">${ICONS.close}</button>
        </div>

        ${!isEdit ? `
        <div class="tabs" style="flex-shrink:0;">
          <button type="button" class="tab-btn ${state.type === 'expense' ? 'active expense' : ''}" data-type="expense">Chi tiêu</button>
          <button type="button" class="tab-btn ${state.type === 'income' ? 'active income' : ''}" data-type="income">Thu nhập</button>
          <button type="button" class="tab-btn ${state.type === 'transfer' ? 'active transfer' : ''}" data-type="transfer">Chuyển ví</button>
          <button type="button" class="tab-btn ${state.type === 'debt' ? 'active debt' : ''}" data-type="debt">Sổ nợ</button>
        </div>
        ` : ''}

        <div class="card" style="padding:12px 14px;background:var(--surface-2);flex-shrink:0;">
          <div class="row-between" style="margin-bottom:6px;">
            <label for="tx-amount-input" class="subtle">Số tiền (VND)</label>
            <span class="subtle money" id="tx-amount-preview" style="font-weight:700;color:${amountColor()};">${formatMoney(currentAmount)}</span>
          </div>
          <input
            id="tx-amount-input"
            class="input money"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            enterkeyhint="done"
            data-field="expr"
            placeholder="0 (VD: 1.000.000)"
            value="${escapeHtml(state.expr)}"
            style="font-size:26px;font-weight:800;padding:12px 14px;color:${amountColor()};background:var(--surface);"
          />
        </div>

        ${state.type === 'debt' ? `
          <div class="tabs" style="flex-shrink:0;">
            <button type="button" class="tab-btn ${state.debtType === 'lend' ? 'active income' : ''}" data-debt-type="lend">Cho vay (ra khỏi ví)</button>
            <button type="button" class="tab-btn ${state.debtType === 'borrow' ? 'active expense' : ''}" data-debt-type="borrow">Đi vay (vào ví)</button>
          </div>
          <div class="grid-2">
            <div class="field">
              <label>Tên người ${state.debtType === 'lend' ? 'vay' : 'cho vay'} *</label>
              <input class="input" type="text" data-field="personName" placeholder="VD: Minh, Anh Tuấn" value="${escapeHtml(state.personName)}" />
            </div>
            <div class="field">
              <label>Hạn trả (tùy chọn)</label>
              <input class="input" type="date" data-field="dueDate" value="${escapeHtml(state.dueDate)}" />
            </div>
          </div>
          <div class="field">
            <label>Số điện thoại (tùy chọn)</label>
            <input class="input" type="tel" data-field="phone" placeholder="09xx..." value="${escapeHtml(state.phone)}" />
          </div>
        ` : ''}

        <div class="grid-2">
          <div class="field">
            <label>${state.type === 'transfer' ? 'Từ ví' : 'Ví tiền'}</label>
            <select class="select" data-field="walletId">${walletOptions(state.walletId)}</select>
          </div>
          ${state.type === 'transfer' ? `
            <div class="field">
              <label>Đến ví</label>
              <select class="select" data-field="toWalletId">${walletOptions(state.toWalletId)}</select>
            </div>
          ` : `
            <div class="field">
              <label>Ngày</label>
              <input class="input" type="date" data-field="date" value="${escapeHtml(state.date)}" />
            </div>
          `}
        </div>

        ${state.type === 'transfer' ? `
          <div class="field">
            <label>Ngày</label>
            <input class="input" type="date" data-field="date" value="${escapeHtml(state.date)}" />
          </div>
        ` : ''}

        ${(state.type === 'expense' || state.type === 'income') ? `
          <div class="field">
            <label>Danh mục (nhóm)</label>
            <button type="button" class="cat-picker-trigger" data-action="pick-category">
              <div class="row" style="min-width:0;">
                <span class="tx-icon" style="background:${escapeHtml(selectedCat?.color || '#64748B')}22;color:${escapeHtml(selectedCat?.color || '#64748B')};">
                  ${escapeHtml(selectedCat?.icon || '🧾')}
                </span>
                <div class="col" style="gap:1px;min-width:0;">
                  <strong class="truncate">${escapeHtml(selectedCat?.name || 'Chọn nhóm')}</strong>
                  ${parentCat ? `<span class="subtle truncate">Thuộc: ${escapeHtml(parentCat.name)}</span>` : `<span class="subtle">Bấm để đổi hoặc thêm nhóm mới</span>`}
                </div>
              </div>
              <span class="muted" style="flex-shrink:0;">${ICONS.chevronRight}</span>
            </button>
          </div>
        ` : ''}

        <div class="field">
          <label>Ghi chú</label>
          <input class="input" type="text" data-field="note" placeholder="Thêm ghi chú (được mã hóa E2EE khi sync)" value="${escapeHtml(state.note)}" />
        </div>

        ${!isEdit && state.type === 'expense' ? `
          <div class="card" style="padding:12px;background:var(--surface-2);flex-shrink:0;">
            <label class="row" style="cursor:pointer;justify-content:space-between;">
              <span style="font-size:13.5px;font-weight:650;">Chia tiền / Trả hộ bạn bè</span>
              <input type="checkbox" data-action="toggle-split" ${state.splitEnabled ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--debt);" />
            </label>
            ${state.splitEnabled ? `
              <div class="col" style="gap:10px;margin-top:10px;">
                <div class="field">
                  <label>Phần của bạn (VND)</label>
                  <input id="tx-my-share-input" class="input money" type="text" inputmode="numeric" placeholder="VD: 250.000" value="${escapeHtml(state.myShareExpr)}" />
                </div>
                <div class="row-between subtle">
                  <span>Phần trả hộ (tự tạo Cho vay):</span>
                  <strong class="money text-debt" id="tx-split-preview">${formatMoney(Math.max(0, currentAmount - evaluateSimpleExpression(state.myShareExpr)))}</strong>
                </div>
                <div class="grid-2">
                  <div class="field">
                    <label>Người / nhóm trả hộ *</label>
                    <input class="input" type="text" data-field="splitPerson" placeholder="VD: Nhóm ăn tối" value="${escapeHtml(state.splitPerson)}" />
                  </div>
                  <div class="field">
                    <label>Hạn trả (tùy chọn)</label>
                    <input class="input" type="date" data-field="splitDueDate" value="${escapeHtml(state.splitDueDate)}" />
                  </div>
                </div>
              </div>
            ` : ''}
          </div>
        ` : ''}

        <button type="button" class="btn btn-primary btn-save-tx" style="width:100%;height:54px;min-height:54px;flex-shrink:0;font-size:16px;" data-action="save">
          ${isEdit ? 'Cập nhật giao dịch' : 'Lưu giao dịch'}
        </button>

        ${isEdit && !tx.debt_id ? `
          <button type="button" class="btn btn-danger" style="width:100%;min-height:48px;flex-shrink:0;" data-action="delete">Xóa giao dịch này</button>
        ` : ''}
      </div>
    `;

    backdrop.querySelector('[data-action="close"]').addEventListener('click', close);

    const amountInput = backdrop.querySelector('#tx-amount-input');
    const amountPreview = backdrop.querySelector('#tx-amount-preview');
    const splitPreviewEl = backdrop.querySelector('#tx-split-preview');
    const updateSplitPreview = () => {
      if (!splitPreviewEl) return;
      const total = evaluateSimpleExpression(state.expr);
      const mine = evaluateSimpleExpression(state.myShareExpr);
      splitPreviewEl.textContent = formatMoney(Math.max(0, total - mine));
    };

    amountInput.addEventListener('input', () => {
      const formatted = formatAmountInput(amountInput.value);
      state.expr = formatted;
      if (amountInput.value !== formatted) {
        amountInput.value = formatted;
      }
      amountPreview.textContent = formatMoney(evaluateSimpleExpression(state.expr));
      updateSplitPreview();
    });

    const toggleSplitEl = backdrop.querySelector('[data-action="toggle-split"]');
    toggleSplitEl?.addEventListener('change', () => {
      state.splitEnabled = toggleSplitEl.checked;
      render();
    });

    const myShareInput = backdrop.querySelector('#tx-my-share-input');
    myShareInput?.addEventListener('input', () => {
      const formatted = formatAmountInput(myShareInput.value);
      state.myShareExpr = formatted;
      if (myShareInput.value !== formatted) {
        myShareInput.value = formatted;
      }
      updateSplitPreview();
    });

    backdrop.querySelectorAll('[data-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.type = btn.dataset.type;
        render();
      });
    });

    backdrop.querySelectorAll('[data-debt-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.debtType = btn.dataset.debtType;
        render();
      });
    });

    backdrop.querySelector('[data-action="pick-category"]')?.addEventListener('click', () => {
      openCategoryPickerModal({
        type: state.type,
        selectedId: state.categoryId,
        onSelect: (cat) => {
          state.categoryId = cat.id;
          render();
        },
      });
    });

    backdrop.querySelectorAll('[data-field]').forEach((el) => {
      if (el.id === 'tx-amount-input') return;
      el.addEventListener('input', () => {
        state[el.dataset.field] = el.value;
      });
      el.addEventListener('change', () => {
        state[el.dataset.field] = el.value;
      });
    });

    backdrop.querySelector('[data-action="save"]').addEventListener('click', async () => {
      const amount = evaluateSimpleExpression(state.expr);
      if (amount <= 0) {
        showToast('Số tiền phải lớn hơn 0');
        amountInput.focus();
        return;
      }

      if (state.type === 'transfer' && state.walletId === state.toWalletId) {
        showToast('Ví nguồn và ví đích phải khác nhau');
        return;
      }

      const occurredAt = dateInputToIso(state.date);

      if (state.type === 'debt') {
        if (!state.personName.trim()) {
          showToast('Vui lòng nhập tên người vay / cho vay');
          return;
        }
        await debtsRepo.createWithTransaction({
          type: state.debtType,
          person_name: state.personName.trim(),
          phone: state.phone.trim(),
          wallet_id: state.walletId,
          principal_amount: amount,
          note: state.note.trim(),
          started_at: occurredAt,
          due_date: state.dueDate,
        });
        await store.reloadData();
        showToast('Đã thêm khoản nợ & cập nhật số dư ví');
        close();
        return;
      }

      if (state.type === 'expense' && !isEdit && state.splitEnabled) {
        const myShare = evaluateSimpleExpression(state.myShareExpr);
        if (myShare >= amount) {
          showToast('Phần của bạn phải nhỏ hơn tổng hóa đơn để tạo khoản trả hộ');
          return;
        }
        const splitAmount = amount - myShare;
        const person = state.splitPerson.trim();
        if (!person) {
          showToast('Vui lòng nhập tên người / nhóm trả hộ');
          return;
        }
        if (myShare > 0) {
          await transactionsRepo.save({
            wallet_id: state.walletId,
            to_wallet_id: '',
            category_id: state.categoryId,
            type: 'expense',
            amount: myShare,
            note: state.note.trim() || `Phần của mình (${person})`,
            occurred_at: occurredAt,
          });
        }
        await debtsRepo.createWithTransaction({
          type: 'lend',
          person_name: person,
          phone: '',
          wallet_id: state.walletId,
          principal_amount: splitAmount,
          note: state.note.trim() || `Trả hộ: ${person}`,
          started_at: occurredAt,
          due_date: state.splitDueDate,
        });
        await store.reloadData();
        showToast(`Đã lưu chi tiêu ${formatMoney(myShare)} & cho vay ${formatMoney(splitAmount)}`);
        close();
        return;
      }

      await transactionsRepo.save({
        ...(isEdit ? tx : {}),
        wallet_id: state.walletId,
        to_wallet_id: state.type === 'transfer' ? state.toWalletId : '',
        category_id: (state.type === 'expense' || state.type === 'income') ? state.categoryId : '',
        type: state.type,
        amount,
        note: state.note.trim(),
        occurred_at: occurredAt,
      });

      await store.reloadData();
      showToast(isEdit ? 'Đã cập nhật giao dịch' : 'Đã lưu giao dịch');
      close();
    });

    const delBtn = backdrop.querySelector('[data-action="delete"]');
    delBtn?.addEventListener('click', async () => {
      const snapshot = { ...tx };
      await transactionsRepo.remove(tx.id);
      await store.reloadData();
      close();
      showToast('Đã xóa giao dịch', {
        actionLabel: 'Hoàn tác',
        duration: 4500,
        onAction: async () => {
          if (state.type === 'expense' && !isEdit && state.splitEnabled) {
        const myShare = evaluateSimpleExpression(state.myShareExpr);
        if (myShare >= amount) {
          showToast('Phần của bạn phải nhỏ hơn tổng hóa đơn để tạo khoản trả hộ');
          return;
        }
        const splitAmount = amount - myShare;
        const person = state.splitPerson.trim();
        if (!person) {
          showToast('Vui lòng nhập tên người / nhóm trả hộ');
          return;
        }
        if (myShare > 0) {
          await transactionsRepo.save({
            wallet_id: state.walletId,
            to_wallet_id: '',
            category_id: state.categoryId,
            type: 'expense',
            amount: myShare,
            note: state.note.trim() || `Phần của mình (${person})`,
            occurred_at: occurredAt,
          });
        }
        await debtsRepo.createWithTransaction({
          type: 'lend',
          person_name: person,
          phone: '',
          wallet_id: state.walletId,
          principal_amount: splitAmount,
          note: state.note.trim() || `Trả hộ: ${person}`,
          started_at: occurredAt,
          due_date: state.splitDueDate,
        });
        await store.reloadData();
        showToast(`Đã lưu chi tiêu ${formatMoney(myShare)} & cho vay ${formatMoney(splitAmount)}`);
        close();
        return;
      }

      await transactionsRepo.save({ ...snapshot, deleted_at: '' });
          await store.reloadData();
        },
      });
    });
  };

  render();
  document.body.appendChild(backdrop);
}
