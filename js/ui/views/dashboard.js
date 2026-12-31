import {
  computeCategoryBreakdown,
  computeMonthlySummary,
  computeSixMonthSeries,
  computeTotalBalance,
  computeWalletBalance,
  computeYearlyCategoryBreakdown,
  computeYearlySeries,
  computeYearlySummary,
} from '../../domain/calculations.js';
import { renderBarChartSvg, renderDonutChartSvg } from '../../domain/charts.js';
import { escapeHtml, formatMonthLabel, formatMoney, formatShortDate, shiftMonthKey } from '../../utils/format.js';
import { ICONS } from '../icons.js';
import { store } from '../store.js';
import { getPrimaryWalletId } from './wallets.js';

let homePeriod = 'month'; // 'month' | 'year'
let homeSelectedYear = String(new Date().getFullYear());
let homeSelectedWalletId = ''; // '' = tất cả ví

const HIDDEN_WALLETS_KEY = 'expense_hidden_wallet_ids';

function getHiddenWalletIds() {
  try {
    const raw = JSON.parse(localStorage.getItem(HIDDEN_WALLETS_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw : []);
  } catch {
    return new Set();
  }
}

function saveHiddenWalletIds(idSet) {
  localStorage.setItem(HIDDEN_WALLETS_KEY, JSON.stringify(Array.from(idSet)));
}

function openWalletVisibilityModal(activeWallets, onDone) {
  const hiddenSet = getHiddenWalletIds();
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
          <h3>Ẩn / hiện từng ví ở Tổng quan</h3>
          <button type="button" class="icon-btn" data-action="close">${ICONS.close}</button>
        </div>
        <div class="subtle">Tắt ví nào sẽ ẩn ví đó khỏi danh sách ví trên Tổng quan (không ảnh hưởng tổng số dư và dữ liệu).</div>
        <div class="col" style="gap:4px;">
          ${activeWallets.map((w) => {
            const isShown = !hiddenSet.has(w.id);
            return `
              <label class="menu-item" style="cursor:pointer;">
                <span class="row" style="min-width:0;">
                  <span class="wallet-icon-dot" style="background:${escapeHtml(w.color)}22;">${escapeHtml(w.icon)}</span>
                  <strong class="truncate">${escapeHtml(w.name)}</strong>
                </span>
                <input type="checkbox" data-toggle-wid="${escapeHtml(w.id)}" ${isShown ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--accent);" />
              </label>
            `;
          }).join('')}
        </div>
        <div class="grid-2" style="flex-shrink:0;">
          <button type="button" class="btn btn-secondary" data-action="show-all">Hiện tất cả</button>
          <button type="button" class="btn btn-secondary" data-action="hide-all">Ẩn tất cả</button>
        </div>
        <button type="button" class="btn btn-primary" style="width:100%;flex-shrink:0;" data-action="done">Xong</button>
      </div>
    `;

    backdrop.querySelector('[data-action="close"]').addEventListener('click', close);
    backdrop.querySelectorAll('[data-toggle-wid]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const id = cb.dataset.toggleWid;
        if (cb.checked) hiddenSet.delete(id);
        else hiddenSet.add(id);
      });
    });
    backdrop.querySelector('[data-action="show-all"]').addEventListener('click', () => {
      hiddenSet.clear();
      render();
    });
    backdrop.querySelector('[data-action="hide-all"]').addEventListener('click', () => {
      activeWallets.forEach((w) => hiddenSet.add(w.id));
      render();
    });
    backdrop.querySelector('[data-action="done"]').addEventListener('click', () => {
      saveHiddenWalletIds(hiddenSet);
      close();
      onDone();
    });
  };

  render();
  document.body.appendChild(backdrop);
}

export function renderDashboard(container, state, { onNavigate }) {
  const { wallets, categories, transactions, monthKey, reportType, privacyHidden } = state;
  const primaryId = getPrimaryWalletId();

  // Ví chính luôn nằm đầu tiên
  const activeWallets = wallets
    .filter((w) => !w.is_archived)
    .sort((a, b) => {
      if (a.id === primaryId) return -1;
      if (b.id === primaryId) return 1;
      return 0;
    });

  const totalBalance = computeTotalBalance(wallets, transactions);

  // Lọc báo cáo theo ví nếu người dùng chọn 1 ví cụ thể
  const filteredTx = homeSelectedWalletId
    ? transactions.filter((t) => t.wallet_id === homeSelectedWalletId)
    : transactions;

  const isYear = homePeriod === 'year';
  const summary = isYear
    ? computeYearlySummary(filteredTx, homeSelectedYear)
    : computeMonthlySummary(filteredTx, monthKey);
  const prevSummary = isYear
    ? computeYearlySummary(filteredTx, String(Number(homeSelectedYear) - 1))
    : computeMonthlySummary(filteredTx, shiftMonthKey(monthKey, -1));
  const breakdown = isYear
    ? computeYearlyCategoryBreakdown(filteredTx, categories, homeSelectedYear, reportType)
    : computeCategoryBreakdown(filteredTx, categories, monthKey, reportType);
  const series = isYear
    ? computeYearlySeries(filteredTx, homeSelectedYear)
    : computeSixMonthSeries(filteredTx, monthKey);

  const expDiff = summary.expense - prevSummary.expense;
  const expDiffPct = prevSummary.expense > 0 ? Math.round((expDiff / prevSummary.expense) * 100) : null;
  const periodLabel = isYear ? `Năm ${homeSelectedYear}` : formatMonthLabel(monthKey);
  const prevLabel = isYear ? 'năm trước' : 'tháng trước';
  const selectedWallet = homeSelectedWalletId ? wallets.find((w) => w.id === homeSelectedWalletId) : null;

  const hiddenWalletIds = getHiddenWalletIds();
  const visibleWallets = activeWallets.filter((w) => !hiddenWalletIds.has(w.id));
  const hiddenCount = activeWallets.length - visibleWallets.length;

  container.innerHTML = `
    <div class="card card-hero">
      <div class="row-between">
        <span class="muted" style="font-size:13px;font-weight:600;">Tổng số dư (${activeWallets.length} ví)</span>
        <div class="row" style="gap:6px;">
          <button type="button" class="btn btn-secondary btn-sm" data-action="toggle-wallets" style="height:32px;font-size:12px;padding:0 10px;">
            ${hiddenCount > 0 ? `Ví (${visibleWallets.length}/${activeWallets.length})` : 'Ẩn/hiện ví'}
          </button>
          <button type="button" class="icon-btn" data-action="toggle-privacy" aria-label="Ẩn/hiện số dư">
            ${privacyHidden ? ICONS.eyeOff : ICONS.eye}
          </button>
        </div>
      </div>
      <div class="hero-amount money">${formatMoney(totalBalance, { hidden: privacyHidden })}</div>
      ${visibleWallets.length === 0 ? `
        <div class="subtle" style="padding-top:4px;">Đã ẩn tất cả ví khỏi Tổng quan. Bấm <strong>Ví (0/${activeWallets.length})</strong> để hiện lại.</div>
      ` : `
      <div class="wallet-strip">
        ${visibleWallets.map((w) => {
          const bal = computeWalletBalance(w, transactions);
          const isPrimary = w.id === primaryId;
          return `
            <button type="button" class="wallet-pill ${isPrimary ? 'active' : ''}" data-wallet-id="${escapeHtml(w.id)}">
              <div class="row" style="min-width:0;">
                <span class="wallet-icon-dot" style="background:${escapeHtml(w.color)}22;">${escapeHtml(w.icon)}</span>
                <span class="truncate" style="font-size:13px;font-weight:650;">${escapeHtml(w.name)}</span>
              </div>
              <div class="row-between" style="width:100%;">
                <div class="money" style="font-size:15px;font-weight:750;">${formatMoney(bal, { hidden: privacyHidden })}</div>
                ${isPrimary ? `<span class="badge badge-ok" style="padding:1px 6px;font-size:9.5px;">Chính</span>` : ''}
              </div>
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

    <div class="tabs">
      <button type="button" class="tab-btn ${!isYear ? 'active income' : ''}" data-home-period="month">Theo tháng</button>
      <button type="button" class="tab-btn ${isYear ? 'active income' : ''}" data-home-period="year">Hằng năm</button>
    </div>

    <div class="grid-2">
      <div class="month-bar">
        <button type="button" class="icon-btn" data-step="-1">${ICONS.chevronLeft}</button>
        <strong>${periodLabel}</strong>
        <button type="button" class="icon-btn" data-step="1">${ICONS.chevronRight}</button>
      </div>
      <select class="select" data-action="filter-wallet" aria-label="Lọc báo cáo theo ví">
        <option value="" ${!homeSelectedWalletId ? 'selected' : ''}>Tất cả ví</option>
        ${activeWallets.map((w) => `<option value="${escapeHtml(w.id)}" ${w.id === homeSelectedWalletId ? 'selected' : ''}>${escapeHtml(w.icon)} ${escapeHtml(w.name)}</option>`).join('')}
      </select>
    </div>

    <div class="subtle" style="padding:0 4px;">
      * Báo cáo ${selectedWallet ? `cho ví <strong>${escapeHtml(selectedWallet.name)}</strong> ` : ''}chỉ tính Thu / Chi thông thường (không gồm Sổ nợ & Chuyển ví).
    </div>

    <div class="card">
      <div class="grid-2">
        <div style="background:var(--accent-dim);padding:12px;border-radius:12px;">
          <div class="subtle">Tổng thu</div>
          <div class="money text-green" style="font-size:18px;font-weight:800;margin-top:2px;">
            ${formatMoney(summary.income, { hidden: privacyHidden })}
          </div>
        </div>
        <div style="background:var(--danger-dim);padding:12px;border-radius:12px;">
          <div class="subtle">Tổng chi</div>
          <div class="money text-red" style="font-size:18px;font-weight:800;margin-top:2px;">
            ${formatMoney(summary.expense, { hidden: privacyHidden })}
          </div>
          ${expDiffPct !== null && !privacyHidden ? `
            <div class="subtle" style="margin-top:2px;font-size:11px;">${expDiff > 0 ? `Tăng ${expDiffPct}%` : expDiff < 0 ? `Giảm ${Math.abs(expDiffPct)}%` : 'Bằng'} ${prevLabel}</div>
          ` : ''}
        </div>
      </div>
      ${!isYear ? `
        <div class="row-between" style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border-subtle);">
          <span class="subtle">Số dư tháng trước</span>
          <strong class="money ${prevSummary.net >= 0 ? 'text-green' : 'text-red'}">${formatMoney(prevSummary.net, { hidden: privacyHidden, sign: true })}</strong>
        </div>
        <div class="row-between" style="margin-top:8px;">
          <span class="subtle">Còn lại trong tháng</span>
          <strong class="money ${summary.net >= 0 ? 'text-green' : 'text-red'}">${formatMoney(summary.net, { hidden: privacyHidden, sign: true })}</strong>
        </div>
      ` : `
        <div class="row-between" style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border-subtle);">
          <span class="subtle">Tiết kiệm năm</span>
          <strong class="money ${summary.net >= 0 ? 'text-green' : 'text-red'}">${formatMoney(summary.net, { hidden: privacyHidden, sign: true })}</strong>
        </div>
      `}
    </div>

    <div class="desktop-grid-2">
      <div class="card">
        <div class="row-between" style="margin-bottom:12px;">
          <h3 class="card-title">Cơ cấu theo danh mục</h3>
          <div class="tabs" style="width:140px;">
            <button type="button" class="tab-btn ${reportType === 'expense' ? 'active expense' : ''}" data-rtype="expense" style="padding:5px 8px;font-size:12px;">Chi</button>
            <button type="button" class="tab-btn ${reportType === 'income' ? 'active income' : ''}" data-rtype="income" style="padding:5px 8px;font-size:12px;">Thu</button>
          </div>
        </div>
        <div class="chart-wrap">
          ${renderDonutChartSvg(breakdown.items, breakdown.total, {
            hidden: privacyHidden,
            centerLabel: reportType === 'expense' ? 'Tổng chi' : 'Tổng thu',
          })}
          <div class="chart-legend">
            ${breakdown.items.length === 0 ? `<div class="empty-state" style="padding:8px;">Không có dữ liệu ${isYear ? 'năm' : 'tháng'} này.</div>` : breakdown.items.map((item) => `
              <div class="legend-row">
                <div class="row" style="min-width:0;">
                  <span class="legend-dot" style="background:${escapeHtml(item.color)};"></span>
                  <span class="truncate">${escapeHtml(item.icon)} ${escapeHtml(item.name)}</span>
                </div>
                <div class="row" style="gap:8px;white-space:nowrap;">
                  <span class="subtle">${item.percent.toFixed(1)}%</span>
                  <strong class="money">${formatMoney(item.amount, { hidden: privacyHidden })}</strong>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="row-between" style="margin-bottom:10px;">
          <h3 class="card-title">${isYear ? `Thu vs Chi 12 tháng (${homeSelectedYear})` : 'Thu vs Chi (6 tháng)'}</h3>
          <div class="row" style="font-size:12px;">
            <span class="row" style="gap:4px;"><span class="legend-dot" style="background:var(--accent);"></span>Thu</span>
            <span class="row" style="gap:4px;"><span class="legend-dot" style="background:var(--danger);"></span>Chi</span>
          </div>
        </div>
        ${renderBarChartSvg(series, { hidden: privacyHidden })}
      </div>
    </div>
  `;

  container.querySelector('[data-action="toggle-privacy"]').addEventListener('click', () => {
    onNavigate('__toggle_privacy__');
  });

  container.querySelector('[data-action="toggle-wallets"]').addEventListener('click', () => {
    openWalletVisibilityModal(activeWallets, () => {
      renderDashboard(container, state, { onNavigate });
    });
  });

  container.querySelectorAll('[data-home-period]').forEach((btn) => {
    btn.addEventListener('click', () => {
      homePeriod = btn.dataset.homePeriod;
      if (homePeriod === 'year') {
        homeSelectedYear = monthKey.slice(0, 4);
      }
      renderDashboard(container, store.state, { onNavigate });
    });
  });

  container.querySelector('[data-action="filter-wallet"]').addEventListener('change', (e) => {
    homeSelectedWalletId = e.target.value;
    renderDashboard(container, store.state, { onNavigate });
  });

  container.querySelectorAll('[data-step]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const delta = Number(btn.dataset.step);
      if (isYear) {
        homeSelectedYear = String(Number(homeSelectedYear) + delta);
        renderDashboard(container, store.state, { onNavigate });
      } else {
        store.patch({ monthKey: shiftMonthKey(monthKey, delta) });
      }
    });
  });

  container.querySelectorAll('[data-rtype]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.patch({ reportType: btn.dataset.rtype });
    });
  });

  container.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', () => onNavigate(el.dataset.nav));
  });

  container.querySelectorAll('[data-wallet-id]').forEach((el) => {
    el.addEventListener('click', () => onNavigate('transactions', { walletId: el.dataset.walletId }));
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
