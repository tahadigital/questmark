import { useId } from 'react';
import type { StreakBadgeTier } from '../../core/types';
import './streak.css';

export interface StreakBadgeCrestProps {
  tier: StreakBadgeTier;
  size?: number;
  animated?: boolean;
  locked?: boolean;
  className?: string;
}

const SHIELD_PATH =
  'M60 9 L98 22.5 C100.5 23.4 102 25.8 102 28.4 V57 C102 82.8 82.8 101.6 61.9 109.7 C60.7 110.2 59.3 110.2 58.1 109.7 C37.2 101.6 18 82.8 18 57 V28.4 C18 25.8 19.5 23.4 22 22.5 Z';

const SHIELD_INNER_PATH =
  'M60 15.5 L92.5 27.2 C94.2 27.8 95.3 29.4 95.3 31.2 V56.5 C95.3 78.6 78.8 94.8 60 102.3 C41.2 94.8 24.7 78.6 24.7 56.5 V31.2 C24.7 29.4 25.8 27.8 27.5 27.2 Z';

const OCTAGON_PATH =
  'M41.5 11 H78.5 L105 37.5 V74.5 L78.5 101 H41.5 L15 74.5 V37.5 Z';

const OCTAGON_INNER_PATH =
  'M44 17.5 H76 L98.5 40 V72 L76 94.5 H44 L21.5 72 V40 Z';

const HEXAGON_PATH =
  'M60 8 L103 32.5 V81.5 L60 106 L17 81.5 V32.5 Z';

const HEXAGON_INNER_PATH =
  'M60 15.5 L96.2 36.2 V77.8 L60 98.5 L23.8 77.8 V36.2 Z';

const DECAGON_PATH =
  'M60 8 L88.2 17.2 L105.6 41.2 L105.6 70.8 L88.2 94.8 L60 104 L31.8 94.8 L14.4 70.8 L14.4 41.2 L31.8 17.2 Z';

const DECAGON_INNER_PATH =
  'M60 15 L83.8 22.7 L98.6 43 L98.6 69 L83.8 89.3 L60 97 L36.2 89.3 L21.4 69 L21.4 43 L36.2 22.7 Z';

const APEX_SHIELD_PATH =
  'M60 6 L101 24 L106 58 L84 95 L60 109 L36 95 L14 58 L19 24 Z';

const APEX_INNER_PATH =
  'M60 13.5 L94.2 28.6 L98.5 57.5 L79.8 89.2 L60 101 L40.2 89.2 L21.5 57.5 L25.8 28.6 Z';

