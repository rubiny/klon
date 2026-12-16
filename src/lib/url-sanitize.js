function normalizeHttpUrl(raw, { allowRelative = false } = {}) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (allowRelative && trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) return '';
    return trimmed;
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return '';
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
  return parsed.href;
}

module.exports = { normalizeHttpUrl };