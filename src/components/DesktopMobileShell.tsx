import { useEffect, useRef, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import {
  ArrowDown,
  Download,
  Lock,
  Network,
  Palette,
  QrCode,
  ScanLine,
  ShieldCheck,
  Smartphone,
  UserCheck,
  Users,
} from 'lucide-react';
import { KineticText } from './KineticText';
import { LanyardBackHook, LanyardFrontClasp, LanyardRibbon } from './LanyardStrap';
import { usePendulumPhysics } from '../lib/usePendulumPhysics';
import { usePwaInstall } from '../lib/usePwaInstall';
import { TicketButton } from './ui/TicketButton';

interface DesktopMobileShellProps {
  hasProfile: boolean;
  children: ReactNode;
}

// Mobile-only app surface: desktop and tablet viewports at/above the ~750px
// cutoff (Tailwind's md 768px boundary) never render the app — only the landing
// page with the phone QR handoff.
const APP_MAX_WIDTH = 767;

const FEATURES = [
  {
    icon: ShieldCheck,
    accent: 'text-[var(--ft-accent)]',
    title: 'Instant mutual exchange',
    detail:
      'Swap via QR or Android Web NFC (shown only on supported devices). Contact details stay masked until both share back, with Wake Lock, haptics, and an instant Return QR.',
  },
  {
    icon: UserCheck,
    accent: 'text-[var(--ft-vermilion)]',
    title: 'Smart event deduplication',
    detail:
      'Matches similar event titles and dates automatically, links remote IDs with zero duplicates, and gives you a one-tap Merge banner plus custom delete confirmations.',
  },
  {
    icon: Palette,
    accent: 'text-[var(--ft-accent)]',
    title: 'Slow-motion lanyard card',
    detail:
      'Weighted hanging card with a transparent punch slot, Liquid Glass finish, 11 curated backgrounds, custom WebP upload, and auto-adapting contrast.',
  },
  {
    icon: Users,
    accent: 'text-[var(--ft-fg)]',
    title: 'Searchable connections vault',
    detail:
      'Tap any mutual card to open the full profile modal with links, follow-up toggles, and .vcf download. Filter all, mutual, or pending connections offline.',
  },
  {
    icon: Network,
    accent: 'text-[var(--ft-accent)]',
    title: 'Pinch-zoom people mindmap',
    detail:
      'Interactive force graph linking events, people, and shared skills with collapsible Filters, Sort, Search, and List. Tap Open on any node to view their profile.',
  },
  {
    icon: ScanLine,
    accent: 'text-[var(--ft-vermilion)]',
    title: 'Full-screen scanner & Wrapped',
    detail:
      'Drag the QR scanner up to full screen or upload a QR image. Export a theme-aware 9:16 Event Wrapped PNG and validated JSON backup offline.',
  },
] as const;

const STEPS = [
  {
    num: '01',
    title: 'Create your profile',
    detail:
      'Add your name, role, links, and interests on your phone in under a minute. Zero login or cloud account required.',
  },
  {
    num: '02',
    title: 'Connect face-to-face',
    detail:
      'Let them scan your QR or tap NFC on Android. Scan theirs back to unlock both profiles and save quick context.',
  },
  {
    num: '03',
    title: 'Keep every connection',
    detail:
      'Browse your searchable vault, zoom through your people mindmap, and export your contacts or backup anytime.',
  },
] as const;

const REVEAL_WORDS =
  'No accounts. No cloud tracking. Every profile, note, and connection stays on your phone until you choose to share it.'.split(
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
      <p className="font-mono-tech text-xs uppercase tracking-[0.2em] text-[var(--ft-accent)] mb-4">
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
              visible ? 'opacity-100 text-[var(--ft-fg)]' : 'opacity-25 text-[var(--ft-fg-muted)]'
            }`}
          >
            {word}
          </span>
        ))}
      </p>
    </div>
  );
}

export function DesktopMobileShell({
  hasProfile,
  children,
}: DesktopMobileShellProps) {
  const [qrUrl, setQrUrl] = useState('');
  const { assemblyRef, cardRef, backHookRef, onPointerMove, onPointerLeave, flick } =
    usePendulumPhysics(true);
  const { canInstall, promptInstall } = usePwaInstall();
  const [entered, setEntered] = useState(
    () => typeof window !== 'undefined' && window.location.hash.includes('drop=')
  );
  const [hash, setHash] = useState(() =>
    typeof window !== 'undefined' ? window.location.hash : ''
  );
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= APP_MAX_WIDTH : false
  );
  const isDesktop = !isMobileViewport;

  useEffect(() => {
    const onHash = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // App is routed at #app, but only on mobile-sized viewports; desktop/tablet
  // #app or drop links fall back to the landing page.
  const hashRequestsApp = hash === '#app' || hash.includes('drop=');
  const showApp =
    isMobileViewport && (hashRequestsApp || entered || hasProfile);

  useEffect(() => {
    const base = `${window.location.pathname}${window.location.search}`;
    if (showApp) {
      if (hash !== '#app' && !hash.includes('drop=')) {
        window.history.replaceState(null, '', `${base}#app`);
        setHash('#app');
      }
    } else if (hash !== '#landing-main') {
      // Also normalises blocked desktop/tablet #app or drop links back to the landing hash.
      window.history.replaceState(null, '', `${base}#landing-main`);
      setHash('#landing-main');
    }
  }, [showApp, hash]);

  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${APP_MAX_WIDTH}px)`);
    const update = () => setIsMobileViewport(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!isDesktop) return;
    // Encode the hash-free URL so scanned phones land on the mobile app entry
    // rather than a desktop hash redirect (#landing-main).
    const target = `${window.location.origin}${window.location.pathname}${window.location.search}`;
    QRCode.toDataURL(target, {
      width: 240,
      margin: 1,
      color: { dark: '#141413', light: '#FFFFFF' },
    })
      .then(setQrUrl)
      .catch(() => {});
  }, [isDesktop]);

  if (showApp) {
    return <>{children}</>;
  }

  return (
    <div
      data-card-theme="paper"
      data-glass="true"
      className="relative w-full min-h-dvh overflow-x-clip bg-[var(--ft-bg)] text-[var(--ft-fg)]"
    >
      {/* Skip link for keyboard users */}
      <a
        href="#landing-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-3 focus:py-2 focus:rounded-xl focus:bg-[var(--ft-fg)] focus:text-[var(--ft-bg)] focus:text-xs"
      >
        Skip to content
      </a>

      {/* Fixed Flat Ink Wash Backdrop */}
      <div aria-hidden="true" className="fixed inset-0 pointer-events-none select-none z-0">
        <img
          src="/backgrounds/bg-ink-landscape.webp"
          alt=""
          className="w-full h-full object-cover opacity-55"
        />
        {/* Subtle soft ambient glows behind glass cards */}
        <div className="hidden md:block absolute top-24 right-[14%] w-72 h-72 rounded-full bg-[var(--ft-accent)]/14 blur-3xl" />
        <div className="hidden md:block absolute bottom-20 left-[12%] w-80 h-80 rounded-full bg-[#E14B32]/10 blur-3xl" />
      </div>

      {/* Locked Floating Centered Pill Header */}
      <header className="fixed top-0 left-0 right-0 z-40 w-full flex justify-center px-4 pt-4 pointer-events-none animate-ft-rise">
        <nav
          aria-label="Landing navigation"
          className="glass-chrome relative pointer-events-auto h-10 px-4 sm:pl-4 sm:pr-2 rounded-full bg-[var(--ft-bg)] border border-[var(--ft-line)] ring-1 ring-[var(--ft-line)] backdrop-blur-xl backdrop-saturate-150 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_8px_24px_rgba(20,20,19,0.08)] flex items-center gap-1"
        >
          <a
            href="#landing-main"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            aria-label="Back to top"
            className="inline-flex items-center h-7 sm:pr-2 rounded-full leading-none hover:text-[var(--ft-accent)] active:scale-95 transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent)]"
          >
            <KineticText text="CONNECT" effect="kinetic" className="text-xs leading-none text-[var(--ft-fg)] hover:text-[var(--ft-accent)] transition-colors duration-200" />
          </a>
          <span className="hidden sm:block w-1 h-1 rounded-full bg-[var(--ft-accent)] mr-1 shrink-0" aria-hidden="true" />
          <a
            href="#landing-main"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="hidden sm:inline-flex items-center h-7 font-mono-tech text-[11px] leading-none text-[var(--ft-fg-muted)] hover:text-[var(--ft-fg)] hover:bg-[var(--ft-accent-soft)] active:scale-95 transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent)] rounded-full px-2.5"
          >
            Mobile App
          </a>
          <a
            href="#features"
            onClick={(e) => {
              e.preventDefault();
              document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' });
            }}
            className="hidden sm:inline-flex items-center h-7 font-mono-tech text-[11px] leading-none text-[var(--ft-fg-muted)] hover:text-[var(--ft-fg)] hover:bg-[var(--ft-accent-soft)] active:scale-95 transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent)] rounded-full px-2.5"
          >
            Features
          </a>
          <a
            href="#how-it-works"
            onClick={(e) => {
              e.preventDefault();
              document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' });
            }}
            className="hidden sm:inline-flex items-center h-7 font-mono-tech text-[11px] leading-none text-[var(--ft-fg-muted)] hover:text-[var(--ft-fg)] hover:bg-[var(--ft-accent-soft)] active:scale-95 transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent)] rounded-full px-2.5"
          >
            How it works
          </a>
        </nav>
      </header>

      <main id="landing-main" className="relative z-10 max-w-5xl w-full mx-auto px-5 sm:px-8 pt-20">
        {/* ABOVE THE FOLD HERO */}
        <section className="min-h-[calc(100dvh-5rem)] py-8 sm:py-10 grid items-center gap-10 lg:gap-12 md:grid-cols-[1.15fr_0.9fr]">
          <div className="space-y-5 max-w-[640px]">
            <div className="animate-ft-rise inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--ft-surface)] border border-[var(--ft-line)] ring-1 ring-[var(--ft-line)] backdrop-blur-md font-mono-tech text-[11px] text-[var(--ft-fg-muted)]">
              <Lock className="w-3 h-3 text-[var(--ft-accent)]" />
              <span>Mobile-only app · Zero signup PWA</span>
            </div>

            <h1
              className="animate-ft-rise font-display text-5xl sm:text-6xl leading-[1.02] tracking-tight bg-clip-text text-transparent"
              style={{
                backgroundImage: 'linear-gradient(90deg, var(--ft-fg) 0%, var(--ft-fg-muted) 100%)',
                animationDelay: '60ms',
                textWrap: 'balance',
              }}
            >
              Meet someone.
              <br />
              Share profiles.
              <br />
              Stay connected.
            </h1>

            <p
              className="animate-ft-rise text-sm sm:text-base text-[var(--ft-fg-muted)] leading-relaxed max-w-lg"
              style={{ animationDelay: '120ms', textWrap: 'pretty' }}
            >
              A mobile-first app built for connecting with people and sharing profiles face-to-face
              over offline QR or Android NFC. Details unlock only after both sides share back.
            </p>

            {/* Capability Pills */}
            <div
              className="animate-ft-rise flex flex-wrap gap-2 font-mono-tech text-[11px]"
              style={{ animationDelay: '170ms' }}
            >
              <span className="px-3 py-1.5 rounded-full bg-[var(--ft-surface)] border border-[var(--ft-line)] ring-1 ring-[var(--ft-line)] backdrop-blur-md inline-flex items-center gap-1.5">
                <QrCode className="w-3.5 h-3.5 text-[var(--ft-accent)]" /> Mutual QR &amp; NFC
              </span>
              <span className="px-3 py-1.5 rounded-full bg-[var(--ft-surface)] border border-[var(--ft-line)] ring-1 ring-[var(--ft-line)] backdrop-blur-md inline-flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-[var(--ft-vermilion)]" /> Profile Cards
              </span>
              <span className="px-3 py-1.5 rounded-full bg-[var(--ft-surface)] border border-[var(--ft-line)] ring-1 ring-[var(--ft-line)] backdrop-blur-md inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[var(--ft-fg)]" /> Connections Vault
              </span>
              <span className="px-3 py-1.5 rounded-full bg-[var(--ft-surface)] border border-[var(--ft-line)] ring-1 ring-[var(--ft-line)] backdrop-blur-md inline-flex items-center gap-1.5">
                <Network className="w-3.5 h-3.5 text-[var(--ft-accent)]" /> People Mindmap
              </span>
            </div>

            {/* Mobile Primary Actions */}
            {!isDesktop && (
              <div className="animate-ft-rise pt-2 space-y-2.5 max-w-sm" style={{ animationDelay: '210ms' }}>
                <TicketButton
                  type="button"
                  onClick={() => setEntered(true)}
                  className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent)]"
                >
                  Create My Profile
                </TicketButton>
                {canInstall && (
                  <TicketButton
                    type="button"
                    variant="cobalt"
                    onClick={promptInstall}
                    icon={<Download className="w-4 h-4" />}
                    className="h-11 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent)]"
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
                onClick={(e) => {
                  e.preventDefault();
                  document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-1.5 font-mono-tech text-[11px] text-[var(--ft-fg-muted)] hover:text-[var(--ft-accent)] transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent)] rounded-md"
              >
                <ArrowDown className="w-3.5 h-3.5" />
                See what is inside
              </a>
            </div>
          </div>

          {/* Desktop Only: Hanging Glassmorphic Die-Cut QR Card with Real Lanyard Strap */}
          {isDesktop && (
            <div
              className="animate-ft-rise flex justify-center md:justify-end -mt-6"
              style={{ animationDelay: '150ms' }}
            >
              <div
                ref={assemblyRef}
                style={{
                  transformOrigin: '50% -180px',
                  willChange: 'transform',
                  backfaceVisibility: 'hidden',
                }}
                className="w-[316px] flex flex-col items-center"
              >
                {/* Extended woven lanyard strap running from top of page with white "connect" wordmark */}
                <div className="relative z-20 mb-0 flex flex-col items-center pointer-events-none">
                  <LanyardRibbon extendedHeight={340} label="connect" />
                </div>

                {/* Hanging Glassmorphic Ticket Card */}
                <div
                  ref={cardRef}
                  onPointerMove={onPointerMove}
                  onPointerLeave={onPointerLeave}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest('button, a')) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const dir = e.clientX < rect.left + rect.width / 2 ? 1 : -1;
                    flick(dir);
                  }}
                  style={{
                    transformOrigin: '50% -32px',
                    willChange: 'transform',
                    backfaceVisibility: 'hidden',
                  }}
                  className="relative w-full mt-[28px] touch-pan-y cursor-pointer drop-shadow-[0_24px_38px_rgba(20,20,19,0.16)]"
                >
                  {/* BACK LAYER: Rear arc of chrome hook inside punch slot */}
                  <div className="pointer-events-none absolute -top-[92px] left-1/2 -translate-x-1/2 z-0">
                    <div ref={backHookRef} style={{ willChange: 'transform' }}>
                      <LanyardBackHook />
                    </div>
                  </div>

                  {/* MIDDLE LAYER: Die-cut frosted glass card body */}
                  <div className="relative z-10">
                    {/* Punch slot hole mask */}
                    <div className="ticket-slot-mask overflow-hidden rounded-t-3xl">
                      <div className="ticket-top-cut rounded-t-3xl relative border-x border-t border-[var(--ft-line)] bg-[var(--ft-card-bg)] backdrop-blur-xl backdrop-saturate-150 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),inset_0_0_24px_rgba(255,255,255,0.28)] px-6 pt-12 pb-5 text-center space-y-3 overflow-hidden">
                        {/* Diagonal glass sheen reflection */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0"
                          style={{
                            background:
                              'linear-gradient(135deg, rgba(255,255,255,0.52) 0%, rgba(255,255,255,0.08) 42%, rgba(255,255,255,0) 60%, rgba(29,78,216,0.06) 100%)',
                          }}
                        />

                        <div className="relative z-10 space-y-0.5">
                          <h2 className="font-display text-3xl leading-tight text-[var(--ft-fg)]">
                            Scan on phone
                          </h2>
                          <p className="text-xs text-[var(--ft-fg-muted)]">
                            Launch &amp; install Connect
                          </p>
                        </div>

                        <div className="relative z-10 p-2 bg-white/92 rounded-2xl border border-white/90 shadow-[0_8px_20px_rgba(20,20,19,0.08)] inline-block">
                          {qrUrl ? (
                            <img
                              src={qrUrl}
                              alt="QR code to open Connect on your phone"
                              className="w-44 h-44 rounded-lg block"
                            />
                          ) : (
                            <div className="w-44 h-44 flex items-center justify-center text-xs text-[var(--ft-fg-muted)]">
                              Generating QR...
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Recessed PVC bevel ring tracing the real transparent 62×14px punch slot */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute top-[18px] left-1/2 -translate-x-1/2 w-[62px] h-[14px] rounded-full border border-[var(--ft-line)] shadow-[inset_0_2px_4px_rgba(0,0,0,0.28),0_1px_0_rgba(255,255,255,0.65)] z-10"
                    />

                    {/* Perforated Tear Line */}
                    <div className="relative z-20 h-0 flex items-center">
                      <div className="w-full ticket-perforation" />
                    </div>

                    {/* Bottom Die-Cut Frosted Glass Half */}
                    <div className="ticket-bottom-cut rounded-b-3xl relative border-x border-b border-[var(--ft-line)] bg-[var(--ft-card-bg)] backdrop-blur-xl backdrop-saturate-150 shadow-[inset_0_-1px_0_rgba(255,255,255,0.65)] px-6 py-3.5 text-center overflow-hidden space-y-2">
                      <div className="relative z-10 flex items-center justify-center gap-2">
                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--ft-accent)]" aria-hidden="true" />
                        <span className="font-mono-tech text-[10px] font-medium uppercase tracking-[0.2em] text-[var(--ft-fg)]">
                          Tap · Scan · Share
                        </span>
                      </div>
                      <div
                        aria-hidden="true"
                        className="relative z-10 mx-auto h-4 w-36 opacity-22 flex items-stretch justify-between"
                      >
                        {[3, 1, 2, 1, 4, 1, 2, 3, 1, 2, 1, 1, 3, 2, 1, 4, 1, 2, 1, 3].map((w, i) => (
                          <span
                            key={i}
                            style={{ width: `${w}px` }}
                            className="bg-[var(--ft-fg)] rounded-full"
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* FRONT LAYER: Chrome swivel collar + lobster clasp + J-hook */}
                  <div className="pointer-events-none absolute -top-[92px] left-1/2 -translate-x-1/2 z-20">
                    <LanyardFrontClasp />
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* FEATURES SECTION */}
        <RevealSection id="features" className="py-12 sm:py-16 scroll-mt-24 space-y-8">
          <div className="max-w-xl space-y-2">
            <p className="font-mono-tech text-xs uppercase tracking-[0.2em] text-[var(--ft-accent)]">
              Built for real connections
            </p>
            <h2
              className="font-display text-4xl sm:text-5xl leading-[1.06] tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              Everything inside Connect
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, accent, title, detail }) => (
              <article
                key={title}
                className="rounded-3xl bg-[var(--ft-surface)] backdrop-blur-lg backdrop-saturate-150 border border-[var(--ft-line)] ring-1 ring-[var(--ft-line)] shadow-[0_10px_28px_rgba(20,20,19,0.06)] p-5 space-y-3 hover:-translate-y-0.5 hover:brightness-95 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              >
                <div className="w-10 h-10 rounded-2xl bg-[var(--ft-surface-raised)] border border-[var(--ft-line)] shadow-sm flex items-center justify-center">
                  <Icon className={`w-5 h-5 ${accent}`} />
                </div>
                <h3 className="font-display text-2xl leading-tight" style={{ textWrap: 'balance' }}>
                  {title}
                </h3>
                <p className="text-sm text-[var(--ft-fg-muted)] leading-relaxed" style={{ textWrap: 'pretty' }}>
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
        <RevealSection id="how-it-works" className="py-12 sm:py-16 scroll-mt-24 space-y-8">
          <div className="max-w-xl space-y-2">
            <p className="font-mono-tech text-xs uppercase tracking-[0.2em] text-[var(--ft-vermilion)]">
              Three simple steps
            </p>
            <h2
              className="font-display text-4xl sm:text-5xl leading-[1.06] tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              How connecting works
            </h2>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {STEPS.map((step) => (
              <div
                key={step.num}
                className="rounded-3xl bg-[var(--ft-surface)] backdrop-blur-lg backdrop-saturate-150 border border-[var(--ft-line)] ring-1 ring-[var(--ft-line)] shadow-[0_10px_28px_rgba(20,20,19,0.06)] p-6 space-y-3"
              >
                <span className="font-mono-tech text-xs text-[var(--ft-accent)] inline-flex items-center px-2.5 py-1 rounded-full bg-[var(--ft-surface-raised)] border border-[var(--ft-line)]">
                  Step {step.num}
                </span>
                <h3 className="font-display text-2xl leading-tight">{step.title}</h3>
                <p className="text-sm text-[var(--ft-fg-muted)] leading-relaxed" style={{ textWrap: 'pretty' }}>
                  {step.detail}
                </p>
              </div>
            ))}
          </div>
        </RevealSection>

        {/* FINAL CTA */}
        <RevealSection className="py-12 sm:py-16">
          <div className="rounded-3xl bg-[var(--ft-surface)] backdrop-blur-xl backdrop-saturate-150 border border-[var(--ft-line)] ring-1 ring-[var(--ft-line)] shadow-[0_16px_38px_rgba(20,20,19,0.08)] p-6 sm:p-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="space-y-2 max-w-lg">
              <div className="inline-flex items-center gap-1.5 font-mono-tech text-[11px] text-[var(--ft-accent)]">
                <Smartphone className="w-3.5 h-3.5" />
                <span>Built for mobile, ready anywhere</span>
              </div>
              <h2
                className="font-display text-3xl sm:text-4xl leading-tight"
                style={{ textWrap: 'balance' }}
              >
                One profile card for every person you meet
              </h2>
              <p className="text-sm text-[var(--ft-fg-muted)] leading-relaxed">
                Export JSON backups anytime, let your card auto-adapt to your background palette
                or stick with classic Paper, and install right to your Android home screen.
              </p>
            </div>

            <div className="w-full md:w-72 shrink-0 space-y-2.5">
              {isDesktop ? (
                <a
                  href="#landing-main"
                  onClick={(e) => {
                    e.preventDefault();
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="w-full h-12 rounded-full bg-[var(--ft-accent)] hover:brightness-95 active:scale-[0.98] text-[var(--ft-bg)] text-sm font-medium inline-flex items-center justify-center gap-2 shadow-[0_8px_22px_rgba(29,78,216,0.18)] transition-all duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent)]"
                >
                  <Smartphone className="w-4 h-4" />
                  Scan QR to Open on Phone
                </a>
              ) : (
                <>
                  <TicketButton
                    type="button"
                    variant="cobalt"
                    onClick={() => setEntered(true)}
                    className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent)]"
                  >
                    {hasProfile ? 'Open My Profile' : 'Create My Profile'}
                  </TicketButton>
                  {canInstall && (
                    <TicketButton
                      type="button"
                      onClick={promptInstall}
                      icon={<Download className="w-4 h-4" />}
                      className="h-11 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent)]"
                    >
                      Install App
                    </TicketButton>
                  )}
                </>
              )}
            </div>
          </div>
        </RevealSection>
      </main>

      <footer className="relative z-10 w-full max-w-5xl mx-auto px-5 sm:px-8 pb-8 pt-2 flex flex-col sm:flex-row items-center justify-between gap-2 text-[var(--ft-fg-muted)]">
        <span className="font-mono-tech text-[11px]">
          CONNECT · Mobile-first mutual profile sharing
        </span>
        <span className="font-mono-tech text-xs tracking-wider">by rit :)</span>
      </footer>
    </div>
  );
}