function renderFrameShape(
  iconKey: StreakBadgeTier['iconKey'],
  isStarter: boolean,
  mainGradId: string,
  rimGradId: string,
  innerGradId: string,
  glossId: string,
  clipId: string,
) {
  if (isStarter || iconKey === 'spark') {
    return (
      <>
        <defs>
          <clipPath id={clipId}>
            <circle cx="60" cy="56" r="46" />
          </clipPath>
        </defs>
        <circle cx="60" cy="56" r="48" fill={`url(#${rimGradId})`} />
        <circle cx="60" cy="56" r="44.5" fill={`url(#${mainGradId})`} />
        <circle
          cx="60"
          cy="56"
          r="38"
          fill={`url(#${innerGradId})`}
          stroke="rgba(255,255,255,0.34)"
          strokeWidth="1.25"
        />
        <g clipPath={`url(#${clipId})`}>
          <ellipse cx="60" cy="24" rx="46" ry="26" fill={`url(#${glossId})`} />
        </g>
        <circle
          cx="60"
          cy="56"
          r="46.5"
          fill="none"
          stroke="rgba(255,255,255,0.42)"
          strokeWidth="1.1"
        />
      </>
    );
  }

  if (iconKey === 'bronze') {
    return (
      <>
        <defs>
          <clipPath id={clipId}>
            <path d={SHIELD_PATH} />
          </clipPath>
        </defs>
        <path d={SHIELD_PATH} fill={`url(#${rimGradId})`} />
        <path
          d={SHIELD_PATH}
          fill={`url(#${mainGradId})`}
          transform="translate(60 58) scale(0.945) translate(-60 -58)"
        />
        <path
          d={SHIELD_INNER_PATH}
          fill={`url(#${innerGradId})`}
          stroke="rgba(255,255,255,0.35)"
          strokeWidth="1.3"
        />
        <g clipPath={`url(#${clipId})`}>
          <ellipse cx="60" cy="24" rx="48" ry="25" fill={`url(#${glossId})`} />
        </g>
        <path
          d={SHIELD_PATH}
          fill="none"
          stroke="rgba(255,255,255,0.42)"
          strokeWidth="1.2"
        />
      </>
    );
  }

  if (iconKey === 'silver') {
    return (
      <>
        <defs>
          <clipPath id={clipId}>
            <path d={OCTAGON_PATH} />
          </clipPath>
        </defs>
        <path d={OCTAGON_PATH} fill={`url(#${rimGradId})`} />
        <path
          d={OCTAGON_PATH}
          fill={`url(#${mainGradId})`}
          transform="translate(60 56) scale(0.94) translate(-60 -56)"
        />
        <path
          d={OCTAGON_INNER_PATH}
          fill={`url(#${innerGradId})`}
          stroke="rgba(255,255,255,0.4)"
          strokeWidth="1.25"
        />
        <circle
          cx="60"
          cy="56"
          r="31"
          fill="none"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.1"
          strokeDasharray="2 5.5"
        />
        <g clipPath={`url(#${clipId})`}>
          <ellipse cx="60" cy="23" rx="48" ry="26" fill={`url(#${glossId})`} />
        </g>
        <path
          d={OCTAGON_PATH}
          fill="none"
          stroke="rgba(255,255,255,0.46)"
          strokeWidth="1.2"
        />
      </>
    );
  }

  if (iconKey === 'gold') {
    return (
      <>
        <defs>
          <clipPath id={clipId}>
            <circle cx="60" cy="56" r="46" />
          </clipPath>
        </defs>
        {/* Subtle outer gilded ring with 12 compass notches */}
        <circle cx="60" cy="56" r="49" fill={`url(#${rimGradId})`} />
        <circle
          cx="60"
          cy="56"
          r="46.5"
          fill="none"
          stroke="rgba(255,255,255,0.52)"
          strokeWidth="2"
          strokeDasharray="3 9.2"
        />
        <circle cx="60" cy="56" r="43.5" fill={`url(#${mainGradId})`} />
        <circle
          cx="60"
          cy="56"
          r="37"
          fill={`url(#${innerGradId})`}
          stroke="rgba(255,255,255,0.48)"
          strokeWidth="1.4"
        />
        <g clipPath={`url(#${clipId})`}>
          <ellipse cx="60" cy="22" rx="46" ry="26" fill={`url(#${glossId})`} />
        </g>
        <circle
          cx="60"
          cy="56"
          r="48"
          fill="none"
          stroke="rgba(255,255,255,0.45)"
          strokeWidth="1.1"
        />
      </>
    );
  }

  if (iconKey === 'emerald') {
    return (
      <>
        <defs>
          <clipPath id={clipId}>
            <path d={HEXAGON_PATH} />
          </clipPath>
        </defs>
        <path d={HEXAGON_PATH} fill={`url(#${rimGradId})`} />
        <path
          d={HEXAGON_PATH}
          fill={`url(#${mainGradId})`}
          transform="translate(60 57) scale(0.935) translate(-60 -57)"
        />
        <path
          d={HEXAGON_INNER_PATH}
          fill={`url(#${innerGradId})`}
          stroke="rgba(255,255,255,0.38)"
          strokeWidth="1.3"
        />
        <g clipPath={`url(#${clipId})`}>
          <path d="M60 8 L103 32.5 L60 57 L17 32.5 Z" fill={`url(#${glossId})`} opacity="0.7" />
        </g>
        <path
          d={HEXAGON_PATH}
          fill="none"
          stroke="rgba(255,255,255,0.46)"
          strokeWidth="1.2"
        />
      </>
    );
  }

  if (iconKey === 'sapphire') {
    return (
      <>
        <defs>
          <clipPath id={clipId}>
            <path d={DECAGON_PATH} />
          </clipPath>
        </defs>
        <path d={DECAGON_PATH} fill={`url(#${rimGradId})`} />
        <path
          d={DECAGON_PATH}
          fill={`url(#${mainGradId})`}
          transform="translate(60 56) scale(0.935) translate(-60 -56)"
        />
        <path
          d={DECAGON_INNER_PATH}
          fill={`url(#${innerGradId})`}
          stroke="rgba(255,255,255,0.44)"
          strokeWidth="1.3"
        />
        <g clipPath={`url(#${clipId})`}>
          <polygon points="14,16 106,16 86,52 34,52" fill={`url(#${glossId})`} opacity="0.75" />
        </g>
        <path
          d={DECAGON_PATH}
          fill="none"
          stroke="rgba(255,255,255,0.52)"
          strokeWidth="1.25"
        />
      </>
    );
  }

  // diamond (200+)
  return (
    <>
      <defs>
        <clipPath id={clipId}>
          <path d={APEX_SHIELD_PATH} />
        </clipPath>
      </defs>
      <path d={APEX_SHIELD_PATH} fill={`url(#${rimGradId})`} />
      <path
        d={APEX_SHIELD_PATH}
        fill={`url(#${mainGradId})`}
        transform="translate(60 58) scale(0.935) translate(-60 -58)"
      />
      <path
        d={APEX_INNER_PATH}
        fill={`url(#${innerGradId})`}
        stroke="rgba(255,255,255,0.56)"
        strokeWidth="1.4"
      />
      {/* Faceted apex sheen */}
      <g clipPath={`url(#${clipId})`}>
        <polygon points="60,6 101,24 60,54 19,24" fill={`url(#${glossId})`} opacity="0.82" />
      </g>
      <path
        d={APEX_SHIELD_PATH}
        fill="none"
        stroke="rgba(255,255,255,0.62)"
        strokeWidth="1.35"
      />
    </>
  );
}

