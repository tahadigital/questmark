export type MascotMood = 'happy' | 'cheer' | 'fire' | 'think' | 'sleep';

export interface QuestMascotProps {
  mood?: MascotMood;
  size?: number;
  className?: string;
  label?: string;
}

export function QuestMascot({
  mood = 'happy',
  size = 64,
  className = '',
  label,
}: QuestMascotProps): JSX.Element {
  const isFire = mood === 'fire';
  const isCheer = mood === 'cheer';
  const isThink = mood === 'think';
  const isSleep = mood === 'sleep';

  return (
    <span
      className={`qm-mascot qm-mascot-${mood} ${className}`.trim()}
      style={{ width: size, height: size }}
      data-testid="quest-mascot"
      data-mood={mood}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="qm-mascot-svg"
      >
        {/* Ambient flame halo for fire mood */}
        {isFire && (
          <g className="qm-mascot-flame">
            <path
              d="M50 4 C64 18 82 28 84 52 C86 73 71 91 50 93 C29 91 14 73 16 52 C18 28 36 18 50 4 Z"
              fill="#F97316"
              opacity="0.28"
            />
            <path
              d="M50 11 C61 23 76 32 77 52 C78 69 66 84 50 86 C34 84 22 69 23 52 C24 32 39 23 50 11 Z"
              fill="#F59E0B"
              opacity="0.45"
            />
          </g>
        )}

        {/* Ground shadow */}
        <ellipse cx="50" cy="91" rx="26" ry="5.5" fill="currentColor" opacity="0.14" />

        {/* Main bobbing body */}
        <g className="qm-mascot-body">
          {/* Cheer wings raised */}
          {isCheer && (
            <g className="qm-mascot-wings">
              <path
                d="M17 55 C8 46 8 34 18 33 C23 33 26 40 24 50 Z"
                fill="var(--section-accent, #0F766E)"
              />
              <path
                d="M83 55 C92 46 92 34 82 33 C77 33 74 40 76 50 Z"
                fill="var(--section-accent, #0F766E)"
              />
            </g>
          )}

          {/* Side ears / owl tufts */}
          <path d="M24 31 L18 15 L36 22 Z" fill="var(--section-accent, #0F766E)" />
          <path d="M76 31 L82 15 L64 22 Z" fill="var(--section-accent, #0F766E)" />
          <path d="M25 29 L21 19 L33 24 Z" fill="#FBBF24" opacity="0.85" />
          <path d="M75 29 L79 19 L67 24 Z" fill="#FBBF24" opacity="0.85" />

          {/* Top spark gem */}
          <path
            className="qm-mascot-spark"
            d="M50 7 L54 17 L63 20 L54 23 L50 32 L46 23 L37 20 L46 17 Z"
            fill={isFire ? '#FB923C' : '#F59E0B'}
          />

          {/* Rounded body shell */}
          <rect
            x="20"
            y="24"
            width="60"
            height="61"
            rx="26"
            fill="var(--section-accent, #0F766E)"
          />
          {/* Top glossy highlight */}
          <path
            d="M32 30 C42 26 58 26 68 30 C64 35 36 35 32 30 Z"
            fill="#FFFFFF"
            opacity="0.22"
          />

          {/* Belly / face mask */}
          <rect x="27" y="34" width="46" height="40" rx="19" fill="#FFFDF8" />

          {/* Cheek blushes */}
          <ellipse cx="34" cy="59" rx="4.5" ry="2.6" fill="#FB7185" opacity="0.45" />
          <ellipse cx="66" cy="59" rx="4.5" ry="2.6" fill="#FB7185" opacity="0.45" />

          {/* Eyes per mood */}
          {isSleep ? (
            <g stroke="#1E293B" strokeWidth="3.2" strokeLinecap="round" fill="none">
              <path d="M34 51 Q39 56 44 51" />
              <path d="M56 51 Q61 56 66 51" />
            </g>
          ) : isCheer ? (
            <g stroke="#1E293B" strokeWidth="3.4" strokeLinecap="round" fill="none">
              <path d="M34 53 Q39 46 44 53" />
              <path d="M56 53 Q61 46 66 53" />
            </g>
          ) : (
            <g className="qm-mascot-eyes">
              <circle cx="39" cy="50" r="5.6" fill="#111827" />
              <circle cx="61" cy="50" r="5.6" fill="#111827" />
              {/* Eye glints */}
              <circle cx={isThink ? 40.8 : 40.6} cy={isThink ? 47.6 : 48.2} r="2.1" fill="#FFFFFF" />
              <circle cx={isThink ? 62.8 : 62.6} cy={isThink ? 47.6 : 48.2} r="2.1" fill="#FFFFFF" />
              {isFire && (
                <>
                  <path d="M32 42 L45 45" stroke="#EA580C" strokeWidth="2.8" strokeLinecap="round" />
                  <path d="M68 42 L55 45" stroke="#EA580C" strokeWidth="2.8" strokeLinecap="round" />
                </>
              )}
              {isThink && (
                <path d="M55 41 Q61 38 67 41" stroke="#475569" strokeWidth="2.4" strokeLinecap="round" />
              )}
            </g>
          )}

          {/* Beak / smile */}
          {isCheer ? (
            <path
              d="M44 58 Q50 67 56 58 Z"
              fill="#F59E0B"
              stroke="#D97706"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          ) : isThink ? (
            <path d="M46 60 Q50 58 54 60" stroke="#D97706" strokeWidth="2.8" strokeLinecap="round" />
          ) : isSleep ? (
            <circle cx="50" cy="60" r="2.4" fill="#F59E0B" />
          ) : (
            <path
              d="M45 57 Q50 64 55 57"
              stroke="#D97706"
              strokeWidth="3"
              strokeLinecap="round"
              fill="none"
            />
          )}

          {/* Little feet */}
          <rect x="35" y="81" width="10" height="6" rx="3" fill="#F59E0B" />
          <rect x="55" y="81" width="10" height="6" rx="3" fill="#F59E0B" />
        </g>

        {/* Mood accessories */}
        {isCheer && (
          <g className="qm-mascot-sparkles">
            <path d="M12 18 L14 23 L19 25 L14 27 L12 32 L10 27 L5 25 L10 23 Z" fill="#F59E0B" />
            <path d="M88 15 L90 19 L94 21 L90 23 L88 27 L86 23 L82 21 L86 19 Z" fill="#EC4899" />
            <circle cx="88" cy="36" r="2.6" fill="#38BDF8" />
          </g>
        )}

        {isThink && (
          <g className="qm-mascot-thought">
            <circle cx="80" cy="30" r="2.6" fill="#94A3B8" />
            <circle cx="86" cy="22" r="4" fill="#CBD5E1" />
            <text
              x="86"
              y="24.5"
              textAnchor="middle"
              fontSize="7"
              fontWeight="800"
              fill="#334155"
            >
              ?
            </text>
          </g>
        )}

        {isSleep && (
          <g className="qm-mascot-zzz" fill="#64748B" fontWeight="800">
            <text x="75" y="29" fontSize="10">
              z
            </text>
            <text x="83" y="19" fontSize="13">
              Z
            </text>
          </g>
        )}
      </svg>
    </span>
  );
}
