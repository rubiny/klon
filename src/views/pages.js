const {
  escapeHtml,
  relatedArticleCardTitle,
  relatedArticleSidebarLabel,
  relatedArticleCardThumbnail,
} = require('../lib/content');
const {
  getCalculatorRates,
  serializeRatesForScript,
  formatRatesUpdatedDa,
  getWoodCalcScriptFunctions,
  getFurnitureCalcScriptFunctions,
} = require('../lib/calculator');
const { renderBusinessCard } = require('./directory');
const { renderImage } = require('../lib/image');
let renderBreadcrumbs = function () {
  return '';
};
try {
  const loaded = require('./breadcrumbs');
  if (loaded && typeof loaded.renderBreadcrumbs === 'function') {
    renderBreadcrumbs = loaded.renderBreadcrumbs;
  }
} catch (err) {
  console.error(`[snedkerguiden] breadcrumbs: ${err && err.message ? err.message : err}`);
}

function renderCalcMultiplierOptions(items) {
  return items
    .map(
      (item) =>
        `<option value="${item.multiplier}"${item.default ? ' selected' : ''}>${escapeHtml(item.label)}</option>`
    )
    .join('');
}

function renderWoodSpeciesOptions(species) {
  return species
    .map(
      (s) =>
        `<option value="${s.densityKgM3}"${s.default ? ' selected' : ''}>${escapeHtml(s.label)} (~${s.densityKgM3} kg/m³)</option>`
    )
    .join('');
}

function renderWoodCoatOptions(scenarios) {
  return scenarios
    .map(
      (s) =>
        `<option value="${escapeHtml(s.id)}"${s.default ? ' selected' : ''}>${escapeHtml(s.label)}</option>`
    )
    .join('');
}

function renderRegionOptions(regions) {
  return regions
    .map(
      (r) =>
        `<option value="${r.multiplier}"${r.default ? ' selected' : ''}>${escapeHtml(r.label)}</option>`
    )
    .join('');
}

const DA_MONTHS = [
  'januar', 'februar', 'marts', 'april', 'maj', 'juni',
  'juli', 'august', 'september', 'oktober', 'november', 'december',
];

const FAQ_CATEGORY_ORDER = [
  'Byggeregler & Tilladelser',
  'Skat & Fradrag',
  'Kontrakt & Klage',
  'Garanti & Aflevering',
  'Sikkerhed & Dokumentation',
];

const CATEGORY_CHIP_SLUG = {
  'Byggeregler & Tilladelser': 'byggeregler',
  'Skat & Fradrag': 'skat',
  'Kontrakt & Klage': 'kontrakt',
  'Garanti & Aflevering': 'garanti',
  'Sikkerhed & Dokumentation': 'sikkerhed',
};

function categoryChipSlug(category) {
  return CATEGORY_CHIP_SLUG[category] || 'generelt';
}

function renderCategoryChip(category) {
  const slug = categoryChipSlug(category);
  return `<span class="badge badge-cat badge-cat--${slug}">${escapeHtml(category)}</span>`;
}

function sortFaqCategories(categories) {
  return [...categories].sort((a, b) => {
    const ia = FAQ_CATEGORY_ORDER.indexOf(a);
    const ib = FAQ_CATEGORY_ORDER.indexOf(b);
    const sa = ia === -1 ? 999 : ia;
    const sb = ib === -1 ? 999 : ib;
    if (sa !== sb) return sa - sb;
    return a.localeCompare(b, 'da');
  });
}

function formatDaLongDate(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso || '';
  const day = Number(m[3]);
  const month = DA_MONTHS[Number(m[2]) - 1] || '';
  return `${day}. ${month} ${m[1]}`;
}

function isLexiconOpslagskort(article) {
  return Boolean(article.referenceType && !article.latinName);
}

function renderRelatedSidebarCard(relatedArticle) {
  const thumbSrc = relatedArticleCardThumbnail(relatedArticle);
  const cardTitle = relatedArticleCardTitle(relatedArticle);
  const label = relatedArticleSidebarLabel(relatedArticle);
  const excerpt = String(relatedArticle.description || '').trim();
  const showLatin =
    relatedArticle.section === 'traeleksikon' &&
    relatedArticle.latinName &&
    String(relatedArticle.latinName).trim();

  const media = thumbSrc
    ? `<span class="article-sidebar-related__thumb">${renderImage(thumbSrc, { alt: cardTitle, widths: [96, 200], sizes: '72px' })}</span>`
    : `<span class="article-sidebar-related__thumb article-sidebar-related__thumb--empty" aria-hidden="true"></span>`;

  const latinLine = showLatin
    ? `<span class="article-sidebar-related__latin" lang="la">${escapeHtml(relatedArticle.latinName)}</span>`
    : '';

  const excerptLine = excerpt
    ? `<span class="article-sidebar-related__excerpt">${escapeHtml(excerpt)}</span>`
    : '';

  return `
    <li class="article-sidebar-related__item">
      <a class="article-sidebar-related__card" href="${escapeHtml(relatedArticle.url)}">
        ${media}
        <span class="article-sidebar-related__body">
          <span class="article-sidebar-related__label">${escapeHtml(label)}</span>
          <span class="article-sidebar-related__title">${escapeHtml(cardTitle)}</span>
          ${latinLine}
          ${excerptLine}
        </span>
      </a>
    </li>`;
}

function renderArticleSidebar({ article, related }) {
  const updatedIso = article.updated || article.date;
  const updatedLabel = formatDaLongDate(updatedIso);
  const isFaqArticle = article.section === 'faq';
  const isLexiconArticle = article.section === 'traeleksikon';
  const showMetaPanel = !isFaqArticle;

  const metaPanel = showMetaPanel
    ? `
    <div class="article-sidebar__panel article-sidebar__panel--meta" aria-label="Artikelinfo">
      <p class="article-sidebar__kicker">Artikelinfo</p>
      <dl class="article-sidebar-meta">
        ${
          isLexiconArticle
            ? isLexiconOpslagskort(article)
              ? `
        <div>
          <dt>Emne</dt>
          <dd>${renderLexiconReferenceBadge(article.referenceType)}</dd>
        </div>`
              : `
        <div>
          <dt>Træsort</dt>
          <dd>${escapeHtml(article.title.split('–')[0].trim())}</dd>
        </div>`
            : `
        <div>
          <dt>Kategori</dt>
          <dd>${renderCategoryChip(article.category)}</dd>
        </div>
        <div>
          <dt>Forfatter</dt>
          <dd>${escapeHtml(article.author)}</dd>
        </div>`
        }
        <div>
          <dt>Opdateret</dt>
          <dd><time datetime="${escapeHtml(updatedIso)}">${escapeHtml(updatedLabel)}</time></dd>
        </div>
        <div>
          <dt>Læsetid</dt>
          <dd>${article.readingTime} min.</dd>
        </div>
      </dl>
    </div>`
    : '';

  const tocPanel =
    article.toc && article.toc.length > 1
      ? `
    <nav class="article-sidebar__panel article-sidebar__panel--toc" aria-labelledby="sidebar-toc-${escapeHtml(article.slug)}">
      <details class="article-sidebar__toc-wrap">
        <summary class="article-sidebar__panel-head">
          <span class="article-sidebar__kicker" id="sidebar-toc-${escapeHtml(article.slug)}">Indholdsfortegnelse</span>
          <span class="article-sidebar__toc-toggle" aria-hidden="true"></span>
        </summary>
        <ol class="article-sidebar-toc">
          ${article.toc
            .map(
              (item) =>
                `<li class="toc-h${item.depth}"><a href="#${escapeHtml(item.id)}">${escapeHtml(item.text)}</a></li>`
            )
            .join('')}
        </ol>
      </details>
    </nav>`
      : '';

  const relatedPanel =
    related.length > 0
      ? `
    <div class="article-sidebar__panel">
      <p class="article-sidebar__kicker">Relateret læsning</p>
      <ul class="article-sidebar-related">
        ${related.map((r) => renderRelatedSidebarCard(r)).join('')}
      </ul>
    </div>`
      : '';

  const ctaPanel = `
    <div class="article-sidebar__panel article-sidebar__panel--cta">
      <p class="article-sidebar__kicker">Værktøj</p>
      <h3 class="article-sidebar__cta-title">Beregn dit projekt</h3>
      <p>Få et hurtigt prisestimat på indbygningsskab, reol eller massiv bordplade.</p>
      <a href="/beregner/moebel-pris" class="btn btn-primary article-sidebar__cta-btn">Åbn prisberegner</a>
    </div>`;

  return `
    <aside class="article-sidebar" aria-label="Sidekolonne">
      ${metaPanel}
      ${tocPanel}
      ${ctaPanel}
      ${relatedPanel}
    </aside>`;
}

