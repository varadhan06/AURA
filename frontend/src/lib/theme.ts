import type { ThemeMode } from './store';

/** Apply a theme to <html>. 'jarvis' is a dark theme with its own palette. */
export function applyThemeClasses(theme: ThemeMode | string | undefined): void {
  const root = document.documentElement;
  root.classList.remove('dark', 'light', 'theme-jarvis');
  if (theme === 'dark') root.classList.add('dark');
  else if (theme === 'light') root.classList.add('light');
  else if (theme === 'jarvis') root.classList.add('dark', 'theme-jarvis');
}
