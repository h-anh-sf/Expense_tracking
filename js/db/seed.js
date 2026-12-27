import { getAll, getByKey, put, runTransaction } from './idb.js';

const DEFAULT_WALLET = {
  id: 'w-default-cash',
  name: 'Tiền mặt',
  type: 'cash',
  currency: 'VND',
  initial_balance: 0,
  icon: '💵',
  color: '#22C55E',
  is_archived: 0,
};

const DEFAULT_CATEGORIES = [
  // Chi tiêu
  { id: 'c-food', name: 'Ăn uống', type: 'expense', icon: '🍜', color: '#F97316', sort_order: 1 },
  { id: 'c-coffee', name: 'Cà phê', type: 'expense', icon: '☕', color: '#EAB308', sort_order: 2 },
  { id: 'c-transport', name: 'Di chuyển', type: 'expense', icon: '🚗', color: '#38BDF8', sort_order: 3 },
  { id: 'c-shopping', name: 'Mua sắm', type: 'expense', icon: '🛒', color: '#EC4899', sort_order: 4 },
  { id: 'c-bills', name: 'Hóa đơn', type: 'expense', icon: '💡', color: '#F59E0B', sort_order: 5 },
  { id: 'c-home', name: 'Nhà cửa', type: 'expense', icon: '🏠', color: '#14B8A6', sort_order: 6 },
  { id: 'c-fun', name: 'Giải trí', type: 'expense', icon: '🎬', color: '#A78BFA', sort_order: 7 },
  { id: 'c-health', name: 'Sức khỏe', type: 'expense', icon: '💊', color: '#EF4444', sort_order: 8 },
  { id: 'c-edu', name: 'Giáo dục', type: 'expense', icon: '📚', color: '#3B82F6', sort_order: 9 },
  { id: 'c-other-exp', name: 'Chi khác', type: 'expense', icon: '🧾', color: '#64748B', sort_order: 10 },

  // Thu nhập
  { id: 'c-salary', name: 'Lương', type: 'income', icon: '💰', color: '#22C55E', sort_order: 1 },
  { id: 'c-bonus', name: 'Thưởng', type: 'income', icon: '🎁', color: '#10B981', sort_order: 2 },
  { id: 'c-invest', name: 'Đầu tư', type: 'income', icon: '📈', color: '#38BDF8', sort_order: 3 },
  { id: 'c-other-inc', name: 'Thu khác', type: 'income', icon: '⭐', color: '#A78BFA', sort_order: 4 },
];

export async function seedIfEmpty() {
  const seeded = await getByKey('sync_meta', 'initial_seeded');
  if (seeded?.value === '1') return;

  const existingWallets = await getAll('wallets');
  const existingCats = await getAll('categories');
  const now = new Date().toISOString();

  if (existingWallets.length === 0 || existingCats.length === 0) {
    await runTransaction(['wallets', 'categories'], 'readwrite', (tx) => {
      if (existingWallets.length === 0) {
        tx.objectStore('wallets').put({
          ...DEFAULT_WALLET,
          updated_at: now,
          deleted_at: '',
        });
      }
      if (existingCats.length === 0) {
        const catStore = tx.objectStore('categories');
        for (const cat of DEFAULT_CATEGORIES) {
          catStore.put({
            ...cat,
            is_default: 1,
            updated_at: now,
            deleted_at: '',
          });
        }
      }
    });
  }

  await put('sync_meta', { key: 'initial_seeded', value: '1' });
}
