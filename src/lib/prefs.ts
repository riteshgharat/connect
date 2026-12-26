export type BackgroundPresetId =
  | 'indigo-check'
  | 'orig-indigo-check'
  | 'ink-landscape'
  | 'warm-wash'
  | 'dither-horizon'
  | 'stipple-nebula'
  | 'orig-stipple-nebula'
  | 'aurora-grain'
  | 'orig-aurora-grain'
  | 'ascii-glow'
  | 'orig-ascii-glow'
  | 'paper-dots'
  | 'custom';

export type NavbarLetterEffect = 'kinetic' | 'scramble' | 'minimal';
export type CardThemeMode = 'auto' | 'paper' | 'obsidian';

export interface UiPreferences {
  backgroundPreset: BackgroundPresetId;
  customBackgroundId?: string;
  autoAdaptCardTheme: boolean;
  cardThemeOverride: CardThemeMode;
  navbarLetterEffect: NavbarLetterEffect;
  enableCardTilt: boolean;
  showLanyardStrap: boolean;
}

const PREFS_KEY = 'connect.ui.prefs.v1';

export const DEFAULT_PREFS: UiPreferences = {
  backgroundPreset: 'ink-landscape',
  autoAdaptCardTheme: true,
  cardThemeOverride: 'auto',
  navbarLetterEffect: 'kinetic',
  enableCardTilt: true,
  showLanyardStrap: true,
};

export const BACKGROUND_PRESETS: Array<{
  id: Exclude<BackgroundPresetId, 'custom'>;
  label: string;
  src?: string;
  isDark: boolean;
}> = [
  { id: 'indigo-check', label: 'Indigo SVG', src: '/backgrounds/bg-indigo-check.svg', isDark: false },
  { id: 'orig-indigo-check', label: 'Indigo Paper', src: '/backgrounds/orig-indigo-check.webp', isDark: false },
  { id: 'ink-landscape', label: 'Ink Landscape', src: '/backgrounds/bg-ink-landscape.webp', isDark: false },
  { id: 'warm-wash', label: 'Warm Wash', src: '/backgrounds/bg-warm-wash.webp', isDark: false },
  { id: 'dither-horizon', label: 'Dither Horizon', src: '/backgrounds/bg-dither-horizon.webp', isDark: true },
  { id: 'stipple-nebula', label: 'Nebula SVG', src: '/backgrounds/bg-stipple-nebula.svg', isDark: true },
  { id: 'orig-stipple-nebula', label: 'Stipple Nebula', src: '/backgrounds/orig-stipple-nebula.webp', isDark: true },
  { id: 'aurora-grain', label: 'Aurora SVG', src: '/backgrounds/bg-aurora-grain.svg', isDark: true },
  { id: 'orig-aurora-grain', label: 'Aurora Grain', src: '/backgrounds/orig-aurora-grain.webp', isDark: true },
  { id: 'ascii-glow', label: 'ASCII SVG', src: '/backgrounds/bg-ascii-glow.svg', isDark: true },
  { id: 'orig-ascii-glow', label: 'ASCII Glow', src: '/backgrounds/orig-ascii-glow.webp', isDark: true },
  { id: 'paper-dots', label: 'Paper Vector', isDark: false },
];

export function loadUiPrefs(): UiPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveUiPrefs(prefs: UiPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or restricted private browsing errors
  }
}
