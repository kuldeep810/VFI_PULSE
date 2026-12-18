// One-time sign-in codes sent by email.
// Only a keyed hash is stored. A code works once, for 10 minutes, with 5 guesses, and each account
// gets at most 5 codes an hour, so guessing is not practical even from many addresses.
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env';
import { LoginCode, User } from '../db/models';
import { sendLoginCodeMail } from './mail.service';

const VALID_MINUTES = 10;
const MAX_GUESSES = 5;
const MAX_PER_HOUR = 5;
const RESEND_AFTER_MS = 45_000;

const hash = (userId: string, code: string) => createHmac('sha256', env.JWT_SECRET).update(`login-code:${userId}:${code}`).digest('hex');

/** Emails a code if the address belongs to an active user. Says nothing to the caller either way. */
export async function requestLoginCode(email: string) {
  const user = await User.findOne({ email, status: 'active' }, { name: 1, email: 1 }).lean();
  if (!user) return;
  const now = Date.now();
  const prev = await LoginCode.findById(user._id).lean();
  const sameHour = !!prev && now - prev.windowStart.getTime() < 3_600_000;
  if (prev?.codeHash && now - prev.sentAt.getTime() < RESEND_AFTER_MS) return; // the last one is still on its way
  if (sameHour && prev.sends >= MAX_PER_HOUR) return;
  const code = String(randomInt(1_000_000)).padStart(6, '0');
  await LoginCode.updateOne(
    { _id: user._id },
    {
      $set: {
        codeHash: hash(user._id, code),
        guesses: 0,
        sentAt: new Date(now),
        expiresAt: new Date(now + VALID_MINUTES * 60_000),
        windowStart: sameHour ? prev.windowStart : new Date(now),
        sends: sameHour ? prev.sends + 1 : 1,
      },
    },
    { upsert: true },
  );
  sendLoginCodeMail(user, code, VALID_MINUTES);
}

/** Returns the user id if the code is right, and uses the code up. */
export async function redeemLoginCode(email: string, code: string): Promise<string | null> {
  const user = await User.findOne({ email }, { _id: 1 }).lean();
  if (!user) return null;
  // Count the guess before checking it, so parallel requests cannot get extra tries.
  const entry = await LoginCode.findOneAndUpdate(
    { _id: user._id, codeHash: { $ne: null }, guesses: { $lt: MAX_GUESSES }, expiresAt: { $gt: new Date() } },
    { $inc: { guesses: 1 } },
    { returnDocument: 'after', lean: true },
  );
  if (!entry?.codeHash) return null;
  const given = hash(user._id, code);
  if (!timingSafeEqual(Buffer.from(given), Buffer.from(entry.codeHash))) return null;
  const used = await LoginCode.updateOne({ _id: user._id, codeHash: given }, { $set: { codeHash: null } });
  return used.modifiedCount === 1 ? user._id : null;
}
