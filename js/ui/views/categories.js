import { COLOR_SWATCHES, ICON_SWATCHES } from '../../config.js';
import { categoriesRepo } from '../../db/repos.js';
import { escapeHtml } from '../../utils/format.js';
import { ICONS } from '../icons.js';
import { store } from '../store.js';
import { showToast } from '../toast.js';

let activeTab = 'expense';

export function renderCategories(container, state) {
  const cats = state.categories.filter((c) => c.type === activeTab);

  container.innerHTML = `
    <div class="row-between">
      <div class="tabs" style="min-width:200px;">
        <button type="button" class="tab-btn ${activeTab === 'expense' ? 'active expense' : ''}" data-tab="expense">Chi tiêu</button>
        <button type="button" class="tab-btn ${activeTab === 'income' ? 'active income' : ''}" data-tab="income">Thu nhập</button>
      </div>
      <button type="button" class="btn btn-primary btn-sm" data-action="add-cat">+ Thêm</button>
    </div>

    <div class="card" style="padding:8px 12px;">
      ${cats.map((c) => `
        <button type="button" class="menu-item" data-edit-cat="${escapeHtml(c.id)}">
          <div class="row">
            <span class="tx-icon" style="background:${escapeHtml(c.color)}22;color:${escapeHtml(c.color)};">${escapeHtml(c.icon)}</span>
            <strong>${escapeHtml(c.name)}</strong>
          </div>
          <span class="subtle">Sửa</span>
        </button>
      `).join('')}
    </div>
  `;

  container.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      renderCategories(container, store.state);
    });
  });

  container.querySelector('[data-action="add-cat"]').addEventListener('click', () => openCategoryModal(null, activeTab));
  container.querySelectorAll('[data-edit-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cat = state.categories.find((c) => c.id === btn.dataset.editCat);
      if (cat) openCategoryModal(cat, cat.type);
    });
  });
}

function openCategoryModal(existing, defaultType) {
  const isEdit = Boolean(existing);
  const data = {
    name: existing?.name || '',
    type: existing?.type || defaultType,
    icon: existing?.icon || '🍜',
    color: existing?.color || '#22C55E',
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
          <h3>${isEdit ? 'Sửa danh mục' : 'Thêm danh mục'}</h3>
          <button type="button" class="icon-btn" data-action="close">${ICONS.close}</button>
        </div>
        <div class="field">
          <label>Tên danh mục *</label>
          <input class="input" data-field="name" placeholder="VD: Ăn sáng, Xăng xe..." value="${escapeHtml(data.name)}" />
        </div>
        <div class="field">
          <label>Chọn icon</label>
          <div style="display:grid;grid-template-columns:repeat(8,1fr);gap:6px;">
            ${ICON_SWATCHES.map((ic) => `
              <button type="button" data-icon="${ic}" style="height:36px;border-radius:10px;font-size:18px;background:${data.icon === ic ? 'var(--accent-dim)' : 'var(--surface-2)'};border:1px solid ${data.icon === ic ? 'var(--accent)' : 'transparent'};">${ic}</button>
            `).join('')}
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
        <div class="row" style="gap:10px;">
          <button type="button" class="btn btn-primary" style="flex:1;" data-action="save">Lưu</button>
          ${isEdit ? `<button type="button" class="btn btn-danger" data-action="delete">Xóa</button>` : ''}
        </div>
      </div>
    `;

    backdrop.querySelector('[data-action="close"]').addEventListener('click', close);
    backdrop.querySelector('[data-field="name"]').addEventListener('input', (e) => {
      data.name = e.target.value;
    });
    backdrop.querySelectorAll('[data-icon]').forEach((btn) => {
      btn.addEventListener('click', () => { data.icon = btn.dataset.icon; render(); });
    });
    backdrop.querySelectorAll('[data-color]').forEach((btn) => {
      btn.addEventListener('click', () => { data.color = btn.dataset.color; render(); });
    });
    backdrop.querySelector('[data-action="save"]').addEventListener('click', async () => {
      if (!data.name.trim()) {
        showToast('Vui lòng nhập tên danh mục');
        return;
      }
      await categoriesRepo.save({
        ...(isEdit ? existing : {}),
        name: data.name.trim(),
        type: data.type,
        icon: data.icon,
        color: data.color,
      });
      await store.reloadData();
      showToast('Đã lưu danh mục');
      close();
    });
    backdrop.querySelector('[data-action="delete"]')?.addEventListener('click', async () => {
      await categoriesRepo.remove(existing.id);
      await store.reloadData();
      showToast('Đã xóa danh mục');
      close();
    });
  };

  render();
  document.body.appendChild(backdrop);
}