function renderArticleTransparency(article) {
  if (article.section !== 'faq' && article.section !== 'guides' && article.section !== 'traeleksikon') {
    return '';
  }

  const lexiconDisclaimer =
    article.section === 'traeleksikon'
      ? isLexiconOpslagskort(article)
        ? `
      <p class="article-transparency__disclaimer">
        Opslagskortet er <strong>vejledende værkstedsinformation</strong> — ikke juridisk rådgivning.
        Tjek altid aktuelle leverandørkataloger, producentdata og gældende normer for det konkrete projekt.
      </p>`
        : `
      <p class="article-transparency__disclaimer">
        Materialekortet er <strong>vejledende værkstedsinformation</strong> — ikke juridisk rådgivning.
        Tjek altid leverandørens datablad og aktuelle DS/EN-normer for det konkrete projekt.
      </p>`
      : `
      <p class="article-transparency__disclaimer">
        Teksten er <strong>vejledende</strong> og erstatter ikke professionel juridisk, skattemæssig eller byggeteknisk rådgivning.
        Regler ændrer sig — tjek altid gældende lovgivning og vejledning hos de relevante myndigheder.
      </p>`;

  const sourcesHtml =
    Array.isArray(article.sources) && article.sources.length > 0
      ? `
      <p class="article-transparency__sources-title"><strong>Kilder og officielle referencer</strong></p>
      <ul class="article-transparency__sources">
        ${article.sources
          .map(
            (s) =>
              `<li><a href="${escapeHtml(s.url)}" rel="noopener noreferrer">${escapeHtml(s.title)}</a></li>`
          )
          .join('')}
      </ul>`
      : '';

  return `
    <aside class="article-transparency" aria-label="Om artiklen">
      <h2 class="article-transparency__title">Om denne artikel</h2>
      <dl class="article-transparency__meta">
        ${
          article.section === 'traeleksikon'
            ? isLexiconOpslagskort(article)
              ? `
        <div>
          <dt>Emne</dt>
          <dd>${renderLexiconReferenceBadge(article.referenceType)}</dd>
        </div>
        <div>
          <dt>Anvendelse</dt>
          <dd>${renderLexiconUseBadge(article.woodUse)}</dd>
        </div>`
              : `
        <div>
          <dt>Anvendelse</dt>
          <dd>${renderLexiconUseBadge(article.woodUse)}</dd>
        </div>
        <div>
          <dt>Træfamilie</dt>
          <dd>${renderLexiconWoodBadge(article.woodType)}</dd>
        </div>`
            : `
        <div>
          <dt>Kategori</dt>
          <dd>${renderCategoryChip(article.category)}</dd>
        </div>`
        }
        <div>
          <dt>Sidst opdateret</dt>
          <dd><time datetime="${escapeHtml(article.updated || article.date)}">${escapeHtml(formatDaLongDate(article.updated || article.date))}</time></dd>
        </div>
      </dl>
      ${lexiconDisclaimer}
      ${sourcesHtml}
    </aside>`;
}

function lexiconDisplayTitle(article) {
  const t = String(article.title || '');
  const short = t.split(':')[0].split('(')[0].trim();
  return short || article.title;
}

const LEXICON_ANVENDELSE_FILTERS = [
  { id: 'indendoers', label: 'Indendørs', match: (u) => u === 'Indendørs' || u === 'Indendørs & udendørs' },
  { id: 'udendoers', label: 'Udendørs', match: (u) => u === 'Udendørs' || u === 'Indendørs & udendørs' },
];

function renderLexiconWoodBadge(woodType) {
  if (!woodType) return '';
  const isNeedle = /nåle/i.test(woodType);
  const slug = isNeedle ? 'naale' : 'lov';
  return `<span class="lex-tag lex-tag--wood-${slug}">${escapeHtml(woodType)}</span>`;
}

function renderLexiconUseBadge(woodUse) {
  if (!woodUse) return '';
  let slug = 'mix';
  if (woodUse === 'Indendørs') slug = 'in';
  else if (woodUse === 'Udendørs') slug = 'out';
  return `<span class="lex-tag lex-tag--use-${slug}">${escapeHtml(woodUse)}</span>`;
}

function renderLexiconReferenceBadge(referenceType) {
  if (!referenceType) return '';
  return `<span class="lex-tag lex-tag--reference">${escapeHtml(referenceType)}</span>`;
}

function lexiconArticleMatchesAnvendelse(article, filterId) {
  if (!filterId) return true;
  const entry = LEXICON_ANVENDELSE_FILTERS.find((f) => f.id === filterId);
  if (!entry) return true;
  return entry.match(article.woodUse || '');
}

function sortLexiconByLatin(articles) {
  return [...articles].sort((a, b) => {
    const la = (a.latinName || a.title).localeCompare(b.latinName || b.title, 'da');
    if (la !== 0) return la;
    return a.slug.localeCompare(b.slug, 'da');
  });
}

function sortLexiconByDisplayTitle(articles) {
  return [...articles].sort((a, b) =>
    lexiconDisplayTitle(a).localeCompare(lexiconDisplayTitle(b), 'da')
  );
}

