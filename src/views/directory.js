const { escapeHtml } = require('../lib/content');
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
const {
  REGIONS,
  SPECIALTIES,
  DEFAULT_THUMBNAILS,
  PLANS,
  LISTING_PLAN_ID,
  getMapCoords,
  getOpenStatus,
  getDefaultThumbnail,
  checkoutPriceDkk,
  getAnnualPlanMeta,
} = require('../lib/directory');

function listingStatusLabel(status) {
  if (status === 'awaiting_transfer' || status === 'pending_payment') return 'Afventer MobilePay';
  if (status === 'active') return 'Aktiv';
  if (status === 'paused') return 'På pause';
  if (status === 'expired') return 'Udløbet';
  return String(status || '');
}

function mobilePayDisplay(config) {
  const number = String((config && config.mobilePayNumber) || '').replace(/\s+/g, '');
  return { number, ready: /^\d{5,12}$/.test(number) };
}

// Keep fallback imagery tied to the craft instead of rotating it randomly.
// A stable visual signal makes the catalogue easier to scan and avoids making
// two different companies look as if they offer the same work.
function listingThumbnail(item) {
  if (item.thumbnail) return item.thumbnail;
  return getDefaultThumbnail(item.specialty);
}

function renderBusinessCard(item) {
  const isPro = item.plan === 'pro';
  const thumb = listingThumbnail(item);
  const openStatus = getOpenStatus(item.openingHours);
  const ratingBadge = item.rating
    ? `<span class="overlay-pill rating"><span class="star">&#9733;</span> ${escapeHtml(`${Number(item.rating).toFixed(1)}/5`)}</span>`
    : '<span class="overlay-pill rating">Ny profil</span>';
  return `
  <article class="pro-card ${isPro ? 'is-pro' : ''}">
    <div class="pro-thumb-wrap">
      <div class="pro-thumb-link">
        ${renderImage(thumb, { alt: '', className: 'pro-thumb', widths: [200, 400, 800], sizes: '(max-width: 640px) 92vw, 341px' })}
      </div>
      <div class="pro-thumb-top">
        <div class="pro-card-badges">
          <span class="overlay-pill">${escapeHtml(item.specialty)}</span>
          ${isPro ? '<span class="overlay-pill overlay-pill-pro">&#9733; Pro</span>' : ''}
        </div>
        ${ratingBadge}
      </div>
      <div class="pro-thumb-bottom">
        <span class="overlay-pill ${openStatus.isOpen ? 'open' : ''}">${escapeHtml(openStatus.label)}</span>
      </div>
    </div>

    <div class="pro-card-body">
      <div class="pro-card-copy">
        <h3 class="pro-card-title">
          <a href="/haandvaerkere/${escapeHtml(item.slug)}">${escapeHtml(item.companyName)}</a>
        </h3>
        <p class="pro-card-bio">${escapeHtml(item.shortBio)}</p>
      </div>

      <div class="pro-card-footer">
        <div class="pro-meta-row">
          <span class="pro-meta-loc">&#128205; ${escapeHtml(item.city)}${item.city ? ', ' : ''}${escapeHtml(item.region)}</span>
          ${item.phone
            ? `<a href="tel:${escapeHtml(item.phone.replace(/\s+/g, ''))}" class="pro-phone">Ring <span>${escapeHtml(item.phone)}</span></a>`
            : ''}
        </div>
        <div class="pro-actions">
          <a href="/haandvaerkere/${escapeHtml(item.slug)}" class="btn btn-primary pro-btn-profile" aria-label="Se profil for ${escapeHtml(item.companyName)}">Se profil <span aria-hidden="true">&rarr;</span></a>
        </div>
      </div>
    </div>
  </article>`;
}

