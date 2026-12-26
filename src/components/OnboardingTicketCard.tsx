import { useState } from 'react';
import { Ticket } from 'lucide-react';
import { db } from '../db/database';
import { sanitizeExternalUrl } from '../lib/validation';
import { TicketButton } from './ui/TicketButton';

interface OnboardingTicketCardProps {
  onComplete: () => void;
}

export function OnboardingTicketCard({ onComplete }: OnboardingTicketCardProps) {
  const [name, setName] = useState('');
  const [headline, setHeadline] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [interestsStr, setInterestsStr] = useState('');
  const [github, setGithub] = useState('');
  const [xHandle, setXHandle] = useState('');
  const [linkedin, setLinkedin] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const interests = interestsStr
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 10);

    await db.profile.put({
      id: 'me',
      name: name.trim(),
      headline: headline.trim(),
      bio: '',
      portfolioUrl: sanitizeExternalUrl(portfolioUrl) || '',
      socials: {
        github: github.trim() || undefined,
        x: xHandle.trim() || undefined,
        linkedin: linkedin.trim() || undefined,
      },
      interests,
      updatedAt: Date.now(),
    });
    onComplete();
  };

  return (
    <div className="w-full max-w-[380px] mx-auto px-3 pt-5 pb-12">
      <form
        onSubmit={handleSubmit}
        style={{
          backgroundColor: 'var(--ft-card-bg)',
          color: 'var(--ft-card-fg)',
          borderColor: 'var(--ft-card-border)',
        }}
        className="rounded-3xl border shadow-xl backdrop-blur-md px-5 py-5 space-y-3.5"
      >
        <div className="flex items-center justify-between">
          <div className="w-6" />
          <div className="w-14 h-2 rounded-full bg-black/15 border border-black/10" />
          <Ticket className="w-4 h-4 text-[#1D4ED8]" />
        </div>

        <div className="text-center">
          <h1 className="font-display text-3xl leading-tight">Create Your Field Ticket</h1>
        </div>

        <div className="space-y-2.5 pt-1">
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your Name *"
            className="w-full h-10 px-3 rounded-xl bg-white text-[#141413] border border-black/15 text-sm"
          />
          <input
            type="text"
            required
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            placeholder="What do you build / do? *"
            className="w-full h-10 px-3 rounded-xl bg-white text-[#141413] border border-black/15 text-sm"
          />
          <input
            type="text"
            value={portfolioUrl}
            onChange={(e) => setPortfolioUrl(e.target.value)}
            placeholder="Portfolio / Website (e.g. https://yoursite.me)"
            className="w-full h-10 px-3 rounded-xl bg-white text-[#141413] border border-black/15 text-sm"
          />
          <input
            type="text"
            value={interestsStr}
            onChange={(e) => setInterestsStr(e.target.value)}
            placeholder="Interests / Skills (e.g. AI, Rust, Design)"
            className="w-full h-10 px-3 rounded-xl bg-white text-[#141413] border border-black/15 text-sm"
          />
          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              value={github}
              onChange={(e) => setGithub(e.target.value)}
              placeholder="GitHub"
              className="h-9 px-2.5 rounded-lg bg-white text-[#141413] border border-black/15 text-xs"
            />
            <input
              type="text"
              value={xHandle}
              onChange={(e) => setXHandle(e.target.value)}
              placeholder="X handle"
              className="h-9 px-2.5 rounded-lg bg-white text-[#141413] border border-black/15 text-xs"
            />
            <input
              type="text"
              value={linkedin}
              onChange={(e) => setLinkedin(e.target.value)}
              placeholder="LinkedIn"
              className="h-9 px-2.5 rounded-lg bg-white text-[#141413] border border-black/15 text-xs"
            />
          </div>
        </div>

        <TicketButton type="submit" variant="cobalt">
          Show My Field Ticket
        </TicketButton>
      </form>

      <div className="pt-4 flex justify-center">
        <span className="font-mono-tech text-xs tracking-wider text-[#57534E]">
          by rit :)
        </span>
      </div>
    </div>
  );
}
