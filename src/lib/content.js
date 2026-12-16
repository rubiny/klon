const fs = require('fs');
const path = require('path');
const matter = require('gray-matter');
const { marked } = require('marked');
const { upgradeContentImages } = require('./image');

const ROOT_DIR = path.join(__dirname, '..', '..');
const CONTENT_DIR = path.join(ROOT_DIR, 'content');
const CONFIG_PATH = path.join(ROOT_DIR, 'site.config.json');

const VALID_SECTIONS = ['guides', 'traeleksikon', 'faq'];

function envOrConfig(envName, configValue) {
  const fromEnv = process.env[envName];
  if (fromEnv !== undefined && String(fromEnv).trim() !== '') return String(fromEnv).trim();
  return String(configValue || '').trim();
}

function getConfig() {
  const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
  const config = JSON.parse(raw);
  config.mobilePayNumber = envOrConfig('MOBILEPAY_NUMBER', config.mobilePayNumber);
  return config;
}

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/æ/g, 'ae')
    .replace(/ø/g, 'oe')
    .replace(/å/g, 'aa')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function ensureSectionDir(section) {
  if (!VALID_SECTIONS.includes(section)) {
    throw new Error(`Invalid section: ${section}`);
  }
  const dir = path.join(CONTENT_DIR, section);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function estimateReadingTime(markdown) {
  const words = String(markdown || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

/** Normalize gray-matter dates (Date objects or strings) to YYYY-MM-DD for SEO and sorting. */
function formatIsoDate(value) {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  const s = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return null;
}

function renderMarkdownWithToc(markdown) {
  const toc = [];
  const renderer = new marked.Renderer();
  const strongSeen = new Set();
  let strongCount = 0;
  const maxStrong = 4;
  const maxStrongLength = 60;

  renderer.heading = function ({ tokens, depth }) {
    const text = this.parser.parseInline(tokens);
    const plainText = text.replace(/<[^>]+>/g, '');
    const id = slugify(plainText);
    if (depth === 2 || depth === 3) {
      toc.push({ depth, text: plainText, id });
    }
    return `<h${depth} id="${id}">${text}</h${depth}>\n`;
  };

  renderer.strong = function ({ tokens }) {
    const text = this.parser.parseInline(tokens);
    const plain = text.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    const key = plain.toLocaleLowerCase('da');
    const keep =
      plain.length > 0 &&
      plain.length <= maxStrongLength &&
      !strongSeen.has(key) &&
      strongCount < maxStrong;
    if (!keep) return text;
    strongSeen.add(key);
    strongCount += 1;
    return `<strong>${text}</strong>`;
  };

  const html = marked.parse(markdown || '', { renderer, gfm: true, breaks: false });
  return { html, toc };
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Safely auto-links the first occurrence of Træleksikon terms inside paragraph/list HTML
 * without touching headings, existing links, or HTML tag attributes.
 */
function autoLinkLexiconTerms(html, lexiconEntries, currentSlug) {
  if (!lexiconEntries || lexiconEntries.length === 0) return html;

  const termMap = [];
  for (const entry of lexiconEntries) {
    if (entry.slug === currentSlug || entry.draft) continue;
    const aliases = Array.isArray(entry.termAliases) && entry.termAliases.length > 0
      ? entry.termAliases
      : [entry.title.split('–')[0].split('(')[0].trim()];

    for (const alias of aliases) {
      const clean = String(alias || '').trim();
      if (clean.length >= 2) {
        termMap.push({
          term: clean,
          slug: entry.slug,
          title: entry.title,
          url: `/traeleksikon/${entry.slug}`,
        });
      }
    }
  }

  // Sort longest terms first to avoid partial matches
  termMap.sort((a, b) => b.term.length - a.term.length);

  const linkedSlugs = new Set();
  // Split HTML into tags and text segments; track whether we are inside <a>, <h1>-<h6>, <code>, <pre>
  const tokens = html.split(/(<[^>]+>)/g);
  let skipDepth = 0;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.startsWith('<')) {
      const lower = token.toLowerCase();
      if (/^<(a|h[1-6]|code|pre|script|style)\b/.test(lower) && !lower.endsWith('/>')) {
        skipDepth++;
      } else if (/^<\/(a|h[1-6]|code|pre|script|style)\s*>/.test(lower)) {
        skipDepth = Math.max(0, skipDepth - 1);
      }
      continue;
    }

    if (skipDepth > 0 || !token.trim()) continue;

    let updatedText = token;
    for (const item of termMap) {
      if (linkedSlugs.has(item.slug)) continue;
      const regex = new RegExp(`(^|[^\\p{L}\\p{N}])(${escapeRegExp(item.term)})(?=$|[^\\p{L}\\p{N}])`, 'iu');
      if (regex.test(updatedText)) {
        updatedText = updatedText.replace(
          regex,
          `$1<a href="${item.url}" class="lexicon-autolink" title="Læs om ${escapeHtml(item.title)} i Træleksikon">$2</a>`
        );
        linkedSlugs.add(item.slug);
      }
    }
    tokens[i] = updatedText;
  }

  return tokens.join('');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function rewriteRelativeImages(html, section) {
  return String(html || '').replace(
    /(<img\b[^>]*?\ssrc=["'])\.\/([^"']+)(["'])/gi,
    (_, pre, file, post) => `${pre}/${section}/${String(file).replace(/^\/+/, '')}${post}`
  );
}

function normalizeArticleThumbnail(value, section) {
  const t = String(value || '').trim();
  if (!t) return '';
  if (/^https?:\/\//i.test(t) || t.startsWith('/')) return t;
  const file = t.startsWith('./') ? t.slice(2) : t;
  if (section === 'faq') return `/faq/${file}`;
  return `/${section}/${file}`;
}

function parseSources(value) {
  if (!value) return [];
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (typeof item === 'string') {
        const url = item.trim();
        return url ? { title: url, url } : null;
      }
      if (item && typeof item === 'object') {
        const url = String(item.url || '').trim();
        const title = String(item.title || url).trim();
        return url ? { title, url } : null;
      }
      return null;
    })
    .filter(Boolean);
}

function extractFirstInlineImageFromMarkdown(markdown, section) {
  const match = String(markdown || '').match(/!\[[^\]]*]\(([^)]+)\)/);
  if (!match) return '';
  const rawSrc = match[1].trim().split(/\s+/)[0];
  return normalizeArticleThumbnail(rawSrc, section);
}

