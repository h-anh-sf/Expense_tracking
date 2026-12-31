/**
 * Expense tracking — Google Apps Script Sync Backend (Code.gs)
 * -----------------------------------------------------------
 * Hoạt động như REST API trung gian gắn trực tiếp vào file Google Sheets cá nhân:
 * - Bảo vệ bằng SYNC_TOKEN lưu trong Script Properties (KHÔNG hardcode trong code).
 * - Khóa ghi đồng thời bằng LockService (tránh xung đột iPhone 14 <-> PC Windows).
 * - Đồng bộ delta hai chiều với Last-Write-Wins (LWW) theo updated_at.
 * - Hỗ trợ xóa mềm (deleted_at) và ngăn formula injection trên ô text.
 * - Hỗ trợ dữ liệu E2EE (chuỗi "enc:v1:...") hoàn toàn trong suốt.
 */

const SCHEMA_VERSION = '1';
const MAX_PAYLOAD_BYTES = 500 * 1024; // 500 KB
const CLOCK_SKEW_MARGIN_MS = 5000;    // Lùi 5 giây khi pull delta để tránh lệch đồng hồ
const LOCK_TIMEOUT_MS = 30000;

const ENTITIES = {
  wallets: {
    sheetName: 'Wallets',
    columns: [
      'id',
      'name',
      'type',
      'currency',
      'initial_balance',
      'icon',
      'color',
      'is_archived',
      'updated_at',
      'deleted_at',
    ],
    numericFields: ['initial_balance', 'is_archived'],
  },
  categories: {
    sheetName: 'Categories',
    columns: [
      'id',
      'name',
      'type',
      'icon',
      'color',
      'parent_id',
      'sort_order',
      'is_default',
      'updated_at',
      'deleted_at',
    ],
    numericFields: ['sort_order', 'is_default'],
  },
  debts: {
    sheetName: 'Debts',
    columns: [
      'id',
      'type',
      'person_name',
      'phone',
      'wallet_id',
      'principal_amount',
      'note',
      'started_at',
      'due_date',
      'created_at',
      'updated_at',
      'deleted_at',
    ],
    numericFields: ['principal_amount'],
  },
  transactions: {
    sheetName: 'Transactions',
    columns: [
      'id',
      'wallet_id',
      'to_wallet_id',
      'category_id',
      'debt_id',
      'type',
      'amount',
      'note',
      'occurred_at',
      'created_at',
      'updated_at',
      'deleted_at',
    ],
    numericFields: ['amount'],
  },
  budgets: {
    sheetName: 'Budgets',
    columns: [
      'id',
      'category_id',
      'wallet_id',
      'month',
      'amount_limit',
      'updated_at',
      'deleted_at',
    ],
    numericFields: ['amount_limit'],
  },
};

const META_SHEET_NAME = 'Meta';

/**
 * Chạy hàm này 1 lần duy nhất từ trình soạn thảo Apps Script để khởi tạo 6 tab.
 */
function initSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  Object.keys(ENTITIES).forEach(function (entityKey) {
    const def = ENTITIES[entityKey];
    let sheet = ss.getSheetByName(def.sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(def.sheetName);
    }

    const headerRange = sheet.getRange(1, 1, 1, def.columns.length);
    headerRange.setValues([def.columns]);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#0f172a');
    headerRange.setFontColor('#f8fafc');
    sheet.setFrozenRows(1);

    // Định dạng văn bản cho các cột dễ bị Sheets tự đổi kiểu (ISO date, phone, token/cipher)
    def.columns.forEach(function (col, idx) {
      if (def.numericFields.indexOf(col) === -1) {
        sheet.getRange(2, idx + 1, Math.max(sheet.getMaxRows() - 1, 1), 1).setNumberFormat('@');
      }
    });

    sheet.autoResizeColumns(1, def.columns.length);
  });

  // Tab Meta
  let metaSheet = ss.getSheetByName(META_SHEET_NAME);
  if (!metaSheet) {
    metaSheet = ss.insertSheet(META_SHEET_NAME);
  }
  const metaHeader = metaSheet.getRange(1, 1, 1, 2);
  metaHeader.setValues([['key', 'value']]);
  metaHeader.setFontWeight('bold');
  metaHeader.setBackground('#0f172a');
  metaHeader.setFontColor('#f8fafc');
  metaSheet.setFrozenRows(1);

  setMetaValue_(metaSheet, 'schema_version', SCHEMA_VERSION);
  if (!getMetaValue_(metaSheet, 'last_server_update')) {
    setMetaValue_(metaSheet, 'last_server_update', new Date().toISOString());
  }

  Logger.log('Khởi tạo 6 tab Google Sheets cho Expense tracking thành công!');
}

