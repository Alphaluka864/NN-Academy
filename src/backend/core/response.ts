import { Response } from 'express';
import { AuthRequest } from '../../middleware/auth.ts';
import { ValidationError } from './errors.ts';

export interface PaginationMeta {
  limit: number;
  next_cursor: string | null;
  has_more: boolean;
  total?: number;
}

export interface ApiEnvelopeMeta {
  request_id: string | null;
  pagination?: PaginationMeta;
}

export function sendEnvelope<T>(
  res: Response,
  req: AuthRequest,
  data: T,
  options?: {
    statusCode?: number;
    pagination?: PaginationMeta;
    extra?: Record<string, unknown>;
  }
) {
  const status = options?.statusCode ?? 200;
  res.status(status).json({
    data,
    meta: {
      request_id: req.correlationId ?? null,
      ...(options?.pagination ? { pagination: options.pagination } : {}),
    },
    ...(options?.extra ?? {}),
  });
}

export interface ParsedCollectionQuery {
  limit: number;
  offset: number;
  cursor: string | null;
  sortField: string;
  sortDir: 'asc' | 'desc';
}

export function parseCollectionQuery(
  query: Record<string, unknown>,
  options: {
    allowedSortFields: string[];
    defaultSort?: string;
    defaultLimit?: number;
    maxLimit?: number;
  }
): ParsedCollectionQuery {
  const defaultLimit = options.defaultLimit ?? 20;
  const maxLimit = options.maxLimit ?? 100;

  let limit = defaultLimit;
  if (query.limit !== undefined) {
    const num = Number(query.limit);
    if (!Number.isInteger(num) || num < 1 || num > maxLimit) {
      throw new ValidationError(`Query parameter 'limit' must be an integer between 1 and ${maxLimit}.`, [
        { field: 'limit', issue: `Must be between 1 and ${maxLimit}.` },
      ]);
    }
    limit = num;
  }

  let offset = 0;
  let cursor: string | null = null;
  if (typeof query.cursor === 'string' && query.cursor.trim()) {
    cursor = query.cursor.trim();
    const parsedOffset = Number(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (!Number.isInteger(parsedOffset) || parsedOffset < 0) {
      throw new ValidationError("Invalid 'cursor' token.", [
        { field: 'cursor', issue: 'Malformed pagination cursor.' },
      ]);
    }
    offset = parsedOffset;
  } else if (query.offset !== undefined) {
    const parsedOffset = Number(query.offset);
    if (!Number.isInteger(parsedOffset) || parsedOffset < 0) {
      throw new ValidationError("Query parameter 'offset' must be a non-negative integer.", [
        { field: 'offset', issue: 'Must be >= 0.' },
      ]);
    }
    offset = parsedOffset;
  }

  const rawSort =
    typeof query.sort === 'string' && query.sort.trim()
      ? query.sort.trim()
      : options.defaultSort ?? '-created_at';
  const sortDir: 'asc' | 'desc' = rawSort.startsWith('-') ? 'desc' : 'asc';
  const sortField = rawSort.replace(/^[+-]/, '');

  if (!options.allowedSortFields.includes(sortField)) {
    throw new ValidationError(
      `Unsupported sort field '${sortField}'. Allowed fields: ${options.allowedSortFields.join(', ')}.`,
      [{ field: 'sort', issue: `Unsupported sort field '${sortField}'.` }]
    );
  }

  return { limit, offset, cursor, sortField, sortDir };
}

export function sliceWithCursor<T>(
  items: T[],
  query: ParsedCollectionQuery
): { slice: T[]; pagination: PaginationMeta } {
  const slice = items.slice(query.offset, query.offset + query.limit);
  const hasMore = query.offset + query.limit < items.length;
  const nextCursor = hasMore
    ? Buffer.from(String(query.offset + query.limit), 'utf8').toString('base64url')
    : null;
  return {
    slice,
    pagination: {
      limit: query.limit,
      next_cursor: nextCursor,
      has_more: hasMore,
      total: items.length,
    },
  };
}
