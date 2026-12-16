const { escapeHtml } = require('../lib/content');

function brandNameParts(siteName) {
  const name = String(siteName || '');
  if (name.toLowerCase().endsWith('.dk')) {
    return { stem: name.slice(0, -3), tld: name.slice(-3) };
  }
  return { stem: name, tld: '' };
}

function renderBrand(siteName) {
  const { stem, tld } = brandNameParts(siteName);
  return `<a href="/" class="brand">
        <span class="brand-mark" aria-hidden="true">
          <span class="brand-mark-bar brand-mark-oak"></span>
          <span class="brand-mark-bar brand-mark-paper"></span>
        </span>
        <span class="brand-name">${escapeHtml(stem)}${tld ? `<span class="brand-tld">${escapeHtml(tld)}</span>` : ''}</span>
      </a>`;
}

function renderLayout({ config, seoMeta, activeNav = '', content }) {
  const contactEmail = String(config.contactEmail || '').trim();
  return `<!DOCTYPE html>
<html lang="${escapeHtml(config.htmlLang || config.language || 'da-DK')}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${seoMeta}
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="alternate icon" href="/favicon.ico" type="image/x-icon">
  <link rel="apple-touch-icon" href="/favicon.ico">
  <meta name="theme-color" content="#fffdf8">
  <meta name="color-scheme" content="light">
  <link rel="stylesheet" href="/css/style.min.css?v=20261215l">
  <script src="/js/nav.js" defer></script>
  <script async src="https://www.googletagmanager.com/gtm.js?id=GTM-WG574RH8"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('js', new Date());
  </script>
</head>
<body>
  <a class="skip-link" href="#main">Spring til indhold</a>
  <header class="site-header">
    <div class="container header-inner">
      ${renderBrand(config.siteName)}

      <button type="button" class="nav-toggle" id="nav-toggle" aria-expanded="false" aria-controls="site-menu" aria-label="Åbn menu">
        <span class="nav-toggle__bars" aria-hidden="true">
          <span class="nav-toggle__bar"></span>
          <span class="nav-toggle__bar"></span>
          <span class="nav-toggle__bar"></span>
        </span>
      </button>

      <div class="menu-panel" id="site-menu">
        <nav class="main-nav" aria-label="Hovedmenu">
          <a href="/guides" class="${activeNav === 'guides' ? 'active' : ''}">Vejledninger</a>
          <a href="/traeleksikon" class="${activeNav === 'traeleksikon' ? 'active' : ''}">Træleksikon</a>
          <a href="/faq" class="${activeNav === 'faq' ? 'active' : ''}">Regler &amp; FAQ</a>
          <a href="/haandvaerkere" class="${activeNav === 'haandvaerkere' ? 'active' : ''}">Håndværkere</a>
          <a href="/beregner" class="${activeNav === 'beregner' ? 'active' : ''}">Prisberegner</a>
        </nav>

        <form action="/soeg" method="GET" class="search-inline" role="search">
          <input type="search" name="q" placeholder="Søg i guides &amp; træ..." aria-label="Søg i guides og træleksikon" enterkeyhint="search">
          <button type="submit">Søg</button>
        </form>
      </div>
    </div>
  </header>

  <main id="main" tabindex="-1">
    ${content}
  </main>

  <footer class="site-footer">
    <div class="container footer-grid">
      <div>
        ${renderBrand(config.siteName)}
        <p>${escapeHtml(config.tagline)}</p>
        <p style="font-size: 0.85rem;">Uafhængig videnshub om snedkerarbejde, træsorter og danske regler.</p>
      </div>
      <div>
        <span class="footer-title">Indhold</span>
        <ul class="footer-links">
          <li><a href="/guides">Alle vejledninger</a></li>
          <li><a href="/traeleksikon">Træleksikon</a></li>
          <li><a href="/faq">Danske regler &amp; FAQ</a></li>
          <li><a href="/haandvaerkere">Find håndværker</a></li>
        </ul>
      </div>
      <div>
        <span class="footer-title">Værktøjer</span>
        <ul class="footer-links">
          <li><a href="/beregner/moebel-pris">Møbel- &amp; snedkerberegner</a></li>
          <li><a href="/beregner/trae-og-bordplade">Træ- &amp; bordpladeberegner</a></li>
          <li><a href="/sitemap.xml">Sitemap</a></li>
          <li><a href="/admin" style="font-size:0.82rem;color:var(--text-muted);">Redaktør</a></li>
        </ul>
      </div>
      <div data-nosnippet>
        <span class="footer-title">Kontakt</span>
        <ul class="footer-links">
          <li><a href="mailto:${escapeHtml(contactEmail)}">${escapeHtml(contactEmail)}</a></li>
        </ul>
      </div>
    </div>
  </footer>
</body>
</html>`;
}

module.exports = { renderLayout };
