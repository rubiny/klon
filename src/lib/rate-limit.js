function createRateLimiter({ windowMs = 60_000, max = 30 } = {}) {
  const hits = new Map();

  function cleanup(now) {
    for (const [key, entry] of hits) {
      if (now - entry.start > windowMs) hits.delete(key);
    }
  }

  return function rateLimit(req, res, next) {
    const now = Date.now();
    cleanup(now);
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    let entry = hits.get(key);
    if (!entry || now - entry.start > windowMs) {
      entry = { start: now, count: 0 };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      return res.status(429).send('For mange forsøg. Prøv igen om et øjeblik.');
    }
    next();
  };
}

module.exports = { createRateLimiter };