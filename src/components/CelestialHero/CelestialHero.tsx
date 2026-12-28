import { Compass, Play, RotateCcw, Sparkles, Square, Volume2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { solsticeAudio } from '../../lib/audioEngine';
import {
  computeCircadianEnergy,
  formatMinutesToClock,
  getContinuousSkyPalette,
  normalizeMinutes,
  snapToQuarterHour,
  type CircadianSnapshot,
} from '../../lib/circadian';
import { triggerTactileDetent } from '../../lib/haptics';
import { useReducedMotion } from '../../lib/useReducedMotion';
import type { AudioMixState, LightingMode, WorkSession } from '../../types/solstice';

interface CelestialHeroProps {
  circadian: CircadianSnapshot;
  lightingMode: LightingMode;
  previewMinutes: number | null;
  onChangePreviewMinutes: (minutes: number | null) => void;
  sessions: WorkSession[];
  selectedSessionId: string | null;
  onSelectSession: (id: string) => void;
  audio: AudioMixState;
  onQuickToggleAudio: () => void;
  isTourSpotlight?: boolean;
}

const SOLAR_PHASE_BEACONS: Array<{ id: string; label: string; timeLabel: string; minutes: number }> = [
  { id: 'dawn', label: 'Bình minh', timeLabel: '06:30', minutes: 390 },
  { id: 'morning', label: 'Đỉnh sáng', timeLabel: '09:45', minutes: 585 },
  { id: 'midday', label: 'Vùng trũng', timeLabel: '13:30', minutes: 810 },
  { id: 'afternoon', label: 'Đỉnh chiều', timeLabel: '17:15', minutes: 1035 },
  { id: 'night', label: 'Đêm sâu', timeLabel: '22:15', minutes: 1335 },
];

// Deterministic starfield coordinates so stars never flicker randomly across redraws
const STAR_CATALOG = Array.from({ length: 44 }, (_, idx) => ({
  xNorm: ((idx * 73 + 19) % 997) / 997,
  yNorm: ((idx * 137 + 43) % 613) / 613,
  radius: 0.7 + ((idx * 29) % 4) * 0.35,
  twinklePhase: (idx * 1.17) % (Math.PI * 2),
}));

export function CelestialHero({
  circadian,
  lightingMode,
  previewMinutes,
  onChangePreviewMinutes,
  sessions,
  selectedSessionId,
  onSelectSession,
  audio,
  onQuickToggleAudio,
  isTourSpotlight = false,
}: CelestialHeroProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [isSweeping, setIsSweeping] = useState(false);
  const [hoverMinutes, setHoverMinutes] = useState<number | null>(null);

  // Smooth parallax target & current values stored in refs to avoid React re-render storms
  const parallaxRef = useRef({ targetX: 0, targetY: 0, currentX: 0, currentY: 0 });
  const parallaxRafRef = useRef<number | null>(null);
  const dragScrubRef = useRef<{ active: boolean; lastSnapped: number }>({
    active: false,
    lastSnapped: circadian.minutesOfDay,
  });
  const sweepFloatMinRef = useRef<number>(circadian.minutesOfDay);

  const prefersReducedMotion = useReducedMotion();
  const activeSweep = isSweeping && !prefersReducedMotion;

  const latestPropsRef = useRef({
    circadian,
    lightingMode,
    sessions,
    selectedSessionId,
    audio,
    hoverMinutes,
    prefersReducedMotion,
  });
  useEffect(() => {
    latestPropsRef.current = {
      circadian,
      lightingMode,
      sessions,
      selectedSessionId,
      audio,
      hoverMinutes,
      prefersReducedMotion,
    };
  }, [circadian, lightingMode, sessions, selectedSessionId, audio, hoverMinutes, prefersReducedMotion]);

  useEffect(() => {
    return () => {
      if (parallaxRafRef.current !== null) {
        window.cancelAnimationFrame(parallaxRafRef.current);
      }
    };
  }, []);

  // Time-lapse 24h sweep controller
  useEffect(() => {
    if (!activeSweep) return;

    sweepFloatMinRef.current = latestPropsRef.current.circadian.minutesOfDay;
    let lastTs = performance.now();
    let rafId = 0;

    const stepSweep = (nowTs: number) => {
      const dtSec = Math.min(0.1, (nowTs - lastTs) / 1000);
      lastTs = nowTs;
      sweepFloatMinRef.current = (sweepFloatMinRef.current + dtSec * 135) % 1440;
      onChangePreviewMinutes(Math.floor(sweepFloatMinRef.current) % 1440);
      rafId = window.requestAnimationFrame(stepSweep);
    };

    rafId = window.requestAnimationFrame(stepSweep);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeSweep, onChangePreviewMinutes]);

  const drawObservatory = useCallback((timestampMs: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const {
      circadian: curCircadian,
      lightingMode: curLightMode,
      sessions: curSessions,
      selectedSessionId: curSelectedId,
      audio: curAudio,
      hoverMinutes: curHoverMin,
      prefersReducedMotion: curReducedMotion,
    } = latestPropsRef.current;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = canvas.clientWidth || 960;
    const cssH = canvas.clientHeight || 184;
    const targetW = Math.floor(cssW * dpr);
    const targetH = Math.floor(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    // Ease parallax smoothly and snap cleanly once converged
    const pxState = parallaxRef.current;
    if (curReducedMotion) {
      pxState.currentX = 0;
      pxState.currentY = 0;
    } else {
      pxState.currentX += (pxState.targetX - pxState.currentX) * 0.16;
      pxState.currentY += (pxState.targetY - pxState.currentY) * 0.16;
      if (
        Math.abs(pxState.targetX - pxState.currentX) < 0.003 &&
        Math.abs(pxState.targetY - pxState.currentY) < 0.003
      ) {
        pxState.currentX = pxState.targetX;
        pxState.currentY = pxState.targetY;
      }
    }
    const px = pxState.currentX;
    const py = pxState.currentY;

    const minutes = curCircadian.minutesOfDay;
    const palette = getContinuousSkyPalette(minutes, curLightMode);
    const reactive = solsticeAudio.sampleReactiveEnergy();

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssW, cssH);

    // 1. Atmospheric Sky Dome Gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, cssH);
    skyGrad.addColorStop(0, palette.zenithHex);
    skyGrad.addColorStop(0.54, palette.midSkyHex);
    skyGrad.addColorStop(1, palette.horizonHex);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, cssW, cssH);

    // 2. Celestial Coordinates & Subtle Meridian Grid (Parallax Layer 1)
    ctx.strokeStyle =
      palette.daylightFactor > 0.45 ? 'rgba(255, 255, 255, 0.13)' : 'rgba(216, 230, 255, 0.08)';
    ctx.lineWidth = 1;
    const majorHours = [0, 3, 6, 9, 12, 15, 18, 21, 24];
    for (const hr of majorHours) {
      const gx = (hr / 24) * cssW + px * 4;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, cssH - 26);
      ctx.stroke();
    }

    // Horizon reference equator line
    const horizonBaseY = cssH - 42;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    ctx.moveTo(0, horizonBaseY);
    ctx.lineTo(cssW, horizonBaseY);
    ctx.stroke();
    ctx.setLineDash([]);

    // 3. Starfield & Nocturnal Constellations
    if (palette.starOpacity > 0.02) {
      for (const star of STAR_CATALOG) {
        const sx = ((star.xNorm * cssW + px * -10) % cssW + cssW) % cssW;
        const sy = star.yNorm * (cssH * 0.66) + py * -6;
        const twinkle =
          0.72 + 0.28 * Math.sin(timestampMs * 0.0018 + star.twinklePhase);
        ctx.fillStyle = `rgba(235, 243, 255, ${(palette.starOpacity * twinkle).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, Math.max(4, sy), star.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4. Solar / Lunar Trajectory Curve across 24h Window
    const getOrbY = (m: number) => {
      const alt = -Math.cos((m / 1440) * Math.PI * 2); // -1 at 00:00, +1 at 12:00
      const centerLine = cssH * 0.56 + py * 6;
      const amplitude = cssH * 0.34;
      return centerLine - alt * amplitude;
    };

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    for (let step = 0; step <= 96; step++) {
      const m = (step / 96) * 1440;
      const x = (step / 96) * cssW;
      const y = getOrbY(m);
      if (step === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 5. Celestial Orb Position, Volumetric Atmospheric Glow & Audio-Reactive Binaural Rings
    const orbX = (minutes / 1440) * cssW + px * 8;
    const orbY = getOrbY(minutes);
    const isDaySun = curCircadian.solarAltitude >= -0.08;

    // Wide atmospheric scattering bloom + subtle volumetric crepuscular sunbeams
    if (isDaySun) {
      ctx.save();
      const rayCount = 7;
      for (let rIdx = 0; rIdx < rayCount; rIdx++) {
        const spread = ((rIdx / (rayCount - 1)) - 0.5) * 1.15;
        const rayEndX = orbX + spread * 260;
        const rayGrad = ctx.createLinearGradient(orbX, orbY, rayEndX, cssH);
        rayGrad.addColorStop(0, 'rgba(255, 232, 182, 0.14)');
        rayGrad.addColorStop(1, 'rgba(255, 232, 182, 0)');
        ctx.fillStyle = rayGrad;
        ctx.beginPath();
        ctx.moveTo(orbX - 4, orbY);
        ctx.lineTo(orbX + 4, orbY);
        ctx.lineTo(rayEndX + 22, cssH);
        ctx.lineTo(rayEndX - 22, cssH);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    const bloomRadius = (isDaySun ? 148 : 96) + (reactive.isPlaying ? reactive.rmsLinear * 38 : 0);
    const radialBloom = ctx.createRadialGradient(orbX, orbY, 4, orbX, orbY, bloomRadius);
    radialBloom.addColorStop(0, palette.orbCoronaRgba);
    radialBloom.addColorStop(0.48, isDaySun ? 'rgba(242, 134, 48, 0.15)' : 'rgba(75, 131, 247, 0.12)');
    radialBloom.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = radialBloom;
    ctx.beginPath();
    ctx.arc(orbX, orbY, bloomRadius, 0, Math.PI * 2);
    ctx.fill();

    // Audio-Reactive Binaural Interference Rings around Sun/Moon
    if (curAudio.isPlaying && curAudio.channels.binaural > 4) {
      const binauralNorm = curAudio.channels.binaural / 100;
      const speed =
        curAudio.binauralMode === 'beta'
          ? 0.0042
          : curAudio.binauralMode === 'alpha'
            ? 0.0028
            : 0.0017;
      for (let ring = 0; ring < 3; ring++) {
        const phase = ((timestampMs * speed + ring * 0.33) % 1);
        const r = 16 + phase * (44 + binauralNorm * 38);
        const alpha = (1 - phase) * (0.18 + binauralNorm * 0.28);
        ctx.strokeStyle = isDaySun
          ? `rgba(255, 224, 168, ${alpha.toFixed(3)})`
          : `rgba(142, 192, 255, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(orbX, orbY, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Vertical Meridian Drop Laser
    ctx.strokeStyle = isDaySun ? 'rgba(255, 220, 160, 0.48)' : 'rgba(148, 197, 255, 0.42)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(orbX, orbY + 12);
    ctx.lineTo(orbX, cssH - 18);
    ctx.stroke();

    // Draw Sun Disc or Crisp Lunar Crescent
    if (isDaySun) {
      ctx.fillStyle = palette.orbCoreHex;
      ctx.beginPath();
      ctx.arc(orbX, orbY, 11.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(orbX, orbY, 11.5, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // Crisp Lunar Crescent via offscreen composite-free arc path
      ctx.save();
      ctx.fillStyle = '#E8F1FF';
      ctx.beginPath();
      ctx.arc(orbX, orbY, 10.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = palette.midSkyHex;
      ctx.beginPath();
      ctx.arc(orbX + 4.4, orbY - 2.6, 8.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 6. Far Parallax Architectural Ridge & Biological Circadian Alertness Wave Terrain
    ctx.fillStyle = palette.ridgeFarHex;
    ctx.beginPath();
    ctx.moveTo(0, cssH);
    for (let i = 0; i <= 64; i++) {
      const rx = (i / 64) * cssW;
      const m = (i / 64) * 1440;
      const bio = computeCircadianEnergy(m);
      const ridgeY = cssH - 16 - (bio / 100) * 34 + Math.sin(i * 0.4 + px * 0.8) * 2.5;
      ctx.lineTo(rx, ridgeY);
    }
    ctx.lineTo(cssW, cssH);
    ctx.closePath();
    ctx.fill();

    // Highlight stroke along the biological energy wave
    ctx.strokeStyle =
      palette.daylightFactor > 0.35
        ? 'rgba(255, 198, 130, 0.65)'
        : 'rgba(242, 87, 39, 0.68)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let i = 0; i <= 64; i++) {
      const rx = (i / 64) * cssW;
      const m = (i / 64) * 1440;
      const bio = computeCircadianEnergy(m);
      const ridgeY = cssH - 16 - (bio / 100) * 34 + Math.sin(i * 0.4 + px * 0.8) * 2.5;
      if (i === 0) ctx.moveTo(rx, ridgeY);
      else ctx.lineTo(rx, ridgeY);
    }
    ctx.stroke();

    // Foreground Horizon Shelf
    ctx.fillStyle = palette.ridgeNearHex;
    ctx.fillRect(0, cssH - 18, cssW, 18);

    // 7. Plot Scheduled & Locked Deep-Work Sessions along the Horizon Track
    for (const sess of curSessions) {
      const startX = (normalizeMinutes(sess.startMinutes) / 1440) * cssW;
      const widthPx = Math.max(8, (sess.durationMinutes / 1440) * cssW);
      const isSel = sess.id === curSelectedId;
      const barY = cssH - 13;
      const barH = isSel ? 7 : 5;

      const color =
        sess.status === 'completed'
          ? '#38A175'
          : sess.status === 'active'
            ? '#F25727'
            : isSel
              ? '#6096FF'
              : 'rgba(242, 240, 234, 0.52)';

      ctx.fillStyle = color;
      const drawSegment = (sx: number, sw: number) => {
        ctx.beginPath();
        ctx.roundRect(sx, barY - (isSel ? 1 : 0), sw, barH, 3);
        ctx.fill();
      };

      if (startX + widthPx <= cssW) {
        drawSegment(startX, widthPx);
      } else {
        // Midnight-wrapping session
        const firstPart = cssW - startX;
        drawSegment(startX, firstPart);
        drawSegment(0, widthPx - firstPart);
      }
    }

    // 8. Audio-Reactive Environmental Textures (Glass Rain Streaks & Analog Warmth Motes)
    if (curAudio.isPlaying && curAudio.channels.rain > 6) {
      const rainDensity = Math.min(28, Math.round((curAudio.channels.rain / 100) * 28));
      ctx.strokeStyle = 'rgba(210, 232, 255, 0.28)';
      ctx.lineWidth = 1;
      for (let i = 0; i < rainDensity; i++) {
        const speed = 0.24 + (i % 5) * 0.05;
        const progress = ((timestampMs * speed + i * 97) % (cssH + 36)) - 18;
        const rx = ((i * 151 + Math.floor(timestampMs * 0.03)) % cssW);
        ctx.beginPath();
        ctx.moveTo(rx, progress);
        ctx.lineTo(rx - 4, progress + 13);
        ctx.stroke();
      }
    }

    if (curAudio.isPlaying && curAudio.channels.vinyl + curAudio.channels.cafe > 15) {
      const warmthCount = Math.min(
        16,
        Math.round(((curAudio.channels.vinyl + curAudio.channels.cafe) / 200) * 18)
      );
      for (let i = 0; i < warmthCount; i++) {
        const mx = ((i * 193 + Math.sin(timestampMs * 0.0007 + i) * 26) % cssW + cssW) % cssW;
        const my =
          cssH - 26 - (((timestampMs * 0.018 + i * 41) % (cssH * 0.65)));
        ctx.fillStyle = 'rgba(255, 206, 134, 0.34)';
        ctx.beginPath();
        ctx.arc(mx, my, 1.4 + (i % 2) * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 9. Hover Ghost Reticle & Hour Scale Footer Numerals
    if (curHoverMin !== null && !dragScrubRef.current.active) {
      const hx = (curHoverMin / 1440) * cssW;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(hx, 8);
      ctx.lineTo(hx, cssH - 18);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.font = '600 10px "IBM Plex Mono", monospace';
    ctx.fillStyle = 'rgba(242, 240, 234, 0.72)';
    const compactScale = cssW < 580;
    const scaleLabels = [
      { hr: 0, text: compactScale ? '00h' : '00:00', align: 'left' as CanvasTextAlign, dx: 6 },
      {
        hr: 6,
        text: compactScale ? '06h' : '06:00 BÌNH MINH',
        align: 'center' as CanvasTextAlign,
        dx: 0,
      },
      {
        hr: 12,
        text: compactScale ? '12h' : '12:00 THIÊN ĐỈNH',
        align: 'center' as CanvasTextAlign,
        dx: 0,
      },
      {
        hr: 18,
        text: compactScale ? '18h' : '18:00 HOÀNG HÔN',
        align: 'center' as CanvasTextAlign,
        dx: 0,
      },
      { hr: 24, text: compactScale ? '24h' : '24:00', align: 'right' as CanvasTextAlign, dx: -6 },
    ];
    for (const lbl of scaleLabels) {
      ctx.textAlign = lbl.align;
      ctx.fillText(lbl.text, (lbl.hr / 24) * cssW + lbl.dx, 14);
    }

    ctx.restore();
  }, []);

  const ensureParallaxSettleLoop = useCallback(() => {
    if (parallaxRafRef.current !== null || prefersReducedMotion) return;
    const tick = (ts: number) => {
      drawObservatory(ts);
      const p = parallaxRef.current;
      const stillSettling =
        Math.abs(p.targetX - p.currentX) >= 0.003 ||
        Math.abs(p.targetY - p.currentY) >= 0.003;
      if (stillSettling && !latestPropsRef.current.prefersReducedMotion) {
        parallaxRafRef.current = window.requestAnimationFrame(tick);
      } else {
        parallaxRafRef.current = null;
      }
    };
    parallaxRafRef.current = window.requestAnimationFrame(tick);
  }, [drawObservatory, prefersReducedMotion]);

  // Smart Animation Loop: Runs 60fps when audio is playing or sweeping; bounded settling RAF when pointer parallax glides; single-shot redraw when static!
  useEffect(() => {
    let rafId = 0;
    const shouldAnimateContinuously =
      !prefersReducedMotion && (audio.isPlaying || activeSweep);

    if (shouldAnimateContinuously) {
      if (parallaxRafRef.current !== null) {
        window.cancelAnimationFrame(parallaxRafRef.current);
        parallaxRafRef.current = null;
      }
      const loop = (ts: number) => {
        drawObservatory(ts);
        rafId = window.requestAnimationFrame(loop);
      };
      rafId = window.requestAnimationFrame(loop);
      return () => window.cancelAnimationFrame(rafId);
    }

    drawObservatory(performance.now());
    return undefined;
  }, [
    drawObservatory,
    prefersReducedMotion,
    audio.isPlaying,
    audio.binauralMode,
    audio.channels,
    activeSweep,
    circadian.minutesOfDay,
    lightingMode,
    sessions,
    selectedSessionId,
    hoverMinutes,
  ]);

  // Resize observer to keep canvas razor-sharp across viewport shifts
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      drawObservatory(performance.now());
    });
    ro.observe(stage);
    return () => ro.disconnect();
  }, [drawObservatory]);

  const clientXToMinutes = (clientX: number): number => {
    const el = canvasRef.current;
    if (!el) return circadian.minutesOfDay;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(0.999, (clientX - rect.left) / (rect.width || 1)));
    return Math.round(ratio * 1440);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    if (isSweeping) setIsSweeping(false);
    e.currentTarget.focus();
    e.currentTarget.setPointerCapture(e.pointerId);

    const rawMin = clientXToMinutes(e.clientX);
    const snapped = snapToQuarterHour(rawMin);
    dragScrubRef.current = { active: true, lastSnapped: snapped };
    triggerTactileDetent(0.45, 1.12);
    onChangePreviewMinutes(snapped);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = stageRef.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / (rect.width || 1) - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / (rect.height || 1) - 0.5) * 2;
      parallaxRef.current.targetX = Math.max(-1, Math.min(1, nx));
      parallaxRef.current.targetY = Math.max(-1, Math.min(1, ny));
    }

    const hovered = snapToQuarterHour(clientXToMinutes(e.clientX));
    setHoverMinutes(hovered);

    if (!dragScrubRef.current.active) {
      if (!prefersReducedMotion && !audio.isPlaying && !activeSweep) {
        ensureParallaxSettleLoop();
      }
      return;
    }

    if (hovered !== dragScrubRef.current.lastSnapped) {
      dragScrubRef.current.lastSnapped = hovered;
      triggerTactileDetent(0.32, 1.2);
      onChangePreviewMinutes(hovered);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragScrubRef.current.active = false;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      dragScrubRef.current.active = false;
    }
    parallaxRef.current.targetX = 0;
    parallaxRef.current.targetY = 0;
    setHoverMinutes(null);
    if (!prefersReducedMotion && !audio.isPlaying && !activeSweep) {
      ensureParallaxSettleLoop();
    }
  };

  const handleSliderKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).tagName === 'BUTTON') return;
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      next = snapToQuarterHour(circadian.minutesOfDay + 15);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      next = snapToQuarterHour(circadian.minutesOfDay - 15);
    } else if (e.key === 'PageUp') {
      next = snapToQuarterHour(circadian.minutesOfDay + 120);
    } else if (e.key === 'PageDown') {
      next = snapToQuarterHour(circadian.minutesOfDay - 120);
    } else if (e.key === 'End') {
      next = 1425;
    } else if (e.key === 'Home' || (e.key === 'Escape' && previewMinutes !== null)) {
      e.preventDefault();
      setIsSweeping(false);
      triggerTactileDetent(0.5, 0.9);
      onChangePreviewMinutes(null);
      return;
    }

    if (next !== null) {
      e.preventDefault();
      setIsSweeping(false);
      triggerTactileDetent(0.35, 1.15);
      onChangePreviewMinutes(next);
    }
  };

  const hoveredEnergy = hoverMinutes !== null ? computeCircadianEnergy(hoverMinutes) : null;

  return (
    <section
      className={`celestial-hero-bay no-print ${isTourSpotlight ? 'is-tour-spotlight' : ''}`}
      aria-label="Vòm quang học nhịp mặt trời 24 giờ"
    >
      <div
        ref={stageRef}
        className="celestial-stage-window"
        role="slider"
        tabIndex={0}
        aria-label="Đường chân trời nhịp sinh học 24 giờ (kéo ngang hoặc nhấn phím mũi tên để quét mặt trời)"
        aria-valuemin={0}
        aria-valuemax={1439}
        aria-valuenow={circadian.minutesOfDay}
        aria-valuetext={`${circadian.formattedTime} — ${circadian.phaseLabel}, sinh lực ${circadian.energyScore}%`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onKeyDown={handleSliderKeyDown}
      >
        <canvas ref={canvasRef} className="celestial-canvas" />

        {/* Live Optical Telemetry Overlay HUD */}
        <div className="celestial-hud-overlay">
          <div className="celestial-hud-left">
            <span className="celestial-live-pill mono">
              <Compass size={12} aria-hidden="true" />
              <span>
                {previewMinutes !== null ? 'QUÉT QUANG HỌC 24H' : 'ĐỒNG BỘ MẶT TRỜI THỰC'}
              </span>
            </span>
            <div className="celestial-headline-cluster">
              <span className="celestial-clock-display mono">{circadian.formattedTime}</span>
              <span className="celestial-phase-badge">{circadian.phaseLabel}</span>
              <span className="celestial-energy-readout mono">
                Sinh lực <strong>{circadian.energyScore}%</strong>
              </span>
            </div>
          </div>

          <div className="celestial-hud-right">
            {hoverMinutes !== null && hoveredEnergy !== null ? (
              <span className="celestial-hover-probe mono">
                Tọa độ trỏ: {formatMinutesToClock(hoverMinutes)} · Tỉnh táo {hoveredEnergy}%
              </span>
            ) : (
              <span className="celestial-hint-caption">
                Kéo ngang bầu trời để thử ánh sáng &amp; nhịp sinh học 24h
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Tactile Solar Phase Quick-Beacons & Time-Lapse Controls */}
      <div className="celestial-control-rail">
        <div className="celestial-beacons-row" role="group" aria-label="Mốc ánh sáng nhanh trong ngày">
          {SOLAR_PHASE_BEACONS.map((beacon) => {
            const isNear = Math.abs(circadian.minutesOfDay - beacon.minutes) <= 22;
            const active = isNear && previewMinutes !== null;
            return (
              <button
                key={beacon.id}
                type="button"
                aria-pressed={active}
                className={`celestial-beacon-btn ${active ? 'is-active' : ''}`}
                onClick={() => {
                  setIsSweeping(false);
                  triggerTactileDetent(0.48, 1.08);
                  onChangePreviewMinutes(beacon.minutes);
                }}
              >
                <span className="mono">{beacon.timeLabel}</span>
                <span>{beacon.label}</span>
              </button>
            );
          })}
        </div>

        <div className="celestial-actions-row">
          {sessions.length > 0 && (
            <button
              type="button"
              className="celestial-action-chip"
              onClick={() => {
                const best = [...sessions].sort(
                  (a, b) =>
                    computeCircadianEnergy(b.startMinutes + b.durationMinutes / 2) -
                    computeCircadianEnergy(a.startMinutes + a.durationMinutes / 2)
                )[0];
                if (best) {
                  setIsSweeping(false);
                  triggerTactileDetent(0.5, 1.15);
                  onSelectSession(best.id);
                  onChangePreviewMinutes(best.startMinutes);
                }
              }}
              title="Nhảy tới phiên có độ khớp sinh học cao nhất trên đường chân trời"
            >
              <Sparkles size={13} aria-hidden="true" />
              <span>Soi phiên đỉnh năng lượng</span>
            </button>
          )}

          <button
            type="button"
            className={`celestial-action-chip ${audio.isPlaying ? 'is-sound-live' : ''}`}
            onClick={() => {
              triggerTactileDetent(0.55, 0.95);
              onQuickToggleAudio();
            }}
            aria-pressed={audio.isPlaying}
            title="Đồng bộ hiệu ứng mưa kính và sóng giao thoa trực tiếp lên bầu trời"
          >
            <Volume2 size={13} aria-hidden="true" />
            <span>{audio.isPlaying ? 'Khí quyển âm: Sống' : 'Bật âm khí quyển'}</span>
          </button>

          <button
            type="button"
            className={`celestial-action-chip ${activeSweep ? 'is-sweeping' : ''}`}
            onClick={() => {
              triggerTactileDetent(0.6, 1.05);
              if (prefersReducedMotion) {
                setIsSweeping(false);
                onChangePreviewMinutes(snapToQuarterHour(circadian.minutesOfDay + 180));
                return;
              }
              setIsSweeping((s) => !s);
            }}
            aria-pressed={activeSweep}
          >
            {activeSweep ? <Square size={12} aria-hidden="true" /> : <Play size={12} aria-hidden="true" />}
            <span>{activeSweep ? 'Dừng quét 24h' : 'Quét thử 24h'}</span>
          </button>

          {previewMinutes !== null && (
            <button
              type="button"
              className="celestial-action-chip is-reset"
              onClick={() => {
                setIsSweeping(false);
                triggerTactileDetent(0.5, 0.88);
                onChangePreviewMinutes(null);
              }}
            >
              <RotateCcw size={12} aria-hidden="true" />
              <span>Khóa lại giờ thực</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
