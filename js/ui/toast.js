let container = null;

function ensureContainer() {
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  return container;
}

export function showToast(message, { actionLabel = '', onAction = null, duration = 3200 } = {}) {
  const wrap = ensureContainer();
  const el = document.createElement('div');
  el.className = 'toast';

  const span = document.createElement('span');
  span.textContent = message;
  el.appendChild(span);

  let timer = null;
  const dismiss = () => {
    if (timer) clearTimeout(timer);
    el.remove();
  };

  if (actionLabel && typeof onAction === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = actionLabel;
    btn.addEventListener('click', () => {
      onAction();
      dismiss();
    });
    el.appendChild(btn);
  }

  wrap.appendChild(el);
  timer = setTimeout(dismiss, duration);
}
