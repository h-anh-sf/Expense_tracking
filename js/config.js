export const APP_NAME = 'Expense tracking';
export const APP_VERSION = '1.0.0';
export const DB_NAME = 'expense_tracking_db';
export const DB_VERSION = 1;

export const ENTITY_NAMES = ['wallets', 'categories', 'debts', 'transactions', 'budgets'];

// Các trường mặc định được mã hóa E2EE (Mức 2) khi bật mật khẩu mã hóa
export const SENSITIVE_FIELDS = {
  wallets: ['name'],        // chỉ mã hóa khi người dùng bật "Mã hóa tên ví & danh mục"
  categories: ['name'],     // chỉ mã hóa khi người dùng bật "Mã hóa tên ví & danh mục"
  debts: ['person_name', 'phone', 'note'],
  transactions: ['note'],
  budgets: [],
};

export const ALWAYS_ENCRYPT_ENTITIES = new Set(['debts', 'transactions']);

export const WALLET_TYPES = [
  { value: 'cash', label: 'Tiền mặt', icon: '💵', color: '#22C55E' },
  { value: 'bank', label: 'Ngân hàng', icon: '🏦', color: '#38BDF8' },
  { value: 'ewallet', label: 'Ví điện tử', icon: '📱', color: '#A78BFA' },
  { value: 'credit', label: 'Thẻ tín dụng', icon: '💳', color: '#F59E0B' },
];

export const COLOR_SWATCHES = [
  '#22C55E', '#10B981', '#38BDF8', '#3B82F6',
  '#A78BFA', '#EC4899', '#EF4444', '#F97316',
  '#F59E0B', '#EAB308', '#14B8A6', '#64748B',
];

export const ICON_SWATCHES = [
  '🍜', '☕', '🛒', '🚗', '⛽', '🏠', '💡', '📱',
  '🎬', '💊', '📚', '🎁', '✈️', '👕', '🐶', '💼',
  '💰', '📈', '🏦', '💳', '💵', '🤝', '🧾', '⭐',
];
