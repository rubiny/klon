const BLOCKED_PREFIXES = [
  '/data',
  '/src',
  '/node_modules',
  '/scripts',
  '/tools',
  '/test',
  '/content',
  '/backup',
  '/tmp',
];

const BLOCKED_FILES = new Set([
  '/package.json',
  '/package-lock.json',
  '/site.config.json',
  '/.npmrc',
  '/.gitignore',
  '/.env',
  '/.env.example',
  '/env-cpanel.example',
  '/laes-mig.txt',
  '/readme.md',
  '/ecosystem.config.cjs',
  '/app.js',
  '/_seed-import.js',
  '/cpanel-diagnose.js',
  '/php.ini',
]);

function normalizeUrlPath(urlPath) {
  let raw = String(urlPath || '').split('?')[0];
  try {
    raw = decodeURIComponent(raw);
  } catch {
    return null;
  }
  if (!raw.startsWith('/')) raw = `/${raw}`;
  const parts = [];
  for (const part of raw.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') return null;
    parts.push(part);
  }
  return `/${parts.join('/')}`.toLowerCase();
}

function isBlockedPublicPath(urlPath) {
  const normalized = normalizeUrlPath(urlPath);
  if (!normalized) return true;
  if (normalized.includes('\0')) return true;
  if (/\.sqlite(?:-wal|-shm)?$/i.test(normalized)) return true;
  if (BLOCKED_FILES.has(normalized)) return true;
  if (BLOCKED_PREFIXES.some((prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`))) {
    return true;
  }
  if (/(^|\/)\./.test(normalized) && !normalized.startsWith('/.well-known/') && normalized !== '/.well-known') {
    return true;
  }
  return false;
}

function denyPrivatePaths(req, res, next) {
  if (isBlockedPublicPath(req.path || req.url || '')) {
    return res.status(404).type('text/plain').send('Not found');
  }
  return next();
}

module.exports = {
  BLOCKED_PREFIXES,
  BLOCKED_FILES,
  isBlockedPublicPath,
  denyPrivatePaths,
};
