const path = require('path');
const fs = require('fs');

const APP_ROOT = path.join(__dirname, '..');
const ENV_PATH = path.join(APP_ROOT, '.env');
const ENV_EXAMPLE_PATH = path.join(APP_ROOT, '.env.example');

let dotenv;
try {
  dotenv = require('dotenv');
} catch (err) {
  console.error(
    `ERROR [snedkerguiden] Brak pakietu dotenv (${err.message}). W katalogu aplikacji na hostingu uruchom NPM Install. Nie kopiuj node_modules z Windows — better-sqlite3 jest modułem binarnym i na Linuksie da HTTP 503.`
  );
  process.exit(1);
}

const dotenvResult = dotenv.config({ path: ENV_PATH });
if (dotenvResult.error && dotenvResult.error.code !== 'ENOENT') {
  console.error(
    `ERROR [snedkerguiden] Nie da się odczytać ${ENV_PATH}: ${dotenvResult.error.message}`
  );
  process.exit(1);
}
if (dotenvResult.parsed) {
  for (const [key, value] of Object.entries(dotenvResult.parsed)) {
    const fromFile = String(value ?? '');
    const current = process.env[key];
    if (fromFile.trim() && (current == null || String(current).trim() === '')) {
      process.env[key] = fromFile;
    }
  }
}

if (process.env.NODE_ENV === 'production') {
  const missing = [];
  if (!String(process.env.SESSION_SECRET || '').trim()) missing.push('SESSION_SECRET');
  if (!String(process.env.ADMIN_PASSWORD || '').trim()) missing.push('ADMIN_PASSWORD');
  if (missing.length) {
    const looked = fs.existsSync(ENV_PATH)
      ? `Plik jest (${ENV_PATH}), ale puste lub brak: ${missing.join(', ')}.`
      : `Brak pliku ${ENV_PATH}.`;
    console.error(
      [
        'ERROR [snedkerguiden] Start przerwany. LiteSpeed odda HTTP 503, dopóki proces pada przy starcie.',
        looked,
        `Skopiuj ${ENV_EXAMPLE_PATH} jako .env obok package.json i ustaw: ${missing.join(', ')}.`,
        'NODE_ENV=production (tak ustawia lsnode). Puste pola z panelu cPanel nie zasłaniają uzupełnionego .env.',
      ].join('\n')
    );
    process.exit(1);
  }
}

const IS_PRODUCTION = process.env.NODE_ENV === 'production';

const crypto = require('crypto');
const express = require('express');
const {
  VALID_SECTIONS,
  getConfig,
  getAllArticles,
  getArticleBySlug,
  getRelatedArticles,
  searchArticles,
  saveArticle,
  deleteArticle,
} = require('./lib/content');
const { buildSeoMeta, generateSitemapXml } = require('./lib/seo');
const { renderLayout } = require('./views/layout');
const {
  renderHomePage,
  renderSectionPage,
  renderArticlePage,
  renderCalculatorsHub,
  renderFurnitureCalculator,
  renderWoodCalculator,
  renderSearchPage,
} = require('./views/pages');
const {
  renderAdminLogin,
  renderAdminDashboard,
  renderAdminEditor,
} = require('./views/admin');
const {
  getListings,
  getListingBySlug,
  getListingByOrderId,
  createPendingListing,
  confirmPaymentAndPublish,
  recordPayerPhone,
  toggleListingStatus,
  deleteListing,
  getListingForManageToken,
  updateListingByManageToken,
  deleteListingByManageToken,
  exportDirectoryJson,
  checkoutPriceDkk,
  isListingsFree,
} = require('./lib/directory');
const { getDb } = require('./lib/listing-store');
const { createRateLimiter } = require('./lib/rate-limit');
const { denyPrivatePaths } = require('./lib/private-paths');
const vipps = require('./lib/vipps');
const { acceptListingPhotos } = require('./lib/listing-uploads');
const {
  renderDirectoryPage,
  renderCraftsmanProfile,
  renderRegisterPage,
  renderCheckoutPage,
  renderManageListingPage,
} = require('./views/directory');

const app = express();
const PORT = process.env.PORT || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(24).toString('hex');
const activeSessions = new Set();
const checkoutManageTokens = new Map();

app.set('trust proxy', 1);
app.use(denyPrivatePaths);