function renderDirectoryPage({ listings, totalListings = listings.length, activeListingCount = totalListings, searchFallback = false, page = 1, totalPages = 1, region, specialty, query, listingsFree = false }) {
  const registerLabel = listingsFree ? 'gratis' : '100 kr./år';
  const hasFilters = Boolean(region || specialty || query);
  const activeFilterValues = [
    query ? `"${String(query).slice(0, 30)}${String(query).length > 30 ? '…' : ''}"` : '',
    specialty,
    region,
  ].filter(Boolean);
  const activeFilterSummary = activeFilterValues.length ? activeFilterValues.join(' · ') : 'Ingen filtre aktive';
  const directoryUrl = (targetPage) => {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (specialty) params.set('fag', specialty);
    if (region) params.set('region', region);
    if (targetPage > 1) params.set('page', String(targetPage));
    const suffix = params.toString();
    return `/haandvaerkere${suffix ? `?${suffix}` : ''}`;
  };
  const pagination = totalPages > 1
    ? `<nav class="dir-pagination" aria-label="Sider i kataloget">
        ${page > 1 ? `<a href="${escapeHtml(directoryUrl(page - 1))}" rel="prev">&larr; Forrige</a>` : '<span class="is-disabled">&larr; Forrige</span>'}
        <span>Side ${page} af ${totalPages}</span>
        ${page < totalPages ? `<a href="${escapeHtml(directoryUrl(page + 1))}" rel="next">Næste &rarr;</a>` : '<span class="is-disabled">Næste &rarr;</span>'}
      </nav>`
    : '';

  return `
  <section class="hero hero--directory">
    <div class="container dir-hero">
      <div class="dir-hero__copy">
        <p class="dir-kicker">SnedkerGuiden · Håndværkerkatalog</p>
        <h1>Find en snedker eller tømrer</h1>
        <p class="lead">Søg på firmanavn, fagområde eller by. Du kan sammenligne profiler og kontakte værksteder direkte.</p>
        <div class="dir-hero__meta" aria-label="Om kataloget">
          <span><strong>${activeListingCount}</strong> aktive profiler</span>
          <span>Fagområder og regioner</span>
          <span>Direkte kontakt</span>
        </div>
      </div>
      <div class="dir-hero__aside">
        <span class="dir-hero__aside-label">For fagfolk</span>
        <a href="/haandvaerkere/tilmeld">Opret firmaprofil <span aria-hidden="true">&rarr;</span></a>
        <span class="dir-hero__aside-note">${escapeHtml(registerLabel)}</span>
      </div>
    </div>
  </section>

  <section class="section-block haandvaerkere-catalog">
    <div class="container">
      <form method="GET" action="/haandvaerkere" class="dir-toolbar card" role="search">
        <div class="dir-toolbar__head">
          <div>
            <p class="dir-toolbar__eyebrow">Katalog</p>
          <h2>Søg i kataloget</h2>
          </div>
          <span id="dir-count" class="dir-toolbar__count" aria-live="polite">${searchFallback ? 'Ingen præcise match' : `${totalListings} resultat${totalListings === 1 ? '' : 'er'}`}</span>
        </div>

        <div class="dir-search-row">
          <div class="dir-search-field form-group">
            <label for="dir-q">Søg på navn eller by</label>
            <div class="dir-search-field__control">
              <span class="dir-search-icon" aria-hidden="true"></span>
              <input type="search" id="dir-q" name="q" value="${escapeHtml(query)}" autocomplete="off" enterkeyhint="search" aria-describedby="dir-count" placeholder="Fx Aarhus, møbelsnedker eller Kjeldtoft">
            </div>
          </div>
          <button type="submit" class="btn btn-primary">Find profiler <span aria-hidden="true">&rarr;</span></button>
        </div>

        <details class="dir-filter-details" ${hasFilters ? 'open' : ''}>
          <summary>
            <span class="dir-filter-summary__label">Filtrér resultater</span>
            <span class="dir-filter-summary__value">${escapeHtml(activeFilterSummary)}</span>
          </summary>
          <div class="dir-filter-details__body">
            <div class="form-group">
              <label for="dir-spec">Fagområde</label>
              <select id="dir-spec" name="fag">
                <option value="">Alle fagområder</option>
                ${SPECIALTIES.map((s) => `<option value="${escapeHtml(s)}" ${specialty === s ? 'selected' : ''}>${escapeHtml(s)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label for="dir-reg">Region</label>
              <select id="dir-reg" name="region">
                <option value="">Hele Danmark</option>
                ${REGIONS.filter((r) => r !== 'Hele Danmark').map((r) => `<option value="${escapeHtml(r)}" ${region === r ? 'selected' : ''}>${escapeHtml(r)}</option>`).join('')}
              </select>
            </div>
            ${hasFilters ? '<a href="/haandvaerkere" class="dir-reset-link">Ryd alle filtre</a>' : ''}
          </div>
        </details>
      </form>

      ${searchFallback ? `<div class="dir-search-feedback" role="status">
        <strong>Ingen præcise match for “${escapeHtml(query)}”.</strong>
        ${activeListingCount > 0
          ? `<span>Her er ${listings.length} profiler fra hele landet, så du stadig kan komme videre. Prøv en anden stavemåde eller by, eller <a href="/haandvaerkere">vis alle ${activeListingCount} aktive profiler</a>.</span>`
          : '<span>Der er endnu ingen aktive profiler. Du kan prøve igen senere eller <a href="/haandvaerkere/tilmeld">oprette en firmaprofil</a>.</span>'}
      </div>` : ''}

      <div class="dir-results-head">
        <div>
          <p class="dir-results-head__eyebrow">Resultater</p>
          <h2>${searchFallback ? 'Profiler i kataloget' : 'Aktive håndværkere'}</h2>
        </div>
        <span>Fremhævede profiler vises øverst</span>
      </div>

      ${listings.length > 0
        ? `<div class="grid-3">${listings.map(renderBusinessCard).join('')}</div>`
        : `<div class="card"><p>Ingen håndværkere matchede dine kriterier. <a href="/haandvaerkere">Se hele kataloget</a> eller <a href="/haandvaerkere/tilmeld">opret en ny firmaprofil</a>.</p></div>`}

      ${pagination}
    </div>
  </section>`;
}

function profileHeading(item) {
  const name = String(item.companyName || '').trim();
  if (name.length >= 20) return name;
  const trade = String(item.specialty || 'snedker').trim().toLowerCase();
  const place = String(item.city || item.region || 'Danmark').trim();
  return `${name}, ${trade} i ${place}`;
}

function renderWebsiteControl(website) {
  const url = String(website || '').trim();
  if (!url) return '';
  let host = '';
  try {
    host = new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    host = '';
  }
  if (host === 'riis-snedkerier.dk') {
    return `<p style="margin:0; font-size:0.95rem;">Besøg hjemmeside: riis-snedkerier.dk</p>`;
  }
  return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener" class="btn btn-secondary" style="width:100%;">Besøg hjemmeside &nearr;</a>`;
}

function renderCraftsmanProfile({ item, justPublished = false }) {
  const isPro = item.plan === 'pro';
  const thumb = item.thumbnail || getDefaultThumbnail(item.specialty);
  const openStatus = getOpenStatus(item.openingHours);
  const ratingText = item.rating
    ? `${Number(item.rating).toFixed(1)}/5 (${item.reviewCount || 0} bedømmelser)`
    : 'Ny verificeret profil';
  const [lat, lng] = getMapCoords(item);
  const mapQuery = encodeURIComponent(item.address ? `${item.address}, Denmark` : `${item.city}, Denmark`);

  return `
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css" crossorigin="">
  ${renderBreadcrumbs([
    { name: 'Forside', url: '/' },
    { name: 'Håndværkere', url: '/haandvaerkere' },
    { name: item.companyName, url: `/haandvaerkere/${item.slug}` },
  ])}

  <section class="section-block" style="padding-top: 20px;">
    <div class="container">
      ${justPublished ? `
      <div class="card" style="background: var(--primary-soft); border-color: var(--primary); margin-bottom: 24px;">
        <strong style="color: var(--primary); font-size: 1.05rem;">&#10003; Betaling godkendt! Dit visitkort er nu live i kataloget.</strong>
        <p style="margin-top:4px;">Gyldig til: <strong>${escapeHtml(item.expiresAt || '')}</strong></p>
      </div>` : ''}

      <div class="article-layout" style="padding-top: 0;">
        <div class="article-main" style="padding: 0; overflow: hidden;">
          <div style="position:relative; min-height: 270px; height: clamp(250px, 30vw, 310px); background: var(--surface-alt);">
            ${renderImage(thumb, {
              alt: item.companyName,
              widths: [400, 800, 1200],
              sizes: '(max-width: 980px) 96vw, 720px',
              eager: true,
              attrs: 'style="width:100%; height:100%; object-fit:cover; display:block;"',
            })}
            <div style="position:absolute; inset:0; background:linear-gradient(180deg, rgba(36,30,24,0.08) 15%, rgba(28,22,16,0.82) 100%);"></div>
            <div style="position:absolute; bottom:20px; left:24px; right:24px; color:#fff;">
              <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
                <span class="overlay-pill">${escapeHtml(item.specialty)}</span>
                <span class="overlay-pill ${openStatus.isOpen ? 'open' : ''}">${escapeHtml(openStatus.label)}</span>
                ${isPro ? '<span class="overlay-pill overlay-pill-pro">&#9733; Fremhævet Pro</span>' : ''}
              </div>
              <h1 style="color:#fff; margin-bottom:4px; font-size:clamp(1.45rem, 2.8vw, 2.1rem); line-height:1.18;">${escapeHtml(profileHeading(item))}</h1>
              <div style="font-size:0.94rem; opacity:0.92;">
                &#128205; ${escapeHtml(item.address || item.city)}${item.address ? '' : `, ${escapeHtml(item.region)}`} &nbsp;&middot;&nbsp; &#9733; ${escapeHtml(ratingText)}
              </div>
            </div>
          </div>

          <div style="padding: 28px 32px;">
            <p class="article-lead" style="margin-top:0;">${escapeHtml(item.shortBio)}</p>
            <p><a href="/haandvaerkere">Se flere håndværkere i kataloget</a></p>

            <div class="article-body">
              <h2>Om værkstedet &amp; ydelser</h2>
              <p style="white-space: pre-line;">${escapeHtml(item.description || item.shortBio)}</p>

              <h2 style="margin-top: 28px;">Beliggenhed på kort</h2>
              <div id="workshop-map" class="map-box"></div>
              <p style="font-size:0.86rem; color:var(--text-muted); margin-top:8px;">
                ${escapeHtml(item.address ? `${item.address} (${item.city})` : `${item.city}, ${item.region}`)} &middot;
                <a href="https://www.google.com/maps/search/?api=1&query=${mapQuery}" target="_blank" rel="noopener">Åbn rutevejledning i Google Maps &nearr;</a>
              </p>
            </div>
          </div>
        </div>

        <aside>
          <div class="sidebar-box" style="border-color: var(--primary);">
            <h3>Kontakt ${escapeHtml(item.companyName)}</h3>
            <div style="display:flex; flex-direction:column; gap:10px; margin-top:14px;">
              ${item.phone ? `<a href="tel:${escapeHtml(item.phone.replace(/\s+/g, ''))}" class="btn btn-primary" style="width:100%;">Ring: ${escapeHtml(item.phone)}</a>` : ''}
              ${item.email ? `<a href="mailto:${escapeHtml(item.email)}" class="btn btn-secondary" style="width:100%;">Send e-mail</a>` : ''}
              ${renderWebsiteControl(item.website)}
            </div>
            <div style="margin-top:16px; padding-top:14px; border-top:1px solid var(--border); font-size:0.86rem; color:var(--text-muted); display:flex; flex-direction:column; gap:5px;">
              <div><strong>Fagområde:</strong> ${escapeHtml(item.specialty)}</div>
              <div><strong>By &amp; område:</strong> ${escapeHtml(item.city)}, ${escapeHtml(item.region)}</div>
              <div><strong>Åbningstider:</strong> ${escapeHtml(item.openingHours || 'Efter aftale')}</div>
              ${item.cvr ? `<div><strong>CVR-nummer:</strong> ${escapeHtml(item.cvr)}</div>` : ''}
            </div>
          </div>

          <div class="sidebar-box">
            <h3>Få et bedre tilbud</h3>
            <p style="font-size:0.88rem; color:var(--text-muted); margin-bottom:12px;">Brug vores gratis prisberegner, så du kender prisniveauet før du ringer.</p>
            <a href="/beregner/moebel-pris" class="btn btn-secondary" style="width:100%;">Åbn prisberegner</a>
          </div>
        </aside>
      </div>
    </div>
  </section>

  <script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js" crossorigin=""></script>
  <script>
    (function() {
      if (typeof L === 'undefined') return;
      const map = L.map('workshop-map').setView([${lat}, ${lng}], 12);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap'
      }).addTo(map);
      L.marker([${lat}, ${lng}]).addTo(map)
        .bindPopup('<strong>${escapeHtml(item.companyName).replace(/'/g, "\\'")}</strong><br>${escapeHtml(item.city).replace(/'/g, "\\'")}')
        .openPopup();
    })();
  </script>`;
}

function renderRegisterPage({ listingsFree = false } = {}) {
  const defaultThumb = getDefaultThumbnail(SPECIALTIES[0]);
  const planMeta = getAnnualPlanMeta();
  const priceIntroLine = listingsFree
    ? '<strong>Gratis i introperioden</strong>. Ansøgningen venter, indtil den er godkendt — den publiceres ikke med det samme.'
    : '<strong>100 kr./år</strong> med MobilePay. Profilen oprettes først, når betalingen er godkendt.';
  const planPriceHtml = listingsFree
  ? '<span style="color:var(--primary); font-weight:700;">0 kr.</span> <span style="font-size:0.9rem;">Gratis i introduktionsperioden</span>'
    : `<span style="color:var(--primary); font-weight:700;">${planMeta.introPriceDkk} kr./år</span>
              <span style="font-size:0.9rem;"> (samme pris ved fornyelse)</span>`;

  return `
  ${renderBreadcrumbs([
    { name: 'Forside', url: '/' },
    { name: 'Håndværkere', url: '/haandvaerkere' },
    { name: 'Opret firmaprofil', url: '/haandvaerkere/tilmeld' },
  ])}

  <section class="section-block reg-page">
    <div class="container reg-container">
      <div class="reg-intro">
        <div>
          <span class="eyebrow">For virksomheder</span>
          <h1>Bliv synlig for de rigtige kunder</h1>
          <p class="lead">Opret et professionelt visitkort i SnedkerGuiden med direkte kontakt, profilside og mulighed for at vise jeres arbejde.</p>
        </div>
        <div class="reg-benefits" aria-label="Fordele ved firmaprofilen">
          <div><strong>${listingsFree ? 'Gratis' : '100 kr./år'}</strong><span>samme pris ved fornyelse</span></div>
          <div><strong>4 felter</strong><span>for at komme i gang</span></div>
          <div><strong>1 minut</strong><span>til første trin</span></div>
        </div>
      </div>

      <div class="reg-layout">
        <form method="POST" action="/haandvaerkere/tilmeld" class="calc-card reg-form" id="reg-form" enctype="multipart/form-data">
          <div class="reg-form__header">
            <div>
              <span class="reg-form__eyebrow">Trin 1 af 2</span>
              <h2>Opret jeres profil</h2>
            </div>
            <span class="reg-form__required">* obligatorisk</span>
          </div>
          <p class="reg-form__intro">Start med de oplysninger, kunderne skal bruge for at finde og kontakte jer. Resten kan udfyldes bagefter.</p>

          <h2 class="reg-step-title">1. Grundoplysninger</h2>

          <div class="form-row-2">
            <div class="form-group">
              <label for="companyName">Firmanavn *</label>
              <input type="text" id="companyName" name="companyName" autocomplete="organization" required placeholder="F.eks. Nordisk Snedkeri ApS">
            </div>
            <div class="form-group">
              <label for="city">By *</label>
              <input type="text" id="city" name="city" autocomplete="address-level2" required placeholder="F.eks. Aarhus C">
            </div>
          </div>

          <div class="form-row-2">
            <div class="form-group">
              <label for="phone">Telefon *</label>
              <input type="tel" id="phone" name="phone" autocomplete="tel" inputmode="tel" required placeholder="+45 20 30 40 50">
            </div>
            <div class="form-group">
              <label for="email">E-mail *</label>
              <input type="email" id="email" name="email" autocomplete="email" inputmode="email" spellcheck="false" required placeholder="kontakt@firma.dk">
            </div>
          </div>

          <div class="form-row-2">
            <div class="form-group">
              <label for="specialty">Fagområde</label>
              <select id="specialty" name="specialty">
                ${SPECIALTIES.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label for="region">Region</label>
              <select id="region" name="region">
                ${REGIONS.map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('')}
              </select>
            </div>
          </div>

          <h2 class="reg-step-title">2. Vis jeres arbejde <span>valgfrit</span></h2>
          <p class="reg-help">Et godt billede gør profilen mere troværdig. Upload op til tre billeder — ellers bruger vi et passende standardbillede.</p>
          <div class="form-group">
            <label for="photos" class="reg-upload-label">Upload billeder <span>JPG, PNG, WEBP eller GIF · maks. 5 MB pr. fil</span></label>
            <input type="file" id="photos" name="photos" accept="image/jpeg,image/png,image/webp,image/gif" multiple>
          </div>

          <div class="thumb-picker">
            ${DEFAULT_THUMBNAILS.map((t) => `
              <label class="thumb-choice" title="${escapeHtml(t.label)}">
                <input type="radio" name="thumbnail" value="${escapeHtml(t.url)}" ${t.url === defaultThumb ? 'checked' : ''}>
                ${renderImage(t.url, { alt: t.label, widths: [96, 200], sizes: '96px' })}
              </label>
            `).join('')}
          </div>

          <div class="form-group reg-image-url">
            <label for="customThumbnail">Eller indsæt et billede-link <span>valgfrit</span></label>
            <input type="url" id="customThumbnail" name="customThumbnail" inputmode="url" spellcheck="false" placeholder="https://...">
          </div>

          <details class="reg-optional">
            <summary>3. Gør profilen komplet <span>CVR, adresse, åbningstider og beskrivelse</span></summary>
            <div class="reg-optional__body">
              <div class="form-row-2">
                <div class="form-group">
                  <label for="cvr">CVR-nummer</label>
                  <input type="text" id="cvr" name="cvr" autocomplete="off" inputmode="numeric" maxlength="12" placeholder="8 cifre, valgfrit">
                </div>
                <div class="form-group">
                  <label for="openingHours">Åbningstider</label>
                  <input type="text" id="openingHours" name="openingHours" placeholder="F.eks. Man–Fre 07:30–16:00">
                </div>
              </div>

              <div class="form-row-2">
                <div class="form-group">
                  <label for="address">Gadeadresse (til kortet)</label>
                  <input type="text" id="address" name="address" autocomplete="street-address" placeholder="F.eks. Vesterbro Torv 12">
                </div>
                <div class="form-group">
                  <label for="website">Hjemmeside</label>
                  <input type="url" id="website" name="website" autocomplete="url" inputmode="url" spellcheck="false" placeholder="https://www.firma.dk">
                </div>
              </div>

              <div class="form-group">
                <label for="shortBio">Kort slogan på visitkortet (maks 160 tegn)</label>
                <input type="text" id="shortBio" name="shortBio" maxlength="160" placeholder="Specialister i indbyggede skabe og massive egetræsborde.">
              </div>

              <div class="form-group" style="margin-bottom:0;">
                <label for="description">Uddybende beskrivelse til profilsiden</label>
                <textarea id="description" name="description" rows="3" placeholder="Beskriv jeres erfaring, materialer og typiske opgaver..."></textarea>
              </div>
            </div>
          </details>

          <input type="hidden" name="plan" value="${escapeHtml(LISTING_PLAN_ID)}">

          <h2 class="reg-step-title">4. ${listingsFree ? 'Pakke' : 'Pakke &amp; betaling'}</h2>
          <div class="card reg-plan-card">
            <strong>${escapeHtml(planMeta.name)}</strong>
            <p style="margin:8px 0 0; font-size:0.92rem;">
              ${planPriceHtml}
            </p>
            <ul style="margin:10px 0 0; font-size:0.88rem; color:var(--text-muted); padding-left:1.2rem;">
              ${planMeta.features.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}
            </ul>
          </div>

          <input type="hidden" name="paymentMethod" value="mobilepay">
          <p class="reg-payment-note">Efter indsendelse får I MobilePay-nummeret. Efter betaling registrerer I afsenderens telefonnummer. Profilen bliver synlig, når betalingen er godkendt.</p>

          <button type="submit" class="btn btn-primary reg-submit">Fortsæt til MobilePay <span aria-hidden="true">&rarr;</span></button>
        </form>

        <aside class="reg-preview-sidebar">
          <div class="sidebar-box reg-preview">
            <span class="badge badge-pro reg-preview__badge">Live forhåndsvisning</span>
            <h2>Sådan ser kunderne jer</h2>
            <p class="reg-preview__intro">Udfyld felterne, så opdateres visitkortet med det samme.</p>
            <div class="pro-card is-pro" id="preview-card">
              <div class="pro-thumb-wrap" style="height:175px;">
                <!-- podgląd aktualizowany przez JS (zmiana .src) — bez srcset, inaczej przeglądarka wybierze stary wariant -->
                <img src="${escapeHtml(defaultThumb)}" alt="Forhåndsvisning" class="pro-thumb" id="prev-img" decoding="async">
                <div class="pro-thumb-top">
                  <div style="display:flex; gap:6px;">
                    <span class="overlay-pill" id="prev-spec">Møbelsnedker</span>
                    <span class="overlay-pill overlay-pill-pro" id="prev-pro-badge">&#9733; Pro</span>
                  </div>
                  <span class="overlay-pill rating"><span class="star">&#9733;</span> Ny profil</span>
                </div>
                <div class="pro-thumb-bottom">
                  <span class="overlay-pill open" id="prev-status">Efter aftale</span>
                </div>
              </div>
              <div class="pro-card-body">
                <div>
                  <h3 style="margin:0 0 6px; font-size:1.1rem;" id="prev-name">Nordisk Snedkeri ApS</h3>
                  <p style="margin:0; font-size:0.88rem; color:var(--text-muted);" id="prev-bio">Erfaren møbelsnedker i Aarhus C – kontakt os for et uforpligtende tilbud.</p>
                </div>
                <div class="pro-meta-row">
                  <span id="prev-loc">&#128205; Aarhus C, København &amp; Sjælland</span>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  </section>

  <script>
    (function() {
      const f = document.getElementById('reg-form');
      function updatePreview() {
        const name = f.companyName.value.trim() || 'Nordisk Snedkeri ApS';
        const city = f.city.value.trim() || 'Aarhus C';
        const spec = f.specialty.value;
        const isPro = false;
        const customImg = f.customThumbnail.value.trim();
        const chosenThumb = f.querySelector('input[name="thumbnail"]:checked');
        const files = f.photos && f.photos.files;
        let imgUrl = customImg || (chosenThumb ? chosenThumb.value : '${escapeHtml(defaultThumb)}');
        if (files && files.length) {
          if (window.__prevObjectUrl) URL.revokeObjectURL(window.__prevObjectUrl);
          window.__prevObjectUrl = URL.createObjectURL(files[0]);
          imgUrl = window.__prevObjectUrl;
        }

        document.getElementById('prev-img').src = imgUrl;
        document.getElementById('prev-name').textContent = name;
        document.getElementById('prev-spec').textContent = spec;
        document.getElementById('prev-loc').textContent = '📍 ' + city + ', ' + f.region.value;
        document.getElementById('prev-bio').textContent = f.shortBio.value.trim() || ('Erfaren ' + spec.toLowerCase() + ' i ' + city + ' – kontakt os for et uforpligtende tilbud.');
        document.getElementById('prev-status').textContent = f.openingHours.value.trim() ? 'Åben nu' : 'Efter aftale';
        document.getElementById('prev-pro-badge').style.display = isPro ? 'inline-flex' : 'none';
        document.getElementById('preview-card').classList.toggle('is-pro', isPro);
      }
      f.addEventListener('input', updatePreview);
      f.addEventListener('change', updatePreview);
      f.addEventListener('submit', function (e) {
        const n = f.photos && f.photos.files ? f.photos.files.length : 0;
        if (n > 3) {
          e.preventDefault();
          alert('Højst 3 billeder. Det fjerde bliver afvist.');
        }
      });
      updatePreview();
    })();
  </script>`;
}

function renderCheckoutPage({
  listing,
  config,
  manageToken = null,
  listingsFree = false,
  publishedSuccess = false,
  paidNotice = false,
}) {
  const plan = getAnnualPlanMeta();
  const price = checkoutPriceDkk(listing);
  const priceLabel = listingsFree ? '0 kr.' : `${price} kr.`;
  const mobilePay = mobilePayDisplay(config);
  const payerPhone = String(listing.payerPhone || '').trim();
  const manageUrl = manageToken
    ? `/haandvaerkere/min-listing/${encodeURIComponent(manageToken)}`
    : '';
  const payBox = mobilePay.ready
    ? `<div id="mobilepay-box" data-ready="1" class="checkout-paybox">
          <h3 style="margin-bottom: 6px;">Betal med MobilePay</h3>
          <p style="font-size:0.92rem; color:var(--text-muted); margin-bottom: 10px;">Send <strong>${priceLabel}</strong> til:</p>
          <div style="font-family: ui-monospace, monospace; background:var(--surface); padding:12px; border:1px solid var(--border); border-radius:8px; font-size:0.95rem; line-height:1.7;">
            MobilePay-nummer: <strong>${escapeHtml(mobilePay.number)}</strong>
          </div>
        </div>`
    : `<div id="mobilepay-box" data-ready="0" class="card checkout-warning">
          <strong>MobilePay-nummeret er ikke sat endnu</strong>
          <p style="margin:8px 0 0;font-size:0.92rem;">Udfyld <strong>MOBILEPAY_NUMBER</strong> i site.config.json (feltet mobilePayNumber) eller i .env, før gæster kan se, hvor de skal betale.</p>
        </div>`;
  const paidForm = `
        <form method="POST" action="/haandvaerkere/betaling/${escapeHtml(listing.orderId)}/betalt" class="checkout-paid-form">
          <h3 style="margin-bottom:6px;">Jeg har betalt</h3>
          <p style="font-size:0.92rem;color:var(--text-muted);margin-top:0;">Skriv telefonnummeret, du sendte MobilePay fra. Ansøgningen bliver stående, indtil administratoren har set betalingen og nummeret passer.</p>
          <div class="form-group">
            <label for="payerPhone">Telefonnummer, betalingen blev sendt fra</label>
            <input type="tel" id="payerPhone" name="payerPhone" required inputmode="tel" autocomplete="tel" value="${escapeHtml(payerPhone)}" placeholder="F.eks. 20 30 40 50">
          </div>
          <button type="submit" class="btn btn-primary">Jeg har betalt</button>
        </form>`;

  if (publishedSuccess) {
    const profileUrl = `/haandvaerkere/${escapeHtml(listing.slug)}?published=1`;
    return `
  <section class="section-block checkout-page">
    <div class="container checkout-container">
      <div class="card checkout-card">
        <div class="checkout-steps" aria-label="Status for oprettelse">
          <span class="is-done">1. Profil</span><span class="is-active">2. Godkendelse</span><span>3. Live</span>
        </div>
        <h1 style="margin-bottom:8px;">Din profil er live</h1>
        <p style="color:var(--text-muted); margin-bottom:20px;">
          <strong>${escapeHtml(listing.companyName)}</strong> er nu synlig i håndværkerkataloget.
          ${listingsFree ? ' Gratis i introduktionsperioden.' : ''}
        </p>
        <p style="margin-bottom:20px;"><a href="${profileUrl}" class="btn btn-primary">Se din profil &rarr;</a></p>
        ${manageToken ? `
        <div class="card" style="background:#fff8e6;border-color:#e6c200;margin-bottom:0;padding:18px;">
          <strong>Gem dit administrationslink (vises kun én gang)</strong>
          <p style="font-size:0.9rem;margin:8px 0;">Brug linket til at redigere eller slette din listing senere.</p>
          <input type="text" readonly value="${escapeHtml(manageUrl)}" id="manage-link" style="width:100%;font-size:0.85rem;padding:8px;margin-bottom:8px;">
          <button type="button" class="btn btn-secondary" onclick="navigator.clipboard.writeText(document.getElementById('manage-link').value)">Kopier link</button>
        </div>` : ''}
      </div>
    </div>
  </section>`;
  }

  return `
  <section class="section-block checkout-page">
    <div class="container checkout-container">
      <div class="card checkout-card">
        <div class="checkout-steps" aria-label="Status for oprettelse">
          <span class="is-done">1. Profil</span><span class="is-active">2. Betaling</span><span>3. Live</span>
        </div>
        <h1 style="margin-bottom:8px;">Betal med MobilePay</h1>
        <p style="color:var(--text-muted); margin-bottom:20px;">
          Ansøgningen for <strong>${escapeHtml(listing.companyName)}</strong> er modtaget og venter.
          Profilen oprettes først, når betalingen er godkendt. Status: <strong>afventer MobilePay</strong>.
        </p>
        ${paidNotice ? `<div class="card" style="background:#e6f4ea;border-color:#a6d8b8;margin-bottom:18px;padding:14px;"><strong>Nummeret er gemt.</strong> Ansøgningen venter stadig. Profilen bliver synlig, når administratoren har matchet betalingen med ${escapeHtml(payerPhone || 'telefonnummeret')}.</div>` : ''}

        ${manageToken ? `
        <div class="card" style="background:#fff8e6;border-color:#e6c200;margin-bottom:20px;padding:18px;">
          <strong>Gem dit administrationslink (vises kun én gang)</strong>
          <p style="font-size:0.9rem;margin:8px 0;">Brug linket til at redigere eller slette din listing senere.</p>
          <input type="text" readonly value="${escapeHtml(manageUrl)}" id="manage-link" style="width:100%;font-size:0.85rem;padding:8px;margin-bottom:8px;">
          <button type="button" class="btn btn-secondary" onclick="navigator.clipboard.writeText(document.getElementById('manage-link').value)">Kopier link</button>
        </div>` : ''}

        <div class="calc-result checkout-summary">
          <div class="result-line"><span>Pakke</span><strong>${escapeHtml(plan.name)}</strong></div>
          <div class="result-line"><span>Betalingsmetode</span><strong>MobilePay</strong></div>
          ${
            listing.cvr
              ? `<div class="result-line"><span>CVR</span><strong>${escapeHtml(listing.cvr)}</strong></div>`
              : ''
          }
          <div class="result-line"><span>${listingsFree ? 'Pris' : 'Årspris (1. år)'}</span><strong style="font-size:1.15rem; color:var(--primary);">${listingsFree ? 'Gratis (intro)' : priceLabel}</strong></div>
          <div class="result-line"><span>Fornyelse</span><strong>${listingsFree ? 'Pris annonceres senere' : `${plan.renewalPriceDkk} kr./år`}</strong></div>
        </div>

        ${payBox}
        ${paidForm}

        <div class="card checkout-status">
          <strong style="color:var(--primary);">Afventer MobilePay</strong>
          <p style="margin:6px 0 0;font-size:0.9rem;">Profilen er ikke offentlig endnu. Administratoren publicerer den først, når MobilePay er set, og afsenderens telefonnummer passer.</p>
        </div>
      </div>
    </div>
  </section>`;
}

function renderManageListingPage({ item, token, message = '', error = '' }) {
  return `
  <section class="section-block manage-page">
    <div class="container manage-container">
      <span class="eyebrow">Din firmaprofil</span>
      <h1>Rediger ${escapeHtml(item.companyName)}</h1>
      <p style="color:var(--text-muted);">Status: <strong>${escapeHtml(listingStatusLabel(item.status))}</strong></p>
      ${message ? `<div class="card" style="background:#e6f4ea;border-color:#a6d8b8;margin:16px 0;">${escapeHtml(message)}</div>` : ''}
      ${error ? `<p style="color:#b42318;font-weight:600;">${escapeHtml(error)}</p>` : ''}

      <form method="POST" action="/haandvaerkere/min-listing/${escapeHtml(token)}" class="card manage-form" style="margin-top:20px;">
        <div class="form-row-2">
          <div class="form-group">
            <label for="companyName">Firmanavn</label>
            <input type="text" id="companyName" name="companyName" required value="${escapeHtml(item.companyName)}">
          </div>
          <div class="form-group">
            <label for="phone">Telefon</label>
            <input type="tel" id="phone" name="phone" required value="${escapeHtml(item.phone)}">
          </div>
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label for="email">E-mail</label>
            <input type="email" id="email" name="email" required value="${escapeHtml(item.email)}">
          </div>
          <div class="form-group">
            <label for="website">Hjemmeside (https)</label>
            <input type="url" id="website" name="website" value="${escapeHtml(item.website || '')}" placeholder="https://">
          </div>
        </div>
        <div class="form-group">
          <label for="thumbnail">Billede-URL (https eller /images/...)</label>
          <input type="url" id="thumbnail" name="thumbnail" value="${escapeHtml(item.thumbnail || '')}">
        </div>
        <div class="form-group">
          <label for="address">Adresse (til kort)</label>
          <input type="text" id="address" name="address" value="${escapeHtml(item.address || '')}">
        </div>
        <div class="form-group">
          <label for="openingHours">Åbningstider</label>
          <input type="text" id="openingHours" name="openingHours" value="${escapeHtml(item.openingHours || '')}">
        </div>
        <div class="form-group">
          <label for="shortBio">Kort tekst på visitkort</label>
          <input type="text" id="shortBio" name="shortBio" maxlength="160" value="${escapeHtml(item.shortBio || '')}">
        </div>
        <div class="form-group">
          <label for="description">Beskrivelse</label>
          <textarea id="description" name="description" rows="4">${escapeHtml(item.description || '')}</textarea>
        </div>
        <button type="submit" class="btn btn-primary">Gem ændringer</button>
      </form>

      <div class="card manage-danger" style="margin-top:24px;border-color:#f5c2c2;">
        <h2 style="font-size:1.1rem;">Slet listing</h2>
        <p style="font-size:0.9rem;color:var(--text-muted);">Profilen fjernes fra kataloget. Dette kan ikke fortrydes.</p>
        <form method="POST" action="/haandvaerkere/min-listing/${escapeHtml(token)}/slet">
          <div class="form-group">
            <label for="confirm">Skriv SLET for at bekræfte</label>
            <input type="text" id="confirm" name="confirm" required autocomplete="off" placeholder="SLET">
          </div>
          <button type="submit" class="btn btn-secondary" style="color:#b42318;border-color:#b42318;">Slet min profil</button>
        </form>
      </div>
    </div>
  </section>`;
}

module.exports = {
  renderBusinessCard,
  renderDirectoryPage,
  renderCraftsmanProfile,
  renderRegisterPage,
  renderCheckoutPage,
  renderManageListingPage,
};
