import { randomBytes, scrypt } from 'node:crypto';
import { promisify } from 'node:util';

export const derivePasswordKey = promisify(scrypt);
export const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await derivePasswordKey(password, salt, 32, scryptOptions);
  const { N, r, p } = scryptOptions;
  return `scrypt$${N}$${r}$${p}$${salt.toString('hex')}$${hash.toString('hex')}`;
}