/**
 * Chạy hàm này 1 lần nếu muốn tự động tạo SYNC_TOKEN mạnh (48 ký tự)
 * và lưu vào Script Properties. Xem token trong Project Settings -> Script Properties.
 */
function setupSyncToken() {
  const props = PropertiesService.getScriptProperties();
  const existing = props.getProperty('SYNC_TOKEN');
  if (existing && existing.length >= 24) {
    Logger.log('SYNC_TOKEN đã tồn tại. Không ghi đè để tránh ngắt kết nối thiết bị cũ.');
    Logger.log('Nếu muốn đổi token mới, hãy chạy function rotateSyncToken().');
    return;
  }
  const token = generateRandomToken_(48);
  props.setProperty('SYNC_TOKEN', token);
  Logger.log('Đã tạo SYNC_TOKEN mới và lưu vào Script Properties.');
  Logger.log('SYNC_TOKEN = ' + token);
}

/**
 * Chỉ chạy khi bạn muốn đổi SYNC_TOKEN mới (sẽ phải nhập lại token trên iPhone 14 & PC).
 */
function rotateSyncToken() {
  const token = generateRandomToken_(48);
  PropertiesService.getScriptProperties().setProperty('SYNC_TOKEN', token);
  Logger.log('Đã đổi SYNC_TOKEN mới. Vui lòng cập nhật trên iPhone 14 và PC.');
  Logger.log('SYNC_TOKEN = ' + token);
}

/**
 * Health check — không trả về bất kỳ dữ liệu cá nhân nào.
 */
function doGet() {
  return jsonResponse_({
    ok: true,
    service: 'expense-tracking',
    schemaVersion: SCHEMA_VERSION,
    serverTime: new Date().toISOString(),
  });
}

/**
 * Endpoint chính cho Sync Engine.
 * Nhận Content-Type: text/plain;charset=utf-8 để tránh lỗi CORS preflight OPTIONS.
 */
function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? String(e.postData.contents) : '';
    if (!raw) {
      return jsonResponse_({ ok: false, error: 'EMPTY_BODY' });
    }
    if (raw.length > MAX_PAYLOAD_BYTES) {
      return jsonResponse_({ ok: false, error: 'PAYLOAD_TOO_LARGE' });
    }

    let body;
    try {
      body = JSON.parse(raw);
    } catch (err) {
      return jsonResponse_({ ok: false, error: 'INVALID_JSON' });
    }

    const expectedToken = PropertiesService.getScriptProperties().getProperty('SYNC_TOKEN') || '';
    if (!expectedToken) {
      return jsonResponse_({ ok: false, error: 'SERVER_TOKEN_NOT_CONFIGURED' });
    }

    const providedToken = typeof body.token === 'string' ? body.token : '';
    if (!constantTimeEquals_(providedToken, expectedToken)) {
      return jsonResponse_({ ok: false, error: 'INVALID_TOKEN' });
    }

    const action = String(body.action || 'sync');

    if (action === 'ping') {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const counts = {};
      Object.keys(ENTITIES).forEach(function (entityKey) {
        const sheet = ss.getSheetByName(ENTITIES[entityKey].sheetName);
        counts[entityKey] = sheet ? Math.max(sheet.getLastRow() - 1, 0) : 0;
      });
      return jsonResponse_({
        ok: true,
        action: 'ping',
        schemaVersion: SCHEMA_VERSION,
        serverTime: new Date().toISOString(),
        counts: counts,
      });
    }

    if (action === 'sync' || action === 'fullPull') {
      const lock = LockService.getScriptLock();
      const acquired = lock.tryLock(LOCK_TIMEOUT_MS);
      if (!acquired) {
        return jsonResponse_({ ok: false, error: 'SERVER_BUSY' });
      }
      try {
        return handleSync_(action, body);
      } finally {
        lock.releaseLock();
      }
    }

    return jsonResponse_({ ok: false, error: 'UNKNOWN_ACTION' });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: 'INTERNAL_ERROR',
      message: String(err && err.message ? err.message : err),
    });
  }
}