app.use((req, res, next) => {
  const host = String(req.headers.host || '').replace(/:\d+$/, '').toLowerCase();
  if (host !== 'www.snedkerguiden.dk') return next();
  const base = getConfig().baseUrl.replace(/\/+$/, '');
  res.redirect(301, `${base}${req.originalUrl || '/'}`);
});

app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(
  express.json({
    verify: (req, _res, buf) => {
      if (req.originalUrl === '/api/webhook/vipps' || req.url === '/api/webhook/vipps') {
        req.rawBody = buf;
      }
    },
  })
);
const contentStatic = { index: false, fallthrough: true, redirect: false };
const STATIC_ASSET = /\.(?:avif|css|gif|ico|jpeg|jpg|js|map|png|svg|txt|webp|woff2?|xml)$/i;

function staticAssets(dir) {
  const serve = express.static(dir, contentStatic);
  return (req, res, next) => {
    if (!STATIC_ASSET.test(req.path || '')) return next();
    return serve(req, res, next);
  };
}

app.use(staticAssets(path.join(__dirname, '..', 'public')));
app.use('/faq', staticAssets(path.join(__dirname, '..', 'content', 'faq')));
app.use('/traeleksikon', staticAssets(path.join(__dirname, '..', 'content', 'traeleksikon')));
app.use('/guides', staticAssets(path.join(__dirname, '..', 'content', 'guides')));

try {
  getDb();
} catch (err) {
  const { DB_PATH } = require('./lib/listing-store');
  console.error(
    `ERROR [snedkerguiden] Database startup failed: ${err.message} (path: ${DB_PATH})`
  );
  process.exit(1);
}

const manageTokenLimiter = createRateLimiter({ windowMs: 60_000, max: 40 });

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const cookies = {};
  header.split(';').forEach((part) => {
    const [k, ...v] = part.trim().split('=');
    if (k) cookies[k] = decodeURIComponent(v.join('='));
  });
  return cookies;
}

function adminCookieAttrs() {
  const secure = IS_PRODUCTION ? '; Secure' : '';
  return `HttpOnly; Path=/; SameSite=Lax${secure}`;
}

function isAdminAuthenticated(req) {
  const cookies = parseCookies(req);
  return cookies.sg_admin && activeSessions.has(cookies.sg_admin);
}

function requireAdmin(req, res, next) {
  if (!isAdminAuthenticated(req)) {
    return res.redirect('/admin/login');
  }
  next();
}

function verifyPaymentWebhookSecret(req) {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret) return false;
  const auth = req.headers.authorization || '';
  if (auth === `Bearer ${secret}`) return true;
  if (req.headers['x-webhook-secret'] === secret) return true;
  return false;
}

function verifyPaymentWebhookOrAdmin(req) {
  return verifyPaymentWebhookSecret(req) || isAdminAuthenticated(req);
}

app.get('/favicon.ico', (req, res) => {
  res.redirect(302, '/favicon.svg');
});

// Technical SEO routes
app.get('/robots.txt', (req, res) => {
  const config = getConfig();
  const baseUrl = config.baseUrl.replace(/\/+$/, '');
  res.type('text/plain').send(
    `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /soeg\n\nSitemap: ${baseUrl}/sitemap.xml\n`
  );
});

app.get('/llms.txt', (req, res) => {
  const config = getConfig();
  const base = config.baseUrl.replace(/\/+$/, '');
  res.type('text/plain; charset=utf-8').send(`# ${config.siteName}

> ${config.tagline}

SnedkerGuiden er en uafhængig dansk videnshub om snedkerarbejde: vejledninger, træleksikon, regler for private kunder og et katalog over snedkere. Teksterne er vejledende og erstatter ikke professionel rådgivning.

## Sektioner

- [Forside](${base}/): oversigt over vejledninger, træsorter og prisberegnere
- [Vejledninger](${base}/guides): praktiske guides til træ, vedligeholdelse og samarbejde med en snedker
- [Træleksikon](${base}/traeleksikon): materialekort for træsorter, samlinger og profiler
- [Regler og FAQ](${base}/faq): danske regler, fradrag, aflevering og klager
- [Håndværkere](${base}/haandvaerkere): katalog over snedkere og tømrere
- [Prisberegner](${base}/beregner): vejledende beregning af møbelpris, træ og olie
`);
});

