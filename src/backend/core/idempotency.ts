import crypto from 'crypto';
import { and, eq } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import { idempotencyRecords } from '../../db/schema.ts';
import { ConflictError, ValidationError } from './errors.ts';

interface CachedIdempotentResponse {
  requestHash: string;
  statusCode: number;
  responseJson: Record<string, unknown>;
  expiresAt: Date;
}

const fallbackIdempotencyStore = new Map<string, CachedIdempotentResponse>();

function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalStringify(v)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalStringify(v)}`).join(',')}}`;
}

export function computeRequestHash(payload: unknown): string {
  return crypto.createHash('sha256').update(canonicalStringify(payload), 'utf8').digest('hex');
}

export function parseIdempotencyKey(rawHeader: string | undefined): string | null {
  if (!rawHeader) return null;
  const cleaned = rawHeader.trim();
  if (!cleaned) return null;
  if (cleaned.length > 128 || !/^[a-zA-Z0-9._:-]+$/.test(cleaned)) {
    throw new ValidationError('Invalid Idempotency-Key header format.', [
      { field: 'Idempotency-Key', issue: 'Must be 1-128 alphanumeric, dot, colon, dash, or underscore characters.' },
    ]);
  }
  return cleaned;
}

export async function runWithIdempotency<T extends Record<string, unknown>>(params: {
  principalKey: string;
  operation: string;
  idempotencyKey: string | null;
  payload: unknown;
  ttlHours?: number;
  execute: () => Promise<{ statusCode: number; body: T }>;
}): Promise<{ statusCode: number; body: T; replayed: boolean }> {
  if (!params.idempotencyKey) {
    const result = await params.execute();
    return { ...result, replayed: false };
  }

  const requestHash = computeRequestHash(params.payload);
  const ttlMs = (params.ttlHours ?? 24) * 3600_000;
  const compositeKey = `${params.principalKey}::${params.operation}::${params.idempotencyKey}`;

  if (!isDatabaseConfigured()) {
    const existing = fallbackIdempotencyStore.get(compositeKey);
    if (existing && existing.expiresAt.getTime() > Date.now()) {
      if (existing.requestHash !== requestHash) {
        throw new ConflictError(
          'Idempotency-Key has already been used for a different request payload.'
        );
      }
      return {
        statusCode: existing.statusCode,
        body: existing.responseJson as T,
        replayed: true,
      };
    }

    const result = await params.execute();
    fallbackIdempotencyStore.set(compositeKey, {
      requestHash,
      statusCode: result.statusCode,
      responseJson: result.body,
      expiresAt: new Date(Date.now() + ttlMs),
    });
    return { ...result, replayed: false };
  }

  const existingRows = await db
    .select()
    .from(idempotencyRecords)
    .where(
      and(
        eq(idempotencyRecords.principalKey, params.principalKey),
        eq(idempotencyRecords.operation, params.operation),
        eq(idempotencyRecords.idempotencyKey, params.idempotencyKey)
      )
    )
    .limit(1);

  const existing = existingRows[0];
  if (existing) {
    if (existing.expiresAt.getTime() > Date.now()) {
      if (existing.requestHash !== requestHash) {
        throw new ConflictError(
          'Idempotency-Key has already been used for a different request payload.'
        );
      }
      return {
        statusCode: existing.statusCode,
        body: existing.responseJson as T,
        replayed: true,
      };
    }
    await db.delete(idempotencyRecords).where(eq(idempotencyRecords.id, existing.id));
  }

  const result = await params.execute();
  await db
    .insert(idempotencyRecords)
    .values({
      principalKey: params.principalKey,
      operation: params.operation,
      idempotencyKey: params.idempotencyKey,
      requestHash,
      statusCode: result.statusCode,
      responseJson: result.body,
      expiresAt: new Date(Date.now() + ttlMs),
    })
    .onConflictDoNothing();

  return { ...result, replayed: false };
}
