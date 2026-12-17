const CLIPBOARD_STORAGE_KEY = 'iconfont_studio_shared_clipboard_v1';

let toastTimer = null;

export function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

export function readSharedClipboard() {
  try {
    const raw = localStorage.getItem(CLIPBOARD_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeSharedClipboard(items) {
  try {
    localStorage.setItem(CLIPBOARD_STORAGE_KEY, JSON.stringify(items));
  } catch (err) {
    console.error(err);
    showToast('⚠️ Слишком много иконок для буфера localStorage');
  }
}

export function watchClipboardSync(onSync) {
  window.addEventListener('storage', (e) => {
    if (e.key === CLIPBOARD_STORAGE_KEY) {
      const clip = readSharedClipboard();
      onSync(clip);
    }
  });
}
