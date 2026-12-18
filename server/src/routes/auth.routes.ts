import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { changePasswordSchema, emailOnlySchema, loginCodeSchema, loginSchema, NOTIFICATION_TYPES } from '@vfi/shared';
import { z } from 'zod';
import { User } from '../db/models';
import { badRequest, HttpError, parse, toDTO } from '../lib/http';
import { authenticate, clearSessionCookie, me, SESSION_COOKIE, setSessionCookie, signSessionToken } from '../middleware/auth';
import { redeemLoginCode, requestLoginCode } from '../services/login-code.service';
import { mailEnabled } from '../services/mail.service';
import { emitDirectoryChanged } from '../realtime/socket';
import { env } from '../config/env';

export const authRouter = Router();

const limiter = () =>
  rateLimit({
    windowMs: 15 * 60_000,
    limit: env.isTest ? 1000 : 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => `${req.ip}|${String(req.body?.email ?? '').toLowerCase()}`,
    message: { error: 'Too many sign-in attempts. Please wait 15 minutes and try again.' },
  });

// A constant hash so failed lookups take as long as real password checks.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

authRouter.post('/login', limiter(), async (req, res) => {
  const { email, password } = parse(loginSchema, req.body);
  const user = await User.findOne({ email }).select('+passwordHash +tokenVersion');
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, 'Incorrect email or password');
  if (user.status !== 'active') throw new HttpError(403, 'This account is deactivated. Contact your administrator.');
  user.lastLoginAt = new Date();
  await user.save();
  setSessionCookie(res, signSessionToken(user._id, user.tokenVersion ?? 0));
  res.json({ user: toDTO(user.toObject()) });
});

/** What the sign-in page can offer. */
authRouter.get('/login/options', (_req, res) => res.json({ code: mailEnabled() }));

authRouter.post('/login/code', limiter(), async (req, res) => {
  const { email } = parse(emailOnlySchema, req.body);
  if (!mailEnabled()) throw new HttpError(503, 'Sign-in codes are not available yet. Use your password.');
  await requestLoginCode(email);
  res.json({ ok: true }); // the same answer whether or not the account exists
});

authRouter.post('/login/code/verify', limiter(), async (req, res) => {
  const { email, code } = parse(loginCodeSchema, req.body);
  const id = await redeemLoginCode(email, code);
  const user = id && (await User.findOneAndUpdate({ _id: id, status: 'active' }, { $set: { lastLoginAt: new Date() } }, { returnDocument: 'after' }).select('+tokenVersion'));
  if (!user) throw new HttpError(401, 'That code is wrong or has expired. Check the latest email, or send a new code.');
  setSessionCookie(res, signSessionToken(user._id, user.tokenVersion ?? 0));
  res.json({ user: toDTO(user.toObject()) });
});

authRouter.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

// Anonymous visitors get { user: null } (not a 401) so the first page load is quiet.
authRouter.get(
  '/me',
  (req, res, next) => (req.cookies?.[SESSION_COOKIE] ? next() : res.json({ user: null })),
  authenticate,
  (req, res) => {
    res.json({ user: me(req) });
  },
);

authRouter.post('/change-password', authenticate, async (req, res) => {
  const { currentPassword, newPassword } = parse(changePasswordSchema, req.body);
  const user = await User.findById(me(req).id).select('+passwordHash +tokenVersion');
  if (!user) throw new HttpError(401, 'Please sign in again');
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) throw badRequest('Current password is incorrect', { currentPassword: 'Current password is incorrect' });
  if (currentPassword === newPassword) throw badRequest('Choose a password different from the current one', { newPassword: 'Choose a different password' });
  user.passwordHash = await bcrypt.hash(newPassword, 12);
  user.tokenVersion = (user.tokenVersion ?? 0) + 1; // signs out other sessions
  await user.save();
  setSessionCookie(res, signSessionToken(user._id, user.tokenVersion));
  res.json({ user: toDTO(user.toObject()) });
});

const profileSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120),
  phone: z.string().trim().max(40).default(''),
  designation: z.string().trim().max(120).optional(),
});

authRouter.patch('/me', authenticate, async (req, res) => {
  const patch = parse(profileSchema, req.body);
  const u = await User.findByIdAndUpdate(me(req).id, { $set: patch }, { returnDocument: 'after', lean: true });
  emitDirectoryChanged();
  res.json({ user: toDTO(u) });
});

const prefsSchema = z.object({
  type: z.enum(NOTIFICATION_TYPES.map((n) => n.key) as [string, ...string[]]),
  enabled: z.boolean(),
});

authRouter.patch('/me/notification-prefs', authenticate, async (req, res) => {
  const { type, enabled } = parse(prefsSchema, req.body);
  const u = await User.findByIdAndUpdate(me(req).id, { $set: { [`notificationPrefs.${type}`]: enabled } }, { returnDocument: 'after', lean: true });
  res.json({ user: toDTO(u) });
});
