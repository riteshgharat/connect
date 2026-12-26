import { BACKGROUND_PRESETS, type UiPreferences } from '../lib/prefs';
import type { CustomBackground } from '../db/database';

interface FixedBackdropProps {
  prefs: UiPreferences;
  customBg?: CustomBackground;
  dimmed?: boolean;
}

export function resolveBackdropMeta(prefs: UiPreferences, customBg?: CustomBackground) {
  if (prefs.backgroundPreset === 'custom' && customBg) {
    return { src: customBg.dataUrl, isDark: customBg.isDark };
  }
  const preset = BACKGROUND_PRESETS.find((p) => p.id === prefs.backgroundPreset) ?? BACKGROUND_PRESETS[0];
  return { src: preset.src, isDark: preset.isDark };
}

export function FixedBackdrop({ prefs, customBg, dimmed = false }: FixedBackdropProps) {
  const { src } = resolveBackdropMeta(prefs, customBg);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 w-screen h-[100dvh] pointer-events-none select-none overflow-hidden z-0"
    >
      {src ? (
        <img
          src={src}
          alt=""
          decoding="async"
          draggable={false}
          className="w-full h-full object-cover object-center"
          style={{ transform: 'translateZ(0)' }}
        />
      ) : null}
      {dimmed && <div className="absolute inset-0 bg-black/25" />}
    </div>
  );
}
