import { useEffect, useRef, useState } from 'react';
import { solsticeAudio } from '../../lib/audioEngine';
import { triggerTactileDetent } from '../../lib/haptics';
import { useReducedMotion } from '../../lib/useReducedMotion';
import type { AudioMixState } from '../../types/solstice';

interface OscilloscopeProps {
  mix: AudioMixState;
}

export type ScopeDisplayMode = 'wave' | 'spectrum' | 'lissajous';

const BINAURAL_LABELS = {
  theta: 'THETA · 6.0 Hz',
  alpha: 'ALPHA · 10.0 Hz',
  beta: 'BETA · 14.0 Hz',
} as const;

const MODE_OPTIONS: Array<{ id: ScopeDisplayMode; label: string }> = [
  { id: 'wave', label: 'Sóng âm' },
  { id: 'spectrum', label: 'Phổ tần' },
  { id: 'lissajous', label: 'Giao thoa XY' },
];

export function Oscilloscope({ mix }: OscilloscopeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mode, setMode] = useState<ScopeDisplayMode>('wave');
  const [hoverProbe, setHoverProbe] = useState<{ xRatio: number; yRatio: number } | null>(null);
  const [liveDbText, setLiveDbText] = useState<string>('-∞ dB');
  const prefersReducedMotion = useReducedMotion();

  const mixRef = useRef<AudioMixState>(mix);
  const modeRef = useRef<ScopeDisplayMode>(mode);
  const hoverRef = useRef<{ xRatio: number; yRatio: number } | null>(hoverProbe);
  const peakCapsRef = useRef<Float32Array>(new Float32Array(32));

  useEffect(() => {
    mixRef.current = mix;
  }, [mix]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    hoverRef.current = hoverProbe;
  }, [hoverProbe]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let frameCount = 0;

    const renderFrame = (ts = performance.now()) => {
      const currentMix = mixRef.current;
      const currentMode = modeRef.current;
      const probe = hoverRef.current;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = canvas.clientWidth || 360;
      const cssH = canvas.clientHeight || 92;
      const targetW = Math.floor(cssW * dpr);
      const targetH = Math.floor(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      // Precision OLED engineering graticule
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 1;
      for (let x = 24; x < cssW; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x, 4);
        ctx.lineTo(x, cssH - 4);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(0, cssH / 2);
      ctx.lineTo(cssW, cssH / 2);
      ctx.stroke();

      const { waveform, spectrum, rmsDb } = solsticeAudio.sampleTelemetry();

      if (currentMode === 'wave') {
        // Background Harmonic Spectrum Underlay
        const barCount = 36;
        const barW = cssW / barCount;
        ctx.fillStyle = currentMix.isPlaying
          ? 'rgba(56, 189, 248, 0.22)'
          : 'rgba(255, 255, 255, 0.04)';
        for (let i = 0; i < barCount; i++) {
          const mag = currentMix.isPlaying
            ? (spectrum[i] ?? 0)
            : Math.round(7 + 3 * Math.sin(i * 0.45));
          const h = (mag / 255) * (cssH - 12);
          ctx.fillRect(i * barW + 1, cssH - h - 2, Math.max(2, barW - 3), h);
        }

        // Sub-division horizon ticks
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        for (let x = 10; x < cssW; x += 14) {
          ctx.beginPath();
          ctx.moveTo(x, cssH / 2 - 2.5);
          ctx.lineTo(x, cssH / 2 + 2.5);
          ctx.stroke();
        }

        if (currentMix.isPlaying) {
          ctx.beginPath();
          ctx.strokeStyle = 'rgba(242, 87, 39, 0.3)';
          ctx.lineWidth = 5.5;
          const len = waveform.length;
          for (let i = 0; i < len; i++) {
            const x = (i / (len - 1)) * cssW;
            const norm = (waveform[i] - 128) / 128;
            const y = cssH / 2 + norm * (cssH * 0.43);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.strokeStyle = currentMix.isPlaying ? '#F25727' : '#58616E';
        ctx.lineWidth = currentMix.isPlaying ? 2.1 : 1.5;
        const len = waveform.length;
        for (let i = 0; i < len; i++) {
          const x = (i / (len - 1)) * cssW;
          const norm = (waveform[i] - 128) / 128;
          const y = cssH / 2 + norm * (cssH * 0.43);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else if (currentMode === 'spectrum') {
        const bands = 32;
        const stepW = cssW / bands;
        const peaks = peakCapsRef.current;

        for (let i = 0; i < bands; i++) {
          const rawVal = currentMix.isPlaying
            ? ((spectrum[i * 2] ?? 0) * 0.65 + (spectrum[i * 2 + 1] ?? 0) * 0.35) / 255
            : 0.06 + 0.03 * Math.cos(i * 0.35);

          if (rawVal >= peaks[i]) {
            peaks[i] = rawVal;
          } else {
            peaks[i] = Math.max(rawVal, peaks[i] - 0.012);
          }

          const barH = Math.max(3, rawVal * (cssH - 12));
          const x = i * stepW + 2;
          const bw = Math.max(3, stepW - 4);
          const y = cssH - barH - 3;

          const grad = ctx.createLinearGradient(0, cssH, 0, 6);
          if (currentMix.isPlaying) {
            grad.addColorStop(0, '#267353');
            grad.addColorStop(0.62, '#E3A029');
            grad.addColorStop(1, '#F25727');
          } else {
            grad.addColorStop(0, 'rgba(140, 150, 165, 0.22)');
            grad.addColorStop(1, 'rgba(140, 150, 165, 0.34)');
          }

          ctx.fillStyle = grad;
          ctx.fillRect(x, y, bw, barH);

          // Peak-hold phosphor cap
          const capY = cssH - Math.max(4, peaks[i] * (cssH - 12)) - 5;
          ctx.fillStyle = currentMix.isPlaying ? '#FFF3E0' : 'rgba(255, 255, 255, 0.22)';
          ctx.fillRect(x, Math.max(2, capY), bw, 2);
        }
      } else {
        // Lissajous XY Stereo Binaural Phase Scope
        const cx = cssW / 2;
        const cy = cssH / 2;
        const rx = Math.min(cssW * 0.34, 96);
        const ry = cssH * 0.4;

        // Polar calibration reticle
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, ry, 0, Math.PI * 2);
        ctx.stroke();

        const freqRatioA =
          currentMix.binauralMode === 'theta' ? 3 : currentMix.binauralMode === 'alpha' ? 4 : 5;
        const freqRatioB =
          currentMix.binauralMode === 'theta' ? 2 : currentMix.binauralMode === 'alpha' ? 3 : 4;
        const phaseDrift = currentMix.isPlaying ? ts * 0.0024 : 0.65;
        const energyScale = currentMix.isPlaying
          ? 0.55 + Math.min(0.45, (currentMix.channels.binaural + currentMix.channels.rain * 0.5) / 180)
          : 0.48;

        if (currentMix.isPlaying) {
          ctx.strokeStyle = 'rgba(75, 131, 247, 0.26)';
          ctx.lineWidth = 5;
          ctx.beginPath();
          for (let i = 0; i <= 160; i++) {
            const t = (i / 160) * Math.PI * 2;
            const sampleMod = ((waveform[i % waveform.length] ?? 128) - 128) / 128;
            const x = cx + Math.sin(freqRatioA * t + phaseDrift) * rx * energyScale + sampleMod * 12;
            const y = cy + Math.sin(freqRatioB * t) * ry * energyScale + sampleMod * 8;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }

        ctx.strokeStyle = currentMix.isPlaying ? '#63B3ED' : '#58616E';
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        for (let i = 0; i <= 160; i++) {
          const t = (i / 160) * Math.PI * 2;
          const sampleMod = currentMix.isPlaying
            ? ((waveform[i % waveform.length] ?? 128) - 128) / 128
            : 0;
          const x = cx + Math.sin(freqRatioA * t + phaseDrift) * rx * energyScale + sampleMod * 12;
          const y = cy + Math.sin(freqRatioB * t) * ry * energyScale + sampleMod * 8;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Interactive Cursor Probe Crosshair
      if (probe) {
        const px = probe.xRatio * cssW;
        const py = probe.yRatio * cssH;
        ctx.strokeStyle = 'rgba(242, 240, 234, 0.32)';
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, cssH);
        ctx.moveTo(0, py);
        ctx.lineTo(cssW, py);
        ctx.stroke();
        ctx.setLineDash([]);

        const approxHz = Math.round(60 + probe.xRatio * 4200);
        ctx.font = '600 9.5px "IBM Plex Mono", monospace';
        ctx.fillStyle = '#F2F0EA';
        ctx.textAlign = probe.xRatio > 0.72 ? 'right' : 'left';
        ctx.fillText(`${approxHz} Hz`, probe.xRatio > 0.72 ? px - 6 : px + 6, Math.max(12, py - 5));
      }

      ctx.restore();

      if (currentMix.isPlaying) {
        if (frameCount > 0 && (frameCount - 1) % 8 === 0) {
          setLiveDbText(rmsDb <= -58 ? '-∞ dB' : `${rmsDb.toFixed(1)} dB`);
        }
        frameCount += 1;
      }

      if (!prefersReducedMotion && currentMix.isPlaying) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();
    let reducedTelemetryTimer: number | null = null;
    if (prefersReducedMotion && mix.isPlaying) {
      reducedTelemetryTimer = window.setInterval(() => {
        const { rmsDb } = solsticeAudio.sampleTelemetry();
        setLiveDbText(rmsDb <= -58 ? '-∞ dB' : `${rmsDb.toFixed(1)} dB`);
      }, 350);
    }
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (reducedTelemetryTimer !== null) window.clearInterval(reducedTelemetryTimer);
    };
  }, [mix.isPlaying, mix.binauralMode, mode, hoverProbe, prefersReducedMotion]);

  const displayedDb = mix.isPlaying ? liveDbText : '-∞ dB';

  const cycleScopeMode = () => {
    triggerTactileDetent(0.42, 1.22);
    setMode((prev) =>
      prev === 'wave' ? 'spectrum' : prev === 'spectrum' ? 'lissajous' : 'wave'
    );
  };

  return (
    <div
      className="oled-window oscilloscope-box"
      role="group"
      aria-label="Màn hình sóng âm thời gian thực"
    >
      <div className="osc-hud-top mono">
        <span style={{ color: mix.isPlaying ? '#84CC16' : 'var(--oled-dim)', fontWeight: 600 }}>
          {mix.isPlaying ? '● DSP TRỰC TIẾP' : '○ DSP CHỜ'}
        </span>
        <span>{BINAURAL_LABELS[mix.binauralMode]}</span>
        <span>{displayedDb}</span>
      </div>

      <canvas
        ref={canvasRef}
        className="oscilloscope-canvas"
        aria-hidden="true"
        onClick={cycleScopeMode}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setHoverProbe({
            xRatio: Math.max(0, Math.min(1, (e.clientX - rect.left) / (rect.width || 1))),
            yRatio: Math.max(0, Math.min(1, (e.clientY - rect.top) / (rect.height || 1))),
          });
        }}
        onPointerLeave={() => setHoverProbe(null)}
        title="Chạm trực tiếp vào màn hình OLED để chuyển chế độ hiển thị sóng"
      />

      <div
        className="osc-mode-bar"
        role="radiogroup"
        aria-label="Chế độ màn hình dao động ký"
        onKeyDown={(e) => {
          const idx = MODE_OPTIONS.findIndex((o) => o.id === mode);
          let nextIdx: number | null = null;
          if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
            nextIdx = (idx + 1) % MODE_OPTIONS.length;
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
            nextIdx = (idx - 1 + MODE_OPTIONS.length) % MODE_OPTIONS.length;
          }
          if (nextIdx !== null) {
            e.preventDefault();
            triggerTactileDetent(0.4, 1.18);
            setMode(MODE_OPTIONS[nextIdx].id);
            const radios = e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]');
            radios[nextIdx]?.focus();
          }
        }}
      >
        {MODE_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={mode === opt.id}
            className={`osc-mode-chip mono ${mode === opt.id ? 'is-active' : ''}`}
            onClick={() => {
              triggerTactileDetent(0.4, 1.18);
              setMode(opt.id);
            }}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}
