import { getAll, getByKey, put, runTransaction } from './idb.js';
import { uuidv4 } from '../utils/uuid.js';

let onMutationCallback = null;

export function setOnMutation(fn) {
  onMutationCallback = fn;
}

function notifyMutation() {
  if (typeof onMutationCallback === 'function') {
    onMutationCallback();
  }
}

async function saveWithQueue(entity, record) {
  const now = new Date().toISOString();
  const full = {
    ...record,
    id: record.id || uuidv4(),
    updated_at: now,
    deleted_at: record.deleted_at || '',
  };

  await runTransaction([entity, 'sync_queue'], 'readwrite', (tx) => {
    tx.objectStore(entity).put(full);
    tx.objectStore('sync_queue').put({
      key: `${entity}:${full.id}`,
      entity,
      record_id: full.id,
      operation: full.deleted_at ? 'delete' : 'upsert',
      updated_at: now,
      retry_count: 0,
      last_error: '',
    });
  });

  notifyMutation();
  return full;
}

async function softDeleteWithQueue(entity, id) {
  const existing = await getByKey(entity, id);
  if (!existing) return null;
  const now = new Date().toISOString();
  const updated = {
    ...existing,
    updated_at: now,
    deleted_at: now,
  };
  await runTransaction([entity, 'sync_queue'], 'readwrite', (tx) => {
    tx.objectStore(entity).put(updated);
    tx.objectStore('sync_queue').put({
      key: `${entity}:${id}`,
      entity,
      record_id: id,
      operation: 'delete',
      updated_at: now,
      retry_count: 0,
      last_error: '',
    });
  });
  notifyMutation();
  return updated;
}

export async function getActiveRecords(entity) {
  const all = await getAll(entity);
  return all.filter((r) => !r.deleted_at);
}

export const walletsRepo = {
  getAll: () => getActiveRecords('wallets'),
  save: (data) => saveWithQueue('wallets', {
    currency: 'VND',
    initial_balance: 0,
    icon: '💵',
    color: '#22C55E',
    is_archived: 0,
    ...data,
    initial_balance: Math.round(Number(data.initial_balance) || 0),
    is_archived: data.is_archived ? 1 : 0,
  }),
  remove: (id) => softDeleteWithQueue('wallets', id),
};

export const categoriesRepo = {
  getAll: () => getActiveRecords('categories'),
  save: (data) => saveWithQueue('categories', {
    type: 'expense',
    icon: '🧾',
    color: '#64748B',
    parent_id: '',
    sort_order: 99,
    is_default: 0,
    ...data,
    parent_id: data.parent_id ? String(data.parent_id) : '',
    sort_order: Math.round(Number(data.sort_order) || 99),
    is_default: data.is_default ? 1 : 0,
  }),
  remove: (id) => softDeleteWithQueue('categories', id),
};

export const transactionsRepo = {
  getAll: () => getActiveRecords('transactions'),
  save: (data) => {
    const now = new Date().toISOString();
    return saveWithQueue('transactions', {
      to_wallet_id: '',
      category_id: '',
      debt_id: '',
      note: '',
      occurred_at: now,
      created_at: now,
      ...data,
      amount: Math.max(0, Math.round(Number(data.amount) || 0)),
    });
  },
  remove: (id) => softDeleteWithQueue('transactions', id),
};