app.get('/sitemap.xml', (req, res) => {
  const config = getConfig();
  const allArticles = VALID_SECTIONS.flatMap((sec) => getAllArticles(sec, { includeDrafts: false }));
  const craftsmen = getListings({ includePending: false });
  res.type('application/xml').send(generateSitemapXml(config, allArticles, craftsmen));
});

// Homepage
app.get('/', (req, res) => {
  const config = getConfig();
  const guides = getAllArticles('guides');
  const lexicon = getAllArticles('traeleksikon');
  const faqs = getAllArticles('faq');
  const craftsmen = getListings({ includePending: false });

  const seoMeta = buildSeoMeta({
    config,
    title: 'Vejledninger, træleksikon og priser',
    description: config.metaDescription || config.tagline,
    pathUrl: '/',
  });

  res.send(
    renderLayout({
      config,
      seoMeta,
      content: renderHomePage({ config, guides, lexicon, faqs, craftsmen }),
    })
  );
});

// Calculators
app.get('/beregner', (req, res) => {
  const config = getConfig();
  const seoMeta = buildSeoMeta({
    config,
    title: 'Snedker- & Træberegnere',
    description: 'Gratis prisberegner til specialmøbler, indbygningsskabe og massiv træbordplade i Danmark.',
    pathUrl: '/beregner',
    breadcrumbs: [
      { name: 'Forside', url: '/' },
      { name: 'Beregnere', url: '/beregner' },
    ],
  });
  res.send(renderLayout({ config, seoMeta, activeNav: 'beregner', content: renderCalculatorsHub() }));
});

app.get('/beregner/moebel-pris', (req, res) => {
  const config = getConfig();
  const seoMeta = buildSeoMeta({
    config,
    title: 'Møbel- & Snedkerpris Beregner (2026)',
    description: 'Beregn vejledende pris på indbygningsskab, bogreol, spisebord eller snedkerkøkken inkl. moms og montering.',
    pathUrl: '/beregner/moebel-pris',
    isCalculator: true,
    breadcrumbs: [
      { name: 'Forside', url: '/' },
      { name: 'Beregnere', url: '/beregner' },
      { name: 'Møbel- & Snedkerpris', url: '/beregner/moebel-pris' },
    ],
  });
  res.send(renderLayout({ config, seoMeta, activeNav: 'beregner', content: renderFurnitureCalculator() }));
});

app.get('/beregner/trae-og-bordplade', (req, res) => {
  const config = getConfig();
  const seoMeta = buildSeoMeta({
    config,
    title: 'Træ- & Bordplade Beregner',
    description: 'Beregn m², volumen, vægt og olieforbrug til massiv træbordplade i eg, ask, bøg eller valnød.',
    pathUrl: '/beregner/trae-og-bordplade',
    isCalculator: true,
    breadcrumbs: [
      { name: 'Forside', url: '/' },
      { name: 'Beregnere', url: '/beregner' },
      { name: 'Træ- & Bordplade Beregner', url: '/beregner/trae-og-bordplade' },
    ],
  });
  res.send(renderLayout({ config, seoMeta, activeNav: 'beregner', content: renderWoodCalculator() }));
});

// Håndværkere (Paid Directory)
app.get('/haandvaerkere', (req, res) => {
  const config = getConfig();
  const rawRegion = req.query.region ? String(req.query.region) : '';
  const region = rawRegion === 'Hele Danmark' ? '' : rawRegion;
  const specialty = req.query.fag ? String(req.query.fag) : '';
  const query = req.query.q ? String(req.query.q) : '';
  const matchingListings = getListings({ region, specialty, query });
  const allActiveListings = getListings();
  const searchFallback = Boolean(query.trim() && !region && !specialty && matchingListings.length === 0);
  // When the catalog is still small, preserve a useful page even for a city or
  // spelling that has no exact match. These are clearly labeled as nationwide suggestions.
  const listings = searchFallback ? allActiveListings.slice(0, 6) : matchingListings;
  const requestedPage = Number.parseInt(String(req.query.page || '1'), 10);
  const pageSize = 12;
  const totalPages = Math.max(1, Math.ceil(listings.length / pageSize));
  const page = Number.isFinite(requestedPage) && requestedPage > 0
    ? Math.min(requestedPage, totalPages)
    : 1;
  const pageListings = listings.slice((page - 1) * pageSize, page * pageSize);
  const hasDirectoryParams = Boolean(region || specialty || query || page > 1);

  const seoMeta = buildSeoMeta({
    config,
    title: 'Find en snedker eller tømrer i Danmark',
    description: 'Find danske snedkere og tømrere efter fagområde, region og by. Se profiler, åbningstider og direkte kontakt.',
    pathUrl: '/haandvaerkere',
    includeHreflang: !hasDirectoryParams,
    noindex: hasDirectoryParams,
    noindexFollow: hasDirectoryParams,
    itemList: hasDirectoryParams
      ? null
      : pageListings.map((item) => ({
          url: `/haandvaerkere/${item.slug}`,
          title: item.companyName,
        })),
    breadcrumbs: [
      { name: 'Forside', url: '/' },
      { name: 'Håndværkere', url: '/haandvaerkere' },
    ],
  });
  res.send(
    renderLayout({
      config,
      seoMeta,
      activeNav: 'haandvaerkere',
      content: renderDirectoryPage({
        listings: pageListings,
        totalListings: matchingListings.length,
        activeListingCount: allActiveListings.length,
        searchFallback,
        page,
        totalPages,
        region,
        specialty,
        query,
        listingsFree: isListingsFree(),
      }),
    })
  );
});

