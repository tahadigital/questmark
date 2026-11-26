import {
  ERROR_TYPE_COLORS,
  ERROR_TYPE_LABELS,
  ERROR_TYPE_ORDER,
} from '../../core/taxonomy/labels';
import { subjectById } from '../../core/taxonomy/subjects';
import type { ErrorType } from '../../core/types';
import type { DenemeTrendPoint, SubjectStuckStat } from './analytics';

export function SubjectBarChart({
  data,
  onSelectSubject,
}: {
  data: SubjectStuckStat[];
  onSelectSubject: (subjectId: string) => void;
}) {
  if (data.length === 0) {
    return <p className="qm-vault-muted">Henüz ders verisi bulunmuyor.</p>;
  }

  const maxTotal = Math.max(1, ...data.map((d) => d.total));
  const rowH = 34;
  const labelW = 116;
  const barAreaW = 240;
  const valueW = 68;
  const totalW = labelW + barAreaW + valueW;
  const totalH = data.length * rowH + 6;

  return (
    <div className="qm-chart-wrap">
      <svg
        viewBox={`0 0 ${totalW} ${totalH}`}
        className="qm-svg-chart"
        role="img"
        aria-label="Ders bazında takılınan ve toplam soru grafiği"
      >
        {data.map((item, idx) => {
          const subj = subjectById(item.subjectId);
          const y = idx * rowH + 4;
          const totalBarW = Math.max(4, (item.total / maxTotal) * barAreaW);
          const stuckBarW = item.stuck > 0 ? Math.max(4, (item.stuck / maxTotal) * barAreaW) : 0;
          const label = subj ? `${subj.exam} ${subj.short}` : item.subjectId;

          return (
            <g
              key={item.subjectId}
              className="qm-svg-clickable"
              onClick={() => onSelectSubject(item.subjectId)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectSubject(item.subjectId);
                }
              }}
            >
              <title>{`${subj?.name ?? item.subjectId}: ${item.stuck} açık takılma / ${item.total} toplam`}</title>
              <rect x={0} y={y - 2} width={totalW} height={rowH - 4} rx={6} fill="transparent" className="qm-svg-row-hover" />
              <text x={4} y={y + 16} className="qm-svg-label" fill="var(--text)">
                {label}
              </text>
              {/* Total bar */}
              <rect
                x={labelW}
                y={y + 5}
                width={totalBarW}
                height={14}
                rx={7}
                fill="var(--surface-3)"
              />
              {/* Stuck portion */}
              {stuckBarW > 0 && (
                <rect
                  x={labelW}
                  y={y + 5}
                  width={stuckBarW}
                  height={14}
                  rx={7}
                  fill={subj?.color ?? 'var(--danger)'}
                />
              )}
              <text
                x={labelW + barAreaW + valueW - 4}
                y={y + 16}
                textAnchor="end"
                className="qm-svg-val tabular"
                fill="var(--text-2)"
              >
                {item.stuck}/{item.total}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function ErrorDonutChart({
  dist,
  onSelectErrorType,
}: {
  dist: Record<ErrorType, number>;
  onSelectErrorType: (errorType: ErrorType) => void;
}) {
  const entries = ERROR_TYPE_ORDER.map((type) => ({
    type,
    label: ERROR_TYPE_LABELS[type],
    color: ERROR_TYPE_COLORS[type],
    count: dist[type] ?? 0,
  })).filter((e) => e.count > 0);

  const total = entries.reduce((acc, e) => acc + e.count, 0);

  if (total === 0) {
    return <p className="qm-vault-muted">Henüz kaydedilmiş hata tipi bulunmuyor.</p>;
  }

  const size = 168;
  const cx = size / 2;
  const cy = size / 2;
  const r = 60;
  const strokeW = 22;
  const circumference = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="qm-donut-layout">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="qm-donut-svg"
        role="img"
        aria-label="Hata tipi dağılım grafiği"
      >
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke="var(--surface-3)"
          strokeWidth={strokeW}
        />
        {entries.map((e) => {
          const frac = e.count / total;
          const segLen = frac * circumference;
          const dashArray = `${Math.max(1.5, segLen - 1.5)} ${circumference}`;
          const dashOffset = -offset;
          offset += segLen;
          return (
            <circle
              key={e.type}
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke={e.color}
              strokeWidth={strokeW}
              strokeDasharray={dashArray}
              strokeDashoffset={dashOffset}
              transform={`rotate(-90 ${cx} ${cy})`}
              className="qm-svg-clickable"
              onClick={() => onSelectErrorType(e.type)}
            >
              <title>{`${e.label}: ${e.count} (%${Math.round(frac * 100)})`}</title>
            </circle>
          );
        })}
        <text
          x={cx}
          y={cy - 3}
          textAnchor="middle"
          className="qm-donut-total tabular"
          fill="var(--text)"
        >
          {total}
        </text>
        <text x={cx} y={cy + 14} textAnchor="middle" className="qm-donut-sub" fill="var(--text-3)">
          hata kaydı
        </text>
      </svg>

      <div className="qm-donut-legend">
        {entries.map((e) => {
          const pct = Math.round((e.count / total) * 100);
          return (
            <button
              key={e.type}
              type="button"
              className="qm-legend-row"
              onClick={() => onSelectErrorType(e.type)}
            >
              <span className="qm-legend-dot" style={{ backgroundColor: e.color }} />
              <span className="qm-legend-label">{e.label}</span>
              <span className="qm-legend-val tabular">
                {e.count} <small>(%{pct})</small>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ActivityHeatmap({ data }: { data: { day: string; reviews: number }[] }) {
  if (data.length === 0) return null;
  const maxVal = Math.max(1, ...data.map((d) => d.reviews));
  const cell = 11;
  const gap = 3;
  const cols = Math.ceil(data.length / 7);
  const w = cols * (cell + gap);
  const h = 7 * (cell + gap);

  const colorFor = (n: number): string => {
    if (n <= 0) return 'var(--surface-2)';
    const ratio = n / maxVal;
    if (ratio <= 0.25) return 'color-mix(in srgb, var(--primary) 28%, var(--surface-2))';
    if (ratio <= 0.55) return 'color-mix(in srgb, var(--primary) 55%, var(--surface-2))';
    if (ratio <= 0.8) return 'color-mix(in srgb, var(--primary) 80%, var(--surface-2))';
    return 'var(--primary)';
  };

  return (
    <div className="qm-heatmap-scroll">
      <svg
        width={w}
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label="Son 120 gün tekrar aktivitesi"
      >
        {data.map((d, idx) => {
          const col = Math.floor(idx / 7);
          const row = idx % 7;
          return (
            <rect
              key={d.day}
              x={col * (cell + gap)}
              y={row * (cell + gap)}
              width={cell}
              height={cell}
              rx={2.5}
              fill={colorFor(d.reviews)}
            >
              <title>{`${d.day}: ${d.reviews} tekrar`}</title>
            </rect>
          );
        })}
      </svg>
    </div>
  );
}

export function NetSparkline({
  points,
  accent = 'var(--primary)',
  highlightId,
}: {
  points: DenemeTrendPoint[];
  accent?: string;
  highlightId?: string;
}) {
  if (points.length === 0) return null;

  const w = 260;
  const h = 76;
  const padX = 16;
  const padY = 14;
  const vals = points.map((p) => p.net);
  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  const span = Math.max(1, maxV - minV);

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? w / 2
        : padX + (idx / (points.length - 1)) * (w - padX * 2);
    const y = h - padY - ((p.net - minV) / span) * (h - padY * 2);
    return { ...p, x, y };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${h - padY + 6} L ${coords[0].x.toFixed(1)} ${h - padY + 6} Z`
      : '';

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="qm-sparkline-svg"
      role="img"
      aria-label="Deneme net trend grafiği"
    >
      {areaPath && <path d={areaPath} fill={accent} fillOpacity={0.12} />}
      {coords.length > 1 && (
        <path
          d={linePath}
          fill="none"
          stroke={accent}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {coords.map((c) => {
        const isHl = highlightId && c.denemeId === highlightId;
        return (
          <g key={c.denemeId}>
            <title>{`${c.name} (${c.date}): ${c.net.toFixed(2)} net`}</title>
            <circle
              cx={c.x}
              cy={c.y}
              r={isHl ? 5 : 3.4}
              fill={isHl ? 'var(--accent)' : accent}
              stroke="var(--surface)"
              strokeWidth={1.6}
            />
          </g>
        );
      })}
    </svg>
  );
}
