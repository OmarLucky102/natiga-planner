import { createClient } from '@libsql/client';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/libsql';
import { describe, expect, it } from 'vitest';
import { excerptOf, plain, plainSql, wordsOf } from './search-text.js';

describe('plain text', () => {
  it('writes the same letter in one way', () => {
    expect(plain('أحمد إلى آخر المكتبة')).toBe('احمد الي اخر المكتبه');
    expect(plain('مسؤول شئون')).toBe('مسوول شيون');
    expect(plain('مُحَمَّدٌ مـــهم')).toBe('محمد مهم');
    expect(plain('SQL ١٢٣٠')).toBe('sql 1230');
  });

  it('is the same in the database, for every letter it changes and others that it must not', async () => {
    const db = drizzle(createClient({ url: ':memory:' }));
    const arabic = Array.from({ length: 0x100 }, (_, i) => String.fromCharCode(0x600 + i)).join('');
    for (const text of [arabic, 'AZaz09 É é ß İ %_\'"\\ 🎉', 'أُسْبُوعٌ\nثانٍ']) {
      expect(await db.get(sql`select ${plainSql(sql`${text}`)} as plain`), text).toEqual({ plain: plain(text) });
    }
  });

  it('is split into words, each once', () => {
    expect(wordsOf('  مكتبة   مكتبه\tSQL ')).toEqual(['مكتبه', 'sql']);
    expect(wordsOf('ـ َ ')).toEqual([]);
  });
});

describe('the excerpt', () => {
  const excerpt = (typed: string, title: string, note: string | null) => excerptOf(wordsOf(typed), title, note);

  it('is there only for a word that the title does not have', () => {
    expect(excerpt('بنك', 'البنك', 'كلّم البنك')).toBeNull();
    expect(excerpt('بنك', 'البنك', null)).toBeNull();
    expect(excerpt('بنك منى', 'البنك', 'اسأل على\n\n منى')).toBe('اسأل على منى');
  });

  it('cuts a long note around the word, between words', () => {
    const note = `${'before '.repeat(30)}needle ${'after '.repeat(40)}`;
    const text = excerpt('needle', 'x', note) ?? '';
    expect(text).toMatch(/^… before (before )*needle after (after )*after …$/);
    expect(text.length).toBeLessThan(140);
  });

  it('finds the place also after letters that count as nothing', () => {
    const note = `${'مُحَمَّدٌ '.repeat(30)}الهدف هنا`;
    expect(excerpt('هدف', 'x', note)).toMatch(/^… مُحَمَّدٌ .*الهدف هنا$/);
    expect(excerpt('محمد', 'x', 'ـــــ مُحَمَّدٌ')).toContain('مُحَمَّدٌ');
  });

  it('keeps a word that is longer than the excerpt', () => {
    expect(excerpt('needle', 'x', `${'a'.repeat(200)}needle${'b'.repeat(200)}`)).toContain('needle');
  });
});
