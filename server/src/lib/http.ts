import type { NextFunction, Request, Response } from 'express';
import { flattenZod } from '@vfi/shared';
import { z } from 'zod';

/** An error with an HTTP status whose message is safe to show to the user. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: Record<string, string>,
    public code?: string,
  ) {
    super(message);
  }
}

export const badRequest = (msg: string, details?: Record<string, string>) => new HttpError(400, msg, details);
export const forbidden = (msg = "You don't have permission to do this") => new HttpError(403, msg);
export const notFound = (msg = 'Not found') => new HttpError(404, msg);
export const conflict = (msg: string) => new HttpError(409, msg);

/** Parse with a zod schema, throwing a 400 with field errors on failure. */
export function parse<S extends z.ZodTypeAny>(schema: S, data: unknown): z.output<S> {
  const r = schema.safeParse(data);
  if (!r.success) {
    const f = flattenZod(r.error);
    throw new HttpError(400, f.error, f.details);
  }
  return r.data;
}

/** Recursively rename Mongo `_id` → `id`, drop `__v`, serialise Dates, and strip storage keys. */
export function toDTO<T = any>(value: any): T {
  if (value == null) return value;
  if (value instanceof Date) return value.toISOString() as any;
  if (Array.isArray(value)) return value.map((v) => toDTO(v)) as any;
  if (typeof value === 'object') {
    if (typeof value.toHexString === 'function') return value.toHexString();
    const out: any = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === '__v' || k === 'passwordHash' || k === 'storageKey' || k === 'tokenVersion') continue;
      if (k === '_id') out.id = typeof v === 'object' && v !== null ? String(v) : v;
      else out[k] = toDTO(v);
    }
    return out;
  }
  return value;
}

export const errorHandler = (err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details, code: err.code });
  }
  if (err?.name === 'MulterError') {
    const msg =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Each file must be 25 MB or smaller'
        : err.code === 'LIMIT_FILE_COUNT'
          ? 'Upload at most 10 files at a time'
          : 'File upload failed';
    return res.status(400).json({ error: msg });
  }
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
  if (err?.code === 11000) return res.status(409).json({ error: 'A record with these details already exists' });
  _req.log?.error({ err }, 'Unhandled error');
  return res.status(500).json({ error: 'Something went wrong on the server. Please try again.' });
};
