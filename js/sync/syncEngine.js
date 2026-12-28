import { ENTITY_NAMES } from '../config.js';
import { getAll, getByKey, put, runTransaction } from '../db/idb.js';
import { metaRepo } from '../db/repos.js';
import { decryptRecord, encryptRecord, randomSaltB64 } from '../utils/crypto.js';
import { callAppsScript, mapSyncErrorMessage } from './api.js';

const DEBOUNCE_MS = 2000;
const AUTO_SYNC_INTERVAL_MS = 60000;
const BACKOFF_STEPS_MS = [5000, 15000, 45000, 120000, 300000];

const CONFIG_KEY = 'sync_config';

export class SyncEngine {
  constructor({ onStatusChange, onDataUpdated }) {
    this.onStatusChange = onStatusChange;
    this.onDataUpdated = onDataUpdated;
    this.isSyncing = false;
    this.pendingResync = false;
    this.debounceTimer = null;
    this.retryTimer = null;
    this.intervalTimer = null;
    this.retryAttempt = 0;
    this.status = {
      state: 'unconfigured',
      message: 'Chưa cấu hình',
      lastSyncedAt: '',
      pendingCount: 0,
    };
  }

  async getConfig() {
    const cfg = await metaRepo.get(CONFIG_KEY, null);
    return {
      webAppUrl: cfg?.webAppUrl || '',
      token: cfg?.token || '',
      e2eePassphrase: cfg?.e2eePassphrase || '',
      encryptNames: Boolean(cfg?.encryptNames),
      autoSync: cfg?.autoSync !== false,
    };
  }

  async saveConfig(partial) {
    const current = await this.getConfig();
    const next = { ...current, ...partial };
    await metaRepo.set(CONFIG_KEY, next);
    await this.refreshStatus();
    return next;
  }

  isConfigured(cfg) {
    return Boolean(cfg.webAppUrl && cfg.token);
  }

  emitStatus(patch) {
    this.status = { ...this.status, ...patch };
    if (typeof this.onStatusChange === 'function') {
      this.onStatusChange(this.status);
    }
  }

  async refreshStatus() {
    const [cfg, queue, lastSyncedAt] = await Promise.all([
      this.getConfig(),
      getAll('sync_queue'),
      metaRepo.get('last_synced_at', ''),
    ]);

    const pendingCount = queue.length;
    if (!this.isConfigured(cfg)) {
      this.emitStatus({
        state: 'unconfigured',
        message: 'Chưa cấu hình',
        lastSyncedAt,
        pendingCount,
      });
      return;
    }

    if (!navigator.onLine) {
      this.emitStatus({
        state: 'offline',
        message: pendingCount > 0 ? `Offline · ${pendingCount} chờ` : 'Offline',
        lastSyncedAt,
        pendingCount,
      });
      return;
    }

    this.emitStatus({
      state: pendingCount > 0 ? 'warn' : 'ok',
      message: pendingCount > 0 ? `${pendingCount} chờ đồng bộ` : 'Đã đồng bộ',
      lastSyncedAt,
      pendingCount,
    });
  }

  startListeners() {
    window.addEventListener('online', () => {
      this.retryAttempt = 0;
      this.syncNow({ reason: 'online' });
    });

    window.addEventListener('offline', () => {
      this.refreshStatus();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        this.syncNow({ reason: 'foreground' });
      }
    });

    if (this.intervalTimer) clearInterval(this.intervalTimer);
    this.intervalTimer = setInterval(async () => {
      const cfg = await this.getConfig();
      if (cfg.autoSync && this.isConfigured(cfg) && navigator.onLine && document.visibilityState === 'visible') {
        this.syncNow({ reason: 'interval' });
      }
    }, AUTO_SYNC_INTERVAL_MS);

