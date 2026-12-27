import { useState } from 'react';

export type ThemeChoice = 'light' | 'dark' | 'system';

const systemDark = () => matchMedia('(prefers-color-scheme: dark)');

function savedTheme(): ThemeChoice {
  try {
    const saved = localStorage.getItem('theme');
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  } catch {
    return 'system';
  }
}

// public/boot.js does the same before the first paint.
function paint(choice: ThemeChoice): void {
  const dark = choice === 'dark' || (choice === 'system' && systemDark().matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  // The phone's own bar above the installed app: `--wall` in styles.css.
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0f1524' : '#fcfdff');
}

/** Keeps up when the device itself turns dark or light while the app is open. Returns how to stop. */
export function followSystemTheme(): () => void {
  const query = systemDark();
  const update = () => paint(savedTheme());
  query.addEventListener('change', update);
  return () => query.removeEventListener('change', update);
}

/** `const [theme, setTheme] = useTheme()` for the choice in Settings. */
export function useTheme(): [ThemeChoice, (choice: ThemeChoice) => void] {
  const [theme, setTheme] = useState(savedTheme);
  const choose = (choice: ThemeChoice) => {
    try {
      localStorage.setItem('theme', choice);
    } catch {
      /* Storage can be blocked; the choice then lasts until the page is closed. */
    }
    paint(choice);
    setTheme(choice);
  };
  return [theme, choose];
}
