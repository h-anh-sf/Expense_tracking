import { COLOR_SWATCHES, ICON_SWATCHES } from '../../config.js';
import { categoriesRepo } from '../../db/repos.js';
import { escapeHtml } from '../../utils/format.js';
import { ICONS } from '../icons.js';
import { store } from '../store.js';
import { showToast } from '../toast.js';

let activeTab = 'expense';
let searchQuery = '';

/**
 * Xây dựng cấu trúc cây cha -> con từ danh sách categories phẳng.
 */
export function buildCategoryTree(categories, type, query = '') {
  const q = String(query || '').trim().toLowerCase();
  const typed = categories.filter((c) => c.type === type);
  const idSet = new Set(typed.map((c) => c.id));

  const parents = [];
  const childrenByParent = new Map();

  for (const cat of typed) {
    if (cat.parent_id && idSet.has(cat.parent_id)) {
      if (!childrenByParent.has(cat.parent_id)) childrenByParent.set(cat.parent_id, []);
      childrenByParent.get(cat.parent_id).push(cat);
    } else {
      parents.push(cat);
    }
  }

  const sortFn = (a, b) => (a.sort_order || 99) - (b.sort_order || 99) || a.name.localeCompare(b.name, 'vi');
  parents.sort(sortFn);

  const groups = [];
  for (const parent of parents) {
    const allChildren = (childrenByParent.get(parent.id) || []).sort(sortFn);
    if (!q) {
      groups.push({ parent, children: allChildren });
      continue;
    }
    const parentMatch = parent.name.toLowerCase().includes(q);
    const matchedChildren = allChildren.filter((ch) => ch.name.toLowerCase().includes(q));
    if (parentMatch || matchedChildren.length > 0) {
      groups.push({ parent, children: parentMatch ? allChildren : matchedChildren });
    }
  }
  return groups;
}

export function renderCategoryTreeHtml(groups, { selectedId = '', dataAttr = 'data-cat-id', rightLabel = '' } = {}) {
  if (groups.length === 0) {
    return `<div class="card empty-state">Không tìm thấy nhóm phù hợp.</div>`;
  }
  return groups.map(({ parent, children }) => `
    <div class="cat-tree-group">
      <button type="button" class="cat-tree-row cat-tree-parent ${parent.id === selectedId ? 'selected' : ''}" ${dataAttr}="${escapeHtml(parent.id)}">
        <span class="tx-icon" style="background:${escapeHtml(parent.color)}22;color:${escapeHtml(parent.color)};">${escapeHtml(parent.icon)}</span>
        <span style="flex:1;min-width:0;" class="truncate">${escapeHtml(parent.name)}</span>
        ${rightLabel ? `<span class="subtle">${escapeHtml(rightLabel)}</span>` : ''}
      </button>
      ${children.map((ch) => `
        <button type="button" class="cat-tree-row cat-tree-child ${ch.id === selectedId ? 'selected' : ''}" ${dataAttr}="${escapeHtml(ch.id)}">
          <span class="tx-icon" style="width:34px;height:34px;font-size:17px;background:${escapeHtml(ch.color)}22;color:${escapeHtml(ch.color)};">${escapeHtml(ch.icon)}</span>
          <span style="flex:1;min-width:0;" class="truncate">${escapeHtml(ch.name)}</span>
          ${rightLabel ? `<span class="subtle">${escapeHtml(rightLabel)}</span>` : ''}
        </button>
      `).join('')}
    </div>
  `).join('');
}

export function renderCategories(container, state) {
  const groups = buildCategoryTree(state.categories, activeTab, searchQuery);

  container.innerHTML = `
    <div class="row-between">
      <div class="tabs" style="flex:1;max-width:240px;">
        <button type="button" class="tab-btn ${activeTab === 'expense' ? 'active expense' : ''}" data-tab="expense">Khoản chi</button>
        <button type="button" class="tab-btn ${activeTab === 'income' ? 'active income' : ''}" data-tab="income">Khoản thu</button>
      </div>
      <button type="button" class="btn btn-primary btn-sm" data-action="add-cat">+ Nhóm mới</button>
    </div>

    <input class="input" type="search" data-action="search" placeholder="Tìm kiếm danh mục..." value="${escapeHtml(searchQuery)}" />

    <div class="col" style="gap:10px;">
      ${renderCategoryTreeHtml(groups, { dataAttr: 'data-edit-cat', rightLabel: 'Sửa' })}
    </div>
  `;

  container.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      renderCategories(container, store.state);
    });
  });

  const searchEl = container.querySelector('[data-action="search"]');
  searchEl.addEventListener('input', () => {
    searchQuery = searchEl.value;
    const pos = searchEl.selectionStart;
    renderCategories(container, store.state);
    const next = container.querySelector('[data-action="search"]');
    next?.focus();
    try { next?.setSelectionRange(pos, pos); } catch {}
  });

  container.querySelector('[data-action="add-cat"]').addEventListener('click', () => {
    openCategoryFormModal(null, activeTab);
  });

  container.querySelectorAll('[data-edit-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cat = state.categories.find((c) => c.id === btn.dataset.editCat);
      if (cat) openCategoryFormModal(cat, cat.type);
    });
  });
}

