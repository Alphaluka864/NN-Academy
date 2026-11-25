import crypto from 'crypto';
import { Response, NextFunction } from 'express';
import { AuthRequest } from '../../middleware/auth.ts';
import { observability } from './observability.ts';

export function correlationMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
  const incoming = req.header('x-correlation-id');
  const correlationId =
    incoming && /^[a-zA-Z0-9_-]{4,64}$/.test(incoming)
      ? incoming
      : `req-${crypto.randomUUID().slice(0, 12)}`;

  req.correlationId = correlationId;
  res.setHeader('X-Correlation-Id', correlationId);

  const startedAt = performance.now();
  res.on('finish', () => {
    const latencyMs = Number((performance.now() - startedAt).toFixed(2));
    if (req.originalUrl.startsWith('/api')) {
      observability.recordHttpRequest(req.method, req.path, res.statusCode, latencyMs);
    }
  });

  next();
}
