import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Download, ImagePlus, Upload, X } from 'lucide-react';
import { db, type CustomBackground, type UserProfile } from '../db/database';
import {
  BACKGROUND_PRESETS,
  resolveCardPalette,
  type CardThemeMode,
  type UiPreferences,
} from '../lib/prefs';
import { normalizeSocialInput, parseBackupJson, sanitizeExternalUrl } from '../lib/validation';
import { useTagChips } from '../lib/useTagChips';

const MAX_PROFILE_INTERESTS = 10;

interface CustomizeDrawerProps {
  open: boolean;
  initialSection?: 'style' | 'profile';
  profile: UserProfile;
  prefs: UiPreferences;
  customBackgrounds: CustomBackground[];
  onClose: () => void;
  onUpdatePrefs: (next: UiPreferences) => void;
}

function measureImageIsDark(dataUrl: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 24;
      c.height = 24;
      const ctx = c.getContext('2d');
      if (!ctx) return resolve(false);
      ctx.drawImage(img, 0, 0, 24, 24);
      const data = ctx.getImageData(0, 0, 24, 24).data;
      let lum = 0;
      for (let i = 0; i < data.length; i += 4) {
        lum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      }
      resolve(lum / (data.length / 4) < 128);
    };
    img.onerror = () => resolve(false);
    img.src = dataUrl;
  });
}

