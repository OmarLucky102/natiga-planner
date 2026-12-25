import { describe, expect, it } from 'vitest';
import { ar } from './ar';
import { en } from './en';

type Tree = { [key: string]: string | Tree };
const PLURAL = /_(zero|one|two|few|many|other)$/;

function leaves(tree: Tree, prefix = ''): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [[prefix + key, value] as [string, string]] : leaves(value, `${prefix}${key}.`),
  );
}
const names = (tree: Tree) => new Set(leaves(tree).map(([key]) => key.replace(PLURAL, '')));

describe.each(Object.keys(ar) as (keyof typeof ar)[])('%s texts', (namespace) => {
  it('exist in both languages', () => {
    expect([...names(en[namespace] as Tree)].sort()).toEqual([...names(ar[namespace] as Tree)].sort());
  });

  it('have every plural form their language needs', () => {
    for (const [locale, tree] of [['ar', ar[namespace]], ['en', en[namespace]]] as const) {
      const needed = new Intl.PluralRules(locale).resolvedOptions().pluralCategories;
      const forms = new Map<string, string[]>();
      for (const [key] of leaves(tree as Tree)) {
        const form = PLURAL.exec(key)?.[1];
        if (form) forms.set(key.replace(PLURAL, ''), [...(forms.get(key.replace(PLURAL, '')) ?? []), form]);
      }
      for (const [key, found] of forms) expect(needed.filter((f) => !found.includes(f)), `${locale} ${key}`).toEqual([]);
    }
  });

  it('are not empty', () => {
    for (const tree of [ar, en]) for (const [key, value] of leaves(tree[namespace] as Tree)) expect(value.trim(), key).not.toBe('');
  });
});