function handleSync_(action, body) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const serverTime = new Date().toISOString();
  const changes = (action === 'sync' && Array.isArray(body.changes)) ? body.changes : [];

  const ackIds = [];
  const conflicts = [];
  let wroteAnything = false;

  // Nhóm thay đổi theo entity để đọc/ghi mỗi sheet đúng 1 lần
  const changesByEntity = {};
  changes.forEach(function (item) {
    if (!item || typeof item !== 'object') return;
    const entityKey = String(item.entity || '');
    if (!ENTITIES[entityKey]) return;
    const record = item.record;
    if (!record || typeof record !== 'object' || !record.id) return;
    if (!changesByEntity[entityKey]) changesByEntity[entityKey] = [];
    changesByEntity[entityKey].push(record);
  });

  // 1) PUSH: Upsert theo Last-Write-Wins (updated_at)
  Object.keys(changesByEntity).forEach(function (entityKey) {
    const def = ENTITIES[entityKey];
    const sheet = ensureEntitySheet_(ss, def);
    const table = readSheetTable_(sheet, def);
    const incomingList = changesByEntity[entityKey];
    const rowsToAppend = [];
    let modifiedExisting = false;

    incomingList.forEach(function (rawRecord) {
      const incoming = normalizeRecord_(rawRecord, def);
      if (!incoming.id) return;

      const existingEntry = table.byId[incoming.id];
      if (!existingEntry) {
        const newRow = recordToRow_(incoming, def);
        rowsToAppend.push(newRow);
        table.byId[incoming.id] = { rowIndex: -1, record: incoming };
        ackIds.push({ entity: entityKey, id: incoming.id });
        wroteAnything = true;
      } else {
        const existing = existingEntry.record;
        const incomingMs = parseIsoMs_(incoming.updated_at);
        const existingMs = parseIsoMs_(existing.updated_at);

        if (incomingMs >= existingMs) {
          const updatedRow = recordToRow_(incoming, def);
          if (existingEntry.rowIndex >= 0) {
            table.rows[existingEntry.rowIndex] = updatedRow;
            modifiedExisting = true;
          }
          existingEntry.record = incoming;
          ackIds.push({ entity: entityKey, id: incoming.id });
          wroteAnything = true;
        } else {
          // Server có bản mới hơn -> trả conflict để client cập nhật lại
          conflicts.push({ entity: entityKey, id: incoming.id, record: existing });
          ackIds.push({ entity: entityKey, id: incoming.id });
        }
      }
    });

    if (modifiedExisting && table.rows.length > 0) {
      sheet.getRange(2, 1, table.rows.length, def.columns.length).setValues(table.rows);
    }
    if (rowsToAppend.length > 0) {
      const startRow = table.rows.length + 2;
      sheet.getRange(startRow, 1, rowsToAppend.length, def.columns.length).setValues(rowsToAppend);
    }
  });

  if (wroteAnything) {
    const metaSheet = ss.getSheetByName(META_SHEET_NAME);
    if (metaSheet) {
      setMetaValue_(metaSheet, 'last_server_update', serverTime);
    }
  }

  // 2) PULL: Trả delta (hoặc toàn bộ nếu action === 'fullPull')
  const isFullPull = action === 'fullPull' || !body.lastPulledAt;
  const cursorMs = isFullPull ? 0 : Math.max(parseIsoMs_(body.lastPulledAt) - CLOCK_SKEW_MARGIN_MS, 0);
  const updates = {};

  Object.keys(ENTITIES).forEach(function (entityKey) {
    const def = ENTITIES[entityKey];
    const sheet = ensureEntitySheet_(ss, def);
    const table = readSheetTable_(sheet, def);
    const list = [];

    Object.keys(table.byId).forEach(function (id) {
      const rec = table.byId[id].record;
      if (isFullPull || parseIsoMs_(rec.updated_at) >= cursorMs) {
        list.push(rec);
      }
    });

    updates[entityKey] = list;
  });

  return jsonResponse_({
    ok: true,
    action: action,
    serverTime: serverTime,
    ackIds: ackIds,
    conflicts: conflicts,
    updates: updates,
  });
}

