import { createHmac, timingSafeEqual, createHash, randomBytes } from 'node:crypto';

export interface TelegramIdentity { id: number; firstName: string; username: string | null; canMessage?: boolean }

export function verifyTelegramInitData(initData: string, botToken: string, nowSeconds = Math.floor(Date.now() / 1000)): TelegramIdentity | null {
  if (!botToken || initData.length > 16_384 || !initData) return null;
  const params = new URLSearchParams(initData);
  const keys = [...params.keys()];
  if (new Set(keys).size !== keys.length) return null;
  const hash = params.get('hash');
  const authDate = params.get('auth_date');
  if (!hash || !/^[a-f\d]{64}$/i.test(hash) || !authDate || !/^\d+$/.test(authDate)) return null;
  const age = nowSeconds - Number(authDate);
  if (!Number.isSafeInteger(Number(authDate)) || age < -30 || age > 300) return null;
  // Telegram's bot-token HMAC includes every received field except hash (including signature).
  const checkString = [...params.entries()].filter(([key]) => key !== 'hash')
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expected = createHmac('sha256', secret).update(checkString).digest();
  if (!timingSafeEqual(expected, Buffer.from(hash, 'hex'))) return null;
  try {
    const user: unknown = JSON.parse(params.get('user') ?? 'null');
    if (!user || typeof user !== 'object') return null;
    const row = user as Record<string, unknown>;
    if (!Number.isSafeInteger(row.id) || Number(row.id) <= 0 || typeof row.first_name !== 'string'
      || !row.first_name.trim() || row.first_name.length > 256
      || (row.username !== undefined && (typeof row.username !== 'string' || row.username.length > 64))) return null;
    return { id: Number(row.id), firstName: row.first_name, username: typeof row.username === 'string' ? row.username : null,
      ...(typeof row.allows_write_to_pm === 'boolean' ? { canMessage: row.allows_write_to_pm } : {}) };
  } catch { return null; }
}

export const newSessionToken = () => randomBytes(32).toString('base64url');
export const hashSessionToken = (token: string) => createHash('sha256').update(token).digest('hex');
export function bearerToken(header: string | undefined): string | null {
  return header?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1] ?? null;
}
