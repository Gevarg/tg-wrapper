import type { CardTheme } from '../types/stats';

export interface CardThemePalette {
  id: CardTheme;
  label: string;
  description: string;
  swatch: string;
  bgStart: string;
  bgMid: string;
  bgEnd: string;
  cardBg: string;
  cardBorder: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  accentSecondary: string;
  accentTextOnFill: string;
  badgeBg: string;
  badgeText: string;
  chartBar: string;
  chartBarPeak: string;
}

export const CARD_THEMES: Record<CardTheme, CardThemePalette> = {
  new_year_gradient: {
    id: 'new_year_gradient',
    label: 'Новогодний градиент',
    description: 'Хвойная новогодняя ночь, шампанское золото и снежинки 2026',
    swatch: 'linear-gradient(135deg, #0D3B30 0%, #D97706 58%, #DC2626 100%)',
    bgStart: '#0B2E26',
    bgMid: '#14493B',
    bgEnd: '#09211B',
    cardBg: 'rgba(7, 29, 24, 0.66)',
    cardBorder: 'rgba(252, 211, 77, 0.36)',
    textPrimary: '#FFFDF7',
    textSecondary: '#C7E0D7',
    accent: '#FCD34D',
    accentSecondary: '#FB7185',
    accentTextOnFill: '#09211B',
    badgeBg: 'rgba(252, 211, 77, 0.18)',
    badgeText: '#FDE68A',
    chartBar: 'rgba(255, 253, 247, 0.20)',
    chartBarPeak: '#FCD34D',
  },
  dark_neon: {
    id: 'dark_neon',
    label: 'Тёмный неон 2026',
    description: 'Глубокая ночь с кибер-цианом и фиолетовым сиянием',
    swatch: 'linear-gradient(135deg, #060917 0%, #22D3EE 60%, #A855F7 100%)',
    bgStart: '#060917',
    bgMid: '#0D1530',
    bgEnd: '#141132',
    cardBg: 'rgba(13, 20, 44, 0.76)',
    cardBorder: 'rgba(34, 211, 238, 0.34)',
    textPrimary: '#F8FAFC',
    textSecondary: '#94A3B8',
    accent: '#22D3EE',
    accentSecondary: '#C084FC',
    accentTextOnFill: '#06121F',
    badgeBg: 'rgba(34, 211, 238, 0.16)',
    badgeText: '#67E8F9',
    chartBar: 'rgba(148, 163, 184, 0.22)',
    chartBarPeak: '#22D3EE',
  },
  office_minimal: {
    id: 'office_minimal',
    label: 'Офисный минимализм',
    description: 'Швейцарская светлая графика для отчётов и команд',
    swatch: 'linear-gradient(135deg, #F8FAFC 0%, #2563EB 100%)',
    bgStart: '#F8FAFC',
    bgMid: '#F1F5F9',
    bgEnd: '#E2E8F0',
    cardBg: 'rgba(255, 255, 255, 0.94)',
    cardBorder: 'rgba(15, 23, 42, 0.12)',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    accent: '#2563EB',
    accentSecondary: '#0EA5E9',
    accentTextOnFill: '#FFFFFF',
    badgeBg: 'rgba(37, 99, 235, 0.12)',
    badgeText: '#1D4ED8',
    chartBar: '#CBD5E1',
    chartBarPeak: '#2563EB',
  },
};

export const CARD_THEME_LIST: readonly CardThemePalette[] = [
  CARD_THEMES.new_year_gradient,
  CARD_THEMES.dark_neon,
  CARD_THEMES.office_minimal,
];
