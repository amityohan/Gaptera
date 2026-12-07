import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';

interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
  enableInTest?: boolean;
}

interface Bucket {
  timestamps: number[];
}

/**
 * Lightweight sliding-window in-memory rate limiter for authentication endpoints.
 * Protects login, registration, and Google OAuth endpoints against brute-force and
 * abuse without introducing external infrastructure.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, Bucket>();
  const { windowMs, maxRequests, keyPrefix, enableInTest = false } = options;

  return (req: Request, res: Response, next: NextFunction): void => {
    if (env.nodeEnv === 'test' && !enableInTest) {
      next();
      return;
    }

    const now = Date.now();
    const cutoff = now - windowMs;
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${ip}`;

    const existing = buckets.get(key);
    const recent = existing
      ? existing.timestamps.filter((ts) => ts > cutoff)
      : [];

    if (recent.length >= maxRequests) {
      const oldest = recent[0] ?? now;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((oldest + windowMs - now) / 1000),
      );
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        error: 'Too many authentication attempts. Please wait a moment and try again.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    recent.push(now);
    buckets.set(key, { timestamps: recent });

    // Opportunistic cleanup to keep memory bounded
    if (buckets.size > 2000) {
      for (const [bucketKey, bucket] of buckets) {
        if (bucket.timestamps.every((ts) => ts <= cutoff)) {
          buckets.delete(bucketKey);
        }
      }
    }

    next();
  };
}
