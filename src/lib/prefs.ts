import { getAppState, setAppState } from '../db/database';

export type BackgroundPresetId =
  | 'ink-landscape'
  | 'indigo-check'
  | 'warm-wash'
  | 'dither-horizon'
  | 'stipple-nebula'
  | 'aurora-grain'
  | 'ascii-glow'
  | 'custom';

export type NavbarLetterEffect = 'kinetic' | 'scramble' | 'minimal';
export type CardThemeMode = 'auto' | 'paper';

export interface AdaptiveCardPalette {
  isDark: boolean;
  appBg: string;
  appSurface: string;
  appLine: string;
  cardBg: string;
  cardFg: string;
  cardMuted: string;
  cardBorder: string;
  cardAccent: string;
  cardPillBg: string;
  strapColor: string;
}

export const PAPER_PALETTE: AdaptiveCardPalette = {
  isDark: false,
  appBg: '#F7F4EE',
  appSurface: '#EFECE4',
  appLine: 'rgba(20, 20, 19, 0.12)',
  cardBg: 'rgba(239, 236, 228, 0.94)',
  cardFg: '#141413',
  cardMuted: '#57534E',
  cardBorder: 'rgba(20, 20, 19, 0.14)',
  cardAccent: '#1D4ED8',
  cardPillBg: 'rgba(20, 20, 19, 0.05)',
  strapColor: '#1D4ED8',
};

export interface UiPreferences {
  backgroundPreset: BackgroundPresetId;
  customBackgroundId?: string;
  autoAdaptCardTheme: boolean;
  cardThemeOverride: CardThemeMode;
  navbarLetterEffect: NavbarLetterEffect;
  enableCardTilt: boolean;
  showLanyardStrap: boolean;
  enableGlassmorphism: boolean;
}

const PREFS_KEY = 'connect.ui.prefs.v2';
const LEGACY_PREFS_KEY = 'connect.ui.prefs.v1';

export const DEFAULT_PREFS: UiPreferences = {
  backgroundPreset: 'ink-landscape',
  autoAdaptCardTheme: true,
  cardThemeOverride: 'auto',
  navbarLetterEffect: 'kinetic',
  enableCardTilt: true,
  showLanyardStrap: true,
  enableGlassmorphism: true,
};