export function CustomizeDrawer({
  open,
  initialSection = 'style',
  profile,
  prefs,
  customBackgrounds,
  onClose,
  onUpdatePrefs,
}: CustomizeDrawerProps) {
  const section = initialSection;
  const [name, setName] = useState(profile.name);
  const [headline, setHeadline] = useState(profile.headline);
  const [portfolioUrl, setPortfolioUrl] = useState(profile.portfolioUrl);
  const {
    tags: interests,
    draft: interestDraft,
    setDraft: setInterestDraft,
    addFromText: addInterestsFromText,
    handleChange: handleInterestChange,
    handleKeyDown: handleInterestKeyDown,
    removeAt: removeInterest,
    flush: flushInterests,
    reset: resetInterests,
  } = useTagChips(profile.interests, MAX_PROFILE_INTERESTS);
  const skillsInputRef = useRef<HTMLInputElement | null>(null);
  const [github, setGithub] = useState(profile.socials.github || '');
  const [xHandle, setXHandle] = useState(profile.socials.x || '');
  const [linkedin, setLinkedin] = useState(profile.socials.linkedin || '');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  // Snapshot which background is active each time the drawer opens. The strip is
  // sorted selected-first on open, then frozen for that session so tiles never
  // shift out from under the pointer (or off-screen) when a preset is tapped.
  const [orderSnapshot, setOrderSnapshot] = useState<{
    preset: UiPreferences['backgroundPreset'];
    customId?: string;
  }>({ preset: prefs.backgroundPreset, customId: prefs.customBackgroundId });

  useLayoutEffect(() => {
    if (!open) return;
    setOrderSnapshot({ preset: prefs.backgroundPreset, customId: prefs.customBackgroundId });
    if (stripRef.current) stripRef.current.scrollLeft = 0;
    // Only re-sort/re-scroll on open; live prefs changes must not reorder mid-tap.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setName(profile.name);
    setHeadline(profile.headline);
    setPortfolioUrl(profile.portfolioUrl);
    resetInterests(profile.interests);
    setGithub(profile.socials.github || '');
    setXHandle(profile.socials.x || '');
    setLinkedin(profile.socials.linkedin || '');
  }, [open, profile]);

  useEffect(() => {
    if (open) setSavedMsg(null);
  }, [open]);

  if (!open) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const gh = normalizeSocialInput('github', github);
    const x = normalizeSocialInput('x', xHandle);
    const li = normalizeSocialInput('linkedin', linkedin);
    const firstError = gh.error || x.error || li.error;
    if (firstError) {
      setSavedMsg(firstError);
      return;
    }

    const cleanInterests = flushInterests();

    await db.profile.put({
      ...profile,
      id: 'me',
      name: name.trim() || 'Your Name',
      headline: headline.trim(),
      portfolioUrl: sanitizeExternalUrl(portfolioUrl) || '',
      interests: cleanInterests,
      socials: {
        ...profile.socials,
        github: gh.value || undefined,
        x: x.value || undefined,
        linkedin: li.value || undefined,
      },
      updatedAt: Date.now(),
    });
    onClose();
  };

  const handleUploadBg = async (file: File) => {
    const reader = new FileReader();
    reader.onerror = () => {
      setSavedMsg('Could not read that image file.');
    };
    reader.onload = async () => {
      try {
        const rawUrl = String(reader.result || '');
        if (!rawUrl) {
          setSavedMsg('Image file was empty.');
          return;
        }
        // Convert uploaded image to crisp capped WebP for fast IndexedDB & PWA load
        const webpUrl = await new Promise<string>((resolve) => {
          const img = new Image();
          img.onload = () => {
            const maxDim = 1600;
            const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
            const c = document.createElement('canvas');
            c.width = Math.round(img.width * scale);
            c.height = Math.round(img.height * scale);
            const ctx = c.getContext('2d');
            if (!ctx) return resolve(rawUrl);
            ctx.drawImage(img, 0, 0, c.width, c.height);
            resolve(c.toDataURL('image/webp', 0.86));
          };
          img.onerror = () => resolve(rawUrl);
          img.src = rawUrl;
        });
        const isDark = await measureImageIsDark(webpUrl);
        const id = `bg-${Date.now()}`;
        await db.customBackgrounds.put({
          id,
          name: file.name.slice(0, 24),
          dataUrl: webpUrl,
          isDark,
          createdAt: Date.now(),
        });
        onUpdatePrefs({ ...prefs, backgroundPreset: 'custom', customBackgroundId: id });
      } catch {
        setSavedMsg('Failed to save background (storage may be full).');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleExportJson = async () => {
    const dump = {
      exportedAt: new Date().toISOString(),
      profile: await db.profile.toArray(),
      events: await db.events.toArray(),
      connections: await db.connections.toArray(),
    };
    const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `connect-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (file: File) => {
    try {
      const sanitized = parseBackupJson(await file.text());
      if (!sanitized || (!sanitized.profile && !sanitized.events && !sanitized.connections)) {
        setSavedMsg('Invalid backup JSON');
        return;
      }
      if (sanitized.profile) await db.profile.put(sanitized.profile);
      if (sanitized.events?.length) await db.events.bulkPut(sanitized.events);
      if (sanitized.connections?.length) await db.connections.bulkPut(sanitized.connections);
      setSavedMsg('Backup restored!');
      setTimeout(() => setSavedMsg(null), 2200);
    } catch {
      setSavedMsg('Invalid backup JSON');
    }
  };

  const orderedPresets = [...BACKGROUND_PRESETS].sort(
    (a, b) =>
      Number(b.id === orderSnapshot.preset) - Number(a.id === orderSnapshot.preset)
  );
  const orderedCustoms = [...customBackgrounds].sort(
    (a, b) =>
      Number(orderSnapshot.preset === 'custom' && b.id === orderSnapshot.customId) -
      Number(orderSnapshot.preset === 'custom' && a.id === orderSnapshot.customId)
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center animate-ft-backdrop"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: 'var(--ft-sheet-bg)',
          color: 'var(--ft-fg)',
          borderColor: 'var(--ft-line)',
        }}
        className="liquid-sheet w-full max-w-md rounded-t-3xl sm:rounded-3xl border shadow-2xl p-5 space-y-4 max-h-[88dvh] overflow-y-auto animate-ft-sheet-up"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl leading-none">
            {section === 'style' ? 'Design' : 'Edit Your Info'}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-full hover:bg-black/5">
            <X className="w-5 h-5" />
          </button>
        </div>

        {section === 'style' ? (
          <div className="space-y-4">
            <div>
              <p
                style={{ color: 'var(--ft-fg-muted)' }}
                className="font-mono-tech text-[11px] uppercase tracking-wider mb-2"
              >
                Fixed Background Texture
              </p>
              <div ref={stripRef} className="flex gap-2 overflow-x-auto pb-1">
                {orderedPresets.map((bg) => {
                  const active = prefs.backgroundPreset === bg.id;
                  return (
                    <button
                      key={bg.id}
                      type="button"
                      onClick={() => onUpdatePrefs({ ...prefs, backgroundPreset: bg.id })}
                      style={{ borderColor: active ? 'var(--ft-accent)' : 'var(--ft-line)' }}
                      className="w-20 shrink-0 rounded-xl overflow-hidden border-2 text-left transition"
                    >
                      <div className="h-14 w-full" style={{ backgroundColor: 'var(--ft-bg)' }}>
                        {bg.src && (
                          <img src={bg.src} alt={bg.label} className="w-full h-full object-cover" />
                        )}
                      </div>
                      <div
                        style={{
                          backgroundColor: 'var(--ft-surface-raised)',
                          color: 'var(--ft-fg)',
                        }}
                        className="px-1.5 py-1 text-[10px] font-mono-tech truncate"
                      >
                        {bg.label}
                      </div>
                    </button>
                  );
                })}

                {orderedCustoms.map((cb) => {
                  const active = prefs.backgroundPreset === 'custom' && prefs.customBackgroundId === cb.id;
                  return (
                    <button
                      key={cb.id}
                      type="button"
                      onClick={() =>
                        onUpdatePrefs({ ...prefs, backgroundPreset: 'custom', customBackgroundId: cb.id })
                      }
                      style={{ borderColor: active ? 'var(--ft-accent)' : 'var(--ft-line)' }}
                      className="w-20 shrink-0 rounded-xl overflow-hidden border-2 text-left"
                    >
                      <img src={cb.dataUrl} alt={cb.name} className="h-14 w-full object-cover" />
                      <div
                        style={{
                          backgroundColor: 'var(--ft-surface-raised)',
                          color: 'var(--ft-fg)',
                        }}
                        className="px-1.5 py-1 text-[10px] font-mono-tech truncate"
                      >
                        {cb.name}
                      </div>
                    </button>
                  );
                })}

                <label
                  style={{ borderColor: 'var(--ft-line)', color: 'var(--ft-fg-muted)' }}
                  className="w-20 shrink-0 h-[76px] rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-1 text-[10px] font-mono-tech cursor-pointer hover:brightness-95"
                >
                  <ImagePlus className="w-4 h-4" style={{ color: 'var(--ft-accent)' }} />
                  Upload
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadBg(f);
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="space-y-1.5">
              <p
                style={{ color: 'var(--ft-fg-muted)' }}
                className="font-mono-tech text-[11px] uppercase tracking-wider"
              >
                App Theme
              </p>
              <div className="grid grid-cols-2 gap-1.5 font-mono-tech text-xs">
                {(['auto', 'paper'] as CardThemeMode[]).map((mode) => {
                  const active = prefs.cardThemeOverride === mode;
                  const activeCustom = customBackgrounds.find((b) => b.id === prefs.customBackgroundId);
                  const autoSwatch = resolveCardPalette(
                    { ...prefs, cardThemeOverride: 'auto' },
                    activeCustom?.isDark
                  ).cardAccent;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() =>
                        onUpdatePrefs({
                          ...prefs,
                          autoAdaptCardTheme: mode === 'auto',
                          cardThemeOverride: mode,
                        })
                      }
                      style={
                        active
                          ? {
                              backgroundColor: mode === 'auto' ? autoSwatch : 'var(--ft-accent)',
                              borderColor: mode === 'auto' ? autoSwatch : 'var(--ft-accent)',
                              color: mode === 'auto' ? 'var(--ft-bg)' : 'var(--ft-bg)',
                            }
                          : {
                              backgroundColor: 'var(--ft-surface-raised)',
                              color: 'var(--ft-fg)',
                              borderColor: 'var(--ft-line)',
                            }
                      }
                      className="h-9 rounded-xl border inline-flex items-center justify-center gap-2 transition hover:brightness-95"
                    >
                      {mode === 'auto' ? 'Auto' : 'Default'}
                    </button>
                  );
                })}
              </div>
            </div>

            <label
              style={{
                backgroundColor: 'var(--ft-surface-raised)',
                borderColor: 'var(--ft-line)',
                color: 'var(--ft-fg)',
              }}
              className="flex items-center justify-between p-3 rounded-xl border text-sm"
            >
              <span>3D Motion Tilt (Phone &amp; Pointer)</span>
              <input
                type="checkbox"
                checked={prefs.enableCardTilt}
                onChange={(e) => onUpdatePrefs({ ...prefs, enableCardTilt: e.target.checked })}
                className="w-4 h-4 accent-[var(--ft-accent)]"
              />
            </label>

            <label
              style={{
                backgroundColor: 'var(--ft-surface-raised)',
                borderColor: 'var(--ft-line)',
                color: 'var(--ft-fg)',
              }}
              className="flex items-center justify-between p-3 rounded-xl border text-sm"
            >
              <span>Lanyard Strap on ID Card</span>
              <input
                type="checkbox"
                checked={prefs.showLanyardStrap}
                onChange={(e) => onUpdatePrefs({ ...prefs, showLanyardStrap: e.target.checked })}
                className="w-4 h-4 accent-[var(--ft-accent)]"
              />
            </label>

            <label
              style={{
                backgroundColor: 'var(--ft-surface-raised)',
                borderColor: 'var(--ft-line)',
                color: 'var(--ft-fg)',
              }}
              className="flex items-center justify-between p-3 rounded-xl border text-sm"
            >
              <span>Liquid Glass (Crystal Lens)</span>
              <input
                type="checkbox"
                checked={prefs.enableGlassmorphism}
                onChange={(e) =>
                  onUpdatePrefs({ ...prefs, enableGlassmorphism: e.target.checked })
                }
                className="w-4 h-4 accent-[var(--ft-accent)]"
              />
            </label>
          </div>
        ) : (
          <form onSubmit={handleSaveProfile} className="space-y-2.5">
            <div>
              <label
                htmlFor="profile-name"
                style={{ color: 'var(--ft-fg-muted)' }}
                className="block font-mono-tech text-[10px] uppercase tracking-wider mb-1"
              >
                Name
              </label>
              <input
                id="profile-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your Name"
                style={{
                  backgroundColor: 'var(--ft-surface-raised)',
                  borderColor: 'var(--ft-line)',
                  color: 'var(--ft-fg)',
                }}
                className="w-full h-10 px-3 rounded-xl border text-sm outline-none placeholder:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor="profile-headline"
                style={{ color: 'var(--ft-fg-muted)' }}
                className="block font-mono-tech text-[10px] uppercase tracking-wider mb-1"
              >
                Role / Headline
              </label>
              <input
                id="profile-headline"
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="What you build / role"
                style={{
                  backgroundColor: 'var(--ft-surface-raised)',
                  borderColor: 'var(--ft-line)',
                  color: 'var(--ft-fg)',
                }}
                className="w-full h-10 px-3 rounded-xl border text-sm outline-none placeholder:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor="profile-portfolio"
                style={{ color: 'var(--ft-fg-muted)' }}
                className="block font-mono-tech text-[10px] uppercase tracking-wider mb-1"
              >
                Website / Portfolio URL
              </label>
              <input
                id="profile-portfolio"
                type="text"
                value={portfolioUrl}
                onChange={(e) => setPortfolioUrl(e.target.value)}
                placeholder="https://your-site.com"
                style={{
                  backgroundColor: 'var(--ft-surface-raised)',
                  borderColor: 'var(--ft-line)',
                  color: 'var(--ft-fg)',
                }}
                className="w-full h-10 px-3 rounded-xl border text-sm outline-none placeholder:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor="profile-skills"
                style={{ color: 'var(--ft-fg-muted)' }}
                className="block font-mono-tech text-[10px] uppercase tracking-wider mb-1"
              >
                Skills / Interests
              </label>
              <div
                onClick={() => skillsInputRef.current?.focus()}
                style={{
                  backgroundColor: 'var(--ft-surface-raised)',
                  borderColor: 'var(--ft-line)',
                }}
                className="min-h-[40px] px-2 py-1 rounded-xl border focus-within:border-[var(--ft-accent)] focus-within:ring-2 focus-within:ring-[var(--ft-accent-soft)] flex flex-wrap items-center gap-1.5 transition cursor-text"
              >
                {interests.map((interest, idx) => (
                  <span
                    key={`${interest}-${idx}`}
                    style={{
                      backgroundColor: 'var(--ft-accent-soft)',
                      borderColor: 'var(--ft-line)',
                      color: 'var(--ft-accent)',
                    }}
                    className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-lg border font-mono-tech text-[11px] font-medium"
                  >
                    {interest}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeInterest(idx);
                      }}
                      aria-label={`Remove ${interest}`}
                      className="p-0.5 rounded hover:opacity-70 transition"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                ))}
                <input
                  ref={skillsInputRef}
                  id="profile-skills"
                  type="text"
                  value={interestDraft}
                  disabled={interests.length >= MAX_PROFILE_INTERESTS}
                  onChange={(e) => handleInterestChange(e.target.value)}
                  onKeyDown={handleInterestKeyDown}
                  onBlur={() => {
                    if (interestDraft.trim()) {
                      addInterestsFromText(interestDraft);
                      setInterestDraft('');
                    }
                  }}
                  placeholder={
                    interests.length === 0
                      ? 'AI, Rust, ESP32 (comma separated)'
                      : interests.length >= MAX_PROFILE_INTERESTS
                        ? `Max ${MAX_PROFILE_INTERESTS} tags`
                        : 'Add tag...'
                  }
                  style={{ color: 'var(--ft-fg)' }}
                  className="flex-1 min-w-[96px] h-7 px-1 bg-transparent placeholder:opacity-60 text-sm outline-none disabled:opacity-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label
                  htmlFor="profile-github"
                  style={{ color: 'var(--ft-fg-muted)' }}
                  className="block font-mono-tech text-[10px] uppercase tracking-wider mb-1"
                >
                  GitHub
                </label>
                <input
                  id="profile-github"
                  type="text"
                  value={github}
                  onChange={(e) => setGithub(e.target.value)}
                  placeholder="username"
                  style={{
                    backgroundColor: 'var(--ft-surface-raised)',
                    borderColor: 'var(--ft-line)',
                    color: 'var(--ft-fg)',
                  }}
                  className="w-full h-9 px-2.5 rounded-lg border text-xs outline-none placeholder:opacity-60"
                />
              </div>
              <div>
                <label
                  htmlFor="profile-x"
                  style={{ color: 'var(--ft-fg-muted)' }}
                  className="block font-mono-tech text-[10px] uppercase tracking-wider mb-1"
                >
                  X (Twitter)
                </label>
                <input
                  id="profile-x"
                  type="text"
                  value={xHandle}
                  onChange={(e) => setXHandle(e.target.value)}
                  placeholder="handle"
                  style={{
                    backgroundColor: 'var(--ft-surface-raised)',
                    borderColor: 'var(--ft-line)',
                    color: 'var(--ft-fg)',
                  }}
                  className="w-full h-9 px-2.5 rounded-lg border text-xs outline-none placeholder:opacity-60"
                />
              </div>
              <div>
                <label
                  htmlFor="profile-linkedin"
                  style={{ color: 'var(--ft-fg-muted)' }}
                  className="block font-mono-tech text-[10px] uppercase tracking-wider mb-1"
                >
                  LinkedIn
                </label>
                <input
                  id="profile-linkedin"
                  type="text"
                  value={linkedin}
                  onChange={(e) => setLinkedin(e.target.value)}
                  placeholder="username"
                  style={{
                    backgroundColor: 'var(--ft-surface-raised)',
                    borderColor: 'var(--ft-line)',
                    color: 'var(--ft-fg)',
                  }}
                  className="w-full h-9 px-2.5 rounded-lg border text-xs outline-none placeholder:opacity-60"
                />
              </div>
            </div>

            <button
              type="submit"
              style={{ backgroundColor: 'var(--ft-accent)', color: 'var(--ft-bg)' }}
              className="w-full h-10 rounded-xl text-sm font-medium hover:brightness-95 transition"
            >
              Save Profile Locally
            </button>

            <div
              style={{ borderColor: 'var(--ft-line)' }}
              className="grid grid-cols-2 gap-2 pt-2 border-t"
            >
              <button
                type="button"
                onClick={handleExportJson}
                style={{
                  backgroundColor: 'var(--ft-surface-raised)',
                  borderColor: 'var(--ft-line)',
                  color: 'var(--ft-fg)',
                }}
                className="h-9 rounded-xl border text-xs font-mono-tech flex items-center justify-center gap-1 hover:brightness-95 transition"
              >
                <Download className="w-3.5 h-3.5" /> Export JSON
              </button>
              <label
                style={{
                  backgroundColor: 'var(--ft-surface-raised)',
                  borderColor: 'var(--ft-line)',
                  color: 'var(--ft-fg)',
                }}
                className="h-9 rounded-xl border text-xs font-mono-tech flex items-center justify-center gap-1 cursor-pointer hover:brightness-95 transition"
              >
                <Upload className="w-3.5 h-3.5" /> Restore JSON
                <input
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImportJson(f);
                  }}
                />
              </label>
            </div>
            {savedMsg && (
              <p style={{ color: 'var(--ft-success)' }} className="text-center text-xs font-mono-tech">
                {savedMsg}
              </p>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
