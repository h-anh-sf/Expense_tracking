import { metaRepo } from '../db/repos.js';
import { clearCryptoCache, hashPin, verifyPin } from '../utils/crypto.js';

const PIN_KEY = 'pin_lock';
const AUTO_LOCK_KEY = 'auto_lock_minutes';

let overlayEl = null;
let hiddenAt = 0;

export async function getPinConfig() {
  const [pinData, minutes] = await Promise.all([
    metaRepo.get(PIN_KEY, null),
    metaRepo.get(AUTO_LOCK_KEY, 2),
  ]);
  return {
    enabled: Boolean(pinData?.hash && pinData?.salt),
    pinData,
    autoLockMinutes: Number(minutes),
  };
}

export async function setPin(pin) {
  const hashed = await hashPin(pin);
  await metaRepo.set(PIN_KEY, hashed);
}

export async function disablePin() {
  await metaRepo.set(PIN_KEY, null);
}

export async function setAutoLockMinutes(minutes) {
  await metaRepo.set(AUTO_LOCK_KEY, Number(minutes));
}

export function isLockVisible() {
  return Boolean(overlayEl && overlayEl.isConnected);
}

export async function showLockScreen() {
  const { enabled, pinData } = await getPinConfig();
  if (!enabled || isLockVisible()) return;

  let isChecking = false;

  overlayEl = document.createElement('div');
  overlayEl.className = 'lock-screen';
  overlayEl.innerHTML = `
    <form id="pin-form" style="width:min(90vw,320px);display:flex;flex-direction:column;align-items:center;gap:16px;">
      <div style="text-align:center;">
        <div style="font-size:38px;margin-bottom:8px;">🔒</div>
        <h2 style="margin:0 0 4px;font-size:21px;">Expense tracking</h2>
        <div class="subtle" id="pin-status-msg">Nhập mã PIN (4 chữ số) để mở khóa</div>
      </div>

      <input
        id="pin-native-input"
        class="input money"
        type="password"
        inputmode="numeric"
        pattern="[0-9]*"
        maxlength="4"
        autocomplete="off"
        enterkeyhint="done"
        placeholder="••••"
        style="text-align:center;font-size:28px;letter-spacing:0.45em;padding:12px 16px;width:200px;"
      />

      <button type="submit" class="btn btn-primary" style="width:200px;">Mở khóa</button>
    </form>
  `;

  const form = overlayEl.querySelector('#pin-form');
  const input = overlayEl.querySelector('#pin-native-input');
  const msgEl = overlayEl.querySelector('#pin-status-msg');

  const checkPin = async () => {
    const val = input.value.replace(/\D/g, '').slice(0, 4);
    input.value = val;
    if (isChecking || val.length < 4) return;

    isChecking = true;
    const ok = await verifyPin(val, pinData);
    isChecking = false;

    if (ok) {
      if (overlayEl) {
        overlayEl.remove();
        overlayEl = null;
      }
    } else {
      input.value = '';
      msgEl.innerHTML = `<span class="text-red">Mã PIN không đúng, thử lại</span>`;
      input.focus();
    }
  };

  input.addEventListener('input', () => {
    msgEl.textContent = 'Nhập mã PIN (4 chữ số) để mở khóa';
    if (input.value.replace(/\D/g, '').length === 4) {
      checkPin();
    }
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    checkPin();
  });

  document.body.appendChild(overlayEl);
  setTimeout(() => input.focus(), 50);
}

export function initAutoLock() {
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
    } else if (document.visibilityState === 'visible') {
      const { enabled, autoLockMinutes } = await getPinConfig();
      if (!enabled) return;
      if (autoLockMinutes === 0) {
        clearCryptoCache();
        showLockScreen();
      } else if (hiddenAt > 0 && Date.now() - hiddenAt >= autoLockMinutes * 60 * 1000) {
        clearCryptoCache();
        showLockScreen();
      }
      hiddenAt = 0;
    }
  });
}