export const BACKGROUND_PRESETS: Array<{
  id: Exclude<BackgroundPresetId, 'custom'>;
  label: string;
  src?: string;
  isDark: boolean;
  palette: AdaptiveCardPalette;
}> = [
  {
    id: 'ink-landscape',
    label: 'Ink Landscape',
    src: '/backgrounds/bg-01-ink-landscape.webp',
    isDark: false,
    palette: {
      isDark: false,
      appBg: '#F7F4EE',
      appSurface: '#EFECE4',
      appLine: 'rgba(20, 20, 19, 0.12)',
      cardBg: 'rgba(245, 242, 235, 0.88)',
      cardFg: '#141413',
      cardMuted: '#57534E',
      cardBorder: 'rgba(20, 20, 19, 0.14)',
      cardAccent: '#1D4ED8',
      cardPillBg: 'rgba(20, 20, 19, 0.06)',
      strapColor: '#1D4ED8',
    },
  },
  {
    id: 'indigo-check',
    label: 'Indigo Paper',
    src: '/backgrounds/bg-02-indigo-check.webp',
    isDark: false,
    palette: {
      isDark: false,
      appBg: '#F4F0E5',
      appSurface: '#E8E2D2',
      appLine: 'rgba(22, 33, 62, 0.15)',
      cardBg: 'rgba(242, 238, 228, 0.94)',
      cardFg: '#16213E',
      cardMuted: '#4A5568',
      cardBorder: 'rgba(22, 33, 62, 0.2)',
      cardAccent: '#1E40AF',
      cardPillBg: 'rgba(22, 33, 62, 0.08)',
      strapColor: '#1B355E',
    },
  },
  {
    id: 'warm-wash',
    label: 'Warm Wash',
    src: '/backgrounds/bg-03-warm-wash.webp',
    isDark: false,
    palette: {
      isDark: false,
      appBg: '#FCF4EA',
      appSurface: '#F5E8D8',
      appLine: 'rgba(180, 83, 9, 0.15)',
      cardBg: 'rgba(252, 245, 236, 0.90)',
      cardFg: '#2B1810',
      cardMuted: '#785A4A',
      cardBorder: 'rgba(180, 83, 9, 0.18)',
      cardAccent: '#C2410C',
      cardPillBg: 'rgba(194, 65, 12, 0.08)',
      strapColor: '#B45309',
    },
  },
  {
    id: 'dither-horizon',
    label: 'Dither Horizon',
    src: '/backgrounds/bg-04-dither-horizon.webp',
    isDark: true,
    palette: {
      isDark: true,
      appBg: '#0B1220',
      appSurface: '#131D30',
      appLine: 'rgba(148, 163, 184, 0.2)',
      cardBg: 'rgba(15, 23, 42, 0.84)',
      cardFg: '#F1F5F9',
      cardMuted: '#94A3B8',
      cardBorder: 'rgba(148, 163, 184, 0.24)',
      cardAccent: '#38BDF8',
      cardPillBg: 'rgba(56, 189, 248, 0.14)',
      strapColor: '#1E293B',
    },
  },
  {
    id: 'stipple-nebula',
    label: 'Stipple Nebula',
    src: '/backgrounds/bg-05-stipple-nebula.webp',
    isDark: true,
    palette: {
      isDark: true,
      appBg: '#130D22',
      appSurface: '#1E1535',
      appLine: 'rgba(192, 132, 252, 0.2)',
      cardBg: 'rgba(24, 17, 42, 0.86)',
      cardFg: '#F5F3FF',
      cardMuted: '#B4A9CF',
      cardBorder: 'rgba(192, 132, 252, 0.24)',
      cardAccent: '#C084FC',
      cardPillBg: 'rgba(192, 132, 252, 0.16)',
      strapColor: '#5B21B6',
    },
  },
  {
    id: 'aurora-grain',
    label: 'Aurora Grain',
    src: '/backgrounds/bg-06-aurora-grain.webp',
    isDark: true,
    palette: {
      isDark: true,
      appBg: '#09181B',
      appSurface: '#11272C',
      appLine: 'rgba(94, 234, 212, 0.2)',
      cardBg: 'rgba(12, 28, 32, 0.86)',
      cardFg: '#F0FDFA',
      cardMuted: '#93B4B8',
      cardBorder: 'rgba(94, 234, 212, 0.24)',
      cardAccent: '#5EEAD4',
      cardPillBg: 'rgba(94, 234, 212, 0.15)',
      strapColor: '#115E59',
    },
  },
  {
    id: 'ascii-glow',
    label: 'ASCII Glow',
    src: '/backgrounds/bg-07-ascii-glow.webp',
    isDark: true,
    palette: {
      isDark: true,
      appBg: '#0A110F',
      appSurface: '#131F1B',
      appLine: 'rgba(110, 231, 183, 0.2)',
      cardBg: 'rgba(12, 20, 17, 0.88)',
      cardFg: '#ECFDF5',
      cardMuted: '#8FB0A1',
      cardBorder: 'rgba(110, 231, 183, 0.24)',
      cardAccent: '#6EE7B7',
      cardPillBg: 'rgba(110, 231, 183, 0.14)',
      strapColor: '#047857',
    },
  },
];

