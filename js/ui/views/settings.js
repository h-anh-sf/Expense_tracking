import { ENTITY_NAMES } from '../../config.js';
import { clearAllStores, getAll, runTransaction } from '../../db/idb.js';
import { metaRepo, syncQueueRepo } from '../../db/repos.js';
import { seedIfEmpty } from '../../db/seed.js';
import { clearCryptoCache } from '../../utils/crypto.js';
import { escapeHtml, formatRelativeTime } from '../../utils/format.js';
import {
  disablePin,
  getPinConfig,
  setAutoLockMinutes,
  setPin,
  showLockScreen,
} from '../lockScreen.js';
import { store } from '../store.js';
import { showToast } from '../toast.js';

export async function renderSettings(container, state, { onNavigate, syncEngine }) {
  const [cfg, pinCfg, queueItems] = await Promise.all([
    syncEngine.getConfig(),
    getPinConfig(),
    syncQueueRepo.getAll(),
  ]);

  container.innerHTML = `
    <div class="card" style="padding:8px 12px;">
      <div class="subtle" style="padding:6px 8px;">Quản lý</div>
      <button type="button" class="menu-item" data-nav="reports"><strong>📊 Báo cáo & Biểu đồ</strong><span class="subtle">→</span></button>
      <button type="button" class="menu-item" data-nav="wallets"><strong>👛 Quản lý ví</strong><span class="subtle">${state.wallets.length} ví →</span></button>
      <button type="button" class="menu-item" data-nav="categories"><strong>🏷️ Danh mục Thu / Chi</strong><span class="subtle">${state.categories.length} mục →</span></button>
      <button type="button" class="menu-item" data-nav="budgets"><strong>🎯 Ngân sách tháng</strong><span class="subtle">${state.budgets.length} mục →</span></button>
    </div>

    <div class="card col" style="gap:12px;">
      <div class="row-between">
        <h3 class="card-title">Đồng bộ Google Sheets (E2EE Mức 2)</h3>
        <span class="badge ${state.syncStatus.state === 'ok' ? 'badge-ok' : state.syncStatus.state === 'error' ? 'badge-err' : 'badge-warn'}">${escapeHtml(state.syncStatus.message)}</span>
      </div>
      <div class="subtle">
        Lần đồng bộ gần nhất: <strong>${formatRelativeTime(state.syncStatus.lastSyncedAt)}</strong> ·
        Chờ đẩy: <strong>${queueItems.length}</strong> thay đổi.
      </div>
      <div class="subtle" style="background:var(--surface-2);padding:10px;border-radius:10px;">
        🔒 Mọi thông tin cấu hình bên dưới chỉ lưu <strong>cục bộ trên thiết bị này</strong>, không bao giờ nằm trong mã nguồn GitHub Pages.
      </div>

      <div class="field">
        <label>Google Apps Script Web App URL</label>
        <input class="input mono" type="url" data-sync="webAppUrl" placeholder="https://script.google.com/macros/s/.../exec" value="${escapeHtml(cfg.webAppUrl)}" />
      </div>
      <div class="field">
        <label>SYNC_TOKEN (trong Script Properties)</label>
        <input class="input mono" type="password" data-sync="token" placeholder="Dán SYNC_TOKEN..." value="${escapeHtml(cfg.token)}" />
      </div>
      <div class="field">
        <label>Mật khẩu mã hóa E2EE (AES-GCM 256-bit)</label>
        <input class="input mono" type="password" data-sync="e2eePassphrase" placeholder="Dùng cùng 1 mật khẩu trên iPhone 14 & PC" value="${escapeHtml(cfg.e2eePassphrase)}" />
        <span class="subtle">Mã hóa ghi chú giao dịch, tên người vay, SĐT và ghi chú nợ trước khi gửi lên Google Sheets.</span>
      </div>
      <label class="row subtle" style="cursor:pointer;">
        <input type="checkbox" data-sync="encryptNames" ${cfg.encryptNames ? 'checked' : ''} />
        Mã hóa thêm cả tên Ví và tên Danh mục trên Sheets
      </label>
      <label class="row subtle" style="cursor:pointer;">
        <input type="checkbox" data-sync="autoSync" ${cfg.autoSync ? 'checked' : ''} />
        Tự động đồng bộ khi có thay đổi hoặc có mạng lại
      </label>

      <div class="grid-2">
        <button type="button" class="btn btn-primary" data-action="save-sync">Lưu cấu hình</button>
        <button type="button" class="btn btn-secondary" data-action="ping-sync">Kiểm tra kết nối</button>
      </div>
      <div class="grid-2">
        <button type="button" class="btn btn-secondary" data-action="sync-now">Đồng bộ ngay</button>
        <button type="button" class="btn btn-secondary" data-action="full-pull">Kéo lại toàn bộ</button>
      </div>
      <label class="row subtle" style="cursor:pointer;">
        <input type="checkbox" data-action="toggle-carry-over" ${localStorage.getItem('expense_carry_over_enabled') !== '0' ? 'checked' : ''} />
        Mang tiền dư tháng trước vào Tổng thu tháng sau (không cộng đôi số dư ví & báo cáo năm)
      </label>
    </div>

    <div class="card col" style="gap:12px;">
      <h3 class="card-title">Bảo mật cá nhân trên thiết bị</h3>
      <div class="row-between">
        <div class="col" style="gap:2px;">
          <strong>Khóa PIN (4 chữ số)</strong>
          <span class="subtle">${pinCfg.enabled ? 'Đang bật (băm PBKDF2-SHA256)' : 'Chưa bật'}</span>
        </div>
        <div class="row">
          ${pinCfg.enabled ? `<button type="button" class="btn btn-secondary btn-sm" data-action="lock-now">Khóa ngay</button>` : ''}
          <button type="button" class="btn ${pinCfg.enabled ? 'btn-danger' : 'btn-primary'} btn-sm" data-action="toggle-pin">${pinCfg.enabled ? 'Tắt PIN' : 'Đặt PIN'}</button>
        </div>
      </div>
      ${pinCfg.enabled ? `
        <div class="field">
          <label>Tự động khóa khi ẩn app</label>
          <select class="select" data-action="auto-lock">
            <option value="0" ${pinCfg.autoLockMinutes === 0 ? 'selected' : ''}>Ngay lập tức</option>
            <option value="1" ${pinCfg.autoLockMinutes === 1 ? 'selected' : ''}>Sau 1 phút</option>
            <option value="2" ${pinCfg.autoLockMinutes === 2 ? 'selected' : ''}>Sau 2 phút</option>
            <option value="5" ${pinCfg.autoLockMinutes === 5 ? 'selected' : ''}>Sau 5 phút</option>
            <option value="15" ${pinCfg.autoLockMinutes === 15 ? 'selected' : ''}>Sau 15 phút</option>
          </select>
        </div>
      ` : ''}
    </div>

    <div class="card col" style="gap:10px;">
      <h3 class="card-title">Sao lưu & Dữ liệu cục bộ</h3>
      <div class="grid-2">
        <button type="button" class="btn btn-secondary" data-action="export-json">Xuất JSON dự phòng</button>
        <button type="button" class="btn btn-secondary" data-action="export-csv">Xuất CSV giao dịch</button>
      </div>
      <label class="btn btn-secondary" style="cursor:pointer;">
        Nhập file JSON dự phòng
        <input type="file" accept="application/json" data-action="import-json" class="hidden" />
      </label>
      <button type="button" class="btn btn-secondary" data-action="force-update">Cập nhật giao diện mới nhất (v15)</button>
      <button type="button" class="btn btn-danger" data-action="wipe-local">Xóa sạch dữ liệu local trên máy này</button>
      <span class="subtle">Nút cập nhật giao diện chỉ làm mới cache code (giữ nguyên dữ liệu). Xóa local không ảnh hưởng dữ liệu trên Google Sheets.</span>
    </div>
  `;

  container.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', () => onNavigate(el.dataset.nav));
  });

  const readSyncForm = () => ({
    webAppUrl: container.querySelector('[data-sync="webAppUrl"]').value.trim(),
    token: container.querySelector('[data-sync="token"]').value.trim(),
    e2eePassphrase: container.querySelector('[data-sync="e2eePassphrase"]').value,
    encryptNames: container.querySelector('[data-sync="encryptNames"]').checked,
    autoSync: container.querySelector('[data-sync="autoSync"]').checked,
  });

  container.querySelector('[data-action="save-sync"]').addEventListener('click', async () => {
    clearCryptoCache();
    await syncEngine.saveConfig(readSyncForm());
    showToast('Đã lưu cấu hình đồng bộ');
  });

  container.querySelector('[data-action="ping-sync"]').addEventListener('click', async () => {
    await syncEngine.saveConfig(readSyncForm());
    try {
      const res = await syncEngine.ping();
      const totalRows = Object.values(res.counts || {}).reduce((a, b) => a + b, 0);
      showToast(`Kết nối thành công! (${totalRows} dòng trên Sheets)`);
    } catch (err) {
      showToast(`Lỗi: ${err.message}`);
    }
  });

  container.querySelector('[data-action="sync-now"]').addEventListener('click', async () => {
    await syncEngine.saveConfig(readSyncForm());
    const res = await syncEngine.syncNow({ reason: 'manual' });
    showToast(res.ok ? 'Đồng bộ hoàn tất!' : (res.message || 'Không thể đồng bộ'));
  });

  container.querySelector('[data-action="full-pull"]').addEventListener('click', async () => {
    if (!confirm('Tải lại toàn bộ dữ liệu từ Google Sheets về máy?')) return;
    await syncEngine.saveConfig(readSyncForm());
    const res = await syncEngine.syncNow({ fullPull: true, reason: 'manual-full' });
    showToast(res.ok ? 'Đã kéo lại toàn bộ dữ liệu!' : (res.message || 'Lỗi tải lại'));
  });

  container.querySelector('[data-action="toggle-carry-over"]')?.addEventListener('change', (e) => {
    localStorage.setItem('expense_carry_over_enabled', e.target.checked ? '1' : '0');
    showToast(e.target.checked ? 'Đã bật mang tiền dư tháng trước' : 'Đã tắt mang tiền dư tháng trước');
  });

  container.querySelector('[data-action="lock-now"]')?.addEventListener('click', () => {
    clearCryptoCache();
    showLockScreen();
  });

  container.querySelector('[data-action="toggle-pin"]').addEventListener('click', async () => {
    if (pinCfg.enabled) {
      if (!confirm('Tắt khóa PIN trên thiết bị này?')) return;
      await disablePin();
      showToast('Đã tắt khóa PIN');
      renderSettings(container, store.state, { onNavigate, syncEngine });
      return;
    }
    const pin = prompt('Nhập mã PIN mới gồm 4 chữ số:');
    if (!pin) return;
    if (!/^\d{4}$/.test(pin)) {
      showToast('PIN phải gồm đúng 4 chữ số');
      return;
    }
    const confirmPin = prompt('Nhập lại mã PIN để xác nhận:');
    if (confirmPin !== pin) {
      showToast('Mã PIN xác nhận không khớp');
      return;
    }
    await setPin(pin);
    showToast('Đã bật khóa PIN');
    renderSettings(container, store.state, { onNavigate, syncEngine });
  });

  container.querySelector('[data-action="auto-lock"]')?.addEventListener('change', async (e) => {
    await setAutoLockMinutes(Number(e.target.value));
    showToast('Đã cập nhật thời gian tự khóa');
  });

  container.querySelector('[data-action="export-json"]').addEventListener('click', async () => {
    const dump = { exportedAt: new Date().toISOString(), app: 'Expense tracking', entities: {} };
    for (const entity of ENTITY_NAMES) {
      dump.entities[entity] = await getAll(entity);
    }
    downloadFile(
      `backup-expense-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(dump, null, 2),
      'application/json'
    );
    showToast('Đã xuất file JSON dự phòng');
  });

  container.querySelector('[data-action="export-csv"]').addEventListener('click', () => {
    const headers = ['id', 'type', 'amount', 'wallet_id', 'to_wallet_id', 'category_id', 'debt_id', 'note', 'occurred_at'];
    const rows = state.transactions.map((t) =>
      headers.map((h) => `"${String(t[h] ?? '').replace(/"/g, '""')}"`).join(',')
    );
    const csv = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    downloadFile(`export-transactions-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8');
    showToast('Đã xuất CSV giao dịch');
  });

  container.querySelector('[data-action="import-json"]').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const entities = parsed?.entities;
      if (!entities) throw new Error('Sai định dạng');

      await runTransaction([...ENTITY_NAMES, 'sync_queue'], 'readwrite', (tx) => {
        const qStore = tx.objectStore('sync_queue');
        for (const entity of ENTITY_NAMES) {
          const list = Array.isArray(entities[entity]) ? entities[entity] : [];
          const storeObj = tx.objectStore(entity);
          for (const rec of list) {
            if (!rec?.id) continue;
            storeObj.put(rec);
            qStore.put({
              key: `${entity}:${rec.id}`,
              entity,
              record_id: rec.id,
              operation: rec.deleted_at ? 'delete' : 'upsert',
              updated_at: rec.updated_at || new Date().toISOString(),
              retry_count: 0,
              last_error: '',
            });
          }
        }
      });

      await metaRepo.set('initial_seeded', '1');
      await store.reloadData();
      showToast('Đã khôi phục dữ liệu từ file JSON');
    } catch {
      showToast('File JSON không hợp lệ');
    }
  });

  container.querySelector('[data-action="force-update"]').addEventListener('click', async () => {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      window.location.reload();
    } catch {
      window.location.reload();
    }
  });

  container.querySelector('[data-action="wipe-local"]').addEventListener('click', async () => {
    if (!confirm('Xóa toàn bộ dữ liệu local, cấu hình URL/Token và PIN trên máy này?')) return;
    clearCryptoCache();
    await clearAllStores([...ENTITY_NAMES, 'sync_queue', 'sync_meta']);
    await seedIfEmpty();
    await store.reloadData();
    await syncEngine.refreshStatus();
    showToast('Đã xóa sạch dữ liệu trên thiết bị');
    onNavigate('dashboard');
  });
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