app.get('/haandvaerkere/tilmeld', (req, res) => {
  const config = getConfig();
  const seoMeta = buildSeoMeta({
    config,
    title: 'Opret firmaprofil i SnedkerGuiden',
    description: isListingsFree()
      ? 'Visitkort i SnedkerGuiden. Gratis i introperioden — live med det samme.'
      : 'Visitkort i SnedkerGuiden. 100 kr./år med MobilePay. Profilen oprettes først, når betalingen er godkendt.',
    pathUrl: '/haandvaerkere/tilmeld',
  });
  res.send(
    renderLayout({
      config,
      seoMeta,
      activeNav: 'haandvaerkere',
      content: renderRegisterPage({ listingsFree: isListingsFree() }),
    })
  );
});

app.post('/haandvaerkere/tilmeld', acceptListingPhotos, (req, res) => {
  try {
    const { listing, manageToken } = createPendingListing({
      ...req.body,
      paymentMethod: 'mobilepay',
      photoFiles: req.files || [],
    });
    checkoutManageTokens.set(listing.orderId, { token: manageToken, expires: Date.now() + 30 * 60_000 });
    res.redirect(`/haandvaerkere/betaling/${encodeURIComponent(listing.orderId)}`);
  } catch (err) {
    res.status(400).send(`Fejl: ${escapeHtmlLite(err.message)}`);
  }
});