function lexiconArticleSearchText(article) {
  const keywords = Array.isArray(article.keywords) ? article.keywords.join(' ') : '';
  return [
    lexiconDisplayTitle(article),
    article.title,
    article.description,
    article.referenceType,
    article.category,
    article.latinName,
    article.woodType,
    article.woodUse,
    keywords,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function renderLexiconSpeciesStrip(species) {
  if (species.length === 0) return '';
  const sorted = sortLexiconByDisplayTitle(species);
  return `
    <div class="lexicon-species-strip" role="navigation" aria-label="Hop til træsort">
      <div class="lexicon-species-strip__track">
        ${sorted
          .map((a) => {
            const thumbSrc = a.thumbnail || a.inlineImage || '';
            const media = thumbSrc
              ? renderImage(thumbSrc, { alt: lexiconDisplayTitle(a), widths: [96, 200], sizes: '108px' })
              : `<span class="lexicon-species-strip__placeholder" aria-hidden="true"></span>`;
            return `<a href="#materialekort-${escapeHtml(a.slug)}" class="lexicon-species-strip__card">${media}<span class="lexicon-species-strip__label">${escapeHtml(lexiconDisplayTitle(a))}</span></a>`;
          })
          .join('')}
      </div>
    </div>`;
}

function renderLexiconRefHubCard(a) {
  const thumbSrc = a.thumbnail || a.inlineImage || '';
  const thumb = thumbSrc
    ? `<span class="lexicon-ref-card__thumb">${renderImage(thumbSrc, { alt: lexiconDisplayTitle(a), widths: [200, 400, 800], sizes: '(max-width: 640px) 92vw, 300px' })}</span>`
    : `<span class="lexicon-ref-card__thumb lexicon-ref-card__thumb--empty" aria-hidden="true"></span>`;
  const searchAttr = escapeHtml(lexiconArticleSearchText(a));
  return `
    <a href="${escapeHtml(a.url)}" class="lexicon-ref-card" id="lexicon-ref-${escapeHtml(a.slug)}" data-lexicon-entry data-lexicon-search="${searchAttr}">
      <span class="lexicon-ref-card__badge" aria-hidden="true">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
      </span>
      ${thumb}
      <span class="lexicon-ref-card__body">
        <span class="lexicon-ref-card__type">${escapeHtml(a.referenceType || 'Opslagskort')}</span>
        <span class="lexicon-ref-card__title">${escapeHtml(lexiconDisplayTitle(a))}</span>
        <span class="lexicon-ref-card__teaser">${escapeHtml(a.description)}</span>
        <span class="lexicon-ref-card__cta">Åbn opslagskort &rarr;</span>
      </span>
    </a>`;
}

function renderLexiconMaterialekort(a) {
  const thumbSrc = a.thumbnail || a.inlineImage || '';
  const woodLabel = lexiconDisplayTitle(a).replace(/^./u, (ch) => ch.toLowerCase());
  const media = thumbSrc
    ? `<a href="${escapeHtml(a.url)}" class="materialekort__media" tabindex="-1" aria-hidden="true">
        ${renderImage(thumbSrc, { alt: `Billede af ${woodLabel}`, widths: [200, 400, 800], sizes: '(max-width: 640px) 92vw, 341px' })}
      </a>`
    : `<a href="${escapeHtml(a.url)}" class="materialekort__media materialekort__media--empty" tabindex="-1" aria-hidden="true"><span class="visually-hidden">Billede af ${escapeHtml(woodLabel)}</span></a>`;

  const searchAttr = escapeHtml(lexiconArticleSearchText(a));
  return `
    <article class="materialekort" id="materialekort-${escapeHtml(a.slug)}" data-lexicon-entry data-lexicon-search="${searchAttr}">
      ${media}
      <div class="materialekort__body">
        <p class="materialekort__latin" lang="la"><em>${escapeHtml(a.latinName || '')}</em></p>
        <h2 class="materialekort__title"><a href="${escapeHtml(a.url)}">${escapeHtml(lexiconDisplayTitle(a))}</a></h2>
        <div class="materialekort__tags">
          ${renderLexiconWoodBadge(a.woodType)}
          ${renderLexiconUseBadge(a.woodUse)}
          ${
            a.durabilityClass
              ? `<span class="materialekort__durability">${escapeHtml(a.durabilityClass)}</span>`
              : ''
          }
        </div>
        <p class="materialekort__teaser">${escapeHtml(a.description)}</p>
        <p class="materialekort__foot">
          <span>${a.readingTime} min. datasæt</span>
          <a href="${escapeHtml(a.url)}" class="materialekort__link">Åbn materialekort om ${escapeHtml(woodLabel)}</a>
        </p>
      </div>
    </article>`;
}

function renderLexiconHubPage({ sectionConfig, articles, selectedAnvendelse }) {
  const speciesAll = articles.filter((a) => a.latinName);
  const opslagskortAll = articles.filter((a) => isLexiconOpslagskort(a));
  const restAll = articles.filter((a) => !a.latinName && !isLexiconOpslagskort(a));

  const speciesFiltered = speciesAll.filter((a) => lexiconArticleMatchesAnvendelse(a, selectedAnvendelse));
  const speciesSorted = sortLexiconByLatin(speciesFiltered);
  const opslagskortSorted = sortLexiconByDisplayTitle(opslagskortAll);
  const restFiltered = restAll.filter((a) => lexiconArticleMatchesAnvendelse(a, selectedAnvendelse));
  const restSorted = sortLexiconByDisplayTitle(restFiltered);

  const hasSpeciesBlock = speciesSorted.length > 0 || selectedAnvendelse;
  const showSectionTabs = hasSpeciesBlock && opslagskortSorted.length > 0;

  const segments = `
    <nav class="lexicon-segments" aria-label="Filtrer træsorter efter anvendelse">
      <a href="/traeleksikon" class="lexicon-segments__btn ${!selectedAnvendelse ? 'is-active' : ''}">Alle kort</a>
      ${LEXICON_ANVENDELSE_FILTERS.map(
        (f) =>
          `<a href="/traeleksikon?anvendelse=${encodeURIComponent(f.id)}" class="lexicon-segments__btn ${selectedAnvendelse === f.id ? 'is-active' : ''}">${escapeHtml(f.label)}</a>`
      ).join('')}
    </nav>`;

  const hubToolbar = `
    <div class="lexicon-hub-toolbar">
      ${
        showSectionTabs
          ? `
      <nav class="lexicon-hub-tabs" aria-label="Sektioner i leksikonet">
        <a href="#lexicon-hub-species" class="lexicon-hub-tabs__link is-active">Træsorter</a>
        <a href="#lexicon-hub-refs" class="lexicon-hub-tabs__link">Opslagskort</a>
      </nav>`
          : ''
      }
      <div class="lexicon-hub-toolbar__row">
        ${segments}
        <label class="lexicon-hub-search">
          <span class="visually-hidden">Søg i leksikonet</span>
          <input type="search" class="lexicon-hub-search__input" name="lexicon-q" placeholder="Søg i leksikonet" autocomplete="off" data-lexicon-search-input enterkeyhint="search">
        </label>
      </div>
    </div>
    <p class="lexicon-hub-search__empty" data-lexicon-search-empty hidden>Ingen kort matcher din søgning.</p>`;

  const speciesSection =
    hasSpeciesBlock
      ? `
      <section class="lexicon-hub__section" id="lexicon-hub-species" aria-labelledby="lexicon-hub-species-heading">
        <header class="lexicon-hub__section-head">
          <div>
            <h2 class="lexicon-hub__section-title" id="lexicon-hub-species-heading">Træsorter</h2>
            <p class="lexicon-hub__section-lead">Materialekort med nøgletal og anvendelse til valg på bænken.</p>
          </div>
          ${
            speciesSorted.length > 0
              ? `<span class="lexicon-hub__count">${speciesSorted.length} sort${speciesSorted.length === 1 ? '' : 'er'}</span>`
              : ''
          }
        </header>
        ${
          speciesSorted.length > 0
            ? `${speciesSorted.length > 6 ? renderLexiconSpeciesStrip(speciesSorted) : ''}
        <div class="lexicon-materialekort-stack" role="list">
          ${speciesSorted.map((a) => renderLexiconMaterialekort(a)).join('')}
          ${restSorted.map((a) => renderLexiconMaterialekort(a)).join('')}
        </div>`
            : `<p class="lexicon-portal__empty">Ingen træsorter matcher det valgte anvendelsesfilter.</p>`
        }
      </section>`
      : '';

  const opslagskortSection =
    opslagskortSorted.length > 0
      ? `
      <section class="lexicon-hub__section lexicon-hub__section--refs" id="lexicon-hub-refs" aria-labelledby="lexicon-hub-refs-heading">
        <header class="lexicon-hub__section-head">
          <div>
            <h2 class="lexicon-hub__section-title" id="lexicon-hub-refs-heading">Opslagskort</h2>
            <p class="lexicon-hub__section-lead">Værkstedsreference — samlinger, profiler og praktiske valg på tværs af træsorter.</p>
          </div>
          <span class="lexicon-hub__count lexicon-hub__count--refs">${opslagskortSorted.length} kort</span>
        </header>
        <div class="lexicon-ref-grid">
          ${opslagskortSorted.map(renderLexiconRefHubCard).join('')}
        </div>
      </section>`
      : '';

  return `
  <section class="section-block lexicon-portal" data-lexicon-hub>
    <div class="container lexicon-portal__inner">
      <header class="lexicon-portal__header">
        <p class="lexicon-portal__kicker">SnedkerGuiden materialekort &amp; opslagskort</p>
        <h1>Træleksikon om danske træsorter</h1>
        <p class="lexicon-portal__intro">Sammenlign træsorter, samlinger og profiler. Brug søgningen eller filtrene for at finde det opslag, du har brug for.</p>
      </header>
      ${hubToolbar}
      <div class="lexicon-hub__body">
        ${speciesSection}
        ${opslagskortSection}
      </div>
    </div>
    <script>
    (function () {
      var hub = document.querySelector('[data-lexicon-hub]');
      if (!hub) return;
      var input = hub.querySelector('[data-lexicon-search-input]');
      var empty = hub.querySelector('[data-lexicon-search-empty]');
      var entries = hub.querySelectorAll('[data-lexicon-entry]');
      var tabLinks = hub.querySelectorAll('.lexicon-hub-tabs__link');
      function norm(v) { return String(v || '').toLowerCase().trim(); }
      function applySearch() {
        var q = norm(input && input.value);
        var visible = 0;
        entries.forEach(function (el) {
          var hay = norm(el.getAttribute('data-lexicon-search'));
          var match = !q || hay.indexOf(q) !== -1;
          el.classList.toggle('is-lexicon-hidden', !match);
          if (match) visible += 1;
        });
        if (empty) empty.hidden = !q || visible > 0;
      }
      if (input) input.addEventListener('input', applySearch);
      tabLinks.forEach(function (link) {
        link.addEventListener('click', function () {
          tabLinks.forEach(function (t) { t.classList.remove('is-active'); });
          link.classList.add('is-active');
        });
      });
    })();
    </script>
  </section>`;
}

function renderLexiconDatasheetHero(article) {
  const updatedIso = article.updated || article.date;
  const isOpslagskort = isLexiconOpslagskort(article);
  return `
    <header class="lexicon-datasheet${isOpslagskort ? ' lexicon-datasheet--opslagskort' : ''}">
      <p class="lexicon-datasheet__kicker">${isOpslagskort ? 'Opslagskort · værksted' : 'Materialekort · datasæt'}</p>
      ${
        article.latinName
          ? `<p class="lexicon-datasheet__latin" lang="la"><em>${escapeHtml(article.latinName)}</em></p>`
          : isOpslagskort
            ? `<p class="lexicon-datasheet__topic">${escapeHtml(article.referenceType)}</p>`
            : ''
      }
      <h1>${escapeHtml(article.heading || lexiconDisplayTitle(article))}</h1>
      ${article.description ? `<p class="lexicon-datasheet__lead">${escapeHtml(article.description)}</p>` : ''}
      <dl class="lexicon-datasheet__grid">
        ${
          article.durabilityClass
            ? `<div><dt>Holdbarhed</dt><dd>${escapeHtml(article.durabilityClass)}</dd></div>`
            : ''
        }
        ${
          isOpslagskort
            ? `<div><dt>Emne</dt><dd>${renderLexiconReferenceBadge(article.referenceType)}</dd></div>`
            : `<div><dt>Træfamilie</dt><dd>${renderLexiconWoodBadge(article.woodType)}</dd></div>`
        }
        <div><dt>Anvendelse</dt><dd>${renderLexiconUseBadge(article.woodUse)}</dd></div>
        <div><dt>Opdateret</dt><dd><time datetime="${escapeHtml(updatedIso)}">${escapeHtml(formatDaLongDate(updatedIso))}</time></dd></div>
        <div><dt>Læsetid</dt><dd>${article.readingTime} min.</dd></div>
      </dl>
    </header>`;
}

function renderArticleCard(a) {
  const isFaq = a.section === 'faq';
  const cardClass = isFaq ? 'card card--faq' : 'card';
  const thumb = a.thumbnail
    ? `<a href="${escapeHtml(a.url)}" class="card-thumb-link" tabindex="-1" aria-hidden="true">
      ${renderImage(a.thumbnail, { alt: a.title, className: 'card-thumb', widths: [200, 400, 800], sizes: '(max-width: 640px) 92vw, 341px' })}
    </a>`
    : '';
  const updatedIso = a.updated || a.date;
  const meta = isFaq
    ? `
    <div class="card-meta card-meta--faq">
      ${renderCategoryChip(a.category)}
      <time class="card-date" datetime="${escapeHtml(updatedIso)}">Opdateret ${escapeHtml(formatDaLongDate(updatedIso))}</time>
      <span class="card-read">${a.readingTime} min.</span>
    </div>`
    : `
    <div class="card-meta">
      <span class="badge">${escapeHtml(a.category)}</span>
      <span>${a.readingTime} min. læsning</span>
    </div>`;
  const body = `
    ${meta}
    <h3 class="card-title"><a href="${escapeHtml(a.url)}">${escapeHtml(a.title)}</a></h3>
    <p class="card-excerpt">${escapeHtml(a.description)}</p>`;

  return thumb
    ? `<article class="${cardClass} card--has-thumb">${thumb}<div class="card-inner">${body}</div></article>`
    : `<article class="${cardClass}">${body}</article>`;
}

function renderHomePage({ config, guides, lexicon, faqs, craftsmen = [] }) {
  return `
  <section class="hero">
    <div class="container hero-grid">
      <div>
        <h1>Find en snedker i Danmark</h1>
        <p class="lead">Søg på by eller firmanavn. Kataloget og søgningen i vejledningerne ligger lige under.</p>
        <form action="/haandvaerkere" method="get" class="search-panel" role="search">
          <label class="visually-hidden" for="hero-snedker">Søg snedker efter by eller firmanavn</label>
          <input id="hero-snedker" class="search-panel-input" type="search" name="q" placeholder="By eller firmanavn, fx Aarhus" enterkeyhint="search">
          <button type="submit" class="btn btn-primary">Find snedker</button>
        </form>
        <p>
          <a href="/haandvaerkere">Katalog over snedkere og tømrere</a>
          ·
          <a href="/soeg">Søg i vejledninger og træleksikon</a>
        </p>
      </div>

      <div class="hero-media">
        ${renderImage('/images/hero-snedker.jpg', {
          alt: 'Dansk snedkerværksted med specialfremstillet egetræskøkken',
          className: 'hero-img',
          widths: [400, 800, 1200],
          sizes: '(max-width: 640px) 92vw, 434px',
          eager: true,
        })}
        <div class="hero-float">
          <div>
            <strong>Planlægger du et projekt?</strong><br>
            <span style="color:var(--text-muted); font-size:0.82rem;">Start med et realistisk prisoverslag på 30 sek.</span>
          </div>
          <a href="/beregner" class="btn btn-primary" style="padding:8px 14px; font-size:0.84rem; white-space:nowrap;">Åbn beregner</a>
        </div>
      </div>
    </div>
  </section>

  <section class="section-block">
    <div class="container">
      <div class="grid-4">
        <a href="/guides" class="card" style="text-decoration:none; color:inherit;">
          <div class="icon-box">
            <svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
          </div>
          <h3>Vejledninger</h3>
          <p>Guides til bordplader, indbygningsskabe, priser og valg af fagmand.</p>
        </a>
        <a href="/traeleksikon" class="card" style="text-decoration:none; color:inherit;">
          <div class="icon-box">
            <svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>
          </div>
          <h3>Træleksikon</h3>
          <p>Materialekort for eg, ask og lærk med nøgletal til værkstedet.</p>
        </a>
        <a href="/beregner" class="card" style="text-decoration:none; color:inherit;">
          <div class="icon-box">
            <svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="10" x2="16" y2="10"/><line x1="8" y1="14" x2="12" y2="14"/></svg>
          </div>
          <h3>Prisberegnere</h3>
          <p>Estimer pris på møbler på mål samt træmængde og olieforbrug.</p>
        </a>
        <a href="/haandvaerkere" class="card card-warm" style="text-decoration:none; color:inherit;">
          <div class="icon-box icon-box-warm">
            <svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>
          </div>
          <h3>Håndværkere</h3>
          <p>Find verificerede snedkere og tømrere i hele Danmark.</p>
        </a>
      </div>
    </div>
  </section>

  <section class="section-block band">
    <div class="container feature-split">
      <div>
        ${renderImage('/images/trae-proever.jpg', {
          alt: 'Prøver af eg, ask og lærk med træolie',
          className: 'feature-img',
          widths: [400, 800, 1200],
          sizes: '(max-width: 980px) 92vw, 471px',
        })}
      </div>
      <div>
        <span class="eyebrow">Træleksikon &amp; Materialer</span>
        <h2 style="font-size:1.85rem; margin-bottom:12px;">Vælg den rigtige træsort første gang</h2>
        <p style="color:var(--text-muted); margin-bottom:18px;">Sammenlign hårdhed, fugtbestandighed og vedligeholdelse for de mest populære nordiske træsorter, før du bestiller bordplade eller møbel.</p>
        <div class="pill-list" style="margin-bottom:22px;">
          ${sortLexiconByDisplayTitle(lexicon.filter((item) => item.latinName)).slice(0, 4).map((item) => `<a href="${escapeHtml(item.url)}" class="pill">${escapeHtml(lexiconDisplayTitle(item))}</a>`).join('')}
        </div>
        <div class="btn-row">
          <a href="/beregner/trae-og-bordplade" class="btn btn-primary">Beregn træ &amp; olie</a>
          <a href="/faq" class="btn btn-secondary">Danske regler &amp; FAQ</a>
        </div>
      </div>
    </div>
  </section>

  <section class="section-block">
    <div class="container">
      <div class="section-head">
        <h2>Populære vejledninger</h2>
        <a href="/guides">Se alle vejledninger &rarr;</a>
      </div>
      <div class="grid-3">
        ${guides.slice(0, 3).map(renderArticleCard).join('')}
      </div>
    </div>
  </section>

  ${craftsmen.length > 0 ? `
  <section class="section-block" style="padding-top: 0;">
    <div class="container">
      <div class="section-head">
        <div>
          <h2>Udvalgte håndværkere</h2>
          <p style="margin:4px 0 0; color:var(--text-muted); font-size:0.94rem;">Kontakt et snedkerværksted direkte – eller <a href="/haandvaerkere/tilmeld">opret din egen firmaprofil</a>.</p>
        </div>
        <a href="/haandvaerkere">Se hele kataloget &rarr;</a>
      </div>
      <div class="grid-3">
        ${craftsmen.slice(0, 3).map(renderBusinessCard).join('')}
      </div>
      ${
        craftsmen.length > 3
          ? `<p style="margin-top:16px;">Også i kataloget: ${craftsmen
              .slice(3)
              .map(
                (item) =>
                  `<a href="/haandvaerkere/${escapeHtml(item.slug)}">${escapeHtml(item.companyName)}</a>`
              )
              .join(' · ')}</p>`
          : ''
      }
    </div>
  </section>` : ''}
  `;
}

function renderSectionPage({ sectionKey, sectionConfig, articles, selectedCategory, selectedAnvendelse = '' }) {
  const categorySet = [...new Set(articles.map((a) => a.category))];
  const categories = sectionKey === 'faq' ? sortFaqCategories(categorySet) : categorySet;
  const categoryCounts = categories.reduce((counts, category) => {
    counts[category] = articles.filter((article) => article.category === category).length;
    return counts;
  }, {});
  const selectedCategoryLabel = categories.find(
    (category) => category.toLowerCase() === String(selectedCategory || '').toLowerCase()
  ) || 'Alle';

  let filtered = articles;
  if (selectedCategory) {
    filtered = articles.filter((a) => a.category.toLowerCase() === selectedCategory.toLowerCase());
  }

  const filterNav =
    categories.length > 1
        ? `
      <details class="category-menu">
        <summary>
          <span>${sectionKey === 'faq' ? 'Filtrer efter emne' : 'Filtrer efter kategori'}</span>
          <strong>${escapeHtml(selectedCategoryLabel)}${selectedCategory ? '' : ` · ${articles.length} artikler`}</strong>
        </summary>
        <nav class="category-menu__list" aria-label="${sectionKey === 'faq' ? 'Filtrer efter emne' : 'Filtrer efter kategori'}">
          <a href="/${sectionKey}" class="category-menu__link ${!selectedCategory ? 'active' : ''}">
            <span>Alle</span><small>${articles.length}</small>
          </a>
          ${categories
            .map((cat) => {
              const active = String(selectedCategory || '').toLowerCase() === cat.toLowerCase();
              return `<a href="/${sectionKey}?kategori=${encodeURIComponent(cat)}" class="category-menu__link ${active ? 'active' : ''}">
                <span>${escapeHtml(cat)}</span><small>${categoryCounts[cat]}</small>
              </a>`;
            })
            .join('')}
        </nav>
      </details>`
        : '<div class="section-spacer-sm" aria-hidden="true"></div>';

  const faqHub =
    sectionKey === 'faq'
      ? `
  <section class="section-block faq-hub">
    <div class="container">
      <header class="faq-hub__header">
        <p class="eyebrow">Vidensbase for boligejere</p>
        <h1>Regler og FAQ om snedkerarbejde</h1>
        <p class="lead faq-hub__lead">${escapeHtml(sectionConfig.description)}</p>
        <p class="faq-hub__related">
          Kombinér reglerne med vores
          <a href="/guides/vedligeholdelse-af-trae-olie-lak-saebe-lud">guide til vedligeholdelse af træ</a>,
          <a href="/beregner/moebel-pris">prisberegner</a> og
          <a href="/traeleksikon/eg">træsorten eg i Træleksikon</a>.
        </p>
      </header>
      ${filterNav}
      <div class="grid-3 faq-grid">
        ${
          filtered.length > 0
            ? filtered.map(renderArticleCard).join('')
            : '<p class="faq-empty">Ingen artikler i denne kategori endnu.</p>'
        }
      </div>
    </div>
  </section>`
      : '';

  if (sectionKey === 'faq') {
    return `
  ${faqHub}`;
  }

  if (sectionKey === 'traeleksikon') {
    return `
  ${renderLexiconHubPage({ sectionConfig, articles, selectedAnvendelse })}`;
  }

  return `
  <section class="section-block guides-hub">
    <div class="container">
      <header class="guides-hub__header">
        <p class="eyebrow">Praktisk viden til dit træprojekt</p>
        <h1>Vejledninger til snedkerarbejde</h1>
        <p class="lead" style="color: var(--text-muted); max-width: 720px;">${escapeHtml(sectionConfig.description)}</p>
      </header>
      ${filterNav}
      <div class="grid-3">
        ${
          filtered.length > 0
            ? filtered.map(renderArticleCard).join('')
            : '<p>Ingen artikler fundet i denne kategori endnu.</p>'
        }
      </div>
    </div>
  </section>`;
}

function renderArticlePage({ article, sectionConfig, related }) {
  const breadcrumbs = [
    { name: 'Forside', url: '/' },
    { name: sectionConfig.label, url: `/${article.section}` },
    { name: article.title, url: article.url },
  ];

  const isFaqArticle = article.section === 'faq';
  const isLexiconArticle = article.section === 'traeleksikon';
  const updatedIso = article.updated || article.date;

  const lexiconHeroHtml = isLexiconArticle ? renderLexiconDatasheetHero(article) : '';

  const faqHtml = article.faqItems && article.faqItems.length > 0
    ? `
    <section class="faq-block faq-accordion" aria-labelledby="faq-accordion-title">
      <h2 id="faq-accordion-title">Ofte stillede spørgsmål</h2>
      ${article.faqItems
        .map(
          (f) => `
        <details class="faq-item">
          <summary>${escapeHtml(f.question)}</summary>
          <div class="faq-item__answer"><p>${escapeHtml(f.answer)}</p></div>
        </details>`
        )
        .join('')}
    </section>`
    : '';

  const articleMeta = isFaqArticle
    ? `
      <div class="article-header-meta">
        ${renderCategoryChip(article.category)}
        <time datetime="${escapeHtml(updatedIso)}">Opdateret ${escapeHtml(formatDaLongDate(updatedIso))}</time>
        <span>${article.readingTime} min. læsning</span>
      </div>`
    : isLexiconArticle
      ? ''
      : '';

  const mobileTocHtml =
    article.toc && article.toc.length > 1
      ? `
      <details class="article-toc-mobile">
        <summary class="article-toc-mobile__summary">
          <span class="article-toc-mobile__label">Indholdsfortegnelse</span>
          <span class="article-toc-mobile__meta">${article.toc.length} afsnit</span>
        </summary>
        <nav aria-label="Indholdsfortegnelse">
          <ol class="article-toc-mobile__list">
            ${article.toc
              .map(
                (item) =>
                  `<li class="toc-h${item.depth}"><a href="#${escapeHtml(item.id)}">${escapeHtml(item.text)}</a></li>`
              )
              .join('')}
          </ol>
        </nav>
      </details>`
      : '';

  const articleBodyClass = isFaqArticle || isLexiconArticle ? ' article-prose' : '';
  const layoutClass = isFaqArticle ? ' article-layout--faq' : isLexiconArticle ? ' article-layout--lexicon' : '';
  const mainClass = isFaqArticle ? ' faq-article' : isLexiconArticle ? ' lexicon-article' : '';

  return `
  ${renderBreadcrumbs(breadcrumbs)}
  <div class="container article-layout${layoutClass}">
    <article class="article-main${mainClass}">
      ${articleMeta}
      ${isLexiconArticle ? lexiconHeroHtml : `<h1>${escapeHtml(article.title)}</h1>`}
      ${
        !isLexiconArticle && article.description
          ? `<p class="article-lead">${escapeHtml(article.description)}</p>`
          : ''
      }

      ${mobileTocHtml}

      <div class="article-body${articleBodyClass}">
        ${article.html}
      </div>

      ${isLexiconArticle ? '' : faqHtml}

      ${renderArticleTransparency(article)}
    </article>

    ${renderArticleSidebar({ article, related })}
  </div>`;
}

function renderCalculatorsHub() {
  return `
  <section class="section-block" style="padding-top: 20px;">
    <div class="container">
      <h1>Snedker- &amp; Træberegnere</h1>
      <p class="lead" style="color: var(--text-muted); max-width: 700px;">Gratis værktøjer til at estimere pris og materialeforbrug, før du indhenter tilbud fra en snedker.</p>
      <div class="grid-2" style="margin-top: 24px;">
        <div class="card">
          <span class="badge">Mest populær</span>
          <h2><a href="/beregner/moebel-pris">Møbel- &amp; Snedkerpris Beregner</a></h2>
          <p>Vejledende prisspænd inkl. moms for skab, reol, spisebord eller snedkerkøkken – med korrekt enhed (m² front, bordplade eller løbende meter).</p>
          <div style="margin-top: 10px;">
            <a href="/beregner/moebel-pris" class="btn btn-primary">Start møbelberegner</a>
          </div>
        </div>
        <div class="card">
          <span class="badge">Materialer</span>
          <h2><a href="/beregner/trae-og-bordplade">Træ- &amp; Bordplade Beregner</a></h2>
          <p>Beregn m², m³, vejgt og hvor meget <strong>hårdvoksolie</strong> du bør købe – med tydelige scenarier for vedligehold vs. ny bordplade.</p>
          <div style="margin-top: 10px;">
            <a href="/beregner/trae-og-bordplade" class="btn btn-primary">Start træberegner</a>
          </div>
        </div>
      </div>
    </div>
  </section>`;
}

function renderFurnitureCalculator() {
  const rates = getCalculatorRates();
  const f = rates.furniture;
  const hovedstadMult = (f.regions.find((r) => r.id === 'hovedstaden') || { multiplier: 1.08 }).multiplier;
  const skabDef = f.projectTypes.skab.defaults;
  const updatedLabel = formatRatesUpdatedDa(rates.lastUpdated);
  const skabSummary = escapeHtml(f.projectTypes.skab.summary || '');

  return `
  ${renderBreadcrumbs([
    { name: 'Forside', url: '/' },
    { name: 'Beregnere', url: '/beregner' },
    { name: 'Møbel- & Snedkerpris', url: '/beregner/moebel-pris' },
  ])}
  <section class="section-block furniture-calc-page" style="padding-top: 20px;">
    <div class="container">
      <div class="furniture-calc-intro">
        <h1>Møbel- &amp; Snedkerpris Beregner</h1>
        <p class="lead">Vejledende prisspænd inkl. 25&nbsp;% moms på specialfremstillet snedkerarbejde – med korrekt måleenhed pr. projekttype.</p>
        <details class="calc-intro-details">
          <summary>Om prisoverslaget</summary>
          <p>Tallet er et spænd, ikke et tilbud. Skab og reol regnes ud fra frontens areal, et spisebord ud fra bordpladens flade, og et snedkerkøkken ud fra løbende meter. Materiale, overflade og detaljer flytter prisen, og montering i hovedstadsområdet lægges kun på arbejdet. Brug resultatet, når du sammenligner skriftlige tilbud, og bed snedkeren om at skrive, hvad der er inkluderet: opmåling, beslag, sokkel og tilpasning på stedet. Se også <a href="/guides/hvad-koster-en-snedker-i-timen">guiden til snedkerens timepris</a>.</p>
        </details>
        <p class="calc-updated">Priser sidst opdateret: <span class="calc-stat-value">${escapeHtml(updatedLabel)}</span></p>
      </div>

      <div class="calc-card calc-card--furniture">
        <div class="calc-grid calc-grid--furniture">
          <form id="furniture-calc-form" class="furniture-calc-form">
            <p class="wood-form-eyebrow">Projekt</p>
            <div class="form-group">
              <label for="f-type">Projekttype</label>
              <select id="f-type">
                <option value="skab">Indbygget garderobeskab / niche</option>
                <option value="reol">Bogreol / vægreol på mål</option>
                <option value="bord">Massivt spisebord</option>
                <option value="koekken">Snedkerkøkken (pr. løbende meter)</option>
              </select>
            </div>
            <p class="f-type-summary" id="f-type-summary">${skabSummary}</p>

            <p class="wood-form-eyebrow">Mål</p>
            <div class="form-row-2">
              <div class="form-group">
                <label for="f-width" id="f-label-a">Bredde front (cm)</label>
                <input type="number" id="f-width" value="${skabDef.dimA}" min="40" max="800" inputmode="decimal" placeholder="fx 220">
              </div>
              <div class="form-group">
                <label for="f-height" id="f-label-b">Højde (cm)</label>
                <input type="number" id="f-height" value="${skabDef.dimB}" min="30" max="400" inputmode="decimal" placeholder="fx 240">
              </div>
            </div>
            <p class="form-hint" id="f-dim-hint"></p>
            <p class="form-hint form-hint-warn" id="f-dim-warn" hidden></p>

            <p class="wood-form-eyebrow">Materiale &amp; finish</p>
            <div class="form-group">
              <label for="f-material">Materiale</label>
              <select id="f-material">
                ${renderCalcMultiplierOptions(f.materials)}
              </select>
            </div>

            <div class="form-row-2">
              <div class="form-group">
                <label for="f-finish">Overfladebehandling</label>
                <select id="f-finish">
                  ${renderCalcMultiplierOptions(f.finishes)}
                </select>
              </div>
              <div class="form-group">
                <label for="f-complexity">Detaljer &amp; beslag</label>
                <select id="f-complexity">
                  ${renderCalcMultiplierOptions(f.complexity)}
                </select>
              </div>
            </div>

            <p class="wood-form-eyebrow">Montering &amp; region</p>
            <div class="form-group">
              <label for="f-region">Geografi (påvirker arbejde &amp; montering)</label>
              <select id="f-region">
                ${renderRegionOptions(f.regions)}
              </select>
            </div>
            <div class="form-group">
              <label class="calc-checkbox-label">
                <input type="checkbox" id="f-install" checked>
                Inkluder opmåling &amp; montering på adressen
              </label>
            </div>

            <details class="calc-method">
              <summary>Sådan beregner vi</summary>
              <ul>
                <li><strong>Skab &amp; reol:</strong> frontareal (m²) × kr/m² (min. areal gælder).</li>
                <li><strong>Spisebord:</strong> bordplade længde × bredde (m²) × kr/m².</li>
                <li><strong>Snedkerkøkken:</strong> løbende meter (cm ÷ 100) × kr/lm; min. ${f.minLinearMeters.koekken} lm.</li>
                <li>${Math.round(f.materialShare * 100)}&nbsp;% materialer / ${Math.round(f.laborShare * 100)}&nbsp;% værksted ex moms, med valgte multiplikatorer.</li>
                <li>Hovedstadsområdet: +${Math.round((hovedstadMult - 1) * 100)}&nbsp;% på arbejde og montering (ikke materialer).</li>
                <li>Spænd ±${Math.round((1 - f.rangeLow) * 100)}–${Math.round((f.rangeHigh - 1) * 100)}&nbsp;% omkring midtestimat.</li>
              </ul>
            </details>
          </form>

          <div class="calc-result calc-result--furniture" aria-live="polite">
            <span class="badge">Vejledende prisoverslag</span>
            <p class="calc-result-kicker">Estimeret total</p>
            <div class="price-big" id="f-total-range">–</div>
            <p class="calc-range-note">Inkl. moms · midt i intervallet: <span class="calc-stat-value" id="f-total-mid">–</span></p>

            <div class="calc-stat-grid">
              <div class="calc-stat">
                <span class="calc-stat-label" id="f-basis-label">Grundlag</span>
                <span class="calc-stat-value" id="f-basis-value">–</span>
              </div>
              <div class="calc-stat">
                <span class="calc-stat-label">Basis ex moms</span>
                <span class="calc-stat-value" id="f-raw-base">–</span>
              </div>
              <div class="calc-stat">
                <span class="calc-stat-label">Materialer ex moms</span>
                <span class="calc-stat-value" id="f-mat-cost">–</span>
              </div>
              <div class="calc-stat">
                <span class="calc-stat-label">Værksted ex moms</span>
                <span class="calc-stat-value" id="f-labor-cost">–</span>
              </div>
            </div>

            <div class="calc-price-panel">
              <div class="result-line"><span>Montering (ekskl. moms)</span><span class="calc-stat-value" id="f-install-cost">–</span></div>
              <div class="result-line"><span>Moms 25%</span><span class="calc-stat-value" id="f-vat">–</span></div>
            </div>

            <p class="calc-disclaimer">
              Ikke bindende – indhent 2–3 skriftlige tilbud (AB Forbruger).
              <a href="/haandvaerkere">Find snedker</a> ·
              <a href="/faq/haandvaerkerfradrag-snedker">Håndværkerfradrag</a> ·
              <a href="/faq/traeterrasse-carport-br18-regler">BR18: terrasse &amp; carport</a>
            </p>
            <div class="calc-cta-row calc-cta-row--split">
              <a href="/haandvaerkere" class="btn btn-secondary">Find snedker</a>
              <a href="/beregner/trae-og-bordplade" class="btn btn-secondary">Træ &amp; olie</a>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>

  <script>
    (function() {
      ${getFurnitureCalcScriptFunctions()}
      const F = ${serializeRatesForScript()}.furniture;
      const dkk = (n) => n.toLocaleString('da-DK') + ' kr.';

      function applyProjectType(resetDims) {
        const type = document.getElementById('f-type').value;
        const meta = getFurnitureProjectMeta(F, type);
        document.getElementById('f-label-a').textContent = meta.labelA;
        document.getElementById('f-label-b').textContent = meta.labelB;
        document.getElementById('f-type-summary').textContent = meta.summary || '';
        document.getElementById('f-dim-hint').textContent = meta.hint || '';
        const wEl = document.getElementById('f-width');
        const hEl = document.getElementById('f-height');
        wEl.min = meta.limits.dimA.min;
        wEl.max = meta.limits.dimA.max;
        hEl.min = meta.limits.dimB.min;
        hEl.max = meta.limits.dimB.max;
        wEl.placeholder = meta.placeholderA || '';
        hEl.placeholder = meta.placeholderB || '';
        if (resetDims) {
          wEl.value = meta.defaults.dimA;
          hEl.value = meta.defaults.dimB;
        }
      }

      function showWarnings(warnings) {
        const warnEl = document.getElementById('f-dim-warn');
        const msgs = warnings.filter(Boolean);
        if (msgs.length) {
          warnEl.textContent = msgs.join(' ');
          warnEl.hidden = false;
        } else {
          warnEl.hidden = true;
          warnEl.textContent = '';
        }
      }

      function calc() {
        const type = document.getElementById('f-type').value;
        const r = computeFurnitureMetrics(
          {
            projectType: type,
            dimAcm: document.getElementById('f-width').value,
            dimBcm: document.getElementById('f-height').value,
            materialMultiplier: document.getElementById('f-material').value,
            finishMultiplier: document.getElementById('f-finish').value,
            complexityMultiplier: document.getElementById('f-complexity').value,
            regionMultiplier: document.getElementById('f-region').value,
            includeInstall: document.getElementById('f-install').checked,
          },
          F
        );

        showWarnings(r.warnings);

        if (!r.validDimensions) {
          document.getElementById('f-total-range').textContent = '–';
          document.getElementById('f-total-mid').textContent = '–';
          document.getElementById('f-basis-label').textContent = r.basisLabel || 'Grundlag';
          document.getElementById('f-basis-value').textContent = '–';
          document.getElementById('f-raw-base').textContent = '–';
          document.getElementById('f-mat-cost').textContent = '–';
          document.getElementById('f-labor-cost').textContent = '–';
          document.getElementById('f-install-cost').textContent = '–';
          document.getElementById('f-vat').textContent = '–';
          return;
        }

        const basisText =
          r.basisUnit === 'lm'
            ? r.basisValue.toFixed(2) + ' lm'
            : r.basisValue.toFixed(2) + ' m²';

        document.getElementById('f-total-range').textContent =
          dkk(r.lowInclVat) + ' – ' + dkk(r.highInclVat);
        document.getElementById('f-total-mid').textContent = dkk(r.midInclVat);
        document.getElementById('f-basis-label').textContent = r.basisLabel;
        document.getElementById('f-basis-value').textContent = basisText;
        document.getElementById('f-raw-base').textContent = dkk(roundDkk100(r.rawBaseExVat));
        document.getElementById('f-mat-cost').textContent = dkk(r.materialExVat);
        document.getElementById('f-labor-cost').textContent = dkk(r.laborExVat);
        document.getElementById('f-install-cost').textContent = r.includeInstall
          ? dkk(r.installExVat)
          : '0 kr.';
        document.getElementById('f-vat').textContent = dkk(r.vat);
      }

      document.getElementById('f-type').addEventListener('change', () => {
        applyProjectType(true);
        calc();
      });
      document.getElementById('furniture-calc-form').addEventListener('input', calc);

      applyProjectType(false);
      calc();
    })();
  </script>`;
}

function renderWoodCalculator() {
  const rates = getCalculatorRates();
  const wood = rates.wood;
  const def = wood.defaults;
  const lim = wood.limits;
  const updatedLabel = formatRatesUpdatedDa(rates.lastUpdated);

  return `
  ${renderBreadcrumbs([
    { name: 'Forside', url: '/' },
    { name: 'Beregnere', url: '/beregner' },
    { name: 'Træ- & Bordplade Beregner', url: '/beregner/trae-og-bordplade' },
  ])}
  <section class="section-block wood-calc-page" style="padding-top: 20px;">
    <div class="container">
      <div class="wood-calc-intro">
        <h1>Træ- &amp; Bordplade Beregner</h1>
        <p class="lead">Indtast mål og træsort for at beregne pladens vægt og vejledende forbrug af <strong>hårdvoksolie</strong>.</p>
        <details class="calc-intro-details">
          <summary>Om beregningen</summary>
          <p>Vægten beregnes ud fra træsortens densitet ved omkring 12 procent fugt. Olieforbruget er vejledende og indeholder et lille tillæg. Lak, sæbe og lud indgår ikke. Tjek producentens dækning på en prøve, før du køber ind til hele fladen.</p>
        </details>
        <p class="calc-updated">Parametre sidst opdateret: <span class="calc-stat-value">${escapeHtml(updatedLabel)}</span></p>
      </div>

      <div class="calc-card calc-card--wood">
        <div class="calc-grid calc-grid--wood">
          <form id="wood-calc-form" class="wood-calc-form">
            <p class="wood-form-eyebrow">Plademål</p>
            <div class="form-row-2">
              <div class="form-group">
                <label for="w-len">Længde (cm)</label>
                <input type="number" id="w-len" value="${def.lengthCm}" min="${lim.lengthCm.min}" max="${lim.lengthCm.max}" inputmode="decimal" placeholder="fx 240" aria-describedby="w-dim-hint">
              </div>
              <div class="form-group">
                <label for="w-wid">Bredde (cm)</label>
                <input type="number" id="w-wid" value="${def.widthCm}" min="${lim.widthCm.min}" max="${lim.widthCm.max}" inputmode="decimal" placeholder="fx 62">
              </div>
            </div>
            <p class="form-hint" id="w-dim-hint">Mål af den færdige plade – ikke rå spænd, der skal høvles.</p>
            <p class="form-hint form-hint-warn" id="w-dim-warn" hidden></p>

            <p class="wood-form-eyebrow">Materiale</p>
            <div class="form-row-2">
              <div class="form-group">
                <label for="w-thick">Tykkelse (mm)</label>
                <input type="number" id="w-thick" value="${def.thicknessMm}" min="${lim.thicknessMm.min}" max="${lim.thicknessMm.max}" inputmode="decimal">
              </div>
              <div class="form-group">
                <label for="w-species">Træsort</label>
                <select id="w-species">
                  ${renderWoodSpeciesOptions(wood.species)}
                </select>
              </div>
            </div>
            <p class="form-hint">Densitet ved ca. 12&nbsp;% træfugt – vejledende for løft og understøtning.</p>

            <p class="wood-form-eyebrow">Oliebehandling</p>
            <div class="form-group">
              <label for="w-scenario">Scenarie</label>
              <select id="w-scenario">
                ${renderWoodCoatOptions(wood.coatScenarios)}
              </select>
              <p class="form-hint" id="w-scenario-hint"></p>
            </div>

            <p class="form-hint calc-lac-note">${escapeHtml(wood.lacquerNote)}</p>

            <details class="calc-method">
              <summary>Sådan beregner vi</summary>
              <ul>
                <li>Areal = længde × bredde (m²); volumen = areal × tykkelse (m³).</li>
                <li>Vægt = volumen × valgt densitet (kg/m³).</li>
                <li>Olie: (fladeareal × antal lag) ÷ ${wood.oilCoverageM2PerLiterPerCoat} m²/L pr. lag, med ${Math.round((wood.wasteFactorOil - 1) * 100)}&nbsp;% sikkerhedsmargin (min. ${wood.minOilLiters} L).</li>
                <li>${escapeHtml(wood.oilCoverageNote)}</li>
              </ul>
            </details>
          </form>

          <div class="calc-result calc-result--wood" aria-live="polite">
            <span class="badge">Materialestimat</span>
            <p class="calc-result-kicker">Overfladeareal</p>
            <div class="price-big" id="w-area">–</div>

            <div class="calc-stat-grid">
              <div class="calc-stat">
                <span class="calc-stat-label">Volumen</span>
                <span class="calc-stat-value" id="w-vol">–</span>
              </div>
              <div class="calc-stat">
                <span class="calc-stat-label">Vægt</span>
                <span class="calc-stat-value" id="w-weight">–</span>
              </div>
              <div class="calc-stat">
                <span class="calc-stat-label" id="w-treat-label">Olierede flader</span>
                <span class="calc-stat-value" id="w-treat-summary">–</span>
              </div>
              <div class="calc-stat">
                <span class="calc-stat-label">Lag i alt</span>
                <span class="calc-stat-value" id="w-coat-count">–</span>
              </div>
            </div>

            <div class="calc-oil-panel">
              <span class="calc-oil-label">Anbefalet hårdvoksolie</span>
              <span class="calc-oil-value" id="w-oil">–</span>
              <p class="form-hint" id="w-bottle-hint" style="margin: 8px 0 0;"></p>
            </div>

            <p class="calc-disclaimer">Vejledende – producentens datablad kan afvige. Tjek altid dækning på emneprøve.</p>
            <div class="calc-cta-row calc-cta-row--split">
              <a href="/guides/vedligeholdelse-af-trae-olie-lak-saebe-lud" class="btn btn-secondary">Guide: vedligeholdelse</a>
              <a href="/haandvaerkere" class="btn btn-secondary">Find snedker</a>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>

  <script>
    (function() {
      ${getWoodCalcScriptFunctions()}
      const WOOD = ${serializeRatesForScript()}.wood;
      const scenarios = WOOD.coatScenarios || [];

      function updateScenarioHint() {
        const id = document.getElementById('w-scenario').value;
        const sc = scenarios.find((s) => s.id === id) || scenarios[0];
        document.getElementById('w-scenario-hint').textContent = sc && sc.hint ? sc.hint : '';
      }

      function calc() {
        const r = computeWoodMetrics(
          {
            lengthCm: document.getElementById('w-len').value,
            widthCm: document.getElementById('w-wid').value,
            thicknessMm: document.getElementById('w-thick').value,
            densityKgM3: document.getElementById('w-species').value,
            scenarioId: document.getElementById('w-scenario').value,
          },
          WOOD
        );

        const warn = document.getElementById('w-dim-warn');
        if (!r.validDimensions) {
          const lim = WOOD.limits;
          warn.textContent =
            'Angiv mål inden for intervallet: længde ' +
            lim.lengthCm.min + '–' + lim.lengthCm.max +
            ' cm, bredde ' + lim.widthCm.min + '–' + lim.widthCm.max +
            ' cm, tykkelse ' + lim.thicknessMm.min + '–' + lim.thicknessMm.max + ' mm.';
          warn.hidden = false;
        } else {
          warn.hidden = true;
        }

        document.getElementById('w-area').textContent = r.validDimensions ? r.areaM2.toFixed(2) + ' m²' : '–';
        document.getElementById('w-vol').textContent = r.validDimensions ? r.volumeM3.toFixed(4) + ' m³' : '–';
        document.getElementById('w-weight').textContent = r.validDimensions ? Math.round(r.weightKg) + ' kg' : '–';
        document.getElementById('w-treat-label').textContent =
          r.scenario.faces > 1 ? 'Olierede flader (top + bund)' : 'Olierede flader (overside)';
        document.getElementById('w-treat-summary').textContent = r.validDimensions
          ? r.treatedFaceAreaM2.toFixed(2) + ' m²'
          : '–';
        document.getElementById('w-coat-count').textContent = r.validDimensions
          ? String(r.totalCoatApplications)
          : '–';
        document.getElementById('w-oil').textContent = r.validDimensions
          ? r.oilLiters.toFixed(2) + ' liter'
          : '–';
        const bottleEl = document.getElementById('w-bottle-hint');
        if (r.validDimensions && r.suggestedBottleLiters) {
          bottleEl.textContent =
            'Typisk handelsstørrelse: køb mindst ' +
            r.suggestedBottleLiters.toLocaleString('da-DK') +
            ' L (flasker fx 0,75 / 2,5 L).';
        } else {
          bottleEl.textContent = '';
        }
        updateScenarioHint();
      }

      document.getElementById('w-scenario').addEventListener('change', calc);
      document.getElementById('wood-calc-form').addEventListener('input', calc);
      updateScenarioHint();
      calc();
    })();
  </script>`;
}

function renderSearchPage({ query, results }) {
  return `
  ${renderBreadcrumbs([
    { name: 'Forside', url: '/' },
    { name: 'Søgning', url: '/soeg' },
  ])}
  <section class="section-block" style="padding-top: 20px;">
    <div class="container">
      <h1>Søg på SnedkerGuiden</h1>
      <form action="/soeg" method="GET" class="search-panel">
        <input type="search" name="q" value="${escapeHtml(query)}" placeholder="Søg efter eg, bordplade, pris, snedker..." class="search-panel-input">
        <button type="submit" class="btn btn-primary">Søg</button>
      </form>

      ${query ? `<p style="color: var(--text-muted);">Fandt <strong>${results.length}</strong> resultater for "${escapeHtml(query)}".</p>` : '<p class="search-empty">Skriv et ord ovenfor. Vi leder i vejledninger, træleksikon og FAQ.</p>'}
      ${results.length
        ? `<div class="grid-3">${results.map(renderArticleCard).join('')}</div>`
        : query
          ? '<div class="card"><p>Ingen artikler matchede. Prøv et kortere ord, for eksempel eg, olie eller fradrag.</p></div>'
          : ''}
    </div>
  </section>`;
}

module.exports = {
  renderHomePage,
  renderSectionPage,
  renderArticlePage,
  renderCalculatorsHub,
  renderFurnitureCalculator,
  renderWoodCalculator,
  renderSearchPage,
};
