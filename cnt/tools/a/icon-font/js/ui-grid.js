import { readSharedClipboard } from './clipboard.js';

function buildGlyphSvg(g) {
  if (!g.svgPathD) return '';

  // Считаем реальные границы контура через opentype.Path, чтобы иконка всегда была по центру
  const path = new window.opentype.Path();
  path.commands = g.pathCommands;
  const box = path.getBoundingBox();

  const w = Math.max(box.x2 - box.x1, 1);
  const h = Math.max(box.y2 - box.y1, 1);
  const pad = Math.max(w, h) * 0.1;

  const vbX = box.x1 - pad;
  const vbY = box.y1 - pad;
  const vbW = w + pad * 2;
  const vbH = h + pad * 2;

  return `<svg viewBox="${vbX} ${vbY} ${vbW} ${vbH}" aria-hidden="true"><path d="${g.svgPathD}" fill="#000000"></path></svg>`;
}


export function updateToolbar(state) {
  const sharedClip = readSharedClipboard();
  const hasGlyphs = state.glyphs.length > 0;
  const hasSelection = state.selectedIds.size > 0;

  document.getElementById('btnCopy').disabled = !hasSelection;
  document.getElementById('btnDeleteSelected').disabled = !hasSelection;
  document.getElementById('btnPaste').disabled = sharedClip.length === 0;
  document.getElementById('btnDownloadWoff2').disabled = !hasGlyphs;
  document.getElementById('btnDownloadOtf').disabled = !hasGlyphs;
  document.getElementById('btnShowCss').disabled = !hasGlyphs;

  const clipEl = document.getElementById('clipboardStatus');
  if (sharedClip.length > 0) {
    clipEl.classList.add('active');
    clipEl.innerHTML = `<span>📋 В буфере (все вкладки): <strong>${sharedClip.length}</strong> иконок</span>`;
  } else {
    clipEl.classList.remove('active');
    clipEl.innerHTML = `<span>📋 Буфер пуст</span>`;
  }
}

export function renderGrid(state) {
  const grid = document.getElementById('glyphGrid');
  const query = document.getElementById('searchInput').value.trim().toLowerCase();
  document.getElementById('glyphCount').textContent = `${state.glyphs.length} иконок`;

  if (!state.isFontLoaded && state.glyphs.length === 0) {
    grid.innerHTML = `
      <div class="empty-state">
        Открой файл <strong>bootstrap-icons.woff2</strong> или нажми <strong>«🆕 Новый пустой шрифт»</strong>.<br><br>
        💡 <em>Чтобы перенести иконки из другого файла: открой этот же сайт во второй вкладке браузера, выдели нужные иконки и нажми <strong>Ctrl+C</strong>, затем вернись сюда и нажми <strong>Ctrl+V</strong>.</em>
      </div>`;
    return;
  }

  const filtered = state.glyphs.filter(g => {
    const hex = g.unicode.toString(16).toLowerCase();
    return g.name.toLowerCase().includes(query) || hex.includes(query);
  });

  if (filtered.length === 0) {
    grid.innerHTML = `<div class="empty-state">Шрифт пуст или по запросу ничего не найдено.<br>Нажми <strong>Ctrl+V</strong> (или кнопку «Вставить»), чтобы добавить скопированные иконки.</div>`;
    return;
  }

  grid.innerHTML = filtered.map(g => {
    const isSelected = state.selectedIds.has(g.id);
    const hex = g.unicode.toString(16).toUpperCase().padStart(4, '0');
    return `
      <div class="glyph-card ${isSelected ? 'selected' : ''}" data-id="${g.id}" title="${g.name} (U+${hex})">
        <button class="delete-glyph-btn" data-del="${g.id}" title="Удалить">✕</button>
        ${buildGlyphSvg(g)}
        <div class="glyph-name">${g.name}</div>
        <div class="glyph-code">\\${hex}</div>
      </div>
    `;
  }).join('');

  grid.querySelectorAll('.glyph-card').forEach(card => {
    card.addEventListener('click', () => {
      const id = card.dataset.id;
      if (state.selectedIds.has(id)) {
        state.selectedIds.delete(id);
        card.classList.remove('selected');
      } else {
        state.selectedIds.add(id);
        card.classList.add('selected');
      }
      updateToolbar(state);
    });
  });

  grid.querySelectorAll('.delete-glyph-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const delId = btn.dataset.del;
      state.glyphs = state.glyphs.filter(item => item.id !== delId);
      state.selectedIds.delete(delId);
      renderGrid(state);
      updateToolbar(state);
    });
  });
}
