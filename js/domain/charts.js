import { escapeHtml, formatCompactMoney, formatMoney } from '../utils/format.js';

/**
 * Biểu đồ Donut vẽ bằng SVG thuần (không CDN, nét trên màn hình Retina iPhone 14).
 */
export function renderDonutChartSvg(items, total, { hidden = false, centerLabel = 'Tổng chi' } = {}) {
  const size = 200;
  const stroke = 28;
  const r = (size - stroke) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const circumference = 2 * Math.PI * r;

  if (!items.length || total <= 0) {
    return `
      <svg viewBox="0 0 ${size} ${size}" width="190" height="190" aria-label="Biểu đồ tròn">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#212c3c" stroke-width="${stroke}" />
        <text x="${cx}" y="${cy - 4}" text-anchor="middle" fill="#64748b" font-size="12">Chưa có dữ liệu</text>
        <text x="${cx}" y="${cy + 16}" text-anchor="middle" fill="#f1f5f9" font-size="14" font-weight="700">0 ₫</text>
      </svg>
    `;
  }

  let offset = 0;
  const segments = items.map((item) => {
    const frac = item.amount / total;
    const len = frac * circumference;
    const seg = `<circle
      cx="${cx}" cy="${cy}" r="${r}"
      fill="none"
      stroke="${escapeHtml(item.color)}"
      stroke-width="${stroke}"
      stroke-dasharray="${len} ${circumference - len}"
      stroke-dashoffset="${-offset}"
      transform="rotate(-90 ${cx} ${cy})"
    />`;
    offset += len;
    return seg;
  });

  const centerText = hidden ? '••••••' : formatCompactMoney(total);

  return `
    <svg viewBox="0 0 ${size} ${size}" width="196" height="196" aria-label="Biểu đồ cơ cấu">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#212c3c" stroke-width="${stroke}" />
      ${segments.join('')}
      <text x="${cx}" y="${cy - 8}" text-anchor="middle" fill="#94a3b8" font-size="11.5">${escapeHtml(centerLabel)}</text>
      <text x="${cx}" y="${cy + 14}" text-anchor="middle" fill="#f1f5f9" font-size="19" font-weight="800">${escapeHtml(centerText)}</text>
    </svg>
  `;
}

/**
 * Biểu đồ cột đôi Thu vs Chi 6 tháng vẽ bằng SVG thuần.
 */
export function renderBarChartSvg(series, { hidden = false } = {}) {
  const width = 420;
  const height = 210;
  const padL = 12;
  const padR = 12;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = Math.max(
    1,
    ...series.map((d) => Math.max(d.income, d.expense))
  );

  const groupW = plotW / series.length;
  const barW = Math.min(18, groupW * 0.28);
  const gap = 5;

  const gridLines = [0, 0.5, 1].map((t) => {
    const y = padT + plotH * (1 - t);
    return `<line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="rgba(148,163,184,0.12)" stroke-dasharray="${t === 0 ? '' : '3 3'}" />`;
  });

  const bars = series.map((d, i) => {
    const cx = padL + groupW * i + groupW / 2;
    const incH = (d.income / maxVal) * plotH;
    const expH = (d.expense / maxVal) * plotH;
    const incY = padT + plotH - incH;
    const expY = padT + plotH - expH;

    const title = hidden
      ? d.label
      : `${d.label}: Thu ${formatMoney(d.income)} | Chi ${formatMoney(d.expense)}`;

    return `
      <g>
        <title>${escapeHtml(title)}</title>
        <rect x="${cx - barW - gap / 2}" y="${incY}" width="${barW}" height="${Math.max(incH, 2)}" rx="4" fill="#22c55e" opacity="0.92" />
        <rect x="${cx + gap / 2}" y="${expY}" width="${barW}" height="${Math.max(expH, 2)}" rx="4" fill="#ef4444" opacity="0.9" />
        <text x="${cx}" y="${height - 12}" text-anchor="middle" fill="#94a3b8" font-size="11.5" font-weight="600">${escapeHtml(d.label)}</text>
      </g>
    `;
  });

  return `
    <svg viewBox="0 0 ${width} ${height}" width="100%" height="auto" style="max-height:220px;" aria-label="Biểu đồ Thu Chi 6 tháng">
      ${gridLines.join('')}
      ${bars.join('')}
    </svg>
  `;
}
