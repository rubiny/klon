function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderBreadcrumbs(items) {
  if (!Array.isArray(items) || items.length === 0) return '';
  const safe = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const name = item.name == null ? '' : String(item.name);
    const url = item.url == null ? '' : String(item.url);
    if (!name) continue;
    safe.push({ name, url });
  }
  if (safe.length === 0) return '';
  const parts = safe
    .map((item, i) => {
      const last = i === safe.length - 1 || !item.url;
      const label = escapeHtml(item.name);
      if (last) return `<li><span aria-current="page">${label}</span></li>`;
      return `<li><a href="${escapeHtml(item.url)}">${label}</a></li>`;
    })
    .join('');
  return `<nav class="breadcrumbs" aria-label="Br\u00f8dkrumme"><div class="container"><ol>${parts}</ol></div></nav>`;
}

module.exports = { renderBreadcrumbs };
