import {
  computeCategoryBreakdown,
  computeMonthlySummary,
  computeSixMonthSeries,
} from '../../domain/calculations.js';
import { renderBarChartSvg, renderDonutChartSvg } from '../../domain/charts.js';
import { escapeHtml, formatMonthLabel, formatMoney, shiftMonthKey } from '../../utils/format.js';
import { ICONS } from '../icons.js';
import { store } from '../store.js';

export function renderReports(container, state) {
  const { transactions, categories, monthKey, reportType, privacyHidden } = state;
  const summary = computeMonthlySummary(transactions, monthKey);
  const prevSummary = computeMonthlySummary(transactions, shiftMonthKey(monthKey, -1));
  const breakdown = computeCategoryBreakdown(transactions, categories, monthKey, reportType);
  const series = computeSixMonthSeries(transactions, monthKey);

  const expDiff = summary.expense - prevSummary.expense;
  const expDiffPct = prevSummary.expense > 0 ? Math.round((expDiff / prevSummary.expense) * 100) : null;

  container.innerHTML = `
    <div class="month-bar">
      <button type="button" class="icon-btn" data-month="-1">${ICONS.chevronLeft}</button>
      <strong>${formatMonthLabel(monthKey)}</strong>
      <button type="button" class="icon-btn" data-month="1">${ICONS.chevronRight}</button>
    </div>

    <div class="subtle" style="padding:0 4px;">
      * Báo cáo chỉ tính giao dịch Thu / Chi thông thường (không gồm Sổ nợ & Chuyển ví).
    </div>

    <div class="card">
      <div class="grid-2">
        <div>
          <div class="subtle">Thu nhập</div>
          <div class="money text-green" style="font-size:19px;font-weight:800;">${formatMoney(summary.income, { hidden: privacyHidden })}</div>
        </div>
        <div>
          <div class="subtle">Chi tiêu</div>
          <div class="money text-red" style="font-size:19px;font-weight:800;">${formatMoney(summary.expense, { hidden: privacyHidden })}</div>
          ${expDiffPct !== null && !privacyHidden ? `
            <div class="subtle" style="margin-top:2px;">${expDiff > 0 ? `Tăng ${expDiffPct}%` : expDiff < 0 ? `Giảm ${Math.abs(expDiffPct)}%` : 'Bằng'} tháng trước</div>
          ` : ''}
        </div>
      </div>
    </div>

    <div class="desktop-grid-2" style="display:grid;gap:14px;">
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
            ${breakdown.items.length === 0 ? `<div class="empty-state" style="padding:8px;">Không có dữ liệu tháng này.</div>` : breakdown.items.map((item) => `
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
          <h3 class="card-title">Thu vs Chi (6 tháng)</h3>
          <div class="row" style="font-size:12px;">
            <span class="row" style="gap:4px;"><span class="legend-dot" style="background:var(--accent);"></span>Thu</span>
            <span class="row" style="gap:4px;"><span class="legend-dot" style="background:var(--danger);"></span>Chi</span>
          </div>
        </div>
        ${renderBarChartSvg(series, { hidden: privacyHidden })}
      </div>
    </div>
  `;

  container.querySelectorAll('[data-month]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.patch({ monthKey: shiftMonthKey(monthKey, Number(btn.dataset.month)) });
    });
  });

  container.querySelectorAll('[data-rtype]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.patch({ reportType: btn.dataset.rtype });
    });
  });
}
