import {
  parseFontFile,
  cloneGlyphForTarget,
  buildFontBinary,
  generateCssCode
} from './font-engine.js';
import {
  showToast,
  readSharedClipboard,
  writeSharedClipboard,
  watchClipboardSync
} from './clipboard.js';
import { renderGrid, updateToolbar } from './ui-grid.js';

const state = {
  meta: { familyName: 'ProjectIcons', unitsPerEm: 1000, ascender: 850, descender: -150 },
  glyphs: [],
  selectedIds: new Set(),
  isFontLoaded: false,
  sortAsc: true
};

async function onFileSelect(file) {
  if (!file) return;
  showToast('⏳ Читаю и распаковываю шрифт...');
  try {
    const parsed = await parseFontFile(file);
    state.meta = parsed.meta;
    state.glyphs = parsed.glyphs;
    state.selectedIds.clear();
    state.isFontLoaded = true;

    document.getElementById('fontFamilyInput').value = state.meta.familyName || 'ProjectIcons';
    renderGrid(state);
    updateToolbar(state);
    showToast(`✅ Открыто: ${parsed.glyphs.length} иконок (${file.name})`);
  } catch (err) {
    console.error(err);
    showToast('❌ Ошибка разбора шрифта. Проверь консоль (F12).');
  }
}

function copySelected() {
  if (state.selectedIds.size === 0) return;
  const toCopy = state.glyphs.filter(g => state.selectedIds.has(g.id));
  writeSharedClipboard(toCopy);
  updateToolbar(state);
  showToast(`📋 Скопировано в общий буфер: ${toCopy.length} иконок`);
}

function pasteFromSharedClipboard() {
  const sharedClip = readSharedClipboard();
  if (sharedClip.length === 0) return;

  if (!state.isFontLoaded) state.isFontLoaded = true;
  state.meta.familyName = document.getElementById('fontFamilyInput').value.trim() || 'ProjectIcons';

  // Ищем совпадения в текущем шрифте по имени или по unicode (hex)
  const existingNames = new Map(state.glyphs.map(g => [g.name.toLowerCase(), g]));
  const existingCodes = new Map(state.glyphs.map(g => [g.unicode, g]));

  const duplicates = [];
  const uniqueItems = [];

  sharedClip.forEach(src => {
    const byName = existingNames.get(src.name.toLowerCase());
    const byCode = existingCodes.get(src.unicode);

    if (byName || byCode) {
      const reasons = [];
      if (byName) reasons.push(`имя "${byName.name}"`);
      if (byCode) reasons.push(`код \\${byCode.unicode.toString(16).toUpperCase()}`);
      duplicates.push({ item: src, reason: reasons.join(' и ') });
    } else {
      uniqueItems.push(src);
    }
  });

  let itemsToInsert = [...uniqueItems];

  if (duplicates.length > 0) {
    const previewList = duplicates
      .slice(0, 8)
      .map(d => `• ${d.item.name} (совпадает: ${d.reason})`)
      .join('\n');
    const extra = duplicates.length > 8 ? `\n...и ещё ${duplicates.length - 8} шт.` : '';

    const forceAdd = window.confirm(
      `⚠️ Найдены дубликаты (${duplicates.length} шт.) в текущем шрифте:\n\n` +
      `${previewList}${extra}\n\n` +
      `Нажми «ОК», чтобы всё равно добавить их (с новым hex-кодом).\n` +
      `Нажми «Отмена», чтобы пропустить дубликаты` +
      (uniqueItems.length > 0 ? ` и вставить только новые (${uniqueItems.length} шт.).` : '.')
    );

    if (forceAdd) {
      itemsToInsert = sharedClip;
    }
  }

  if (itemsToInsert.length === 0) {
    showToast('ℹ️ Вставка отменена: все выбранные иконки уже есть в шрифте');
    return;
  }

  const existingUnicodes = new Set(state.glyphs.map(g => g.unicode));
  itemsToInsert.forEach(src => {
    state.glyphs.push(cloneGlyphForTarget(src, state.meta, existingUnicodes));
  });

  renderGrid(state);
  updateToolbar(state);
  showToast(`📥 Вставлено: ${itemsToInsert.length} иконок`);
}

