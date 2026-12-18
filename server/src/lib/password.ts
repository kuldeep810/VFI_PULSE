import { randomInt } from 'node:crypto';

/** Readable generated password, e.g. "Pulse-k7Qm-4xTz5". */
export function tempPassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const part = () => Array.from({ length: 4 }, () => chars[randomInt(chars.length)]).join('');
  return `Pulse-${part()}-${part()}${randomInt(10)}`;
}