function escapeHtmlLite(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

app.get('/haandvaerkere/betaling/:orderId', (req, res) => {
  const config = getConfig();
  let listing = getListingByOrderId(req.params.orderId);
  if (!listing) return res.status(404).send('Ordre ikke fundet');
  const listingsFree = isListingsFree();
  let manageTokenReveal = null;
  const pending = checkoutManageTokens.get(listing.orderId);
  if (pending && pending.expires > Date.now()) {
    manageTokenReveal = pending.token;
    checkoutManageTokens.delete(listing.orderId);
  }
  if (listing.status === 'active' && !manageTokenReveal) {
    return res.redirect(`/haandvaerkere/${listing.slug}?published=1`);
  }
  const publishedSuccess = listing.status === 'active';
  const seoMeta = buildSeoMeta({
    config,
    title: publishedSuccess ? 'Profilen er publiceret' : 'Betal med MobilePay',
    description: '',
    pathUrl: `/haandvaerkere/betaling/${listing.orderId}`,
    noindex: true,
  });
  res.send(
    renderLayout({
      config,
      seoMeta,
      activeNav: 'haandvaerkere',
      content: renderCheckoutPage({
        listing,
        config,
        manageToken: manageTokenReveal,
        listingsFree,
        publishedSuccess,
        paidNotice: req.query.betalt === '1',
      }),
    })
  );
});

app.post('/haandvaerkere/betaling/:orderId/betalt', (req, res) => {
  const orderId = req.params.orderId;
  const listing = getListingByOrderId(orderId);
  if (!listing) return res.status(404).send('Ordre ikke fundet');
  try {
    const updated = recordPayerPhone(orderId, req.body.payerPhone);
    if (!updated) return res.status(404).send('Ordre ikke fundet');
    return res.redirect(`/haandvaerkere/betaling/${encodeURIComponent(orderId)}?betalt=1`);
  } catch (err) {
    return res.status(400).send(`Fejl: ${escapeHtmlLite(err.message)}`);
  }
});

app.post('/haandvaerkere/betaling/:orderId/mobilepay', (req, res) => {
  return res.redirect(`/haandvaerkere/betaling/${encodeURIComponent(req.params.orderId)}`);
});

app.post('/api/webhook/vipps', (req, res) => {
  const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
  const verified = vipps.verifyWebhookRequest(req, rawBody);
  if (!verified.ok) {
    return res.status(401).json({ ok: false, error: verified.error });
  }
  let payload = req.body;
  if (!payload || typeof payload !== 'object') {
    try {
      payload = JSON.parse(rawBody.toString('utf8'));
    } catch {
      return res.status(400).json({ ok: false, error: 'Invalid JSON' });
    }
  }
  if (!vipps.isPaidWebhookEvent(payload)) {
    return res.json({ ok: true, ignored: true, event: payload.name });
  }
  const orderId = payload.reference;
  if (!orderId) {
    return res.status(400).json({ ok: false, error: 'Missing reference' });
  }
  return res.json({
    ok: true,
    ignored: true,
    orderId,
    reason: 'Profilen publiceres kun manuelt i admin, når afsenderens telefonnummer matcher.',
  });
});

app.post('/haandvaerkere/betaling/:orderId/bekraeft', (req, res) => {
  if (!verifyPaymentWebhookOrAdmin(req)) {
    return res.status(403).send('Betaling skal godkendes af administrator eller verificeret webhook.');
  }
  const published = confirmPaymentAndPublish(req.params.orderId, {
    paymentMethod: req.body.paymentMethod,
    transactionRef: req.body.transactionRef,
  });
  if (!published) return res.status(404).send('Ordre ikke fundet');
  res.redirect(`/haandvaerkere/${published.slug}?published=1`);
});

app.post('/api/webhook/payment', (req, res) => {
  if (!verifyPaymentWebhookSecret(req)) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }
  const { orderId, transactionRef, status } = req.body || {};
  if (!orderId || (status && status !== 'paid' && status !== 'succeeded')) {
    return res.status(400).json({ ok: false, error: 'Missing orderId or unpaid status' });
  }
  if (!transactionRef) {
    return res.status(400).json({ ok: false, error: 'transactionRef required for idempotency' });
  }
  return res.json({
    ok: true,
    ignored: true,
    orderId,
    reason: 'Profilen publiceres kun manuelt i admin, når afsenderens telefonnummer matcher.',
  });
});

app.get('/haandvaerkere/min-listing/:token', manageTokenLimiter, (req, res) => {
  const config = getConfig();
  const item = getListingForManageToken(req.params.token);
  if (!item) {
    return res.status(404).send(renderLayout({
      config,
      seoMeta: buildSeoMeta({ config, title: 'Link ugyldigt', description: '', pathUrl: req.path, noindex: true }),
      content: '<div class="container section-block"><h1>Linket er ugyldigt eller udløbet</h1><p><a href="/haandvaerkere">Tilbage til kataloget</a></p></div>',
    }));
  }
  const seoMeta = buildSeoMeta({
    config,
    title: `Rediger listing — ${item.companyName}`,
    description: '',
    pathUrl: req.path,
    noindex: true,
  });
  res.send(renderLayout({
    config,
    seoMeta,
    activeNav: 'haandvaerkere',
    content: renderManageListingPage({ item, token: req.params.token, message: req.query.msg || '' }),
  }));
});

app.post('/haandvaerkere/min-listing/:token', manageTokenLimiter, (req, res) => {
  try {
    updateListingByManageToken(req.params.token, req.body);
    const item = getListingForManageToken(req.params.token);
    return res.redirect(`/haandvaerkere/min-listing/${encodeURIComponent(req.params.token)}?msg=${encodeURIComponent('Ændringer gemt.')}`);
  } catch (err) {
    const config = getConfig();
    const item = getListingForManageToken(req.params.token);
    if (!item) return res.status(404).send('Link ugyldigt');
    return res.status(400).send(renderLayout({
      config,
      seoMeta: buildSeoMeta({ config, title: 'Fejl', description: '', pathUrl: req.path, noindex: true }),
      content: renderManageListingPage({ item, token: req.params.token, error: err.message }),
    }));
  }
});