function sortGlyphsByName() {
  if (state.glyphs.length === 0) return;
  const dir = state.sortAsc ? 1 : -1;
  state.glyphs.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }) * dir);

  const btn = document.getElementById('btnSortName');
  btn.textContent = state.sortAsc ? '🔤 Я–А' : '🔤 А–Я';
  state.sortAsc = !state.sortAsc;

  renderGrid(state);
  showToast(`Сортировка по имени (${dir === 1 ? 'А → Я' : 'Я → А'})`);
}

function deleteSelected() {
  if (state.selectedIds.size === 0) return;
  const count = state.selectedIds.size;
  state.glyphs = state.glyphs.filter(g => !state.selectedIds.has(g.id));
  state.selectedIds.clear();
  renderGrid(state);
  updateToolbar(state);
  showToast(`🗑️ Удалено: ${count}`);
}

async function downloadFont(format) {
  if (state.glyphs.length === 0) return;
  state.meta.familyName = document.getElementById('fontFamilyInput').value.trim() || 'ProjectIcons';
  showToast(`⏳ Собираю .${format}...`);

  try {
    const buffer = await buildFontBinary(state.meta, state.glyphs, format);
    const mime = format === 'woff2' ? 'font/woff2' : 'font/otf';
    const blob = new Blob([buffer], { type: mime });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    const baseName = state.meta.familyName.toLowerCase().replace(/\s+/g, '-');
    a.download = `${baseName}.${format}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`🎉 Готово! Скачан ${baseName}.${format}`);
  } catch (err) {
    console.error(err);
    showToast('❌ Ошибка сборки шрифта. Проверь консоль (F12).');
  }
}

document.getElementById('fileInput').addEventListener('change', (e) => {
  onFileSelect(e.target.files.item(0));
  e.target.value = '';
});

document.getElementById('btnNewFont').addEventListener('click', () => {
  state.meta = { familyName: 'ProjectIcons', unitsPerEm: 1000, ascender: 850, descender: -150 };
  state.glyphs = [];
  state.selectedIds.clear();
  state.isFontLoaded = true;
  document.getElementById('fontFamilyInput').value = 'ProjectIcons';
  renderGrid(state);
  updateToolbar(state);
  showToast('🆕 Создан пустой шрифт');
});

document.getElementById('fontFamilyInput').addEventListener('input', (e) => {
  state.meta.familyName = e.target.value.trim() || 'ProjectIcons';
});

document.getElementById('btnSortName').addEventListener('click', sortGlyphsByName);

document.getElementById('btnSelectAll').addEventListener('click', () => {
  if (state.glyphs.length === 0) return;
  state.glyphs.forEach(g => state.selectedIds.add(g.id));
  renderGrid(state);
  updateToolbar(state);
});

document.getElementById('btnClearSelection').addEventListener('click', () => {
  state.selectedIds.clear();
  renderGrid(state);
  updateToolbar(state);
});

document.getElementById('searchInput').addEventListener('input', () => renderGrid(state));
document.getElementById('btnCopy').addEventListener('click', copySelected);
document.getElementById('btnPaste').addEventListener('click', pasteFromSharedClipboard);
document.getElementById('btnDeleteSelected').addEventListener('click', deleteSelected);
document.getElementById('btnDownloadWoff2').addEventListener('click', () => downloadFont('woff2'));
document.getElementById('btnDownloadOtf').addEventListener('click', () => downloadFont('otf'));

document.getElementById('btnShowCss').addEventListener('click', () => {
  state.meta.familyName = document.getElementById('fontFamilyInput').value.trim() || 'ProjectIcons';
  document.getElementById('cssOutput').value = generateCssCode(state.meta, state.glyphs);
  document.getElementById('cssModal').classList.add('open');
});

document.getElementById('btnCloseCss').addEventListener('click', () => {
  document.getElementById('cssModal').classList.remove('open');
});

document.getElementById('btnCopyCss').addEventListener('click', () => {
  const ta = document.getElementById('cssOutput');
  ta.select();
  navigator.clipboard.writeText(ta.value);
  showToast('CSS скопирован в буфер!');
});

document.addEventListener('keydown', (e) => {
  if (!document.getElementById('glyphGrid')) return;
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyC') {
    e.preventDefault();
    copySelected();
  }
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyV') {
    e.preventDefault();
    pasteFromSharedClipboard();
  }
  if (e.code === 'Delete' || e.code === 'Backspace') {
    deleteSelected();
  }
});

watchClipboardSync((clip) => {
  updateToolbar(state);
  if (clip.length > 0) {
    showToast(`📋 Из другой вкладки скопировано: ${clip.length} иконок`);
  }
});

updateToolbar(state);
