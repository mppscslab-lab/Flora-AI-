import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookmarkPlus,
  BrainCircuit,
  CalendarPlus,
  Cpu,
  Dumbbell,
  HeartPulse,
  Info,
  Moon,
  Radio,
  Sun,
  Utensils,
} from 'lucide-react';
import { BioCoreCanvas } from './components/BioCoreCanvas';
import { HistoryChart } from './components/HistoryChart';
import { IcsModal } from './components/IcsModal';
import { RiskCard } from './components/RiskCard';
import {
  buildIcsPayload,
  clamp,
  computeRiskEngine,
  DEFAULT_HARDWARE_JSON,
  getAdaptiveProtocol,
  getScoreTextClass,
  parseHardwarePacket,
  parseRawReport,
  PRESETS,
  readStoredHistory,
  THEME_STORAGE_KEY,
  writeStoredHistory,
} from './lib/riskEngine';
import type { HistorySnapshot, PresetKey, Vitals } from './types/telemetry';

type FeedbackTone = 'info' | 'error';

interface InlineFeedback {
  message: string;
  tone: FeedbackTone;
}

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  const [vitals, setVitals] = useState<Vitals>(() => ({ ...PRESETS.normal }));
  const [activePreset, setActivePreset] = useState<PresetKey | null>('normal');
  const [rawReport, setRawReport] = useState('');
  const [rawFeedback, setRawFeedback] = useState<InlineFeedback | null>(null);
  const [hwJson, setHwJson] = useState(DEFAULT_HARDWARE_JSON);
  const [hwFeedback, setHwFeedback] = useState<InlineFeedback | null>(null);
  const [history, setHistory] = useState<HistorySnapshot[]>(() => readStoredHistory());
  const [icsOpen, setIcsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage failures
    }
  }, [isDark]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2400);
  };

  const analysis = useMemo(() => computeRiskEngine(vitals), [vitals]);
  const protocol = useMemo(() => getAdaptiveProtocol(analysis.peak), [analysis.peak]);
  const icsPayload = useMemo(
    () => buildIcsPayload(protocol, analysis.peak),
    [protocol, analysis.peak]
  );

  const handleLoadPreset = (key: PresetKey) => {
    setVitals({ ...PRESETS[key] });
    setActivePreset(key);
    setRawFeedback(null);
    setHwFeedback(null);
    const labelMap: Record<PresetKey, string> = {
      normal: 'Baseline',
      fever: 'Early Fever',
      burnout: 'High Stress',
    };
    showToast(`Loaded ${labelMap[key]} scenario`);
  };

  const handleFieldChange = <K extends keyof Vitals>(field: K, value: Vitals[K]) => {
    setActivePreset(null);
    setVitals((prev) => ({ ...prev, [field]: value }));
  };

  const handleNumericChange = (field: 'hr' | 'spo2' | 'temp' | 'sleep' | 'glucose', raw: string) => {
    const parsed = Number.parseFloat(raw);
    setActivePreset(null);
    setVitals((prev) => ({
      ...prev,
      [field]: Number.isFinite(parsed) ? parsed : prev[field],
    }));
  };

  const handleParseRaw = () => {
    const trimmed = rawReport.trim();
    if (!trimmed) {
      setRawFeedback({
        message: 'Paste a line like "HR: 98, SpO2: 94, Temp: 38.2".',
        tone: 'error',
      });
      return;
    }
    const { patch, fieldsUpdated } = parseRawReport(trimmed);
    if (fieldsUpdated.length === 0) {
      setRawFeedback({
        message: 'No matching fields found. Use keys like HR:, SpO2:, Temp:, BP:, Sleep:, Glucose:.',
        tone: 'error',
      });
      return;
    }
    setActivePreset(null);
    setVitals((prev) => ({ ...prev, ...patch }));
    setRawFeedback({
      message: `Parsed ${fieldsUpdated.join(', ')}`,
      tone: 'info',
    });
    showToast(`Parsed ${fieldsUpdated.length} vital signals`);
  };

  const handleAnalyze = () => {
    showToast(`Telemetry updated · Peak Strain ${analysis.peak}/100 (${protocol.statusBadge})`);
  };

  const handleIngestJson = () => {
    try {
      const result = parseHardwarePacket(hwJson);
      if (result.fieldsUpdated.length === 0) {
        setHwFeedback({
          message: 'Packet parsed, but no supported vital fields (hr, spo2, temp, bp, sleep, glucose) found.',
          tone: 'error',
        });
        return;
      }
      setActivePreset(null);
      setVitals((prev) => ({ ...prev, ...result.vitalsPatch }));
      const motionNote = result.motion !== undefined ? ` · Motion: ${result.motion}` : '';
      setHwFeedback({
        message: `Ingested ${result.fieldsUpdated.join(', ')}${motionNote}`,
        tone: 'info',
      });
      showToast('Hardware packet ingested');
    } catch (err) {
      setHwFeedback({
        message: err instanceof Error ? `Invalid JSON: ${err.message}` : 'Invalid JSON sensor packet.',
        tone: 'error',
      });
    }
  };

  const handleSaveSnapshot = () => {
    const now = new Date();
    const label = `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`;
    const snapshot: HistorySnapshot = {
      label,
      resp: analysis.resp.score,
      cardio: analysis.cardio.score,
      meta: analysis.meta.score,
      recov: analysis.recov.score,
    };
    const next = [...history, snapshot].slice(-10);
    setHistory(next);
    writeStoredHistory(next);
    showToast(`Snapshot saved at ${label}`);
  };

  const handleClearHistory = () => {
    const reset: HistorySnapshot[] = [
      { label: 'Now', resp: 12, cardio: 14, meta: 10, recov: 11 },
    ];
    setHistory(reset);
    writeStoredHistory(reset);
    showToast('History log reset to current baseline');
  };

  const overallToneClass = getScoreTextClass(analysis.peak);
  const badgeToneClass =
    protocol.severity === 'alert'
      ? 'text-light-error dark:text-dark-error border-light-error/50 dark:border-dark-error/60'
      : protocol.severity === 'elevated'
        ? 'text-light-tertiary dark:text-dark-tertiary border-light-tertiary/50 dark:border-dark-tertiary/60'
        : 'text-light-primary dark:text-dark-primary border-light-outline-variant dark:border-dark-primary';

  const inputBaseClass =
    'w-full px-gutter-sm py-gutter-xs rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant dark:border-dark-outline-variant focus:border-light-primary dark:focus:border-dark-primary focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary focus:outline-none';

  return (
    <div className="min-h-screen flex flex-col max-w-[1440px] mx-auto px-gutter-md md:px-gutter-lg py-gutter-lg gap-gutter-lg">
      {/* Top Telemetry Header */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-md pb-gutter-md border-b border-light-outline-variant dark:border-dark-outline-variant">
        <div className="flex items-center gap-gutter-md">
          <div className="w-11 h-11 rounded-lg bg-light-surface-container-high dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-primary flex items-center justify-center shrink-0">
            <BrainCircuit
              className="w-6 h-6 text-light-primary dark:text-dark-primary"
              aria-hidden="true"
            />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
                Flora AI
              </h1>
              <span
                role="status"
                className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-light-primary-container dark:bg-dark-surface-container-highest text-light-on-primary-container dark:text-dark-primary border border-light-outline-variant dark:border-dark-primary font-label text-label-sm whitespace-nowrap shrink-0"
              >
                Techkriti 2027 Co-Pilot
              </span>
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant text-pretty">
              Predictive Health &amp; Early-Warning Telemetry Engine
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <span
            role="status"
            className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-tertiary border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm"
          >
            <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Early-warning estimate, not a medical diagnosis</span>
          </span>
          <button
            type="button"
            onClick={() => setIsDark((prev) => !prev)}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant dark:border-dark-outline-variant transition-colors duration-state-change ease-state-change hover:border-light-primary dark:hover:border-dark-primary active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary cursor-pointer"
          >
            {isDark ? (
              <Sun className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={handleSaveSnapshot}
            className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-lg transition-colors duration-state-change ease-state-change hover:border-light-primary dark:hover:border-dark-primary active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BookmarkPlus className="w-4 h-4" aria-hidden="true" />
            <span>Save Snapshot</span>
          </button>
        </div>
      </header>

      {/* Subtle inline feedback toast when actions trigger */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-40 px-4 py-2.5 rounded-md bg-light-inverse-surface dark:bg-dark-inverse-surface text-light-inverse-on-surface dark:text-dark-inverse-on-surface font-label text-label-lg border border-light-outline/30 dark:border-dark-outline/30 shadow-sm"
        >
          {toast}
        </div>
      )}

      {/* Main 12-Column Spatial Cockpit */}
      <main className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* LEFT RAIL (4 cols): Quick Presets, Manual Vitals, Hardware JSON Bridge */}
        <aside className="lg:col-span-4 flex flex-col gap-gutter-md">
          {/* Demo Presets Card */}
          <section className="flex flex-col gap-gutter-sm p-gutter-md rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            <div className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                Quick Demo Scenarios
              </h2>
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                1-Tap Load
              </span>
            </div>
            <div className="grid grid-cols-3 gap-gutter-xs">
              <button
                type="button"
                onClick={() => handleLoadPreset('normal')}
                className={`px-gutter-sm py-gutter-sm rounded bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-primary border font-label text-label-sm transition-colors duration-state-change hover:border-light-primary dark:hover:border-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary whitespace-nowrap cursor-pointer ${
                  activePreset === 'normal'
                    ? 'border-light-primary dark:border-dark-primary font-medium'
                    : 'border-light-outline-variant dark:border-dark-outline-variant'
                }`}
              >
                Baseline
              </button>
              <button
                type="button"
                onClick={() => handleLoadPreset('fever')}
                className={`px-gutter-sm py-gutter-sm rounded bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-error border font-label text-label-sm transition-colors duration-state-change hover:border-light-error dark:hover:border-dark-error focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-error dark:focus-visible:ring-dark-error whitespace-nowrap cursor-pointer ${
                  activePreset === 'fever'
                    ? 'border-light-error dark:border-dark-error font-medium'
                    : 'border-light-outline-variant dark:border-dark-outline-variant'
                }`}
              >
                Early Fever
              </button>
              <button
                type="button"
                onClick={() => handleLoadPreset('burnout')}
                className={`px-gutter-sm py-gutter-sm rounded bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-tertiary border font-label text-label-sm transition-colors duration-state-change hover:border-light-tertiary dark:hover:border-dark-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-tertiary dark:focus-visible:ring-dark-tertiary whitespace-nowrap cursor-pointer ${
                  activePreset === 'burnout'
                    ? 'border-light-tertiary dark:border-dark-tertiary font-medium'
                    : 'border-light-outline-variant dark:border-dark-outline-variant'
                }`}
              >
                High Stress
              </button>
            </div>
          </section>

          {/* Manual Vitals & Paste Report Card */}
          <section className="flex flex-col gap-gutter-md p-gutter-lg rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            <div className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                Vital Signals Input
              </h2>
              <HeartPulse
                className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0"
                aria-hidden="true"
              />
            </div>

            {/* Raw Report Paste Box */}
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Paste Raw Report (Optional)
              </span>
              <div className="flex gap-gutter-xs">
                <input
                  type="text"
                  value={rawReport}
                  onChange={(e) => setRawReport(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleParseRaw();
                  }}
                  placeholder="HR: 98, SpO2: 94, Temp: 38.2, BP: 138/88, Sleep: 4.5h"
                  className={`${inputBaseClass} font-mono text-mono-md placeholder:text-light-outline dark:placeholder:text-dark-outline`}
                />
                <button
                  type="button"
                  onClick={handleParseRaw}
                  className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container-highest dark:bg-dark-surface-container-highest text-light-on-surface dark:text-dark-secondary border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm shrink-0 transition-colors duration-state-change hover:border-light-secondary dark:hover:border-dark-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary dark:focus-visible:ring-dark-secondary cursor-pointer"
                >
                  Parse
                </button>
              </div>
              {rawFeedback && (
                <span
                  className={`font-mono text-xs ${
                    rawFeedback.tone === 'error'
                      ? 'text-light-error dark:text-dark-error'
                      : 'text-light-secondary dark:text-dark-secondary'
                  }`}
                >
                  {rawFeedback.message}
                </span>
              )}
            </label>

            {/* Structured Inputs Grid */}
            <div className="grid grid-cols-2 gap-gutter-sm">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  HR (bpm)
                </span>
                <input
                  type="number"
                  value={vitals.hr}
                  onChange={(e) => handleNumericChange('hr', e.target.value)}
                  className={`${inputBaseClass} font-mono text-mono-md tabular-nums`}
                />
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  SpO2 (%)
                </span>
                <input
                  type="number"
                  value={vitals.spo2}
                  onChange={(e) => handleNumericChange('spo2', e.target.value)}
                  className={`${inputBaseClass} font-mono text-mono-md tabular-nums`}
                />
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Temp (°C)
                </span>
                <input
                  type="number"
                  step="0.1"
                  value={vitals.temp}
                  onChange={(e) => handleNumericChange('temp', e.target.value)}
                  className={`${inputBaseClass} font-mono text-mono-md tabular-nums`}
                />
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  BP (mmHg)
                </span>
                <input
                  type="text"
                  value={vitals.bp}
                  onChange={(e) => handleFieldChange('bp', e.target.value)}
                  className={`${inputBaseClass} font-mono text-mono-md tabular-nums`}
                />
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Sleep (hrs)
                </span>
                <input
                  type="number"
                  step="0.5"
                  value={vitals.sleep}
                  onChange={(e) => handleNumericChange('sleep', e.target.value)}
                  className={`${inputBaseClass} font-mono text-mono-md tabular-nums`}
                />
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Glucose (mg/dL)
                </span>
                <input
                  type="number"
                  value={vitals.glucose}
                  onChange={(e) => handleNumericChange('glucose', e.target.value)}
                  className={`${inputBaseClass} font-mono text-mono-md tabular-nums`}
                />
              </label>
            </div>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Symptoms
              </span>
              <input
                type="text"
                value={vitals.symptoms}
                onChange={(e) => handleFieldChange('symptoms', e.target.value)}
                placeholder="headache, chills, fatigue"
                className={`${inputBaseClass} font-body text-body-md placeholder:text-light-outline dark:placeholder:text-dark-outline`}
              />
            </label>

            <button
              type="button"
              onClick={handleAnalyze}
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg transition-transform duration-state-change ease-state-change hover:opacity-90 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary cursor-pointer"
            >
              <BarChart3 className="w-4 h-4" aria-hidden="true" />
              <span>Analyze Vitals</span>
            </button>
          </section>

          {/* Hardware JSON Bridge Card */}
          <section className="flex flex-col gap-gutter-sm p-gutter-md rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            <div className="flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-xs">
                <Cpu
                  className="w-4 h-4 text-light-secondary dark:text-dark-secondary shrink-0"
                  aria-hidden="true"
                />
                <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                  ESP32 Hardware Bridge
                </h2>
              </div>
              <span className="font-label text-label-sm text-light-secondary dark:text-dark-secondary whitespace-nowrap">
                JSON Ready
              </span>
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Paste 1-line sensor packet to simulate live hardware stream.
            </p>
            <textarea
              rows={2}
              value={hwJson}
              onChange={(e) => setHwJson(e.target.value)}
              aria-label="ESP32 hardware JSON packet"
              className="w-full px-gutter-sm py-gutter-xs rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-secondary dark:text-dark-secondary border border-light-outline-variant dark:border-dark-outline-variant font-mono text-mono-md focus:border-light-secondary dark:focus:border-dark-secondary focus-visible:ring-2 focus-visible:ring-light-secondary dark:focus-visible:ring-dark-secondary focus:outline-none"
            />
            {hwFeedback && (
              <span
                className={`font-mono text-xs ${
                  hwFeedback.tone === 'error'
                    ? 'text-light-error dark:text-dark-error'
                    : 'text-light-secondary dark:text-dark-secondary'
                }`}
              >
                {hwFeedback.message}
              </span>
            )}
            <button
              type="button"
              onClick={handleIngestJson}
              className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-xs rounded bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-secondary border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-lg transition-colors duration-state-change hover:border-light-secondary dark:hover:border-dark-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary dark:focus-visible:ring-dark-secondary cursor-pointer"
            >
              <Radio className="w-4 h-4" aria-hidden="true" />
              <span>Ingest Hardware JSON</span>
            </button>
          </section>
        </aside>

        {/* RIGHT COCKPIT (8 cols): 3D Bio-Core + 4 Risk Scores + What-If Lab */}
        <section className="lg:col-span-8 flex flex-col gap-gutter-lg">
          {/* 3D Spatial Bio-Core Hero Telemetry Stage */}
          <div className="relative rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg overflow-hidden">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter-md items-center">
              <div className="md:col-span-6">
                <BioCoreCanvas peakRisk={analysis.peak} heartRate={vitals.hr} isDark={isDark} />
              </div>

              {/* Composite Telemetry Summary */}
              <div className="md:col-span-6 flex flex-col gap-gutter-md">
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <span className="font-label text-label-sm tracking-wider uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Composite Early-Warning Index
                  </span>
                  <span
                    className={`px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest border font-label text-label-sm whitespace-nowrap shrink-0 ${badgeToneClass}`}
                  >
                    {protocol.statusBadge}
                  </span>
                </div>

                <div className="flex items-baseline gap-gutter-sm">
                  <span className={`font-display text-display-lg tabular-nums ${overallToneClass}`}>
                    {analysis.peak}
                  </span>
                  <span className="font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    / 100 Peak Strain
                  </span>
                </div>

                <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant text-pretty">
                  {protocol.summary}
                </p>

                {/* Live Telemetry Strip */}
                <div className="grid grid-cols-3 gap-gutter-xs pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
                  <div className="flex flex-col">
                    <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      HR / SpO2
                    </span>
                    <span className="font-mono text-mono-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
                      {vitals.hr} / {vitals.spo2}%
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Core Temp
                    </span>
                    <span className="font-mono text-mono-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
                      {vitals.temp.toFixed(1)} °C
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Sleep / BP
                    </span>
                    <span className="font-mono text-mono-md tabular-nums text-light-on-surface dark:text-dark-on-surface truncate">
                      {vitals.sleep.toFixed(1)}h · {vitals.bp}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 4 Risk Score Spatial Cards (0-100) with Explainability Breakdown */}
          <div className="spatial-stage grid grid-cols-1 md:grid-cols-2 gap-gutter-md items-stretch">
            <RiskCard
              title="Respiratory / Infection"
              subtitle="Temp, SpO2 & symptom fusion"
              metric={analysis.resp}
            />
            <RiskCard
              title="Cardiovascular Strain"
              subtitle="HR & blood pressure load"
              metric={analysis.cardio}
            />
            <RiskCard
              title="Metabolic / Fatigue Index"
              subtitle="Glucose & energy drift"
              metric={analysis.meta}
            />
            <RiskCard
              title="Recovery / Burnout Debt"
              subtitle="Sleep deficit & autonomic load"
              metric={analysis.recov}
            />
          </div>

          {/* What-If Sensitivity Lab */}
          <section className="flex flex-col gap-gutter-md p-gutter-lg rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div>
                <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                  What-If Sensitivity Lab
                </h2>
                <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Drag sliders to simulate physiological shifts and watch risk scores &amp; 3D Bio-Core respond live.
                </p>
              </div>
              <span className="font-label text-label-sm text-light-secondary dark:text-dark-secondary whitespace-nowrap">
                Real-Time Engine
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
              <label className="flex flex-col gap-gutter-xs">
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
                    Heart Rate
                  </span>
                  <span className="font-mono text-mono-md tabular-nums text-light-secondary dark:text-dark-secondary">
                    {vitals.hr} bpm
                  </span>
                </div>
                <input
                  type="range"
                  min={45}
                  max={145}
                  step={1}
                  value={clamp(vitals.hr, 45, 145)}
                  onChange={(e) => handleNumericChange('hr', e.target.value)}
                  className="w-full h-2 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest accent-light-primary dark:accent-dark-primary cursor-pointer"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
                    SpO2 Saturation
                  </span>
                  <span className="font-mono text-mono-md tabular-nums text-light-secondary dark:text-dark-secondary">
                    {vitals.spo2} %
                  </span>
                </div>
                <input
                  type="range"
                  min={86}
                  max={100}
                  step={1}
                  value={clamp(vitals.spo2, 86, 100)}
                  onChange={(e) => handleNumericChange('spo2', e.target.value)}
                  className="w-full h-2 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest accent-light-primary dark:accent-dark-primary cursor-pointer"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
                    Body Temperature
                  </span>
                  <span className="font-mono text-mono-md tabular-nums text-light-secondary dark:text-dark-secondary">
                    {vitals.temp.toFixed(1)} °C
                  </span>
                </div>
                <input
                  type="range"
                  min={35.5}
                  max={40.5}
                  step={0.1}
                  value={clamp(vitals.temp, 35.5, 40.5)}
                  onChange={(e) => handleNumericChange('temp', e.target.value)}
                  className="w-full h-2 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest accent-light-primary dark:accent-dark-primary cursor-pointer"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
                    Sleep Duration
                  </span>
                  <span className="font-mono text-mono-md tabular-nums text-light-secondary dark:text-dark-secondary">
                    {vitals.sleep.toFixed(1)} hrs
                  </span>
                </div>
                <input
                  type="range"
                  min={2.0}
                  max={10.0}
                  step={0.5}
                  value={clamp(vitals.sleep, 2.0, 10.0)}
                  onChange={(e) => handleNumericChange('sleep', e.target.value)}
                  className="w-full h-2 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest accent-light-primary dark:accent-dark-primary cursor-pointer"
                />
              </label>
            </div>
          </section>
        </section>
      </main>

      {/* Bottom Row: Saved History Trend Chart + Adaptive Diet & Workout Protocol */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
        {/* Saved History Trend Chart (7 cols) */}
        <article className="lg:col-span-7 flex flex-col justify-between gap-gutter-md p-gutter-lg rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
          <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                Saved Baseline History
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Persisted locally across sessions for longitudinal baseline comparison.
              </p>
            </div>
            <button
              type="button"
              onClick={handleClearHistory}
              className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm transition-colors duration-state-change hover:text-light-error dark:hover:text-dark-error hover:border-light-error/50 dark:hover:border-dark-error/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-error dark:focus-visible:ring-dark-error whitespace-nowrap cursor-pointer"
            >
              Clear Log
            </button>
          </header>

          <HistoryChart data={history} isDark={isDark} />

          <div className="flex flex-wrap items-center gap-gutter-xs font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <span>
              {history.length} saved snapshot{history.length === 1 ? '' : 's'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-light-primary dark:text-dark-primary">Cobalt: Resp</span>
            <span aria-hidden="true">·</span>
            <span className="text-light-secondary dark:text-dark-secondary">Cyan: Cardio</span>
            <span aria-hidden="true">·</span>
            <span className="text-light-tertiary dark:text-dark-tertiary">Amber: Recovery</span>
          </div>
        </article>

        {/* Adaptive Diet & Workout Protocol + .ics Calendar Generator (5 cols) */}
        <article className="lg:col-span-5 flex flex-col justify-between gap-gutter-md p-gutter-lg rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
          <div className="flex flex-col gap-gutter-md">
            <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div>
                <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                  Adaptive Diet &amp; Workout
                </h2>
                <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Auto-tuned to current risk scores
                </p>
              </div>
              <span
                className={`px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest font-label text-label-sm whitespace-nowrap shrink-0 ${
                  protocol.severity === 'alert'
                    ? 'text-light-error dark:text-dark-error'
                    : protocol.severity === 'elevated'
                      ? 'text-light-tertiary dark:text-dark-tertiary'
                      : 'text-light-primary dark:text-dark-primary'
                }`}
              >
                {protocol.modeTag}
              </span>
            </header>

            <div className="flex flex-col gap-gutter-sm">
              <div className="p-gutter-sm rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant">
                <div className="flex items-center gap-gutter-xs mb-gutter-xs">
                  <Utensils
                    className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary shrink-0"
                    aria-hidden="true"
                  />
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Nutrition Protocol
                  </span>
                </div>
                <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                  {protocol.diet}
                </p>
              </div>

              <div className="p-gutter-sm rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant">
                <div className="flex items-center gap-gutter-xs mb-gutter-xs">
                  <Dumbbell
                    className="w-3.5 h-3.5 text-light-secondary dark:text-dark-secondary shrink-0"
                    aria-hidden="true"
                  />
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Movement Routine
                  </span>
                </div>
                <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                  {protocol.workout}
                </p>
              </div>
            </div>
          </div>

          <footer className="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Calendar Sync
            </span>
            <button
              type="button"
              onClick={() => setIcsOpen(true)}
              className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-secondary dark:bg-dark-secondary text-light-on-secondary dark:text-dark-on-secondary font-label text-label-lg transition-transform duration-state-change ease-state-change hover:opacity-90 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary dark:focus-visible:ring-dark-secondary whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CalendarPlus className="w-4 h-4" aria-hidden="true" />
              <span>Generate .ics Schedule</span>
            </button>
          </footer>
        </article>
      </section>

      <IcsModal open={icsOpen} payload={icsPayload} onClose={() => setIcsOpen(false)} />
    </div>
  );
}
