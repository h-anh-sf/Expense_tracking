export function createSchema(db) {
  if (!db.objectStoreNames.contains('wallets')) {
    db.createObjectStore('wallets', { keyPath: 'id' });
  }
  if (!db.objectStoreNames.contains('categories')) {
    db.createObjectStore('categories', { keyPath: 'id' });
  }
  if (!db.objectStoreNames.contains('debts')) {
    db.createObjectStore('debts', { keyPath: 'id' });
  }
  if (!db.objectStoreNames.contains('transactions')) {
    const txStore = db.createObjectStore('transactions', { keyPath: 'id' });
    txStore.createIndex('wallet_id', 'wallet_id', { unique: false });
    txStore.createIndex('debt_id', 'debt_id', { unique: false });
    txStore.createIndex('occurred_at', 'occurred_at', { unique: false });
  }
  if (!db.objectStoreNames.contains('budgets')) {
    db.createObjectStore('budgets', { keyPath: 'id' });
  }
  if (!db.objectStoreNames.contains('sync_queue')) {
    // key = `${entity}:${record_id}` để gom nhiều lần sửa liên tiếp thành 1 mục chờ
    db.createObjectStore('sync_queue', { keyPath: 'key' });
  }
  if (!db.objectStoreNames.contains('sync_meta')) {
    db.createObjectStore('sync_meta', { keyPath: 'key' });
  }
}
