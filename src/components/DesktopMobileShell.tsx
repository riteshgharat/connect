import { useEffect, useRef, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import {
  ArrowDown,
  ArrowUpRight,
  CalendarDays,
  Download,
  Lock,
  Network,
  Palette,
  QrCode,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Users,
} from 'lucide-react';
import { KineticText } from './KineticText';
import { useCardTilt } from '../lib/useCardTilt';
import { usePwaInstall } from '../lib/usePwaInstall';
import { TicketButton } from './ui/TicketButton';

interface DesktopMobileShellProps {
  hasProfile: boolean;
  children: ReactNode;
}

const FEATURES = [
  {
    icon: ShieldCheck,
    accent: 'text-[#1D4ED8]',
    title: 'Bi-directional mutual handshake',
    detail:
      'Swap passes by QR or Android Web NFC. Names, roles, links, and socials stay masked until both people share back.',
  },
  {
    icon: CalendarDays,
    accent: 'text-[#E14B32]',
    title: 'Custom card per event',
    detail:
      'Override your headline, demo link, tags, and Paper or Obsidian theme for any event without touching your main card.',
  },
  {
    icon: Palette,
    accent: 'text-[#1D4ED8]',
    title: 'Die-cut lanyard pass',
    detail:
      'Physics-driven hanging badge with a transparent punch slot, 12 backgrounds, custom WebP upload, and auto-adapting contrast.',
  },
  {
    icon: Users,
    accent: 'text-[#141413]',
    title: 'Searchable connections vault',
    detail:
      'Search people, events, notes, and tags in one place. Filter all, mutual, or pending handshakes and save contacts as .vcf.',
  },
  {
    icon: Network,
    accent: 'text-[#1D4ED8]',
    title: 'Pinch-zoom event mindmap',
    detail:
      'Interactive force graph linking events, people, and shared skills with collapsible Filters, Sort, Search, and List drawer.',
  },
  {
    icon: ScanLine,
    accent: 'text-[#E14B32]',
    title: 'Full-screen scanner & Wrapped',
    detail:
      'Drag the QR scanner up to full screen or upload a QR image. Export a 9:16 Event Wrapped PNG and JSON backup offline.',
  },
] as const;

const STEPS = [
  {
    num: '01',
    title: 'Create your pass',
    detail: 'Add your name, role, links, and tags locally in under a minute. Zero login or cloud account required.',
  },
  {
    num: '02',
    title: 'Swap at the event',
    detail: 'Let them scan your QR or tap NFC on Android. Scan theirs back to unlock both cards and log quick context.',
  },
  {
    num: '03',
    title: 'Keep every thread',
    detail: 'Browse your searchable vault, zoom through the mindmap, and export your Event Wrapped when the event ends.',
  },
] as const;

const REVEAL_WORDS =
  'No accounts. No cloud tracking. Every pass, note, and handshake stays on your device until you choose to share it.'.split(
    ' '
  );

function useRevealOnce<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { threshold: 0.16, rootMargin: '0px 0px -40px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return { ref, visible };
}

function RevealSection({
  children,
  className = '',
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  const { ref, visible } = useRevealOnce<HTMLElement>();
  return (
    <section
      id={id}
      ref={ref}
      className={`transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'
      } ${className}`}
    >
      {children}
    </section>
  );
}

function TaglineReveal() {
  const { ref, visible } = useRevealOnce<HTMLDivElement>();
  return (
    <div ref={ref} className="max-w-3xl mx-auto text-center py-8 sm:py-12">
      <p className="font-mono-tech text-xs uppercase tracking-[0.2em] text-[#1D4ED8] mb-4">
        Local-first privacy
      </p>
      <p
        className="font-display text-3xl sm:text-4xl lg:text-5xl leading-[1.15] tracking-tight"
        style={{ textWrap: 'balance' }}
      >
        {REVEAL_WORDS.map((word, idx) => (
          <span
            key={`${word}-${idx}`}
            style={{
              transitionDelay: visible ? `${Math.min(idx * 45, 780)}ms` : '0ms',
            }}
            className={`inline-block mr-[0.24em] transition-opacity duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              visible ? 'opacity-100 text-[#141413]' : 'opacity-25 text-[#57534E]'
            }`}
          >
            {word}
          </span>
        ))}
      </p>
    </div>
  );
}

export function DesktopMobileShell({ hasProfile, children }: DesktopMobileShellProps) {
  const [qrUrl, setQrUrl] = useState('');
  const { style: tiltStyle, onPointerMove, onPointerLeave } = useCardTilt(true, 5);
  const { canInstall, promptInstall } = usePwaInstall();
  const [entered, setEntered] = useState(
    () => typeof window !== 'undefined' && window.location.hash.includes('drop=')
  );
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!isDesktop) return;
    QRCode.toDataURL(window.location.href, {
      width: 240,
      margin: 1,
      color: { dark: '#141413', light: '#FFFFFF' },
    })
      .then(setQrUrl)
      .catch(() => {});
  }, [isDesktop]);

  if (entered || (!isDesktop && hasProfile)) {
    return <>{children}</>;
  }

  return (
    <div className="relative w-full min-h-dvh overflow-x-hidden bg-[#F7F4EE] text-[#141413]">
      {/* Skip link for keyboard users */}
      <a
        href="#landing-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-3 focus:py-2 focus:rounded-xl focus:bg-[#141413] focus:text-[#F7F4EE] focus:text-xs"
      >
        Skip to content
      </a>

      {/* Fixed Flat Ink Wash Backdrop */}
      <div aria-hidden="true" className="fixed inset-0 pointer-events-none select-none z-0">
        <img
          src="/backgrounds/bg-ink-landscape.webp"
          alt=""
          className="w-full h-full object-cover opacity-45"
        />
      </div>

      {/* Floating Centered Pill Header */}
      <header className="sticky top-0 z-30 w-full flex justify-center px-4 pt-4 pointer-events-none animate-ft-rise">
        <nav
          aria-label="Landing navigation"
          className="pointer-events-auto px-4 py-2 rounded-full bg-[#EFECE4]/90 border border-black/12 backdrop-blur-md shadow-sm flex items-center gap-3"
        >
          <KineticText text="CONNECT" effect="kinetic" className="text-xs text-[#141413]" />
          <span className="w-1 h-1 rounded-full bg-[#1D4ED8]" aria-hidden="true" />
          <span className="font-mono-tech text-[11px] text-[#57534E]">Field Ticket</span>
          <a
            href="#features"
            className="hidden sm:inline-block font-mono-tech text-[11px] text-[#57534E] hover:text-[#141413] transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] rounded-full px-1"
          >
            Features
          </a>
          <a
            href="#how-it-works"
            className="hidden sm:inline-block font-mono-tech text-[11px] text-[#57534E] hover:text-[#141413] transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] rounded-full px-1"
          >
            How it works
          </a>
        </nav>
      </header>

      <main id="landing-main" className="relative z-10 max-w-5xl w-full mx-auto px-5 sm:px-8">
        {/* ABOVE THE FOLD HERO */}
        <section className="min-h-[calc(100dvh-5rem)] py-10 sm:py-12 grid items-center gap-10 lg:gap-12 md:grid-cols-[1.2fr_0.85fr]">
          <div className="space-y-5 max-w-[640px]">
            <div className="animate-ft-rise inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#EFECE4]/95 border border-black/10 font-mono-tech text-[11px] text-[#57534E]">
              <Lock className="w-3 h-3 text-[#1D4ED8]" />
              <span>Zero signup · Offline-first PWA</span>
            </div>

            <h1
              className="animate-ft-rise font-display text-5xl sm:text-6xl leading-[1.02] tracking-tight bg-clip-text text-transparent"
              style={{
                backgroundImage: 'linear-gradient(90deg, #000000 0%, #666666 100%)',
                animationDelay: '60ms',
                textWrap: 'balance',
              }}
            >
              Every event.
              <br />
              Every builder.
              <br />
              One mutual pass.
            </h1>

            <p
              className="animate-ft-rise text-sm sm:text-base text-[#57534E] leading-relaxed max-w-lg"
              style={{ animationDelay: '120ms', textWrap: 'pretty' }}
            >
              Trade lanyard passes over offline QR or Android NFC. Contact details unlock only after
              both sides share back, and every event keeps its own card, vault, and mindmap.
            </p>

            {/* Latest Capability Pills */}
            <div
              className="animate-ft-rise flex flex-wrap gap-2 font-mono-tech text-[11px]"
              style={{ animationDelay: '170ms' }}
            >
              <span className="px-3 py-1.5 rounded-full bg-[#EFECE4]/95 border border-black/10 inline-flex items-center gap-1.5">
                <QrCode className="w-3.5 h-3.5 text-[#1D4ED8]" /> Mutual QR &amp; NFC
              </span>
              <span className="px-3 py-1.5 rounded-full bg-[#EFECE4]/95 border border-black/10 inline-flex items-center gap-1.5">
                <CalendarDays className="w-3.5 h-3.5 text-[#E14B32]" /> Custom Event Cards
              </span>
              <span className="px-3 py-1.5 rounded-full bg-[#EFECE4]/95 border border-black/10 inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#141413]" /> Connections Vault
              </span>
              <span className="px-3 py-1.5 rounded-full bg-[#EFECE4]/95 border border-black/10 inline-flex items-center gap-1.5">
                <Network className="w-3.5 h-3.5 text-[#1D4ED8]" /> Pinch-Zoom Mindmap
              </span>
            </div>

            {/* Mobile Primary Actions */}
            {!isDesktop && (
              <div className="animate-ft-rise pt-2 space-y-2.5 max-w-sm" style={{ animationDelay: '210ms' }}>
                <TicketButton
                  type="button"
                  onClick={() => setEntered(true)}
                  className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
                >
                  Create My Field Ticket
                </TicketButton>
                {canInstall && (
                  <TicketButton
                    type="button"
                    variant="cobalt"
                    onClick={promptInstall}
                    icon={<Download className="w-4 h-4" />}
                    className="h-11 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
                  >
                    Install App on Android
                  </TicketButton>
                )}
              </div>
            )}

            {/* Subtle scroll prompt */}
            <div className="animate-ft-rise pt-1" style={{ animationDelay: '260ms' }}>
              <a
                href="#features"
                className="inline-flex items-center gap-1.5 font-mono-tech text-[11px] text-[#57534E] hover:text-[#1D4ED8] transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] rounded-md"
              >
                <ArrowDown className="w-3.5 h-3.5" />
                See what is inside
              </a>
            </div>
          </div>

          {/* Desktop Only: Interactive Die-Cut QR Launch Ticket */}
          {isDesktop && (
            <div
              className="animate-ft-rise flex justify-center md:justify-end"
              style={{ animationDelay: '150ms' }}
            >
              <div
                data-card-theme="paper"
                onPointerMove={onPointerMove}
                onPointerLeave={onPointerLeave}
                style={tiltStyle}
                className="w-[312px] drop-shadow-[0_22px_36px_rgba(20,20,19,0.18)]"
              >
                {/* Top Die-Cut Half */}
                <div className="ticket-top-cut rounded-t-3xl bg-[#EFECE4] border-x border-t border-black/14 px-6 pt-5 pb-5 text-center space-y-3">
                  {/* Lanyard slot visual */}
                  <div className="w-16 h-3.5 mx-auto rounded-full bg-[#F7F4EE] border border-black/15 shadow-[inset_0_2px_4px_rgba(0,0,0,0.16)]" />

                  <div className="w-10 h-10 mx-auto rounded-xl bg-[#1D4ED8]/10 text-[#1D4ED8] flex items-center justify-center">
                    <Smartphone className="w-5 h-5" />
                  </div>

                  <div className="space-y-1">
                    <h2 className="font-display text-3xl leading-tight" style={{ textWrap: 'balance' }}>
                      Scan to open on phone
                    </h2>
                    <p className="text-xs text-[#57534E] leading-relaxed" style={{ textWrap: 'pretty' }}>
                      Point your Android camera here to launch and install your personal Field Ticket.
                    </p>
                  </div>

                  <div className="p-2.5 bg-white rounded-2xl border border-black/10 shadow-sm inline-block">
                    {qrUrl ? (
                      <img
                        src={qrUrl}
                        alt="QR code to open Connect on your phone"
                        className="w-40 h-40 rounded-lg block"
                      />
                    ) : (
                      <div className="w-40 h-40 flex items-center justify-center text-xs text-[#57534E]">
                        Generating QR...
                      </div>
                    )}
                  </div>
                </div>

                {/* Perforated Tear Line */}
                <div className="relative z-10 h-0 flex items-center bg-[#EFECE4]">
                  <div className="w-full ticket-perforation" />
                </div>

                {/* Bottom Die-Cut Half */}
                <div className="ticket-bottom-cut rounded-b-3xl bg-[#EFECE4] border-x border-b border-black/14 px-6 pt-4 pb-5 space-y-2.5 text-center">
                  <button
                    type="button"
                    onClick={() => setEntered(true)}
                    className="w-full h-10 rounded-full bg-[#141413] hover:bg-[#1D4ED8] active:scale-[0.98] text-[#F7F4EE] text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-all duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
                  >
                    {hasProfile ? 'Open My Pass Here' : 'Preview on Desktop'}
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                  <p className="font-mono-tech text-[11px] text-[#57534E] break-all">
                    {typeof window !== 'undefined' ? window.location.host : ''}
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* FEATURES SECTION */}
        <RevealSection id="features" className="py-12 sm:py-16 scroll-mt-20 space-y-8">
          <div className="max-w-xl space-y-2">
            <p className="font-mono-tech text-xs uppercase tracking-[0.2em] text-[#1D4ED8]">
              Built for real events
            </p>
            <h2 className="font-display text-4xl sm:text-5xl leading-[1.06] tracking-tight" style={{ textWrap: 'balance' }}>
              Everything shipped in Field Ticket
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, accent, title, detail }) => (
              <article
                key={title}
                className="rounded-3xl bg-[#EFECE4]/92 border border-black/12 p-5 space-y-3 hover:-translate-y-0.5 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              >
                <div className="w-10 h-10 rounded-2xl bg-[#F7F4EE] border border-black/10 flex items-center justify-center">
                  <Icon className={`w-5 h-5 ${accent}`} />
                </div>
                <h3 className="font-display text-2xl leading-tight" style={{ textWrap: 'balance' }}>
                  {title}
                </h3>
                <p className="text-sm text-[#57534E] leading-relaxed" style={{ textWrap: 'pretty' }}>
                  {detail}
                </p>
              </article>
            ))}
          </div>
        </RevealSection>

        {/* TAGLINE REVEAL */}
        <section className="py-8 sm:py-12">
          <TaglineReveal />
        </section>

        {/* HOW IT WORKS */}
        <RevealSection id="how-it-works" className="py-12 sm:py-16 scroll-mt-20 space-y-8">
          <div className="max-w-xl space-y-2">
            <p className="font-mono-tech text-xs uppercase tracking-[0.2em] text-[#E14B32]">
              Three simple steps
            </p>
            <h2 className="font-display text-4xl sm:text-5xl leading-[1.06] tracking-tight" style={{ textWrap: 'balance' }}>
              How a mutual swap works
            </h2>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {STEPS.map((step) => (
              <div
                key={step.num}
                className="rounded-3xl bg-[#EFECE4]/92 border border-black/12 p-6 space-y-3"
              >
                <span className="font-mono-tech text-xs text-[#1D4ED8] inline-flex items-center px-2.5 py-1 rounded-full bg-[#F7F4EE] border border-black/10">
                  Step {step.num}
                </span>
                <h3 className="font-display text-2xl leading-tight">{step.title}</h3>
                <p className="text-sm text-[#57534E] leading-relaxed" style={{ textWrap: 'pretty' }}>
                  {step.detail}
                </p>
              </div>
            ))}
          </div>
        </RevealSection>

        {/* FINAL CTA */}
        <RevealSection className="py-12 sm:py-16">
          <div className="rounded-3xl bg-[#EFECE4]/95 border border-black/14 p-6 sm:p-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="space-y-2 max-w-lg">
              <div className="inline-flex items-center gap-1.5 font-mono-tech text-[11px] text-[#1D4ED8]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Ready for your next meetup</span>
              </div>
              <h2 className="font-display text-3xl sm:text-4xl leading-tight" style={{ textWrap: 'balance' }}>
                Start carrying one pass for every room
              </h2>
              <p className="text-sm text-[#57534E] leading-relaxed">
                Export JSON backups anytime, switch between Paper and Obsidian themes, and get notified
                when a new PWA build is ready.
              </p>
            </div>

            <div className="w-full md:w-72 shrink-0 space-y-2.5">
              <TicketButton
                type="button"
                variant="cobalt"
                onClick={() => setEntered(true)}
                className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
              >
                {hasProfile ? 'Open My Field Ticket' : 'Create My Field Ticket'}
              </TicketButton>
              {canInstall && (
                <TicketButton
                  type="button"
                  onClick={promptInstall}
                  icon={<Download className="w-4 h-4" />}
                  className="h-11 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
                >
                  Install App
                </TicketButton>
              )}
            </div>
          </div>
        </RevealSection>
      </main>

      <footer className="relative z-10 w-full max-w-5xl mx-auto px-5 sm:px-8 pb-8 pt-2 flex flex-col sm:flex-row items-center justify-between gap-2 text-[#57534E]">
        <span className="font-mono-tech text-[11px]">
          CONNECT · Offline-first peer-to-peer event pass
        </span>
        <span className="font-mono-tech text-xs tracking-wider">by rit :)</span>
      </footer>
    </div>
  );
}
