import { shiftMonthKey, toDateInputValue, toMonthKey } from '../utils/format.js';

/**
 * Số dư ví dẫn xuất (Derived Balance) — không bao giờ bị lệch khi sync offline:
 * - Tăng ví W: income, transfer (to_wallet_id === W), debt_borrow, debt_collect
 * - Giảm ví W: expense, transfer (wallet_id === W), debt_lend, debt_repay
 */
export function computeWalletBalance(wallet, transactions) {
  let balance = Math.round(Number(wallet.initial_balance) || 0);
  const wId = wallet.id;

  for (const tx of transactions) {
    if (tx.deleted_at) continue;
    const amt = Math.round(Number(tx.amount) || 0);
    switch (tx.type) {
      case 'income':
      case 'debt_borrow':
      case 'debt_collect':
        if (tx.wallet_id === wId) balance += amt;
        break;
      case 'expense':
      case 'debt_lend':
      case 'debt_repay':
        if (tx.wallet_id === wId) balance -= amt;
        break;
      case 'transfer':
        if (tx.wallet_id === wId) balance -= amt;
        if (tx.to_wallet_id === wId) balance += amt;
        break;
      default:
        break;
    }
  }
  return balance;
}

export function computeTotalBalance(wallets, transactions) {
  let total = 0;
  for (const w of wallets) {
    if (w.deleted_at || w.is_archived) continue;
    total += computeWalletBalance(w, transactions);
  }
  return total;
}

/**
 * Tóm tắt Thu / Chi theo tháng.
 * Giao dịch sổ nợ (debt_*) KHÔNG tính vào báo cáo Thu/Chi hàng tháng.
 */
export function computeMonthlySummary(transactions, monthKey) {
  let income = 0;
  let expense = 0;

  for (const tx of transactions) {
    if (tx.deleted_at) continue;
    if (toMonthKey(tx.occurred_at) !== monthKey) continue;
    const amt = Math.round(Number(tx.amount) || 0);
    if (tx.type === 'income') income += amt;
    else if (tx.type === 'expense') expense += amt;
  }

  return {
    income,
    expense,
    net: income - expense,
  };
}

/**
 * Tính tiền dư (Thu - Chi) tích lũy của tất cả các tháng TRƯỚC monthKey.
 * Không ảnh hưởng số dư ví thật và không nhân đôi trong Báo cáo năm.
 */
export function computeCarryOverBalance(transactions, monthKey) {
  let incomeBefore = 0;
  let expenseBefore = 0;

  for (const tx of transactions) {
    if (tx.deleted_at) continue;
    const txMonth = toMonthKey(tx.occurred_at);
    if (txMonth >= monthKey) continue;
    const amt = Math.round(Number(tx.amount) || 0);
    if (tx.type === 'income') incomeBefore += amt;
    else if (tx.type === 'expense') expenseBefore += amt;
  }

  return Math.max(0, incomeBefore - expenseBefore);
}

export function computeCategoryBreakdown(transactions, categories, monthKey, type = 'expense') {
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const totals = new Map();
  let grandTotal = 0;

  for (const tx of transactions) {
    if (tx.deleted_at || tx.type !== type) continue;
    if (toMonthKey(tx.occurred_at) !== monthKey) continue;
    const amt = Math.round(Number(tx.amount) || 0);
    if (amt <= 0) continue;
    const key = tx.category_id || '__uncategorized__';
    totals.set(key, (totals.get(key) || 0) + amt);
    grandTotal += amt;
  }

  const items = [];
  for (const [id, amount] of totals.entries()) {
    const cat = catMap.get(id);
    items.push({
      id,
      name: cat?.name || 'Khác',
      icon: cat?.icon || '🧾',
      color: cat?.color || '#64748B',
      amount,
      percent: grandTotal > 0 ? (amount / grandTotal) * 100 : 0,
    });
  }

  items.sort((a, b) => b.amount - a.amount);
  return { total: grandTotal, items };
}

export function computeSixMonthSeries(transactions, anchorMonthKey) {
  const series = [];
  for (let i = -5; i <= 0; i++) {
    const mKey = shiftMonthKey(anchorMonthKey, i);
    const { income, expense } = computeMonthlySummary(transactions, mKey);
    const [, m] = mKey.split('-');
    series.push({
      monthKey: mKey,
      label: `T${Number(m)}`,
      income,
      expense,
    });
  }
  return series;
}