/**
 * Trigger tùy chọn: nếu bạn sửa trực tiếp 1 ô trên Google Sheets,
 * Apps Script tự cập nhật cột updated_at để lần sau app tự kéo về.
 */
function onEdit(e) {
  if (!e || !e.range) return;
  const sheet = e.range.getSheet();
  const sheetName = sheet.getName();
  if (sheetName === META_SHEET_NAME) return;
  if (e.range.getRow() <= 1) return;

  const matchedKey = Object.keys(ENTITIES).find(function (k) {
    return ENTITIES[k].sheetName === sheetName;
  });
  if (!matchedKey) return;

  const def = ENTITIES[matchedKey];
  const updatedColIdx = def.columns.indexOf('updated_at') + 1;
  if (updatedColIdx <= 0) return;

  const editedColStart = e.range.getColumn();
  const editedColEnd = editedColStart + e.range.getNumColumns() - 1;
  if (updatedColIdx >= editedColStart && updatedColIdx <= editedColEnd) return;

  const numRows = e.range.getNumRows();
  const now = new Date().toISOString();
  const values = [];
  for (let i = 0; i < numRows; i++) {
    values.push([now]);
  }
  sheet.getRange(e.range.getRow(), updatedColIdx, numRows, 1).setValues(values);
}

// ============================================================
// Helper functions
// ============================================================

function ensureEntitySheet_(ss, def) {
  let sheet = ss.getSheetByName(def.sheetName);
  if (!sheet) {
    initSheets();
    sheet = ss.getSheetByName(def.sheetName);
    return sheet;
  }
  // Tự động bổ sung cột mới (VD: parent_id) nếu người dùng đang dùng Sheet phiên bản cũ
  const lastCol = Math.max(sheet.getLastColumn(), 1);
  const existingHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  const hasAll = def.columns.every(function (c, i) { return existingHeaders[i] === c; });
  if (!hasAll) {
    const missing = def.columns.filter(function (c) { return existingHeaders.indexOf(c) === -1; });
    if (missing.length > 0 && sheet.getLastRow() <= 1) {
      sheet.getRange(1, 1, 1, def.columns.length).setValues([def.columns]);
    } else if (missing.length > 0) {
      // Di chuyển dữ liệu cũ an toàn theo tên cột
      const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, existingHeaders.length).getValues();
      const migrated = rows.map(function (row) {
        return def.columns.map(function (col) {
          const oldIdx = existingHeaders.indexOf(col);
          return oldIdx >= 0 ? row[oldIdx] : (def.numericFields.indexOf(col) !== -1 ? 0 : '');
        });
      });
      sheet.clearContents();
      sheet.getRange(1, 1, 1, def.columns.length).setValues([def.columns]).setFontWeight('bold').setBackground('#0f172a').setFontColor('#f8fafc');
      sheet.getRange(2, 1, migrated.length, def.columns.length).setValues(migrated);
    }
  }
  return sheet;
}

