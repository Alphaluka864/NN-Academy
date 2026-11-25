import { Response, NextFunction } from 'express';
import { AuthRequest } from '../../middleware/auth.ts';
import { RateLimitError } from './errors.ts';

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  scope: string;
}) {
  const buckets = new Map<string, number[]>();

  return (req: AuthRequest, _res: Response, next: NextFunction) => {
    const key = `${options.scope}:${req.dbUser?.uid ?? req.ip ?? 'anonymous'}`;
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const timestamps = (buckets.get(key) ?? []).filter((ts) => ts > cutoff);

    if (timestamps.length >= options.maxRequests) {
      next(
        new RateLimitError(
          `Rate limit exceeded for ${options.scope} (${options.maxRequests} requests per ${Math.round(
            options.windowMs / 1000
          )}s).`
        )
      );
      return;
    }

    timestamps.push(now);
    buckets.set(key, timestamps);
    next();
  };
}
