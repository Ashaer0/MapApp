import { AppError } from './AppError';

// A simple counter in memory: at most `max` tries per `windowMs` for one key (an address, an email…).
// Enough for one server; it starts again from zero when the backend restarts.
const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, max: number, windowMs: number, message = 'Too many tries. Wait a few minutes and try again.') {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    if (buckets.size > 50_000) buckets.clear(); // a flood of keys: forget rather than fill the memory
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  bucket.count++;
  if (bucket.count > max) throw new AppError(429, message);
}