app.post('/haandvaerkere/min-listing/:token/slet', manageTokenLimiter, (req, res) => {
  if (req.body.confirm !== 'SLET') {
    return res.redirect(`/haandvaerkere/min-listing/${encodeURIComponent(req.params.token)}?msg=${encodeURIComponent('Skriv SLET for at bekræfte.')}`);
  }
  const ok = deleteListingByManageToken(req.params.token);
  if (!ok) return res.status(404).send('Link ugyldigt');
  res.send(renderLayout({
    config: getConfig(),
    seoMeta: buildSeoMeta({ config: getConfig(), title: 'Listing slettet', description: '', pathUrl: req.path, noindex: true }),
    content: '<div class="container section-block"><h1>Profilen er fjernet fra kataloget</h1><p><a href="/haandvaerkere">Tilbage til kataloget</a></p></div>',
  }));
});

function craftsmanDocumentTitle(item) {
  const bySlug = {
    'moebelsnedkeri-kjeldtoft': 'Møbelsnedkeri Kjeldtoft i Brabrand',
    'snedkerierne-as': 'Snedkerierne A/S – køkken i Hedehusene',
    'riis-snedkerier-as': 'RIIS Snedkerier – snedker i Kolding',
  };
  return bySlug[item.slug] || `${item.companyName} – ${item.specialty} i ${item.city || item.region}`;
}

app.get('/haandvaerkere/:slug', (req, res) => {
  const config = getConfig();
  const item = getListingBySlug(req.params.slug);
  if (!item) {
    const seoMeta = buildSeoMeta({ config, title: 'Håndværker ikke fundet', description: '', pathUrl: req.path, noindex: true });
    return res.status(404).send(renderLayout({ config, seoMeta, content: '<div class="container section-block"><h1>Profil ikke fundet</h1><p><a href="/haandvaerkere">Tilbage til kataloget</a></p></div>' }));
  }
  const seoMeta = buildSeoMeta({
    config,
    title: craftsmanDocumentTitle(item),
    description: item.shortBio,
    pathUrl: `/haandvaerkere/${item.slug}`,
    craftsman: item,
    breadcrumbs: [
      { name: 'Forside', url: '/' },
      { name: 'Håndværkere', url: '/haandvaerkere' },
      { name: item.companyName, url: `/haandvaerkere/${item.slug}` },
    ],
  });
  res.send(renderLayout({
    config,
    seoMeta,
    activeNav: 'haandvaerkere',
    content: renderCraftsmanProfile({ item, justPublished: req.query.published === '1' }),
  }));
});

// Search
app.get('/soeg', (req, res) => {
  const config = getConfig();
  const query = String(req.query.q || '').trim();
  const results = searchArticles(query);
  const seoMeta = buildSeoMeta({
    config,
    title: query ? `Søgning: ${query}` : 'Søg på SnedkerGuiden',
    description: 'Søg i vejledninger, træleksikon og danske regler om snedkerarbejde.',
    pathUrl: '/soeg',
    noindex: true,
  });
  res.send(renderLayout({ config, seoMeta, content: renderSearchPage({ query, results }) }));
});

// Admin routes
app.get('/admin/login', (req, res) => {
  const config = getConfig();
  const seoMeta = buildSeoMeta({ config, title: 'Admin Login', description: '', pathUrl: '/admin/login', noindex: true });
  res.send(renderLayout({ config, seoMeta, content: renderAdminLogin() }));
});

app.post('/admin/login', (req, res) => {
  const config = getConfig();
  const expected = process.env.ADMIN_PASSWORD || (IS_PRODUCTION ? null : 'admin123');
  if (!expected) {
    return res.status(500).send('ADMIN_PASSWORD er ikke konfigureret.');
  }
  if (req.body.password === expected) {
    const token = crypto.createHmac('sha256', SESSION_SECRET).update(Date.now().toString()).digest('hex');
    activeSessions.add(token);
    res.setHeader('Set-Cookie', `sg_admin=${token}; ${adminCookieAttrs()}`);
    return res.redirect('/admin');
  }
  const seoMeta = buildSeoMeta({ config, title: 'Admin Login', description: '', pathUrl: '/admin/login', noindex: true });
  res.status(401).send(renderLayout({ config, seoMeta, content: renderAdminLogin('Forkert adgangskode.') }));
});

