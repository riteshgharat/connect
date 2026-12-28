import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import {
  ArrowDown,
  CalendarDays,
  Download,
  Github,
  Lock,
  Network,
  Palette,
  QrCode,
  Rocket,
  Smartphone,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { KineticText } from './KineticText';
import { LanyardBackHook, LanyardFrontClasp, LanyardRibbon } from './LanyardStrap';
import { usePendulumPhysics } from '../lib/usePendulumPhysics';
import { usePwaInstall } from '../lib/usePwaInstall';
import { maskName, type DropPayload } from '../lib/validation';
import { TicketButton } from './ui/TicketButton';
import { FaceToFaceStory } from './LandingStory';

interface DesktopMobileShellProps {
  hasProfile: boolean;
  incomingInvite?: DropPayload | null;
  onDismissInvite?: () => void;
  children: ReactNode;
}

// Mobile-only app surface: desktop and tablet viewports at/above the ~750px
// cutoff (Tailwind's md 768px boundary) never render the app  only the landing
// page with the phone QR handoff.
const APP_MAX_WIDTH = 767;

const FEATURES = [
  {
    icon: Palette,
    accent: 'text-[var(--ft-accent)]',
    title: 'Profile Card studio',
    detail: 'A lanyard-style profile card with Liquid Glass, light and dark modes, and custom backgrounds.',
  },
  {
    icon: Users,
    accent: 'text-[var(--ft-fg)]',
    title: 'Searchable Connections Vault',
    detail: 'Every profile you collect is searchable and taggable, with notes, follow-ups, and one-tap .vcf export.',
  },
  {
    icon: CalendarDays,
    accent: 'text-[var(--ft-vermilion)]',
    title: 'Events & deduplication',
    detail: 'Add the events you’re going to, link connections to where you met, and merge duplicate people or events in one tap.',
  },
  {
    icon: Network,
    accent: 'text-[var(--ft-accent)]',
    title: 'People Connect Map',
    detail: 'An interactive graph of events, people, and shared skills. Pinch to zoom, then tap Open to explore any node.',
  },
  {
    icon: Sparkles,
    accent: 'text-[var(--ft-vermilion)]',
    title: 'Event Wrapped',
    detail: 'Turn every event into a recap: who you met, the skills that stood out, and who you followed up with ready as a 9:16 story card.',
  },
  {
    icon: Smartphone,
    accent: 'text-[var(--ft-accent)]',
    title: 'Offline-ready PWA',
    detail: 'No signup, no app store. Add Connect to your Android home screen and it still opens when the venue Wi-Fi drops.',
  },
] as const;

const REVEAL_WORDS =
  'No accounts. No cloud tracking. Every profile, event, note, and connection stays on your phone until you choose to share it.'.split(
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
  incomingInvite,
  onDismissInvite,
  children,
}: DesktopMobileShellProps) {
  const [qrUrl, setQrUrl] = useState('');
  const { assemblyRef, cardRef, backHookRef, onPointerMove, onPointerLeave, flick } =
    usePendulumPhysics(true);
  const { canInstall, promptInstall } = usePwaInstall();
  const footerRef = useRef<HTMLElement | null>(null);
  const wordmarkWrapRef = useRef<HTMLDivElement | null>(null);
  const wordmarkRef = useRef<HTMLDivElement | null>(null);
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

  // Fit the oversized footer wordmark to its container using the actual
  // rendered font metrics (keeps "connect" fully visible with both the display
  // font and slower/fallback fonts at every viewport size).
  useLayoutEffect(() => {
    if (showApp) return;
    const wrap = wordmarkWrapRef.current;
    const word = wordmarkRef.current;
    if (!wrap || !word) return;

    let raf = 0;
    const fit = () => {
      raf = 0;
      const available = wrap.clientWidth * 0.94;
      if (available <= 0) return;
      word.style.fontSize = '100px';
      const range = document.createRange();
      range.selectNodeContents(word);
      const natural = range.getBoundingClientRect().width / 100;
      if (!natural) return;
      word.style.fontSize = `${(available / natural).toFixed(2)}px`;
    };
    const schedule = () => {
      if (!raf) raf = window.requestAnimationFrame(fit);
    };

    fit();
    schedule();
    window.addEventListener('resize', schedule);
    document.fonts?.ready.then(schedule).catch(() => {});
    document.fonts?.addEventListener?.('loadingdone', schedule);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', schedule);
      document.fonts?.removeEventListener?.('loadingdone', schedule);
    };
  }, [showApp]);

  // Scroll-scrubbed parallax on the oversized footer wordmark. Progress runs
  // from the footer entering the viewport (0) to the page bottom (1).
  useEffect(() => {
    if (showApp) return;
    const footer = footerRef.current;
    const word = wordmarkRef.current;
    if (!footer || !word) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      word.style.transform = '';
      return;
    }

    let raf = 0;
    const update = () => {
      raf = 0;
      const rect = footer.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const p = Math.min(1, Math.max(0, (vh - rect.top) / Math.max(1, rect.height)));
      // Scrub bottom-to-top: the wordmark rises from below into place as the
      // footer scrolls up, then settles at the page bottom.
      const rise = (1 - p) * 84;
      word.style.transform = `translate3d(0, ${rise.toFixed(1)}px, 0)`;
    };

    const schedule = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [showApp]);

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

      {/* Incoming Connect QR Invite Popup (when someone scans a friend's QR without the app/profile) */}
      {incomingInvite && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-3 left-3 right-3 sm:bottom-5 sm:left-auto sm:right-5 sm:w-[min(360px,calc(100vw-2.5rem))] z-50 pb-[env(safe-area-inset-bottom)] animate-ft-rise"
        >
          <div className="rounded-2xl border border-[var(--ft-line)] bg-[#FAF7F2] p-3.5 sm:p-4 shadow-[0_18px_48px_rgba(20,20,19,0.22),0_0_0_1px_rgba(255,255,255,0.75)_inset] space-y-3">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-full bg-[var(--ft-accent-soft)] text-[var(--ft-accent)] flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="font-mono-tech text-[10px] uppercase tracking-wider text-[var(--ft-accent)] leading-tight">
                    Connection invite
                  </p>
                  <p className="text-sm font-semibold leading-snug text-[var(--ft-fg)] truncate">
                    {maskName(incomingInvite.n)} is waiting to connect
                  </p>
                </div>
              </div>
              {onDismissInvite && (
                <button
                  type="button"
                  onClick={onDismissInvite}
                  aria-label="Dismiss connection invite"
                  className="p-1.5 -mr-1 -mt-1 rounded-full text-[var(--ft-fg-muted)] hover:bg-black/5 active:scale-95 transition shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <p className="text-xs leading-relaxed text-[var(--ft-fg-muted)]">
              {incomingInvite.e?.title ? (
                <>
                  They shared their pass for{' '}
                  <strong className="text-[var(--ft-fg)]">{incomingInvite.e.title}</strong>.
                </>
              ) : (
                'They shared a Direct Connection pass with you.'
              )}{' '}
              {isDesktop
                ? 'Scan the QR code on your phone to create your card & unlock their profile.'
                : 'Create your free card to unlock their full profile.'}
            </p>
            <TicketButton
              type="button"
              variant="cobalt"
              onClick={() => {
                if (isDesktop) {
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                  return;
                }
                setEntered(true);
              }}
              className="w-full h-11 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent)]"
            >
              Let's Connect
            </TicketButton>
          </div>
        </div>
      )}

      {/* Fixed Flat Ink Wash Backdrop */}
      <div aria-hidden="true" className="fixed inset-0 pointer-events-none select-none z-0">
        <img
          src="/backgrounds/bg-01-ink-landscape.webp"
          alt=""
          className="w-full h-full object-cover opacity-55"
        />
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
            href="#exchange"
            onClick={(e) => {
              e.preventDefault();
              document.getElementById('exchange')?.scrollIntoView({ behavior: 'smooth' });
            }}
            className="hidden sm:inline-flex items-center h-7 font-mono-tech text-[11px] leading-none text-[var(--ft-fg-muted)] hover:text-[var(--ft-fg)] hover:bg-[var(--ft-accent-soft)] active:scale-95 transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent)] rounded-full px-2.5"
          >
            How it works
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
              className="animate-ft-rise font-display text-5xl sm:text-6xl leading-[1.02] tracking-tight bg-clip-text text-transparent pb-2"
              style={{
                backgroundImage: 'linear-gradient(90deg, var(--ft-fg) 0%, var(--ft-fg-muted) 100%)',
                animationDelay: '60ms',
                textWrap: 'balance',
              }}
            >
              Meet someone.
              <br />
              Share profile.
              <br />
              Stay connected.
            </h1>

            <p
              className="animate-ft-rise text-sm sm:text-base text-[var(--ft-fg-muted)] leading-relaxed max-w-lg"
              style={{ animationDelay: '120ms', textWrap: 'pretty' }}
            >
              Meeting someone is easy. Keeping them is the hard part  mistyped handles, lost
              paper cards, and a week later you can&apos;t remember where you met. Connect turns
              &ldquo;let&apos;s connect&rdquo; into a done deal: a phone-first profile exchange
              built around the moment two people actually meet.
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
                <UserCheck className="w-3.5 h-3.5 text-[var(--ft-vermilion)]" /> Profile Card
              </span>
              <span className="px-3 py-1.5 rounded-full bg-[var(--ft-surface)] border border-[var(--ft-line)] ring-1 ring-[var(--ft-line)] backdrop-blur-md inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[var(--ft-fg)]" /> Connections Vault
              </span>
              <span className="px-3 py-1.5 rounded-full bg-[var(--ft-surface)] border border-[var(--ft-line)] ring-1 ring-[var(--ft-line)] backdrop-blur-md inline-flex items-center gap-1.5">
                <Network className="w-3.5 h-3.5 text-[var(--ft-accent)]" /> People Connect Map
              </span>
              <span className="px-3 py-1.5 rounded-full bg-[var(--ft-surface)] border border-[var(--ft-line)] ring-1 ring-[var(--ft-line)] backdrop-blur-md inline-flex items-center gap-1.5">
                <CalendarDays className="w-3.5 h-3.5 text-[var(--ft-vermilion)]" /> Events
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
                href="#exchange"
                onClick={(e) => {
                  e.preventDefault();
                  document.getElementById('exchange')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-1.5 font-mono-tech text-[11px] text-[var(--ft-fg-muted)] hover:text-[var(--ft-accent)] transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent)] rounded-md"
              >
                <ArrowDown className="w-3.5 h-3.5" />
                See how connecting works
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

        {/* FACE-TO-FACE EXCHANGE ANIMATION */}
        <FaceToFaceStory />

        {/* FEATURES SECTION */}
        <RevealSection id="features" className="py-10 sm:py-16 scroll-mt-24 space-y-8">
          <div className="max-w-xl space-y-2">
            <p className="font-mono-tech text-xs uppercase tracking-[0.2em] text-[var(--ft-accent)]">
              What&apos;s inside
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
        <section>
          <TaglineReveal />
        </section>

        {/* FINAL CTA */}
        <RevealSection className="py-10 sm:py-16">
          <div className="rounded-3xl bg-[var(--ft-surface)] backdrop-blur-xl backdrop-saturate-150 border border-[var(--ft-line)] ring-1 ring-[var(--ft-line)] shadow-[0_16px_38px_rgba(20,20,19,0.08)] p-6 sm:p-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="space-y-2 max-w-lg">
              <div className="inline-flex items-center gap-1.5 font-mono-tech text-[11px] text-[var(--ft-accent)]">
                <Smartphone className="w-3.5 h-3.5" />
                <span>Ready when you are</span>
              </div>
              <h2
                className="font-display text-3xl sm:text-4xl leading-tight"
                style={{ textWrap: 'balance' }}
              >
                Walk into your next event ready
              </h2>
              <p className="text-sm text-[var(--ft-fg-muted)] leading-relaxed">
                Build your profile card in a minute, add the events you&apos;re attending, and
                you&apos;re set before the doors open.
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

        {/* MORE FEATURES COMING */}
        <div className="flex flex-col items-center text-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ft-surface)] border border-[var(--ft-line)] ring-1 ring-[var(--ft-line)] backdrop-blur-md px-3 py-1 font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[var(--ft-accent)]">
            <Rocket className="w-3.5 h-3.5" /> More features coming
          </span>
          <p className="font-display text-2xl sm:text-3xl tracking-tight">
            Stay connected with
          </p>
        </div>
      </main>

      <footer
        ref={footerRef}
        className="relative z-10 w-full pb-5 pt-0 text-[var(--ft-fg-muted)]"
      >
        <div
          ref={wordmarkWrapRef}
          className="ft-wordmark-wrap -mt-2 sm:-mt-3 select-none"
          aria-hidden="true"
        >
          <div ref={wordmarkRef} className="ft-wordmark">
            connect
          </div>
        </div>
        <div className="mx-auto mt-2 flex w-full max-w-5xl items-center justify-between gap-x-4 px-5 sm:mt-3 sm:px-8">
          <a
            href="https://github.com/riteshgharat/connect"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open source on GitHub"
            title="Open source on GitHub"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--ft-fg-muted)] hover:text-[var(--ft-accent)] transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent)]"
          >
            <Github className="w-4 h-4" aria-hidden="true" />
          </a>
          <a
            href="https://riteshgharat.me"
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono-tech text-[11px] sm:text-xs tracking-wider text-[var(--ft-fg-muted)] hover:text-[var(--ft-accent)] transition-colors duration-200 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent)]"
          >
            by rit :)
          </a>
        </div>
      </footer>
    </div>
  );
}
