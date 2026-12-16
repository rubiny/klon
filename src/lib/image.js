/**
 * Responsywne obrazy: <img srcset/sizes/width/height> na podstawie manifestu
 * wygenerowanego przez `python tools/images.py` (data/image-manifest.json).
 *
 * Filozofia: brak zależności runtime, brak transformacji w locie. Jeśli obraz nie
 * ma wariantów (nowy plik przed uruchomieniem skryptu), helper zwraca poprawny
 * <img> z oryginałem — strona nigdy nie wybucha z powodu brakującego manifestu.
 */
const fs = require('fs');
const path = require('path');

const MANIFEST_PATH = path.join(__dirname, '..', '..', 'data', 'image-manifest.json');

let manifest = {};
try {
  manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
} catch (err) {
  manifest = {};
}

const DEFAULT_SIZES = '(max-width: 640px) 92vw, 341px';

function escapeAttr(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function variantUrl(src, width) {
  const ext = path.posix.extname(src);
  return `${src.slice(0, src.length - ext.length)}-${width}.webp`;
}

function pickWidths(entry, filter) {
  let list = (entry.widths || []).slice().sort((a, b) => a - b);
  if (Array.isArray(filter) && filter.length) {
    const allowed = list.filter((w) => filter.includes(w));
    if (allowed.length) list = allowed;
  }
  return list;
}

/**
 * @param {string} src   ścieżka publiczna, np. "/guides/laerketrae.jpg"
 * @param {object} opts  { alt, sizes, widths, className, eager, loading }
 */
function renderImage(src, opts = {}) {
  const {
    alt = '',
    sizes = DEFAULT_SIZES,
    widths,
    className = '',
    eager = false,
    loading,
    attrs = '',
  } = opts;

  const safeSrc = escapeAttr(src);
  const classAttr = className ? ` class="${escapeAttr(className)}"` : '';
  const loadingAttr = loading || (eager ? 'eager' : 'lazy');
  const priorityAttr = eager ? ' fetchpriority="high"' : '';
  const extraAttrs = attrs ? ` ${attrs}` : '';
  const base = `<img src="${safeSrc}" alt="${escapeAttr(alt)}"${classAttr}${extraAttrs} loading="${loadingAttr}" decoding="async"${priorityAttr}>`;

  const entry = manifest[src];
  if (!entry || !entry.w || !entry.h) return base;

  const list = pickWidths(entry, widths);
  if (list.length === 0) return base;

  const fallbackWidth = list[list.length - 1];
  const fallback = variantUrl(src, fallbackWidth);
  const srcset = list.map((w) => `${variantUrl(src, w)} ${w}w`).join(', ');

  return (
    `<img src="${escapeAttr(fallback)}"` +
    ` srcset="${escapeAttr(srcset)}"` +
    ` sizes="${escapeAttr(sizes)}"` +
    ` width="${entry.w}" height="${entry.h}"` +
    ` alt="${escapeAttr(alt)}"${classAttr}` +
    ` loading="${loadingAttr}" decoding="async"${priorityAttr}${extraAttrs}>`
  );
}

/**
 * Dodaje srcset/sizes/width/height do surowych <img> z markdownu.
 * Zachowuje pozostałe atrybuty (alt, title, class, loading...).
 */
function upgradeContentImages(html, { sizes = '(max-width: 980px) 92vw, (max-width: 1200px) 74vw, 670px' } = {}) {
  return String(html || '').replace(/<img\b[^>]*>/gi, (tag) => {
    const srcMatch = tag.match(/\ssrc=["']([^"']+)["']/i);
    if (!srcMatch) return tag;
    const src = srcMatch[1];
    const entry = manifest[src];
    if (!entry || !entry.widths || !entry.widths.length) return tag;

    const list = pickWidths(entry, [400, 800, 1200, 1600].concat(entry.widths));
    if (!list.length) return tag;

    const fallback = variantUrl(src, list[list.length - 1]);
    const srcset = list.map((w) => `${variantUrl(src, w)} ${w}w`).join(', ');

    let out = tag
      .replace(/\ssrcset=["'][^"']*["']/gi, '')
      .replace(/\ssizes=["'][^"']*["']/gi, '')
      .replace(/\swidth=["'][^"']*["']/gi, '')
      .replace(/\sheight=["'][^"']*["']/gi, '')
      .replace(/\ssrc=["'][^"']*["']/i, ` src="${fallback}"`)
      .replace(/\sloading=["'][^"']*["']/gi, '')
      .replace(/\sdecoding=["'][^"']*["']/gi, '');

    const extra = ` srcset="${srcset}" sizes="${sizes}" width="${entry.w}" height="${entry.h}" loading="lazy" decoding="async"`;

    return out.replace(/\s*\/?>$/, `${extra}>`);
  });
}

function imageWidths(src) {
  const entry = manifest[src];
  return entry && entry.widths ? entry.widths.slice().sort((a, b) => a - b) : [];
}

module.exports = { renderImage, upgradeContentImages, imageWidths, manifest };
