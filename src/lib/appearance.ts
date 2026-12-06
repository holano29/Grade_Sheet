export const THEMES = [
  { id: 'harbor', name: 'Harbor', detail: 'White and blue' },
  { id: 'grove', name: 'Grove', detail: 'Paper and green' },
  { id: 'dusk', name: 'Dusk', detail: 'Soft violet' },
  { id: 'ink', name: 'Ink', detail: 'Neutral gray' },
] as const;

export type ThemeId = (typeof THEMES)[number]['id'];
export type ColorMode = 'light' | 'dark';

const THEME_KEY = 'gradesheet-theme';
const MODE_KEY = 'gradesheet-mode';

function isTheme(value: string | null): value is ThemeId {
  return THEMES.some((theme) => theme.id === value);
}

export function readAppearance(): { theme: ThemeId; mode: ColorMode } {
  const storedTheme = localStorage.getItem(THEME_KEY);
  const storedMode = localStorage.getItem(MODE_KEY);
  return {
    theme: isTheme(storedTheme) ? storedTheme : 'harbor',
    mode: storedMode === 'dark' ? 'dark' : 'light',
  };
}

export function applyAppearance(theme: ThemeId, mode: ColorMode) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.mode = mode;
  root.style.colorScheme = mode;
  localStorage.setItem(THEME_KEY, theme);
  localStorage.setItem(MODE_KEY, mode);
  window.dispatchEvent(new Event('gradesheet-appearance'));
}

export function applyStoredAppearance() {
  const { theme, mode } = readAppearance();
  applyAppearance(theme, mode);
}