/** Thumbnail frontmatter, else first markdown image, for OG/Twitter/Article schema. */
function resolveArticleShareImage(article) {
  if (!article) return '';
  return article.thumbnail || article.inlineImage || '';
}

function parseArticleFile(section, filename) {
  const dir = ensureSectionDir(section);
  const fullPath = path.join(dir, filename);
  if (!fs.existsSync(fullPath)) return null;

  const raw = fs.readFileSync(fullPath, 'utf8');
  const parsed = matter(raw);
  const data = parsed.data || {};
  const slug = data.slug ? slugify(data.slug) : filename.replace(/\.md$/i, '');

  const keywords = Array.isArray(data.keywords)
    ? data.keywords
    : typeof data.keywords === 'string'
      ? data.keywords.split(',').map((k) => k.trim()).filter(Boolean)
      : [];

  const termAliases = Array.isArray(data.termAliases)
    ? data.termAliases
    : typeof data.termAliases === 'string'
      ? data.termAliases.split(',').map((k) => k.trim()).filter(Boolean)
      : [];

  const faqItems = Array.isArray(data.faqItems) ? data.faqItems : [];

  const rendered = renderMarkdownWithToc(parsed.content);
  const html = wrapTables(upgradeContentImages(rewriteRelativeImages(rendered.html, section)));
  const toc = rendered.toc;

  return {
    section,
    filename,
    slug,
    url: `/${section}/${slug}`,
    title: data.title || slug,
    seoTitle: String(data.seoTitle || '').trim(),
    heading: String(data.heading || '').trim(),
    thumbnail: normalizeArticleThumbnail(data.thumbnail || data.image, section),
    inlineImage: extractFirstInlineImageFromMarkdown(parsed.content, section),
    sources: parseSources(data.sources),
    description: data.description || '',
    latinName: String(data.latinName || '').trim(),
    woodType: String(data.woodType || '').trim(),
    woodUse: String(data.woodUse || '').trim(),
    durabilityClass: String(data.durabilityClass || '').trim(),
    referenceType: String(data.referenceType || '').trim(),
    category: data.category || (section === 'traeleksikon' ? 'Materialekort' : 'Generelt'),
    keywords,
    termAliases,
    faqItems,
    author: data.author || getConfig().defaultAuthor,
    date: formatIsoDate(data.date) || new Date().toISOString().slice(0, 10),
    updated:
      formatIsoDate(data.updated) ||
      formatIsoDate(data.date) ||
      new Date().toISOString().slice(0, 10),
    draft: Boolean(data.draft),
    readingTime: estimateReadingTime(parsed.content),
    markdown: parsed.content,
    html,
    toc,
  };
}

