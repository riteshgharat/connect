import { BACKGROUND_PRESETS, type UiPreferences } from '../lib/prefs';
import type { CustomBackground } from '../db/database';

interface FixedBackdropProps {
  prefs: UiPreferences;
  customBg?: CustomBackground;
  dimmed?: boolean;
}

export function resolveBackdropMeta(prefs: UiPreferences, customBg?: CustomBackground) {
  if (prefs.backgroundPreset === 'custom' && customBg) {
    return { src: customBg.dataUrl, isDark: customBg.isDark, isVector: false };
  }
  const preset = BACKGROUND_PRESETS.find((p) => p.id === prefs.backgroundPreset) ?? BACKGROUND_PRESETS[0];
  return { src: preset.src, isDark: preset.isDark, isVector: preset.id === 'paper-dots' };
}

export function FixedBackdrop({ prefs, customBg, dimmed = false }: FixedBackdropProps) {
  const { src, isVector } = resolveBackdropMeta(prefs, customBg);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 w-screen h-[100dvh] pointer-events-none select-none overflow-hidden z-0"
    >
      {isVector ? (
        <svg className="w-full h-full bg-[#F7F4EE]" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="ft-dot-grid" width="22" height="22" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1.15" fill="#1D4ED8" fillOpacity="0.22" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#ft-dot-grid)" />
        </svg>
      ) : src ? (
        <img
          src={src}
          alt=""
          className="w-full h-full object-cover object-center"
          style={{ transform: 'translateZ(0)' }}
        />
      ) : null}
      {dimmed && <div className="absolute inset-0 bg-black/25 backdrop-blur-[1px]" />}
    </div>
  );
}
