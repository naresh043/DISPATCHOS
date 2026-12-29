import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export type AllowedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export const MAX_POD_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB strict cap

export interface StoredFileMeta {
  key: string;
  mimeType: AllowedImageMime;
  sizeBytes: number;
}

export interface StorageAdapter {
  putObject(params: {
    key: string;
    buffer: Buffer;
    mimeType: AllowedImageMime;
  }): Promise<StoredFileMeta>;
  getObject(key: string): Promise<Buffer | null>;
}

/**
 * Inspects true file magic bytes — NEVER trusts client MIME headers or extensions.
 */
export function detectImageMimeFromMagicBytes(
  buffer: Buffer
): AllowedImageMime | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

/**
 * Decodes a data URI or raw base64 payload safely into a Buffer and validates
 * magic bytes + 5MB ceiling.
 */
export function decodeAndValidateImageBase64(input: string): {
  buffer: Buffer;
  mimeType: AllowedImageMime;
  extension: 'jpg' | 'png' | 'webp';
} {
  const trimmed = input.trim();
  const base64Part = trimmed.startsWith('data:')
    ? trimmed.slice(trimmed.indexOf(',') + 1)
    : trimmed;

  if (!base64Part || base64Part.length < 16) {
    throw new Error('Image payload is empty or malformed');
  }

  const buffer = Buffer.from(base64Part, 'base64');
  if (buffer.length === 0) {
    throw new Error('Image payload could not be decoded');
  }
  if (buffer.length > MAX_POD_IMAGE_BYTES) {
    throw new Error('Image exceeds the maximum allowed size of 5 MB');
  }

  const mimeType = detectImageMimeFromMagicBytes(buffer);
  if (!mimeType) {
    throw new Error(
      'Unsupported file signature — only valid JPEG, PNG, or WebP images are accepted'
    );
  }

  const extension =
    mimeType === 'image/jpeg'
      ? 'jpg'
      : mimeType === 'image/png'
        ? 'png'
        : 'webp';

  return { buffer, mimeType, extension };
}

/**
 * Zero-cost local disk storage adapter behind StorageAdapter seam.
 * Swappable for MinIO / Cloudflare R2 / S3 in multi-node production.
 */
export class LocalDiskStorageAdapter implements StorageAdapter {
  private readonly rootDir: string;

  constructor(rootDir?: string) {
    this.rootDir = path.resolve(
      rootDir ?? path.join(process.cwd(), 'uploads', 'pod')
    );
  }

  private resolveSafePath(key: string): string {
    const cleaned = key.replace(/^[/\\]+/, '');
    if (cleaned.includes('..') || cleaned.includes('\0')) {
      throw new Error('Invalid storage key path');
    }
    const resolved = path.resolve(this.rootDir, cleaned);
    if (!resolved.startsWith(this.rootDir + path.sep)) {
      throw new Error('Storage key escapes configured upload root');
    }
    return resolved;
  }

  public async putObject(params: {
    key: string;
    buffer: Buffer;
    mimeType: AllowedImageMime;
  }): Promise<StoredFileMeta> {
    const filePath = this.resolveSafePath(params.key);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, params.buffer);
    return {
      key: params.key,
      mimeType: params.mimeType,
      sizeBytes: params.buffer.length,
    };
  }

  public async getObject(key: string): Promise<Buffer | null> {
    try {
      const filePath = this.resolveSafePath(key);
      return await readFile(filePath);
    } catch {
      return null;
    }
  }
}

export class InMemoryStorageAdapter implements StorageAdapter {
  private readonly store = new Map<string, Buffer>();

  public async putObject(params: {
    key: string;
    buffer: Buffer;
    mimeType: AllowedImageMime;
  }): Promise<StoredFileMeta> {
    this.store.set(params.key, Buffer.from(params.buffer));
    return {
      key: params.key,
      mimeType: params.mimeType,
      sizeBytes: params.buffer.length,
    };
  }

  public async getObject(key: string): Promise<Buffer | null> {
    return this.store.get(key) ?? null;
  }
}
