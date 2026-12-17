import { decompressWoff2, compressToWoff2 } from './woff2-codec.js';

/**
 * Читает File с диска (поддерживает .woff2, .woff, .ttf, .otf) и возвращает метаданные + массив глифов.
 */
export async function parseFontFile(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  let buffer = await file.arrayBuffer();

  if (ext === 'woff2') {
    buffer = await decompressWoff2(buffer);
  }

  // window.opentype подключён в index.html
  const font = window.opentype.parse(buffer);
  const unitsPerEm = font.unitsPerEm || 1000;
  const ascender = font.ascender || 850;
  const descender = font.descender || -150;
  const items = [];

  for (let i = 0; i < font.glyphs.length; i++) {
    const g = font.glyphs.get(i);
    if (g.name === '.notdef' || !g.path || !g.path.commands || g.path.commands.length === 0) {
      continue;
    }

    const unicode = g.unicode || (g.unicodes && g.unicodes[0]) || (0xE000 + items.length);

    items.push({
      id: 'g_' + Math.random().toString(36).slice(2, 10),
      name: g.name || `icon-${unicode.toString(16)}`,
      unicode,
      advanceWidth: g.advanceWidth || unitsPerEm,
      pathCommands: JSON.parse(JSON.stringify(g.path.commands)),
      svgPathD: g.path.toPathData(2),
      unitsPerEm,
      ascender,
      descender
    });
  }

  return {
    meta: {
      familyName: (font.names?.fontFamily?.en) || file.name.replace(/\.[^.]+$/, ''),
      unitsPerEm,
      ascender,
      descender
    },
    glyphs: items
  };
}

/**
 * Клонирует и масштабирует глиф под unitsPerEm целевого шрифта, сохраняя его unicode.
 */
export function cloneGlyphForTarget(srcGlyph, targetMeta, existingUnicodes) {
  const targetEm = targetMeta.unitsPerEm || 1000;
  const scale = targetEm / (srcGlyph.unitsPerEm || 1000);

  const scaledCommands = srcGlyph.pathCommands.map(cmd => {
    const c = { type: cmd.type };
    if (cmd.x !== undefined) c.x = Math.round(cmd.x * scale);
    if (cmd.y !== undefined) c.y = Math.round(cmd.y * scale);
    if (cmd.x1 !== undefined) c.x1 = Math.round(cmd.x1 * scale);
    if (cmd.y1 !== undefined) c.y1 = Math.round(cmd.y1 * scale);
    if (cmd.x2 !== undefined) c.x2 = Math.round(cmd.x2 * scale);
    if (cmd.y2 !== undefined) c.y2 = Math.round(cmd.y2 * scale);
    return c;
  });

  const tmpPath = new window.opentype.Path();
  tmpPath.commands = scaledCommands;

  let assignedUnicode = srcGlyph.unicode;
  if (existingUnicodes.has(assignedUnicode)) {
    let fallback = 0xE900;
    while (existingUnicodes.has(fallback)) fallback++;
    assignedUnicode = fallback;
  }
  existingUnicodes.add(assignedUnicode);

  return {
    id: 't_' + Math.random().toString(36).slice(2, 10),
    name: srcGlyph.name,
    unicode: assignedUnicode,
    advanceWidth: Math.round((srcGlyph.advanceWidth || 1000) * scale),
    pathCommands: scaledCommands,
    svgPathD: tmpPath.toPathData(2),
    unitsPerEm: targetEm,
    ascender: targetMeta.ascender || 850,
    descender: targetMeta.descender || -150
  };
}

/**
 * Собирает итоговый шрифт в ArrayBuffer (.otf или сжатый .woff2).
 */
export async function buildFontBinary(meta, glyphs, format = 'woff2') {
  const opentype = window.opentype;
  const notdef = new opentype.Glyph({
    name: '.notdef',
    unicode: 0,
    advanceWidth: Math.round((meta.unitsPerEm || 1000) / 2),
    path: new opentype.Path()
  });

  const finalGlyphs = [notdef];
  glyphs.forEach(g => {
    const path = new opentype.Path();
    path.commands = g.pathCommands;
    finalGlyphs.push(new opentype.Glyph({
      name: g.name,
      unicode: g.unicode,
      advanceWidth: g.advanceWidth,
      path
    }));
  });

  const outFont = new opentype.Font({
    familyName: meta.familyName || 'ProjectIcons',
    styleName: 'Regular',
    unitsPerEm: meta.unitsPerEm || 1000,
    ascender: meta.ascender || 850,
    descender: meta.descender || -150,
    glyphs: finalGlyphs
  });

  const sfntBuffer = outFont.toArrayBuffer();
  if (format === 'woff2') {
    return await compressToWoff2(sfntBuffer);
  }
  return sfntBuffer;
}

/**
 * Генерирует готовый CSS-код с @font-face и классами иконок.
 */
export function generateCssCode(meta, glyphs) {
  const family = meta.familyName || 'ProjectIcons';
  const fileName = family.toLowerCase().replace(/\s+/g, '-');
  let css = `@font-face {\n  font-family: "${family}";\n  src: url("./${fileName}.woff2") format("woff2");\n  font-weight: normal;\n  font-style: normal;\n}\n\n`;
  css += `[class^="bi-"]::before, [class*=" bi-"]::before {\n  font-family: "${family}" !important;\n  font-style: normal;\n  font-weight: normal;\n  display: inline-block;\n}\n\n`;

  glyphs.forEach(g => {
    const hex = g.unicode.toString(16).toLowerCase();
    const safeName = g.name.replace(/[^a-zA-Z0-9_-]/g, '-');
    css += `.${safeName}::before { content: "\\${hex}"; }\n`;
  });

  return css;
}