const articleCache = new Map();

/**
 * Owija tabele w kontener z wlasnym scrollowaniem.
 * Dzieki temu szeroka tabela przewija sie sama, a nie rozpycha artykulu.
 * Sam <table> zostaje tabela (semantyka + czytniki ekranu), w przeciwienstwie
 * do display:block na <table>.
 */
function wrapTables(html) {
  return String(html || '').replace(/<table\b[\s\S]*?<\/table>/gi, (table) => {
    if (table.indexOf('table-scroll') !== -1) return table;
    return `<div class="table-scroll" role="region" tabindex="0" aria-label="Tabela (kan rulles vandret)">${table}</div>`;
  });
}

function invalidateArticleCache(section) {
  articleCache.delete(`${section}:0`);
  articleCache.delete(`${section}:1`);
}

function getAllArticles(section, { includeDrafts = false } = {}) {
  const key = `${section}:${includeDrafts ? 1 : 0}`;
  const cached = articleCache.get(key);
  if (cached) return cached;

  const dir = ensureSectionDir(section);
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md'));
  const articles = files
    .map((f) => parseArticleFile(section, f))
    .filter(Boolean)
    .filter((a) => includeDrafts || !a.draft);

  articles.sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : a.title.localeCompare(b.title, 'da')));
  articleCache.set(key, articles);
  return articles;
}

function getArticleBySlug(section, slug, { includeDrafts = false } = {}) {
  const cleanSlug = slugify(slug);
  const articles = getAllArticles(section, { includeDrafts });
  const article = articles.find((a) => a.slug === cleanSlug);
  if (!article) return null;

  const config = getConfig();
  if (config.autoLinkLexicon && section !== 'traeleksikon') {
    const lexicon = getAllArticles('traeleksikon', { includeDrafts: false });
    return { ...article, html: autoLinkLexiconTerms(article.html, lexicon, article.slug) };
  }
  return article;
}

/**
 * Short label for sidebar related cards (not the full SEO title).
 * Lexicon species: Danish common name before "(" or ":".
 * Other articles: segment before ":" or "–", else full title.
 */
function relatedArticleCardTitle(article) {
  const title = String(article?.title || '').trim();
  if (!title) {
    return String(article?.slug || '')
      .replace(/-/g, ' ')
      .replace(/\b\p{L}/gu, (c) => c.toLocaleUpperCase('da'));
  }

  if (article.section === 'traeleksikon' && article.latinName) {
    return title.split(':')[0].split('(')[0].split('–')[0].trim() || title;
  }

  const colon = title.split(':')[0].trim();
  if (colon && colon.length < title.length && colon.length <= 72) return colon;

  const enDash = title.split('–')[0].trim();
  if (enDash && enDash.length < title.length && enDash.length <= 72) return enDash;

  return title;
}

function relatedArticleSidebarLabel(article) {
  if (article.section === 'traeleksikon') {
    if (article.latinName) return 'Træsort';
    if (article.referenceType) return article.referenceType;
    return 'Opslagskort';
  }
  if (article.section === 'guides') return 'Guide';
  if (article.section === 'faq') return article.category || 'Regler & FAQ';
  return article.category || article.section || 'Artikel';
}

