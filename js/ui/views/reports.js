import {
  computeCarryOverBalance,
  computeCategoryBreakdown,
  computeMonthlySummary,
  computeSixMonthSeries,
  computeYearlyCategoryBreakdown,
  computeYearlySeries,
  computeYearlySummary,
} from '../../domain/calculations.js';
import { renderBarChartSvg, renderDonutChartSvg } from '../../domain/charts.js';
import { escapeHtml, formatMonthLabel, formatMoney, shiftMonthKey } from '../../utils/format.js';
import { ICONS } from '../icons.js';
import { store } from '../store.js';

let reportPeriod = 'month'; // 'month' | 'year'
let selectedYear = String(new Date().getFullYear());
let selectedWalletId = ''; // '' = tất cả ví

export function renderReports(container, state) {
  const { transactions, categories, wallets, monthKey, reportType, privacyHidden } = state;

  // Lọc theo ví nếu người dùng chọn 1 ví cụ thể
  const filteredTx = selectedWalletId
    ? transactions.filter((t) => t.wallet_id === selectedWalletId)
    : transactions;

  const isYear = reportPeriod === 'year';
  const carryOverEnabled = localStorage.getItem('expense_carry_over_enabled') !== '0';
  const carryOver = (!isYear && carryOverEnabled) ? computeCarryOverBalance(filteredTx, monthKey) : 0;
  const rawSummary = isYear
    ? computeYearlySummary(filteredTx, selectedYear)
    : computeMonthlySummary(filteredTx, monthKey);
  const summary = {
    income: rawSummary.income + carryOver,
    expense: rawSummary.expense,
    net: (rawSummary.income + carryOver) - rawSummary.expense,
  };
  const prevSummary = isYear
    ? computeYearlySummary(filteredTx, String(Number(selectedYear) - 1))
    : computeMonthlySummary(filteredTx, shiftMonthKey(monthKey, -1));
  const breakdown = isYear
    ? computeYearlyCategoryBreakdown(filteredTx, categories, selectedYear, reportType)
    : computeCategoryBreakdown(filteredTx, categories, monthKey, reportType);
  const series = isYear
    ? computeYearlySeries(filteredTx, selectedYear)
    : computeSixMonthSeries(filteredTx, monthKey);

  const expDiff = summary.expense - prevSummary.expense;
  const expDiffPct = prevSummary.expense > 0 ? Math.round((expDiff / prevSummary.expense) * 100) : null;
  const periodLabel = isYear ? `Năm ${selectedYear}` : formatMonthLabel(monthKey);
  const prevLabel = isYear ? 'năm trước' : 'tháng trước';
  const selectedWallet = selectedWalletId ? wallets.find((w) => w.id === selectedWalletId) : null;

  container.innerHTML = `
    <div class="tabs">
      <button type="button" class="tab-btn ${!isYear ? 'active income' : ''}" data-period="month">Theo tháng</button>
      <button type="button" class="tab-btn ${isYear ? 'active income' : ''}" data-period="year">Hằng năm</button>
    </div>

    <div class="grid-2">
      <div class="month-bar">
        <button type="button" class="icon-btn" data-step="-1">${ICONS.chevronLeft}</button>
        <strong>${periodLabel}</strong>
        <button type="button" class="icon-btn" data-step="1">${ICONS.chevronRight}</button>
      </div>
      <select class="select" data-action="filter-wallet" aria-label="Lọc báo cáo theo ví">
        <option value="" ${!selectedWalletId ? 'selected' : ''}>Tất cả ví</option>
        ${wallets.map((w) => `<option value="${escapeHtml(w.id)}" ${w.id === selectedWalletId ? 'selected' : ''}>${escapeHtml(w.icon)} ${escapeHtml(w.name)}</option>`).join('')}
      </select>
    </div>

    <div class="subtle" style="padding:0 4px;">
      * Báo cáo ${selectedWallet ? `cho ví <strong>${escapeHtml(selectedWallet.name)}</strong> ` : ''}chỉ tính Thu / Chi thông thường (không gồm Sổ nợ & Chuyển ví).
    </div>

    <div class="card">
      <div class="grid-2">
        <div>
          <div class="subtle">Thu nhập</div>
          <div class="money text-green" style="font-size:19px;font-weight:800;">${formatMoney(summary.income, { hidden: privacyHidden })}</div>
          ${carryOver > 0 && !privacyHidden ? `<div class="subtle" style="margin-top:2px;">Gồm dư tháng trước: +${formatMoney(carryOver)}</div>` : ''}
        </div>
        <div>
          <div class="subtle">Chi tiêu</div>
          <div class="money text-red" style="font-size:19px;font-weight:800;">${formatMoney(summary.expense, { hidden: privacyHidden })}</div>
          ${expDiffPct !== null && !privacyHidden ? `
            <div class="subtle" style="margin-top:2px;">${expDiff > 0 ? `Tăng ${expDiffPct}%` : expDiff < 0 ? `Giảm ${Math.abs(expDiffPct)}%` : 'Bằng'} ${prevLabel}</div>
          ` : ''}
        </div>
      </div>
      <div class="row-between" style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border-subtle);">
        <span class="subtle">Chênh lệch (${isYear ? 'tiết kiệm năm' : 'còn lại tháng'})</span>
        <strong class="money ${summary.net >= 0 ? 'text-green' : 'text-red'}">${formatMoney(summary.net, { hidden: privacyHidden, sign: true })}</strong>
      </div>
    </div>

    <div class="desktop-grid-2">
      <div class="card">
        <div class="row-between" style="margin-bottom:12px;">
          <h3 class="card-title">Cơ cấu theo danh mục</h3>
          <div class="tabs" style="width:150px;">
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
          <h3 class="card-title">${isYear ? `Thu vs Chi 12 tháng (${selectedYear})` : 'Thu vs Chi (6 tháng)'}</h3>
          <div class="row" style="font-size:12px;">
            <span class="row" style="gap:4px;"><span class="legend-dot" style="background:var(--accent);"></span>Thu</span>
            <span class="row" style="gap:4px;"><span class="legend-dot" style="background:var(--danger);"></span>Chi</span>
          </div>
        </div>
        ${renderBarChartSvg(series, { hidden: privacyHidden })}
      </div>
    </div>
  `;

  container.querySelectorAll('[data-period]').forEach((btn) => {
    btn.addEventListener('click', () => {
      reportPeriod = btn.dataset.period;
      if (reportPeriod === 'year') {
        selectedYear = monthKey.slice(0, 4);
      }
      renderReports(container, store.state);
    });
  });

  container.querySelector('[data-action="filter-wallet"]').addEventListener('change', (e) => {
    selectedWalletId = e.target.value;
    renderReports(container, store.state);
  });

  container.querySelectorAll('[data-step]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const delta = Number(btn.dataset.step);
      if (isYear) {
        selectedYear = String(Number(selectedYear) + delta);
        renderReports(container, store.state);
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
}