app.post('/admin/logout', (req, res) => {
  const cookies = parseCookies(req);
  if (cookies.sg_admin) activeSessions.delete(cookies.sg_admin);
  res.setHeader('Set-Cookie', `sg_admin=; ${adminCookieAttrs()}; Max-Age=0`);
  res.redirect('/admin/login');
});

app.get('/admin', requireAdmin, (req, res) => {
  const config = getConfig();
  const articlesBySection = {
    guides: getAllArticles('guides', { includeDrafts: true }),
    traeleksikon: getAllArticles('traeleksikon', { includeDrafts: true }),
    faq: getAllArticles('faq', { includeDrafts: true }),
  };
  const craftsmen = getListings({ includePending: true });
  const seoMeta = buildSeoMeta({ config, title: 'Redaktørpanel', description: '', pathUrl: '/admin', noindex: true });
  const message = req.query.msg ? String(req.query.msg) : '';
  res.send(
    renderLayout({
      config,
      seoMeta,
      content: renderAdminDashboard({
        articlesBySection,
        craftsmen,
        message,
        listingsFree: isListingsFree(),
      }),
    })
  );
});

app.post('/admin/directory/toggle/:slug', requireAdmin, (req, res) => {
  toggleListingStatus(req.params.slug);
  res.redirect('/admin?msg=' + encodeURIComponent('Status for firmaprofil opdateret.'));
});

app.post('/admin/directory/delete/:slug', requireAdmin, (req, res) => {
  deleteListing(req.params.slug);
  res.redirect('/admin?msg=' + encodeURIComponent('Firmaprofil slettet.'));
});

app.post('/admin/directory/approve/:orderId', requireAdmin, (req, res) => {
  const published = confirmPaymentAndPublish(req.params.orderId, {
    paymentMethod: req.body.paymentMethod || 'bank',
    transactionRef: req.body.transactionRef || `ADMIN-${req.params.orderId}-${Date.now()}`,
  });
  const msg = published ? 'Ansøgningen er godkendt og publiceret.' : 'Kunne ikke godkende ansøgningen.';
  res.redirect('/admin?msg=' + encodeURIComponent(msg));
});

app.post('/admin/directory/export-json', requireAdmin, (req, res) => {
  const payload = exportDirectoryJson();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="directory-public.json"');
  res.send(JSON.stringify(payload, null, 2));
});

app.get('/admin/new', requireAdmin, (req, res) => {
  const config = getConfig();
  const section = VALID_SECTIONS.includes(req.query.section) ? req.query.section : 'guides';
  const seoMeta = buildSeoMeta({ config, title: 'Ny artikel', description: '', pathUrl: '/admin/new', noindex: true });
  res.send(renderLayout({ config, seoMeta, content: renderAdminEditor({ mode: 'new', section }) }));
});

app.get('/admin/edit/:section/:slug', requireAdmin, (req, res) => {
  const config = getConfig();
  const { section, slug } = req.params;
  if (!VALID_SECTIONS.includes(section)) return res.status(404).send('Ukendt sektion');
  const article = getArticleBySlug(section, slug, { includeDrafts: true });
  if (!article) return res.status(404).send('Artikel ikke fundet');
  const seoMeta = buildSeoMeta({
    config,
    title: `Rediger: ${article.title}`,
    description: '',
    pathUrl: `/admin/edit/${section}/${slug}`,
    noindex: true,
  });
  res.send(renderLayout({ config, seoMeta, content: renderAdminEditor({ mode: 'edit', article }) }));
});

app.post('/admin/save', requireAdmin, (req, res) => {
  const { section, slug, title, description, category, keywords, termAliases, faqItems, markdown, draft, originalSlug, originalSection } = req.body;
  if (!VALID_SECTIONS.includes(section)) return res.status(400).send('Ugyldig sektion');

  let parsedFaq = [];
  if (faqItems && faqItems.trim()) {
    try {
      parsedFaq = JSON.parse(faqItems);
    } catch {
      parsedFaq = [];
    }
  }

  if (originalSection && originalSection !== section && originalSlug) {
    deleteArticle(originalSection, originalSlug);
  }

  const saved = saveArticle({
    section,
    slug,
    title,
    description,
    category,
    keywords,
    termAliases,
    faqItems: parsedFaq,
    markdown,
    draft: draft === '1',
    originalSlug: originalSection === section ? originalSlug : undefined,
  });

  res.redirect(`/admin?msg=${encodeURIComponent(`Gemte "${saved.title}"`)}`);
});