/**
 * Sheet chọn nhóm dạng cây kiểu Money Lover (mở từ màn hình Thêm giao dịch).
 */
export function openCategoryPickerModal({ type = 'expense', selectedId = '', onSelect }) {
  let query = '';
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.style.zIndex = '70';

  const close = () => backdrop.remove();
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  const render = () => {
    const groups = buildCategoryTree(store.state.categories, type, query);
    backdrop.innerHTML = `
      <div class="modal-sheet" role="dialog" aria-modal="true" style="height:86dvh;max-height:86dvh;overflow:hidden;">
        <div class="modal-header">
          <h3>Chọn nhóm (${type === 'expense' ? 'Khoản chi' : 'Khoản thu'})</h3>
          <button type="button" class="icon-btn" data-action="close">${ICONS.close}</button>
        </div>

        <button type="button" class="btn btn-secondary" style="width:100%;flex-shrink:0;min-height:46px;color:var(--accent);border-color:rgba(34,197,94,0.35);" data-action="new-cat">
          + Nhóm mới
        </button>

        <input class="input" type="search" data-action="search" style="flex-shrink:0;" placeholder="🔍 Tìm kiếm nhóm..." value="${escapeHtml(query)}" />

        <div class="col" style="gap:10px;flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding-bottom:16px;" id="picker-tree-list">
          ${renderCategoryTreeHtml(groups, { selectedId, dataAttr: 'data-pick-cat' })}
        </div>
      </div>
    `;

    backdrop.querySelector('[data-action="close"]').addEventListener('click', close);
    backdrop.querySelector('[data-action="new-cat"]').addEventListener('click', () => {
      openCategoryFormModal(null, type, (created) => {
        if (typeof onSelect === 'function') onSelect(created);
        close();
      });
    });

    const searchEl = backdrop.querySelector('[data-action="search"]');
    searchEl.addEventListener('input', () => {
      query = searchEl.value;
      const listEl = backdrop.querySelector('#picker-tree-list');
      const nextGroups = buildCategoryTree(store.state.categories, type, query);
      listEl.innerHTML = renderCategoryTreeHtml(nextGroups, { selectedId, dataAttr: 'data-pick-cat' });
      bindPickButtons();
    });

    const bindPickButtons = () => {
      backdrop.querySelectorAll('[data-pick-cat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const cat = store.state.categories.find((c) => c.id === btn.dataset.pickCat);
          if (cat && typeof onSelect === 'function') onSelect(cat);
          close();
        });
      });
    };
    bindPickButtons();
  };

  render();
  document.body.appendChild(backdrop);
}

export function openCategoryFormModal(existing, defaultType, onSaved = null) {
  const isEdit = Boolean(existing);
  const data = {
    name: existing?.name || '',
    type: existing?.type || defaultType,
    parent_id: existing?.parent_id || '',
    icon: existing?.icon || '🍜',
    color: existing?.color || '#22C55E',
  };

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.style.zIndex = '80';

  const close = () => backdrop.remove();
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  const render = () => {
    // Chỉ cho chọn nhóm cha là các nhóm gốc cùng loại (không cho chọn chính mình)
    const parentCandidates = store.state.categories.filter(
      (c) => c.type === data.type && !c.parent_id && c.id !== existing?.id
    );

    backdrop.innerHTML = `
      <div class="modal-sheet">
        <div class="modal-header">
          <h3>${isEdit ? 'Sửa danh mục' : 'Thêm nhóm mới'}</h3>
          <button type="button" class="icon-btn" data-action="close">${ICONS.close}</button>
        </div>
        <div class="field">
          <label>Tên nhóm *</label>
          <input class="input" data-field="name" placeholder="VD: Trà sữa, Xăng xe..." value="${escapeHtml(data.name)}" />
        </div>
        <div class="field">
          <label>Thuộc nhóm cha</label>
          <select class="select" data-field="parent_id">
            <option value="" ${!data.parent_id ? 'selected' : ''}>— Là nhóm cha chính —</option>
            ${parentCandidates.map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === data.parent_id ? 'selected' : ''}>${escapeHtml(p.icon)} ${escapeHtml(p.name)}</option>`).join('')}
          </select>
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
        <div class="row" style="gap:10px;flex-shrink:0;">
          <button type="button" class="btn btn-primary" style="flex:1;min-height:48px;" data-action="save">Lưu nhóm</button>
          ${isEdit ? `<button type="button" class="btn btn-danger" style="min-height:48px;" data-action="delete">Xóa</button>` : ''}
        </div>
      </div>
    `;

    backdrop.querySelector('[data-action="close"]').addEventListener('click', close);
    backdrop.querySelector('[data-field="name"]').addEventListener('input', (e) => {
      data.name = e.target.value;
    });
    backdrop.querySelector('[data-field="parent_id"]').addEventListener('change', (e) => {
      data.parent_id = e.target.value;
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
      const saved = await categoriesRepo.save({
        ...(isEdit ? existing : {}),
        name: data.name.trim(),
        type: data.type,
        parent_id: data.parent_id,
        icon: data.icon,
        color: data.color,
      });
      await store.reloadData();
      showToast('Đã lưu danh mục & sẽ đồng bộ lên Google Sheets');
      close();
      if (typeof onSaved === 'function') onSaved(saved);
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
