const REQUEST_TIMEOUT_MS = 20000;

/**
 * Gửi POST tới Google Apps Script Web App bằng Content-Type text/plain;charset=utf-8
 * để tránh CORS preflight OPTIONS (Apps Script không hỗ trợ OPTIONS).
 */
export async function callAppsScript(webAppUrl, payload) {
  const url = String(webAppUrl || '').trim();
  if (!url) {
    throw new Error('MISSING_URL');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
      redirect: 'follow',
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`HTTP_${res.status}`);
    }

    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error('INVALID_RESPONSE');
    }

    if (!data || !data.ok) {
      throw new Error(data?.error || 'SERVER_ERROR');
    }
    return data;
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('TIMEOUT');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function mapSyncErrorMessage(code) {
  switch (code) {
    case 'MISSING_URL': return 'Chưa nhập Web App URL';
    case 'INVALID_TOKEN': return 'Sai SYNC_TOKEN';
    case 'SERVER_TOKEN_NOT_CONFIGURED': return 'Apps Script chưa chạy setupSyncToken()';
    case 'SERVER_BUSY': return 'Google Sheets đang bận, sẽ thử lại';
    case 'PAYLOAD_TOO_LARGE': return 'Gói đồng bộ quá lớn';
    case 'TIMEOUT': return 'Hết thời gian chờ mạng';
    case 'INVALID_RESPONSE': return 'Phản hồi từ Apps Script không hợp lệ';
    default:
      if (!navigator.onLine) return 'Đang offline';
      return 'Lỗi kết nối, sẽ tự thử lại';
  }
}