function readSheetTable_(sheet, def) {
  const lastRow = sheet.getLastRow();
  const byId = {};
  if (lastRow <= 1) {
    return { rows: [], byId: byId };
  }

  const rows = sheet.getRange(2, 1, lastRow - 1, def.columns.length).getValues();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rec = rowToRecord_(row, def);
    if (!rec.id) continue;
    byId[rec.id] = { rowIndex: i, record: rec };
  }

  return { rows: rows, byId: byId };
}

function rowToRecord_(row, def) {
  const rec = {};
  for (let c = 0; c < def.columns.length; c++) {
    const key = def.columns[c];
    const val = row[c];
    if (def.numericFields.indexOf(key) !== -1) {
      rec[key] = toInt_(val);
    } else {
      rec[key] = unescapeSheetText_(val);
    }
  }
  return rec;
}

function recordToRow_(rec, def) {
  return def.columns.map(function (key) {
    if (def.numericFields.indexOf(key) !== -1) {
      return toInt_(rec[key]);
    }
    return escapeSheetText_(rec[key]);
  });
}

function normalizeRecord_(raw, def) {
  const rec = {};
  def.columns.forEach(function (key) {
    if (def.numericFields.indexOf(key) !== -1) {
      rec[key] = toInt_(raw[key]);
    } else {
      rec[key] = (raw[key] === undefined || raw[key] === null) ? '' : String(raw[key]);
    }
  });
  if (!rec.updated_at) {
    rec.updated_at = new Date().toISOString();
  }
  return rec;
}

function toInt_(val) {
  const n = Number(val);
  if (!isFinite(n)) return 0;
  return Math.round(n);
}

/**
 * Chống formula injection khi ghi dữ liệu text vào Google Sheets.
 * Bất kỳ chuỗi bắt đầu bằng =, +, -, @ sẽ được thêm dấu ' phía trước khi lưu.
 */
function escapeSheetText_(val) {
  if (val === undefined || val === null) return '';
  const s = String(val);
  if (/^[=+\-@\t\r]/.test(s)) {
    return "'" + s;
  }
  return s;
}

function unescapeSheetText_(val) {
  if (val === undefined || val === null) return '';
  if (val instanceof Date) return val.toISOString();
  const s = String(val);
  if (s.length > 1 && s.charAt(0) === "'" && /^[=+\-@\t\r]/.test(s.charAt(1))) {
    return s.slice(1);
  }
  return s;
}

function parseIsoMs_(iso) {
  if (!iso) return 0;
  const ms = Date.parse(String(iso));
  return isNaN(ms) ? 0 : ms;
}

function getMetaValue_(metaSheet, key) {
  const lastRow = metaSheet.getLastRow();
  if (lastRow <= 1) return '';
  const values = metaSheet.getRange(2, 1, lastRow - 1, 2).getValues();
  for (let i = 0; i < values.length; i++) {
    if (String(values[i][0]) === key) return String(values[i][1] || '');
  }
  return '';
}

function setMetaValue_(metaSheet, key, value) {
  const lastRow = metaSheet.getLastRow();
  if (lastRow > 1) {
    const values = metaSheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (let i = 0; i < values.length; i++) {
      if (String(values[i][0]) === key) {
        metaSheet.getRange(i + 2, 2).setValue(String(value));
        return;
      }
    }
  }
  metaSheet.appendRow([String(key), String(value)]);
}

function constantTimeEquals_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function generateRandomToken_(length) {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let out = '';
  for (let i = 0; i < length; i++) {
    // Kết hợp getUuid để tăng entropy bên cạnh Math.random
    const uuidHex = Utilities.getUuid().replace(/-/g, '');
    const idx = (Math.floor(Math.random() * chars.length) + parseInt(uuidHex.slice(0, 4), 16)) % chars.length;
    out += chars.charAt(idx);
  }
  return out;
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
