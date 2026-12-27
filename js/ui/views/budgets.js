import { budgetsRepo } from '../../db/repos.js';
import { computeBudgetProgress } from '../../domain/calculations.js';
import { escapeHtml, formatMonthLabel, formatMoney, shiftMonthKey } from '../../utils/format.js';
import { ICONS } from '../icons.js';
import { store } from '../store.js';
import { showToast } from '../toast.js';

export function renderBudgets(container, state) {
  const { budgets, categories, wallets, transactions, monthKey, privacyHidden } = state;
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const walletMap = new Map(wallets.map((w) => [w.id, w]));

  const visible = budgets.filter((b) => b.month === 'ALL' || b.month === monthKey);

  container.innerHTML = `
    <div class="month-bar">
      <button type="button" class="icon-btn" data-month="-1">${ICONS.chevronLeft}</button>
      <strong>${formatMonthLabel(monthKey)}</strong>
      <button type="button" class="icon-btn" data-month="1">${ICONS.chevronRight}</button>
    </div>

    <div class="row-between">
      <span class="subtle">Cảnh báo vàng ở 80%, đỏ khi vượt 100% hạn mức.</span>
      <button type="button" class="btn btn-primary btn-sm" data-action="add-budget">+ Thêm</button>
    </div>

    ${visible.length === 0 ? `
      <div class="card empty-state">Chưa có ngân sách nào cho ${formatMonthLabel(monthKey)}.</div>
    ` : `
      <div class="col" style="gap:10px;">
        ${visible.map((b) => {
          const info = computeBudgetProgress(b, transactions, monthKey);
          const cat = b.category_id ? catMap.get(b.category_id) : null;
          const wallet = b.wallet_id ? walletMap.get(b.wallet_id) : null;
          const title = cat ? `${cat.icon} ${cat.name}` : 'Tổng chi tiêu tháng';
          const badge = info.state === 'exceeded'
            ? `<span class="badge badge-err">Vượt ${Math.round(info.percent)}%</span>`
            : info.state === 'warning'
              ? `<span class="badge badge-warn">Đã dùng ${Math.round(info.percent)}%</span>`
              : `<span class="badge badge-ok">${Math.round(info.percent)}%</span>`;

          return `
            <div class="card" style="cursor:pointer;" data-edit-budget="${escapeHtml(b.id)}">
              <div class="row-between" style="margin-bottom:8px;">
                <div class="col" style="gap:2px;">
                  <strong>${escapeHtml(title)}</strong>
                  <span class="subtle">${wallet ? escapeHtml(wallet.name) : 'Tất cả ví'} · ${b.month === 'ALL' ? 'Lặp hàng tháng' : formatMonthLabel(b.month)}</span>
                </div>
                ${badge}
              </div>
              <div class="progress-track" style="margin-bottom:8px;">
                <div class="progress-fill ${info.state}" style="width:${Math.min(100, info.percent)}%;"></div>
              </div>
              <div class="row-between" style="font-size:13px;">
                <span class="subtle">Đã chi: <strong class="money">${formatMoney(info.spent, { hidden: privacyHidden })}</strong></span>
                <span class="subtle">Hạn mức: <strong class="money">${formatMoney(info.limit, { hidden: privacyHidden })}</strong></span>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `}
  `;

  container.querySelectorAll('[data-month]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.patch({ monthKey: shiftMonthKey(monthKey, Number(btn.dataset.month)) });
    });
  });

  container.querySelector('[data-action="add-budget"]').addEventListener('click', () => openBudgetModal(null, monthKey));
  container.querySelectorAll('[data-edit-budget]').forEach((el) => {
    el.addEventListener('click', () => {
      const b = budgets.find((x) => x.id === el.dataset.editBudget);
      if (b) openBudgetModal(b, monthKey);
    });
  });
}

function openBudgetModal(existing, monthKey) {
  const { categories, wallets } = store.state;
  const expenseCats = categories.filter((c) => c.type === 'expense');
  const isEdit = Boolean(existing);

  const data = {
    category_id: existing?.category_id || '',
    wallet_id: existing?.wallet_id || '',
    month: existing?.month || 'ALL',
    amount_limit: existing?.amount_limit ?? 5000000,
  };

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  const close = () => backdrop.remove();
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  backdrop.innerHTML = `
    <div class="modal-sheet">
      <div class="modal-header">
        <h3>${isEdit ? 'Sửa ngân sách' : 'Thêm ngân sách'}</h3>
        <button type="button" class="icon-btn" data-action="close">${ICONS.close}</button>
      </div>
      <div class="field">
        <label>Áp dụng cho danh mục</label>
        <select class="select" data-field="category_id">
          <option value="" ${!data.category_id ? 'selected' : ''}>Tổng tất cả danh mục chi</option>
          ${expenseCats.map((c) => `<option value="${escapeHtml(c.id)}" ${c.id === data.category_id ? 'selected' : ''}>${escapeHtml(c.icon)} ${escapeHtml(c.name)}</option>`).join('')}
        </select>
      </div>
      <div class="grid-2">
        <div class="field">
          <label>Ví</label>
          <select class="select" data-field="wallet_id">
            <option value="">Tất cả ví</option>
            ${wallets.map((w) => `<option value="${escapeHtml(w.id)}" ${w.id === data.wallet_id ? 'selected' : ''}>${escapeHtml(w.icon)} ${escapeHtml(w.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Chu kỳ</label>
          <select class="select" data-field="month">
            <option value="ALL" ${data.month === 'ALL' ? 'selected' : ''}>Lặp hàng tháng</option>
            <option value="${escapeHtml(monthKey)}" ${data.month === monthKey ? 'selected' : ''}>Chỉ ${formatMonthLabel(monthKey)}</option>
          </select>
        </div>
      </div>
      <div class="field">
        <label>Hạn mức chi tiêu (VND)</label>
        <input class="input money" type="number" data-field="amount_limit" value="${data.amount_limit}" />
      </div>
      <div class="row" style="gap:10px;">
        <button type="button" class="btn btn-primary" style="flex:1;" data-action="save">Lưu ngân sách</button>
        ${isEdit ? `<button type="button" class="btn btn-danger" data-action="delete">Xóa</button>` : ''}
      </div>
    </div>
  `;

  backdrop.querySelector('[data-action="close"]').addEventListener('click', close);
  backdrop.querySelector('[data-action="save"]').addEventListener('click', async () => {
    const limit = Math.round(Number(backdrop.querySelector('[data-field="amount_limit"]').value) || 0);
    if (limit <= 0) {
      showToast('Hạn mức phải lớn hơn 0');
      return;
    }
    await budgetsRepo.save({
      ...(isEdit ? existing : {}),
      category_id: backdrop.querySelector('[data-field="category_id"]').value,
      wallet_id: backdrop.querySelector('[data-field="wallet_id"]').value,
      month: backdrop.querySelector('[data-field="month"]').value,
      amount_limit: limit,
    });
    await store.reloadData();
    showToast('Đã lưu ngân sách');
    close();
  });

  backdrop.querySelector('[data-action="delete"]')?.addEventListener('click', async () => {
    await budgetsRepo.remove(existing.id);
    await store.reloadData();
    showToast('Đã xóa ngân sách');
    close();
  });

  document.body.appendChild(backdrop);
}
