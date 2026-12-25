import { scryptSync } from 'node:crypto';
import { expect, it } from 'vitest';
import { hashPassword, NO_ACCOUNT_HASH, verifyPassword } from './password.js';

it('stores the parameters, a fresh 16-byte salt and the scrypt key', async () => {
  const [first, second] = await Promise.all([hashPassword('كلمة سر طويلة'), hashPassword('كلمة سر طويلة')]);
  expect(first).not.toBe(second);
  const [name, N, r, p, salt = '', key] = first.split('$');
  expect([name, N, r, p]).toEqual(['scrypt', '131072', '8', '1']);
  expect(Buffer.from(salt, 'base64url')).toHaveLength(16);
  const expected = scryptSync('كلمة سر طويلة', Buffer.from(salt, 'base64url'), 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });
  expect(key).toBe(expected.toString('base64url'));
});

it('accepts only the right password', async () => {
  const stored = await hashPassword('correct horse battery');
  expect(await verifyPassword('correct horse battery', stored)).toBe(true);
  expect(await verifyPassword('correct horse batterY', stored)).toBe(false);
});

it('uses the parameters in the hash, so older hashes keep working after a change', async () => {
  const salt = Buffer.from('0123456789abcdef');
  const key = scryptSync('old password', salt, 32, { N: 1024, r: 8, p: 1 });
  expect(await verifyPassword('old password', `scrypt$1024$8$1$${salt.toString('base64url')}$${key.toString('base64url')}`)).toBe(true);
});

it('makes an unknown email cost the same work as a real one', async () => {
  const parameters = (hash: string) => hash.split('$').slice(0, 4);
  expect(parameters(NO_ACCOUNT_HASH)).toEqual(parameters(await hashPassword('x')));
  expect(await verifyPassword('', NO_ACCOUNT_HASH)).toBe(false);
});