    this.refreshStatus();
  }

  scheduleDebouncedSync() {
    this.refreshStatus();
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(async () => {
      const cfg = await this.getConfig();
      if (cfg.autoSync && this.isConfigured(cfg) && navigator.onLine) {
        this.syncNow({ reason: 'mutation' });
      }
    }, DEBOUNCE_MS);
  }

  scheduleRetry() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    const delay = BACKOFF_STEPS_MS[Math.min(this.retryAttempt, BACKOFF_STEPS_MS.length - 1)];
    this.retryAttempt += 1;
    this.retryTimer = setTimeout(() => {
      if (navigator.onLine) this.syncNow({ reason: 'retry' });
    }, delay);
  }

  async ping() {
    const cfg = await this.getConfig();
    if (!this.isConfigured(cfg)) {
      throw new Error('MISSING_URL');
    }
    return callAppsScript(cfg.webAppUrl, {
      action: 'ping',
      token: cfg.token,
    });
  }

  async syncNow({ fullPull = false, reason = 'manual' } = {}) {
    if (this.isSyncing) {
      this.pendingResync = true;
      return { ok: false, skipped: true };
    }

    const cfg = await this.getConfig();
    if (!this.isConfigured(cfg)) {
      await this.refreshStatus();
      return { ok: false, skipped: true };
    }

    if (!navigator.onLine) {
      await this.refreshStatus();
      return { ok: false, offline: true };
    }

    this.isSyncing = true;
    const queueItems = await getAll('sync_queue');
    this.emitStatus({
      state: 'syncing',
      message: 'Đang đồng bộ...',
      pendingCount: queueItems.length,
    });

    try {
      // Chuẩn bị batch changes đã mã hóa E2EE (nếu bật passphrase)
      const sessionSalt = await this.getOrCreateE2eeSalt();
      const changes = [];

      for (const item of queueItems) {
        if (!ENTITY_NAMES.includes(item.entity)) continue;
        const localRec = await getByKey(item.entity, item.record_id);
        if (!localRec) continue;

        const outbound = await encryptRecord(
          item.entity,
          localRec,
          cfg.e2eePassphrase,
          { encryptNames: cfg.encryptNames, sessionSalt }
        );

        changes.push({
          entity: item.entity,
          operation: item.operation,
          record: outbound,
        });
      }

      const lastPulledAt = fullPull ? '' : await metaRepo.get('last_pulled_at', '');

      const res = await callAppsScript(cfg.webAppUrl, {
        action: fullPull ? 'fullPull' : 'sync',
        token: cfg.token,
        lastPulledAt,
        changes,
      });

      const ackSet = new Set((res.ackIds || []).map((a) => `${a.entity}:${a.id}`));
      const conflicts = res.conflicts || [];
      const updates = res.updates || {};

      // Giải mã trước ngoài transaction để IndexedDB transaction không bị timeout
      const decodedUpdates = [];
      for (const entity of ENTITY_NAMES) {
        const list = Array.isArray(updates[entity]) ? updates[entity] : [];
        for (const rec of list) {
          const decoded = await decryptRecord(entity, rec, cfg.e2eePassphrase);
          decodedUpdates.push({ entity, record: decoded });
        }
      }
      const decodedConflicts = [];
      for (const c of conflicts) {
        if (!ENTITY_NAMES.includes(c.entity) || !c.record) continue;
        const decoded = await decryptRecord(c.entity, c.record, cfg.e2eePassphrase);
        decodedConflicts.push({ entity: c.entity, record: decoded });
      }

      // Đọc trạng thái MỚI NHẤT trong IndexedDB để tránh race condition
      // khi người dùng sửa bản ghi ngay trong lúc request sync đang chờ server trả về
      const currentQueue = await getAll('sync_queue');
      const currentQueueMap = new Map(currentQueue.map((q) => [q.key, q]));
      const liveLocalMap = new Map();
      for (const { entity, record } of [...decodedConflicts, ...decodedUpdates]) {
        const key = `${entity}:${record.id}`;
        if (!liveLocalMap.has(key)) {
          const live = await getByKey(entity, record.id);
          if (live) liveLocalMap.set(key, live);
        }
      }

      const touchedStores = [...ENTITY_NAMES, 'sync_queue', 'sync_meta'];

      // Merge an toàn trong 1 transaction
      await runTransaction(touchedStores, 'readwrite', (tx) => {
        const qStore = tx.objectStore('sync_queue');

        // 1. Chỉ xóa khỏi queue nếu bản ghi KHÔNG bị sửa thêm trong lúc chờ server
        for (const item of queueItems) {
          if (!ackSet.has(item.key)) continue;
          const liveQ = currentQueueMap.get(item.key);
          if (liveQ && liveQ.updated_at === item.updated_at) {
            qStore.delete(item.key);
          }
        }

        // 2. Chỉ ghi đè bản từ server (conflicts / updates) nếu KHÔNG cũ hơn bản local hiện tại
        for (const { entity, record } of [...decodedConflicts, ...decodedUpdates]) {
          const qKey = `${entity}:${record.id}`;
          const liveLocal = liveLocalMap.get(qKey);
          const localMs = Date.parse(liveLocal?.updated_at || '') || 0;
          const remoteMs = Date.parse(record.updated_at || '') || 0;
          if (localMs > remoteMs) continue;
          tx.objectStore(entity).put(record);
        }

        const serverTime = res.serverTime || new Date().toISOString();
        tx.objectStore('sync_meta').put({ key: 'last_pulled_at', value: serverTime });
        tx.objectStore('sync_meta').put({ key: 'last_synced_at', value: serverTime });
      });

      this.retryAttempt = 0;
      if (this.retryTimer) {
        clearTimeout(this.retryTimer);
        this.retryTimer = null;
      }

      const remaining = (await getAll('sync_queue')).length;
      const nowIso = res.serverTime || new Date().toISOString();
      this.emitStatus({
        state: remaining > 0 ? 'warn' : 'ok',
        message: remaining > 0 ? `${remaining} chờ đồng bộ` : 'Đã đồng bộ',
        lastSyncedAt: nowIso,
        pendingCount: remaining,
      });

      if (typeof this.onDataUpdated === 'function') {
        await this.onDataUpdated();
      }
      return { ok: true, reason, conflicts: decodedConflicts.length };
    } catch (err) {
      const code = String(err?.message || 'NETWORK_ERROR');
      const msg = mapSyncErrorMessage(code);
      const remaining = (await getAll('sync_queue')).length;
      this.emitStatus({
        state: navigator.onLine ? 'error' : 'offline',
        message: msg,
        pendingCount: remaining,
      });
      if (navigator.onLine && code !== 'INVALID_TOKEN' && code !== 'MISSING_URL') {
        this.scheduleRetry();
      }
      return { ok: false, error: code, message: msg };
    } finally {
      this.isSyncing = false;
      if (this.pendingResync) {
        this.pendingResync = false;
        setTimeout(() => {
          if (navigator.onLine) this.syncNow({ reason: 'pending-resync' });
        }, 300);
      }
    }
  }

  async getOrCreateE2eeSalt() {
    let salt = await metaRepo.get('e2ee_session_salt', '');
    if (!salt) {
      salt = randomSaltB64(16);
      await metaRepo.set('e2ee_session_salt', salt);
    }
    return salt;
  }
}

export async function clearPinAndLockMeta() {
  await put('sync_meta', { key: 'pin_lock', value: null });
}
