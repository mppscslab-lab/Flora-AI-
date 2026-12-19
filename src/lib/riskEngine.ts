import type {
  AdaptiveProtocol,
  HistorySnapshot,
  ParsedPacketResult,
  PresetKey,
  RiskAnalysis,
  Vitals,
} from '../types/telemetry';

export const STORAGE_KEY = 'flora_ai_history_v1';
export const THEME_STORAGE_KEY = 'flora_ai_theme_v1';
export const DEFAULT_HARDWARE_JSON = '{"hr": 98, "spo2": 94, "temp": 38.2, "motion": 3}';

export const PRESETS: Record<PresetKey, Vitals> = {
  normal: {
    hr: 72,
    spo2: 98,
    temp: 36.7,
    bp: '118/76',
    sleep: 7.5,
    glucose: 88,
    symptoms: 'none',
  },
  fever: {
    hr: 102,
    spo2: 94,
    temp: 38.4,
    bp: '126/82',
    sleep: 5.0,
    glucose: 104,
    symptoms: 'headache, chills, fatigue',
  },
  burnout: {
    hr: 94,
    spo2: 97,
    temp: 37.0,
    bp: '138/88',
    sleep: 4.0,
    glucose: 112,
    symptoms: 'dizziness, poor focus',
  },
};

export const DEFAULT_HISTORY: HistorySnapshot[] = [
  { label: 'Day -2', resp: 10, cardio: 14, meta: 8, recov: 12 },
  { label: 'Day -1', resp: 12, cardio: 16, meta: 11, recov: 14 },
  { label: 'Baseline', resp: 12, cardio: 14, meta: 10, recov: 11 },
];

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function parseBP(bpStr: string): { sys: number; dia: number } {
  const parts = String(bpStr || '120/80').split('/');
  const sys = Number.parseFloat(parts[0]) || 120;
  const dia = Number.parseFloat(parts[1]) || 80;
  return { sys, dia };
}

export function computeRiskEngine(vitals: Vitals): RiskAnalysis {
  const hr = Number.isFinite(vitals.hr) ? vitals.hr : 72;
  const spo2 = Number.isFinite(vitals.spo2) ? vitals.spo2 : 98;
  const temp = Number.isFinite(vitals.temp) ? vitals.temp : 36.7;
  const bp = parseBP(vitals.bp);
  const sleep = Number.isFinite(vitals.sleep) ? vitals.sleep : 7.5;
  const glucose = Number.isFinite(vitals.glucose) ? vitals.glucose : 88;
  const sym = (vitals.symptoms || '').toLowerCase();

  // 1. Respiratory / Infection Signal
  let resp = 6;
  const respReasons: string[] = [];
  if (temp >= 38.0) {
    const tPts = Math.round((temp - 37.2) * 28);
    resp += tPts;
    respReasons.push(`Temp ${temp.toFixed(1)} °C -> +${tPts} pts`);
  } else if (temp >= 37.4) {
    resp += 12;
    respReasons.push(`Temp ${temp.toFixed(1)} °C -> +12 pts`);
  }
  if (spo2 < 96) {
    const sPts = (96 - spo2) * 9;
    resp += sPts;
    respReasons.push(`SpO2 ${spo2}% -> +${sPts} pts`);
  }
  if (sym.includes('chills') || sym.includes('cough') || sym.includes('fever')) {
    resp += 18;
    respReasons.push('Resp/fever symptoms -> +18 pts');
  }
  if (respReasons.length === 0) {
    respReasons.push('Temp & SpO2 within baseline (+0 pts)');
  }
  resp = clamp(resp, 4, 98);

  // 2. Cardiovascular Strain
  let cardio = 8;
  const cardioReasons: string[] = [];
  if (hr > 85) {
    const hrPts = Math.round((hr - 75) * 0.9);
    cardio += hrPts;
    cardioReasons.push(`HR ${hr} bpm -> +${hrPts} pts`);
  }
  if (bp.sys > 125 || bp.dia > 82) {
    const bpPts = Math.round(Math.max(0, bp.sys - 120) * 0.7 + Math.max(0, bp.dia - 80) * 0.8);
    cardio += bpPts;
    cardioReasons.push(`BP ${bp.sys}/${bp.dia} -> +${bpPts} pts`);
  }
  if (sym.includes('dizziness') || sym.includes('palpitation')) {
    cardio += 14;
    cardioReasons.push('Autonomic symptom -> +14 pts');
  }
  if (cardioReasons.length === 0) {
    cardioReasons.push('HR & BP within baseline (+0 pts)');
  }
  cardio = clamp(cardio, 5, 98);

  // 3. Metabolic / Fatigue Index
  let meta = 7;
  const metaReasons: string[] = [];
  if (glucose > 100) {
    const gPts = Math.round((glucose - 95) * 1.1);
    meta += gPts;
    metaReasons.push(`Glucose ${glucose} mg/dL -> +${gPts} pts`);
  } else if (glucose < 70) {
    meta += 22;
    metaReasons.push(`Low Glucose ${glucose} -> +22 pts`);
  }
  if (sym.includes('fatigue') || sym.includes('headache')) {
    meta += 16;
    metaReasons.push('Fatigue/headache -> +16 pts');
  }
  if (metaReasons.length === 0) {
    metaReasons.push('Metabolic markers steady (+0 pts)');
  }
  meta = clamp(meta, 4, 96);

  // 4. Recovery / Burnout Debt
  let recov = 6;
  const recovReasons: string[] = [];
  if (sleep < 7.0) {
    const slPts = Math.round((7.2 - sleep) * 16);
    recov += slPts;
    recovReasons.push(`Sleep ${sleep.toFixed(1)}h -> +${slPts} pts`);
  }
  if (hr > 88 && sleep < 6.0) {
    recov += 14;
    recovReasons.push('Elevated HR + short sleep -> +14 pts');
  }
  if (sym.includes('poor focus') || sym.includes('stress')) {
    recov += 15;
    recovReasons.push('Cognitive strain -> +15 pts');
  }
  if (recovReasons.length === 0) {
    recovReasons.push('Sleep & recovery balanced (+0 pts)');
  }
  recov = clamp(recov, 4, 98);

  return {
    resp: { score: resp, reasons: respReasons },
    cardio: { score: cardio, reasons: cardioReasons },
    meta: { score: meta, reasons: metaReasons },
    recov: { score: recov, reasons: recovReasons },
    peak: Math.max(resp, cardio, meta, recov),
  };
}

