function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  max = 15,
  message = 'Too many attempts. Please try again later.',
  keyGenerator = (req) => req.ip || req.socket?.remoteAddress || 'unknown'
} = {}) {
  const hits = new Map();

  function middleware(req, res, next) {
    const key = keyGenerator(req);
    const now = Date.now();
    const record = hits.get(key);

    if (!record || now > record.resetTime) {
      hits.set(key, { count: 1, resetTime: now + windowMs });
      return next();
    }

    if (record.count >= max) {
      const retryAfterSec = Math.max(1, Math.ceil((record.resetTime - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({ error: message });
    }

    record.count += 1;
    next();
  }

  middleware.reset = () => {
    hits.clear();
  };

  return middleware;
}

const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: 'Too many login attempts. Please try again later.'
});

// In-memory AI rate limiters (apply to a single backend server instance only)
const aiRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'AI is busy. Please try again later.',
  keyGenerator: (req) =>
    req.user?.id ? `user:${req.user.id}` : req.ip || req.socket?.remoteAddress || 'unknown'
});

const aiGlobalRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 15,
  message: 'AI is busy. Please try again later.',
  keyGenerator: () => 'global'
});

const accountSecurityRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: 'Too many account security attempts. Please try again later.',
  keyGenerator: (req) =>
    req.user?.id ? `user:${req.user.id}` : req.ip || req.socket?.remoteAddress || 'unknown'
});

module.exports = {
  createRateLimiter,
  loginRateLimiter,
  aiRateLimiter,
  aiGlobalRateLimiter,
  accountSecurityRateLimiter
};
