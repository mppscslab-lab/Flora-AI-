import React, { useRef } from 'react';
import type { RiskMetric } from '../types/telemetry';
import { getScoreTextClass } from '../lib/riskEngine';

interface RiskCardProps {
  title: string;
  subtitle: string;
  metric: RiskMetric;
}

const CIRCUMFERENCE = 138.23; // 2 * Math.PI * 22

export const RiskCard: React.FC<RiskCardProps> = ({ title, subtitle, metric }) => {
  const cardRef = useRef<HTMLElement>(null);
  const offset = CIRCUMFERENCE - (metric.score / 100) * CIRCUMFERENCE;
  const toneClass = getScoreTextClass(metric.score);

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    const card = cardRef.current;
    if (!card) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const rect = card.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    card.style.transform = `rotateX(${(-y * 7).toFixed(2)}deg) rotateY(${(x * 7).toFixed(2)}deg)`;
  };

  const handleMouseLeave = () => {
    const card = cardRef.current;
    if (!card) return;
    card.style.transform = 'rotateX(0deg) rotateY(0deg)';
  };

  return (
    <article
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="spatial-card h-full flex flex-col justify-between gap-gutter-md p-gutter-lg rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/60 dark:hover:border-dark-primary/60"
    >
      <div className="spatial-card-inner flex flex-col gap-gutter-sm">
        <header className="flex items-center justify-between gap-gutter-sm">
          <div>
            <h3 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
              {title}
            </h3>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {subtitle}
            </p>
          </div>
          <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
            <svg className="w-14 h-14 -rotate-90" viewBox="0 0 56 56" aria-hidden="true">
              <circle
                cx="28"
                cy="28"
                r="22"
                fill="none"
                stroke="currentColor"
                strokeWidth="5"
                className="text-light-surface-container-highest dark:text-dark-surface-container-highest"
              />
              <circle
                cx="28"
                cy="28"
                r="22"
                fill="none"
                stroke="currentColor"
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={CIRCUMFERENCE}
                strokeDashoffset={offset.toFixed(1)}
                className={`${toneClass} transition-all duration-telemetry-pulse ease-telemetry-pulse`}
              />
            </svg>
            <span className="absolute font-mono text-mono-md font-bold tabular-nums text-light-on-surface dark:text-dark-on-surface">
              {metric.score}
            </span>
          </div>
        </header>
        <ul className="flex flex-col gap-gutter-xs pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {metric.reasons.map((reason, idx) => (
            <li key={`${reason}-${idx}`}>• {reason}</li>
          ))}
        </ul>
      </div>
    </article>
  );
};