export const debtsRepo = {
  getAll: () => getActiveRecords('debts'),
  /**
   * Tạo khoản nợ mới kèm giao dịch tự động gắn vào ví để số dư ví luôn chính xác.
   */
  async createWithTransaction(debtData) {
    const now = new Date().toISOString();
    const debtId = debtData.id || uuidv4();
    const txId = uuidv4();
    const amount = Math.max(0, Math.round(Number(debtData.principal_amount) || 0));

    const debt = {
      id: debtId,
      type: debtData.type === 'borrow' ? 'borrow' : 'lend',
      person_name: String(debtData.person_name || '').trim(),
      phone: String(debtData.phone || '').trim(),
      wallet_id: debtData.wallet_id,
      principal_amount: amount,
      note: String(debtData.note || '').trim(),
      started_at: debtData.started_at || now,
      due_date: debtData.due_date || '',
      created_at: now,
      updated_at: now,
      deleted_at: '',
    };

    const txRecord = {
      id: txId,
      wallet_id: debt.wallet_id,
      to_wallet_id: '',
      category_id: '',
      debt_id: debt.id,
      type: debt.type === 'lend' ? 'debt_lend' : 'debt_borrow',
      amount,
      note: debt.note || (debt.type === 'lend' ? `Cho vay: ${debt.person_name}` : `Đi vay: ${debt.person_name}`),
      occurred_at: debt.started_at,
      created_at: now,
      updated_at: now,
      deleted_at: '',
    };

    await runTransaction(['debts', 'transactions', 'sync_queue'], 'readwrite', (tx) => {
      tx.objectStore('debts').put(debt);
      tx.objectStore('transactions').put(txRecord);
      tx.objectStore('sync_queue').put({
        key: `debts:${debt.id}`,
        entity: 'debts',
        record_id: debt.id,
        operation: 'upsert',
        updated_at: now,
        retry_count: 0,
        last_error: '',
      });
      tx.objectStore('sync_queue').put({
        key: `transactions:${txRecord.id}`,
        entity: 'transactions',
        record_id: txRecord.id,
        operation: 'upsert',
        updated_at: now,
        retry_count: 0,
        last_error: '',
      });
    });

    notifyMutation();
    return { debt, transaction: txRecord };
  },
  update: (data) => saveWithQueue('debts', data),
  /**
   * Ghi nhận 1 lần thu nợ (với khoản cho vay) hoặc trả nợ (với khoản đi vay) — hỗ trợ trả từng phần & khác ví.
   */
  async recordPayment({ debt, walletId, amount, note, occurredAt }) {
    const now = new Date().toISOString();
    const txType = debt.type === 'lend' ? 'debt_collect' : 'debt_repay';
    const defaultNote = debt.type === 'lend'
      ? `Thu nợ từ ${debt.person_name}`
      : `Trả nợ cho ${debt.person_name}`;

    return transactionsRepo.save({
      wallet_id: walletId,
      debt_id: debt.id,
      type: txType,
      amount: Math.max(0, Math.round(Number(amount) || 0)),
      note: String(note || '').trim() || defaultNote,
      occurred_at: occurredAt || now,
    });
  },
  /**
   * Xóa mềm khoản nợ kèm toàn bộ giao dịch liên quan để số dư ví luôn đúng.
   */
  async removeWithTransactions(debtId) {
    const debt = await getByKey('debts', debtId);
    if (!debt) return;
    const allTx = await getAll('transactions');
    const linked = allTx.filter((t) => t.debt_id === debtId && !t.deleted_at);
    const now = new Date().toISOString();

    await runTransaction(['debts', 'transactions', 'sync_queue'], 'readwrite', (tx) => {
      tx.objectStore('debts').put({ ...debt, updated_at: now, deleted_at: now });
      tx.objectStore('sync_queue').put({
        key: `debts:${debtId}`,
        entity: 'debts',
        record_id: debtId,
        operation: 'delete',
        updated_at: now,
        retry_count: 0,
        last_error: '',
      });
      for (const item of linked) {
        tx.objectStore('transactions').put({ ...item, updated_at: now, deleted_at: now });
        tx.objectStore('sync_queue').put({
          key: `transactions:${item.id}`,
          entity: 'transactions',
          record_id: item.id,
          operation: 'delete',
          updated_at: now,
          retry_count: 0,
          last_error: '',
        });
      }
    });

    notifyMutation();
  },
};

export const budgetsRepo = {
  getAll: () => getActiveRecords('budgets'),
  save: (data) => saveWithQueue('budgets', {
    category_id: '',
    wallet_id: '',
    month: 'ALL',
    ...data,
    amount_limit: Math.max(0, Math.round(Number(data.amount_limit) || 0)),
  }),
  remove: (id) => softDeleteWithQueue('budgets', id),
};

export const syncQueueRepo = {
  getAll: () => getAll('sync_queue'),
  count: async () => (await getAll('sync_queue')).length,
};

export const metaRepo = {
  async get(key, fallback = null) {
    const row = await getByKey('sync_meta', key);
    return row ? row.value : fallback;
  },
  async set(key, value) {
    return put('sync_meta', { key, value });
  },
};
