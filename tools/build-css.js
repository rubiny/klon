#!/usr/bin/env node
/**
 * Minimalny, bezpieczny minifikator CSS bez zależności.
 *
 * Co robi:
 *  - usuwa komentarze /* ... *\/ (poza stringami i url(...)),
 *  - zwija ciągi białych znaków do jednego,
 *  - usuwa biały znak wokół { } ; , oraz wewnątrz nawiasów,
 *  - NIE rusza spacji w calc(), media queries, selektorach potomnych ani w stringach.
 *
 * Użycie:
 *   node tools/build-css.js            # public/css/style.css -> public/css/style.min.css
 *   node tools/build-css.js --check    # tylko porównanie (exit 1 gdy trzeba przebudować)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'public', 'css', 'style.css');
const OUT = path.join(ROOT, 'public', 'css', 'style.min.css');

function minifyCss(input) {
  const src = String(input);
  let out = '';
  let i = 0;
  let pendingSpace = false;
  let inUrl = false;
  let urlDepth = 0;
  let quote = null;

  const lastChar = () => (out.length ? out[out.length - 1] : '');

  function flushSpace(nextChar) {
    if (!pendingSpace) return;
    pendingSpace = false;
    const prev = lastChar();
    if (!prev) return;
    if ('{};,'.includes(prev)) return;
    if ('{};,)'.includes(nextChar)) return;
    if (prev === '(') return;
    out += ' ';
  }

  while (i < src.length) {
    const c = src[i];

    // string
    if (quote) {
      out += c;
      if (c === '\\' && i + 1 < src.length) {
        out += src[i + 1];
        i += 2;
        continue;
      }
      if (c === quote) quote = null;
      i++;
      continue;
    }

    // url(...) — kopiujemy bez zmian, żeby nie ruszyć data: URI
    if (inUrl) {
      out += c;
      if (c === '(') urlDepth++;
      else if (c === ')') {
        urlDepth--;
        if (urlDepth === 0) inUrl = false;
      }
      i++;
      continue;
    }

    // komentarz
    if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end === -1 ? src.length : end + 2;
      pendingSpace = true;
      continue;
    }

    // początek url(
    if ((c === 'u' || c === 'U') && /^url\(/i.test(src.slice(i, i + 4))) {
      flushSpace('u');
      out += src.slice(i, i + 4);
      i += 4;
      inUrl = true;
      urlDepth = 1;
      continue;
    }

    if (c === '"' || c === "'") {
      flushSpace(c);
      quote = c;
      out += c;
      i++;
      continue;
    }

    if (c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f') {
      pendingSpace = true;
      i++;
      continue;
    }

    flushSpace(c);
    out += c;
    i++;
  }

  // ostatni średnik w bloku jest zbędny
  out = out.replace(/;}/g, '}');
  return out.trim() + '\n';
}

function main() {
  const raw = fs.readFileSync(SRC, 'utf8');
  const min = minifyCss(raw);

  const check = process.argv.includes('--check');
  const prev = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';

  if (check) {
    if (prev === min) {
      console.log('style.min.css jest aktualny (%d B)', Buffer.byteLength(min));
      process.exit(0);
    }
    console.log('style.min.css wymaga przebudowy (%d B -> %d B)', Buffer.byteLength(prev), Buffer.byteLength(min));
    process.exit(1);
  }

  fs.writeFileSync(OUT, min, 'utf8');
  const ratio = raw.length ? ((min.length / raw.length) * 100).toFixed(1) : '0';
  console.log(
    'style.min.css: %d B -> %d B (%s%% oryginału, oszczędność %d B)',
    raw.length,
    min.length,
    ratio,
    raw.length - min.length
  );
}

if (require.main === module) main();

module.exports = { minifyCss };
