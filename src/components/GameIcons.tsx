import type { GameId, MemorySymbolId } from '../types';

export function BrainRushLogo({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <span className="inline-flex items-center gap-2.5 select-none">
        <svg viewBox="0 0 36 36" className="w-8 h-8 shrink-0" aria-hidden="true">
          <defs>
            <linearGradient id="brMiniGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#22D3EE" />
              <stop offset="52%" stopColor="#A78BFA" />
              <stop offset="100%" stopColor="#E879F9" />
            </linearGradient>
          </defs>
          <rect
            x="2"
            y="2"
            width="32"
            height="32"
            rx="10"
            fill="#0F152B"
            stroke="url(#brMiniGrad)"
            strokeWidth="2.2"
          />
          <path
            d="M20.5 7.5 11.5 19.5h6.2l-2.2 9 9-12h-6.2l2.2-9Z"
            fill="url(#brMiniGrad)"
          />
        </svg>
        <span className="font-display text-lg font-extrabold tracking-tight text-[#F4F7FF] whitespace-nowrap">
          BRAIN <span className="text-[#22D3EE]">RUSH</span>
        </span>
      </span>
    );
  }

  return (
    <div className="inline-flex flex-col items-center select-none">
      <svg
        viewBox="0 0 560 132"
        className="w-[310px] sm:w-[440px] md:w-[520px] h-auto drop-shadow-[0_12px_36px_rgba(34,211,238,0.25)]"
        role="img"
        aria-label="BRAIN RUSH"
      >
        <defs>
          <linearGradient id="brWordGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#F4F7FF" />
            <stop offset="48%" stopColor="#67E8F9" />
            <stop offset="100%" stopColor="#E879F9" />
          </linearGradient>
          <linearGradient id="brBoltGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FACC15" />
            <stop offset="55%" stopColor="#FB923C" />
            <stop offset="100%" stopColor="#E879F9" />
          </linearGradient>
          <filter id="brNeonGlow" x="-20%" y="-30%" width="140%" height="160%">
            <feGaussianBlur stdDeviation="4.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Emblem frame */}
        <path
          d="M52 28h456l18 22v40l-18 22H52L34 90V50Z"
          fill="#0B1022"
          fillOpacity="0.65"
          stroke="url(#brWordGrad)"
          strokeOpacity="0.4"
          strokeWidth="1.5"
        />

        {/* Lightning crest accent seated cleanly in the top center notch */}
        <path
          d="M286 4l-14 21h10l-4 14 16-22h-10l2-13Z"
          fill="url(#brBoltGrad)"
          filter="url(#brNeonGlow)"
        />

        {/* Subtle geometric side ticks */}
        <line x1="66" y1="70" x2="88" y2="70" stroke="#22D3EE" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="472" y1="70" x2="494" y2="70" stroke="#E879F9" strokeWidth="2.5" strokeLinecap="round" />

        {/* Main display wordmark */}
        <text
          x="280"
          y="91"
          textAnchor="middle"
          fontFamily="Outfit, sans-serif"
          fontWeight="800"
          fontSize="68"
          letterSpacing="5"
          fill="url(#brWordGrad)"
        >
          BRAIN RUSH
        </text>
      </svg>
    </div>
  );
}

