import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { applyAppearance, readAppearance, THEMES, type ColorMode, type ThemeId } from '../lib/appearance';
import { Button } from './ui';

export function useAppearance() {
  const [appearance, setAppearance] = useState(readAppearance);
  useEffect(() => {
    const sync = () => setAppearance(readAppearance());
    window.addEventListener('gradesheet-appearance', sync);
    return () => window.removeEventListener('gradesheet-appearance', sync);
  }, []);
  return {
    ...appearance,
    setTheme: (theme: ThemeId) => applyAppearance(theme, appearance.mode),
    setMode: (mode: ColorMode) => applyAppearance(appearance.theme, mode),
    toggleMode: () => applyAppearance(appearance.theme, appearance.mode === 'dark' ? 'light' : 'dark'),
  };
}

export function ThemePicker() {
  const { theme, setTheme } = useAppearance();
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {THEMES.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={theme === option.id}
          className={`rounded-xl border px-3 py-3 text-left ${theme === option.id ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:bg-paper'}`}
          onClick={() => setTheme(option.id)}
        >
          <span className="block font-semibold">{option.name}</span>
          <span className="block text-sm text-muted">{option.detail}</span>
        </button>
      ))}
    </div>
  );
}

export function DarkModeToggle({ compact = false }: { compact?: boolean }) {
  const { mode, toggleMode } = useAppearance();
  const dark = mode === 'dark';
  if (compact) {
    return (
      <Button aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={toggleMode}>
        {dark ? <Sun size={16} /> : <Moon size={16} />}
      </Button>
    );
  }
  return (
    <Button onClick={toggleMode}>
      {dark ? <Sun size={16} /> : <Moon size={16} />}
      {dark ? 'Light mode' : 'Dark mode'}
    </Button>
  );
}
