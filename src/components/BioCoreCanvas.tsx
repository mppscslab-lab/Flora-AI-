import React, { useEffect, useRef } from 'react';
import { Crosshair, Rotate3d } from 'lucide-react';
import { clamp } from '../lib/riskEngine';

interface BioCoreCanvasProps {
  peakRisk: number;
  heartRate: number;
  isDark: boolean;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

const NUM_PTS = 72;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const SPHERE_PTS: Vec3[] = Array.from({ length: NUM_PTS }, (_, i) => {
  const y = 1 - (i / (NUM_PTS - 1)) * 2;
  const r = Math.sqrt(Math.max(0, 1 - y * y));
  const theta = GOLDEN_ANGLE * i;
  return { x: Math.cos(theta) * r, y, z: Math.sin(theta) * r };
});

export const BioCoreCanvas: React.FC<BioCoreCanvasProps> = ({ peakRisk, heartRate, isDark }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const orbitRef = useRef({
    rotX: 0.35,
    rotY: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
    tick: 0,
  });
  const stateRef = useRef({ peakRisk, heartRate, isDark });

  useEffect(() => {
    stateRef.current = { peakRisk, heartRate, isDark };
  }, [peakRisk, heartRate, isDark]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let width = 420;
    let height = 260;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      width = Math.max(240, Math.round(rect.width));
      height = Math.max(220, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    const project3D = (p: Vec3, scale: number, cx: number, cy: number) => {
      const { rotX, rotY } = orbitRef.current;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);
      const x1 = p.x * cosY - p.z * sinY;
      const z1 = p.z * cosY + p.x * sinY;
      const y2 = p.y * cosX - z1 * sinX;
      const z2 = z1 * cosX + p.y * sinX;
      const fov = 3.2 / (3.2 + z2);
      return {
        x: cx + x1 * scale * fov,
        y: cy + y2 * scale * fov,
        z: z2,
        fov,
      };
    };

    let rafId = 0;

    const draw = () => {
      const { peakRisk: risk, heartRate: hr, isDark: dark } = stateRef.current;
      const orbit = orbitRef.current;

      if (!reducedMotion) {
        const hrFactor = clamp((hr - 55) / 90, 0, 1);
        orbit.tick += 0.018 + (risk / 100) * 0.025 + hrFactor * 0.015;
        if (!orbit.dragging) {
          orbit.rotY += 0.006 + (risk / 100) * 0.008;
        }
      }

      ctx.clearRect(0, 0, width, height);
      const cx = width / 2;
      const cy = height / 2;
      const pulse = reducedMotion
        ? 1
        : 1 + Math.sin(orbit.tick * 2.2) * (0.04 + (risk / 100) * 0.055);
      const minDim = Math.min(width, height);
      const baseRadius = Math.min(78, minDim * 0.295) * pulse;

      let coreColor = dark ? '#B4C5FF' : '#004AC6';
      let ringColor = dark ? '#6CD3F7' : '#006780';
      let glowColor = dark ? 'rgba(180, 197, 255, 0.14)' : 'rgba(0, 74, 198, 0.09)';

      if (risk >= 65) {
        coreColor = dark ? '#FFB4AB' : '#BA1A1A';
        ringColor = dark ? '#FF6B5E' : '#DE3730';
        glowColor = dark ? 'rgba(255, 107, 94, 0.16)' : 'rgba(186, 26, 26, 0.10)';
      } else if (risk >= 35) {
        coreColor = dark ? '#FFB77D' : '#D97706';
        ringColor = dark ? '#6CD3F7' : '#006780';
        glowColor = dark ? 'rgba(255, 183, 125, 0.14)' : 'rgba(217, 119, 6, 0.09)';
      }

      // Subtle core radial resonance halo
      const halo = ctx.createRadialGradient(cx, cy, baseRadius * 0.1, cx, cy, baseRadius * 1.45);
      halo.addColorStop(0, glowColor);
      halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius * 1.45, 0, Math.PI * 2);
      ctx.fill();

      // Subtle crosshair calibration reticle
      ctx.save();
      ctx.strokeStyle = dark ? 'rgba(195, 198, 215, 0.08)' : 'rgba(67, 70, 85, 0.07)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - baseRadius * 1.6, cy);
      ctx.lineTo(cx + baseRadius * 1.6, cy);
      ctx.moveTo(cx, cy - baseRadius * 1.4);
      ctx.lineTo(cx, cy + baseRadius * 1.4);
      ctx.stroke();
      ctx.restore();

      // Outer Orbital Telemetry Rings
      for (let rIdx = 0; rIdx < 2; rIdx += 1) {
        ctx.beginPath();
        const tilt = rIdx === 0 ? 0.55 : -0.65;
        const radiusMult = rIdx === 0 ? 1.32 : 1.28;
        for (let a = 0; a <= 64; a += 1) {
          const ang = (a / 64) * Math.PI * 2;
          const ox = Math.cos(ang) * radiusMult;
          const oy = Math.sin(ang) * Math.sin(tilt) * radiusMult;
          const oz = Math.sin(ang) * Math.cos(tilt) * radiusMult;
          const proj = project3D({ x: ox, y: oy, z: oz }, baseRadius, cx, cy);
          if (a === 0) ctx.moveTo(proj.x, proj.y);
          else ctx.lineTo(proj.x, proj.y);
        }
        ctx.strokeStyle = ringColor;
        ctx.globalAlpha = dark ? 0.42 : 0.36;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      // Project Fibonacci Sphere Nodes
      const projected = SPHERE_PTS.map((p) => project3D(p, baseRadius, cx, cy));

      // Connect nearby 3D mesh edges
      const edgeThreshold = baseRadius * 0.52;
      ctx.strokeStyle = coreColor;
      ctx.lineWidth = 1.0;
      for (let i = 0; i < projected.length; i += 1) {
        for (let j = i + 1; j < projected.length; j += 1) {
          const dx = projected[i].x - projected[j].x;
          const dy = projected[i].y - projected[j].y;
          const dist = Math.hypot(dx, dy);
          if (dist < edgeThreshold) {
            ctx.globalAlpha = (1 - dist / edgeThreshold) * (dark ? 0.5 : 0.45);
            ctx.beginPath();
            ctx.moveTo(projected[i].x, projected[i].y);
            ctx.lineTo(projected[j].x, projected[j].y);
            ctx.stroke();
          }
        }
      }

      // Draw Depth-Sorted 3D Nodes
      projected.sort((a, b) => b.z - a.z);
      for (const pt of projected) {
        ctx.globalAlpha = clamp((1.2 - pt.z) * 0.68, 0.16, 0.96);
        ctx.fillStyle = pt.z < 0 ? coreColor : ringColor;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 2.2 * pt.fov, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalAlpha = 1;
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    orbitRef.current.dragging = true;
    orbitRef.current.lastX = e.clientX;
    orbitRef.current.lastY = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!orbitRef.current.dragging) return;
    orbitRef.current.rotY += (e.clientX - orbitRef.current.lastX) * 0.01;
    orbitRef.current.rotX = clamp(
      orbitRef.current.rotX + (e.clientY - orbitRef.current.lastY) * 0.01,
      -1.35,
      1.35
    );
    orbitRef.current.lastX = e.clientX;
    orbitRef.current.lastY = e.clientY;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    orbitRef.current.dragging = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleResetOrbit = () => {
    orbitRef.current.rotX = 0.35;
    orbitRef.current.rotY = 0;
  };

  return (
    <div
      ref={containerRef}
      className="relative flex flex-col items-center justify-center min-h-[260px] h-[260px] rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden select-none"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        aria-label="Interactive 3D Bio-Core resonance sphere reflecting composite strain"
        className="w-full h-full cursor-grab active:cursor-grabbing touch-none"
      />
      <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
        <Rotate3d
          className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary shrink-0"
          aria-hidden="true"
        />
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
          Drag to Orbit 3D Core
        </span>
      </div>
      <button
        type="button"
        onClick={handleResetOrbit}
        aria-label="Reset 3D view"
        title="Reset 3D view"
        className="absolute top-3 right-3 inline-flex items-center justify-center w-8 h-8 rounded bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant dark:border-dark-outline-variant transition-colors duration-state-change hover:border-light-primary dark:hover:border-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary cursor-pointer"
      >
        <Crosshair className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
};
