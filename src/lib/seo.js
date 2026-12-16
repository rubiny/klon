const { escapeHtml, resolveArticleShareImage } = require('./content');

function isoDateTimeDa(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate))) return isoDate || '';
  return `${isoDate}T08:00:00+01:00`;
}

function absoluteAssetUrl(baseUrl, assetPath) {
  if (!assetPath) return null;
  if (/^https?:\/\//i.test(assetPath)) return assetPath;
  const base = baseUrl.replace(/\/+$/, '');
  const path = assetPath.startsWith('/') ? assetPath : `/${assetPath}`;
  return `${base}${path}`;
}

function buildSeoMeta({
  config,
  title,
  description,
  pathUrl,
  type = 'website',
  breadcrumbs = [],
  article = null,
  isCalculator = false,
  craftsman = null,
  itemList = null,
  noindex = false,
  noindexFollow = false,
  image = null,
  includeHreflang = true,
}) {
  const baseUrl = config.baseUrl.replace(/\/+$/, '');
  const siteRoot = `${baseUrl}/`;
  const canonical = pathUrl === '/' ? siteRoot : `${baseUrl}${pathUrl}`;
  const fullTitle = pathUrl === '/' ? `${config.siteName} – ${title}` : `${title} | ${config.siteName}`;
  const metaDescription = description || config.tagline;
  const articleSharePath = article ? resolveArticleShareImage(article) : '';
  const ogImage = absoluteAssetUrl(
    baseUrl,
    image || articleSharePath || config.defaultOgImage || '/images/hero-snedker.jpg'
  );
  const orgLogo = absoluteAssetUrl(baseUrl, config.organizationLogo || '/logo.svg');
  const siteDescription = config.metaDescription || config.tagline;

  const schemas = [];

  schemas.push({
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: config.siteName,
    url: siteRoot,
    logo: orgLogo,
    description: siteDescription,
  });

  if (pathUrl === '/') {
    schemas.push({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: config.siteName,
      url: siteRoot,
      inLanguage: config.language,
      description: siteDescription,
      publisher: {
        '@type': 'Organization',
        name: config.siteName,
        logo: orgLogo,
      },
      potentialAction: {
        '@type': 'SearchAction',
        target: `${baseUrl}/soeg?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    });
  }

  if (breadcrumbs.length > 0) {
    schemas.push({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: breadcrumbs.map((b, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: b.name,
        item: `${baseUrl}${b.url}`,
      })),
    });
  }

  if (Array.isArray(itemList) && itemList.length > 0) {
    schemas.push({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: title,
      description: metaDescription,
      url: canonical,
      inLanguage: config.language,
      mainEntity: {
        '@type': 'ItemList',
        itemListElement: itemList.map((item, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          url: `${baseUrl}${item.url}`,
          name: item.title,
        })),
      },
    });
  }

  if (article) {
    const publisher = {
      '@type': 'Organization',
      name: config.siteName,
      logo: {
        '@type': 'ImageObject',
        url: orgLogo,
      },
    };

    if (article.section === 'traeleksikon') {
      schemas.push({
        '@context': 'https://schema.org',
        '@type': 'DefinedTerm',
        name: article.title,
        description: article.description,
        inDefinedTermSet: `${baseUrl}/traeleksikon`,
        url: canonical,
      });
    } else {
      schemas.push({
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: article.title,
        description: article.description,
        datePublished: article.date,
        dateModified: article.updated || article.date,
        inLanguage: config.language,
        author: {
          '@type': 'Person',
          name: article.author || config.defaultAuthor,
        },
        publisher,
        image: ogImage,
        mainEntityOfPage: {
          '@type': 'WebPage',
          '@id': canonical,
        },
        url: canonical,
      });
    }

    if (Array.isArray(article.faqItems) && article.faqItems.length > 0) {
      schemas.push({
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        '@id': `${canonical}#faq`,
        url: canonical,
        mainEntity: article.faqItems.map((item) => ({
          '@type': 'Question',
          name: item.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: item.answer,
          },
        })),
      });
    }
  }

  if (isCalculator) {
    schemas.push({
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: title,
      description: metaDescription,
      url: canonical,
      inLanguage: config.language,
      isPartOf: {
        '@type': 'WebSite',
        name: config.siteName,
        url: siteRoot,
      },
    });
  }

  if (craftsman) {
    schemas.push({
      '@context': 'https://schema.org',
      '@type': 'HomeAndConstructionBusiness',
      name: craftsman.companyName,
      description: craftsman.shortBio,
      url: canonical,
      telephone: craftsman.phone || undefined,
      email: craftsman.email || undefined,
      areaServed: craftsman.region,
      address: {
        '@type': 'PostalAddress',
        addressLocality: craftsman.city || craftsman.region,
        addressCountry: 'DK',
      },
    });
  }

  const schemaScripts = schemas
    .map((s) => `<script type="application/ld+json">${JSON.stringify(s)}</script>`)
    .join('\n  ');

  const hreflang =
    includeHreflang && !noindex && config.language === 'da'
      ? `<link rel="alternate" hreflang="da-DK" href="${escapeHtml(canonical)}">`
      : '';

  const robotsMeta = noindex
    ? `<meta name="robots" content="noindex, ${noindexFollow ? 'follow' : 'nofollow'}">`
    : '<meta name="robots" content="index, follow, max-image-preview:large">';

  const keywordsMeta =
    article && Array.isArray(article.keywords) && article.keywords.length > 0
      ? `<meta name="keywords" content="${escapeHtml(article.keywords.join(', '))}">`
      : '';

  const publishedIso = article && article.date ? isoDateTimeDa(article.date) : '';
  const modifiedIso = article && (article.updated || article.date) ? isoDateTimeDa(article.updated || article.date) : '';

  return `
  <title>${escapeHtml(fullTitle)}</title>
  <meta name="description" content="${escapeHtml(metaDescription)}">
  ${keywordsMeta}
  <link rel="canonical" href="${escapeHtml(canonical)}">
  ${hreflang}
  ${robotsMeta}
  <meta property="og:locale" content="${escapeHtml(config.locale || 'da_DK')}">
  <meta property="og:type" content="${escapeHtml(type)}">
  <meta property="og:title" content="${escapeHtml(fullTitle)}">
  <meta property="og:description" content="${escapeHtml(metaDescription)}">
  <meta property="og:url" content="${escapeHtml(canonical)}">
  <meta property="og:site_name" content="${escapeHtml(config.siteName)}">
  <meta property="og:image" content="${escapeHtml(ogImage)}">
  <meta property="og:image:alt" content="${escapeHtml(article ? article.title : config.siteName)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(fullTitle)}">
  <meta name="twitter:description" content="${escapeHtml(metaDescription)}">
  <meta name="twitter:image" content="${escapeHtml(ogImage)}">
  ${publishedIso ? `<meta property="article:published_time" content="${escapeHtml(publishedIso)}">` : ''}
  ${modifiedIso ? `<meta property="article:modified_time" content="${escapeHtml(modifiedIso)}">` : ''}
  ${schemaScripts}
  `.trim();
}