function renderInnerMotif(iconKey: StreakBadgeTier['iconKey'], isStarter: boolean, locked: boolean) {
  const mainInk = locked ? 'rgba(255,255,255,0.72)' : '#FFFFFF';
  const softInk = locked ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.45)';

  if (isStarter) {
    return (
      <g>
        <path
          d="M60 32 C64.5 41 72 47 72 56.5 C72 64.5 66.6 70.5 60 70.5 C53.4 70.5 48 64.5 48 56.5 C48 51.8 50.2 47.4 53.6 44 C53.2 48.2 55.2 51 57.5 52 C56.2 44.5 57.2 38 60 32 Z"
          fill="none"
          stroke={mainInk}
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <circle cx="60" cy="60" r="3.4" fill={softInk} />
      </g>
    );
  }

  switch (iconKey) {
    case 'spark':
      return (
        <g>
          {/* Radiant Spark Flame */}
          <path
            d="M61 28 C66.2 38 76 45.8 76 58.2 C76 67.8 68.8 75 60 75 C51.2 75 44 67.8 44 58.2 C44 52.3 46.8 46.8 51.5 42.6 C50.8 48 53.2 51.6 56.4 53 C54.5 44.2 56.6 35.4 61 28 Z"
            fill={mainInk}
          />
          <path
            d="M60 49 C63.2 54.4 66.5 58 66.5 62.6 C66.5 66.6 63.6 69.5 60 69.5 C56.4 69.5 53.5 66.6 53.5 62.6 C53.5 59.8 55 57.2 57.2 55.4 C57.2 57.8 58.2 59.2 59.5 59.8 C58.9 56.2 59.2 52.4 60 49 Z"
            fill={locked ? 'rgba(71,85,105,0.55)' : 'rgba(234,88,12,0.72)'}
          />
          <circle cx="77" cy="36" r="2.2" fill={softInk} />
          <circle cx="43" cy="39" r="1.7" fill={softInk} />
        </g>
      );

    case 'bronze':
      return (
        <g>
          {/* Heraldic Twin-Wing Bronze Flame Crest */}
          <path
            d="M36 53 C39 45 45.5 41 51.5 43.5 C47.5 47 46 52.5 47 58.5 C42 58 38.2 56 36 53 Z"
            fill={softInk}
          />
          <path
            d="M84 53 C81 45 74.5 41 68.5 43.5 C72.5 47 74 52.5 73 58.5 C78 58 81.8 56 84 53 Z"
            fill={softInk}
          />
          <path
            d="M60 28 L66.5 42 L74 47.5 C74 58.5 67.8 67.5 60 72 C52.2 67.5 46 58.5 46 47.5 L53.5 42 Z"
            fill={mainInk}
          />
          <path
            d="M60 39 L64 49 L60 63 L56 49 Z"
            fill={locked ? 'rgba(71,85,105,0.5)' : 'rgba(180,83,9,0.72)'}
          />
          <path
            d="M46 73 H74"
            stroke={softInk}
            strokeWidth="2"
            strokeLinecap="round"
          />
        </g>
      );

    case 'silver':
      return (
        <g>
          {/* Precision Silver Compass Rose */}
          <circle
            cx="60"
            cy="53"
            r="22.5"
            fill="none"
            stroke={softInk}
            strokeWidth="1.6"
          />
          {/* Secondary diagonal points */}
          <path
            d="M46 39 L58 49 L55 52 Z M74 39 L65 52 L62 49 Z M46 67 L55 54 L58 57 Z M74 67 L62 57 L65 54 Z"
            fill={softInk}
          />
          {/* Primary 4-point compass star */}
          <path
            d="M60 27 L65.5 47.5 L85 53 L65.5 58.5 L60 79 L54.5 58.5 L35 53 L54.5 47.5 Z"
            fill={mainInk}
          />
          <circle
            cx="60"
            cy="53"
            r="4.2"
            fill={locked ? '#64748B' : '#334155'}
            stroke={mainInk}
            strokeWidth="1.6"
          />
        </g>
      );

    case 'gold':
      return (
        <g>
          {/* Sovereign Gold Crown + Precision Star */}
          <path
            d="M36 60 L41 37 L52.5 48 L60 31 L67.5 48 L79 37 L84 60 Z"
            fill={mainInk}
            strokeLinejoin="round"
          />
          <rect x="37" y="63" width="46" height="6.2" rx="3.1" fill={mainInk} />
          {/* Crown jewel star */}
          <path
            d="M60 44 L62.3 50.2 L68.5 52.5 L62.3 54.8 L60 61 L57.7 54.8 L51.5 52.5 L57.7 50.2 Z"
            fill={locked ? 'rgba(71,85,105,0.62)' : '#B45309'}
          />
          <circle cx="41" cy="34" r="2.6" fill={softInk} />
          <circle cx="60" cy="27.5" r="3" fill={mainInk} />
          <circle cx="79" cy="34" r="2.6" fill={softInk} />
        </g>
      );

    case 'emerald':
      return (
        <g>
          {/* Botanical Emerald Laurel Wreath + Faceted Center Gem */}
          <path
            d="M44 68 C36 60 35 45 44 35"
            fill="none"
            stroke={mainInk}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M76 68 C84 60 85 45 76 35"
            fill="none"
            stroke={mainInk}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          {/* Left leaves */}
          <ellipse cx="38" cy="43" rx="5.2" ry="2.4" transform="rotate(-28 38 43)" fill={softInk} />
          <ellipse cx="36" cy="52" rx="5.4" ry="2.4" transform="rotate(-6 36 52)" fill={mainInk} />
          <ellipse cx="39" cy="61" rx="5.2" ry="2.4" transform="rotate(24 39 61)" fill={softInk} />
          {/* Right leaves */}
          <ellipse cx="82" cy="43" rx="5.2" ry="2.4" transform="rotate(28 82 43)" fill={softInk} />
          <ellipse cx="84" cy="52" rx="5.4" ry="2.4" transform="rotate(6 84 52)" fill={mainInk} />
          <ellipse cx="81" cy="61" rx="5.2" ry="2.4" transform="rotate(-24 81 61)" fill={softInk} />
          {/* Faceted Emerald Core */}
          <polygon points="60,31 72,44 72,61 60,72 48,61 48,44" fill={mainInk} />
          <polygon
            points="60,37.5 67.2,45.5 67.2,58.5 60,65.5 52.8,58.5 52.8,45.5"
            fill={locked ? 'rgba(71,85,105,0.45)' : 'rgba(4,120,87,0.68)'}
          />
          <polygon points="60,37.5 67.2,45.5 60,51 52.8,45.5" fill={softInk} />
        </g>
      );

    case 'sapphire':
      return (
        <g>
          {/* Radiant Architectural Sapphire Prism */}
          <polygon points="60,25 83,51 60,77 37,51" fill={mainInk} />
          <polygon
            points="60,25 83,51 60,51"
            fill={locked ? 'rgba(148,163,184,0.35)' : 'rgba(186,230,253,0.75)'}
          />
          <polygon
            points="60,51 83,51 60,77"
            fill={locked ? 'rgba(51,65,85,0.45)' : 'rgba(29,78,216,0.58)'}
          />
          <polygon
            points="60,35 72,51 60,67 48,51"
            fill="none"
            stroke="rgba(255,255,255,0.75)"
            strokeWidth="1.5"
          />
          <line x1="37" y1="51" x2="83" y2="51" stroke="rgba(255,255,255,0.55)" strokeWidth="1.2" />
          <line x1="60" y1="25" x2="60" y2="77" stroke="rgba(255,255,255,0.55)" strokeWidth="1.2" />
          {/* Orbital shimmer dots */}
          <circle cx="40" cy="34" r="2.2" fill={softInk} />
          <circle cx="80" cy="34" r="2.2" fill={softInk} />
        </g>
      );

    case 'diamond':
    default:
      return (
        <g>
          {/* Grand Brilliant-Cut Diamond Apex + Star Sparkles */}
          <circle
            cx="60"
            cy="52"
            r="27"
            fill="none"
            stroke={softInk}
            strokeWidth="1.2"
            strokeDasharray="3 5"
          />
          <polygon points="43,36 77,36 86,49 60,77 34,49" fill={mainInk} />
          {/* Facet geometry */}
          <polygon
            points="43,36 77,36 70,49 50,49"
            fill={locked ? 'rgba(148,163,184,0.32)' : 'rgba(224,242,254,0.88)'}
          />
          <polygon
            points="70,49 86,49 60,77"
            fill={locked ? 'rgba(51,65,85,0.5)' : 'rgba(109,40,217,0.5)'}
          />
          <polygon
            points="50,49 70,49 60,77"
            fill={locked ? 'rgba(100,116,139,0.4)' : 'rgba(56,189,248,0.42)'}
          />
          <polyline
            points="43,36 50,49 60,77 70,49 77,36"
            fill="none"
            stroke="rgba(255,255,255,0.72)"
            strokeWidth="1.3"
          />
          <line x1="34" y1="49" x2="86" y2="49" stroke="rgba(255,255,255,0.72)" strokeWidth="1.3" />
          {/* Twin Apex Star Sparkles */}
          <path
            d="M60 19 L61.8 24.2 L67 26 L61.8 27.8 L60 33 L58.2 27.8 L53 26 L58.2 24.2 Z"
            fill={mainInk}
          />
          <path
            d="M84 26 L85 29 L88 30 L85 31 L84 34 L83 31 L80 30 L83 29 Z"
            fill={softInk}
          />
          <path
            d="M36 26 L37 29 L40 30 L37 31 L36 34 L35 31 L32 30 L35 29 Z"
            fill={softInk}
          />
        </g>
      );
  }
}