export function getAdaptiveProtocol(peak: number): AdaptiveProtocol {
  if (peak >= 65) {
    return {
      statusBadge: 'Early-Warning Alert',
      summary:
        'Significant deviation from baseline detected. Prioritize rest, hydration, and clinical monitoring.',
      modeTag: 'Recovery Lock',
      diet: 'Warm broths, vitamin C + zinc-rich whole foods, 3.2L oral rehydration, avoid heavy glycemic spikes.',
      workout:
        'Pause high-intensity training. Gentle 10-min breathing & full rest until temperature and HR normalize.',
      calendarTitle: 'Flora Recovery Lock: Hydration & Rest Protocol',
      severity: 'alert',
    };
  }

  if (peak >= 35) {
    return {
      statusBadge: 'Elevated Strain',
      summary:
        'Moderate autonomic or metabolic load detected. Dial back training intensity and extend sleep window.',
      modeTag: 'Deload Mode',
      diet: 'Anti-inflammatory omega-3s, magnesium-rich greens, complex carbs, 2.8L electrolyte water.',
      workout: '25 min low-impact Zone 1–2 walk or restorative yoga. Skip HIIT today.',
      calendarTitle: 'Flora Deload Protocol: Zone 1 Walk & Sleep Extension',
      severity: 'elevated',
    };
  }

  return {
    statusBadge: 'Optimal Baseline',
    summary:
      'All non-invasive vitals sit within your rolling baseline. 3D Bio-Core resonance is stable.',
    modeTag: 'Performance Mode',
    diet: 'Balanced complex carbs, lean protein (1.4g/kg), and 2.8L electrolyte hydration.',
    workout: '45 min Zone 2–3 aerobic training + 10 min mobility cooldown.',
    calendarTitle: 'Flora Performance Protocol: Zone 2-3 Training',
    severity: 'normal',
  };
}