export function GameEmblem({ gameId, className = 'w-14 h-14' }: { gameId: GameId; className?: string }) {
  if (gameId === 'bubble') {
    return (
      <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
        <defs>
          <radialGradient id="bubMain" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#E0F2FE" />
            <stop offset="40%" stopColor="#22D3EE" />
            <stop offset="100%" stopColor="#1D4ED8" />
          </radialGradient>
          <radialGradient id="bubGold" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#FEF9C3" />
            <stop offset="50%" stopColor="#FBBF24" />
            <stop offset="100%" stopColor="#D97706" />
          </radialGradient>
        </defs>
        <circle cx="26" cy="36" r="19" fill="url(#bubMain)" stroke="#67E8F9" strokeWidth="1.5" />
        <ellipse cx="19" cy="28" rx="6" ry="3.5" transform="rotate(-30 19 28)" fill="#FFFFFF" fillOpacity="0.65" />
        <circle cx="46" cy="20" r="11" fill="url(#bubGold)" stroke="#FEF08A" strokeWidth="1.5" />
        <ellipse cx="42" cy="15.5" rx="3.4" ry="2" transform="rotate(-30 42 15.5)" fill="#FFFFFF" fillOpacity="0.72" />
        <circle cx="47" cy="46" r="6" fill="#38BDF8" fillOpacity="0.75" />
      </svg>
    );
  }

  if (gameId === 'memory') {
    return (
      <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
        <g transform="rotate(-12 24 34)">
          <rect x="10" y="14" width="28" height="38" rx="6" fill="#1E1B4B" stroke="#A78BFA" strokeWidth="2" />
          <path d="M24 25l6 8-6 8-6-8 6-8Z" fill="#A78BFA" fillOpacity="0.65" />
        </g>
        <g transform="rotate(9 40 32)">
          <rect x="26" y="12" width="28" height="38" rx="6" fill="#2E1065" stroke="#E879F9" strokeWidth="2.2" />
          <path d="M40 21l3.1 6.4 7 .9-5.1 4.9 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-4.9 7-.9L40 21Z" fill="#F0ABFC" />
        </g>
      </svg>
    );
  }

  if (gameId === 'reflex') {
    return (
      <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
        <circle cx="32" cy="32" r="24" fill="#06281E" stroke="#34D399" strokeWidth="2.5" />
        <circle cx="32" cy="32" r="17" fill="none" stroke="#34D399" strokeOpacity="0.35" strokeDasharray="4 4" strokeWidth="2" />
        <path d="M36 14L22 34h10l-4 16 14-20H32l4-16Z" fill="#6EE7B7" stroke="#ECFDF5" strokeWidth="1" strokeLinejoin="round" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect x="8" y="10" width="48" height="44" rx="12" fill="#2B1406" stroke="#FB923C" strokeWidth="2.2" />
      <path d="M18 24h12M24 18v12" stroke="#FACC15" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M37 24h10" stroke="#FB923C" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M20 39l8 8m0-8l-8 8" stroke="#FDBA74" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="42" cy="39" r="2" fill="#FACC15" />
      <path d="M37 43h10" stroke="#FACC15" strokeWidth="2.8" strokeLinecap="round" />
      <circle cx="42" cy="47" r="2" fill="#FACC15" />
    </svg>
  );
}

export function MemorySymbolSvg({
  symbol,
  color,
  className = 'w-8 h-8 sm:w-10 sm:h-10',
}: {
  symbol: MemorySymbolId;
  color: string;
  className?: string;
}) {
  const common = {
    viewBox: '0 0 40 40',
    className,
    'aria-hidden': true as const,
  };

  switch (symbol) {
    case 'bolt':
      return (
        <svg {...common}>
          <path d="M23 4L9 22h10l-2 14 14-18H21l2-14Z" fill={color} stroke="#0F172A" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      );
    case 'diamond':
      return (
        <svg {...common}>
          <path d="M20 4l13 16-13 16L7 20 20 4Z" fill={color} stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="1.5" />
          <path d="M20 9l7 11-7 11-7-11 7-11Z" fill="#FFFFFF" fillOpacity="0.25" />
        </svg>
      );
    case 'planet':
      return (
        <svg {...common}>
          <circle cx="20" cy="20" r="10" fill={color} />
          <ellipse cx="20" cy="20" rx="17" ry="5.5" transform="rotate(-22 20 20)" fill="none" stroke="#F4F7FF" strokeWidth="2.4" />
        </svg>
      );
    case 'heart':
      return (
        <svg {...common}>
          <path d="M20 34s-13-7.6-13-17.2A7.2 7.2 0 0 1 20 12a7.2 7.2 0 0 1 13 4.8C33 26.4 20 34 20 34Z" fill={color} />
        </svg>
      );
    case 'crown':
      return (
        <svg {...common}>
          <path d="M6 29l2-16 8 7 4-10 4 10 8-7 2 16H6Z" fill={color} stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="1.2" strokeLinejoin="round" />
          <rect x="6" y="30" width="28" height="4" rx="2" fill={color} />
        </svg>
      );
    case 'rocket':
      return (
        <svg {...common}>
          <path d="M20 5c6 5 8 12 8 20l5 5-7 1-3-3h-6l-3 3-7-1 5-5c0-8 2-15 8-20Z" fill={color} />
          <circle cx="20" cy="18" r="3.5" fill="#0B1022" />
          <path d="M17 31l3 5 3-5" fill="#FACC15" />
        </svg>
      );
    case 'star':
      return (
        <svg {...common}>
          <path d="M20 4l4.8 9.9 10.9 1.5-7.9 7.6 1.9 10.8L20 28.6l-9.7 5.2 1.9-10.8-7.9-7.6 10.9-1.5L20 4Z" fill={color} />
        </svg>
      );
    case 'flame':
      return (
        <svg {...common}>
          <path d="M21 5c5 6 10 10 10 18a11 11 0 1 1-22 0c0-5 3-9 6-12 0 4 2 6 4 6-1-4 0-9 2-12Z" fill={color} />
          <path d="M20 33a5 5 0 0 1-5-5c0-3 2-5 5-8 3 3 5 5 5 8a5 5 0 0 1-5 5Z" fill="#FEF08A" />
        </svg>
      );
    case 'prism':
      return (
        <svg {...common}>
          <path d="M20 6L35 32H5L20 6Z" fill={color} fillOpacity="0.88" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M20 6l5 26H5L20 6Z" fill="#FFFFFF" fillOpacity="0.18" />
        </svg>
      );
    case 'moon':
      return (
        <svg {...common}>
          <path d="M27.5 26.8A12 12 0 0 1 14 11a12 12 0 1 0 13.5 15.8Z" fill={color} />
        </svg>
      );
    case 'target':
      return (
        <svg {...common}>
          <circle cx="20" cy="20" r="14" fill="none" stroke={color} strokeWidth="3" />
          <circle cx="20" cy="20" r="8" fill="none" stroke={color} strokeWidth="2.8" />
          <circle cx="20" cy="20" r="3.5" fill="#F4F7FF" />
        </svg>
      );
    case 'wave':
      return (
        <svg {...common}>
          <path d="M5 17c4-6 8-6 12 0s8 6 12 0 4-3 6-1" fill="none" stroke={color} strokeWidth="3.8" strokeLinecap="round" />
          <path d="M5 26c4-6 8-6 12 0s8 6 12 0 4-3 6-1" fill="none" stroke="#F4F7FF" strokeOpacity="0.7" strokeWidth="3.2" strokeLinecap="round" />
        </svg>
      );
  }
}
