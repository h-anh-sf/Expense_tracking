import { debtsRepo, transactionsRepo } from '../../db/repos.js';
import {
  dateInputToIso,
  escapeHtml,
  evaluateSimpleExpression,
  formatMoney,
  toDateInputValue,
} from '../../utils/format.js';
import { ICONS } from '../icons.js';
import { store } from '../store.js';
import { showToast } from '../toast.js';

export function openTransactionModal({ mode = 'expense', tx = null } = {}) {
  const { wallets, categories } = store.state;
  const activeWallets = wallets.filter((w) => !w.is_archived);
  if (activeWallets.length === 0) {
    showToast('Vui lòng tạo ít nhất 1 ví trước');
    return;
  }

  const isEdit = Boolean(tx);
  const initialType = isEdit ? (tx.type.startsWith('debt_') ? 'expense' : tx.type) : mode;

  let state = {
    type: initialType, // expense | income | transfer | debt
    debtType: 'lend',
    expr: isEdit ? String(tx.amount) : '',
    walletId: tx?.wallet_id || activeWallets[0].id,
    toWalletId: tx?.to_wallet_id || (activeWallets[1]?.id || activeWallets[0].id),
    categoryId: tx?.category_id || '',
    date: toDateInputValue(tx?.occurred_at || new Date().toISOString()),
    note: tx?.note || '',
    personName: '',
    phone: '',
    dueDate: '',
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

  const render = () => {
    const currentAmount = evaluateSimpleExpression(state.expr);
    const filteredCats = categories.filter((c) => c.type === state.type);
    if ((state.type === 'expense' || state.type === 'income') && !filteredCats.some((c) => c.id === state.categoryId)) {
      state.categoryId = filteredCats[0]?.id || '';
    }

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
        <div class="tabs">
          <button type="button" class="tab-btn ${state.type === 'expense' ? 'active expense' : ''}" data-type="expense">Chi tiêu</button>
          <button type="button" class="tab-btn ${state.type === 'income' ? 'active income' : ''}" data-type="income">Thu nhập</button>
          <button type="button" class="tab-btn ${state.type === 'transfer' ? 'active transfer' : ''}" data-type="transfer">Chuyển ví</button>
          <button type="button" class="tab-btn ${state.type === 'debt' ? 'active debt' : ''}" data-type="debt">Sổ nợ</button>
        </div>
        ` : ''}

        <div class="card" style="padding:12px 14px;background:var(--surface-2);">
          <div class="row-between">
            <span class="subtle">Số tiền ${state.expr && /[+\-]/.test(state.expr) ? `(${escapeHtml(state.expr)})` : ''}</span>
            <span class="subtle">VND</span>
          </div>
          <div class="money" style="font-size:28px;font-weight:800;margin-top:2px;color:${state.type === 'income' ? 'var(--accent)' : state.type === 'expense' ? 'var(--danger)' : state.type === 'transfer' ? 'var(--info)' : 'var(--debt)'};">
            ${formatMoney(currentAmount)}
          </div>
        </div>

        ${state.type === 'debt' ? `
          <div class="tabs">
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
            <label>Danh mục</label>
            <div class="cat-grid">
              ${filteredCats.map((c) => `
                <button type="button" class="cat-chip ${c.id === state.categoryId ? 'selected' : ''}" data-cat="${escapeHtml(c.id)}">
                  <span class="cat-chip-icon" style="background:${escapeHtml(c.color)}22;color:${escapeHtml(c.color)};">${escapeHtml(c.icon)}</span>
                  <span class="truncate" style="max-width:100%;">${escapeHtml(c.name)}</span>
                </button>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <div class="field">
          <label>Ghi chú</label>
          <input class="input" type="text" data-field="note" placeholder="Thêm ghi chú (được mã hóa E2EE khi sync)" value="${escapeHtml(state.note)}" />
        </div>

        <div class="keypad">
          <button type="button" class="key-btn" data-key="7">7</button>
          <button type="button" class="key-btn" data-key="8">8</button>
          <button type="button" class="key-btn" data-key="9">9</button>
          <button type="button" class="key-btn op" data-key="back" aria-label="Xóa lùi">${ICONS.backspace}</button>

          <button type="button" class="key-btn" data-key="4">4</button>
          <button type="button" class="key-btn" data-key="5">5</button>
          <button type="button" class="key-btn" data-key="6">6</button>
          <button type="button" class="key-btn op" data-key="+">+</button>

          <button type="button" class="key-btn" data-key="1">1</button>
          <button type="button" class="key-btn" data-key="2">2</button>
          <button type="button" class="key-btn" data-key="3">3</button>
          <button type="button" class="key-btn op" data-key="-">-</button>

          <button type="button" class="key-btn" data-key="000">000</button>
          <button type="button" class="key-btn" data-key="0">0</button>
          <button type="button" class="key-btn op" data-key="C">C</button>
          <button type="button" class="key-btn done" data-action="save">${isEdit ? 'Cập nhật' : 'Lưu'}</button>
        </div>

        ${isEdit && !tx.debt_id ? `
          <button type="button" class="btn btn-danger" data-action="delete">Xóa giao dịch này</button>
        ` : ''}
      </div>
    `;

    backdrop.querySelector('[data-action="close"]').addEventListener('click', close);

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

    backdrop.querySelectorAll('[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.categoryId = btn.dataset.cat;
        render();
      });
    });

    backdrop.querySelectorAll('[data-field]').forEach((el) => {
      el.addEventListener('input', () => {
        state[el.dataset.field] = el.value;
      });
      el.addEventListener('change', () => {
        state[el.dataset.field] = el.value;
      });
    });

    backdrop.querySelectorAll('[data-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.key;
        if (key === 'C') state.expr = '';
        else if (key === 'back') state.expr = state.expr.slice(0, -1);
        else if (key === '+' || key === '-') {
          if (!state.expr) return;
          if (/[+\-]$/.test(state.expr)) {
            state.expr = state.expr.slice(0, -1) + key;
          } else {
            state.expr += key;
          }
        } else {
          if (state.expr.length >= 24) return;
          state.expr += key;
        }
        render();
      });
    });

    backdrop.querySelector('[data-action="save"]').addEventListener('click', async () => {
      const amount = evaluateSimpleExpression(state.expr);
      if (amount <= 0) {
        showToast('Số tiền phải lớn hơn 0');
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
          await transactionsRepo.save({ ...snapshot, deleted_at: '' });
          await store.reloadData();
        },
      });
    });
  };

  render();
  document.body.appendChild(backdrop);
}
