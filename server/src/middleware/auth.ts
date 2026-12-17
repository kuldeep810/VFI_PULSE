import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { can, type Permission, type User as UserDTO } from '@vfi/shared';
import { env } from '../config/env';
import { User } from '../db/models';
import { forbidden, HttpError, toDTO } from '../lib/http';

export const SESSION_COOKIE = 'vfi_session';

interface SessionPayload {
  sub: string;
  v: number;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: UserDTO;
    }
  }
}

export const signSessionToken = (userId: string, tokenVersion: number) =>
  jwt.sign({ sub: userId, v: tokenVersion } satisfies SessionPayload, env.JWT_SECRET, {
    expiresIn: Math.round(env.SESSION_HOURS * 3600),
  });

export const verifySessionToken = (token: string) => jwt.verify(token, env.JWT_SECRET) as SessionPayload;

export const setSessionCookie = (res: Response, token: string) =>
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: env.SESSION_HOURS * 3_600_000,
  });

export const clearSessionCookie = (res: Response) =>
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, secure: env.cookieSecure, sameSite: 'lax', path: '/' });

/** Loads the signed-in user, rejecting expired, revoked or deactivated sessions. */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return next(new HttpError(401, 'Please sign in to continue', undefined, 'UNAUTHENTICATED'));
  let payload: SessionPayload;
  try {
    payload = verifySessionToken(token);
  } catch {
    return next(new HttpError(401, 'Your session has expired. Please sign in again.', undefined, 'UNAUTHENTICATED'));
  }
  const user = await User.findById(payload.sub).select('+tokenVersion').lean();
  if (!user || (user.tokenVersion ?? 0) !== payload.v) {
    return next(new HttpError(401, 'Your session has ended. Please sign in again.', undefined, 'UNAUTHENTICATED'));
  }
  if (user.status !== 'active') return next(new HttpError(401, 'This account is deactivated', undefined, 'UNAUTHENTICATED'));
  req.user = toDTO<UserDTO>(user);
  next();
}

/** Blocks everything except auth routes until a temporary password has been changed. */
export function requirePasswordChanged(req: Request, _res: Response, next: NextFunction) {
  if (req.user?.mustChangePassword) {
    return next(new HttpError(403, 'Please set a new password to continue', undefined, 'PASSWORD_CHANGE_REQUIRED'));
  }
  next();
}

export const requirePermission =
  (perm: Permission, message?: string) => (req: Request, _res: Response, next: NextFunction) =>
    can(req.user, perm) ? next() : next(forbidden(message));

export const me = (req: Request) => req.user as UserDTO;
