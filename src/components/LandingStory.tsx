import { useEffect, useRef, useState } from 'react';
import { Nfc, ScanLine, UserCheck } from 'lucide-react';

/* -------------------------------------------------------------------------- */
/*  Face-to-face exchange story                                               */
/*  Two painted hands holding phones glide in from the screen edges and meet */
/*  as the user scrolls (scroll-scrubbed parallax, no looping animation).     */
/*  Desktop: heading + hands + one-by-one steps share one pinned stage.      */
/*  Mobile: normal heading text after the hero, a full-screen hand parallax  */
/*  page, then compact steps that reveal one by one in normal flow.          */
/* -------------------------------------------------------------------------- */

const STEPS = [
  {
    label: '01 · Tap',
    detail: 'Tap phones via Android NFC',
    Icon: Nfc,
    iconClass: 'bg-[var(--ft-accent-soft)] text-[var(--ft-accent)]',
  },
  {
    label: '02 · Scan',
    detail: "Or scan each other's QR",
    Icon: ScanLine,
    iconClass: 'bg-[var(--ft-accent-soft)] text-[var(--ft-accent)]',
  },
  {
    label: '03 · Unlock',
    detail: 'Both profiles land in your vaults',
    Icon: UserCheck,
    iconClass: 'bg-[var(--ft-success-bg)] text-[var(--ft-success)]',
  },
] as const;

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const MOBILE_QUERY = '(max-width: 767px)';

