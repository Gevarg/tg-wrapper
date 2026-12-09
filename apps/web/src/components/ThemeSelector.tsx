import { CARD_THEME_LIST } from '../themes/cardThemes';
import type { CardTheme } from '../types/stats';

interface ThemeSelectorProps {
  selectedTheme: CardTheme;
  onSelectTheme: (theme: CardTheme) => void;
}

export function ThemeSelector({ selectedTheme, onSelectTheme }: ThemeSelectorProps) {
  return (
    <div className="theme-selector" role="group" aria-label="Выбор темы карточек">
      {CARD_THEME_LIST.map((theme) => {
        const isActive = theme.id === selectedTheme;
        return (
          <button
            key={theme.id}
            type="button"
            className={`theme-btn ${isActive ? 'theme-btn--active' : ''}`}
            onClick={() => onSelectTheme(theme.id)}
            aria-pressed={isActive}
            data-testid={`theme-${theme.id}`}
          >
            <span className="theme-swatch" style={{ background: theme.swatch }} aria-hidden="true" />
            <span>{theme.label}</span>
          </button>
        );
      })}
    </div>
  );
}
