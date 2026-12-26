/**
 * Layered lanyard strap + brushed-chrome swivel lobster clasp
 * with true gravity hanging contact on the slot's top lip.
 *
 * Coordinate frame (viewBox 0 0 116 140, centered at x = 58):
 *  - Ribbon top:        y = 0
 *  - Rivet:             y = 22
 *  - D-ring bail:       y = 33..60
 *  - Swivel joint:      y = 54..65.5   (exact pivot at y = 60 => -32px from card top)
 *  - Clasp body:        y = 65.5..84.5
 *  - Card top edge:     y = 92         (matches mt-[28px] + 64px ribbon & -top-[92px])
 *  - Transparent slot:  y = 110..124   (62px wide x 14px tall)
 *  - Hook U-bend apex:  y = 118.2      (bottom outer edge 120.9 < 124 bottom lip)
 */

function ClaspDefs({ p }: { p: string }) {
  return (
    <defs>
      <pattern
        id={`${p}-weave`}
        width="5"
        height="5"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(34)"
      >
        <line x1="0" y1="0" x2="0" y2="5" stroke="rgba(255,255,255,0.2)" strokeWidth="1.2" />
        <line x1="2.5" y1="0" x2="2.5" y2="5" stroke="rgba(0,0,0,0.2)" strokeWidth="1.0" />
      </pattern>

      <linearGradient id={`${p}-ribbon-shade`} x1="39" y1="0" x2="77" y2="0" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="rgba(0,0,0,0.34)" />
        <stop offset="16%" stopColor="rgba(255,255,255,0.18)" />
        <stop offset="48%" stopColor="rgba(255,255,255,0.02)" />
        <stop offset="82%" stopColor="rgba(0,0,0,0.10)" />
        <stop offset="100%" stopColor="rgba(0,0,0,0.38)" />
      </linearGradient>

      <linearGradient id={`${p}-hem-ao`} x1="0" y1="30" x2="0" y2="39" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="rgba(0,0,0,0)" />
        <stop offset="100%" stopColor="rgba(0,0,0,0.38)" />
      </linearGradient>

      <linearGradient id={`${p}-chrome`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#0F172A" />
        <stop offset="18%" stopColor="#64748B" />
        <stop offset="34%" stopColor="#F8FAFC" />
        <stop offset="52%" stopColor="#CBD5E1" />
        <stop offset="72%" stopColor="#1E293B" />
        <stop offset="88%" stopColor="#E2E8F0" />
        <stop offset="100%" stopColor="#0F172A" />
      </linearGradient>

      <linearGradient id={`${p}-body-chrome`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#E2E8F0" />
        <stop offset="28%" stopColor="#FFFFFF" />
        <stop offset="56%" stopColor="#94A3B8" />
        <stop offset="82%" stopColor="#475569" />
        <stop offset="100%" stopColor="#0F172A" />
      </linearGradient>

      <linearGradient id={`${p}-wire`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#0F172A" />
        <stop offset="24%" stopColor="#E2E8F0" />
        <stop offset="48%" stopColor="#475569" />
        <stop offset="72%" stopColor="#F8FAFC" />
        <stop offset="100%" stopColor="#0F172A" />
      </linearGradient>

      <linearGradient id={`${p}-chrome-back`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#090D16" />
        <stop offset="35%" stopColor="#475569" />
        <stop offset="60%" stopColor="#94A3B8" />
        <stop offset="100%" stopColor="#0F172A" />
      </linearGradient>

      <linearGradient id={`${p}-chrome-v`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#F8FAFC" />
        <stop offset="28%" stopColor="#64748B" />
        <stop offset="56%" stopColor="#0F172A" />
        <stop offset="80%" stopColor="#E2E8F0" />
        <stop offset="100%" stopColor="#334155" />
      </linearGradient>

      <radialGradient id={`${p}-rivet`} cx="35%" cy="30%" r="70%">
        <stop offset="0%" stopColor="#FFFFFF" />
        <stop offset="38%" stopColor="#E2E8F0" />
        <stop offset="72%" stopColor="#475569" />
        <stop offset="100%" stopColor="#0F172A" />
      </radialGradient>

      <filter id={`${p}-soft-shadow`} filterUnits="userSpaceOnUse" x="0" y="0" width="116" height="140">
        <feGaussianBlur stdDeviation="2.4" />
      </filter>
      <filter id={`${p}-ambient-shadow`} filterUnits="userSpaceOnUse" x="0" y="0" width="116" height="140">
        <feGaussianBlur stdDeviation="1.5" />
      </filter>

      {/* Rear gate strictly behind card & inside slot (y >= 92) */}
      <clipPath id={`${p}-behind-card-clip`}>
        <rect x="0" y="92" width="116" height="48" />
      </clipPath>

      {/* Keeps right spine in front of card strip, while clipping left return behind slot top lip (y = 110) */}
      <clipPath id={`${p}-hook-return-clip`}>
        <rect x="0" y="110" width="58.5" height="22" />
        <rect x="57" y="0" width="59" height="140" />
      </clipPath>

      {/* Cast shadow strictly on solid card strip above slot (y = 92..110) */}
      <clipPath id={`${p}-card-strip-clip`}>
        <rect x="0" y="92" width="116" height="18" />
      </clipPath>

      {/* Left spring-gate visible only above card top edge (y <= 92.2) */}
      <clipPath id={`${p}-above-card-clip`}>
        <rect x="0" y="0" width="116" height="92.2" />
      </clipPath>
    </defs>
  );
}

/** Upper twill-woven lanyard ribbon + silver snap rivet + wide triangular chrome D-ring */
export function LanyardRibbon({
  accentColor = '#1D4ED8',
  extendedHeight = 0,
  label,
}: {
  accentColor?: string;
  extendedHeight?: number;
  label?: string;
}) {
  const totalHeight = 64 + extendedHeight;
  const strapTop = -extendedHeight;
  const labelCenterY = -78;

  return (
    <div className="relative flex flex-col items-center">
      {/* Hidden anchor bleed tucked under TopNavbar so swinging never exposes a top seam */}
      {extendedHeight === 0 && (
        <div
          style={{ backgroundColor: accentColor }}
          className="w-[38px] h-6 -mt-6 pointer-events-none"
        />
      )}
      <svg
        width="116"
        height={totalHeight}
        viewBox={`0 ${strapTop} 116 ${totalHeight}`}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={extendedHeight > 0 ? { marginTop: `${-extendedHeight}px` } : undefined}
        className="pointer-events-none select-none block drop-shadow-[0_6px_10px_rgba(0,0,0,0.24)]"
      >
        <ClaspDefs p="ly3-rib" />
        {/* Wide triangular D-ring bail matching reference */}
        <path
          d="M40 33.5C33 35.8 32 42.2 36.8 47.4L50.8 59.6C53.6 61.8 62.4 61.8 65.2 59.6L79.2 47.4C84 42.2 83 35.8 76 33.5Z"
          stroke="#0F172A"
          strokeWidth="5.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M40 33.5C33 35.8 32 42.2 36.8 47.4L50.8 59.6C53.6 61.8 62.4 61.8 65.2 59.6L79.2 47.4C84 42.2 83 35.8 76 33.5Z"
          stroke="url(#ly3-rib-wire)"
          strokeWidth="4.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M40.5 34.4C34.6 36.6 33.8 42.2 38 46.8L51.5 58.4C54 60.3 62 60.3 64.5 58.4L78 46.8C82.2 42.2 81.4 36.6 75.5 34.4"
          stroke="rgba(255,255,255,0.75)"
          strokeWidth="1.0"
          strokeLinecap="round"
        />
        {/* Woven ribbon */}
        <path
          d={`M39 ${strapTop}H77V34C77 36.2 75.2 38 73 38H43C40.8 38 39 36.2 39 34V${strapTop}Z`}
          fill={accentColor}
        />
        <path
          d={`M39 ${strapTop}H77V34C77 36.2 75.2 38 73 38H43C40.8 38 39 36.2 39 34V${strapTop}Z`}
          fill="url(#ly3-rib-weave)"
        />
        <path
          d={`M39 ${strapTop}H77V34C77 36.2 75.2 38 73 38H43C40.8 38 39 36.2 39 34V${strapTop}Z`}
          fill="url(#ly3-rib-ribbon-shade)"
        />
        <path d="M39 30H77V34C77 36.2 75.2 38 73 38H43C40.8 38 39 36.2 39 34V30Z" fill="url(#ly3-rib-hem-ao)" />
        <line
          x1="42.5"
          y1={strapTop}
          x2="42.5"
          y2="36"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="0.9"
          strokeDasharray="2.5 2.5"
        />
        <line
          x1="73.5"
          y1={strapTop}
          x2="73.5"
          y2="36"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="0.9"
          strokeDasharray="2.5 2.5"
        />
        <line x1="39.5" y1="31.5" x2="76.5" y2="31.5" stroke="rgba(0,0,0,0.24)" strokeWidth="0.9" />
        {/* Woven vertical wordmark on extended strap */}
        {label && extendedHeight >= 100 && (
          <g transform={`translate(58 ${labelCenterY}) rotate(-90)`}>
            <text
              x="0"
              y="0"
              textAnchor="middle"
              dominantBaseline="central"
              fill="#FFFFFF"
              fillOpacity="0.95"
              fontFamily="'IBM Plex Mono', ui-monospace, monospace"
              fontSize="13.5"
              fontWeight="600"
              letterSpacing="0.22em"
            >
              {label}
            </text>
          </g>
        )}
        {/* Silver snap rivet */}
        <circle cx="58.4" cy="22.8" r="5.1" fill="rgba(0,0,0,0.34)" />
        <circle cx="58" cy="21.6" r="4.6" fill="url(#ly3-rib-rivet)" stroke="#1E293B" strokeWidth="0.65" />
        <circle cx="56.6" cy="20.1" r="1.3" fill="rgba(255,255,255,0.92)" />
      </svg>
    </div>
  );
}

/**
 * BACK LAYER (z-0, strictly BEHIND the card).
 * Left spring-gate runs behind the top strip (y=92..110) and emerges inside
 * the UPPER half of the slot (y=110..118) to meet the hook's U-bend.
 */
export function LanyardBackHook({ shiftX = 0 }: { shiftX?: number }) {
  return (
    <svg
      width="116"
      height="140"
      viewBox="0 0 116 140"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{
        transform: `translateX(${shiftX}px)`,
        willChange: 'transform',
      }}
      className="pointer-events-none select-none block"
    >
      <ClaspDefs p="ly3-back" />
      <g clipPath="url(#ly3-back-behind-card-clip)">
        <path
          d="M49.4 91.5C48.8 100 49.4 109.5 51.4 114.2C52.8 117.2 55.2 118.2 58 118.2"
          stroke="#0F172A"
          strokeWidth="5.0"
          strokeLinecap="round"
        />
        <path
          d="M49.4 91.5C48.8 100 49.4 109.5 51.4 114.2C52.8 117.2 55.2 118.2 58 118.2"
          stroke="url(#ly3-back-chrome-back)"
          strokeWidth="3.8"
          strokeLinecap="round"
        />
        <path
          d="M50.6 110.5C51.4 113.8 53.4 116.5 56.5 117.3"
          stroke="rgba(226,232,240,0.48)"
          strokeWidth="0.95"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

/**
 * FRONT LAYER (z-20, IN FRONT of the card).
 * Swivel collar + cast trapezoidal lobster body + thumb lever + front J-hook
 * hugging the slot's top lip (y=110..118.2), leaving y=121..124 open below.
 */
export function LanyardFrontClasp() {
  return (
    <svg
      width="116"
      height="140"
      viewBox="0 0 116 140"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="pointer-events-none select-none block"
    >
      <ClaspDefs p="ly3-front" />

      {/* Subtle ambient shadow behind swivel & body */}
      <g filter="url(#ly3-front-ambient-shadow)" opacity="0.26">
        <rect x="51.5" y="57.5" width="14" height="6" rx="2.5" fill="#000" />
        <path d="M53.5 67H64L67 86H51Z" fill="#000" />
      </g>

      {/* Soft cast shadow strictly on solid card strip (y = 92..110) */}
      <g clipPath="url(#ly3-front-card-strip-clip)">
        <g filter="url(#ly3-front-soft-shadow)">
          <path
            d="M66.2 91C67.4 97 67.4 104 66 110.2"
            stroke="rgba(15,23,42,0.42)"
            strokeWidth="5.8"
            strokeLinecap="round"
          />
        </g>
      </g>

      {/* Swivel cap & barrel collar locked onto D-ring bottom (centered at y = 60) */}
      <rect x="54.2" y="53.6" width="7.6" height="3.2" rx="1.4" fill="url(#ly3-front-chrome)" stroke="#0F172A" strokeWidth="0.6" />
      <rect x="50.8" y="56.6" width="14.4" height="5.6" rx="2.6" fill="url(#ly3-front-chrome)" stroke="#0F172A" strokeWidth="0.65" />
      <rect x="51.4" y="57.6" width="13.2" height="1.1" rx="0.5" fill="rgba(255,255,255,0.68)" />
      <rect x="52.8" y="62.2" width="10.4" height="3.6" rx="1.5" fill="url(#ly3-front-chrome-v)" stroke="#0F172A" strokeWidth="0.6" />

      {/* Ergonomic right thumb trigger protruding from clasp housing */}
      <path
        d="M64.2 76.2H70.4C72.2 76.2 72.8 77.6 72.4 79.1C72.1 80.3 71 80.9 69.6 80.9H64.8"
        fill="url(#ly3-front-chrome-v)"
        stroke="#0F172A"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
      <line x1="65.6" y1="77.4" x2="70.8" y2="77.4" stroke="rgba(255,255,255,0.75)" strokeWidth="0.9" strokeLinecap="round" />

      {/* LEFT SPRING-GATE ARM: descends from clasp body and ducks BEHIND card at y = 92 */}
      <g clipPath="url(#ly3-front-above-card-clip)">
        <path
          d="M52.4 81.5C51 85 50 88.6 49.4 92.6"
          stroke="#0F172A"
          strokeWidth="4.2"
          strokeLinecap="butt"
        />
        <path
          d="M52.4 81.5C51 85 50 88.6 49.4 92.6"
          stroke="url(#ly3-front-chrome-v)"
          strokeWidth="3.0"
          strokeLinecap="butt"
        />
        <path
          d="M51.8 82.6C50.7 85.8 49.9 88.8 49.5 91.5"
          stroke="rgba(255,255,255,0.65)"
          strokeWidth="0.85"
          strokeLinecap="round"
        />
      </g>
      {/* Occlusion shadow where left gate slips behind card top edge */}
      <line
        x1="47.2"
        y1="92.2"
        x2="51.6"
        y2="92.2"
        stroke="rgba(15,23,42,0.42)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />

      {/* RIGHT FORGED J-HOOK SPINE: wraps IN FRONT over top strip -> tight U-bend inside upper slot -> tucks BEHIND top lip */}
      <g clipPath="url(#ly3-front-hook-return-clip)">
        <path
          d="M63.4 81.5C65.8 90.5 66.2 103.5 64.4 111.8C63.4 116.2 60.8 118.2 57.6 118.2C54.2 118.2 51.6 115.6 50.4 109.5"
          stroke="#0F172A"
          strokeWidth="5.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <path
          d="M63.4 81.5C65.8 90.5 66.2 103.5 64.4 111.8C63.4 116.2 60.8 118.2 57.6 118.2C54.2 118.2 51.6 115.6 50.4 109.5"
          stroke="url(#ly3-front-chrome)"
          strokeWidth="4.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <path
          d="M63.1 83.2C65 91.5 65.2 103.5 63.5 111.2C62.6 115 60.4 116.9 57.7 116.9"
          stroke="rgba(255,255,255,0.88)"
          strokeWidth="1.15"
          strokeLinecap="round"
          fill="none"
        />
      </g>

      {/* Solid cast trapezoidal lobster clasp housing (overlays top of gate & hook spine cleanly) */}
      <path
        d="M52.8 65.6H63.2L65.8 83.6C65.9 84.4 65.3 85 64.5 85H62.8C61.8 82.6 59.8 81.4 57.6 81.4C55.4 81.4 53.6 82.5 52.6 84.5H50.4C49.6 84.5 49.1 83.8 49.2 83L52.8 65.6Z"
        fill="url(#ly3-front-body-chrome)"
        stroke="#0F172A"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
      {/* Crisp vertical specular bevel on housing */}
      <path
        d="M54.2 67.2L51.8 82.4"
        stroke="rgba(255,255,255,0.8)"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M62.1 67.2L64.1 82.6"
        stroke="rgba(15,23,42,0.35)"
        strokeWidth="1.1"
        strokeLinecap="round"
      />

      {/* Contact occlusion where front hook presses against slot's top lip */}
      <line
        x1="62"
        y1="110.1"
        x2="66.6"
        y2="110.1"
        stroke="rgba(0,0,0,0.45)"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}