export function resolveCardPalette(
  prefs: UiPreferences,
  customIsDark?: boolean,
  imagePalette?: AdaptiveCardPalette | null
): AdaptiveCardPalette {
  // "Default" pins the built-in Paper theme regardless of the backdrop.
  if (prefs.cardThemeOverride === 'paper') {
    return PAPER_PALETTE;
  }
  // The default Ink Landscape backdrop always uses the default Paper theme in
  // Auto mode too, so Auto and Default are identical on it.
  if (prefs.backgroundPreset === 'ink-landscape') {
    return PAPER_PALETTE;
  }
  // "Auto" derives the theme from the active background image when sampling
  // succeeds; otherwise fall back to the preset/custom palette defaults.
  if (imagePalette) {
    return imagePalette;
  }
  if (prefs.backgroundPreset === 'custom') {
    if (customIsDark) {
      return {
        isDark: true,
        appBg: '#0B0D10',
        appSurface: '#151921',
        appLine: 'rgba(255, 255, 255, 0.14)',
        cardBg: 'rgba(18, 22, 30, 0.84)',
        cardFg: '#F3F5F7',
        cardMuted: '#A3ACB9',
        cardBorder: 'rgba(255, 255, 255, 0.18)',
        cardAccent: '#60A5FA',
        cardPillBg: 'rgba(255, 255, 255, 0.10)',
        strapColor: '#1E293B',
      };
    }
    return PAPER_PALETTE;
  }
  const preset = BACKGROUND_PRESETS.find((p) => p.id === prefs.backgroundPreset);
  return preset?.palette ?? PAPER_PALETTE;
}

function normalizePrefs(
  parsed: Partial<UiPreferences> & { cardThemeOverride?: string; autoAdaptCardTheme?: boolean }
): UiPreferences {
  // Normalize removed 'obsidian' override back to 'auto'.
  const normalizedTheme: CardThemeMode =
    parsed.cardThemeOverride === 'paper' ? 'paper' : 'auto';
  // Migrate removed legacy `orig-*` IDs to their unified WebP preset IDs.
  const migratedPreset =
    typeof parsed.backgroundPreset === 'string'
      ? parsed.backgroundPreset.replace(/^orig-/, '')
      : undefined;
  const validPreset =
    migratedPreset === 'custom' ||
    BACKGROUND_PRESETS.some((p) => p.id === migratedPreset);
  return {
    ...DEFAULT_PREFS,
    backgroundPreset: validPreset
      ? (migratedPreset as BackgroundPresetId)
      : DEFAULT_PREFS.backgroundPreset,
    customBackgroundId: parsed.customBackgroundId,
    autoAdaptCardTheme: parsed.autoAdaptCardTheme ?? normalizedTheme === 'auto',
    cardThemeOverride: normalizedTheme,
    navbarLetterEffect: parsed.navbarLetterEffect ?? DEFAULT_PREFS.navbarLetterEffect,
    enableCardTilt: parsed.enableCardTilt ?? DEFAULT_PREFS.enableCardTilt,
    showLanyardStrap: parsed.showLanyardStrap ?? DEFAULT_PREFS.showLanyardStrap,
    enableGlassmorphism: parsed.enableGlassmorphism ?? DEFAULT_PREFS.enableGlassmorphism,
  };
}

const UI_PREFS_STATE_KEY = 'ui_prefs';

function readLegacyLocalPrefs(): UiPreferences | null {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) return normalizePrefs(JSON.parse(raw));
    const legacyRaw = localStorage.getItem(LEGACY_PREFS_KEY);
    if (!legacyRaw) return null;
    return {
      ...normalizePrefs(JSON.parse(legacyRaw)),
      autoAdaptCardTheme: true,
      cardThemeOverride: 'auto',
    };
  } catch {
    return null;
  }
}

export function loadUiPrefs(): UiPreferences {
  return readLegacyLocalPrefs() ?? DEFAULT_PREFS;
}

/**
 * Loads UI preferences from IndexedDB (primary scalable store) and performs a
 * one-time migration from legacy localStorage entries when present.
 */
export async function loadUiPrefsAsync(): Promise<UiPreferences> {
  const stored = await getAppState<Partial<UiPreferences>>(UI_PREFS_STATE_KEY);
  if (stored) {
    return normalizePrefs(stored);
  }
  const migrated = readLegacyLocalPrefs();
  if (migrated) {
    const saved = await setAppState(UI_PREFS_STATE_KEY, migrated);
    if (saved) {
      try {
        localStorage.removeItem(PREFS_KEY);
        localStorage.removeItem(LEGACY_PREFS_KEY);
      } catch {
        // ignore storage access errors
      }
    }
    return migrated;
  }
  return DEFAULT_PREFS;
}

export function saveUiPrefs(prefs: UiPreferences): Promise<boolean> {
  return setAppState(UI_PREFS_STATE_KEY, prefs);
}
