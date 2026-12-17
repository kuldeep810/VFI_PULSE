// File storage: S3 in production (private bucket, pre-signed downloads), local disk for development.
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { Response } from 'express';
import { DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../config/env';
import { notFound } from '../lib/http';

export interface StoredFile {
  key: string;
  size: number;
  mime: string;
  name: string;
}

const safeName = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/[^\w.\- ]+/g, '')
    .replace(/\s+/g, '_')
    .slice(-120) || 'file';

/** RFC 6266 Content-Disposition that keeps non-ASCII names intact. */
const disposition = (name: string) =>
  `attachment; filename="${name.replace(/[^\x20-\x7E]/g, '_').replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(name)}`;

export const buildKey = (prefix: string, id: string, originalName: string) => `${prefix}/${id}-${safeName(originalName)}`;

interface Driver {
  put(key: string, body: Buffer, mime: string): Promise<void>;
  remove(key: string): Promise<void>;
  /** Send the file to the client (redirect to a signed URL or stream from disk). */
  send(res: Response, key: string, name: string, mime: string): Promise<void>;
  health(): Promise<boolean>;
}

class LocalDriver implements Driver {
  private root = resolve(process.cwd(), env.LOCAL_UPLOAD_DIR);
  private path(key: string) {
    const p = resolve(this.root, key);
    if (!p.startsWith(this.root)) throw notFound('File not found');
    return p;
  }
  async put(key: string, body: Buffer) {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, body);
  }
  async remove(key: string) {
    await unlink(this.path(key)).catch(() => undefined);
  }
  async send(res: Response, key: string, name: string, mime: string) {
    const p = this.path(key);
    if (!existsSync(p)) throw notFound('This file is no longer available');
    res.setHeader('Content-Type', mime || 'application/octet-stream');
    res.setHeader('Content-Disposition', disposition(name));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    await new Promise<void>((ok, fail) => createReadStream(p).on('error', fail).on('end', ok).pipe(res));
  }
  async health() {
    await mkdir(this.root, { recursive: true });
    return true;
  }
}

class S3Driver implements Driver {
  // Credentials come from the EC2 instance role (or the standard AWS env vars / profile).
  private client = new S3Client({ region: env.AWS_REGION });
  private bucket = env.S3_BUCKET!;
  async put(key: string, body: Buffer, mime: string) {
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: mime, ServerSideEncryption: 'AES256' }),
    );
  }
  async remove(key: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key })).catch(() => undefined);
  }
  async send(res: Response, key: string, name: string, mime: string) {
    const url = await getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseContentDisposition: disposition(name),
        ResponseContentType: mime || 'application/octet-stream',
      }),
      { expiresIn: 300 },
    );
    res.setHeader('Cache-Control', 'no-store');
    res.redirect(302, url);
  }
  async health() {
    await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    return true;
  }
}

export const storage: Driver = env.STORAGE_DRIVER === 's3' ? new S3Driver() : new LocalDriver();
