import { useState } from 'react';
import {
  AlertCircle,
  AtSign,
  CheckCircle2,
  Github,
  Globe,
  Linkedin,
  X,
} from 'lucide-react';
import { db, type UserProfile } from '../db/database';
import { saveTempProfile } from '../lib/tempProfile';
import { normalizeSocialInput, sanitizeExternalUrl } from '../lib/validation';
import { useTagChips } from '../lib/useTagChips';
import { TicketButton } from './ui/TicketButton';

interface OnboardingTicketCardProps {
  /** When true (receiver opened a #drop= invite), store profile temporarily in localStorage until mutual scan commits it to IndexedDB. */
  temporary?: boolean;
  onComplete: (createdProfile?: UserProfile) => void;
}

const MAX_TAGS = 10;

export function OnboardingTicketCard({ temporary = false, onComplete }: OnboardingTicketCardProps) {
  const [name, setName] = useState('');
  const [headline, setHeadline] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const {
    tags,
    draft: tagDraft,
    setDraft: setTagDraft,
    addFromText: addTagsFromText,
    handleChange: handleTagChange,
    handleKeyDown: handleTagKeyDown,
    removeAt: removeTag,
    flush: flushTags,
  } = useTagChips([], MAX_TAGS);
  const [github, setGithub] = useState('');
  const [xHandle, setXHandle] = useState('');
  const [linkedin, setLinkedin] = useState('');
  const [socialErrors, setSocialErrors] = useState<{
    github?: string;
    x?: string;
    linkedin?: string;
  }>({});
  const [formAlert, setFormAlert] = useState<string | null>(null);

  const validateSocials = () => {
    const gh = normalizeSocialInput('github', github);
    const x = normalizeSocialInput('x', xHandle);
    const li = normalizeSocialInput('linkedin', linkedin);

    const nextErrors: { github?: string; x?: string; linkedin?: string } = {};
    if (!gh.valid) nextErrors.github = gh.error;
    if (!x.valid) nextErrors.x = x.error;
    if (!li.valid) nextErrors.linkedin = li.error;

    return { gh, x, li, nextErrors };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const { gh, x, li, nextErrors } = validateSocials();
    setSocialErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      setFormAlert('Invalid socials  enter a valid username or URL.');
      return;
    }

    setFormAlert(null);

    const finalTags = flushTags();

    const newProfile: UserProfile = {
      id: 'me',
      name: name.trim(),
      headline: headline.trim(),
      bio: '',
      portfolioUrl: sanitizeExternalUrl(portfolioUrl) || '',
      socials: {
        github: gh.value,
        x: x.value,
        linkedin: li.value,
      },
      interests: finalTags,
      updatedAt: Date.now(),
    };

    if (temporary) {
      saveTempProfile(newProfile);
    } else {
      await db.profile.put(newProfile);
    }
    onComplete(newProfile);
  };

  const clearFieldError = (field: 'github' | 'x' | 'linkedin') => {
    setSocialErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    setFormAlert(null);
  };

  const ghValidPreview = github.trim() ? normalizeSocialInput('github', github).valid : false;
  const xValidPreview = xHandle.trim() ? normalizeSocialInput('x', xHandle).valid : false;
  const liValidPreview = linkedin.trim() ? normalizeSocialInput('linkedin', linkedin).valid : false;

  const inputBase =
    'w-full h-10 px-3 rounded-xl placeholder:opacity-60 border text-sm outline-none focus:border-[var(--ft-accent)] focus:ring-2 focus:ring-[var(--ft-accent-soft)] transition';
  const inputStyle: React.CSSProperties = {
    backgroundColor: 'var(--ft-surface-raised)',
    color: 'var(--ft-fg)',
    borderColor: 'var(--ft-line)',
  };

  const socialInputBase =
    'w-full h-9 pl-7 rounded-xl placeholder:opacity-60 border text-xs outline-none focus:border-[var(--ft-accent)] focus:ring-2 focus:ring-[var(--ft-accent-soft)] transition';

  return (
    <div className="w-full max-w-[368px] mx-auto px-3 pt-3 pb-8">
      <form
        onSubmit={handleSubmit}
        noValidate
        style={{
          backgroundColor: 'color-mix(in srgb, var(--ft-surface) 86%, transparent)',
          borderColor: 'var(--ft-line)',
          color: 'var(--ft-fg)',
        }}
        className="relative rounded-3xl border backdrop-blur-xl backdrop-saturate-150 shadow-[0_20px_44px_rgba(20,20,19,0.12)] px-5 py-4 space-y-3 overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(135deg, color-mix(in srgb, var(--ft-surface-raised) 55%, transparent) 0%, transparent 50%, var(--ft-accent-soft) 100%)',
          }}
        />

        {/* Lanyard slot header */}
        <div className="relative z-10 flex items-center justify-center">
          <div
            style={{
              backgroundColor: 'var(--ft-bg)',
              borderColor: 'var(--ft-line)',
            }}
            className="w-14 h-2.5 rounded-full border shadow-[inset_0_2px_4px_rgba(0,0,0,0.18)]"
          />
        </div>

        <h1 className="relative z-10 text-center font-display text-3xl leading-tight">
          Create Your Profile
        </h1>

        <div className="relative z-10 space-y-2">
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your Name *"
            style={inputStyle}
            className={inputBase}
          />
          <textarea
            rows={1}
            required
            value={headline}
            onChange={(e) => {
              setHeadline(e.target.value);
              e.currentTarget.style.height = 'auto';
              e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`;
            }}
            placeholder="What do you build / do? *"
            style={inputStyle}
            className="w-full min-h-[40px] py-2.5 px-3 rounded-xl placeholder:opacity-60 border text-sm leading-5 outline-none focus:border-[var(--ft-accent)] focus:ring-2 focus:ring-[var(--ft-accent-soft)] transition resize-none overflow-hidden block"
          />
          <div className="relative">
            <Globe
              style={{ color: 'var(--ft-fg-muted)' }}
              className="w-3.5 h-3.5 opacity-65 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="text"
              value={portfolioUrl}
              onChange={(e) => setPortfolioUrl(e.target.value)}
              placeholder="Website (optional)"
              style={inputStyle}
              className={`${inputBase} pl-8`}
            />
          </div>

          {/* Compact removable tag chip input */}
          <div
            style={{
              backgroundColor: 'var(--ft-surface-raised)',
              borderColor: 'var(--ft-line)',
            }}
            className="min-h-[40px] px-2 py-1 rounded-xl border focus-within:border-[var(--ft-accent)] focus-within:ring-2 focus-within:ring-[var(--ft-accent-soft)] flex flex-wrap items-center gap-1.5 transition"
          >
            {tags.map((tag, idx) => (
              <span
                key={`${tag}-${idx}`}
                style={{
                  backgroundColor: 'var(--ft-accent-soft)',
                  borderColor: 'var(--ft-line)',
                  color: 'var(--ft-accent)',
                }}
                className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-lg border font-mono-tech text-[11px] font-medium"
              >
                {tag}
                <button
                  type="button"
                  onClick={() => removeTag(idx)}
                  aria-label={`Remove ${tag}`}
                  className="p-0.5 rounded hover:opacity-70 transition"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </span>
            ))}
            <input
              type="text"
              value={tagDraft}
              disabled={tags.length >= MAX_TAGS}
              onChange={(e) => handleTagChange(e.target.value)}
              onKeyDown={handleTagKeyDown}
              onBlur={() => {
                if (tagDraft.trim()) {
                  addTagsFromText(tagDraft);
                  setTagDraft('');
                }
              }}
              placeholder={tags.length === 0 ? 'Skills (comma adds tag)' : 'Add...'}
              style={{ color: 'var(--ft-fg)' }}
              className="flex-1 min-w-[96px] h-7 px-1 bg-transparent placeholder:opacity-60 text-sm outline-none disabled:opacity-50"
            />
          </div>

          {/* Socials stacked vertically (accepts username or full URL) */}
          <div className="grid grid-cols-1 gap-2">
            <div className="relative">
              <Github
                style={{ color: 'var(--ft-fg-muted)' }}
                className="w-3 h-3 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="text"
                value={github}
                onChange={(e) => {
                  setGithub(e.target.value);
                  clearFieldError('github');
                }}
                placeholder="GitHub"
                aria-label="GitHub username or URL"
                aria-invalid={Boolean(socialErrors.github)}
                style={
                  socialErrors.github ? { ...inputStyle, borderColor: '#E14B32' } : inputStyle
                }
                className={`${socialInputBase} ${
                  socialErrors.github ? 'pr-6 border-[#E14B32] focus:border-[#E14B32] focus:ring-[#E14B32]/15' : ghValidPreview ? 'pr-6' : 'pr-2'
                }`}
              />
              {socialErrors.github ? (
                <AlertCircle className="w-3 h-3 text-[#E14B32] absolute right-2 top-1/2 -translate-y-1/2" />
              ) : ghValidPreview ? (
                <CheckCircle2 className="w-3 h-3 text-emerald-600 absolute right-2 top-1/2 -translate-y-1/2" />
              ) : null}
            </div>

            <div className="relative">
              <AtSign
                style={{ color: 'var(--ft-fg-muted)' }}
                className="w-3 h-3 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="text"
                value={xHandle}
                onChange={(e) => {
                  setXHandle(e.target.value);
                  clearFieldError('x');
                }}
                placeholder="X"
                aria-label="X handle or URL"
                aria-invalid={Boolean(socialErrors.x)}
                style={socialErrors.x ? { ...inputStyle, borderColor: '#E14B32' } : inputStyle}
                className={`${socialInputBase} ${
                  socialErrors.x ? 'pr-6 border-[#E14B32] focus:border-[#E14B32] focus:ring-[#E14B32]/15' : xValidPreview ? 'pr-6' : 'pr-2'
                }`}
              />
              {socialErrors.x ? (
                <AlertCircle className="w-3 h-3 text-[#E14B32] absolute right-2 top-1/2 -translate-y-1/2" />
              ) : xValidPreview ? (
                <CheckCircle2 className="w-3 h-3 text-emerald-600 absolute right-2 top-1/2 -translate-y-1/2" />
              ) : null}
            </div>

            <div className="relative">
              <Linkedin
                style={{ color: 'var(--ft-fg-muted)' }}
                className="w-3 h-3 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="text"
                value={linkedin}
                onChange={(e) => {
                  setLinkedin(e.target.value);
                  clearFieldError('linkedin');
                }}
                placeholder="LinkedIn"
                aria-label="LinkedIn handle or URL"
                aria-invalid={Boolean(socialErrors.linkedin)}
                style={
                  socialErrors.linkedin ? { ...inputStyle, borderColor: '#E14B32' } : inputStyle
                }
                className={`${socialInputBase} ${
                  socialErrors.linkedin ? 'pr-6 border-[#E14B32] focus:border-[#E14B32] focus:ring-[#E14B32]/15' : liValidPreview ? 'pr-6' : 'pr-2'
                }`}
              />
              {socialErrors.linkedin ? (
                <AlertCircle className="w-3 h-3 text-[#E14B32] absolute right-2 top-1/2 -translate-y-1/2" />
              ) : liValidPreview ? (
                <CheckCircle2 className="w-3 h-3 text-emerald-600 absolute right-2 top-1/2 -translate-y-1/2" />
              ) : null}
            </div>
          </div>

          {formAlert && (
            <p
              role="alert"
              className="flex items-center gap-1.5 text-[11px] font-mono-tech text-[#B91C1C] px-1"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#E14B32]" />
              <span>{formAlert}</span>
            </p>
          )}
        </div>

        <div className="relative z-10 pt-0.5">
          <TicketButton type="submit" variant="cobalt">
            Create My Profile
          </TicketButton>
        </div>
      </form>
    </div>
  );
}
