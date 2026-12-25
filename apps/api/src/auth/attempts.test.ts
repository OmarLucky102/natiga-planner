import { expect, it } from 'vitest';
import { clientAddress } from './attempts.js';

it('takes an IPv4 client as it is, also when written as IPv6', () => {
  expect(clientAddress('203.0.113.7')).toBe('203.0.113.7');
  expect(clientAddress('::ffff:203.0.113.7')).toBe('203.0.113.7');
});

it('cuts IPv6 to its /64, however it is written', () => {
  const sameNetwork = ['2001:db8:0:5::1', '2001:0DB8:0000:0005:aaaa:bbbb:cccc:dddd', '2001:db8:0:5:1::'];
  expect(new Set(sameNetwork.map(clientAddress))).toEqual(new Set(['2001:db8:0:5::/64']));
  expect(clientAddress('2001:db8:0:6::1')).toBe('2001:db8:0:6::/64');
  expect(clientAddress('2001:db8::1')).toBe('2001:db8:0:0::/64');
  expect(clientAddress('fe80::1%eth0')).toBe('fe80:0:0:0::/64');
  expect(clientAddress('::1')).toBe('0:0:0:0::/64');
});

it('has an answer when the connection is already gone', () => {
  expect(clientAddress(undefined)).toBe('');
});
