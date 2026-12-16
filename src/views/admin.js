const { escapeHtml } = require('../lib/content');

function renderAdminLogin(error = '') {
  return `
  <section class="section-block">
    <div class="container" style="max-width: 440px;">
      <div class="card">
        <span class="eyebrow">CMS Admin</span>
        <h1 style="font-size: 1.6rem;">Log ind som redaktør</h1>
        ${error ? `<p style="color: #b42318; font-weight: 600;">${escapeHtml(error)}</p>` : ''}
        <form method="POST" action="/admin/login">
          <div class="form-group">
            <label for="password">Adgangskode</label>
            <input type="password" id="password" name="password" required autofocus>
          </div>
          <button type="submit" class="btn btn-primary" style="width: 100%;">Log ind</button>
        </form>
      </div>
    </div>
  </section>`;
}

function renderAdminDashboard({ articlesBySection, craftsmen = [], message = '', listingsFree = false }) {
  const sections = [
    { key: 'guides', label: 'Vejledninger (Guides)' },
    { key: 'traeleksikon', label: 'Træleksikon' },
    { key: 'faq', label: 'Regler & FAQ' },
  ];

  const rows = sections
    .map((sec) => {
      const list = articlesBySection[sec.key] || [];
      return `
      <div class="card" style="margin-bottom: 24px;">
        <div class="section-head" style="margin-bottom: 12px;">
          <h2 style="font-size: 1.3rem;">${escapeHtml(sec.label)} (${list.length})</h2>
          <a href="/admin/new?section=${sec.key}" class="btn btn-primary">+ Ny artikel</a>
        </div>
        ${list.length === 0
          ? '<p>Ingen artikler endnu.</p>'
          : `<table style="width: 100%; border-collapse: collapse; font-size: 0.92rem;">
              <thead>
                <tr style="border-bottom: 2px solid var(--border); text-align: left;">
                  <th style="padding: 8px;">Titel</th>
                  <th style="padding: 8px;">Kategori</th>
                  <th style="padding: 8px;">Status</th>
                  <th style="padding: 8px;">Opdateret</th>
                  <th style="padding: 8px;">Handlinger</th>
                </tr>
              </thead>
              <tbody>
                ${list
                  .map(
                    (a) => `
                  <tr style="border-bottom: 1px solid var(--border);">
                    <td style="padding: 8px;"><strong>${escapeHtml(a.title)}</strong><br><small style="color: var(--text-muted);">${escapeHtml(a.url)}</small></td>
                    <td style="padding: 8px;">${escapeHtml(a.category)}</td>
                    <td style="padding: 8px;">${a.draft ? '<span class="badge">Kladde</span>' : '<span class="badge" style="background:#e6f4ea;color:#1e6f42;">Publiceret</span>'}</td>
                    <td style="padding: 8px;">${escapeHtml(a.updated)}</td>
                    <td style="padding: 8px; white-space: nowrap;">
                      <a href="${escapeHtml(a.url)}" target="_blank">Vis</a> &middot;
                      <a href="/admin/edit/${sec.key}/${escapeHtml(a.slug)}">Rediger</a> &middot;
                      <form method="POST" action="/admin/delete/${sec.key}/${escapeHtml(a.slug)}" style="display:inline;" onsubmit="return confirm('Slet denne artikel permanent?');">
                        <button type="submit" style="background:none;border:none;color:#b42318;cursor:pointer;padding:0;font:inherit;">Slet</button>
                      </form>
                    </td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>`}
      </div>`;
    })
    .join('');

  return `
  <section class="section-block">
    <div class="container">
      <div class="section-head">
        <div>
          <span class="eyebrow">SnedkerGuiden CMS</span>
          <h1>Redaktørpanel</h1>
        </div>
        <div class="btn-row">
          <a href="/admin/new" class="btn btn-primary">+ Opret ny artikel</a>
          <form method="POST" action="/admin/logout" style="display:inline;">
            <button type="submit" class="btn btn-secondary">Log ud</button>
          </form>
        </div>
      </div>

      ${message ? `<div class="card" style="background:#e6f4ea; border-color:#a6d8b8; margin-bottom:20px;"><strong>${escapeHtml(message)}</strong></div>` : ''}

      ${
        listingsFree
          ? `<div class="card" style="background:#eef4ff;border-color:#b6cff5;margin-bottom:20px;padding:14px;font-size:0.92rem;"><strong>Gratis intro aktiv</strong> — profiler uden betaling (LISTINGS_FREE / site.config.json).</div>`
          : `<div class="card" style="background:#f8f6f2;border-color:var(--border);margin-bottom:20px;padding:14px;font-size:0.92rem;"><strong>100 kr./år via MobilePay</strong> — publicer først, når betalingen er kommet, og afsenderens telefonnummer matcher det, ansøgeren oplyste.</div>`
      }

      <div class="card" style="margin-bottom: 24px;">
        <div class="section-head" style="margin-bottom: 12px;">
          <h2 style="font-size: 1.3rem;">Betalt Håndværkerkatalog (${craftsmen.length})</h2>
          <div class="btn-row">
            <a href="/haandvaerkere/tilmeld" class="btn btn-secondary" target="_blank">Tilmeld side</a>
            <form method="POST" action="/admin/directory/export-json" style="display:inline;">
              <button type="submit" class="btn btn-secondary">Eksporter JSON-backup</button>
            </form>
          </div>
        </div>
        ${craftsmen.length === 0
          ? '<p>Ingen firmaprofiler i kataloget endnu.</p>'
          : `<table style="width: 100%; border-collapse: collapse; font-size: 0.9rem;">
              <thead>
                <tr style="border-bottom: 2px solid var(--border); text-align: left;">
                  <th style="padding: 8px;">Firma</th>
                  <th style="padding: 8px;">Pakke &amp; Betaling</th>
                  <th style="padding: 8px;">Status</th>
                  <th style="padding: 8px;">Udløber</th>
                  <th style="padding: 8px;">Handlinger</th>
                </tr>
              </thead>
              <tbody>
                ${craftsmen
                  .map(
                    (c) => `
                  <tr style="border-bottom: 1px solid var(--border);">
                    <td style="padding: 8px;"><strong>${escapeHtml(c.companyName)}</strong><br><small style="color:var(--text-muted);">${escapeHtml(c.city)}, ${escapeHtml(c.region)}${c.cvr ? ` &middot; CVR ${escapeHtml(c.cvr)}` : ''}${c.payerPhone ? ` &middot; MobilePay fra ${escapeHtml(c.payerPhone)}` : ' &middot; intet afsendernummer endnu'}</small></td>
                    <td style="padding: 8px;">${escapeHtml(c.plan)} — ${
                      c.introPriceDkk != null ? `${c.introPriceDkk} kr. intro` : `${c.priceDkk} kr.`
                    }<br><small style="color:var(--text-muted);">${escapeHtml(c.paymentMethod || '')}</small></td>
                    <td style="padding: 8px;">${c.status === 'active' ? '<span class="badge badge-verified">Aktiv</span>' : c.status === 'awaiting_transfer' || c.status === 'pending_payment' ? '<span class="badge" style="background:#fff4e5;color:#8a4b00;">Afventer MobilePay</span>' : `<span class="badge">${escapeHtml(c.status)}</span>`}</td>
                    <td style="padding: 8px;">${escapeHtml(c.expiresAt || '-')}</td>
                    <td style="padding: 8px; white-space: nowrap;">
                      ${c.status === 'active' ? `<a href="/haandvaerkere/${escapeHtml(c.slug)}" target="_blank">Vis</a> &middot;` : ''}
                      ${c.status === 'pending_payment' || c.status === 'awaiting_transfer' ? `<form method="POST" action="/admin/directory/approve/${escapeHtml(c.orderId)}" style="display:inline;"><button type="submit" style="background:none;border:none;color:#1e6f42;cursor:pointer;padding:0;font:inherit;font-weight:600;">Godkend &amp; publicer</button></form> &middot;` : `<form method="POST" action="/admin/directory/toggle/${escapeHtml(c.slug)}" style="display:inline;">
                        <button type="submit" style="background:none;border:none;color:var(--primary);cursor:pointer;padding:0;font:inherit;">${c.status === 'active' ? 'Pause' : 'Aktiver'}</button>
                      </form> &middot;`}
                      <form method="POST" action="/admin/directory/delete/${escapeHtml(c.slug)}" style="display:inline;" onsubmit="return confirm('Slet denne firmaprofil?');">
                        <button type="submit" style="background:none;border:none;color:#b42318;cursor:pointer;padding:0;font:inherit;">Slet</button>
                      </form>
                    </td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>`}
      </div>

      ${rows}
    </div>
  </section>`;
}

function renderAdminEditor({ mode, article, section }) {
  const sec = article ? article.section : (section || 'guides');
  const faqJson = article && article.faqItems && article.faqItems.length > 0
    ? JSON.stringify(article.faqItems, null, 2)
    : '';

  return `
  <section class="section-block">
    <div class="container">
      <div class="section-head">
        <h1>${mode === 'edit' ? 'Rediger artikel' : 'Opret ny artikel'}</h1>
        <a href="/admin" class="btn btn-secondary">&larr; Tilbage til oversigt</a>
      </div>

      <form method="POST" action="/admin/save" class="card">
        <input type="hidden" name="originalSlug" value="${article ? escapeHtml(article.slug) : ''}">
        <input type="hidden" name="originalSection" value="${article ? escapeHtml(article.section) : ''}">

        <div class="form-row-2">
          <div class="form-group">
            <label for="section">Sektion</label>
            <select id="section" name="section">
              <option value="guides" ${sec === 'guides' ? 'selected' : ''}>Vejledninger (/guides)</option>
              <option value="traeleksikon" ${sec === 'traeleksikon' ? 'selected' : ''}>Træleksikon (/traeleksikon)</option>
              <option value="faq" ${sec === 'faq' ? 'selected' : ''}>Regler &amp; FAQ (/faq)</option>
            </select>
          </div>
          <div class="form-group">
            <label for="category">Kategori</label>
            <input type="text" id="category" name="category" value="${article ? escapeHtml(article.category) : 'Vejledning'}" required>
          </div>
        </div>

        <div class="form-row-2">
          <div class="form-group">
            <label for="title">Titel (H1 &amp; SEO Title)</label>
            <input type="text" id="title" name="title" value="${article ? escapeHtml(article.title) : ''}" required>
          </div>
          <div class="form-group">
            <label for="slug">URL-slug (valgfri – genereres automatisk)</label>
            <input type="text" id="slug" name="slug" value="${article ? escapeHtml(article.slug) : ''}" placeholder="f.eks. olieret-eg-pleje">
          </div>
        </div>

        <div class="form-group">
          <label for="description">Meta-beskrivelse (SEO: 120–160 tegn) <span id="desc-count" style="font-weight:400;color:var(--text-muted);"></span></label>
          <input type="text" id="description" name="description" value="${article ? escapeHtml(article.description) : ''}" maxlength="260">
        </div>

        <div class="form-row-2">
          <div class="form-group">
            <label for="keywords">Søgeord (kommasepareret)</label>
            <input type="text" id="keywords" name="keywords" value="${article ? escapeHtml(article.keywords.join(', ')) : ''}" placeholder="eg, bordplade, snedkerpris">
          </div>
          <div class="form-group">
            <label for="termAliases">Auto-link synonymer (kun Træleksikon, kommasepareret)</label>
            <input type="text" id="termAliases" name="termAliases" value="${article && article.termAliases ? escapeHtml(article.termAliases.join(', ')) : ''}" placeholder="eg, egetræ, massiv eg">
          </div>
        </div>

        <div class="form-group">
          <label for="markdown">Indhold (Markdown – brug ## for H2 og ### for H3)</label>
          <textarea id="markdown" name="markdown" rows="16" style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.9rem;" required>${article ? escapeHtml(article.markdown) : '## Introduktion\n\nSkriv din artikel her...\n\n## Gode råd\n\n- Punkt 1\n- Punkt 2\n'}</textarea>
        </div>

        <div class="form-group">
          <label for="faqItems">Valgfri FAQ-blok til Schema.org (JSON-array med question/answer)</label>
          <textarea id="faqItems" name="faqItems" rows="4" placeholder='[{"question": "Hvad koster det?", "answer": "Typisk mellem..."}]' style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.85rem;">${escapeHtml(faqJson)}</textarea>
        </div>

        <div class="form-group">
          <label style="display:flex; align-items:center; gap:8px; font-weight:500;">
            <input type="checkbox" name="draft" value="1" ${article && article.draft ? 'checked' : ''} style="width:auto;">
            Gem som kladde (vises ikke i sitemap eller offentligt)
          </label>
        </div>

        <div class="btn-row">
          <button type="submit" class="btn btn-primary">Gem artikel</button>
          <a href="/admin" class="btn btn-secondary">Annuller</a>
        </div>
      </form>
    </div>
  </section>
  <script>
    const desc = document.getElementById('description');
    const count = document.getElementById('desc-count');
    function updateCount() { count.textContent = '(' + desc.value.length + ' tegn)'; }
    desc.addEventListener('input', updateCount);
    updateCount();
  </script>`;
}

module.exports = {
  renderAdminLogin,
  renderAdminDashboard,
  renderAdminEditor,
};
