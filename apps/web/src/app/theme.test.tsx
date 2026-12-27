import { readFileSync } from 'node:fs';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import './testing';
import { followSystemTheme, useTheme } from './theme';

const boot = readFileSync('public/boot.js', 'utf8');
const root = document.documentElement;

let deviceDark = false;
let tell: () => void = () => {};
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    get matches() { return deviceDark; },
    addEventListener: (_: string, listener: () => void) => { tell = listener; },
    removeEventListener: () => { tell = () => {}; },
  }));
});
afterEach(() => { delete root.dataset.theme; });

/** Runs the script from index.html. */
const load = () => window.eval(boot);

describe('the theme', () => {
  it.each([
    [null, false, 'light'], [null, true, 'dark'], ['system', true, 'dark'],
    ['light', true, 'light'], ['dark', false, 'dark'],
  ])('saved as %s on a device where dark is %s starts %s', (saved, dark, expected) => {
    deviceDark = dark;
    if (saved) localStorage.setItem('theme', saved);
    load();
    expect(root.dataset.theme).toBe(expected);
  });

  it('colors the bar of the phone too', () => {
    const bar = document.head.appendChild(Object.assign(document.createElement('meta'), { name: 'theme-color' }));
    deviceDark = false;
    load();
    const light = bar.content;
    const { result } = renderHook(useTheme);
    act(() => result.current[1]('dark'));
    expect(bar.content).not.toBe(light);
    const dark = bar.content;
    bar.content = '';
    load();
    expect(bar.content).toBe(dark);
    bar.remove();
  });

  it('is applied before the first paint even when storage is blocked', () => {
    deviceDark = true;
    vi.stubGlobal('localStorage', { getItem() { throw new Error('blocked'); }, clear() {} });
    load();
    expect(root.dataset.theme).toBe('dark');
  });

  it('changes at once, and is the same after loading again', () => {
    deviceDark = false;
    const { result } = renderHook(useTheme);
    expect(result.current[0]).toBe('system');
    act(() => result.current[1]('dark'));
    expect(result.current[0]).toBe('dark');
    expect(root.dataset.theme).toBe('dark');
    delete root.dataset.theme;
    load();
    expect(root.dataset.theme).toBe('dark');
  });

  it('follows the device while the choice is the device, and only then', () => {
    deviceDark = false;
    const { result } = renderHook(useTheme);
    const stop = followSystemTheme();
    deviceDark = true;
    tell();
    expect(root.dataset.theme).toBe('dark');
    act(() => result.current[1]('light'));
    tell();
    expect(root.dataset.theme).toBe('light');
    act(() => result.current[1]('system'));
    expect(root.dataset.theme).toBe('dark');
    stop();
  });
});
