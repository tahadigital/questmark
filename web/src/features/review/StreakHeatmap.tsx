import { useMemo } from 'react';
import { DAY_MS, formatTrDate, toLocalDayKey } from '../../core/time';
import type { ReviewLog } from '../../core/types';

export interface ActivitySummary {
  todayCount: number;
  currentStreak: number;
  longestStreak: number;
  byDay: Map<string, number>;
}

export function computeActivitySummary(
  logs: ReviewLog[],
  now: number = Date.now(),
): ActivitySummary {
  const byDay = new Map<string, number>();
  for (const log of logs) {
    // Count actual review actions (solved/stuck) and also any study engagement
    const key = toLocalDayKey(log.at);
    byDay.set(key, (byDay.get(key) ?? 0) + 1);
  }

  const todayKey = toLocalDayKey(now);
  const todayCount = byDay.get(todayKey) ?? 0;

  // Current streak: consecutive days >= 1 review ending today (or yesterday if today hasn't started yet)
  let currentStreak = 0;
  const startOffset = todayCount > 0 ? 0 : 1;
  for (let d = startOffset; d < 365; d++) {
    const key = toLocalDayKey(now - d * DAY_MS);
    if ((byDay.get(key) ?? 0) > 0) {
      currentStreak++;
    } else {
      break;
    }
  }

  // Longest streak within last 17 weeks (119 days)
  let longestStreak = currentStreak;
  let running = 0;
  for (let d = 118; d >= 0; d--) {
    const key = toLocalDayKey(now - d * DAY_MS);
    if ((byDay.get(key) ?? 0) > 0) {
      running++;
      if (running > longestStreak) longestStreak = running;
    } else {
      running = 0;
    }
  }

  return { todayCount, currentStreak, longestStreak, byDay };
}

const TR_MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

export interface StreakHeatmapProps {
  byDay: Map<string, number>;
  now?: number;
  weeks?: number;
}

/**
 * 17-week (119-day) SVG activity heatmap from ReviewLogs (§14 A1).
 */
export function StreakHeatmap({
  byDay,
  now = Date.now(),
  weeks = 17,
}: StreakHeatmapProps): JSX.Element {
  const { cells, monthLabels } = useMemo(() => {
    const endDate = new Date(now);
    endDate.setHours(12, 0, 0, 0);
    // Align last column so rows are Mon(0)..Sun(6)
    const endDow = (endDate.getDay() + 6) % 7; // Mon=0, Sun=6
    const totalDays = (weeks - 1) * 7 + (endDow + 1);
    const startMs = endDate.getTime() - (totalDays - 1) * DAY_MS;

    const grid: {
      col: number;
      row: number;
      key: string;
      label: string;
      count: number;
      level: 0 | 1 | 2 | 3 | 4;
    }[] = [];

    const months: { col: number; label: string }[] = [];
    let lastMonth = -1;

    for (let i = 0; i < totalDays; i++) {
      const ms = startMs + i * DAY_MS;
      const d = new Date(ms);
      const col = Math.floor(i / 7);
      const row = i % 7;
      const key = toLocalDayKey(ms);
      const count = byDay.get(key) ?? 0;
      const level: 0 | 1 | 2 | 3 | 4 =
        count === 0 ? 0 : count <= 3 ? 1 : count <= 8 ? 2 : count <= 15 ? 3 : 4;

      if (row === 0 && d.getMonth() !== lastMonth) {
        lastMonth = d.getMonth();
        months.push({ col, label: TR_MONTHS[lastMonth] });
      }

      grid.push({
        col,
        row,
        key,
        label: `${formatTrDate(ms, 'short')}: ${count} tekrar`,
        count,
        level,
      });
    }

    return { cells: grid, monthLabels: months };
  }, [byDay, now, weeks]);

  const cellSize = 12;
  const gap = 3;
  const step = cellSize + gap;
  const leftPad = 26;
  const topPad = 16;
  const width = leftPad + weeks * step;
  const height = topPad + 7 * step;

  return (
    <div className="qm-heatmap-wrap" aria-label="17 haftalık çalışma ısı haritası">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="qm-heatmap-svg"
        role="img"
        aria-label="Son 17 haftalık günlük tekrar aktivitesi"
      >
        {/* Month headers */}
        {monthLabels.map((m) => (
          <text
            key={`${m.col}-${m.label}`}
            x={leftPad + m.col * step}
            y={11}
            className="qm-heatmap-label"
          >
            {m.label}
          </text>
        ))}

        {/* Weekday labels */}
        <text x={0} y={topPad + 0 * step + 10} className="qm-heatmap-label">
          Pzt
        </text>
        <text x={0} y={topPad + 2 * step + 10} className="qm-heatmap-label">
          Çar
        </text>
        <text x={0} y={topPad + 4 * step + 10} className="qm-heatmap-label">
          Cum
        </text>

        {/* Heatmap cells */}
        {cells.map((cell) => (
          <rect
            key={cell.key}
            x={leftPad + cell.col * step}
            y={topPad + cell.row * step}
            width={cellSize}
            height={cellSize}
            rx={3}
            className={`qm-heatmap-cell lvl-${cell.level}`}
          >
            <title>{cell.label}</title>
          </rect>
        ))}
      </svg>
    </div>
  );
}
