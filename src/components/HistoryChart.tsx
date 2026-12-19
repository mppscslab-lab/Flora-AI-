import React, { useState } from 'react';
import type { HistorySnapshot } from '../types/telemetry';

interface HistoryChartProps {
  data: HistorySnapshot[];
  isDark: boolean;
}

const CHART_W = 640;
const CHART_H = 160;
const PAD_X = 32;
const PAD_Y = 20;

export const HistoryChart: React.FC<HistoryChartProps> = ({ data, isDark }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const count = data.length;
  const gridColor = isDark ? '#434655' : '#C3C6D7';
  const labelColor = isDark ? '#C3C6D7' : '#434655';
  const respColor = isDark ? '#B4C5FF' : '#004AC6';
  const cardioColor = isDark ? '#6CD3F7' : '#006780';
  const recovColor = isDark ? '#FFB77D' : '#D97706';

  const getX = (i: number) =>
    count <= 1 ? CHART_W / 2 : PAD_X + (i / (count - 1)) * (CHART_W - PAD_X * 2);

  const getY = (value: number) =>
    CHART_H - PAD_Y - (Math.max(0, Math.min(100, value)) / 100) * (CHART_H - PAD_Y * 2);

  const buildPoints = (key: 'resp' | 'cardio' | 'recov') =>
    data.map((d, i) => `${getX(i).toFixed(1)},${getY(d[key]).toFixed(1)}`).join(' ');

  const hoveredItem = hoveredIdx !== null && data[hoveredIdx] ? data[hoveredIdx] : null;
  const hoveredX = hoveredIdx !== null ? getX(hoveredIdx) : 0;

  if (count === 0) {
    return (
      <div className="w-full h-40 flex items-center justify-center rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
        No baseline snapshots recorded yet.
      </div>
    );
  }

  return (
    <div className="relative w-full rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md">
      <svg
        viewBox={`0 0 ${CHART_W} ${CHART_H}`}
        className="w-full h-40 overflow-visible"
        role="img"
        aria-label="Longitudinal risk score trend chart for respiratory, cardiovascular, and recovery scores"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        {/* Horizontal dashed reference lines */}
        {[25, 50, 75].map((v) => {
          const y = getY(v);
          return (
            <g key={v}>
              <line
                x1={PAD_X}
                y1={y}
                x2={CHART_W - PAD_X}
                y2={y}
                stroke={gridColor}
                strokeDasharray="4 4"
                strokeWidth="1"
              />
              <text
                x={PAD_X - 8}
                y={y + 3}
                textAnchor="end"
                fill={labelColor}
                fontSize="9"
                fontFamily="Ubuntu Mono, monospace"
              >
                {v}
              </text>
            </g>
          );
        })}

        {/* Hover crosshair */}
        {hoveredItem && (
          <line
            x1={hoveredX}
            y1={PAD_Y - 6}
            x2={hoveredX}
            y2={CHART_H - PAD_Y}
            stroke={gridColor}
            strokeWidth="1"
            strokeDasharray="2 2"
          />
        )}

        {/* Respiratory series */}
        {count > 1 && (
          <polyline
            fill="none"
            stroke={respColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={buildPoints('resp')}
          />
        )}
        {/* Cardiovascular series */}
        {count > 1 && (
          <polyline
            fill="none"
            stroke={cardioColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={buildPoints('cardio')}
          />
        )}
        {/* Recovery series */}
        {count > 1 && (
          <polyline
            fill="none"
            stroke={recovColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={buildPoints('recov')}
          />
        )}

        {/* Data points & X-axis labels */}
        {data.map((d, i) => {
          const x = getX(i);
          const isHovered = hoveredIdx === i;
          return (
            <g
              key={`${d.label}-${i}`}
              className="cursor-pointer"
              onMouseEnter={() => setHoveredIdx(i)}
              onClick={() => setHoveredIdx(isHovered ? null : i)}
            >
              {/* Invisible generous hit column */}
              <rect
                x={x - 18}
                y={0}
                width={36}
                height={CHART_H}
                fill="transparent"
              />
              <circle
                cx={x}
                cy={getY(d.resp)}
                r={isHovered ? 5 : 3.5}
                fill={respColor}
              />
              <circle
                cx={x}
                cy={getY(d.cardio)}
                r={isHovered ? 5 : 3.5}
                fill={cardioColor}
              />
              <circle
                cx={x}
                cy={getY(d.recov)}
                r={isHovered ? 5 : 3.5}
                fill={recovColor}
              />
              <text
                x={x}
                y={CHART_H - 4}
                textAnchor="middle"
                fill={labelColor}
                fontSize="10"
                fontFamily="Ubuntu Mono, monospace"
              >
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>

      {hoveredItem && (
        <div
          className="pointer-events-none absolute top-2 right-3 px-2.5 py-1.5 rounded bg-light-surface-container dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-mono text-xs tabular-nums text-light-on-surface dark:text-dark-on-surface flex items-center gap-3"
          role="status"
        >
          <span className="font-bold">{hoveredItem.label}</span>
          <span className="text-light-primary dark:text-dark-primary">R {hoveredItem.resp}</span>
          <span className="text-light-secondary dark:text-dark-secondary">C {hoveredItem.cardio}</span>
          <span className="text-light-tertiary dark:text-dark-tertiary">Rec {hoveredItem.recov}</span>
        </div>
      )}
    </div>
  );
};