export function StreakBadgeCrest({
  tier,
  size = 64,
  animated = false,
  locked = false,
  className = '',
}: StreakBadgeCrestProps): JSX.Element {
  const uid = useId().replace(/:/g, '');
  const mainGradId = `qm-crest-main-${uid}`;
  const rimGradId = `qm-crest-rim-${uid}`;
  const innerGradId = `qm-crest-inner-${uid}`;
  const glossId = `qm-crest-gloss-${uid}`;
  const clipId = `qm-crest-clip-${uid}`;

  const isStarter = tier.milestone === 0;
  const showMilestonePill = tier.milestone >= 10 && size >= 34;

  const from = locked ? '#6B7280' : tier.gradientFrom;
  const to = locked ? '#4B5563' : tier.gradientTo;
  const accent = locked ? '#64748B' : tier.accent;

  const pillText = tier.milestone >= 200 ? '200' : String(tier.milestone);
  const pillWidth = pillText.length >= 3 ? 44 : 36;
  const pillX = 60 - pillWidth / 2;

  return (
    <span
      className={`qm-streak-crest qm-crest-key-${tier.iconKey} ${animated && !locked ? 'is-animated' : ''} ${locked ? 'is-locked' : ''} ${className}`.trim()}
      style={{
        width: size,
        height: size,
        ['--crest-from' as string]: from,
        ['--crest-to' as string]: to,
        ['--crest-accent' as string]: accent,
      }}
      data-tier-id={tier.id}
      data-milestone={tier.milestone}
    >
      <svg
        viewBox="0 0 120 120"
        width={size}
        height={size}
        className="qm-streak-crest-svg"
        role="img"
        aria-label={`${tier.title} rozeti${tier.milestone >= 10 ? ` (${tier.milestone} gün)` : ''}${locked ? ' — kilitli' : ''}`}
      >
        <defs>
          <linearGradient id={mainGradId} x1="14%" y1="8%" x2="88%" y2="94%">
            <stop offset="0%" stopColor={to} />
            <stop offset="52%" stopColor={accent} />
            <stop offset="100%" stopColor={from} />
          </linearGradient>

          <linearGradient id={rimGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.72)" />
            <stop offset="35%" stopColor={to} />
            <stop offset="100%" stopColor={from} />
          </linearGradient>

          <radialGradient id={innerGradId} cx="35%" cy="26%" r="76%">
            <stop offset="0%" stopColor={to} stopOpacity="0.92" />
            <stop offset="58%" stopColor={accent} stopOpacity="0.96" />
            <stop offset="100%" stopColor={from} stopOpacity="1" />
          </radialGradient>

          <linearGradient id={glossId} x1="50%" y1="0%" x2="50%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity={locked ? '0.24' : '0.46'} />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
        </defs>

        {renderFrameShape(
          tier.iconKey,
          isStarter,
          mainGradId,
          rimGradId,
          innerGradId,
          glossId,
          clipId,
        )}

        {renderInnerMotif(tier.iconKey, isStarter, locked)}

        {showMilestonePill && (
          <g className="qm-crest-pill">
            <rect
              x={pillX}
              y={88}
              width={pillWidth}
              height={22}
              rx={11}
              fill={locked ? 'rgba(30, 34, 39, 0.72)' : 'rgba(17, 19, 21, 0.86)'}
              stroke="rgba(255,255,255,0.58)"
              strokeWidth="1.5"
            />
            <text
              x="60"
              y="103"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="12.5"
              fontWeight="800"
              fontFamily="Inter, system-ui, -apple-system, sans-serif"
              letterSpacing="-0.02em"
            >
              {pillText}
            </text>
          </g>
        )}
      </svg>
    </span>
  );
}
