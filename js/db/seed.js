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

// Cấu trúc danh mục dạng cây (Cha -> Con) giống Money Lover
const DEFAULT_CATEGORIES = [
  // === 1. ĂN UỐNG ===
  { id: 'c-food', name: 'Ăn uống', type: 'expense', icon: '🍜', color: '#F97316', parent_id: '', sort_order: 10 },
  { id: 'c-coffee', name: 'Cà phê / Trà sữa', type: 'expense', icon: '☕', color: '#EAB308', parent_id: 'c-food', sort_order: 11 },
  { id: 'c-food-groceries', name: 'Đi chợ / Siêu thị', type: 'expense', icon: '🥬', color: '#22C55E', parent_id: 'c-food', sort_order: 12 },
  { id: 'c-food-eatout', name: 'Ăn ngoài / Nhà hàng', type: 'expense', icon: '🍽️', color: '#FB923C', parent_id: 'c-food', sort_order: 13 },

  // === 2. HÓA ĐƠN ===
  { id: 'c-bills', name: 'Hóa đơn', type: 'expense', icon: '🧾', color: '#F59E0B', parent_id: '', sort_order: 20 },
  { id: 'c-bill-rent', name: 'Thuê nhà', type: 'expense', icon: '🏠', color: '#14B8A6', parent_id: 'c-bills', sort_order: 21 },
  { id: 'c-bill-water', name: 'Hóa đơn nước', type: 'expense', icon: '💧', color: '#38BDF8', parent_id: 'c-bills', sort_order: 22 },
  { id: 'c-bill-phone', name: 'Hóa đơn điện thoại', type: 'expense', icon: '📱', color: '#EF4444', parent_id: 'c-bills', sort_order: 23 },
  { id: 'c-bill-electric', name: 'Hóa đơn điện', type: 'expense', icon: '💡', color: '#EAB308', parent_id: 'c-bills', sort_order: 24 },
  { id: 'c-bill-gas', name: 'Hóa đơn gas', type: 'expense', icon: '🔥', color: '#F97316', parent_id: 'c-bills', sort_order: 25 },
  { id: 'c-bill-internet', name: 'Internet / WiFi', type: 'expense', icon: '🌐', color: '#3B82F6', parent_id: 'c-bills', sort_order: 26 },

  // === 3. DI CHUYỂN ===
  { id: 'c-transport', name: 'Di chuyển', type: 'expense', icon: '🚗', color: '#38BDF8', parent_id: '', sort_order: 30 },
  { id: 'c-trans-fuel', name: 'Xăng xe', type: 'expense', icon: '⛽', color: '#F97316', parent_id: 'c-transport', sort_order: 31 },
  { id: 'c-trans-parking', name: 'Gửi xe / Cầu đường', type: 'expense', icon: '🅿️', color: '#64748B', parent_id: 'c-transport', sort_order: 32 },
  { id: 'c-trans-taxi', name: 'Grab / Taxi', type: 'expense', icon: '🚕', color: '#EAB308', parent_id: 'c-transport', sort_order: 33 },
  { id: 'c-trans-maint', name: 'Bảo dưỡng / Sửa xe', type: 'expense', icon: '🔧', color: '#94A3B8', parent_id: 'c-transport', sort_order: 34 },

  // === 4. MUA SẮM ===
  { id: 'c-shopping', name: 'Mua sắm', type: 'expense', icon: '🛒', color: '#EC4899', parent_id: '', sort_order: 40 },
  { id: 'c-shop-clothes', name: 'Quần áo / Giày dép', type: 'expense', icon: '👕', color: '#F472B6', parent_id: 'c-shopping', sort_order: 41 },
  { id: 'c-shop-tech', name: 'Đồ điện tử', type: 'expense', icon: '💻', color: '#60A5FA', parent_id: 'c-shopping', sort_order: 42 },
  { id: 'c-shop-personal', name: 'Đồ cá nhân', type: 'expense', icon: '🧴', color: '#A78BFA', parent_id: 'c-shopping', sort_order: 43 },

  // === 5. NHÀ CỬA ===
  { id: 'c-home', name: 'Nhà cửa', type: 'expense', icon: '🏡', color: '#14B8A6', parent_id: '', sort_order: 50 },
  { id: 'c-home-repair', name: 'Sửa chữa / Bảo trì', type: 'expense', icon: '🛠️', color: '#64748B', parent_id: 'c-home', sort_order: 51 },
  { id: 'c-home-furn', name: 'Nội thất / Gia dụng', type: 'expense', icon: '🛋️', color: '#2DD4BF', parent_id: 'c-home', sort_order: 52 },

  // === 6. QUÀ TẶNG ===
  { id: 'c-gifts', name: 'Quà tặng', type: 'expense', icon: '🎁', color: '#F43F5E', parent_id: '', sort_order: 60 },
  { id: 'c-gift-bday', name: 'Sinh nhật / Lễ Tết', type: 'expense', icon: '🎂', color: '#EC4899', parent_id: 'c-gifts', sort_order: 61 },
  { id: 'c-gift-wedding', name: 'Hiếu hỉ / Đám tiệc', type: 'expense', icon: '💌', color: '#EF4444', parent_id: 'c-gifts', sort_order: 62 },
  { id: 'c-gift-charity', name: 'Từ thiện / Ủng hộ', type: 'expense', icon: '🤝', color: '#22C55E', parent_id: 'c-gifts', sort_order: 63 },

  // === 7. CHI PHÍ KHÁC ===
  { id: 'c-other-exp', name: 'Chi phí khác', type: 'expense', icon: '📦', color: '#64748B', parent_id: '', sort_order: 70 },
  { id: 'c-fun', name: 'Giải trí', type: 'expense', icon: '🎬', color: '#A78BFA', parent_id: 'c-other-exp', sort_order: 71 },
  { id: 'c-health', name: 'Sức khỏe', type: 'expense', icon: '💊', color: '#EF4444', parent_id: 'c-other-exp', sort_order: 72 },
  { id: 'c-edu', name: 'Giáo dục', type: 'expense', icon: '📚', color: '#3B82F6', parent_id: 'c-other-exp', sort_order: 73 },

  // === THU NHẬP ===
  { id: 'c-salary', name: 'Lương', type: 'income', icon: '💰', color: '#22C55E', parent_id: '', sort_order: 10 },
  { id: 'c-bonus', name: 'Thưởng', type: 'income', icon: '🎁', color: '#10B981', parent_id: '', sort_order: 20 },
  { id: 'c-invest', name: 'Đầu tư', type: 'income', icon: '📈', color: '#38BDF8', parent_id: '', sort_order: 30 },
  { id: 'c-other-inc', name: 'Thu khác', type: 'income', icon: '⭐', color: '#A78BFA', parent_id: '', sort_order: 40 },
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

/**
 * Nâng cấp danh mục cũ lên cấu trúc cây cha->con kiểu Money Lover (chạy 1 lần).
 * Giữ nguyên toàn bộ ID cũ để KHÔNG mất liên kết với giao dịch đã lưu,
 * đồng thời đưa các thay đổi vào sync_queue để đồng bộ lên Google Sheets.
 */
export async function upgradeCategoryTree() {
  const upgraded = await getByKey('sync_meta', 'category_tree_v1');
  if (upgraded?.value === '1') return;

  const existingCats = await getAll('categories');
  const existingMap = new Map(existingCats.map((c) => [c.id, c]));
  const now = new Date().toISOString();

  await runTransaction(['categories', 'sync_queue'], 'readwrite', (tx) => {
    const catStore = tx.objectStore('categories');
    const qStore = tx.objectStore('sync_queue');

    for (const def of DEFAULT_CATEGORIES) {
      const existing = existingMap.get(def.id);
      if (!existing) {
        const created = {
          ...def,
          is_default: 1,
          updated_at: now,
          deleted_at: '',
        };
        catStore.put(created);
        qStore.put({
          key: `categories:${created.id}`,
          entity: 'categories',
          record_id: created.id,
          operation: 'upsert',
          updated_at: now,
          retry_count: 0,
          last_error: '',
        });
      } else if (!existing.parent_id && def.parent_id) {
        // Gắn parent_id cho các danh mục mặc định cũ (VD: Cà phê -> Ăn uống, Giải trí -> Chi phí khác)
        const updated = {
          ...existing,
          parent_id: def.parent_id,
          sort_order: def.sort_order,
          updated_at: now,
        };
        catStore.put(updated);
        qStore.put({
          key: `categories:${updated.id}`,
          entity: 'categories',
          record_id: updated.id,
          operation: 'upsert',
          updated_at: now,
          retry_count: 0,
          last_error: '',
        });
      }
    }
  });

  await put('sync_meta', { key: 'category_tree_v1', value: '1' });
}
