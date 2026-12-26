import { useEffect, useState } from 'react';
import { Download, ImagePlus, Upload, X } from 'lucide-react';
import { db, type CustomBackground, type UserProfile } from '../db/database';
import {
  BACKGROUND_PRESETS,
  type CardThemeMode,
  type NavbarLetterEffect,
  type UiPreferences,
} from '../lib/prefs';
import { parseBackupJson, sanitizeExternalUrl } from '../lib/validation';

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
  const [interestsStr, setInterestsStr] = useState(profile.interests.join(', '));
  const [github, setGithub] = useState(profile.socials.github || '');
  const [xHandle, setXHandle] = useState(profile.socials.x || '');
  const [linkedin, setLinkedin] = useState(profile.socials.linkedin || '');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(profile.name);
    setHeadline(profile.headline);
    setPortfolioUrl(profile.portfolioUrl);
    setInterestsStr(profile.interests.join(', '));
    setGithub(profile.socials.github || '');
    setXHandle(profile.socials.x || '');
    setLinkedin(profile.socials.linkedin || '');
    setSavedMsg(null);
  }, [open, profile]);

  if (!open) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanInterests = interestsStr
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 10);

    await db.profile.put({
      ...profile,
      id: 'me',
      name: name.trim() || 'Your Name',
      headline: headline.trim(),
      portfolioUrl: sanitizeExternalUrl(portfolioUrl) || '',
      interests: cleanInterests,
      socials: {
        ...profile.socials,
        github: github.trim() || undefined,
        x: xHandle.trim() || undefined,
        linkedin: linkedin.trim() || undefined,
      },
      updatedAt: Date.now(),
    });
    setSavedMsg('Profile saved to IndexedDB!');
    setTimeout(() => setSavedMsg(null), 2000);
  };

  const handleUploadBg = async (file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      const rawUrl = String(reader.result || '');
      if (!rawUrl) return;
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

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: 'var(--ft-surface)',
          color: 'var(--ft-fg)',
          borderColor: 'var(--ft-line)',
        }}
        className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border shadow-2xl p-5 space-y-4 max-h-[88dvh] overflow-y-auto"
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
              <p className="font-mono-tech text-[11px] uppercase tracking-wider text-[#57534E] mb-2">
                Fixed Background Texture
              </p>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {BACKGROUND_PRESETS.map((bg) => {
                  const active = prefs.backgroundPreset === bg.id;
                  return (
                    <button
                      key={bg.id}
                      type="button"
                      onClick={() => onUpdatePrefs({ ...prefs, backgroundPreset: bg.id })}
                      className={`w-20 shrink-0 rounded-xl overflow-hidden border-2 text-left transition ${
                        active ? 'border-[#1D4ED8]' : 'border-black/10'
                      }`}
                    >
                      <div className="h-14 w-full bg-[#F7F4EE]">
                        {bg.src ? (
                          <img src={bg.src} alt={bg.label} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full bg-[radial-gradient(#1D4ED8_1px,transparent_1px)] [background-size:8px_8px]" />
                        )}
                      </div>
                      <div className="px-1.5 py-1 bg-white text-[#141413] text-[10px] font-mono-tech truncate">{bg.label}</div>
                    </button>
                  );
                })}

                {customBackgrounds.map((cb) => {
                  const active = prefs.backgroundPreset === 'custom' && prefs.customBackgroundId === cb.id;
                  return (
                    <button
                      key={cb.id}
                      type="button"
                      onClick={() =>
                        onUpdatePrefs({ ...prefs, backgroundPreset: 'custom', customBackgroundId: cb.id })
                      }
                      className={`w-20 shrink-0 rounded-xl overflow-hidden border-2 text-left ${
                        active ? 'border-[#1D4ED8]' : 'border-black/10'
                      }`}
                    >
                      <img src={cb.dataUrl} alt={cb.name} className="h-14 w-full object-cover" />
                      <div className="px-1.5 py-1 bg-white text-[#141413] text-[10px] font-mono-tech truncate">{cb.name}</div>
                    </button>
                  );
                })}

                <label className="w-20 shrink-0 h-[76px] rounded-xl border-2 border-dashed border-black/20 flex flex-col items-center justify-center gap-1 text-[10px] font-mono-tech text-[#57534E] cursor-pointer hover:bg-white/60">
                  <ImagePlus className="w-4 h-4 text-[#1D4ED8]" />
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
              <p className="font-mono-tech text-[11px] uppercase tracking-wider text-[#57534E]">
                Ticket Card Theme
              </p>
              <div className="grid grid-cols-3 gap-1.5 font-mono-tech text-xs">
                {(['auto', 'paper', 'obsidian'] as CardThemeMode[]).map((mode) => (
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
                    className={`h-9 rounded-xl border capitalize ${
                      prefs.cardThemeOverride === mode
                        ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                        : 'bg-white text-[#141413] border-black/10'
                    }`}
                  >
                    {mode === 'auto' ? 'Auto-Adapt' : mode}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="font-mono-tech text-[11px] uppercase tracking-wider text-[#57534E]">
                Navbar Letter Effect
              </p>
              <div className="grid grid-cols-3 gap-1.5 font-mono-tech text-xs">
                {(['kinetic', 'scramble', 'minimal'] as NavbarLetterEffect[]).map((fx) => (
                  <button
                    key={fx}
                    type="button"
                    onClick={() => onUpdatePrefs({ ...prefs, navbarLetterEffect: fx })}
                    className={`h-9 rounded-xl border capitalize ${
                      prefs.navbarLetterEffect === fx
                        ? 'bg-[#141413] text-white border-[#141413]'
                        : 'bg-white text-[#141413] border-black/10'
                    }`}
                  >
                    {fx}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between p-3 rounded-xl bg-white/90 text-[#141413] border border-black/10 text-sm">
              <span>3D Motion Tilt (Phone &amp; Pointer)</span>
              <input
                type="checkbox"
                checked={prefs.enableCardTilt}
                onChange={(e) => onUpdatePrefs({ ...prefs, enableCardTilt: e.target.checked })}
                className="w-4 h-4 accent-[#1D4ED8]"
              />
            </label>

            <label className="flex items-center justify-between p-3 rounded-xl bg-white/90 text-[#141413] border border-black/10 text-sm">
              <span>Lanyard Strap on ID Card</span>
              <input
                type="checkbox"
                checked={prefs.showLanyardStrap}
                onChange={(e) => onUpdatePrefs({ ...prefs, showLanyardStrap: e.target.checked })}
                className="w-4 h-4 accent-[#1D4ED8]"
              />
            </label>
          </div>
        ) : (
          <form onSubmit={handleSaveProfile} className="space-y-2.5 text-[#141413]">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your Name"
              className="w-full h-10 px-3 rounded-xl bg-white border border-black/15 text-sm"
            />
            <input
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="What you build / role"
              className="w-full h-10 px-3 rounded-xl bg-white border border-black/15 text-sm"
            />
            <input
              type="text"
              value={portfolioUrl}
              onChange={(e) => setPortfolioUrl(e.target.value)}
              placeholder="https://your-site.com"
              className="w-full h-10 px-3 rounded-xl bg-white border border-black/15 text-sm"
            />
            <input
              type="text"
              value={interestsStr}
              onChange={(e) => setInterestsStr(e.target.value)}
              placeholder="Skills / Interests (comma separated: AI, Rust, ESP32)"
              className="w-full h-10 px-3 rounded-xl bg-white border border-black/15 text-sm"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={github}
                onChange={(e) => setGithub(e.target.value)}
                placeholder="GitHub user"
                className="h-9 px-2.5 rounded-lg bg-white border border-black/15 text-xs"
              />
              <input
                type="text"
                value={xHandle}
                onChange={(e) => setXHandle(e.target.value)}
                placeholder="X handle"
                className="h-9 px-2.5 rounded-lg bg-white border border-black/15 text-xs"
              />
              <input
                type="text"
                value={linkedin}
                onChange={(e) => setLinkedin(e.target.value)}
                placeholder="LinkedIn slug"
                className="h-9 px-2.5 rounded-lg bg-white border border-black/15 text-xs"
              />
            </div>

            <button
              type="submit"
              className="w-full h-10 rounded-xl bg-[#1D4ED8] text-white text-sm font-medium"
            >
              Save Profile Locally
            </button>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-black/10">
              <button
                type="button"
                onClick={handleExportJson}
                className="h-9 rounded-xl bg-white border border-black/15 text-xs font-mono-tech flex items-center justify-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> Export JSON
              </button>
              <label className="h-9 rounded-xl bg-white border border-black/15 text-xs font-mono-tech flex items-center justify-center gap-1 cursor-pointer">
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
            {savedMsg && <p className="text-center text-xs font-mono-tech text-emerald-700">{savedMsg}</p>}
          </form>
        )}
      </div>
    </div>
  );
}
