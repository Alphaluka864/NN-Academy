import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';

export interface StoredObjectMeta {
  storageKey: string;
  sizeBytes: number;
  sha256: string;
}

export interface ObjectStorageAdapter {
  putObject(storageKey: string, data: Buffer | string): Promise<StoredObjectMeta>;
  getObject(storageKey: string): Promise<Buffer>;
  headObject(storageKey: string): Promise<{ exists: boolean; sizeBytes?: number }>;
  deleteObject(storageKey: string): Promise<void>;
}

const DEFAULT_STORE_DIR = path.resolve(process.cwd(), '.nna-object-store');

function sanitizeStorageKey(storageKey: string): string {
  const cleaned = storageKey.replace(/^\/+/, '').replace(/\\/g, '/');
  if (!cleaned || cleaned.includes('..') || !/^[a-zA-Z0-9._/-]+$/.test(cleaned)) {
    throw new Error('Invalid object storage key.');
  }
  return cleaned;
}

export class LocalObjectStore implements ObjectStorageAdapter {
  private readonly rootDir: string;

  constructor(rootDir: string = process.env.OBJECT_STORE_DIR || DEFAULT_STORE_DIR) {
    this.rootDir = path.resolve(rootDir);
  }

  private resolveSafePath(storageKey: string): string {
    const safeKey = sanitizeStorageKey(storageKey);
    const resolved = path.resolve(this.rootDir, safeKey);
    if (!resolved.startsWith(this.rootDir + path.sep)) {
      throw new Error('Object storage path traversal blocked.');
    }
    return resolved;
  }

  async putObject(storageKey: string, data: Buffer | string): Promise<StoredObjectMeta> {
    const targetPath = this.resolveSafePath(storageKey);
    const buf = typeof data === 'string' ? Buffer.from(data, 'utf-8') : data;
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, buf);
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    return {
      storageKey: sanitizeStorageKey(storageKey),
      sizeBytes: buf.byteLength,
      sha256,
    };
  }

  async getObject(storageKey: string): Promise<Buffer> {
    const targetPath = this.resolveSafePath(storageKey);
    return fs.readFile(targetPath);
  }

  async headObject(storageKey: string): Promise<{ exists: boolean; sizeBytes?: number }> {
    try {
      const targetPath = this.resolveSafePath(storageKey);
      const stat = await fs.stat(targetPath);
      return { exists: true, sizeBytes: stat.size };
    } catch {
      return { exists: false };
    }
  }

  async deleteObject(storageKey: string): Promise<void> {
    try {
      const targetPath = this.resolveSafePath(storageKey);
      await fs.unlink(targetPath);
    } catch {
      // ignore missing file on cleanup
    }
  }
}

export const defaultObjectStore = new LocalObjectStore();
