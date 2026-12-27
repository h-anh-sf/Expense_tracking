const vndFormatter = new Intl.NumberFormat('vi-VN');

export function formatMoney(amount, { hidden = false, sign = false } = {}) {
  if (hidden) return '••••••';
  const n = Math.round(Number(amount) || 0);
  const abs = vndFormatter.format(Math.abs(n));
  if (n < 0) return `-${abs} ₫`;
  if (sign && n > 0) return `+${abs} ₫`;
  return `${abs} ₫`;
}

export function formatCompactMoney(amount) {
  const n = Math.round(Number(amount) || 0);
  const abs = Math.abs(n);
  const prefix = n < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${prefix}${(abs / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}tỷ`;
  if (abs >= 1_000_000) return `${prefix}${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')}tr`;
  if (abs >= 1_000) return `${prefix}${Math.round(abs / 1_000)}k`;
  return `${prefix}${abs}`;
}

export function currentMonthKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function shiftMonthKey(monthKey, delta) {
  const [yStr, mStr] = String(monthKey).split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
  return currentMonthKey(d);
}

export function formatMonthLabel(monthKey) {
  const [y, m] = String(monthKey).split('-');
  return `Tháng ${Number(m)}/${y}`;
}

export function toMonthKey(isoString) {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return currentMonthKey();
  return currentMonthKey(d);
}

export function toDateInputValue(isoString = new Date().toISOString()) {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return toDateInputValue(new Date().toISOString());
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function dateInputToIso(dateStr) {
  if (!dateStr) return new Date().toISOString();
  const [y, m, d] = dateStr.split('-').map(Number);
  const now = new Date();
  const dt = new Date(y, m - 1, d, now.getHours(), now.getMinutes(), now.getSeconds());
  return dt.toISOString();
}

export function formatDayHeading(dateStr) {
  const today = toDateInputValue(new Date().toISOString());
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = toDateInputValue(yesterdayDate.toISOString());

  if (dateStr === today) return 'Hôm nay';
  if (dateStr === yesterday) return 'Hôm qua';

  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const weekdays = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
  return `${weekdays[dt.getDay()]}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
}

export function formatShortDate(isoOrDate) {
  if (!isoOrDate) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) {
    const [y, m, d] = isoOrDate.split('-');
    return `${d}/${m}/${y}`;
  }
  const dt = new Date(isoOrDate);
  if (Number.isNaN(dt.getTime())) return '';
  const d = String(dt.getDate()).padStart(2, '0');
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  return `${d}/${m}/${dt.getFullYear()}`;
}

export function formatRelativeTime(iso) {
  if (!iso) return 'Chưa từng đồng bộ';
  const ms = Date.now() - Date.parse(iso);
  if (Number.isNaN(ms) || ms < 0) return 'Vừa xong';
  const sec = Math.floor(ms / 1000);
  if (sec < 10) return 'Vừa xong';
  if (sec < 60) return `${sec} giây trước`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} phút trước`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} giờ trước`;
  return formatShortDate(iso);
}

/**
 * Đánh giá biểu thức cộng/trừ đơn giản an toàn cho bàn phím số (KHÔNG dùng eval).
 * VD: "35000+15000-5000" -> 45000
 */
export function evaluateSimpleExpression(expr) {
  const cleaned = String(expr || '').replace(/[^\d+\-]/g, '');
  if (!cleaned) return 0;

  const tokens = cleaned.match(/[+\-]?\d+/g);
  if (!tokens) return 0;

  let total = 0;
  for (const tok of tokens) {
    total += parseInt(tok, 10) || 0;
  }
  return Math.max(0, Math.round(total));
}

/**
 * Định dạng chuỗi số tiền khi đang gõ (có dấu chấm phân cách nghìn).
 * VD: "1000000" -> "1.000.000", "35000+15000" -> "35.000+15.000"
 */
export function formatAmountInput(expr) {
  const cleaned = String(expr || '').replace(/[^\d+\-]/g, '');
  if (!cleaned) return '';
  return cleaned.replace(/\d+/g, (num) => {
    const stripped = num.replace(/^0+(?=\d)/, '');
    return stripped.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  });
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