function StepCards({
  revealed,
  className,
  itemClassName = '',
}: {
  revealed: number;
  className: string;
  itemClassName?: string;
}) {
  return (
    <ol className={className} aria-label="How face-to-face exchange works">
      {STEPS.map(({ label, detail, Icon, iconClass }, index) => (
        <li
          key={label}
          className={`fx-step flex items-start gap-3 rounded-2xl border border-[var(--ft-line)] bg-[var(--ft-surface-raised)]/72 px-3.5 py-3 ${
            itemClassName ? `${itemClassName} ` : ''
          }${revealed > index ? 'is-revealed' : ''}`}
        >
          <span
            className={`fx-step-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${iconClass}`}
          >
            <Icon className="h-4 w-4" />
          </span>
          <span className="min-w-0">
            <span className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[var(--ft-fg-muted)]">
              {label}
            </span>
            <span className="block text-sm font-medium leading-snug">{detail}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function ExchangeHeading({ titleId, reveal }: { titleId: string; reveal?: boolean }) {
  const itemClass = (extra: string) => `${reveal ? 'fx-head-item ' : ''}${extra}`;
  return (
    <div className="max-w-2xl space-y-2">
      <p
        className={itemClass(
          'fx-head-eyebrow font-mono-tech text-xs uppercase tracking-[0.2em] text-[var(--ft-accent)]'
        )}
      >
        Face to face, zero friction
      </p>
      <h2
        id={titleId}
        className={itemClass(
          'fx-head-title font-display text-4xl leading-[1.06] tracking-tight sm:text-5xl'
        )}
        style={{ textWrap: 'balance' }}
      >
        Two phones meet. Both profiles unlock.
      </h2>
      <p
        className={itemClass(
          'fx-head-copy max-w-xl text-sm leading-relaxed text-[var(--ft-fg-muted)] sm:text-base'
        )}
      >
        No handles to type, no requests to chase. Both sides share in the same moment, so the
        exchange is always mutual and every card arrives complete, ready for your vault.
      </p>
    </div>
  );
}

export function FaceToFaceStory() {
  const runwayRef = useRef<HTMLDivElement | null>(null);
  const mobileStepsRef = useRef<HTMLDivElement | null>(null);
  const leftHandRef = useRef<HTMLDivElement | null>(null);
  const rightHandRef = useRef<HTMLDivElement | null>(null);

  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(REDUCED_MOTION).matches
  );
  const [mobile, setMobile] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches
  );
  const [complete, setComplete] = useState(reduced);
  const [revealedSteps, setRevealedSteps] = useState(reduced ? 3 : 0);
  const [mobileSteps, setMobileSteps] = useState(reduced ? 3 : 0);

  // Track the reduced-motion preference live.
  useEffect(() => {
    const mq = window.matchMedia(REDUCED_MOTION);
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Track the mobile breakpoint so layout-specific scroll phases stay in sync.
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY);
    const onChange = () => setMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Scroll-scrubbed hand convergence. Progress is written straight to the
  // hand wrappers via rAF so scrolling stays smooth without React re-renders.
  useEffect(() => {
    if (reduced) {
      setComplete(true);
      setRevealedSteps(3);
      setMobileSteps(3);
      if (leftHandRef.current) leftHandRef.current.style.transform = '';
      if (rightHandRef.current) rightHandRef.current.style.transform = '';
      return;
    }

    const runway = runwayRef.current;
    if (!runway) return;

    let raf = 0;

    const update = () => {
      raf = 0;
      const vh = window.innerHeight || 1;
      const rect = runway.getBoundingClientRect();
      const pinTravel = Math.max(1, (rect.height || vh) - vh);

      const left = leftHandRef.current;
      const right = rightHandRef.current;
      const applyHands = (out: number) => {
        if (!left || !right) return;
        const wrapWidth = left.offsetWidth || window.innerWidth * 0.5;
        const dx = out * (wrapWidth + window.innerWidth * 0.08);
        const dy = out * 22;
        left.style.transform = `translate3d(${(-dx).toFixed(2)}px, ${dy.toFixed(2)}px, 0)`;
        right.style.transform = `translate3d(${dx.toFixed(2)}px, ${(-dy).toFixed(2)}px, 0)`;
      };

      if (mobile) {
        // Mobile: heading text scrolls by in normal flow, then the hand stage
        // pins full screen and the phones travel across it top-to-bottom.
        // The compact steps section below reveals its cards one by one.
        const pinProgress = Math.min(1, Math.max(0, -rect.top / pinTravel));
        const p = Math.min(1, pinProgress / 0.7);
        const eased = 1 - Math.pow(1 - p, 1.3);
        applyHands(1 - eased);
        setComplete(p >= 0.995);

        let steps = 0;
        const stepsSection = mobileStepsRef.current;
        if (stepsSection) {
          const srect = stepsSection.getBoundingClientRect();
          if (srect.top <= vh * 0.86) {
            steps = srect.top <= vh * 0.48 ? 3 : srect.top <= vh * 0.67 ? 2 : 1;
          }
        }
        setMobileSteps(steps);
        return;
      }

      // Desktop: begin as the section rises into the lower half of the screen
      // and meet at 42% of the pinned runway, leaving the rest for the steps.
      const startTop = vh * 0.55;
      const endTop = -pinTravel * 0.42;
      const raw = (startTop - rect.top) / (startTop - endTop);
      const p = Math.min(1, Math.max(0, raw));

      // Slight ease-out so the hands settle gently into their final position.
      const eased = 1 - Math.pow(1 - p, 1.3);
      applyHands(1 - eased);

      const isComplete = raw >= 0.995;
      setComplete(isComplete);

      // After the phones meet, further scrolling inside the pinned runway
      // reveals the three step cards strictly one at a time.
      const pinProgress = -rect.top / pinTravel;
      const steps = !isComplete
        ? 0
        : pinProgress >= 0.8
          ? 3
          : pinProgress >= 0.66
            ? 2
            : pinProgress >= 0.52
              ? 1
              : 0;
      setRevealedSteps(steps);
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
  }, [reduced, mobile]);

  const titleId = mobile ? 'exchange-title-mobile' : 'exchange-title';

  return (
    <section id="exchange" className="relative scroll-mt-24" aria-labelledby={titleId}>
      {/* Mobile: just the heading text in normal flow after the hero. */}
      <div className="fx-mobile-heading mx-auto w-full max-w-5xl pb-4 pt-8">
        <ExchangeHeading titleId="exchange-title-mobile" />
      </div>

      {/* Scroll runway: the stage stays pinned while the hands glide inward. */}
      <div
        ref={runwayRef}
        className="fx-runway relative w-screen"
        style={{ marginLeft: 'calc(50% - 50vw)' }}
      >
        <div className="fx-sticky sticky top-0 h-dvh overflow-x-clip">
          <div className="fx-stack mx-auto flex h-full w-full flex-col justify-center pb-4 pt-16 sm:pt-20">
            {/* Desktop heading reveals once the phones have arrived. */}
            <div
              className={`fx-head fx-head-desktop mx-auto w-full max-w-5xl px-5 sm:px-8 ${
                complete ? 'is-revealed' : ''
              }`}
            >
              <ExchangeHeading titleId="exchange-title" reveal />
            </div>

            {/* Painted hands holding phones - scroll-scrubbed from opposite edges. */}
            <div className="fx-stage-frame mt-4 select-none sm:mt-5">
              <div
                className={`fx-stage ${complete ? 'is-revealed' : ''}`}
                role="img"
                aria-label="Two painted hands holding phones glide in from opposite screen edges as you scroll and meet in the centre to exchange both profiles"
              >
                <div className="fx-meet-glow" aria-hidden="true" />

                <div
                  ref={leftHandRef}
                  className="fx-hand-wrap fx-hand-wrap-l"
                  aria-hidden="true"
                  style={{ transform: 'translate3d(-110%, 22px, 0)' }}
                >
                  <img
                    src="/landing/hand-phone-left.webp"
                    alt=""
                    width={673}
                    height={312}
                    draggable={false}
                    className="fx-hand-img fx-hand-img-left"
                  />
                </div>

                <div
                  ref={rightHandRef}
                  className="fx-hand-wrap fx-hand-wrap-r"
                  aria-hidden="true"
                  style={{ transform: 'translate3d(110%, -22px, 0)' }}
                >
                  <img
                    src="/landing/hand-phone-right.webp"
                    alt=""
                    width={677}
                    height={322}
                    draggable={false}
                    className="fx-hand-img fx-hand-img-right"
                  />
                </div>

                {/* One-shot glass spark where the phones meet. */}
                <div className={`fx-meet-fx ${complete ? 'is-on' : ''}`} aria-hidden="true">
                  <span className="fx-meet-ring fx-meet-ring-1" />
                  <span className="fx-meet-ring fx-meet-ring-2" />
                  <svg className="fx-meet-star" viewBox="0 0 64 64">
                    <circle cx="32" cy="32" r="16" fill="rgba(245, 158, 11, 0.18)" />
                    <path
                      d="M 32 10 V 24 M 32 40 V 54 M 10 32 H 24 M 40 32 H 54"
                      fill="none"
                      stroke="#E59A2F"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                    <circle cx="32" cy="32" r="4.5" fill="#1D4ED8" fillOpacity="0.9" />
                  </svg>
                </div>
              </div>
            </div>

            {/* Desktop: step cards reveal one at a time on further scroll. */}
            <div className="fx-steps-wrap fx-steps-wrap-desktop mx-auto mt-4 w-full max-w-5xl px-5 sm:mt-5 sm:px-8">
              <StepCards
                revealed={revealedSteps}
                className="fx-steps grid gap-2 sm:grid-cols-3 sm:gap-3"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Mobile: compact steps section in normal flow, revealed one by one. */}
      <div
        ref={mobileStepsRef}
        className="fx-mobile-steps-section mx-auto w-full max-w-md pb-12 pt-4"
      >
        <StepCards
          revealed={mobileSteps}
          className="fx-steps fx-mobile-steps grid gap-3"
          itemClassName="fx-mobile-step"
        />
      </div>
    </section>
  );
}