export function parseRawReport(txt: string): { patch: Partial<Vitals>; fieldsUpdated: string[] } {
  const patch: Partial<Vitals> = {};
  const fieldsUpdated: string[] = [];

  const mHr = txt.match(/HR\s*[:=]\s*(\d+)/i);
  const mSpo2 = txt.match(/SpO2\s*[:=]\s*(\d+)/i);
  const mTemp = txt.match(/Temp\s*[:=]\s*([\d.]+)/i);
  const mBp = txt.match(/BP\s*[:=]\s*(\d+\s*\/\s*\d+)/i);
  const mSleep = txt.match(/Sleep\s*[:=]\s*([\d.]+)/i);
  const mGlu = txt.match(/Glucose\s*[:=]\s*(\d+)/i);
  const mSym = txt.match(/Symptoms?\s*[:=]\s*([^;\n]+)/i);

  if (mHr) {
    patch.hr = Number.parseInt(mHr[1], 10);
    fieldsUpdated.push('HR');
  }
  if (mSpo2) {
    patch.spo2 = Number.parseInt(mSpo2[1], 10);
    fieldsUpdated.push('SpO2');
  }
  if (mTemp) {
    patch.temp = Number.parseFloat(mTemp[1]);
    fieldsUpdated.push('Temp');
  }
  if (mBp) {
    patch.bp = mBp[1].replace(/\s+/g, '');
    fieldsUpdated.push('BP');
  }
  if (mSleep) {
    patch.sleep = Number.parseFloat(mSleep[1]);
    fieldsUpdated.push('Sleep');
  }
  if (mGlu) {
    patch.glucose = Number.parseInt(mGlu[1], 10);
    fieldsUpdated.push('Glucose');
  }
  if (mSym) {
    patch.symptoms = mSym[1].trim();
    fieldsUpdated.push('Symptoms');
  }

  return { patch, fieldsUpdated };
}

export function parseHardwarePacket(rawJson: string): ParsedPacketResult {
  const parsed: unknown = JSON.parse(rawJson);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Expected a JSON object sensor packet.');
  }

  const pkt = parsed as Record<string, unknown>;
  const vitalsPatch: Partial<Vitals> = {};
  const fieldsUpdated: string[] = [];

  if (typeof pkt.hr === 'number' && Number.isFinite(pkt.hr)) {
    vitalsPatch.hr = pkt.hr;
    fieldsUpdated.push('HR');
  }
  if (typeof pkt.spo2 === 'number' && Number.isFinite(pkt.spo2)) {
    vitalsPatch.spo2 = pkt.spo2;
    fieldsUpdated.push('SpO2');
  }
  if (typeof pkt.temp === 'number' && Number.isFinite(pkt.temp)) {
    vitalsPatch.temp = pkt.temp;
    fieldsUpdated.push('Temp');
  }
  if (typeof pkt.sleep === 'number' && Number.isFinite(pkt.sleep)) {
    vitalsPatch.sleep = pkt.sleep;
    fieldsUpdated.push('Sleep');
  }
  if (typeof pkt.glucose === 'number' && Number.isFinite(pkt.glucose)) {
    vitalsPatch.glucose = pkt.glucose;
    fieldsUpdated.push('Glucose');
  }
  if (typeof pkt.bp === 'string' && /^\d{2,3}\s*\/\s*\d{2,3}$/.test(pkt.bp.trim())) {
    vitalsPatch.bp = pkt.bp.replace(/\s+/g, '');
    fieldsUpdated.push('BP');
  }

  const motion = typeof pkt.motion === 'number' && Number.isFinite(pkt.motion) ? pkt.motion : undefined;

  return { vitalsPatch, motion, fieldsUpdated };
}

export function readStoredHistory(): HistorySnapshot[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_HISTORY;
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.slice(-10);
    }
  } catch {
    // Ignore storage read errors in restricted environments
  }
  return DEFAULT_HISTORY;
}

export function writeStoredHistory(arr: HistorySnapshot[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(arr.slice(-10)));
  } catch {
    // Ignore storage write errors in restricted environments
  }
}

export function getScoreTextClass(score: number): string {
  if (score >= 65) return 'text-light-error dark:text-dark-error';
  if (score >= 35) return 'text-light-tertiary dark:text-dark-tertiary';
  return 'text-light-primary dark:text-dark-primary';
}

export function buildIcsPayload(protocol: AdaptiveProtocol, peakRisk: number): string {
  const next = new Date();
  next.setDate(next.getDate() + 1);
  const yyyy = String(next.getUTCFullYear());
  const mm = String(next.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(next.getUTCDate()).padStart(2, '0');
  const dtStart = `${yyyy}${mm}${dd}T073000Z`;
  const dtEnd = `${yyyy}${mm}${dd}T081500Z`;
  const uid = `flora-${yyyy}${mm}${dd}-${peakRisk}@flora.local`;

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Flora AI//Techkriti 2027//EN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `SUMMARY:${protocol.calendarTitle}`,
    `DESCRIPTION:Flora AI Peak Risk=${peakRisk}/100. ${protocol.diet}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\n');
}