app.post('/admin/delete/:section/:slug', requireAdmin, (req, res) => {
  const { section, slug } = req.params;
  if (VALID_SECTIONS.includes(section)) {
    deleteArticle(section, slug);
  }
  res.redirect('/admin?msg=' + encodeURIComponent('Artiklen blev slettet.'));
});

// Section index & Article routes
app.get('/:section(guides|traeleksikon|faq)', (req, res) => {
  const config = getConfig();
  const sectionKey = req.params.section;
  const sectionConfig = config.sections[sectionKey];
  const articles = getAllArticles(sectionKey);
  const selectedCategory = req.query.kategori ? String(req.query.kategori) : '';
  const selectedAnvendelse = req.query.anvendelse ? String(req.query.anvendelse) : '';

  const seoMeta = buildSeoMeta({
    config,
    title: sectionConfig.label,
    description: sectionConfig.description,
    pathUrl: `/${sectionKey}`,
    includeHreflang: !(selectedCategory || selectedAnvendelse),
    itemList: articles,
    breadcrumbs: [
      { name: 'Forside', url: '/' },
      { name: sectionConfig.label, url: `/${sectionKey}` },
    ],
  });

  res.send(
    renderLayout({
      config,
      seoMeta,
      activeNav: sectionKey,
      content: renderSectionPage({ sectionKey, sectionConfig, articles, selectedCategory, selectedAnvendelse }),
    })
  );
});

app.get('/:section(guides|traeleksikon|faq)/:slug', (req, res) => {
  const config = getConfig();
  const { section, slug } = req.params;
  const sectionConfig = config.sections[section];
  const article = getArticleBySlug(section, slug);

  if (!article) {
    const seoMeta = buildSeoMeta({ config, title: 'Side ikke fundet', description: '', pathUrl: req.path, noindex: true });
    return res.status(404).send(
      renderLayout({
        config,
        seoMeta,
        content: `<div class="container section-block"><h1>404 – Siden blev ikke fundet</h1><p><a href="/">Gå tilbage til forsiden</a></p></div>`,
      })
    );
  }

  const related = getRelatedArticles(article, 4);
  const seoMeta = buildSeoMeta({
    config,
    title: article.seoTitle || article.title,
    description: article.description,
    pathUrl: article.url,
    type: 'article',
    article,
    breadcrumbs: [
      { name: 'Forside', url: '/' },
      { name: sectionConfig.label, url: `/${section}` },
      { name: article.title, url: article.url },
    ],
  });

  res.send(
    renderLayout({
      config,
      seoMeta,
      activeNav: section,
      content: renderArticlePage({ article, sectionConfig, related }),
    })
  );
});

const passengerRunning = typeof global.PhusionPassenger !== 'undefined';
const loadedByLsnode = Boolean(
  process.env.LSNODE_ROOT ||
  process.env.LSNODE_STARTUP_FILE ||
  (require.main && /(?:^|[\\/])lsnode\.js$/i.test(String(require.main.filename || '')))
);

function listenOnPort() {
  const host = process.env.HOST || '0.0.0.0';
  const server = app.listen(PORT, host);
  server.on('error', (err) => {
    console.error(`ERROR [snedkerguiden] Nie udało się nasłuchiwać na ${host}:${PORT}: ${err.message}`);
    process.exit(1);
  });
  server.on('listening', () => {
    const addr = server.address();
    const where = addr && typeof addr === 'object' ? `${addr.address}:${addr.port}` : String(addr || PORT);
    console.log(`[snedkerguiden] Nasłuch: ${where}`);
    console.log(`[snedkerguiden] Panel: /admin`);
  });
  return server;
}

if (passengerRunning) {
  global.PhusionPassenger.configure({ autoInstall: false });
  app.listen('passenger', () => {
    console.log('[snedkerguiden] Nasłuch: Phusion Passenger');
  });
} else if (require.main === module || loadedByLsnode) {
  listenOnPort();
}

// lsnode.js robi require(startupFile). Jeśli aplikacja sama nie wywoła listen(),
// loader woła exports.listen(3000). Eksport musi być aplikacją Express, nie { app }.
module.exports = app;
module.exports.app = app;
