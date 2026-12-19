export type PresetKey = 'normal' | 'fever' | 'burnout';

export interface Vitals {
  hr: number;
  spo2: number;
  temp: number;
  bp: string;
  sleep: number;
  glucose: number;
  symptoms: string;
}

export interface RiskMetric {
  score: number;
  reasons: string[];
}

export interface RiskAnalysis {
  resp: RiskMetric;
  cardio: RiskMetric;
  meta: RiskMetric;
  recov: RiskMetric;
  peak: number;
}

export interface HistorySnapshot {
  label: string;
  resp: number;
  cardio: number;
  meta: number;
  recov: number;
}

export interface AdaptiveProtocol {
  statusBadge: 'Optimal Baseline' | 'Elevated Strain' | 'Early-Warning Alert';
  summary: string;
  modeTag: 'Performance Mode' | 'Deload Mode' | 'Recovery Lock';
  diet: string;
  workout: string;
  calendarTitle: string;
  severity: 'normal' | 'elevated' | 'alert';
}

export interface ParsedPacketResult {
  vitalsPatch: Partial<Vitals>;
  motion?: number;
  fieldsUpdated: string[];
}
