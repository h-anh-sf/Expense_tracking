import { COLOR_SWATCHES, WALLET_TYPES } from '../../config.js';
import { walletsRepo } from '../../db/repos.js';
import { computeWalletBalance } from '../../domain/calculations.js';
import { escapeHtml, formatMoney } from '../../utils/format.js';
import { ICONS } from '../icons.js';
import { store } from '../store.js';
import { showToast } from '../toast.js';

const PRIMARY_WALLET_KEY = 'expense_primary_wallet_id';

export function getPrimaryWalletId() {
  return localStorage.getItem(PRIMARY_WALLET_KEY) || '';
}

export function setPrimaryWalletId(id) {
  if (id) localStorage.setItem(PRIMARY_WALLET_KEY, id);
  else localStorage.removeItem(PRIMARY_WALLET_KEY);
}

export function renderWallets(container, state) {
  const { wallets, transactions, privacyHidden } = state;
  const primaryId = getPrimaryWalletId();
  const sortedWallets = [...wallets].sort((a, b) => {
    if (a.id === primaryId) return -1;
    if (b.id === primaryId) return 1;
    return 0;
  });

  container.innerHTML = `
    <div class="row-between">
      <div class="subtle">Ví chính sẽ được chọn mặc định khi thêm giao dịch mới.</div>
      <button type="button" class="btn btn-primary btn-sm" data-action="add-wallet">+ Thêm ví</button>
    </div>

    <div class="col" style="gap:10px;">
      ${sortedWallets.map((w) => {
        const bal = computeWalletBalance(w, transactions);
        const typeLabel = WALLET_TYPES.find((t) => t.value === w.type)?.label || w.type;
        const isPrimary = w.id === primaryId;
        return `
          <div class="card row-between">
            <div class="row" style="min-width:0;">
              <span class="tx-icon" style="background:${escapeHtml(w.color)}22;">${escapeHtml(w.icon)}</span>
              <div class="col" style="gap:2px;min-width:0;">
                <div class="row" style="gap:6px;">
                  <strong class="truncate">${escapeHtml(w.name)}</strong>
                  ${isPrimary ? `<span class="badge badge-ok" style="padding:2px 7px;font-size:10.5px;">Ví chính</span>` : ''}
                </div>
                <span class="subtle">${escapeHtml(typeLabel)} ${w.is_archived ? '· Đã ẩn' : ''}</span>
              </div>
            </div>
            <div class="row" style="gap:6px;flex-shrink:0;">
              <strong class="money">${formatMoney(bal, { hidden: privacyHidden })}</strong>
              ${!isPrimary && !w.is_archived ? `<button type="button" class="btn btn-secondary btn-sm" data-set-primary="${escapeHtml(w.id)}">Đặt chính</button>` : ''}
              <button type="button" class="btn btn-secondary btn-sm" data-edit-wallet="${escapeHtml(w.id)}">Sửa</button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  container.querySelector('[data-action="add-wallet"]').addEventListener('click', () => openWalletModal(null));
  container.querySelectorAll('[data-set-primary]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setPrimaryWalletId(btn.dataset.setPrimary);
      showToast('Đã đặt làm ví chính');
      renderWallets(container, store.state);
    });
  });
  container.querySelectorAll('[data-edit-wallet]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const w = wallets.find((x) => x.id === btn.dataset.editWallet);
      if (w) openWalletModal(w);
    });
  });
}

function openWalletModal(existing) {
  const isEdit = Boolean(existing);
  const data = {
    name: existing?.name || '',
    type: existing?.type || 'cash',
    initial_balance: existing?.initial_balance ?? 0,
    icon: existing?.icon || '💵',
    color: existing?.color || '#22C55E',
    is_archived: Boolean(existing?.is_archived),
  };

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  const close = () => backdrop.remove();
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  const render = () => {
    backdrop.innerHTML = `
      <div class="modal-sheet">
        <div class="modal-header">
          <h3>${isEdit ? 'Sửa ví' : 'Thêm ví mới'}</h3>
          <button type="button" class="icon-btn" data-action="close">${ICONS.close}</button>
        </div>
        <div class="field">
          <label>Tên ví *</label>
          <input class="input" data-field="name" placeholder="VD: Vietcombank, MoMo, Tiền mặt" value="${escapeHtml(data.name)}" />
        </div>
        <div class="grid-2">
          <div class="field">
            <label>Loại ví</label>
            <select class="select" data-field="type">
              ${WALLET_TYPES.map((t) => `<option value="${t.value}" ${data.type === t.value ? 'selected' : ''}>${t.icon} ${t.label}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Số dư ban đầu (VND)</label>
            <input class="input money" type="number" data-field="initial_balance" value="${data.initial_balance}" />
          </div>
        </div>
        <div class="field">
          <label>Màu sắc</label>
          <div class="row" style="flex-wrap:wrap;gap:8px;">
            ${COLOR_SWATCHES.map((c) => `
              <button type="button" data-color="${c}" style="width:28px;height:28px;border-radius:50%;background:${c};border:${data.color === c ? '3px solid #fff' : '2px solid transparent'};"></button>
            `).join('')}
          </div>
        </div>
        <label class="row subtle" style="cursor:pointer;">
          <input type="checkbox" data-field="is_archived" ${data.is_archived ? 'checked' : ''} />
          Ẩn ví khỏi màn hình Tổng quan
        </label>
        <div class="row" style="gap:10px;">
          <button type="button" class="btn btn-primary" style="flex:1;" data-action="save">Lưu ví</button>
          ${isEdit ? `<button type="button" class="btn btn-danger" data-action="delete">Xóa</button>` : ''}
        </div>
      </div>
    `;

    backdrop.querySelector('[data-action="close"]').addEventListener('click', close);
    backdrop.querySelectorAll('[data-field]').forEach((el) => {
      const f = el.dataset.field;
      el.addEventListener(el.type === 'checkbox' ? 'change' : 'input', () => {
        if (el.type === 'checkbox') data[f] = el.checked;
        else if (f === 'type') {
          data.type = el.value;
          const meta = WALLET_TYPES.find((t) => t.value === el.value);
          if (meta && !isEdit) {
            data.icon = meta.icon;
            data.color = meta.color;
          }
          render();
        } else {
          data[f] = el.value;
        }
      });
    });

    backdrop.querySelectorAll('[data-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        data.color = btn.dataset.color;
        render();
      });
    });

    backdrop.querySelector('[data-action="save"]').addEventListener('click', async () => {
      if (!data.name.trim()) {
        showToast('Vui lòng nhập tên ví');
        return;
      }
      await walletsRepo.save({
        ...(isEdit ? existing : {}),
        name: data.name.trim(),
        type: data.type,
        initial_balance: Math.round(Number(data.initial_balance) || 0),
        icon: data.icon,
        color: data.color,
        is_archived: data.is_archived ? 1 : 0,
      });
      await store.reloadData();
      showToast(isEdit ? 'Đã cập nhật ví' : 'Đã tạo ví mới');
      close();
    });

    backdrop.querySelector('[data-action="delete"]')?.addEventListener('click', async () => {
      if (!confirm('Xóa ví này? (Các giao dịch đã ghi vẫn lưu trong lịch sử)')) return;
      await walletsRepo.remove(existing.id);
      await store.reloadData();
      showToast('Đã xóa ví');
      close();
    });
  };

  render();
  document.body.appendChild(backdrop);
}
