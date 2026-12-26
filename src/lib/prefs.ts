export type BackgroundPresetId =
  | 'ink-landscape'
  | 'indigo-check'
  | 'orig-indigo-check'
  | 'warm-wash'
  | 'dither-horizon'
  | 'stipple-nebula'
  | 'orig-stipple-nebula'
  | 'aurora-grain'
  | 'orig-aurora-grain'
  | 'ascii-glow'
  | 'orig-ascii-glow'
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
    src: '/backgrounds/bg-ink-landscape.webp',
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
    label: 'Indigo SVG',
    src: '/backgrounds/bg-indigo-check.svg',
    isDark: false,
    palette: {
      isDark: false,
      appBg: '#F2F4FA',
      appSurface: '#E6EAF4',
      appLine: 'rgba(30, 58, 138, 0.14)',
      cardBg: 'rgba(243, 244, 248, 0.92)',
      cardFg: '#172033',
      cardMuted: '#475569',
      cardBorder: 'rgba(30, 58, 138, 0.18)',
      cardAccent: '#1E3A8A',
      cardPillBg: 'rgba(30, 58, 138, 0.08)',
      strapColor: '#1E3A8A',
    },
  },
  {
    id: 'orig-indigo-check',
    label: 'Indigo Paper',
    src: '/backgrounds/orig-indigo-check.webp',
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
    src: '/backgrounds/bg-warm-wash.webp',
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
    src: '/backgrounds/bg-dither-horizon.webp',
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
    label: 'Nebula SVG',
    src: '/backgrounds/bg-stipple-nebula.svg',
    isDark: true,
    palette: {
      isDark: true,
      appBg: '#110E24',
      appSurface: '#1A1534',
      appLine: 'rgba(167, 139, 250, 0.2)',
      cardBg: 'rgba(22, 18, 44, 0.84)',
      cardFg: '#F5F3FF',
      cardMuted: '#A7A3C2',
      cardBorder: 'rgba(167, 139, 250, 0.24)',
      cardAccent: '#A78BFA',
      cardPillBg: 'rgba(167, 139, 250, 0.16)',
      strapColor: '#4C1D95',
    },
  },
  {
    id: 'orig-stipple-nebula',
    label: 'Stipple Nebula',
    src: '/backgrounds/orig-stipple-nebula.webp',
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
    label: 'Aurora SVG',
    src: '/backgrounds/bg-aurora-grain.svg',
    isDark: true,
    palette: {
      isDark: true,
      appBg: '#071418',
      appSurface: '#0E2328',
      appLine: 'rgba(45, 212, 191, 0.2)',
      cardBg: 'rgba(10, 26, 30, 0.84)',
      cardFg: '#ECFEFF',
      cardMuted: '#8FAFB5',
      cardBorder: 'rgba(45, 212, 191, 0.24)',
      cardAccent: '#2DD4BF',
      cardPillBg: 'rgba(45, 212, 191, 0.14)',
      strapColor: '#0F766E',
    },
  },
  {
    id: 'orig-aurora-grain',
    label: 'Aurora Grain',
    src: '/backgrounds/orig-aurora-grain.webp',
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
    label: 'ASCII SVG',
    src: '/backgrounds/bg-ascii-glow.svg',
    isDark: true,
    palette: {
      isDark: true,
      appBg: '#080E0C',
      appSurface: '#101A16',
      appLine: 'rgba(52, 211, 153, 0.2)',
      cardBg: 'rgba(11, 18, 15, 0.86)',
      cardFg: '#ECFDF5',
      cardMuted: '#86A898',
      cardBorder: 'rgba(52, 211, 153, 0.24)',
      cardAccent: '#34D399',
      cardPillBg: 'rgba(52, 211, 153, 0.14)',
      strapColor: '#065F46',
    },
  },
  {
    id: 'orig-ascii-glow',
    label: 'ASCII Glow',
    src: '/backgrounds/orig-ascii-glow.webp',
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
  customIsDark?: boolean
): AdaptiveCardPalette {
  if (prefs.cardThemeOverride === 'paper') {
    return PAPER_PALETTE;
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
  parsed: Partial<UiPreferences> & { cardThemeOverride?: string }
): UiPreferences {
  // Normalize removed 'obsidian' override back to 'auto'.
  const normalizedTheme: CardThemeMode =
    parsed.cardThemeOverride === 'paper' ? 'paper' : 'auto';
  const validPreset =
    parsed.backgroundPreset === 'custom' ||
    BACKGROUND_PRESETS.some((p) => p.id === parsed.backgroundPreset);
  return {
    ...DEFAULT_PREFS,
    ...parsed,
    backgroundPreset: validPreset
      ? (parsed.backgroundPreset as BackgroundPresetId)
      : DEFAULT_PREFS.backgroundPreset,
    cardThemeOverride: normalizedTheme,
  };
}

export function loadUiPrefs(): UiPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) return normalizePrefs(JSON.parse(raw));
    const legacyRaw = localStorage.getItem(LEGACY_PREFS_KEY);
    if (!legacyRaw) return DEFAULT_PREFS;
    // One-time migration from v1: keep background/effect choices, but reset the
    // card theme to Auto-Adapt so Auto mode is on by default for existing sessions.
    const migrated: UiPreferences = {
      ...normalizePrefs(JSON.parse(legacyRaw)),
      autoAdaptCardTheme: true,
      cardThemeOverride: 'auto',
    };
    saveUiPrefs(migrated);
    try {
      localStorage.removeItem(LEGACY_PREFS_KEY);
    } catch {
      // ignore storage access errors
    }
    return migrated;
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