export function computeYearlySummary(transactions, yearStr) {
  const yPrefix = `${yearStr}-`;
  let income = 0;
  let expense = 0;

  for (const tx of transactions) {
    if (tx.deleted_at) continue;
    if (!toMonthKey(tx.occurred_at).startsWith(yPrefix)) continue;
    const amt = Math.round(Number(tx.amount) || 0);
    if (tx.type === 'income') income += amt;
    else if (tx.type === 'expense') expense += amt;
  }

  return { income, expense, net: income - expense };
}

export function computeYearlySeries(transactions, yearStr) {
  const series = [];
  for (let m = 1; m <= 12; m++) {
    const mKey = `${yearStr}-${String(m).padStart(2, '0')}`;
    const { income, expense } = computeMonthlySummary(transactions, mKey);
    series.push({
      monthKey: mKey,
      label: `T${m}`,
      income,
      expense,
    });
  }
  return series;
}

export function computeYearlyCategoryBreakdown(transactions, categories, yearStr, type = 'expense') {
  const yPrefix = `${yearStr}-`;
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const totals = new Map();
  let grandTotal = 0;

  for (const tx of transactions) {
    if (tx.deleted_at || tx.type !== type) continue;
    if (!toMonthKey(tx.occurred_at).startsWith(yPrefix)) continue;
    const amt = Math.round(Number(tx.amount) || 0);
    if (amt <= 0) continue;
    const key = tx.category_id || '__uncategorized__';
    totals.set(key, (totals.get(key) || 0) + amt);
    grandTotal += amt;
  }

  const items = [];
  for (const [id, amount] of totals.entries()) {
    const cat = catMap.get(id);
    items.push({
      id,
      name: cat?.name || 'Khác',
      icon: cat?.icon || '🧾',
      color: cat?.color || '#64748B',
      amount,
      percent: grandTotal > 0 ? (amount / grandTotal) * 100 : 0,
    });
  }

  items.sort((a, b) => b.amount - a.amount);
  return { total: grandTotal, items };
}

/**
 * Trạng thái khoản nợ (tính dẫn xuất từ các giao dịch debt_collect / debt_repay).
 */
export function computeDebtStatus(debt, transactions) {
  const repayType = debt.type === 'lend' ? 'debt_collect' : 'debt_repay';
  const payments = transactions
    .filter((t) => !t.deleted_at && t.debt_id === debt.id && t.type === repayType)
    .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at));

  const paid = payments.reduce((sum, t) => sum + Math.round(Number(t.amount) || 0), 0);
  const principal = Math.round(Number(debt.principal_amount) || 0);
  const remaining = Math.max(0, principal - paid);
  const progress = principal > 0 ? Math.min(100, (paid / principal) * 100) : 100;

  let status = 'open';
  if (remaining === 0) status = 'settled';
  else if (paid > 0) status = 'partial';

  const todayStr = toDateInputValue(new Date().toISOString());
  const isOverdue = remaining > 0 && Boolean(debt.due_date) && debt.due_date < todayStr;

  return {
    principal,
    paid,
    remaining,
    progress,
    status,
    isOverdue,
    payments,
  };
}

export function computeDebtSummary(debts, transactions) {
  let totalLendRemaining = 0;
  let totalBorrowRemaining = 0;
  let overdueCount = 0;

  for (const debt of debts) {
    if (debt.deleted_at) continue;
    const st = computeDebtStatus(debt, transactions);
    if (debt.type === 'lend') totalLendRemaining += st.remaining;
    else totalBorrowRemaining += st.remaining;
    if (st.isOverdue) overdueCount += 1;
  }

  return {
    totalLendRemaining,
    totalBorrowRemaining,
    netDebt: totalLendRemaining - totalBorrowRemaining,
    overdueCount,
  };
}

export function computeBudgetProgress(budget, transactions, monthKey) {
  let spent = 0;
  for (const tx of transactions) {
    if (tx.deleted_at || tx.type !== 'expense') continue;
    if (toMonthKey(tx.occurred_at) !== monthKey) continue;
    if (budget.category_id && tx.category_id !== budget.category_id) continue;
    if (budget.wallet_id && tx.wallet_id !== budget.wallet_id) continue;
    spent += Math.round(Number(tx.amount) || 0);
  }

  const limit = Math.max(0, Math.round(Number(budget.amount_limit) || 0));
  const percent = limit > 0 ? (spent / limit) * 100 : 0;
  let state = 'ok';
  if (percent >= 100) state = 'exceeded';
  else if (percent >= 80) state = 'warning';

  return {
    spent,
    limit,
    remaining: limit - spent,
    percent,
    state,
  };
}