function relatedArticleCardThumbnail(article) {
  return article.thumbnail || article.inlineImage || '';
}

function getRelatedArticles(article, limit = 4) {
  const candidates = VALID_SECTIONS.flatMap((sec) => getAllArticles(sec, { includeDrafts: false }))
    .filter((a) => !(a.section === article.section && a.slug === article.slug));

  const scored = candidates.map((cand) => {
    let score = 0;
    if (cand.section === article.section) score += 1;
    if (cand.category && article.category && cand.category.toLowerCase() === article.category.toLowerCase()) score += 3;
    const sharedKeywords = cand.keywords.filter((k) =>
      article.keywords.map((ak) => ak.toLowerCase()).includes(k.toLowerCase())
    );
    score += sharedKeywords.length * 2;
    return { article: cand, score };
  });

  scored.sort((a, b) => b.score - a.score || a.article.title.localeCompare(b.article.title, 'da'));
  const relevant = scored.filter((s) => s.score > 0);
  const pool = relevant.length >= Math.min(limit, 3) ? relevant : scored;
  return pool.slice(0, limit).map((s) => s.article);
}

function searchArticles(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const all = VALID_SECTIONS.flatMap((sec) => getAllArticles(sec, { includeDrafts: false }));
  return all.filter((a) =>
    a.title.toLowerCase().includes(q) ||
    a.description.toLowerCase().includes(q) ||
    a.category.toLowerCase().includes(q) ||
    a.keywords.some((k) => k.toLowerCase().includes(q)) ||
    a.markdown.toLowerCase().includes(q)
  );
}

function saveArticle({ section, slug, title, description, category, keywords, termAliases, faqItems, author, date, draft, markdown, originalSlug }) {
  const dir = ensureSectionDir(section);
  const cleanSlug = slugify(slug || title);
  if (!cleanSlug) throw new Error('Slug or title is required');

  const frontmatter = {
    title: String(title || cleanSlug).trim(),
    slug: cleanSlug,
    description: String(description || '').trim(),
    category: String(category || 'Generelt').trim(),
    keywords: Array.isArray(keywords)
      ? keywords
      : String(keywords || '').split(',').map((k) => k.trim()).filter(Boolean),
    date: date || new Date().toISOString().slice(0, 10),
    updated: new Date().toISOString().slice(0, 10),
    author: author || getConfig().defaultAuthor,
    draft: Boolean(draft),
  };

  if (section === 'traeleksikon' && termAliases) {
    frontmatter.termAliases = Array.isArray(termAliases)
      ? termAliases
      : String(termAliases).split(',').map((k) => k.trim()).filter(Boolean);
  }

  if (Array.isArray(faqItems) && faqItems.length > 0) {
    frontmatter.faqItems = faqItems;
  }

  const fileContent = matter.stringify(String(markdown || '').trim() + '\n', frontmatter);
  const targetPath = path.join(dir, `${cleanSlug}.md`);

  if (originalSlug && slugify(originalSlug) !== cleanSlug) {
    const oldPath = path.join(dir, `${slugify(originalSlug)}.md`);
    if (fs.existsSync(oldPath)) {
      fs.unlinkSync(oldPath);
    }
  }

  fs.writeFileSync(targetPath, fileContent, 'utf8');
  invalidateArticleCache(section);
  return parseArticleFile(section, `${cleanSlug}.md`);
}

function deleteArticle(section, slug) {
  const dir = ensureSectionDir(section);
  const cleanSlug = slugify(slug);
  const targetPath = path.join(dir, `${cleanSlug}.md`);
  if (fs.existsSync(targetPath)) {
    fs.unlinkSync(targetPath);
    invalidateArticleCache(section);
    return true;
  }
  return false;
}

module.exports = {
  wrapTables,
  VALID_SECTIONS,
  getConfig,
  slugify,
  escapeHtml,
  resolveArticleShareImage,
  getAllArticles,
  getArticleBySlug,
  getRelatedArticles,
  relatedArticleCardTitle,
  relatedArticleSidebarLabel,
  relatedArticleCardThumbnail,
  searchArticles,
  saveArticle,
  deleteArticle,
};