function generateSitemapXml(config, allArticles, craftsmen = []) {
  const baseUrl = config.baseUrl.replace(/\/+$/, '');
  const staticUrls = [
    { loc: `${baseUrl}/`, priority: '1.0', changefreq: 'weekly' },
    { loc: `${baseUrl}/guides`, priority: '0.9', changefreq: 'weekly' },
    { loc: `${baseUrl}/traeleksikon`, priority: '0.9', changefreq: 'weekly' },
    { loc: `${baseUrl}/haandvaerkere`, priority: '0.9', changefreq: 'daily' },
    { loc: `${baseUrl}/beregner`, priority: '0.9', changefreq: 'monthly' },
    { loc: `${baseUrl}/beregner/moebel-pris`, priority: '0.9', changefreq: 'monthly' },
    { loc: `${baseUrl}/beregner/trae-og-bordplade`, priority: '0.8', changefreq: 'monthly' },
    { loc: `${baseUrl}/faq`, priority: '0.8', changefreq: 'weekly' },
  ];

  const articleUrls = allArticles.map((a) => ({
    loc: `${baseUrl}${a.url}`,
    lastmod: a.updated || a.date,
    priority: a.section === 'guides' ? '0.8' : a.section === 'faq' ? '0.75' : '0.7',
    changefreq: 'monthly',
  }));

  const craftsmanUrls = craftsmen.map((c) => ({
    loc: `${baseUrl}/haandvaerkere/${c.slug}`,
    lastmod: (c.paidAt || c.createdAt || '').slice(0, 10),
    priority: c.plan === 'pro' ? '0.8' : '0.7',
    changefreq: 'weekly',
  }));

  const urls = [...staticUrls, ...articleUrls, ...craftsmanUrls]
    .map(
      (u) => `  <url>
    <loc>${escapeHtml(u.loc)}</loc>
    ${u.lastmod ? `<lastmod>${escapeHtml(u.lastmod)}</lastmod>` : ''}
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>`;
}

module.exports = {
  buildSeoMeta,
  generateSitemapXml,
};
