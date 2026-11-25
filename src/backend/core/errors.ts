import { Request, Response, NextFunction } from 'express';

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(400, 'VALIDATION_ERROR', message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required.') {
    super(401, 'UNAUTHORIZED', message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have permission to access this resource.') {
    super(403, 'FORBIDDEN', message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Requested resource was not found.') {
    super(404, 'NOT_FOUND', message);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, details?: unknown) {
    super(409, 'CONFLICT', message, details);
  }
}

export class PreconditionFailedError extends AppError {
  constructor(message: string, details?: unknown) {
    super(412, 'PRECONDITION_FAILED', message, details);
  }
}

export class PayloadTooLargeError extends AppError {
  constructor(message = 'Request payload exceeds maximum allowed size.', details?: unknown) {
    super(413, 'PAYLOAD_TOO_LARGE', message, details);
  }
}

export class UnsupportedMediaTypeError extends AppError {
  constructor(message = 'Unsupported media type.', details?: unknown) {
    super(415, 'UNSUPPORTED_MEDIA_TYPE', message, details);
  }
}

export class SemanticValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(422, 'SEMANTIC_VALIDATION_ERROR', message, details);
  }
}

export class RateLimitError extends AppError {
  constructor(message = 'Rate limit exceeded. Please wait before submitting again.') {
    super(429, 'RATE_LIMITED', message);
  }
}

export class InfrastructureError extends AppError {
  constructor(message = 'Service temporarily unavailable.', statusCode = 503) {
    super(statusCode, 'INFRASTRUCTURE_ERROR', message);
  }
}

export function errorHandlerMiddleware(
  err: unknown,
  req: Request & { correlationId?: string },
  res: Response,
  _next: NextFunction
) {
  if (res.headersSent) return;

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      correlationId: req.correlationId,
      ...(err.details !== undefined ? { details: err.details } : {}),
      meta: { request_id: req.correlationId ?? null },
    });
    return;
  }

  const message =
    err instanceof Error ? err.message : 'An unexpected internal error occurred.';
  console.error(`[errorHandler] correlationId=${req.correlationId ?? 'none'}`, err);
  res.status(500).json({
    error: 'Internal application error.',
    code: 'INTERNAL_ERROR',
    correlationId: req.correlationId,
    meta: { request_id: req.correlationId ?? null },
    ...(process.env.NODE_ENV !== 'production' ? { diagnostic: message } : {}),
  });
}
